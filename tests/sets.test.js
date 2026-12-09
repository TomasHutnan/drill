import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseSet } from '../js/parser.js';
import { combineParts, readIndex } from '../js/sets.js';
import { DEFAULTS, createSession, inParts } from '../js/session.js';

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

const pb007 = readIndex(JSON.parse(read('index.json'))).courses.find((course) => course.id === 'pb007');

test('pb007 exam files are tagged and keep their questions unique', () => {
  const ids = new Set();
  for (const file of pb007.files) {
    const set = parseSet(read(file));
    assert.deepEqual(set.errors, [], file);
    assert.equal(set.tags.length, 1, `${file}: one tag`);
    for (const q of set.questions) {
      assert.ok(!ids.has(q.id), `${file}:${q.line}: duplicate`);
      ids.add(q.id);
    }
  }
});

test('pb007 exam questions are exam-style, cited and not guessable', () => {
  const questions = pb007.files.flatMap((file) => parseSet(read(file)).questions);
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

test('a course set can be made of several tagged files', () => {
  const index = readIndex({ courses: [{ id: 'c', sets: ['c/a.txt', { id: 'c/x', title: 'X', files: ['c/x/1.txt', 'c/x/2.txt'] }] }] });
  assert.deepEqual(index.files, ['c/a.txt', 'c/x/1.txt', 'c/x/2.txt']);
  const one = parseSet('title: One\ntags: Theory\nfeedback: immediate\n[single] A?\n* a\n- b\n');
  const two = parseSet('tags: UML\nfeedback: end\ncount: 5\n[single] B?\n* a\n- b\n[single] C?\n* a\n- b\n');
  const set = combineParts('c/x', 'X', [{ file: 'c/x/1.txt', parsed: one }, { file: 'c/x/2.txt', parsed: two }]);
  assert.deepEqual(set.parts.map((p) => [p.file, p.title, p.tags, p.count]), [
    ['c/x/1.txt', 'One', ['Theory'], 1],
    ['c/x/2.txt', 'c/x/2.txt', ['UML'], 2],
  ]);
  assert.deepEqual(set.options, { feedback: 'immediate', count: 5 });
  assert.deepEqual(set.questions.map((q) => [q.number, q.part, q.tags[0]]), [
    [1, 'c/x/1.txt', 'Theory'],
    [2, 'c/x/2.txt', 'UML'],
    [3, 'c/x/2.txt', 'UML'],
  ]);
  assert.equal(inParts(set, ['c/x/2.txt']).length, 2);
  assert.equal(inParts(set, undefined).length, 3);
  const session = createSession(set, { ...DEFAULTS, parts: ['c/x/1.txt'] }, []);
  assert.deepEqual(session.items.map((item) => item.id), [set.questions[0].id]);
});

test('a question repeated in a second file is kept once', () => {
  const text = '[single] A?\n* a\n- b\n';
  const set = combineParts('x', 'X', [
    { file: '1', parsed: parseSet(text) },
    { file: '2', parsed: parseSet(text) },
  ]);
  assert.deepEqual(set.questions.map((q) => q.part), ['1']);
  assert.deepEqual(set.parts.map((p) => p.count), [1, 0]);
});

test('draft courses are left out of the site but kept for checks', () => {
  const index = { courses: [{ id: 'a', sets: ['a/x.txt'] }, { id: 'b', draft: true, sets: ['b/y.txt'] }] };
  assert.deepEqual(readIndex(index).courses.map((c) => c.id), ['a']);
  assert.deepEqual(readIndex(index).files, ['a/x.txt']);
  assert.deepEqual(readIndex(index, { drafts: true }).files, ['a/x.txt', 'b/y.txt']);
});
