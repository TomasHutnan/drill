// Parses the plain-text question format documented in README.md.
import { parseBlanks, parseExpected } from './answers.js';
import { parseGraph } from './graph.js';
import { splitRich } from './rich.js';

const HEADER = /^\[(single|multi|order|exact|sum|click|cloze|number|recall)\]\s*(.*)$/i;
const OPTION = /^([-*])\s+(.+)$/;
const EXPLANATION = /^>\s*(.*)$/;
const SOURCE = /^@\s+(\S+)(?:\s+(.+))?$/;
// [number]: `= 0.375`, `= 3/8 ± 0.001`, `= undef` (alternatives on separate lines).
const EXPECTED = /^=\s*(.+)$/;
const PIN = /^#\s*id:\s*(\S+)\s*$/;
const METADATA = /^(\w+):\s*(.+)$/;
// A fenced block (```graph, ```, …): its lines are read as they are, so `- `, `#`, `>` or `@`
// inside it is not an option, comment, explanation or source.
const FENCE_OPEN = /^```\s*([\w-]*)\s*$/;
const FENCE_CLOSE = /^```\s*$/;

// Settings a set file may preset in its metadata: a value type or the allowed values.
const OPTIONS = {
  __proto__: null,
  shuffleQuestions: 'boolean',
  shuffleAnswers: 'boolean',
  floor: 'boolean',
  count: 'number',
  time: 'number',
  points: 'number',
  penalty: 'number',
  testTime: 'number',
  feedback: ['end', 'immediate'],
  layout: ['one', 'all'],
  mode: ['question', 'answer'],
  decimal: ['dot', 'comma'],
};
const BOOLEANS = { __proto__: null, yes: true, true: true, no: false, false: false };

function parseOption(key, value) {
  const kind = OPTIONS[key];
  if (kind === 'boolean') return BOOLEANS[value.toLowerCase()];
  if (kind === 'number') {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : undefined;
  }
  return kind?.includes(value) ? value : undefined;
}

export function hash(text) {
  let h = 0x811c9dc5;
  for (const char of text) h = Math.imul(h ^ char.codePointAt(0), 16777619);
  return (h >>> 0).toString(36);
}

function validate(q) {
  if (!q.text) return 'err.emptyQuestion';
  if (q.type === 'cloze') return validateCloze(q);
  if (q.type === 'number') return q.options.length ? 'err.unexpected' : q.expected.length ? undefined : 'err.number';
  if (q.type === 'recall') return !q.options.length ? 'err.recallPoints' : !q.explanation ? 'err.recallAnswer' : undefined;
  if (q.expected.length) return 'err.unexpected';
  if (q.options.length < 2) return 'err.tooFewOptions';
  if (q.type === 'single' && q.correct.length !== 1) return 'err.single';
  if (['multi', 'exact', 'sum'].includes(q.type) && !q.correct.length) return 'err.multi';
  if (q.type === 'order' && q.correct.length) return 'err.order';
  if (q.type === 'click') return validateClick(q);
}

// [cloze]: blanks `{a|*b|c}` in the text, no option lines; each blank has 2+ options and one `*`.
function validateCloze(q) {
  if (q.options.length) return 'err.unexpected';
  if (!q.blanks.length) return 'err.clozeBlanks';
  if (q.blanks.some((blank) => blank.options.length < 2 || blank.correct < 0 || blank.options.some((option) => !option))) return 'err.clozeBlank';
}

// A [click] question's options name targets (`region` or `target`) of the graph in its text:
// `* R2 Deadweight loss` -> option text "Deadweight loss", target "R2".
function validateClick(q) {
  if (!q.correct.length) return 'err.multi';
  const graph = splitRich(q.text).find((block) => block.type === 'block' && block.lang === 'graph');
  if (!graph) return 'err.clickGraph';
  const names = new Set(
    parseGraph(graph.lines).panels.flatMap((panel) => panel.items.filter((i) => i.kind === 'region' || i.kind === 'target').map((i) => i.name)),
  );
  if (q.targets.some((name) => !names.has(name))) return 'err.clickTarget';
  if (new Set(q.targets).size !== q.targets.length) return 'err.clickTarget';
}

export function parseSet(text) {
  const set = { title: '', tags: [], options: {}, questions: [], errors: [] };
  const fail = (line, code) => set.errors.push({ line, code });
  let q = null;
  let block = null;

  // A block before the first answer belongs to the question text; a ```graph block right after
  // an option line (before its notes) is that option's graph.
  function closeBlock() {
    const { lang, lines, target } = block;
    if (target === 'text') q.text = [q.text, ['```' + lang, ...lines, '```'].join('\n')].filter(Boolean).join('\n');
    else if (typeof target === 'number') {
      q.optionGraphs ??= [];
      q.optionGraphs[target] = lines.join('\n');
      q.noteFor = target;
    }
    block = null;
  }

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    const no = index + 1;
    if (block) {
      if (FENCE_CLOSE.test(line)) closeBlock();
      else block.lines.push(line);
      return;
    }
    const fence = q && line.match(FENCE_OPEN);
    if (fence) {
      const option = q.type !== 'click' && q.noteFor !== undefined && q.notes[q.noteFor] === undefined && fence[1] === 'graph' ? q.noteFor : null;
      const target = !q.options.length ? 'text' : option ?? 'none';
      if (target === 'none') fail(no, 'err.unexpected');
      if (option !== null && q.optionGraphs?.[option] !== undefined) fail(no, 'err.unexpected');
      block = { lang: fence[1], lines: [], target, line: no };
      q.noteFor = undefined;
      return;
    }
    // `# id: <id>` keeps a question's old id (and so its statistics) after its text was edited,
    // e.g. when formulas were rewritten as `$…$`. It is a comment to older versions of the app.
    const pin = q && line.match(PIN);
    if (pin) {
      q.pinnedId = pin[1];
      return;
    }
    if (!line || line.startsWith('#')) return;

    const header = line.match(HEADER);
    if (header) {
      q = { type: header[1].toLowerCase(), text: header[2], options: [], correct: [], expected: [], explanation: '', notes: [], sources: [], line: no };
      set.questions.push(q);
      return;
    }
    if (!q) {
      const metadata = line.match(METADATA);
      if (!metadata) {
        fail(no, 'err.outside');
      } else if (metadata[1] === 'title') {
        set.title ||= metadata[2];
      } else if (metadata[1] === 'tags') {
        set.tags.push(...metadata[2].split(',').map((tag) => tag.trim()).filter(Boolean));
      } else {
        const value = parseOption(metadata[1], metadata[2]);
        if (value === undefined) fail(no, 'err.metadata');
        else set.options[metadata[1]] = value;
      }
      return;
    }

    // Sources are not part of the question id, so adding or fixing one keeps its statistics.
    const source = line.match(SOURCE);
    if (source) {
      q.sources.push({ doc: source[1], loc: source[2] ?? '' });
      return;
    }

    const expected = line.match(EXPECTED);
    if (expected && q.type === 'number') {
      q.expected.push(parseExpected(expected[1]));
      q.noteFor = undefined;
      return;
    }

    const option = line.match(OPTION);
    const explanation = line.match(EXPLANATION);
    // An indented `>` line right after an option (or its previous note) explains that option.
    const noteFor = q.noteFor;
    q.noteFor = undefined;
    if (option) {
      if (option[1] === '*') q.correct.push(q.options.length);
      q.noteFor = q.options.length;
      if (q.type === 'click') {
        const [, target, label] = option[2].match(/^(\S+)\s*(.*)$/);
        q.targets = [...(q.targets ?? []), target];
        q.options.push(label || target);
      } else q.options.push(option[2]);
    } else if (explanation && noteFor !== undefined && /^\s/.test(raw)) {
      q.notes[noteFor] = [q.notes[noteFor], explanation[1]].filter(Boolean).join('\n');
      q.noteFor = noteFor;
    } else if (explanation) {
      q.explanation = [q.explanation, explanation[1]].filter(Boolean).join('\n');
    } else if (!q.options.length) {
      q.text = [q.text, line].filter(Boolean).join('\n');
    } else {
      fail(no, 'err.unexpected');
    }
  });

  if (block) {
    fail(block.line, 'err.unclosedBlock');
    block = null;
  }

  set.questions.forEach((question, index) => {
    delete question.noteFor;
    if (question.type === 'cloze') question.blanks = parseBlanks(question.text);
    const error = validate(question);
    if (error) fail(question.line, error);
    // [order] and [recall]: every item is expected (in order / as a key point of the answer).
    if (question.type === 'order' || question.type === 'recall') question.correct = question.options.map((_, i) => i);
    question.number = index + 1;
    // Option graphs are part of the question; without them the id stays as it always was.
    const key = [question.type, question.text, question.options, question.correct];
    if (question.optionGraphs) key.push(question.options.map((_, i) => question.optionGraphs[i] ?? null));
    if (question.targets) key.push(question.targets);
    if (question.expected.length) key.push(question.expected.map((e) => [e.source, e.tol]));
    if (!question.expected.length) delete question.expected;
    question.id = question.pinnedId ?? hash(JSON.stringify(key));
    delete question.pinnedId;
  });
  if (!set.questions.length) fail(1, 'err.noQuestions');
  set.errors.sort((a, b) => a.line - b.line);
  return set;
}
