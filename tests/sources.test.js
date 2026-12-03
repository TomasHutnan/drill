import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readIndex } from '../js/sets.js';
import { bookOnly, locationText, sourceText } from '../js/sources.js';

const t = (key, { n }) => ({ 'source.slide': `slide ${n}`, 'source.slides': `slides ${n}`, 'source.page': `p. ${n}`, 'source.pages': `pp. ${n}` })[key];
const catalogue = { L04: { title: 'Lecture 4', kind: 'lecture' }, B1: { title: 'Book 1', kind: 'book' } };

test('formats locations', () => {
  assert.equal(locationText('s12', t), 'slide 12');
  assert.equal(locationText('s12-14', t), 'slides 12–14');
  assert.equal(locationText('p7, p9', t), 'pp. 7, 9');
  assert.equal(locationText('s9, s10, s12', t), 'slides 9, 10, 12');
  assert.equal(locationText('s9, s12-14', t), 'slide 9, slides 12–14');
  assert.equal(locationText('Figure 3.2', t), 'Figure 3.2');
});

test('formats sources with catalogue titles', () => {
  assert.equal(sourceText({ doc: 'L04', loc: 's12' }, catalogue, t), 'Lecture 4, slide 12');
  assert.equal(sourceText({ doc: 'X9', loc: '' }, catalogue, t), 'X9');
});

test('marks book-only questions', () => {
  assert.equal(bookOnly([{ doc: 'B1' }], catalogue), true);
  assert.equal(bookOnly([{ doc: 'B1' }, { doc: 'L04' }], catalogue), false);
  assert.equal(bookOnly([], catalogue), false);
});

test('reads both index formats', () => {
  assert.deepEqual(readIndex(['a.txt']), { files: ['a.txt'], courses: [] });
  const index = readIndex({ sets: ['a.txt'], courses: [{ id: 'c', title: 'C', semester: 'S', sets: ['c/x.txt'] }] });
  assert.deepEqual(index.files, ['a.txt', 'c/x.txt']);
  assert.equal(index.courses[0].id, 'c');
});
