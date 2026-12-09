import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeGraph, formatNumber, layoutGraph, parseGraph, smoothPath } from '../js/graph.js';

const SD = ['x 0..4 step 1 "Q"', 'y 0..12 step 3 "P"', 'line S (0,2) (4,10)', 'line D (0,12) (4,0)'];

test('parses commands, flags and labels', () => {
  const g = parseGraph([...SD, '# check: anything', 'point E (2,6) guides sw', 'area after "CS" (0,12) (2,6) (0,6)', 'curve I1 (1,9) (2,4) (4,2) dashed', 'label "S\'" (3.5,9)', 'arrow (1,1) (2,2)']);
  assert.deepEqual(g.errors, []);
  const [panel] = g.panels;
  assert.deepEqual(panel.x, { min: 0, max: 4, step: 1, label: 'Q' });
  const [s, , point, area, curve, label] = panel.items;
  assert.deepEqual([s.kind, s.name, s.points], ['line', 'S', [[0, 2], [4, 10]]]);
  assert.deepEqual([point.at, point.guides, point.position], [[2, 6], true, 'sw']);
  assert.deepEqual([area.after, area.label], [true, 'CS']);
  assert.equal(curve.dashed, true);
  assert.equal(label.label, "S'");
});

test('reports errors with line numbers', () => {
  const g = parseGraph(['x 0..4', 'y 5..1', 'line S (0,2)', 'point (1;x)', 'blob', 'region (0,0) (1,0) (1,1)']);
  assert.deepEqual(
    g.errors.map(({ line, code }) => [line, code]),
    [[2, 'graph.err.range'], [3, 'graph.err.points'], [4, 'graph.err.point'], [4, 'graph.err.points'], [5, 'graph.err.unknown'], [6, 'graph.err.name'], [0, 'graph.err.axes']],
  );
});

test('panels each need axes', () => {
  const g = parseGraph(['panel "(a)"', ...SD, 'panel "(b)"', 'x 0..1']);
  assert.deepEqual(g.panels.map((p) => p.title), ['(a)', '(b)']);
  assert.deepEqual(g.errors.map((e) => [e.code, e.detail]), [['graph.err.axes', '(b)']]);
});

test('layout maps coordinates into the plot and marks after items', () => {
  const layout = layoutGraph(parseGraph([...SD, 'point E (2,6) guides', 'area after (0,12) (2,6) (0,6)']), { decimal: 'comma' });
  assert.equal(layout.width, 320);
  const dot = layout.items.find((i) => i.cls === 'dot');
  // Plot: x 46..280 for 0..4, y 22..200 for 12..0.
  assert.deepEqual([dot.attrs.cx, dot.attrs.cy], [163, 111]);
  const area = layout.items.find((i) => i.cls.startsWith('area'));
  assert.equal(area.after, true);
  assert.equal(area.clip, true);
  const ticks = layout.items.filter((i) => i.cls === 'tick').map((i) => i.text);
  assert.deepEqual(ticks, ['0', '1', '2', '3', '4', '0', '3', '6', '9', '12']);
  const two = layoutGraph(parseGraph(['panel', ...SD, 'panel', ...SD]));
  assert.equal(two.width, 640);
  assert.deepEqual([...new Set(two.items.map((i) => i.panel))], [0, 1]);
});

test('guide values replace overlapping tick labels', () => {
  const layout = layoutGraph(parseGraph([...SD, 'point E (2.1,6.3) guides']), { decimal: 'comma' });
  const ticks = layout.items.filter((i) => i.cls.startsWith('tick')).map((i) => i.text);
  assert.ok(ticks.includes('2,1') && ticks.includes('6,3'));
  assert.ok(!ticks.includes('2') && !ticks.includes('6'));
});

test('numbers, curves and descriptions', () => {
  assert.equal(formatNumber(1.5, 'comma'), '1,5');
  assert.equal(formatNumber(0.1 + 0.2), '0.3');
  assert.match(smoothPath([[0, 0], [10, 10], [20, 0]]), /^M0 0 C.* 20 0$/);
  const t = (key, p) => `${key}:${Object.values(p).join('|')}`;
  const g = parseGraph([...SD, 'point E (2,6)', 'area after "CS" (0,12) (2,6) (0,6)']);
  const before = describeGraph(g, { t, decimal: 'comma' });
  assert.equal(before.length, 5);
  assert.equal(before[2], 'graph.line:S|(0; 2) – (4; 10)');
  assert.equal(describeGraph(g, { t, checked: true }).length, 6);
});

test('a hidden guide does not hide tick labels before checking', () => {
  const g = parseGraph([...SD, 'point E (2.1,6.3) guides after']);
  const ticks = (checked) => layoutGraph(g, { checked }).items.filter((i) => i.cls === 'tick').map((i) => i.text);
  assert.ok(ticks(false).includes('2') && ticks(false).includes('6'));
  assert.ok(!ticks(true).includes('2'));
});
