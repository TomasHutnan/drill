// Registry of question sets: built-in ones from sets/ plus imported ones.
import { parseTask } from './modelling.js';
import { hash, parseSet } from './parser.js';
import { clearAttempts, load, save } from './store.js';

const sets = new Map();
const tasks = new Map();
let courses = [];
let failed = false;

function add(set) {
  sets.set(set.id, { ...set, byId: new Map(set.questions.map((q) => [q.id, q])) });
}

function register(id, text, fallbackTitle, imported, course = null) {
  const parsed = parseSet(text);
  if (!parsed.errors.length) add({ ...parsed, id, title: parsed.title || fallbackTitle, imported, course });
  return parsed.errors;
}

// Joins several parsed files into one set. Each file is a part the user can switch on or off;
// its questions carry `part` (the file) and the file's `tags`. Settings: the first file to set one wins.
export function combineParts(id, title, parts) {
  // A question repeated in another file keeps its first place (ids must be unique within a set).
  const seen = new Set();
  const questions = parts
    .flatMap(({ file, parsed }) => parsed.questions.map((q) => ({ ...q, part: file, tags: parsed.tags })))
    .filter((q) => !seen.has(q.id) && seen.add(q.id));
  questions.forEach((q, i) => (q.number = i + 1));
  return {
    id,
    title,
    options: Object.assign({}, ...parts.map(({ parsed }) => parsed.options).toReversed()),
    parts: parts.map(({ file, parsed }) => ({
      file,
      title: parsed.title || file,
      tags: parsed.tags,
      count: questions.filter((q) => q.part === file).length,
    })),
    questions,
  };
}

async function fetchText(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.text();
}

// sets/index.json is either a list of files or { sets: [...], courses: [{ id, title, semester, sets }] }.
// A course set is a file, or { id, title, files } for one set made of several files (parts).
// A course may have sets/<id>/sources.json mapping source ids to { title, kind }.
// A course with "draft": true is still being written: the site leaves it out (drafts: false),
// scripts/check-set.js checks it (drafts: true).
export function readIndex(index, { drafts = false } = {}) {
  if (Array.isArray(index)) return { files: index, courses: [] };
  const list = (index.courses ?? []).filter((course) => drafts || !course.draft).map((course) => {
    const entries = course.sets ?? [];
    return { ...course, sets: entries, files: entries.flatMap((entry) => (typeof entry === 'string' ? [entry] : entry.files)) };
  });
  return { files: [...(index.sets ?? []), ...list.flatMap((course) => course.files)], courses: list };
}

async function fetchSources(course) {
  const response = await fetch(`sets/${course.id}/sources.json`);
  return response.ok ? response.json() : {};
}

export async function loadSets() {
  try {
    const index = readIndex(JSON.parse(await fetchText('sets/index.json')));
    const [texts, sources] = await Promise.all([
      Promise.all(index.files.map((file) => fetchText(`sets/${file}`))),
      Promise.all(index.courses.map(fetchSources)),
    ]);
    courses = index.courses.map((course, i) => ({ ...course, sources: sources[i] }));
    const parsed = new Map(index.files.map((file, i) => [file, parseSet(texts[i])]));
    for (const [file, { errors }] of parsed) if (errors.length) throw new Error(`${file}: ${JSON.stringify(errors)}`);
    const grouped = new Set(courses.flatMap((c) => c.sets.filter((entry) => typeof entry !== 'string').flatMap((g) => g.files)));
    for (const file of index.files.filter((f) => !grouped.has(f))) {
      const course = courses.find((c) => c.sets.includes(file)) ?? null;
      register(file, texts[index.files.indexOf(file)], file.replace(/\.txt$/, ''), false, course);
    }
    for (const course of courses) {
      for (const group of course.sets.filter((entry) => typeof entry !== 'string')) {
        const parts = group.files.map((file) => ({ file, parsed: parsed.get(file) }));
        add({ ...combineParts(group.id, group.title, parts), imported: false, course });
      }
    }
    await loadTasks(courses);
  } catch (error) {
    failed = true;
    console.error(error);
  }
  for (const { id, text, title } of load('imported', [])) register(id, text, title, true);
}

// A course's `modelling` list names its modelling tasks (sets/<course>/modelling/*.txt).
async function loadTasks(list) {
  const files = list.flatMap((course) => (course.modelling ?? []).map((file) => [course, file]));
  // A broken task is skipped (and logged) rather than taking the question sets down with it.
  const texts = await Promise.all(files.map(([, file]) => fetchText(`sets/${file}`).catch((error) => error)));
  files.forEach(([course, file], i) => {
    if (texts[i] instanceof Error) return console.error(texts[i]);
    const task = parseTask(texts[i]);
    if (task.errors.length) return console.error(`${file}: ${task.errors.join('; ')}`);
    tasks.set(file, { ...task, id: file, course });
  });
}

export const loadFailed = () => failed;
export const tasksOf = (courseId) => [...tasks.values()].filter((task) => task.course.id === courseId);
export const getTask = (id) => tasks.get(id);
export const allSets = () => [...sets.values()];
export const allCourses = () => courses;
export const getSet = (id) => sets.get(id);

// Returns parse errors; on success the set is available under the returned id.
export async function importSet(file) {
  const text = await file.text();
  const id = `import-${hash(text)}`;
  const title = file.name.replace(/\.\w+$/, '');
  const errors = register(id, text, title, true);
  if (!errors.length) {
    save('imported', [...load('imported', []).filter((set) => set.id !== id), { id, text, title }]);
  }
  return { id, errors };
}

export function deleteImported(id) {
  save('imported', load('imported', []).filter((set) => set.id !== id));
  clearAttempts(id);
  sets.delete(id);
}
