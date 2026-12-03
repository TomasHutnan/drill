// Registry of question sets: built-in ones from sets/ plus imported ones.
import { hash, parseSet } from './parser.js';
import { clearAttempts, load, save } from './store.js';

const sets = new Map();
let courses = [];
let failed = false;

function register(id, text, fallbackTitle, imported, course = null) {
  const parsed = parseSet(text);
  if (!parsed.errors.length) {
    const byId = new Map(parsed.questions.map((q) => [q.id, q]));
    sets.set(id, { ...parsed, id, title: parsed.title || fallbackTitle, imported, course, byId });
  }
  return parsed.errors;
}

async function fetchText(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.text();
}

// sets/index.json is either a list of files or { sets: [...], courses: [{ id, title, semester, sets }] }.
// A course may have sets/<id>/sources.json mapping source ids to { title, kind }.
export function readIndex(index) {
  if (Array.isArray(index)) return { files: index, courses: [] };
  const list = (index.courses ?? []).map((course) => ({ ...course, sets: course.sets ?? [] }));
  return { files: [...(index.sets ?? []), ...list.flatMap((course) => course.sets)], courses: list };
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
    index.files.forEach((file, i) => {
      const course = courses.find((c) => c.sets.includes(file)) ?? null;
      const errors = register(file, texts[i], file.replace(/\.txt$/, ''), false, course);
      if (errors.length) throw new Error(`${file}: ${JSON.stringify(errors)}`);
    });
  } catch (error) {
    failed = true;
    console.error(error);
  }
  for (const { id, text, title } of load('imported', [])) register(id, text, title, true);
}

export const loadFailed = () => failed;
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
