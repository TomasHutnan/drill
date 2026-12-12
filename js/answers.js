import { maskMath } from './math.js';

// Helpers for the typed question kinds: [cloze] blanks, [number] answers and their evaluation.

// A cloze blank is `{option|*correct|option}`: at least one `|`, exactly one `*`.
// `\{` is a literal brace (e.g. a set `\{1, 2\}`), never a blank. Options may contain `$…$`
// formulas; braces and `|` inside a formula are TeX, never blank markup. Blanks are found in
// the text with its formulas masked, then cut from the original text at the same positions.
const BLANK = /(?<!\\)\{([^{}]*\|[^{}]*)\}/g;

function blankMatches(text) {
  const masked = maskMath(text);
  return { masked, matches: [...masked.matchAll(BLANK)] };
}

export function parseBlanks(text) {
  const { matches } = blankMatches(text);
  return matches.map((match) => {
    // Split the original option text at the `|` of the masked text.
    const raw = [];
    let from = match.index + 1;
    for (let i = from; i <= match.index + match[0].length - 1; i++) {
      if (i === match.index + match[0].length - 1 || match.input[i] === '|') {
        raw.push(text.slice(from, i).trim());
        from = i + 1;
      }
    }
    const correct = raw.flatMap((option, i) => (option.startsWith('*') ? [i] : []));
    return { options: raw.map((option) => option.replace(/^\*\s*/, '')), correct: correct.length === 1 ? correct[0] : -1 };
  });
}

// Splits cloze text into strings and blank indices: "a {x|*y} b" -> ["a ", 0, " b"].
// Strings keep their formulas as `$…$` source, for rendering; `\{`, `\}` outside formulas
// become plain braces.
export function clozeSegments(text) {
  const { masked, matches } = blankMatches(text);
  const piece = (from, to) => unescape(text.slice(from, to), masked.slice(from, to));
  const segments = [];
  let last = 0;
  matches.forEach((match, index) => {
    segments.push(piece(last, match.index), index);
    last = match.index + match[0].length;
  });
  segments.push(piece(last, text.length));
  return segments.filter((segment) => segment !== '');
}

// Drops the backslash of `\{` and `\}` where the masked text still has it (outside formulas).
const unescape = (text, masked) => {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    if (masked[i] === '\\' && (masked[i + 1] === '{' || masked[i + 1] === '}')) continue;
    out += text[i];
  }
  return out;
};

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
