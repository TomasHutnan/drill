// Creates quiz sessions and turns finished ones into stored attempts.
import { grade, isMistake, questionStats, round } from './grading.js';
import { dayOf, dueQuestions, newQuestions, reviewState } from './review.js';

export const DEFAULTS = {
  shuffleQuestions: true,
  shuffleAnswers: true,
  pool: 'all',
  count: 0,
  time: 0,
  feedback: 'end',
  mode: 'question',
  points: 1,
  penalty: 0,
  floor: false,
  confidence: true,
  style: 'all',
  layout: 'one',
  testTime: 0,
};

// layout: one (a question at a time) | all (the whole test on one page, like a paper exam).
// The page layout always shows answers at the end, and its time limit (testTime, in minutes) is
// for the whole test instead of per question.
export const pageMode = (cfg) => cfg.layout === 'all';

export const timeLimit = (cfg) => (pageMode(cfg) ? cfg.testTime * 60 : cfg.time) || null;

// Whether the learner gave any answer yet (a typed note counts for [recall]).
export function isAnswered(q, item) {
  const answer = item.answer;
  if (q.type === 'recall') return !!item.draft?.trim() || Array.isArray(answer);
  if (q.type === 'number') return !!answer?.[0]?.trim();
  if (q.type === 'cloze') return !!answer?.some((choice) => choice != null);
  if (q.type === 'order') return answer != null;
  return !!answer?.length;
}

export function shuffle(list) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Ordering questions must never start out already solved.
function scramble(list) {
  let result;
  do result = shuffle(list);
  while (result.every((value, i) => value === list[i]));
  return result;
}

// Interactive questions need the app: a [click] question or one with graphs as options.
// Everything else could appear on a paper exam ("exam style").
export const isInteractive = (q) => q.type === 'click' || !!q.optionGraphs;

export const STYLES = ['all', 'exam', 'interactive'];

// True when a set has both styles, so the style filter is worth showing.
export const hasBothStyles = (questions) => questions.some(isInteractive) && !questions.every(isInteractive);

// The questions of the chosen parts (files) of a multi-file set (all of them when none are chosen),
// in the chosen style.
export function inParts(set, parts, style = 'all') {
  const questions = set.parts && parts ? set.questions.filter((q) => parts.includes(q.part)) : set.questions;
  if (style === 'exam') return questions.filter((q) => !isInteractive(q));
  if (style === 'interactive') return questions.filter(isInteractive);
  return questions;
}

// Exam dates belong to a course; a set outside a course has its own.
export const examKey = (set) => set.course?.id ?? set.id;

export function mistakes(set, attempts, parts, style) {
  const stats = questionStats(attempts);
  return inParts(set, parts, style).filter((q) => isMistake(stats.get(q.id)));
}

// pool: all | wrong (last answer not correct) | due (spaced repetition) | new (never answered).
// Due questions are taken most urgent first, so a question count keeps the urgent ones.
export function createSession(set, cfg, attempts, { exam = null, today = dayOf(Date.now()) } = {}) {
  const questions = inParts(set, cfg.parts, cfg.style);
  let pool;
  if (cfg.pool === 'wrong') pool = mistakes(set, attempts, cfg.parts, cfg.style);
  else if (cfg.pool === 'due') pool = dueQuestions(questions, reviewState(attempts, exam), today);
  else if (cfg.pool === 'new') pool = newQuestions(questions, reviewState(attempts, exam));
  else pool = questions;
  if (cfg.pool === 'due') {
    if (cfg.count) pool = pool.slice(0, cfg.count);
    if (cfg.shuffleQuestions) pool = shuffle(pool);
  } else {
    if (cfg.shuffleQuestions) pool = shuffle(pool);
    if (cfg.count) pool = pool.slice(0, cfg.count);
  }

  const items = pool.map((q) => {
    const indices = q.options.map((_, i) => i);
    const opts = q.type === 'order' ? scramble(indices) : cfg.shuffleAnswers && q.type !== 'click' ? shuffle(indices) : indices;
    return { id: q.id, opts, answer: null, checked: false };
  });
  return { setId: set.id, cfg, items, pos: 0, left: timeLimit(cfg), paused: false };
}

export function finishSession(session, set) {
  const items = session.items.map(({ id, answer, confidence }) => ({
    id,
    answer,
    ...(confidence && { confidence }),
    ...grade(set.byId.get(id), answer, session.cfg),
  }));
  return {
    id: Date.now(),
    setId: set.id,
    date: new Date().toISOString(),
    cfg: session.cfg,
    items,
    score: round(items.reduce((sum, item) => sum + item.earned, 0)),
    max: round(items.reduce((sum, item) => sum + item.max, 0)),
  };
}
