import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSet } from '../js/parser.js';
import { plainText, splitRich, tableCells } from '../js/rich.js';

test('fenced blocks in question text are read raw', () => {
  const set = parseSet(`[single] Look at the graph.
\`\`\`graph
- not an option
# not a comment
> not an explanation
@ not a source
\`\`\`
Which line is supply?
* S
- D
@ B04 p90
`);
  assert.deepEqual(set.errors, []);
  const [q] = set.questions;
  assert.equal(q.text, 'Look at the graph.\n```graph\n- not an option\n# not a comment\n> not an explanation\n@ not a source\n```\nWhich line is supply?');
  assert.deepEqual(q.options, ['S', 'D']);
  assert.deepEqual(q.sources, [{ doc: 'B04', loc: 'p90' }]);
});

test('block errors: unclosed, and a block after the answers', () => {
  const codes = (text) => parseSet(text).errors.map(({ line, code }) => [line, code]);
  assert.deepEqual(codes('[single] Q\n```graph\nx 0..1\n'), [[2, 'err.unclosedBlock'], [1, 'err.tooFewOptions']].sort((a, b) => a[0] - b[0]));
  assert.deepEqual(codes('[single] Q\n* a\n- b\n> why\n```\nraw\n```\n'), [[5, 'err.unexpected']]);
});

test('ids of questions without blocks are unchanged', () => {
  const [q] = parseSet('[single] Q\n* a\n- b\n').questions;
  assert.equal(q.id, parseSet('[single] Q\n* a\n- b\n> note\n@ L01 s1\n').questions[0].id);
  assert.equal(q.optionGraphs, undefined);
});

test('splits tables, blocks and text', () => {
  const blocks = splitRich('Costs:\n| Q | TC |\n|---|--:|\n| 1 | 10 |\n| 2 | 15\\|x |\nThen\n```graph\nline S (0,0) (1,1)\n```');
  assert.deepEqual(blocks, [
    { type: 'text', text: 'Costs:' },
    { type: 'table', head: ['Q', 'TC'], align: [null, 'right'], rows: [['1', '10'], ['2', '15|x']] },
    { type: 'text', text: 'Then' },
    { type: 'block', lang: 'graph', lines: ['line S (0,0) (1,1)'] },
  ]);
  assert.deepEqual(splitRich('| a | b |\n| c | d |')[0], { type: 'table', head: null, align: [], rows: [['a', 'b'], ['c', 'd']] });
  assert.deepEqual(tableCells('a | b'), ['a', 'b']);
});

test('plain text replaces graphs and flattens tables', () => {
  assert.equal(plainText('Plain'), 'Plain');
  assert.equal(plainText('A\n| x | y |\n|---|---|\n| 1 | 2 |\n```graph\nx 0..1\n```\nB', '[graf]'), 'A\nx | y\n1 | 2\n[graf]\nB');
});

test('a graph block right after an option belongs to that option', () => {
  const set = parseSet(`[single] Which graph?
* (a)
\`\`\`graph
x 0..1
y 0..1
\`\`\`
  > note a
- (b)
\`\`\`graph
x 0..2
y 0..2
\`\`\`
`);
  assert.deepEqual(set.errors, []);
  const [q] = set.questions;
  assert.deepEqual(q.options, ['(a)', '(b)']);
  assert.deepEqual(q.optionGraphs, ['x 0..1\ny 0..1', 'x 0..2\ny 0..2']);
  assert.deepEqual(q.notes, ['note a']);
  const changed = parseSet(set.questions[0] && `[single] Which graph?\n* (a)\n\`\`\`graph\nx 0..1\ny 0..1\n\`\`\`\n- (b)\n\`\`\`graph\nx 0..3\ny 0..2\n\`\`\`\n`);
  assert.notEqual(changed.questions[0].id, q.id);
});
