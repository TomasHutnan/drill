import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { addAttempt, attemptsOf, createBackup, load, restoreBackup, save } from '../js/store.js';

function fakeStorage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  };
}

beforeEach(() => {
  globalThis.localStorage = fakeStorage();
});

test('a backup round-trips progress but leaves device preferences alone', () => {
  addAttempt({ setId: 'a', id: 1 });
  save('imported', [{ id: 'x', text: 't', title: 'T' }]);
  save('options', { a: { time: 5 } });
  save('theme', 'dark');
  const backup = JSON.parse(JSON.stringify(createBackup()));
  assert.deepEqual(Object.keys(backup.data).sort(), ['attempts', 'imported', 'options']);

  globalThis.localStorage = fakeStorage();
  save('theme', 'light');
  addAttempt({ setId: 'b', id: 2 });
  assert.equal(restoreBackup(backup), true);
  assert.deepEqual(attemptsOf('a'), [{ setId: 'a', id: 1 }]);
  assert.deepEqual(attemptsOf('b'), []);
  assert.equal(load('options').a.time, 5);
  assert.equal(load('theme'), 'light');
});

test('keys missing from a backup are cleared', () => {
  save('imported', [{ id: 'x' }]);
  assert.equal(restoreBackup({ app: 'drill', data: {} }), true);
  assert.equal(load('imported'), null);
});

test('invalid backups change nothing', () => {
  addAttempt({ setId: 'a', id: 1 });
  const invalid = [
    null,
    [],
    {},
    { app: 'other', data: {} },
    { app: 'drill' },
    { app: 'drill', data: { attempts: [] } },
    { app: 'drill', data: { attempts: { a: 1 } } },
    { app: 'drill', data: { imported: {} } },
    { app: 'drill', data: { options: [] } },
  ];
  for (const backup of invalid) assert.equal(restoreBackup(backup), false, JSON.stringify(backup));
  assert.equal(attemptsOf('a').length, 1);
});

test('a failed write rolls back to the previous progress', () => {
  addAttempt({ setId: 'a', id: 1 });
  const { setItem } = localStorage;
  let failures = 1;
  localStorage.setItem = (key, value) => {
    if (failures-- > 0) throw new Error('quota');
    setItem(key, value);
  };
  assert.throws(() => restoreBackup({ app: 'drill', data: { attempts: { b: [] } } }), /quota/);
  assert.equal(attemptsOf('a').length, 1);
});

test('attempts are kept within a size budget, oldest first, never dropping the new one', () => {
  const attempt = (setId, id, day) => ({ setId, id, date: `2026-12-${day}T10:00:00.000Z`, items: [{ id: 'q', status: 'correct' }] });
  for (let i = 0; i < 150; i++) addAttempt(attempt('a', i, '01'));
  assert.equal(attemptsOf('a').length, 150); // short sessions: no count limit at 100 any more
  const size = JSON.stringify(load('attempts')).length;
  addAttempt(attempt('b', 1, '02'), size); // just over budget: the oldest attempt goes
  const kept = attemptsOf('a');
  assert.ok(kept.length >= 147 && kept.length < 150, String(kept.length));
  assert.equal(kept[0].id, 150 - kept.length); // the oldest ones went
  assert.ok(JSON.stringify(load('attempts')).length <= size);
  assert.equal(attemptsOf('b').length, 1);
  addAttempt({ ...attempt('c', 1, '03'), items: Array(500).fill({ id: 'q', status: 'wrong' }) }, 100);
  assert.deepEqual(Object.keys(load('attempts')), ['c']); // everything older goes, the new one stays
});
