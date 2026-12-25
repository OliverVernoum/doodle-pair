import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNewer } from './version.ts';

test('only a higher build number counts as an update', () => {
  assert.equal(isNewer('build-10', '9'), true); // as numbers, not text
  assert.equal(isNewer('build-9', '9'), false);
  assert.equal(isNewer('build-9', '10'), false);
  assert.equal(isNewer('build-9/../x', '1'), false);
  assert.equal(isNewer(undefined, '1'), false);
  assert.equal(isNewer('build-9', null), false);
});
