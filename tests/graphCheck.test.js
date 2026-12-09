import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkGraph, checkQuestion, graphBlocks, overlaps, polygonArea } from '../js/graphCheck.js';
import { bookOnly } from '../js/sources.js';

const AXES = ['x 0..4 step 1', 'y 0..12 step 3', 'line S (0,2) (4,10)', 'line D (0,12) (4,0)'];

test('finds graph blocks in question text and explanations with file lines', () => {
  const blocks = graphBlocks('[single] Q\n```graph\nx 0..1\n```\n* a\n- b\n> ```graph\n> y 0..2\n> ```\n');
  assert.deepEqual(blocks, [{ line: 3, lines: ['x 0..1'] }, { line: 8, lines: ['y 0..2'] }]);
});

test('assertions: area, on-line and coordinates', () => {
  const ok = checkGraph([...AXES, 'point E (2,6)', 'curve C (0,0) (2,6) (4,8)', 'region R2 (1,9) (2,6) (1,4)', '# check: area(R2) = 2.5', '# check: E on S D C', '# check: x(E) = 2']);
  assert.deepEqual(ok, []);
  const bad = checkGraph([...AXES, 'point E (2,7)', 'region R2 (1,9) (2,6) (1,4)', '# check: area(R2) = 4.5', '# check: E on S', '# check: y(E) = 6', '# check: what']);
  assert.deepEqual(bad.map((p) => p.line), [7, 8, 9, 10]);
  assert.match(bad[0].message, /area\(R2\) is 2.5, not 4.5/);
});

test('overlapping click regions and unparseable graphs are reported', () => {
  assert.equal(polygonArea([[0, 0], [2, 0], [2, 2], [0, 2]]), 4);
  assert.equal(overlaps([[0, 0], [1, 0], [1, 1], [0, 1]], [[1, 0], [2, 0], [2, 1], [1, 1]]), false);
  assert.equal(overlaps([[0, 0], [2, 0], [2, 1], [0, 1]], [[1, 0], [3, 0], [3, 1], [1, 1]]), true);
  const problems = checkGraph([...AXES, 'region A (0,0) (2,0) (2,2)', 'region B (1,0) (3,0) (3,2)']);
  assert.match(problems[0].message, /A and B overlap/);
  assert.equal(checkGraph(['x 0..1']).length, 1);
});

test('option graphs on every option; book-only marking follows the primary source', () => {
  assert.equal(checkQuestion({ options: ['a', 'b'], optionGraphs: ['x'] }), 'some options have a graph and others do not');
  assert.equal(checkQuestion({ options: ['a', 'b'] }), null);
  const catalogue = { B1: { kind: 'book' } };
  assert.equal(bookOnly([{ doc: 'B1' }], catalogue), true);
  assert.equal(bookOnly([{ doc: 'B1' }], catalogue, 'book'), false);
});

test('the demo set parses and its graphs pass every check', async () => {
  const { readFileSync } = await import('node:fs');
  const { parseSet } = await import('../js/parser.js');
  const text = readFileSync(new URL('../sets/demo/graphs.txt', import.meta.url), 'utf8');
  assert.deepEqual(parseSet(text).errors, []);
  const blocks = graphBlocks(text);
  assert.ok(blocks.length >= 6);
  assert.deepEqual(blocks.flatMap((b) => checkGraph(b.lines)), []);
});
