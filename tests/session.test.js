import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSet } from '../js/parser.js';
import { DEFAULTS, createSession, finishSession, isAnswered, mistakes } from '../js/session.js';

const parsed = parseSet(`
[single] One
- a
* b

[multi] Two
* a
* b
- c

[order] Three
- x
- y
`);
const set = { ...parsed, id: 'demo', byId: new Map(parsed.questions.map((q) => [q.id, q])) };
const cfg = { ...DEFAULTS, shuffleQuestions: false, shuffleAnswers: false };

test('ordering questions never start in the solved order', () => {
  for (let i = 0; i < 50; i++) {
    const order = createSession(set, cfg, []).items[2];
    assert.deepEqual(order.opts, [1, 0]);
  }
});

test('the question count limits the session', () => {
  assert.equal(createSession(set, { ...cfg, count: 2 }, []).items.length, 2);
});

test('finishing grades every item, leaving unanswered ones skipped', () => {
  const session = createSession(set, cfg, []);
  session.items[0].answer = [1];
  session.items[1].answer = [0];
  const attempt = finishSession(session, set);
  assert.deepEqual(attempt.items.map((item) => item.status), ['correct', 'wrong', 'skipped']);
  assert.equal(attempt.score, 1);
  assert.equal(attempt.max, 3);
});

test('the mistakes pool only contains questions last answered incorrectly', () => {
  const [one, two] = set.questions;
  const attempts = [
    { items: [{ id: one.id, status: 'wrong' }, { id: two.id, status: 'wrong' }] },
    { items: [{ id: one.id, status: 'correct' }] },
  ];
  assert.deepEqual(mistakes(set, attempts), [two]);
  const session = createSession(set, { ...cfg, pool: 'wrong' }, attempts);
  assert.deepEqual(session.items.map((item) => item.id), [two.id]);
});

test('the question style filter picks exam-style or interactive questions', async () => {
  const { parseSet } = await import('../js/parser.js');
  const { createSession, hasBothStyles, inParts, isInteractive } = await import('../js/session.js');
  const graph = '```graph\nx 0..1\ny 0..1\ntarget P (1,1)\ntarget Q (0,0)\n```';
  const parsed = parseSet(`[single] Plain\n* a\n- b\n\n[click] Click\n${graph}\n* P a\n- Q b\n\n[single] Graphs\n* (a)\n\`\`\`graph\nx 0..1\ny 0..1\n\`\`\`\n- (b)\n`);
  assert.deepEqual(parsed.errors, []);
  const set = { id: 's', questions: parsed.questions };
  assert.deepEqual(parsed.questions.map(isInteractive), [false, true, true]);
  assert.ok(hasBothStyles(set.questions));
  assert.deepEqual(inParts(set, undefined, 'exam').map((q) => q.text), ['Plain']);
  assert.equal(inParts(set, undefined, 'interactive').length, 2);
  const session = createSession(set, { pool: 'all', style: 'exam', shuffleQuestions: false, shuffleAnswers: true, count: 0 }, []);
  assert.equal(session.items.length, 1);
  const click = createSession(set, { pool: 'all', style: 'interactive', shuffleQuestions: false, shuffleAnswers: true, count: 0 }, []);
  assert.deepEqual(click.items[0].opts, [0, 1]); // [click] answers are never shuffled
});

test('the page layout has one time limit for the whole test', () => {
  assert.equal(createSession(set, { ...cfg, time: 30 }, []).left, 30);
  assert.equal(createSession(set, { ...cfg, layout: 'all', time: 30, testTime: 100 }, []).left, 6000);
  assert.equal(createSession(set, { ...cfg, layout: 'all', time: 30 }, []).left, null);
});

test('a question counts as answered once any answer is given', () => {
  const q = (type) => ({ type });
  assert.equal(isAnswered(q('single'), { answer: null }), false);
  assert.equal(isAnswered(q('multi'), { answer: [] }), false);
  assert.equal(isAnswered(q('multi'), { answer: [1] }), true);
  assert.equal(isAnswered(q('number'), { answer: ['  '] }), false);
  assert.equal(isAnswered(q('number'), { answer: ['3/8'] }), true);
  assert.equal(isAnswered(q('cloze'), { answer: [null, null] }), false);
  assert.equal(isAnswered(q('cloze'), { answer: [null, 2] }), true);
  assert.equal(isAnswered(q('order'), { answer: null }), false);
  assert.equal(isAnswered(q('order'), { answer: [1, 0] }), true);
  assert.equal(isAnswered(q('recall'), { answer: null, draft: '' }), false);
  assert.equal(isAnswered(q('recall'), { answer: null, draft: 'idea' }), true);
});

test('set files can preset the layout and the test time', () => {
  const preset = parseSet('layout: all\ntestTime: 100\n\n[single] Q\n* a\n- b\n');
  assert.equal(preset.options.layout, 'all');
  assert.equal(preset.options.testTime, 100);
  assert.equal(parseSet('layout: grid\n\n[single] Q\n* a\n- b\n').options.layout, undefined);
});
