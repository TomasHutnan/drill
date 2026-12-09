import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grade, isMistake, percent, questionStats } from '../js/grading.js';

const single = { type: 'single', correct: [1] };
const multi = { type: 'multi', correct: [0, 2] };
const order = { type: 'order', correct: [0, 1, 2] };
const perQuestion = { mode: 'question', points: 2, penalty: 1, floor: false };
const perAnswer = { mode: 'answer', points: 1, penalty: 0.5, floor: false };

test('per-question grading is all or nothing', () => {
  assert.deepEqual(grade(single, [1], perQuestion), { status: 'correct', earned: 2, max: 2 });
  assert.deepEqual(grade(single, [0], perQuestion), { status: 'wrong', earned: -1, max: 2 });
  assert.deepEqual(grade(multi, [2, 0], perQuestion), { status: 'correct', earned: 2, max: 2 });
  assert.deepEqual(grade(multi, [0], perQuestion), { status: 'wrong', earned: -1, max: 2 });
  assert.deepEqual(grade(multi, [0, 1, 2], perQuestion), { status: 'wrong', earned: -1, max: 2 });
  assert.deepEqual(grade(order, [0, 2, 1], perQuestion), { status: 'wrong', earned: -1, max: 2 });
});

test('skipped questions score zero even with a penalty', () => {
  assert.deepEqual(grade(single, null, perQuestion), { status: 'skipped', earned: 0, max: 2 });
  assert.deepEqual(grade(multi, [], perQuestion), { status: 'skipped', earned: 0, max: 2 });
});

test('per-answer grading awards partial credit', () => {
  assert.deepEqual(grade(multi, [0, 1], perAnswer), { status: 'partial', earned: 0.5, max: 2 });
  assert.deepEqual(grade(multi, [0, 2], perAnswer), { status: 'correct', earned: 2, max: 2 });
  assert.deepEqual(grade(order, [0, 2, 1], perAnswer), { status: 'partial', earned: 0, max: 3 });
  assert.deepEqual(grade(order, [0, 1, 2], perAnswer), { status: 'correct', earned: 3, max: 3 });
  assert.deepEqual(grade(single, [0], perAnswer), { status: 'wrong', earned: -0.5, max: 1 });
});

test('partial needs a correct answer and a sum that is not negative', () => {
  const harsh = { ...perAnswer, penalty: 2 };
  assert.equal(grade(multi, [0, 1], harsh).status, 'wrong');
  assert.equal(grade(multi, [0, 1], { ...harsh, floor: true }).status, 'wrong');
  assert.equal(grade(multi, [1], { ...perAnswer, penalty: 0 }).status, 'wrong');
  assert.equal(grade(order, [2, 0, 1], { ...perAnswer, penalty: 0 }).status, 'wrong');
  assert.equal(grade(multi, [0], perQuestion).status, 'wrong');
});

test('the floor keeps a question from going negative', () => {
  assert.equal(grade(single, [0], { ...perQuestion, floor: true }).earned, 0);
  assert.equal(grade({ type: 'multi', correct: [0] }, [1, 2], { ...perAnswer, floor: true }).earned, 0);
});

test('percent clamps negative scores and an empty maximum', () => {
  assert.equal(percent(3, 4), 75);
  assert.equal(percent(-1, 4), 0);
  assert.equal(percent(0, 0), 0);
});

test('statistics track the latest result of each question', () => {
  const stats = questionStats([
    { items: [{ id: 'a', status: 'wrong' }, { id: 'b', status: 'correct' }] },
    { items: [{ id: 'a', status: 'correct' }, { id: 'b', status: 'skipped' }] },
  ]);
  assert.deepEqual(stats.get('a'), { seen: 2, right: 1, last: 'correct' });
  assert.equal(isMistake(stats.get('a')), false);
  assert.equal(isMistake(stats.get('b')), true);
  assert.equal(isMistake(stats.get('never seen')), false);
});

const options = (n, correct) => ({ options: Array.from({ length: n }, (_, i) => `o${i}`), correct });
const exam = (type, n, correct) => ({ type, ...options(n, correct) });
const noFloor = { mode: 'question', points: 1, penalty: 0, floor: false };

test('sum of options shares the points equally', () => {
  // 1 correct of 4: +3.5 for it, -3.5/3 for each wrong one.
  const one = exam('sum', 4, [0]);
  assert.equal(grade(one, [0], noFloor).earned, 3.5);
  assert.equal(grade(one, [1], noFloor).earned, -1.166667);
  assert.equal(grade(one, [1, 2, 3], noFloor).earned, -3.5);
  // 3 correct of 5: +3.5/3 each, -1.75 each wrong; ticking all correct gives exactly 3.5.
  const three = exam('sum', 5, [0, 2, 4]);
  assert.equal(grade(three, [0, 2, 4], noFloor).earned, 3.5);
  assert.equal(grade(three, [0, 2], noFloor).earned, 2.333333);
  assert.equal(grade(three, [0, 1], noFloor).earned, -0.583333);
});

test('sum of options grading', () => {
  const q = exam('sum', 4, [1, 3]);
  assert.deepEqual(grade(q, [1, 3], noFloor), { status: 'correct', earned: 3.5, max: 3.5 });
  assert.deepEqual(grade(q, [1], noFloor), { status: 'partial', earned: 1.75, max: 3.5 });
  assert.deepEqual(grade(q, [1, 0], noFloor), { status: 'wrong', earned: 0, max: 3.5 });
  assert.deepEqual(grade(q, [0, 2], noFloor), { status: 'wrong', earned: -3.5, max: 3.5 });
  assert.deepEqual(grade(q, [0, 2], { ...noFloor, floor: true }), { status: 'wrong', earned: 0, max: 3.5 });
  assert.deepEqual(grade(q, [0, 1, 2, 3], noFloor), { status: 'wrong', earned: 0, max: 3.5 });
  assert.deepEqual(grade(q, [], noFloor), { status: 'skipped', earned: 0, max: 3.5 });
});

test('exact fit is all or nothing and never negative', () => {
  const q = exam('exact', 5, [0, 4]);
  const settings = { mode: 'answer', points: 2, penalty: 1, floor: false };
  assert.deepEqual(grade(q, [4, 0], settings), { status: 'correct', earned: 3.5, max: 3.5 });
  assert.deepEqual(grade(q, [0], settings), { status: 'wrong', earned: 0, max: 3.5 });
  assert.deepEqual(grade(q, [0, 4, 1], settings), { status: 'wrong', earned: 0, max: 3.5 });
  assert.deepEqual(grade(q, null, settings), { status: 'skipped', earned: 0, max: 3.5 });
});

test('[click] questions grade like single or multi by their correct count', async () => {
  const { parseSet } = await import('../js/parser.js');
  const graph = '```graph\nx 0..4\ny 0..4\nregion R1 (0,0) (1,0) (1,1)\nregion R2 (1,1) (2,1) (2,2)\ntarget P (3,3)\n```';
  const set = parseSet(`[click] One\n${graph}\n* R2 Loss\n- R1 Revenue\n\n[click] Two\n${graph}\n* R1 a\n* P b\n- R2 c\n`);
  assert.deepEqual(set.errors, []);
  const [one, two] = set.questions;
  assert.deepEqual(one.targets, ['R2', 'R1']);
  assert.deepEqual(one.options, ['Loss', 'Revenue']);
  const cfg = { mode: 'answer', points: 1, penalty: 1, floor: false };
  assert.deepEqual(grade(one, [0], cfg), { status: 'correct', earned: 1, max: 1 });
  assert.deepEqual(grade(one, [1], cfg), { status: 'wrong', earned: -1, max: 1 });
  assert.equal(grade(two, [0], cfg).status, 'partial');
  assert.equal(grade(two, [0, 1], cfg).earned, 2);
});

test('[click] errors: no graph, unknown or repeated target', async () => {
  const { parseSet } = await import('../js/parser.js');
  const codes = (text) => parseSet(text).errors.map((e) => e.code);
  assert.deepEqual(codes('[click] Q\n* R1 a\n- R2 b\n'), ['err.clickGraph']);
  const graph = '```graph\nx 0..4\ny 0..4\nregion R1 (0,0) (1,0) (1,1)\n```';
  assert.deepEqual(codes(`[click] Q\n${graph}\n* R1 a\n- R9 b\n`), ['err.clickTarget']);
  assert.deepEqual(codes(`[click] Q\n${graph}\n* R1 a\n- R1 b\n`), ['err.clickTarget']);
});
