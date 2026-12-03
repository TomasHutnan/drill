// Modelling tasks: parsing, the review prompt for an LLM, PlantUML links and weak spots.
// Format (README.md): header lines (title, diagram, minutes, @ sources), then ## Task,
// optional ## Given, ## Model solution and ## Checklist.

const SECTIONS = { task: 'task', given: 'given', 'model solution': 'solution', checklist: 'checklist' };
const ITEM = /^-\s+\(([\w-]+)\)\s+(.+?)(?:\s+@\s+(\S+)(?:\s+(.+))?)?$/;
const FENCE = /```plantuml\n([\s\S]*?)\n```/;

export function parseTask(text) {
  const task = { title: '', diagram: '', minutes: 0, sources: [], task: '', given: '', solution: '', notes: '', checklist: [], errors: [] };
  const parts = { head: [] };
  let current = 'head';
  for (const line of text.split(/\r?\n/)) {
    const heading = line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      const name = heading[1].toLowerCase();
      current = Object.hasOwn(SECTIONS, name) ? SECTIONS[name] : undefined;
      if (!current) task.errors.push(`unknown section: ${heading[1]}`);
      current ??= 'ignored';
      parts[current] = [];
    } else {
      (parts[current] ??= []).push(line);
    }
  }
  for (const line of parts.head) {
    const meta = line.match(/^(title|diagram|minutes):\s*(.+)$/);
    const source = line.match(/^@\s+(\S+)(?:\s+(.+))?$/);
    if (meta) task[meta[1]] = meta[1] === 'minutes' ? Number(meta[2]) || 0 : meta[2].trim();
    else if (source) task.sources.push({ doc: source[1], loc: source[2] ?? '' });
  }
  const body = (name) => (parts[name] ?? []).join('\n').trim();
  task.task = body('task');
  task.given = body('given').match(FENCE)?.[1] ?? '';
  const solution = body('solution');
  task.solution = solution.match(FENCE)?.[1] ?? '';
  task.notes = solution.replace(FENCE, '').trim();
  for (const line of parts.checklist ?? []) {
    if (!line.trim()) continue;
    const item = line.match(ITEM);
    if (!item) {
      task.errors.push(`bad checklist item: ${line}`);
      continue;
    }
    const [, category, itemText, doc, loc] = item;
    task.checklist.push({ category, text: itemText, source: doc && doc !== 'task' ? { doc, loc: loc ?? '' } : null });
  }
  if (!task.title) task.errors.push('missing title');
  if (!task.task) task.errors.push('missing ## Task');
  if (!task.solution) task.errors.push('missing model solution (```plantuml block)');
  if (!task.checklist.length) task.errors.push('missing checklist');
  return task;
}

// A prompt to paste into an LLM together with one's own solution (text or a photo).
export function reviewPrompt(task, { solution = '', includeModel = true, course = '' } = {}) {
  const block = (code) => '```plantuml\n' + code + '\n```';
  const lines = [
    `Please review my solution to a UML modelling exercise${course ? ` for ${course}` : ''}.`,
    'The exam grades the diagram for correct UML notation and for modelling every requirement correctly.',
    '',
    `# Task: ${task.title}`,
    `Diagram to draw: ${task.diagram}. Time: about ${task.minutes} minutes.`,
    '',
    task.task,
  ];
  if (task.given) lines.push('', '## Given diagram', '', block(task.given));
  lines.push('', '## My solution', '', solution.trim() ? (/@startuml/.test(solution) ? block(solution.trim()) : solution.trim()) : '(attached as an image)');
  if (includeModel) {
    lines.push('', '## Model solution (one correct answer; other models can be equally correct)', '', block(task.solution));
    if (task.notes) lines.push('', task.notes);
  }
  lines.push(
    '',
    '## Checklist',
    '',
    ...task.checklist.map((item, i) => `${i + 1}. (${item.category}) ${item.text}`),
    '',
    '## What I need from you',
    '',
    '1. Every mistake in my solution: UML notation errors and modelling errors, each naming the element and saying why it is wrong.',
    '2. The checklist item by item: pass, fail or not applicable, with a short reason for each fail.',
    '3. Where my solution differs from the model solution but is still correct, say so instead of marking it wrong.',
    '4. An estimate of the points out of 35, graded strictly like an exam, and the two or three changes that would gain the most.',
    'Do not redraw my whole diagram; point to the parts to fix.',
  );
  return lines.join('\n');
}

// PlantUML server link: deflate, then PlantUML's own base64 alphabet.
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';

export function encode64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [b1, b2 = 0, b3 = 0] = bytes.subarray(i, i + 3);
    out += ALPHABET[b1 >> 2] + ALPHABET[((b1 & 3) << 4) | (b2 >> 4)] + ALPHABET[((b2 & 15) << 2) | (b3 >> 6)] + ALPHABET[b3 & 63];
  }
  return out;
}

export async function plantumlUrl(source, format = 'svg') {
  const stream = new Blob([source]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  return `https://www.plantuml.com/plantuml/${format}/${encode64(bytes)}`;
}

// A self-check stores the checklist item texts it covered and those that passed, so editing
// a checklist later does not move old results onto other items.
export const selfCheck = (task, passedTexts, date = new Date().toISOString()) => ({
  date,
  items: task.checklist.map((item) => item.text),
  passed: passedTexts,
  total: task.checklist.length,
});

// Saved progress may come from an older version or a hand-edited backup: keep only what is well formed.
export function cleanProgress(progress) {
  const texts = (list) => (Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []);
  const clean = {};
  for (const [id, entry] of Object.entries(progress && typeof progress === 'object' ? progress : {})) {
    if (id === '__proto__' || !entry || typeof entry !== 'object') continue;
    const history = (Array.isArray(entry.history) ? entry.history : [])
      .filter((c) => c && typeof c === 'object' && typeof c.date === 'string')
      .map((c) => ({ date: c.date, items: texts(c.items), passed: texts(c.passed), total: Number(c.total) || 0 }));
    clean[id] = { solution: typeof entry.solution === 'string' ? entry.solution : '', history };
  }
  return clean;
}

// Categories missed most often across saved self-checks: [[category, misses, checks]], worst first.
// Only items that existed when a check was saved count for it.
export function weakSpots(tasks, progress) {
  const counts = new Map();
  for (const task of tasks) {
    for (const check of progress[task.id]?.history ?? []) {
      for (const item of task.checklist) {
        if (!check.items.includes(item.text)) continue;
        const entry = counts.get(item.category) ?? [0, 0];
        entry[1] += 1;
        if (!check.passed.includes(item.text)) entry[0] += 1;
        counts.set(item.category, entry);
      }
    }
  }
  return [...counts]
    .map(([category, [misses, checks]]) => [category, misses, checks])
    .filter(([, misses]) => misses > 0)
    .sort((a, b) => b[1] / b[2] - a[1] / a[2] || b[1] - a[1]);
}
