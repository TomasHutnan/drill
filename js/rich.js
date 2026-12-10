// Rich text in questions, explanations and option notes: plain paragraphs, GFM pipe tables
// (lines starting with `|`) and fenced blocks (```graph … ```).

const SEPARATOR = /^\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?$/;

// `| a | b\| c |` -> ['a', 'b| c']
export function tableCells(line) {
  const inner = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return inner.split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll('\\|', '|'));
}

function alignOf(cell) {
  const left = cell.startsWith(':');
  const right = cell.endsWith(':');
  return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
}

function table(lines) {
  const rows = lines.map(tableCells);
  if (lines.length > 1 && SEPARATOR.test(lines[1].trim())) {
    return { type: 'table', head: rows[0], align: rows[1].map(alignOf), rows: rows.slice(2) };
  }
  return { type: 'table', head: null, align: [], rows };
}

// Splits text into blocks: { type: 'text', text }, { type: 'table', head, align, rows }
// and { type: 'block', lang, lines }. An unclosed fence runs to the end of the text.
export function splitRich(text) {
  const blocks = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    if (run[0].startsWith('|')) blocks.push(table(run));
    else blocks.push({ type: 'text', text: run.join('\n') });
    run = [];
  };
  const lines = (text ?? '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.trim().match(/^```\s*([\w-]*)\s*$/);
    if (fence) {
      flush();
      const body = [];
      while (++i < lines.length && !/^```\s*$/.test(lines[i].trim())) body.push(lines[i]);
      blocks.push({ type: 'block', lang: fence[1], lines: body });
      continue;
    }
    const isRow = line.trim().startsWith('|');
    if (run.length && isRow !== run[0].startsWith('|')) flush();
    run.push(isRow ? line.trim() : line);
  }
  flush();
  return blocks.filter((block) => block.type !== 'text' || block.text.trim());
}

export const hasRich = (text) => /^\s*(\||```)/m.test(text ?? '');

// One line of plain text for exports and the results list: a graph becomes a marker,
// a table its rows with cells separated by " | ".
export function plainText(text, graphLabel = '[graph]') {
  if (!hasRich(text)) return text;
  return splitRich(text)
    .map((block) => {
      if (block.type === 'text') return block.text;
      if (block.type === 'table') return [block.head, ...block.rows].filter(Boolean).map((row) => row.join(' | ')).join('\n');
      return block.lang === 'graph' ? graphLabel : block.lines.join('\n');
    })
    .join('\n');
}
