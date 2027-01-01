import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeSprint } from './summary.mjs';

test('the empty sprint has zero counts and is incomplete', () => {
  assert.deepEqual(summarizeSprint([]), {
    total: 0, pending: 0, active: 0, done: 0, blocked: 0, complete: false
  });
});

test('a nonempty sprint with only done tasks is complete', () => {
  assert.deepEqual(summarizeSprint(['done', 'done']), {
    total: 2, pending: 0, active: 0, done: 2, blocked: 0, complete: true
  });
});

test('counts every status without mutating a frozen array', () => {
  const statuses = Object.freeze(['blocked', 'active', 'done', 'pending', 'active', 'done']);
  assert.deepEqual(summarizeSprint(statuses), {
    total: 6, pending: 1, active: 2, done: 2, blocked: 1, complete: false
  });
});

test('rejects non-arrays and invalid status values', () => {
  for (const input of [null, undefined, 'done', { length: 1, 0: 'done' }, new Set(['done'])]) {
    assert.throws(() => summarizeSprint(input), TypeError);
  }
  for (const value of [null, undefined, 1, {}, 'Done', 'done ', 'toString', '__proto__', 'complete']) {
    assert.throws(() => summarizeSprint(['done', value]), TypeError);
  }
});

test('rejects missing elements even if an inherited status masks the hole', () => {
  const sparse = [, 'done'];
  assert.throws(() => summarizeSprint(sparse), TypeError);
  const inherited = Object.create(Array.prototype, { 0: { value: 'done' } });
  Object.setPrototypeOf(sparse, inherited);
  assert.equal(sparse[0], 'done');
  assert.throws(() => summarizeSprint(sparse), TypeError);
});
