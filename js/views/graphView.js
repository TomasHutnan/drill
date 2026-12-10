// Draws ```graph blocks as inline SVG (see js/graph.js for the notation).
import { cls, h, svg } from '../dom.js';
import { describeGraph, layoutGraph, parseGraph } from '../graph.js';
import { t } from '../i18n.js';
import { blockRenderers } from './rich.js';

let serial = 0;

// Hatches, so areas never rely on colour alone: /, \, horizontal, cross.
const HATCHES = ['M0 6 L6 0', 'M0 0 L6 6', 'M0 3 L6 3', 'M0 0 L6 6 M0 6 L6 0'];

function patterns(prefix) {
  return HATCHES.map((d, k) =>
    svg(
      'pattern',
      { id: `${prefix}-h${k}`, width: 6, height: 6, patternUnits: 'userSpaceOnUse' },
      svg('path', { d, class: `hatch-line hatch-line-${k}` }),
    ),
  );
}

function element(item, prefix) {
  const attrs = { ...item.attrs, class: item.cls };
  if (item.pattern !== undefined) attrs.fill = `url(#${prefix}-h${item.pattern})`;
  return svg(item.tag, attrs, item.text, item.title && svg('title', null, item.title));
}

// Builds the <svg>. `extra(layout, prefix)` may add nodes on top (click targets).
export function graphSvg(model, { decimal, checked, label, extra } = {}) {
  const layout = layoutGraph(model, { decimal, checked });
  const prefix = `g${++serial}`;
  const shown = layout.items.filter((item) => checked || !item.after);
  const clips = layout.panels.map(({ plot }, i) =>
    svg('clipPath', { id: `${prefix}-c${i}` }, svg('rect', { x: plot.x, y: plot.y, width: plot.w, height: plot.h })),
  );
  const nodes = shown
    .filter((item) => !item.target)
    .map((item) =>
      item.clip ? svg('g', { 'clip-path': `url(#${prefix}-c${item.panel})` }, element(item, prefix)) : element(item, prefix),
    );
  return {
    layout,
    prefix,
    node: svg(
      'svg',
      // A plain graph is one image; with click targets it is a group, so the targets stay reachable.
      { viewBox: `0 0 ${layout.width} ${layout.height}`, class: 'graph-svg', role: extra ? 'group' : 'img', 'aria-label': label },
      svg('defs', null, patterns(prefix), clips),
      nodes,
      extra?.(layout, prefix),
    ),
  };
}

function legend(layout, prefix, checked) {
  const entries = layout.legend.filter((entry) => checked || !entry.after);
  if (!entries.length) return null;
  return h(
    'ul',
    { class: 'graph-legend' },
    entries.map((entry) =>
      h(
        'li',
        null,
        svg('svg', { viewBox: '0 0 18 12', class: 'swatch', 'aria-hidden': 'true' }, svg('rect', { x: 0.5, y: 0.5, width: 17, height: 11, fill: `url(#${prefix}-h${entry.pattern})`, class: `area hatch-${entry.pattern}` })),
        entry.label,
      ),
    ),
  );
}

function errorBox(lines, errors) {
  const text = errors.map(({ line, code, detail }) => `${line ? `${line}: ` : ''}${t(code, { detail })}`).join('\n');
  return h('div', { class: 'graph-error' }, h('p', null, t('graph.invalid')), h('pre', { class: 'code' }, `${text}\n\n${lines.join('\n')}`));
}

// A figure with the graph, its legend and a collapsible text description.
// context: { checked, decimal, caption, extra } (extra: see graphSvg).
export function renderGraph(lines, context = {}) {
  const model = parseGraph(lines);
  if (model.errors.length) return errorBox(lines, model.errors);
  const { decimal = 'dot', checked = false, caption, extra } = context;
  const description = describeGraph(model, { t, decimal, checked });
  const { node, layout, prefix } = graphSvg(model, { decimal, checked, extra, label: description.join('. ') });
  const hasAfter = layout.items.some((item) => item.after);
  return h(
    'figure',
    { class: cls('graph', model.panels.length > 1 && 'graph-panels') },
    node,
    legend(layout, prefix, checked),
    hasAfter && !checked && h('p', { class: 'graph-note' }, t('graph.afterNote')),
    caption && h('figcaption', null, caption),
    h('details', { class: 'graph-description' }, h('summary', null, t('graph.description')), h('ul', null, description.map((line) => h('li', null, line)))),
  );
}

blockRenderers.graph = renderGraph;
