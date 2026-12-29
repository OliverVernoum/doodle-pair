import assert from 'node:assert';
import { test } from 'node:test';
import { daysTogether, toCanvas, toPath } from './strokes.ts';

test('touches scale to the canvas and stay inside it', () => {
  assert.deepEqual(toCanvas(150, 75, 300), [400, 200]);
  assert.deepEqual(toCanvas(-20, 999, 300), [0, 800]);
});

test('a tap still draws a dot, a drag draws lines', () => {
  assert.equal(toPath({ ink: '', width: 1, points: [5, 6] }), 'M5 6l0.1 0');
  assert.equal(toPath({ ink: '', width: 1, points: [5, 6, 7, 8] }), 'M5 6L7 8');
});

test('days together counts calendar days, whatever the time or clock change', () => {
  assert.equal(daysTogether(new Date(2026, 6, 17, 23, 59)), 0);
  assert.equal(daysTogether(new Date(2026, 6, 18, 0, 1)), 1);
  assert.equal(daysTogether(new Date(2026, 11, 29, 12)), 165);
  assert.equal(daysTogether(new Date(2027, 6, 17)), 365);
});
