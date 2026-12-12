import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clozeSegments, clozeText, evaluate, matchesExpected, parseBlanks, parseExpected } from '../js/answers.js';
import { answerText } from '../js/export.js';
import { grade } from '../js/grading.js';
import { parseSet } from '../js/parser.js';

const cfg = { mode: 'question', points: 1, penalty: 0, floor: false };

test('evaluate: numbers, fractions, functions and precedence', () => {
  assert.equal(evaluate('0,375'), 0.375);
  assert.equal(evaluate('3/8'), 0.375);
  assert.equal(evaluate('-2^2'), -4);
  assert.equal(evaluate('2^3^2'), 512);
  assert.equal(evaluate('1 - (1/2)*log(1/2)'), 1.5);
  assert.equal(evaluate('log(8) + ln(e) + sqrt(16)'), 8);
  assert.equal(evaluate('2 × 3 − 1'), 5);
  assert.ok(Number.isNaN(evaluate('2(3)')));
  assert.ok(Number.isNaN(evaluate('foo')));
  assert.ok(Number.isNaN(evaluate('1 +')));
  assert.ok(Number.isNaN(evaluate('')));
});

test('expected answers: tolerance, default rounding and text answers', () => {
  const eighth = parseExpected('1/8');
  assert.deepEqual(eighth, { source: '1/8', value: 0.125, tol: null });
  assert.ok(matchesExpected(eighth, '0.125'));
  assert.ok(matchesExpected(eighth, '0,1254'));
  assert.ok(!matchesExpected(eighth, '0.13'));
  const loose = parseExpected('29.29 ± 0.01');
  assert.equal(loose.tol, 0.01);
  assert.ok(matchesExpected(loose, '29.3'));
  assert.ok(!matchesExpected(loose, '29.31'));
  const undef = parseExpected('undef');
  assert.equal(undef.value, null);
  assert.ok(matchesExpected(undef, ' Undef '));
  assert.ok(!matchesExpected(undef, '0'));
  assert.ok(!matchesExpected(eighth, ''));
});

test('cloze blanks and segments; escaped braces stay text', () => {
  const text = 'Var is the {first|*second} moment of \\{X\\} about {0|*E(X)}.';
  const blanks = parseBlanks(text);
  assert.deepEqual(blanks, [
    { options: ['first', 'second'], correct: 1 },
    { options: ['0', 'E(X)'], correct: 1 },
  ]);
  assert.deepEqual(clozeSegments(text), ['Var is the ', 0, ' moment of {X} about ', 1, '.']);
  assert.equal(clozeText(text), 'Var is the [second] moment of {X} about [E(X)].');
  assert.deepEqual(parseBlanks('{a|b}'), [{ options: ['a', 'b'], correct: -1 }]);
});

test('parser: new types and their errors', () => {
  const set = parseSet(`[cloze] X is {a|*b|c}.
> because
[number] 1/8?
= 1/8
= 0.125 ± 0.01
[recall] Explain Markov.
- statement
- proof idea
> model answer`);
  assert.deepEqual(set.errors, []);
  const [cloze, number, recall] = set.questions;
  assert.equal(cloze.blanks.length, 1);
  assert.equal(number.expected.length, 2);
  assert.deepEqual(recall.correct, [0, 1]);
  assert.equal(new Set(set.questions.map((q) => q.id)).size, 3);

  const codes = (text) => parseSet(text).errors.map((e) => e.code);
  assert.deepEqual(codes('[cloze] no blanks'), ['err.clozeBlanks']);
  assert.deepEqual(codes('[cloze] X {a|b}'), ['err.clozeBlank']);
  assert.deepEqual(codes('[cloze] X {*a|b}\n- option'), ['err.unexpected']);
  assert.deepEqual(codes('[number] no answer'), ['err.number']);
  assert.deepEqual(codes('[recall] no points\n> model'), ['err.recallPoints']);
  assert.deepEqual(codes('[recall] no model\n- point'), ['err.recallAnswer']);
});

test('grading: cloze per question and per blank', () => {
  const [q] = parseSet('[cloze] {*a|b} and {c|*d} and {*e|f}').questions;
  assert.equal(grade(q, null, cfg).status, 'skipped');
  assert.equal(grade(q, [null, null, null], cfg).status, 'skipped');
  assert.deepEqual(grade(q, [0, 1, 0], cfg), { status: 'correct', earned: 1, max: 1 });
  assert.equal(grade(q, [0, 0, 0], cfg).status, 'wrong');
  const perBlank = { ...cfg, mode: 'answer', penalty: 0.5 };
  assert.deepEqual(grade(q, [0, 0, null], perBlank), { status: 'partial', earned: 0.5, max: 3 });
  assert.equal(answerText(q, [0, 0, null]), '[a] and [c] and [___]');
  assert.equal(answerText(q, q.correct), '[a] and [d] and [e]');
});

test('grading: number and recall', () => {
  const [number, recall] = parseSet('[number] x\n= 3/8\n[recall] y\n- a\n- b\n- c\n- d\n> m').questions;
  assert.equal(grade(number, null, cfg).status, 'skipped');
  assert.equal(grade(number, ['  '], cfg).status, 'skipped');
  assert.equal(grade(number, ['0.375'], cfg).status, 'correct');
  assert.deepEqual(grade(number, ['0.4'], { ...cfg, penalty: 1 }), { status: 'wrong', earned: -1, max: 1 });
  assert.equal(answerText(number, number.correct), '3/8 (≈ 0.375)');
  assert.equal(answerText(number, ['0.4']), '0.4');
  assert.equal(grade(recall, null, cfg).status, 'skipped');
  assert.deepEqual(grade(recall, [], cfg), { status: 'wrong', earned: 0, max: 1 });
  assert.deepEqual(grade(recall, [0, 2], cfg), { status: 'partial', earned: 0.5, max: 1 });
  assert.equal(grade(recall, [0, 1, 2, 3], cfg).status, 'correct');
});

test('cloze blanks may contain formulas; braces inside formulas are not blanks', async () => {
  const { parseBlanks, clozeSegments, clozeText } = await import('../js/answers.js');
  const text = 'Let $F$ be {exactly $x$|*at most $|x|$} and $\\{a|b\\}$ with \\{1\\} {*p|q}.';
  assert.deepEqual(parseBlanks(text), [
    { options: ['exactly $x$', 'at most $|x|$'], correct: 1 },
    { options: ['p', 'q'], correct: 0 },
  ]);
  assert.deepEqual(clozeSegments(text), ['Let $F$ be ', 0, ' and $\\{a|b\\}$ with {1} ', 1, '.']);
  assert.equal(clozeText(text, () => null), 'Let $F$ be [___] and $\\{a|b\\}$ with {1} [___].');
});
