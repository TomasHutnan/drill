#!/usr/bin/env node
// Old name of scripts/check-set.js, kept so existing commands keep working.
import { fileURLToPath } from 'node:url';
import { checkCourse } from './check-set.js';

export { checkCourse };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [course, ...flags] = process.argv.slice(2);
  if (!course) {
    console.error('usage: node scripts/check-set.js <course> [--list]');
    process.exit(2);
  }
  process.exitCode = checkCourse(course, { list: flags.includes('--list') }) ? 1 : 0;
}
