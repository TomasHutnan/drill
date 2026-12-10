#!/usr/bin/env node
// Checks a course's question sets: sources and graphs.
//
// Usage: node scripts/check-set.js <course> [--list]   (scripts/check-sources.js is an alias)
//
// Every question in sets/<course>/*.txt (listed under the course in sets/index.json) must
// have at least one `@ <id> [loc]` line, and every id must be in sets/<course>/sources.json.
// When the private corpus exists (corpus/<course>/, gitignored), each `s<N>` / `p<N>` location
// must also exist as a `## Slide N` / `## Page N` heading in the matching corpus file, whose
// first line is `# <id> ...`. --list prints `corpus/...md:LINE` for every source.
// Without the corpus (e.g. public CI) that part is skipped.
// Graphs: every ```graph block must parse, its `# check:` assertions must hold and its click
// regions must not overlap (see js/graphCheck.js); a question with graph options needs a graph
// for every option. Exits 1 on any error.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkGraph, checkQuestion, graphBlocks } from '../js/graphCheck.js';
import { parseTask } from '../js/modelling.js';
import { parseSet } from '../js/parser.js';
import { readIndex } from '../js/sets.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const LOCATION = /^([sp])(\d+)(?:[-–](\d+))?$/;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name.startsWith('_')) return [];
    return statSync(path).isDirectory() ? walk(path) : path.endsWith('.md') ? [path] : [];
  });
}

// Maps each source id to { file, headings: Map<"Slide 12", line> } from the corpus.
function readCorpus(dir) {
  const docs = new Map();
  for (const file of walk(dir)) {
    const lines = readFileSync(file, 'utf8').split('\n');
    const id = lines[0].match(/^# (\S+)/)?.[1];
    if (!id) continue;
    const headings = new Map();
    lines.forEach((line, i) => {
      const match = line.match(/^## ((?:Slide|Page) \d+)\s*$/);
      if (match) headings.set(match[1], i + 1);
    });
    docs.set(id, { file: relative(ROOT, file), headings });
  }
  return docs;
}

export function checkCourse(course, { list = false, log = console.log } = {}) {
  const index = readIndex(JSON.parse(readFileSync(join(ROOT, 'sets/index.json'), 'utf8')), { drafts: true });
  const entry = index.courses.find((c) => c.id === course);
  if (!entry) throw new Error(`unknown course ${course}`);
  const catalogue = JSON.parse(readFileSync(join(ROOT, `sets/${course}/sources.json`), 'utf8'));
  const corpusDir = join(ROOT, 'corpus', course);
  const corpus = existsSync(corpusDir) ? readCorpus(corpusDir) : null;
  let errors = 0;
  let questions = 0;
  let bookOnly = 0;
  const error = (where, message) => {
    errors += 1;
    log(`ERROR ${where}: ${message}`);
  };

  const checkSource = (where, { doc, loc }) => {
    if (!Object.hasOwn(catalogue, doc)) {
      error(where, `unknown source id ${doc}`);
      return;
    }
    if (!corpus) return;
    const target = corpus.get(doc);
    if (!target) {
      error(where, `${doc} has no corpus file`);
      return;
    }
    const parts = loc.split(/\s*,\s*/).filter(Boolean);
    if (!parts.length && list) log(`${where}  ${doc} -> ${target.file}`);
    for (const part of parts) {
      const match = part.match(LOCATION);
      if (!match) {
        error(where, `${doc}: cannot read location "${part}" (use s12, s12-14, p7 or p7-9, separated by commas)`);
        continue;
      }
      const unit = match[1] === 's' ? 'Slide' : 'Page';
      const first = Number(match[2]);
      const last = Number(match[3] ?? match[2]);
      if (last < first) error(where, `${doc} ${part}: range is reversed`);
      for (const n of new Set([first, last])) {
        if (!target.headings.has(`${unit} ${n}`)) error(where, `${doc} ${part}: no "## ${unit} ${n}" in ${target.file}`);
      }
      if (list && target.headings.has(`${unit} ${first}`)) {
        log(`${where}  ${doc} ${part} -> ${target.file}:${target.headings.get(`${unit} ${first}`)}`);
      }
    }
  };

  const files = entry.files.filter((file) => file.startsWith(`${course}/`));
  const legacy = entry.files.filter((file) => !file.startsWith(`${course}/`));
  if (legacy.length) log(`skipped (not in sets/${course}/): ${legacy.join(', ')}`);

  let graphs = 0;
  for (const file of files) {
    const text = readFileSync(join(ROOT, 'sets', file), 'utf8');
    const set = parseSet(text);
    // A draft course may still have empty chapters.
    for (const { line, code } of set.errors) if (!(entry.draft && code === 'err.noQuestions')) error(`sets/${file}:${line}`, code);
    for (const block of graphBlocks(text)) {
      graphs += 1;
      for (const { line, message } of checkGraph(block.lines)) error(`sets/${file}:${block.line + Math.max(0, line - 1)}`, `graph: ${message}`);
    }
    for (const q of set.questions) {
      const message = checkQuestion(q);
      if (message) error(`sets/${file}:${q.line}`, message);
    }
    for (const q of set.questions) {
      questions += 1;
      const where = `sets/${file}:${q.line}`;
      if (!q.sources.length) error(where, 'no source');
      if (entry.primary !== 'book' && q.sources.length && q.sources.every(({ doc }) => Object.hasOwn(catalogue, doc) && catalogue[doc].kind === 'book')) bookOnly += 1;
      for (const source of q.sources) checkSource(where, source);
    }
  }

  // Modelling tasks: header sources and checklist sources.
  let checks = 0;
  for (const file of entry.modelling ?? []) {
    const task = parseTask(readFileSync(join(ROOT, 'sets', file), 'utf8'));
    for (const message of task.errors) error(`sets/${file}`, message);
    if (!task.sources.length) error(`sets/${file}`, 'no source');
    for (const source of task.sources) checkSource(`sets/${file}`, source);
    task.checklist.forEach((item, i) => {
      checks += 1;
      if (item.source) checkSource(`sets/${file} checklist ${i + 1}`, item.source);
    });
  }

  log(
    `${course}: ${files.length} files, ${questions} questions, ${graphs} graphs, ${bookOnly} book-only, ` +
      `${entry.modelling?.length ?? 0} modelling tasks (${checks} checklist items), ${errors} errors` +
      (corpus ? '' : ' (corpus not found: slide and page checks skipped)'),
  );
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [course, ...flags] = process.argv.slice(2);
  if (!course) {
    console.error('usage: node scripts/check-set.js <course> [--list]');
    process.exit(2);
  }
  process.exitCode = checkCourse(course, { list: flags.includes('--list') }) ? 1 : 0;
}
