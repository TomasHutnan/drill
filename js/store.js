// Thin wrapper around localStorage; all progress lives here.
const PREFIX = 'drill.';
// Saved attempts are kept within a size budget rather than a count: the review schedule is
// computed from them, and short review sessions are small (a full 179-question run is ~18 KB,
// a 5-question review under 1 KB). localStorage allows ~5 MB per site, shared with imported
// sets, modelling solutions and the running session, so attempts may use about 3 MB.
export const ATTEMPTS_BUDGET = 3_000_000; // characters of JSON
const MAX_ATTEMPTS = 2000; // per set, a sanity limit only
const BACKUP_KEYS = ['attempts', 'imported', 'options', 'modelling', 'exams'];

export function load(key, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export const save = (key, value) => localStorage.setItem(PREFIX + key, JSON.stringify(value));

export const remove = (key) => localStorage.removeItem(PREFIX + key);

export const attemptsOf = (setId) => load('attempts', {})[setId] ?? [];

// Adds an attempt; while over budget, drops the oldest attempt of any set (never the new one).
export function addAttempt(attempt, budget = ATTEMPTS_BUDGET) {
  const all = load('attempts', {});
  all[attempt.setId] = [...(all[attempt.setId] ?? []), attempt].slice(-MAX_ATTEMPTS);
  let size = JSON.stringify(all).length;
  while (size > budget) {
    const oldest = Object.values(all)
      .flatMap((list) => list.map((a, i) => ({ list, i, date: String(a.date ?? '') })))
      .filter(({ list, i }) => list[i] !== attempt)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!oldest) break;
    size -= JSON.stringify(oldest.list[oldest.i]).length + 1;
    oldest.list.splice(oldest.i, 1);
  }
  for (const [setId, list] of Object.entries(all)) if (!list.length) delete all[setId];
  save('attempts', all);
}

// Exam dates, per course (or per set outside a course), as YYYY-MM-DD.
export const examOf = (key) => {
  const day = load('exams', {})[key];
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
};

export function setExam(key, day) {
  const exams = load('exams', {});
  if (day) exams[key] = day;
  else delete exams[key];
  save('exams', exams);
}

export function clearAttempts(setId) {
  const all = load('attempts', {});
  delete all[setId];
  save('attempts', all);
}

export function createBackup() {
  const data = Object.fromEntries(BACKUP_KEYS.map((key) => [key, load(key)]).filter(([, value]) => value != null));
  return { app: 'drill', version: 1, data };
}

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function isValidBackup(backup) {
  if (backup?.app !== 'drill' || !isRecord(backup.data)) return false;
  const { attempts = {}, imported = [], options = {}, modelling = {}, exams = {} } = backup.data;
  return (
    isRecord(attempts) &&
    Object.values(attempts).every(Array.isArray) &&
    Array.isArray(imported) &&
    isRecord(options) &&
    isRecord(modelling) &&
    isRecord(exams)
  );
}

function writeBackup(data) {
  for (const key of BACKUP_KEYS) {
    if (key in data) save(key, data[key]);
    else remove(key);
  }
}

// Replaces the saved progress. Returns false, changing nothing, if the backup is invalid.
export function restoreBackup(backup) {
  if (!isValidBackup(backup)) return false;
  const previous = createBackup().data;
  try {
    writeBackup(backup.data);
    return true;
  } catch (error) {
    writeBackup(previous);
    throw error;
  }
}
