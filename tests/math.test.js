import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasMath, splitMath } from '../js/math.js';

const kinds = (text) => splitMath(text).map((part) => (part.type === 'text' ? part.text : `[${part.display ? 'D' : 'I'}:${part.tex}]`));

test('inline and display formulas', () => {
  assert.deepEqual(kinds('Let $X$ be $E(X)=\\mu$.'), ['Let ', '[I:X]', ' be ', '[I:E(X)=\\mu]', '.']);
  assert.deepEqual(kinds('so $$\\sum_i p_i = 1$$ holds'), ['so ', '[D:\\sum_i p_i = 1]', ' holds']);
  assert.deepEqual(kinds('$a$$b$'), ['[I:a]', '[I:b]']);
});

test('prices and escaped dollars stay text', () => {
  assert.deepEqual(kinds('Knight Capital lost $440M in 30 minutes.'), ['Knight Capital lost $440M in 30 minutes.']);
  assert.deepEqual(kinds('from $5 to $10'), ['from $5 to $10']);
  assert.deepEqual(kinds('costs \\$5 and $x$'), ['costs $5 and ', '[I:x]']);
  assert.deepEqual(kinds('$ x$ and $x $'), ['$ x$ and $x $']);
  assert.deepEqual(kinds('$\\$$'), ['[I:\\$]']);
  assert.ok(!hasMath('Knight Capital lost $440M'));
  assert.ok(hasMath('$x$'));
});

test('a formula never spans a blank line', () => {
  assert.deepEqual(kinds('$a\n\nb$'), ['$a\n\nb$']);
  assert.deepEqual(kinds('$a\nb$'), ['[I:a\nb]']);
});

test('# id: pins a question id', async () => {
  const { parseSet } = await import('../js/parser.js');
  const [plain] = parseSet('[single] Q = 120 − 4P\n* a\n- b').questions;
  const [pinned] = parseSet(`[single] $Q = 120 - 4P$\n# id: ${plain.id}\n* a\n- b`).questions;
  assert.equal(pinned.id, plain.id);
  assert.equal(pinned.pinnedId, undefined);
  assert.equal(pinned.text, '$Q = 120 - 4P$');
});

test('dropdown text: common TeX commands become symbols', async () => {
  const { texToText } = await import('../js/views/math.js');
  assert.equal(texToText('P(X \\le x)'), 'P(X ≤ x)');
  assert.equal(texToText('\\sigma'), 'σ');
  assert.equal(texToText('\\frac{1}{2} \\cdot t^2'), '1/2 · t²');
  assert.equal(texToText('\\mathrm{Var}(X)'), 'Var(X)');
  assert.equal(texToText('12\\,000'), '12 000');
});

test('dropdown text keeps set braces and whole exponents', async () => {
  const { texToText } = await import('../js/views/math.js');
  assert.equal(texToText('\\{1, 2\\}'), '{1, 2}');
  assert.equal(texToText('2^{10}'), '2¹⁰');
  assert.equal(texToText('x^{-1}'), 'x⁻¹');
  assert.equal(texToText('e^{tX}'), 'e^(tX)');
});
