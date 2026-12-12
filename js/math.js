// Splits text into plain parts and TeX formulas: `$…$` inline, `$$…$$` display.
// Like Pandoc: an inline formula opens with `$` followed by a non-space and closes with `$`
// preceded by a non-space and not followed by a digit, so prices such as "$440M in 30 minutes"
// stay text. `\$` is a literal dollar sign outside formulas. A formula never spans a blank line.

// -> [{ type: 'text', text } | { type: 'math', tex, display, source, start, end }]
// (start and end: the formula's position in `text`, dollar signs included)
export function splitMath(text) {
  const parts = [];
  let buffer = '';
  const flush = () => {
    if (buffer) parts.push({ type: 'text', text: buffer });
    buffer = '';
  };
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === '\\' && text[i + 1] === '$') {
      buffer += '$';
      i += 2;
      continue;
    }
    if (char !== '$') {
      buffer += char;
      i += 1;
      continue;
    }
    const display = text[i + 1] === '$';
    const close = display ? findDisplayClose(text, i + 2) : findInlineClose(text, i + 1);
    if (close < 0) {
      buffer += display ? '$$' : '$';
      i += display ? 2 : 1;
      continue;
    }
    const start = i + (display ? 2 : 1);
    const tex = text.slice(start, close).trim();
    const end = close + (display ? 2 : 1);
    flush();
    parts.push({ type: 'math', tex, display, source: text.slice(i, end), start: i, end });
    i = end;
  }
  flush();
  return parts;
}

function findDisplayClose(text, from) {
  for (let j = from; j < text.length - 1; j++) {
    if (text[j] === '\\') j += 1;
    else if (text[j] === '$' && text[j + 1] === '$') return j > from ? j : -1;
    else if (text[j] === '\n' && text[j + 1] === '\n') return -1;
  }
  return -1;
}

function findInlineClose(text, from) {
  if (from >= text.length || /\s/.test(text[from])) return -1;
  for (let j = from; j < text.length; j++) {
    if (text[j] === '\\') j += 1;
    else if (text[j] === '\n' && text[j + 1] === '\n') return -1;
    else if (text[j] === '$') {
      if (/\s/.test(text[j - 1]) || /\d/.test(text[j + 1] ?? '')) continue;
      return j;
    }
  }
  return -1;
}

export const hasMath = (text) => typeof text === 'string' && text.includes('$') && splitMath(text).some((part) => part.type === 'math');

// `text` with every formula replaced by NUL characters of the same length: positions stay
// valid, and nothing inside a formula (braces, `|`) can be mistaken for markup around it.
export function maskMath(text) {
  if (!text.includes('$')) return text;
  let masked = '';
  let last = 0;
  for (const part of splitMath(text)) {
    if (part.type !== 'math') continue;
    masked += text.slice(last, part.start) + '\0'.repeat(part.end - part.start);
    last = part.end;
  }
  return masked + text.slice(last);
}
