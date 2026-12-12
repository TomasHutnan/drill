// Renders rich text (paragraphs, tables, graphs) to DOM nodes. See js/rich.js for the format.
import { cls, h } from '../dom.js';
import { hasRich, splitRich } from '../rich.js';
import { math } from './math.js';

function tableNode({ head, align, rows }) {
  const cell = (tag, text, i) => h(tag, { class: align[i] ? `align-${align[i]}` : null }, math(text));
  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'rich-table' },
      head && h('thead', null, h('tr', null, head.map((text, i) => cell('th', text, i)))),
      h('tbody', null, rows.map((row) => h('tr', null, row.map((text, i) => cell('td', text, i))))),
    ),
  );
}

// Renderers for fenced blocks by language; js/views/graphView.js registers `graph`.
export const blockRenderers = { __proto__: null };

// `tag` and `className` style the plain text paragraphs; `context` goes to block renderers
// (for graphs: whether the question has been checked).
export function rich(text, { tag = 'p', className = 'text', context = {} } = {}) {
  if (!text) return [];
  if (!hasRich(text)) return [h(tag, { class: className }, math(text))];
  return splitRich(text).map((block) => {
    if (block.type === 'text') return h(tag, { class: className }, math(block.text.replace(/^\n+|\n+$/g, '')));
    if (block.type === 'table') return tableNode(block);
    const render = blockRenderers[block.lang];
    return render ? render(block.lines, context) : h('pre', { class: cls('code', block.lang) }, block.lines.join('\n'));
  });
}
