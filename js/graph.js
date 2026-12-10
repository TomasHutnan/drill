// Graph notation (```graph blocks), documented in README.md: parseGraph reads the text,
// layoutGraph turns it into SVG element descriptions (pure, so it can be tested without a DOM),
// describeGraph writes a text description for screen readers.
//
//   x 0..4 step 1 "quantity"        axis range, tick step, label (step and label optional)
//   y 0..12 step 3 "price"
//   grid                            background grid at the ticks
//   line S (0,2) (4,10) [dashed]    polyline; the name is drawn at its last point
//   curve I1 (1,10) (2,5) (4,2.5)   smooth curve through the points (Catmull-Rom)
//   point A (1,9) [guides]          labelled dot; guides: dashed lines to both axes
//   label "S'" (3.6,9)              free text
//   arrow (1,6) (2,6)               arrow, e.g. for a shift
//   area "label" (0,9) (1,9) (0,6)  hatched polygon, its label in the legend
//   region R1 (..) (..) (..)        clickable area of a [click] question
//   target P (2,6)                  clickable point of a [click] question
//   panel "(b)"                     starts the next panel of a 2-column grid
//
// Flags may follow a command: `dashed`, `after` (shown only once the question is checked),
// `guides` (points), and a label position `n ne e se s sw w nw` (points, lines, labels).
// Lines starting with `#` are comments (`# check: …` lines are read by scripts/check-set.js).

const POSITIONS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
const FLAGS = new Set(['dashed', 'after', 'guides', ...POSITIONS]);
const NUMBER = String.raw`-?\d+(?:\.\d+)?`;
const POINT = new RegExp(String.raw`^\(\s*(${NUMBER})\s*[,;]\s*(${NUMBER})\s*\)$`);
const RANGE = new RegExp(String.raw`^(${NUMBER})\.\.(${NUMBER})$`);

// Tokens: "quoted text", (x,y) points and plain words.
function tokenize(line) {
  const tokens = [];
  const re = /"([^"]*)"|\([^)]*\)|\S+/g;
  let m;
  while ((m = re.exec(line))) tokens.push(m[1] !== undefined ? { text: m[1] } : m[0]);
  return tokens;
}

const newPanel = (title = '') => ({ title, x: null, y: null, grid: false, items: [] });

// Returns { panels, errors }. Each error is { line (1-based within the block), code, detail }.
export function parseGraph(lines) {
  const panels = [newPanel()];
  const errors = [];
  let panel = panels[0];
  let started = false;
  lines.forEach((raw, index) => {
    const line = raw.trim();
    const no = index + 1;
    if (!line || line.startsWith('#')) return;
    const fail = (code, detail = '') => errors.push({ line: no, code, detail });
    const [command, ...rest] = tokenize(line);
    const points = [];
    const flags = new Set();
    const texts = [];
    const words = [];
    let extra = null;
    for (let i = 0; i < rest.length; i++) {
      const token = rest[i];
      if (typeof token === 'object') texts.push(token.text);
      else if (token.startsWith('(')) {
        const m = token.match(POINT);
        if (m) points.push([Number(m[1]), Number(m[2])]);
        else fail('graph.err.point', token);
      } else if (token === 'step' && command !== 'x' && command !== 'y') fail('graph.err.unknown', token);
      else if (FLAGS.has(token)) flags.add(token);
      else words.push(token);
    }

    if (command === 'panel') {
      if (started) panels.push((panel = newPanel(texts[0] ?? '')));
      else panel.title = texts[0] ?? '';
      started = true;
      return;
    }
    started = true;

    if (command === 'x' || command === 'y') {
      const range = (words[0] ?? '').match(RANGE);
      const stepAt = words.indexOf('step');
      const step = stepAt >= 0 ? Number(words[stepAt + 1]) : null;
      if (!range || Number(range[2]) <= Number(range[1])) return fail('graph.err.range', words[0] ?? '');
      if (stepAt >= 0 && !(step > 0)) return fail('graph.err.step', words[stepAt + 1] ?? '');
      panel[command] = { min: Number(range[1]), max: Number(range[2]), step, label: texts[0] ?? '' };
      return;
    }
    if (command === 'grid') {
      panel.grid = true;
      return;
    }
    const position = POSITIONS.find((p) => flags.has(p)) ?? null;
    const item = { kind: command, after: flags.has('after'), dashed: flags.has('dashed'), position, line: no };
    const name = words[0] ?? null;
    switch (command) {
      case 'line':
      case 'curve':
        if (points.length < 2) return fail('graph.err.points', command);
        extra = { name, label: texts[0] ?? name, points };
        break;
      case 'point':
      case 'target':
        if (points.length !== 1) return fail('graph.err.points', command);
        if (command === 'target' && !name) return fail('graph.err.name', command);
        extra = { name, label: texts[0] ?? name, at: points[0], guides: flags.has('guides') };
        break;
      case 'label':
        if (points.length !== 1 || !texts.length) return fail('graph.err.points', command);
        extra = { label: texts[0], at: points[0] };
        break;
      case 'arrow':
        if (points.length !== 2) return fail('graph.err.points', command);
        extra = { points };
        break;
      case 'area':
      case 'region':
        if (points.length < 3) return fail('graph.err.points', command);
        if (command === 'region' && !name) return fail('graph.err.name', command);
        extra = { name, label: texts[0] ?? null, points };
        break;
      default:
        return fail('graph.err.unknown', command);
    }
    panel.items.push({ ...item, ...extra });
  });
  panels.forEach((p, i) => {
    if (!p.x || !p.y) errors.push({ line: 0, code: 'graph.err.axes', detail: p.title || String(i + 1) });
  });
  return { panels, errors };
}

// ---------- Layout ----------

export const PANEL = { width: 320, height: 240, left: 46, right: 40, top: 22, bottom: 40 };
const OFFSETS = {
  n: [0, -8, 'middle'], ne: [6, -6, 'start'], e: [8, 4, 'start'], se: [6, 14, 'start'],
  s: [0, 16, 'middle'], sw: [-6, 14, 'end'], w: [-8, 4, 'end'], nw: [-6, -6, 'end'],
};

export function formatNumber(value, decimal = 'dot') {
  const text = String(+value.toFixed(6));
  return decimal === 'comma' ? text.replace('.', ',') : text;
}

function niceStep(span) {
  const raw = span / 5;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((f) => f * power).find((s) => s >= raw);
}

function ticks({ min, max, step }) {
  const s = step ?? niceStep(max - min);
  const list = [];
  for (let i = Math.ceil(min / s - 1e-9); i * s <= max + 1e-9; i++) list.push(+(i * s).toFixed(9));
  return list;
}

const r = (n) => Math.round(n * 10) / 10;

// Catmull-Rom spline through the points as a cubic Bézier path.
export function smoothPath(points) {
  const p = [points[0], ...points, points.at(-1)];
  let d = `M${r(p[1][0])} ${r(p[1][1])}`;
  for (let i = 1; i < p.length - 2; i++) {
    const c1 = [p[i][0] + (p[i + 1][0] - p[i - 1][0]) / 6, p[i][1] + (p[i + 1][1] - p[i - 1][1]) / 6];
    const c2 = [p[i + 1][0] - (p[i + 2][0] - p[i][0]) / 6, p[i + 1][1] - (p[i + 2][1] - p[i][1]) / 6];
    d += ` C${r(c1[0])} ${r(c1[1])} ${r(c2[0])} ${r(c2[1])} ${r(p[i + 1][0])} ${r(p[i + 1][1])}`;
  }
  return d;
}

const polyline = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${r(x)} ${r(y)}`).join(' ');

export const centroid = (points) => [
  points.reduce((sum, [x]) => sum + x, 0) / points.length,
  points.reduce((sum, [, y]) => sum + y, 0) / points.length,
];

function textAt([x, y], position, text, cls, extra = {}) {
  const [dx, dy, anchor] = OFFSETS[position];
  return { tag: 'text', attrs: { x: r(x + dx), y: r(y + dy), 'text-anchor': anchor }, text, cls, ...extra };
}

// Lays out one panel at (ox, oy). Items: { tag, attrs, text?, cls, after, clip, title?, target? }.
function layoutPanel(panel, index, ox, oy, decimal, checked, out) {
  const { width, height, left, right, top, bottom } = PANEL;
  const plot = { x: ox + left, y: oy + top, w: width - left - right, h: height - top - bottom };
  const { x: ax, y: ay } = panel;
  const sx = (x) => plot.x + ((x - ax.min) / (ax.max - ax.min)) * plot.w;
  const sy = (y) => plot.y + plot.h - ((y - ay.min) / (ay.max - ay.min)) * plot.h;
  const at = ([x, y]) => [sx(x), sy(y)];
  const clampX = (x) => Math.min(plot.x + plot.w, Math.max(plot.x, x));
  const clampY = (y) => Math.min(plot.y + plot.h, Math.max(plot.y, y));
  const push = (item) => out.items.push({ after: false, clip: false, panel: index, ...item });
  const fmt = (n) => formatNumber(n, decimal);
  const xTicks = ticks(ax);
  const yTicks = ticks(ay);
  const baseX = sx(Math.max(ax.min, Math.min(ax.max, 0)));
  const baseY = sy(Math.max(ay.min, Math.min(ay.max, 0)));

  if (panel.title) push({ tag: 'text', attrs: { x: ox + 8, y: oy + 14 }, text: panel.title, cls: 'panel-title' });
  if (panel.grid) {
    for (const x of xTicks) push({ tag: 'line', attrs: { x1: r(sx(x)), y1: plot.y, x2: r(sx(x)), y2: plot.y + plot.h }, cls: 'grid' });
    for (const y of yTicks) push({ tag: 'line', attrs: { x1: plot.x, y1: r(sy(y)), x2: plot.x + plot.w, y2: r(sy(y)) }, cls: 'grid' });
  }

  // Areas first, so lines and points are drawn over them.
  let pattern = 0;
  for (const item of panel.items.filter((i) => i.kind === 'area')) {
    const k = pattern++ % 4;
    push({ tag: 'path', attrs: { d: `${polyline(item.points.map(at))} Z` }, cls: `area hatch-${k}`, pattern: k, after: item.after, clip: true, title: item.label });
    if (item.label) out.legend.push({ label: item.label, pattern: k, after: item.after });
  }

  // Axes with ticks and labels.
  push({ tag: 'line', attrs: { x1: plot.x, y1: r(baseY), x2: plot.x + plot.w + 8, y2: r(baseY) }, cls: 'axis' });
  push({ tag: 'line', attrs: { x1: r(baseX), y1: plot.y + plot.h, x2: r(baseX), y2: plot.y - 8 }, cls: 'axis' });
  // A guide's value replaces a tick label it would overlap.
  const guides = panel.items.filter((item) => item.kind === 'point' && item.guides && (checked || !item.after));
  const near = (ticks, scale, gap, pick) => (v) => guides.some((g) => Math.abs(scale(pick(g.at)) - scale(v)) < gap && Math.abs(pick(g.at) - v) > 1e-9);
  const hideX = near(xTicks, sx, 18, ([x]) => x);
  const hideY = near(yTicks, sy, 11, ([, y]) => y);
  for (const x of xTicks) {
    push({ tag: 'line', attrs: { x1: r(sx(x)), y1: r(baseY), x2: r(sx(x)), y2: r(baseY + 4) }, cls: 'axis' });
    if (!hideX(x)) push({ tag: 'text', attrs: { x: r(sx(x)), y: r(baseY + 16), 'text-anchor': 'middle' }, text: fmt(x), cls: 'tick' });
  }
  for (const y of yTicks) {
    push({ tag: 'line', attrs: { x1: r(baseX - 4), y1: r(sy(y)), x2: r(baseX), y2: r(sy(y)) }, cls: 'axis' });
    if (!hideY(y)) push({ tag: 'text', attrs: { x: r(baseX - 7), y: r(sy(y) + 4), 'text-anchor': 'end' }, text: fmt(y), cls: 'tick' });
  }
  if (ax.label) push({ tag: 'text', attrs: { x: plot.x + plot.w + 8, y: r(baseY + 32), 'text-anchor': 'end' }, text: ax.label, cls: 'axis-label' });
  if (ay.label) push({ tag: 'text', attrs: { x: r(baseX + 6), y: plot.y - 8, 'text-anchor': 'start' }, text: ay.label, cls: 'axis-label' });

  for (const item of panel.items) {
    const after = item.after;
    const dashed = item.dashed ? ' dashed' : '';
    if (item.kind === 'line' || item.kind === 'curve') {
      const pts = item.points.map(at);
      const d = item.kind === 'curve' ? smoothPath(pts) : polyline(pts);
      push({ tag: 'path', attrs: { d }, cls: `curve${dashed}${after ? ' late' : ''}`, after, clip: true });
      if (item.label) {
        const end = pts.at(-1);
        // A line ending on the x axis gets its name above the axis, not on it.
        const onAxis = Math.abs(clampY(end[1]) - baseY) < 6;
        push(textAt([clampX(end[0]), clampY(end[1])], item.position ?? (onAxis ? 'ne' : 'e'), item.label, 'curve-label', { after }));
      }
    } else if (item.kind === 'point') {
      const [x, y] = at(item.at);
      if (item.guides) {
        const d = `M${r(x)} ${r(y)} L${r(x)} ${r(baseY)} M${r(x)} ${r(y)} L${r(baseX)} ${r(y)}`;
        push({ tag: 'path', attrs: { d }, cls: 'guide', after });
        if (!xTicks.some((v) => Math.abs(v - item.at[0]) < 1e-9))
          push({ tag: 'text', attrs: { x: r(x), y: r(baseY + 16), 'text-anchor': 'middle' }, text: fmt(item.at[0]), cls: 'tick extra', after });
        if (!yTicks.some((v) => Math.abs(v - item.at[1]) < 1e-9))
          push({ tag: 'text', attrs: { x: r(baseX - 7), y: r(y + 4), 'text-anchor': 'end' }, text: fmt(item.at[1]), cls: 'tick extra', after });
      }
      push({ tag: 'circle', attrs: { cx: r(x), cy: r(y), r: 3.5 }, cls: 'dot', after });
      if (item.label) push(textAt([x, y], item.position ?? 'ne', item.label, 'point-label', { after }));
    } else if (item.kind === 'label') {
      push(textAt(at(item.at), item.position ?? 'e', item.label, 'free-label', { after }));
    } else if (item.kind === 'arrow') {
      const [[x1, y1], [x2, y2]] = item.points.map(at);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = (turn) => [x2 - 9 * Math.cos(angle + turn), y2 - 9 * Math.sin(angle + turn)];
      const [a, b] = [head(0.45), head(-0.45)];
      push({ tag: 'path', attrs: { d: `M${r(x1)} ${r(y1)} L${r(x2)} ${r(y2)}` }, cls: `arrow${dashed}`, after });
      push({ tag: 'path', attrs: { d: `M${r(a[0])} ${r(a[1])} L${r(x2)} ${r(y2)} L${r(b[0])} ${r(b[1])} Z` }, cls: 'arrow-head', after });
    } else if (item.kind === 'region') {
      push({ tag: 'path', attrs: { d: `${polyline(item.points.map(at))} Z` }, cls: 'region', target: item.name, clip: true, center: at(centroid(item.points)) });
    } else if (item.kind === 'target') {
      const [x, y] = at(item.at);
      push({ tag: 'circle', attrs: { cx: r(x), cy: r(y), r: 4 }, cls: 'target', target: item.name, center: [x, y] });
    }
  }
  return plot;
}

// { width, height, panels: [{ title, plot }], items, legend } for a parsed graph without errors.
// `checked`: whether `after` items will be shown (their guide values replace tick labels only then).
export function layoutGraph({ panels }, { decimal = 'dot', checked = true } = {}) {
  const cols = panels.length > 1 ? 2 : 1;
  const rows = Math.ceil(panels.length / cols);
  const out = { items: [], legend: [] };
  const laid = panels.map((panel, i) => {
    const plot = layoutPanel(panel, i, (i % cols) * PANEL.width, Math.floor(i / cols) * PANEL.height, decimal, checked, out);
    return { title: panel.title, plot };
  });
  return { width: cols * PANEL.width, height: rows * PANEL.height, panels: laid, items: out.items, legend: out.legend };
}

// ---------- Text description ----------

// A plain-language description for screen readers and the "Graph description" box.
// `after` items are left out until the question is checked; click targets are described by the question.
export function describeGraph({ panels }, { t, decimal = 'dot', checked = false }) {
  const fmt = (n) => formatNumber(n, decimal);
  const sep = decimal === 'comma' ? '; ' : ', ';
  const pt = ([x, y]) => `(${fmt(x)}${sep}${fmt(y)})`;
  const pts = (list) => list.map(pt).join(' – ');
  const lines = [];
  for (const panel of panels) {
    if (panel.title) lines.push(t('graph.panel', { title: panel.title }));
    for (const axis of ['x', 'y']) {
      const a = panel[axis];
      lines.push(t('graph.axis', { axis, label: a.label || axis, min: fmt(a.min), max: fmt(a.max) }));
    }
    for (const item of panel.items) {
      if (item.after && !checked) continue;
      const name = item.label ?? '';
      if (item.kind === 'line' || item.kind === 'curve') lines.push(t(`graph.${item.kind}`, { name, points: pts(item.points) }));
      else if (item.kind === 'point') lines.push(t('graph.point', { name, at: pt(item.at) }));
      else if (item.kind === 'label') lines.push(t('graph.label', { name, at: pt(item.at) }));
      else if (item.kind === 'arrow') lines.push(t('graph.arrow', { points: pts(item.points) }));
      else if (item.kind === 'area') lines.push(t('graph.area', { name, points: pts(item.points) }));
    }
  }
  return lines;
}
