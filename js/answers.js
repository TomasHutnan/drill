import { splitMath } from './math.js';

// Helpers for the typed question kinds: [cloze] blanks, [number] answers and their evaluation.

// A cloze blank is `{option|*correct|option}`: at least one `|`, exactly one `*`.
// `\{` is a literal brace (e.g. a set `\{1, 2\}`), never a blank. Braces inside `$…$`
// formulas are TeX, never blanks.
const BLANK = /(?<!\\)\{([^{}]*\|[^{}]*)\}/g;

// Text parts (where blanks may be) and formula parts (kept as their `$…$` source). A literal
// dollar in a text part is escaped again, so the joined text renders the same.
const pieces = (text) =>
  splitMath(text).map((part) => (part.type === 'text' ? { text: part.text.replaceAll('$', '\\$') } : { source: part.source }));

export function parseBlanks(text) {
  const blanks = [];
  for (const { text: plain } of pieces(text).filter((piece) => piece.text != null)) {
    for (const match of plain.matchAll(BLANK)) {
      const raw = match[1].split('|').map((option) => option.trim());
      const correct = raw.flatMap((option, i) => (option.startsWith('*') ? [i] : []));
      blanks.push({ options: raw.map((option) => option.replace(/^\*\s*/, '')), correct: correct.length === 1 ? correct[0] : -1 });
    }
  }
  return blanks;
}

// Splits cloze text into strings and blank indices: "a {x|*y} b" -> ["a ", 0, " b"].
// Strings keep their formulas as `$…$` source, for rendering.
export function clozeSegments(text) {
  const segments = [];
  let index = 0;
  let pending = '';
  for (const piece of pieces(text)) {
    if (piece.source != null) {
      pending += piece.source;
      continue;
    }
    let last = 0;
    for (const match of piece.text.matchAll(BLANK)) {
      segments.push(pending + unescape(piece.text.slice(last, match.index)), index++);
      pending = '';
      last = match.index + match[0].length;
    }
    pending += unescape(piece.text.slice(last));
  }
  segments.push(pending);
  return segments.filter((segment) => segment !== '');
}

const unescape = (text) => text.replace(/\\([{}])/g, '$1');

// The text with every blank shown as its correct option (or `___` without one): for exports.
export const clozeText = (text, choose = (blank) => blank.options[blank.correct]) => {
  const blanks = parseBlanks(text);
  return clozeSegments(text)
    .map((segment) => (typeof segment === 'number' ? `[${choose(blanks[segment], segment) ?? '___'}]` : segment))
    .join('');
};

// `= 0.375`, `= 3/8 ± 0.001`, `= undef`: a [number] answer. Text answers (no number) match
// case-insensitively.
const TOLERANCE = /\s*(?:±|\+-|\+\/-)\s*([^\s]+)\s*$/;

export function parseExpected(line) {
  const tolerance = line.match(TOLERANCE);
  const source = (tolerance ? line.slice(0, tolerance.index) : line).trim();
  const value = evaluate(source);
  const tol = tolerance ? evaluate(tolerance[1]) : NaN;
  return { source, value: Number.isFinite(value) ? value : null, tol: Number.isFinite(tol) && tol >= 0 ? tol : null };
}

// Without `±`, an answer rounded to 3 decimal places is right (as in IS ROPOT tests).
export const DEFAULT_TOLERANCE = 0.0005;

export function matchesExpected(expected, input) {
  const typed = String(input ?? '').trim();
  if (!typed) return false;
  if (expected.value === null) return typed.toLowerCase() === expected.source.toLowerCase();
  const value = evaluate(typed);
  if (!Number.isFinite(value)) return false;
  const tol = expected.tol ?? DEFAULT_TOLERANCE;
  return Math.abs(value - expected.value) <= tol + 1e-9 * Math.max(1, Math.abs(expected.value));
}

// Arithmetic expressions for [number] answers: numbers (decimal point or comma), + - * / ^,
// parentheses, implicit multiplication is not supported. Functions: log (base 2, as in
// information theory), log2, log10, ln, sqrt, exp, abs; constants e and pi. Returns NaN when the
// text is not a valid expression.
const FUNCTIONS = {
  __proto__: null,
  log: Math.log2,
  log2: Math.log2,
  lg: Math.log2,
  log10: Math.log10,
  ln: Math.log,
  sqrt: Math.sqrt,
  exp: Math.exp,
  abs: Math.abs,
};
const CONSTANTS = { __proto__: null, e: Math.E, pi: Math.PI, π: Math.PI };

function tokenize(text) {
  const tokens = [];
  const pattern = /\s*(?:(\d+(?:[.,]\d+)?|[.,]\d+)|([A-Za-zπ][A-Za-z0-9]*)|(\*\*|[-+*/^()·×−]))/y;
  let match;
  let end = 0;
  while (end < text.length && (match = pattern.exec(text))) {
    end = pattern.lastIndex;
    if (match[1]) tokens.push({ kind: 'num', value: Number(match[1].replace(',', '.')) });
    else if (match[2]) tokens.push({ kind: 'name', value: match[2].toLowerCase() });
    else tokens.push({ kind: 'op', value: { '**': '^', '·': '*', '×': '*', '−': '-' }[match[3]] ?? match[3] });
  }
  if (text.slice(end).trim()) return null;
  return tokens;
}

export function evaluate(text) {
  const tokens = tokenize(String(text));
  if (!tokens?.length) return NaN;
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (value) => peek()?.kind === 'op' && peek().value === value;
  const fail = () => {
    throw new Error('syntax');
  };

  // expr := term (('+'|'-') term)*; term := unary (('*'|'/') unary)*;
  // unary := ('-'|'+') unary | power; power := atom ('^' unary)?
  function expr() {
    let value = term();
    while (isOp('+') || isOp('-')) value = tokens[pos++].value === '+' ? value + term() : value - term();
    return value;
  }
  function term() {
    let value = unary();
    while (isOp('*') || isOp('/')) value = tokens[pos++].value === '*' ? value * unary() : value / unary();
    return value;
  }
  function unary() {
    if (isOp('-')) return pos++, -unary();
    if (isOp('+')) return pos++, unary();
    return power();
  }
  function power() {
    const base = atom();
    if (isOp('^')) return pos++, base ** unary();
    return base;
  }
  function atom() {
    const token = tokens[pos++];
    if (!token) fail();
    if (token.kind === 'num') return token.value;
    if (token.kind === 'op' && token.value === '(') {
      const value = expr();
      if (!isOp(')')) fail();
      pos++;
      return value;
    }
    if (token.kind === 'name') {
      if (token.value in FUNCTIONS) {
        if (!isOp('(')) fail();
        pos++;
        const value = expr();
        if (!isOp(')')) fail();
        pos++;
        return FUNCTIONS[token.value](value);
      }
      if (token.value in CONSTANTS) return CONSTANTS[token.value];
    }
    return fail();
  }

  try {
    const value = expr();
    return pos === tokens.length ? value : NaN;
  } catch {
    return NaN;
  }
}
