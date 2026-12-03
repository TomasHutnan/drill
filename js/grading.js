// Scoring and per-question statistics. Answers are arrays of option indices.

export const round = (value) => +value.toFixed(2);

export const percent = (score, max) => (max > 0 ? Math.round((Math.max(0, score) / max) * 100) : 0);

function matches(q, answer) {
  if (q.type === 'order') return answer.filter((option, i) => option === q.correct[i]).length;
  return answer.filter((option) => q.correct.includes(option)).length;
}

// Exam-style questions ([exact], [sum]) are always worth this much, whatever the set's settings.
export const EXAM_POINTS = 3.5;
const STEP = 0.5;

// Splits `total` into `count` shares in STEP units that add up to `total` exactly.
// Uneven shares go to the first options: the exam does not say which option gets the larger share.
export function shares(total, count) {
  const units = Math.round(total / STEP);
  const base = Math.floor(units / count);
  return Array.from({ length: count }, (_, i) => (base + (i < units % count ? 1 : 0)) * STEP);
}

// Points for ticking each option of a [sum] question, indexed like q.options.
export function sumValues(q) {
  const wrong = q.options.map((_, i) => i).filter((i) => !q.correct.includes(i));
  const plus = shares(EXAM_POINTS, q.correct.length);
  const minus = shares(EXAM_POINTS, wrong.length || 1);
  const values = [];
  q.correct.forEach((option, i) => (values[option] = plus[i]));
  wrong.forEach((option, i) => (values[option] = -minus[i]));
  return values;
}

function gradeExam(q, answer, floor) {
  const max = EXAM_POINTS;
  if (!answer?.length) return { status: 'skipped', earned: 0, max };
  const correct = answer.length === q.correct.length && answer.every((option) => q.correct.includes(option));
  if (q.type === 'exact') return { status: correct ? 'correct' : 'wrong', earned: correct ? max : 0, max };
  const values = sumValues(q);
  const raw = answer.reduce((sum, option) => sum + values[option], 0);
  const status = correct ? 'correct' : raw > 0 ? 'partial' : 'wrong';
  return { status, earned: floor ? Math.max(0, raw) : raw, max };
}

export function grade(q, answer, { mode, points, penalty, floor }) {
  if (q.type === 'exact' || q.type === 'sum') return gradeExam(q, answer, floor);
  const perAnswer = mode === 'answer' && q.type !== 'single';
  const max = points * (perAnswer ? q.correct.length : 1);
  if (!answer?.length) return { status: 'skipped', earned: 0, max };

  const hits = matches(q, answer);
  const misses = answer.length - hits;
  const correct = hits === q.correct.length && !misses;
  const raw = perAnswer ? hits * points - misses * penalty : correct ? points : -penalty;
  const partial = perAnswer && hits > 0 && raw >= 0;
  const status = correct ? 'correct' : partial ? 'partial' : 'wrong';
  return { status, earned: floor ? Math.max(0, raw) : raw, max };
}

// Map of question id -> { seen, right, last } across attempts (oldest first).
export function questionStats(attempts) {
  const stats = new Map();
  for (const { items } of attempts) {
    for (const { id, status } of items) {
      const stat = stats.get(id) ?? { seen: 0, right: 0, last: null };
      stat.seen += 1;
      stat.right += status === 'correct' ? 1 : 0;
      stat.last = status;
      stats.set(id, stat);
    }
  }
  return stats;
}

export const isMistake = (stat) => !!stat && stat.last !== 'correct';
