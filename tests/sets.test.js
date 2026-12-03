import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseSet } from '../js/parser.js';
import { readIndex } from '../js/sets.js';

const read = (file) => readFileSync(new URL(`../sets/${file}`, import.meta.url), 'utf8');
const ABSOLUTE = /\b(always|never|only|all|every|must)\b/i;

// Share of absolute wording found in wrong options, across single and multi questions.
function absolutesInWrongOptions(questions) {
  const options = questions
    .filter((q) => q.type !== 'order')
    .flatMap((q) => q.options.map((text, i) => ({ text, correct: q.correct.includes(i) })))
    .filter(({ text }) => ABSOLUTE.test(text));
  return options.filter(({ correct }) => !correct).length / options.length;
}

test('every built-in set parses', () => {
  for (const file of readIndex(JSON.parse(read('index.json'))).files) {
    assert.deepEqual(parseSet(read(file)).errors, [], file);
  }
});

test('pb007/exam.txt is exam-style, cited and not guessable', () => {
  const { questions } = parseSet(read('pb007/exam.txt'));
  assert.ok(questions.length >= 120, `${questions.length} questions`);
  assert.equal(new Set(questions.map((q) => q.id)).size, questions.length, 'duplicate questions');
  for (const q of questions) {
    assert.ok(['exact', 'sum'].includes(q.type), `line ${q.line}: ${q.type}`);
    assert.ok(q.sources.length, `line ${q.line}: no source`);
    assert.ok(q.explanation || q.options.every((_, i) => q.notes[i]), `line ${q.line}: no explanation`);
    assert.ok(q.correct.length < q.options.length, `line ${q.line}: every option is correct`);
  }
  const single = questions.filter((q) => q.correct.length === 1);
  const longest = single.filter((q) => {
    const lengths = q.options.map((option) => option.length);
    const max = Math.max(...lengths);
    return lengths[q.correct[0]] === max && lengths.filter((length) => length === max).length === 1;
  });
  assert.ok(longest.length / single.length < 0.4, `pick longest: ${longest.length}/${single.length}`);
  assert.ok(absolutesInWrongOptions(questions) < 0.8, `absolutes: ${absolutesInWrongOptions(questions)}`);
});
