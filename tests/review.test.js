import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { parseSet } from '../js/parser.js';
import {
  addDays, dayOf, daysBetween, dueQuestions, isDay, newQuestions, reviewState, scheduleSummary,
} from '../js/review.js';
import { DEFAULTS, createSession, examKey, finishSession } from '../js/session.js';
import { createBackup, examOf, restoreBackup, setExam } from '../js/store.js';

// One attempt on a local calendar day (noon, so time zones cannot move it to another day).
const on = (day, items) => ({ date: new Date(`${day}T12:00:00`).toISOString(), items });
const review = (attempts, exam) => reviewState(attempts, exam).get('q');
const answer = (status, confidence) => [{ id: 'q', status, ...(confidence && { confidence }) }];

test('day arithmetic works in calendar days', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(daysBetween('2026-12-04', '2026-12-18'), 14);
  assert.equal(dayOf(new Date(2026, 2, 29, 23, 30)), '2026-03-29'); // across a DST change
  assert.equal(addDays('2026-03-28', 1), '2026-03-29');
  assert.ok(isDay('2026-12-18'));
  for (const bad of ['2026-02-30', '2026-13-01', '18.12.2026', '', null, 5]) assert.ok(!isDay(bad), bad);
});

test('right answers climb the boxes only when they were due', () => {
  const attempts = [on('2026-11-01', answer('correct'))];
  assert.deepEqual(review(attempts), { box: 1, last: '2026-11-01', due: '2026-11-02', reviews: 1, lapses: 0, sureWrong: false });
  attempts.push(on('2026-11-01', answer('correct'))); // same day again: no promotion
  assert.equal(review(attempts).box, 1);
  attempts.push(on('2026-11-02', answer('correct')));
  assert.deepEqual([review(attempts).box, review(attempts).due], [2, '2026-11-05']);
  attempts.push(on('2026-11-05', answer('correct')));
  attempts.push(on('2026-11-12', answer('correct')));
  attempts.push(on('2026-11-26', answer('correct')));
  attempts.push(on('2026-12-26', answer('correct')));
  assert.deepEqual([review(attempts).box, review(attempts).due], [5, '2027-01-25']); // the top box stays
});

test('mistakes, guesses and doubts keep a question close', () => {
  const base = [on('2026-11-01', answer('correct')), on('2026-11-02', answer('correct'))]; // box 2
  assert.deepEqual(review([...base, on('2026-11-05', answer('wrong', 'unsure'))]), {
    box: 1, last: '2026-11-05', due: '2026-11-06', reviews: 3, lapses: 1, sureWrong: false,
  });
  assert.equal(review([...base, on('2026-11-05', answer('partial', 'sure'))]).sureWrong, true);
  assert.equal(review([...base, on('2026-11-05', answer('correct', 'guess'))]).box, 1);
  assert.equal(review([...base, on('2026-11-05', answer('correct', 'unsure'))]).box, 2);
  assert.equal(review([...base, on('2026-11-05', answer('correct', 'sure'))]).box, 3);
  // A right answer later clears the misconception flag.
  const fixed = [...base, on('2026-11-05', answer('wrong', 'sure')), on('2026-11-06', answer('correct'))];
  assert.equal(review(fixed).sureWrong, false);
});

test('skipped questions and the order of attempts do not matter', () => {
  const attempts = [on('2026-11-02', answer('correct')), on('2026-11-03', answer('skipped')), on('2026-11-01', answer('correct'))];
  assert.deepEqual([review(attempts).box, review(attempts).reviews, review(attempts).last], [2, 2, '2026-11-02']);
  assert.equal(reviewState([on('2026-11-01', answer('skipped'))]).size, 0);
});

test('an exam date shrinks the gaps to half the days left', () => {
  const climb = (days) => days.map((day) => on(day, answer('correct')));
  // Box 4 (14 days) on 4 Dec, exam on 18 Dec: at most 7 days.
  const attempts = climb(['2026-11-01', '2026-11-02', '2026-11-05', '2026-12-04']);
  assert.equal(review(attempts).box, 4);
  assert.equal(review(attempts, '2026-12-18').due, '2026-12-11');
  assert.equal(review(attempts).due, '2026-12-18');
  // Two days before the exam: back tomorrow. After the exam the normal gaps apply.
  assert.equal(review(climb(['2026-12-16']), '2026-12-18').due, '2026-12-17');
  assert.equal(review(climb(['2026-11-01', '2026-11-02', '2026-12-20']), '2026-12-18').due, '2026-12-27');
});

const parsed = parseSet(`
[single] Alpha
* a
- b

[single] Beta
* a
- b

[single] Gamma
* a
- b

[single] Delta
* a
- b
`);
const set = { ...parsed, id: 'demo', byId: new Map(parsed.questions.map((q) => [q.id, q])) };
const [alpha, beta, gamma, delta] = set.questions;
const history = [
  on('2026-12-01', [
    { id: alpha.id, status: 'correct' },
    { id: beta.id, status: 'wrong', confidence: 'sure' },
    { id: gamma.id, status: 'wrong' },
  ]),
  on('2026-12-02', [{ id: alpha.id, status: 'correct' }]), // box 2, due 5 Dec
];

test('due questions come most urgent first, and new ones are those never answered', () => {
  const state = reviewState(history);
  assert.deepEqual(dueQuestions(set.questions, state, '2026-12-04').map((q) => q.text), ['Beta', 'Gamma']);
  assert.deepEqual(dueQuestions(set.questions, state, '2026-12-05').map((q) => q.text), ['Beta', 'Gamma', 'Alpha']);
  assert.deepEqual(newQuestions(set.questions, state).map((q) => q.text), ['Delta']);
  assert.deepEqual(scheduleSummary(set.questions, state, '2026-12-04'), { due: 2, new: 1, learning: 3, known: 0, sureWrong: 1 });
});

test('sessions draw from the due and new pools', () => {
  const cfg = { ...DEFAULTS, shuffleQuestions: true, shuffleAnswers: false };
  const ids = (pool, extra = {}) =>
    createSession(set, { ...cfg, pool, ...extra }, history, { today: '2026-12-05' }).items.map((item) => set.byId.get(item.id).text);
  assert.deepEqual(ids('due').sort(), ['Alpha', 'Beta', 'Gamma']);
  for (let i = 0; i < 20; i++) assert.deepEqual(ids('due', { count: 1 }), ['Beta']); // the most urgent one, despite shuffling
  assert.deepEqual(ids('new'), ['Delta']);
  assert.equal(ids('all').length, 4);
});

test('a finished session keeps each answer’s confidence', () => {
  const session = createSession(set, { ...DEFAULTS, shuffleQuestions: false }, []);
  session.items[0].answer = [0];
  session.items[0].confidence = 'sure';
  const items = finishSession(session, set).items;
  assert.equal(items[0].confidence, 'sure');
  assert.equal('confidence' in items[1], false);
});

function fakeStorage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  };
}

beforeEach(() => {
  globalThis.localStorage = fakeStorage();
});

test('exam dates are stored per course and travel with backups', () => {
  assert.equal(examKey({ id: 'pb007/exam', course: { id: 'pb007' } }), 'pb007');
  assert.equal(examKey({ id: 'own' }), 'own');
  setExam('pb007', '2026-12-18');
  assert.equal(examOf('pb007'), '2026-12-18');
  const backup = JSON.parse(JSON.stringify(createBackup()));
  setExam('pb007', null);
  assert.equal(examOf('pb007'), null);
  assert.equal(restoreBackup(backup), true);
  assert.equal(examOf('pb007'), '2026-12-18');
  assert.equal(restoreBackup({ app: 'drill', data: { exams: [] } }), false);
  localStorage.setItem('drill.exams', JSON.stringify({ x: 'not a date' }));
  assert.equal(examOf('x'), null);
});

test('dates are shown and typed as dd/mm/yyyy', async () => {
  const { formatDay, parseDay } = await import('../js/review.js');
  assert.equal(formatDay('2026-12-18'), '18/12/2026');
  assert.equal(parseDay('18/12/2026'), '2026-12-18');
  assert.equal(parseDay(' 8.1.2027 '), '2027-01-08');
  assert.equal(parseDay('18-12-2026'), '2026-12-18');
  for (const bad of ['31/02/2026', '12/31/2026', '2026-12-18', '18/12/26', '', 'soon']) assert.equal(parseDay(bad), null, bad);
  const { formatDate } = await import('../js/i18n.js');
  assert.equal(formatDate(new Date(2026, 11, 4, 9, 5).toISOString()), '04/12/2026 09:05');
});
