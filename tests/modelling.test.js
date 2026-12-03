import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { cleanProgress, encode64, parseTask, plantumlUrl, reviewPrompt, selfCheck, weakSpots } from '../js/modelling.js';

const TASK = `title: Gym: class diagram
diagram: class
minutes: 40
@ D04 s10-31
@ K s5

## Task

A gym has **members**:

- Each member has a \`name\`.
- A member books 0..* classes.

## Model solution

\`\`\`plantuml
@startuml
class Member
@enduml
\`\`\`

Booking could also be an association class.

## Checklist

- (classes) Member is a class. @ D04 s10
- (requirements) A member books 0..* classes. @ task
- (multiplicity) Both ends have multiplicities.
`;

test('parses a modelling task', () => {
  const task = parseTask(TASK);
  assert.deepEqual(task.errors, []);
  assert.equal(task.title, 'Gym: class diagram');
  assert.equal(task.diagram, 'class');
  assert.equal(task.minutes, 40);
  assert.deepEqual(task.sources, [{ doc: 'D04', loc: 's10-31' }, { doc: 'K', loc: 's5' }]);
  assert.match(task.task, /^A gym has \*\*members\*\*:/);
  assert.equal(task.given, '');
  assert.equal(task.solution, '@startuml\nclass Member\n@enduml');
  assert.equal(task.notes, 'Booking could also be an association class.');
  assert.deepEqual(task.checklist, [
    { category: 'classes', text: 'Member is a class.', source: { doc: 'D04', loc: 's10' } },
    { category: 'requirements', text: 'A member books 0..* classes.', source: null },
    { category: 'multiplicity', text: 'Both ends have multiplicities.', source: null },
  ]);
});

test('section names are not looked up on the prototype', () => {
  assert.deepEqual(parseTask('title: X\n## constructor\n').errors.slice(0, 1), ['unknown section: constructor']);
});

test('reports missing parts and bad checklist lines', () => {
  const task = parseTask('title: X\n\n## Task\n\nDo it.\n\n## Checklist\n\n- no category\n## Extra\n');
  assert.deepEqual(task.errors, [
    'unknown section: Extra',
    'bad checklist item: - no category',
    'missing model solution (```plantuml block)',
    'missing checklist',
  ]);
});

test('the review prompt carries the task, the solution and the checklist', () => {
  const task = parseTask(TASK);
  const prompt = reviewPrompt(task, { solution: '@startuml\nclass Gym\n@enduml', course: 'PB007' });
  assert.match(prompt, /for PB007/);
  assert.match(prompt, /## My solution\n\n```plantuml\n@startuml\nclass Gym\n@enduml\n```/);
  assert.match(prompt, /## Model solution/);
  assert.match(prompt, /1\. \(classes\) Member is a class\./);
  assert.match(prompt, /points out of 35/);
  const bare = reviewPrompt(task, { includeModel: false });
  assert.doesNotMatch(bare, /Model solution/);
  assert.match(bare, /\(attached as an image\)/);
});

test('PlantUML links deflate and encode the source', async () => {
  const source = '@startuml\nAlice -> Bob: hello\n@enduml';
  const url = await plantumlUrl(source);
  assert.match(url, /^https:\/\/www\.plantuml\.com\/plantuml\/svg\/[0-9A-Za-z_-]+$/);
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const digits = [...url.split('/').at(-1)].map((c) => alphabet.indexOf(c));
  const bytes = [];
  for (let i = 0; i < digits.length; i += 4) {
    const [a, b, c, d] = digits.slice(i, i + 4);
    bytes.push((a << 2) | (b >> 4), ((b & 15) << 4) | (c >> 2), ((c & 3) << 6) | d);
  }
  // Padding bytes after the stream end are ignored by inflate.
  assert.equal(inflateRawSync(Buffer.from(bytes)).toString(), source);
  assert.equal(encode64(new Uint8Array([0, 0, 0])), '0000');
});

test('weak spots rank categories by share of missed checks', () => {
  const item = (category, text) => ({ category, text });
  const task = { id: 't', checklist: [item('multiplicity', 'a'), item('classes', 'b'), item('multiplicity', 'c')] };
  const progress = { t: { history: [selfCheck(task, ['b']), selfCheck(task, ['a', 'b'])] } };
  assert.deepEqual(weakSpots([task], progress), [['multiplicity', 3, 4]]);
  assert.deepEqual(weakSpots([task], {}), []);
  // An item added after the checks does not count as missed in them.
  const edited = { ...task, checklist: [...task.checklist, item('classes', 'new')] };
  assert.deepEqual(weakSpots([edited], progress), [['multiplicity', 3, 4]]);
});

test('saved progress is cleaned before use', () => {
  assert.deepEqual(cleanProgress(null), {});
  assert.deepEqual(cleanProgress(JSON.parse('{"__proto__": {"history": []}}')), {});
  assert.deepEqual(cleanProgress({ a: 5, b: { history: 'x', solution: 3 }, c: { history: [null, { date: 'd', passed: [1, 'x'] }] } }), {
    b: { solution: '', history: [] },
    c: { solution: '', history: [{ date: 'd', items: [], passed: ['x'], total: 0 }] },
  });
});

test('every listed modelling task parses and has a solution and checklist', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (file) => readFileSync(new URL(`../sets/${file}`, import.meta.url), 'utf8');
  const index = JSON.parse(read('index.json'));
  const files = index.courses.flatMap((course) => course.modelling ?? []);
  assert.ok(files.length > 0);
  for (const file of files) {
    const task = parseTask(read(file));
    assert.deepEqual(task.errors, [], file);
    assert.ok(['class', 'sequence', 'state', 'activity', 'use case'].includes(task.diagram), `${file}: ${task.diagram}`);
    assert.ok(task.minutes > 0, file);
    if (task.diagram === 'sequence') assert.ok(task.given, `${file}: a sequence task gives a class diagram`);
  }
});
