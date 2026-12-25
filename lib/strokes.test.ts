import assert from 'node:assert';
import { test } from 'node:test';
import { toCanvas, toPath } from './strokes.ts';

test('touches scale to the canvas and stay inside it', () => {
  assert.deepEqual(toCanvas(150, 75, 300), [400, 200]);
  assert.deepEqual(toCanvas(-20, 999, 300), [0, 800]);
});

test('a tap still draws a dot, a drag draws lines', () => {
  assert.equal(toPath({ ink: '', width: 1, points: [5, 6] }), 'M5 6l0.1 0');
  assert.equal(toPath({ ink: '', width: 1, points: [5, 6, 7, 8] }), 'M5 6L7 8');
});
