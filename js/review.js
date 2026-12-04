// Spaced repetition, computed from the saved attempts (Leitner boxes, one review a day at most counts).
//
// Box 0 is a question never answered. A right answer moves it up one box, but only when it was due
// (answering again the same day proves little); "unsure" keeps it in its box and "guess" sends it
// back to box 1. A wrong or partly right answer sends it to box 1, due tomorrow; "sure but wrong" is
// flagged, because a confident mistake is a misconception and is reviewed first.
// Before an exam the intervals shrink to at most half the days left, so everything comes up again
// before the exam day.

export const INTERVALS = [0, 1, 3, 7, 14, 30]; // days until the next review, per box
const TOP = INTERVALS.length - 1;
export const CONFIDENCE = ['sure', 'unsure', 'guess'];

const DAY = 86_400_000;

// Local calendar day as YYYY-MM-DD (reviews are planned in days, in the learner's time zone).
export function dayOf(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const toUtc = (day) => Date.UTC(...day.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0)));
export const addDays = (day, n) => new Date(toUtc(day) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((toUtc(to) - toUtc(from)) / DAY);
export const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(toUtc(value)) && addDays(value, 0) === value;

// Dates are shown and typed as dd/mm/yyyy (owner's choice), whatever the language.
export function formatDay(day) {
  const [year, month, date] = day.split('-');
  return `${date}/${month}/${year}`;
}

// "18/12/2026" (also with . or - and one-digit day or month) -> "2026-12-18"; null if not a real date.
export function parseDay(text) {
  const match = String(text).trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!match) return null;
  const day = `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return isDay(day) ? day : null;
}

function interval(box, day, exam) {
  const days = INTERVALS[box];
  if (!exam || day >= exam) return days;
  return Math.min(days, Math.max(1, Math.floor(daysBetween(day, exam) / 2)));
}

// Map of question id -> { box, last, due, reviews, lapses, sureWrong }, from attempts in any order.
export function reviewState(attempts, exam = null) {
  const state = new Map();
  const sorted = [...attempts].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  for (const attempt of sorted) {
    const day = dayOf(attempt.date);
    for (const { id, status, confidence } of attempt.items ?? []) {
      if (status === 'skipped' || !status) continue;
      const s = state.get(id) ?? { box: 0, last: null, due: null, reviews: 0, lapses: 0, sureWrong: false };
      if (status === 'correct') {
        s.sureWrong = false;
        if (confidence === 'guess') s.box = 1;
        else if (confidence === 'unsure') s.box = Math.max(s.box, 1);
        else if (s.box === 0 || day >= s.due) s.box = Math.min(s.box + 1, TOP);
      } else {
        s.box = 1;
        s.lapses += 1;
        s.sureWrong = confidence === 'sure';
      }
      s.reviews += 1;
      s.last = day;
      s.due = addDays(day, interval(s.box, day, exam));
      state.set(id, s);
    }
  }
  return state;
}

// Questions due on `today`, most urgent first: confident mistakes, then the longest overdue,
// then the lowest box.
export function dueQuestions(questions, state, today) {
  return questions
    .filter((q) => state.get(q.id)?.due <= today)
    .sort((a, b) => {
      const x = state.get(a.id);
      const y = state.get(b.id);
      return y.sureWrong - x.sureWrong || x.due.localeCompare(y.due) || x.box - y.box;
    });
}

export const newQuestions = (questions, state) => questions.filter((q) => !state.has(q.id));

// Counts for the schedule card: due today, never answered, still being learned (box 1-2), known (box 3+).
export function scheduleSummary(questions, state, today) {
  const summary = { due: 0, new: 0, learning: 0, known: 0, sureWrong: 0 };
  for (const q of questions) {
    const s = state.get(q.id);
    if (!s) {
      summary.new += 1;
      continue;
    }
    if (s.due <= today) summary.due += 1;
    if (s.sureWrong) summary.sureWrong += 1;
    if (s.box >= 3) summary.known += 1;
    else summary.learning += 1;
  }
  return summary;
}
