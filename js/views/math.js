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

// For places that cannot hold markup (the options of a native <select>): the formula as plain
// text, with common TeX commands turned into symbols ($P(X \le x)$ -> "P(X ≤ x)").
const SYMBOLS = {
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', cdot: '·', times: '×', mid: '|',
  in: '∈', notin: '∉', subseteq: '⊆', subset: '⊂', cup: '∪', cap: '∩', emptyset: '∅', infty: '∞',
  to: '→', rightarrow: '→', leftarrow: '←', iff: '⇔', implies: '⇒', sum: 'Σ', prod: 'Π', sqrt: '√',
  log: 'log', ln: 'ln', exp: 'exp', min: 'min', max: 'max', lim: 'lim',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', varepsilon: 'ε', epsilon: 'ε', theta: 'θ', lambda: 'λ',
  mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', varphi: 'φ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Delta: 'Δ', Gamma: 'Γ', Lambda: 'Λ', Sigma: 'Σ', Phi: 'Φ', Omega: 'Ω', ldots: '…', dots: '…',
};
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', n: 'ⁿ', '-': '⁻' };

// Escaped braces (`\{1, 2\}`) survive as set braces; other braces only group and are dropped.
const superscript = (text) => ([...text].every((c) => SUP[c]) ? [...text].map((c) => SUP[c]).join('') : `^(${text})`);

export function texToText(tex) {
  return tex
    .replace(/\\(?:mathrm|mathit|mathbf|text|operatorname)\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:t|d)?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\\{/g, '\u0001')
    .replace(/\\\}/g, '\u0002')
    .replace(/\\([A-Za-z]+)/g, (match, name) => SYMBOLS[name] ?? name)
    .replace(/\\([%$&#_,;! ])/g, (match, c) => (/[,;! ]/.test(c) ? ' ' : c))
    .replace(/\^\{([^{}]*)\}/g, (match, group) => superscript(group))
    .replace(/\^([0-9n])/g, (match, c) => SUP[c])
    .replace(/[{}]/g, '')
    .replace(/\u0001/g, '{')
    .replace(/\u0002/g, '}')
    .replace(/\s+/g, ' ')
    .trim();
}

export const plainMath = (text) =>
  String(text ?? '').includes('$')
    ? splitMath(String(text)).map((part) => (part.type === 'text' ? part.text : texToText(part.tex))).join('')
    : String(text ?? '');
