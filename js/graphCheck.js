// Static checks of the ```graph blocks in a set file, used by scripts/check-set.js.
//
// Assertions are comment lines inside a graph block, so a calculation answer can be checked
// against the figure:
//   # check: area(R2) = 4.5        area of the named area or region (shoelace formula)
//   # check: E on S D              point or target E lies on lines or curves S and D
//   # check: x(E) = 2              coordinate of a named point or target (also y(E))
import { parseGraph } from './graph.js';

const EPS = 1e-6;

// Every ```graph block of a set file: { line (file line of the first graph line), lines }.
// Blocks inside explanations and notes (`> ` prefixed) count too.
export function graphBlocks(text) {
  const blocks = [];
  let open = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim().replace(/^>\s?/, '').trim();
    if (open) {
      if (/^```\s*$/.test(line)) {
        blocks.push(open);
        open = null;
      } else open.lines.push(line);
    } else if (/^```graph\s*$/.test(line)) open = { line: i + 2, lines: [] };
  });
  return blocks;
}

export const polygonArea = (points) =>
  Math.abs(points.reduce((sum, [x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    return sum + x1 * y2 - x2 * y1;
  }, 0)) / 2;

function inside([x, y], points) {
  let result = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) result = !result;
  }
  return result;
}

// True when two polygons share interior (sampled on a grid; touching edges do not count).
export function overlaps(a, b) {
  const all = [...a, ...b];
  const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  const n = 120;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const p = [x0 + ((i + 0.5) / n) * (x1 - x0), y0 + ((j + 0.5) / n) * (y1 - y0)];
      if (inside(p, a) && inside(p, b)) return true;
    }
  }
  return false;
}

// The drawn shape of a line (its points) or curve (Catmull-Rom, sampled), in data units.
function samples(item) {
  if (item.kind === 'line') return item.points;
  const p = [item.points[0], ...item.points, item.points.at(-1)];
  const out = [];
  for (let i = 1; i < p.length - 2; i++) {
    for (let k = 0; k <= 40; k++) {
      const t = k / 40;
      const point = [0, 1].map((d) => {
        const [a, b, c, e] = [p[i - 1][d], p[i][d], p[i + 1][d], p[i + 2][d]];
        return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (-a + 3 * b - 3 * c + e) * t * t * t);
      });
      out.push(point);
    }
  }
  return out;
}

function distanceToPath([x, y], path) {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const [[x1, y1], [x2, y2]] = [path[i], path[i + 1]];
    const len = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    const t = len ? Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / len)) : 0;
    best = Math.min(best, Math.hypot(x - (x1 + t * (x2 - x1)), y - (y1 + t * (y2 - y1))));
  }
  return best;
}

function checkAssertion(text, panels) {
  const items = panels.flatMap((panel) => panel.items.map((item) => ({ ...item, panel })));
  const named = (name) => items.find((item) => item.name === name);
  let m;
  if ((m = text.match(/^area\((\S+)\)\s*=\s*(-?[\d.]+)$/))) {
    const item = named(m[1]);
    if (!item?.points || (item.kind !== 'area' && item.kind !== 'region')) return `no area or region ${m[1]}`;
    const area = polygonArea(item.points);
    return Math.abs(area - Number(m[2])) > EPS ? `area(${m[1]}) is ${+area.toFixed(6)}, not ${m[2]}` : null;
  }
  if ((m = text.match(/^([xy])\((\S+)\)\s*=\s*(-?[\d.]+)$/))) {
    const item = named(m[2]);
    if (!item?.at) return `no point or target ${m[2]}`;
    const value = item.at[m[1] === 'x' ? 0 : 1];
    return Math.abs(value - Number(m[3])) > EPS ? `${m[1]}(${m[2]}) is ${value}, not ${m[3]}` : null;
  }
  if ((m = text.match(/^(\S+)\s+on\s+(.+)$/))) {
    const point = named(m[1]);
    if (!point?.at) return `no point or target ${m[1]}`;
    const { x, y } = point.panel;
    const tolerance = 0.01 * Math.max(x.max - x.min, y.max - y.min);
    for (const name of m[2].split(/[\s,]+/).filter(Boolean)) {
      const line = named(name);
      if (!line || (line.kind !== 'line' && line.kind !== 'curve')) return `no line or curve ${name}`;
      if (distanceToPath(point.at, samples(line)) > (line.kind === 'line' ? EPS : tolerance)) return `${m[1]} is not on ${name}`;
    }
    return null;
  }
  return `cannot read the check "${text}"`;
}

// Problems in one graph block: [{ line (within the block, 0 = whole graph), message }].
// `t` turns parser error codes into text.
export function checkGraph(lines, t = (code, { detail }) => `${code} ${detail}`) {
  const { panels, errors } = parseGraph(lines);
  if (errors.length) return errors.map(({ line, code, detail }) => ({ line, message: t(code, { detail }) }));
  const problems = [];
  lines.forEach((raw, i) => {
    const m = raw.trim().match(/^#\s*check:\s*(.+)$/);
    if (!m) return;
    const message = checkAssertion(m[1].trim(), panels);
    if (message) problems.push({ line: i + 1, message });
  });
  for (const panel of panels) {
    const regions = panel.items.filter((item) => item.kind === 'region');
    for (let i = 0; i < regions.length; i++) {
      for (let j = i + 1; j < regions.length; j++) {
        if (overlaps(regions[i].points, regions[j].points)) {
          problems.push({ line: regions[j].line, message: `click regions ${regions[i].name} and ${regions[j].name} overlap` });
        }
      }
    }
  }
  return problems;
}

// Question-level checks: every option of a graph-option question has a graph.
export function checkQuestion(q) {
  if (q.optionGraphs && q.options.some((_, i) => q.optionGraphs[i] == null)) return 'some options have a graph and others do not';
  return null;
}
