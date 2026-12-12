// Renders `$…$` and `$$…$$` formulas with KaTeX (vendor/katex, loaded by index.html as the
// global `katex`). Without KaTeX (e.g. a test page) the formula stays as its source text.
import { h } from '../dom.js';
import { splitMath } from '../math.js';

function formula({ tex, display, source }) {
  const katex = globalThis.katex;
  if (!katex) return source;
  const node = h('span', { class: display ? 'math math-display' : 'math' });
  // Errors are shown in place (red source text) instead of breaking the page. trust stays off,
  // so imported sets cannot add links or HTML through \href, \url or \html… commands.
  katex.render(tex, node, { displayMode: display, throwOnError: false, output: 'htmlAndMathml' });
  return node;
}

// Text -> an array of strings and formula nodes, to be used as children of any element.
export function math(text) {
  if (text == null) return [];
  const value = String(text);
  if (!value.includes('$')) return [value];
  return splitMath(value).map((part) => (part.type === 'text' ? part.text : formula(part)));
}

// For places that cannot hold markup (the options of a native <select>): the formula's TeX
// source without its dollar signs.
export const plainMath = (text) =>
  String(text ?? '').includes('$') ? splitMath(String(text)).map((part) => (part.type === 'text' ? part.text : part.tex)).join('') : String(text ?? '');
