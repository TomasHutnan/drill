#!/usr/bin/env node
// Renders every `$…$` formula of the given set files with the vendored KaTeX and reports
// formulas KaTeX cannot parse. Usage: node scripts/check-math.js sets/bpe_mie1/*.txt
// Exits 1 on any error. Also flags Czech decimal commas written without braces (`0,4` in a
// formula renders as "0, 4"; write `0{,}4`), in sets with `decimal: comma`.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { splitMath } from '../js/math.js';

const require = createRequire(import.meta.url);
const katex = require('../vendor/katex/katex.min.js');

let errors = 0;
let formulas = 0;
for (const file of process.argv.slice(2)) {
  const lines = readFileSync(file, 'utf8').split('\n');
  // The decimal-comma check only applies to sets that write decimals with a comma.
  const comma = lines.some((line) => /^decimal:\s*comma\s*$/.test(line));
  let fence = false;
  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) fence = !fence;
    if (fence || /^\s*#/.test(line)) return;
    for (const part of splitMath(line)) {
      if (part.type !== 'math') continue;
      formulas += 1;
      const where = `${file}:${i + 1}`;
      try {
        katex.renderToString(part.tex, { throwOnError: true, displayMode: part.display });
      } catch (error) {
        errors += 1;
        console.log(`ERROR ${where}: ${part.source} — ${error.message}`);
      }
      if (comma && /\d,\d/.test(part.tex)) {
        errors += 1;
        console.log(`ERROR ${where}: ${part.source} — decimal comma without braces, write {,}`);
      }
    }
  });
}
console.log(`${formulas} formulas, ${errors} errors`);
process.exitCode = errors ? 1 : 0;
