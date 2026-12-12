// Scoring and per-question statistics. Answers are arrays of option indices, except
// [cloze] (the chosen option index of each blank, or null), [number] (the typed text) and
// [recall] (the key points the learner ticked after revealing the model answer; null = not revealed).
import { matchesExpected } from './answers.js';

export const round = (value) => +value.toFixed(2);

export const percent = (score, max) => (max > 0 ? Math.round((Math.max(0, score) / max) * 100) : 0);

function matches(q, answer) {
  if (q.type === 'order') return answer.filter((option, i) => option === q.correct[i]).length;
  return answer.filter((option) => q.correct.includes(option)).length;
}

// Exam-style questions ([exact], [sum]) are always worth this much, whatever the set's settings.
export const EXAM_POINTS = 3.5;

// [sum]: +EXAM_POINTS is shared equally by the correct options and -EXAM_POINTS by the wrong ones.
// The exam rounds the shares to 0.5 steps and assigns the larger ones arbitrarily
// (2 correct: +2 and +1.5); practice uses the exact equal shares (+1.75 each), which is
// the average of what the exam can give.
function sumScore(q, answer) {
  const hits = answer.filter((option) => q.correct.includes(option)).length;
  const misses = answer.length - hits;
  const wrong = q.options.length - q.correct.length;
  const raw = (hits / q.correct.length) * EXAM_POINTS - (wrong ? (misses / wrong) * EXAM_POINTS : 0);
  return Math.round(raw * 1e6) / 1e6;
}

function gradeExam(q, answer, floor) {
  const max = EXAM_POINTS;
  if (!answer?.length) return { status: 'skipped', earned: 0, max };
  const correct = answer.length === q.correct.length && answer.every((option) => q.correct.includes(option));
  if (q.type === 'exact') return { status: correct ? 'correct' : 'wrong', earned: correct ? max : 0, max };
  const raw = sumScore(q, answer);
  const status = correct ? 'correct' : raw > 0 ? 'partial' : 'wrong';
  return { status, earned: floor ? Math.max(0, raw) : raw, max };
}

// How a choice question is answered: a [click] question with one correct target works like
// [single], with several like [multi].
export const choiceType = (q) => (q.type === 'click' ? (q.correct.length === 1 ? 'single' : 'multi') : q.type);

// [recall] is self-graded: the share of key points covered, never negative.
function gradeRecall(q, answer, points) {
  if (!Array.isArray(answer)) return { status: 'skipped', earned: 0, max: points };
  const hits = answer.filter((point) => q.correct.includes(point)).length;
  const status = hits === q.correct.length ? 'correct' : hits ? 'partial' : 'wrong';
  return { status, earned: round((points * hits) / q.correct.length), max: points };
}

// [cloze]: like a choice question with one answer per blank (per blank with mode: answer).
function gradeCloze(q, answer, { mode, points, penalty, floor }) {
  const perAnswer = mode === 'answer';
  const max = points * (perAnswer ? q.blanks.length : 1);
  const filled = (answer ?? []).map((choice, i) => [choice, i]).filter(([choice]) => choice != null);
  if (!filled.length) return { status: 'skipped', earned: 0, max };
  const hits = filled.filter(([choice, i]) => q.blanks[i]?.correct === choice).length;
  const misses = filled.length - hits;
  const correct = hits === q.blanks.length;
  const raw = perAnswer ? hits * points - misses * penalty : correct ? points : -penalty;
  const status = correct ? 'correct' : perAnswer && hits > 0 && raw >= 0 ? 'partial' : 'wrong';
  return { status, earned: floor ? Math.max(0, raw) : raw, max };
}

function gradeNumber(q, answer, { points, penalty, floor }) {
  const typed = String(answer?.[0] ?? '').trim();
  if (!typed) return { status: 'skipped', earned: 0, max: points };
  const correct = q.expected.some((expected) => matchesExpected(expected, typed));
  const raw = correct ? points : -penalty;
  return { status: correct ? 'correct' : 'wrong', earned: floor ? Math.max(0, raw) : raw, max: points };
}

export function grade(q, answer, cfg) {
  const { mode, points, penalty, floor } = cfg;
  if (q.type === 'exact' || q.type === 'sum') return gradeExam(q, answer, floor);
  if (q.type === 'recall') return gradeRecall(q, answer, points);
  if (q.type === 'cloze') return gradeCloze(q, answer, cfg);
  if (q.type === 'number') return gradeNumber(q, answer, cfg);
  const perAnswer = mode === 'answer' && choiceType(q) !== 'single';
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
