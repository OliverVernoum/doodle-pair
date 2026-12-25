export const SIZE = 800; // canvas units, and the longest side of the sent image

export type Stroke = { ink: string; width: number; points: number[] }; // x, y, x, y…

export const INKS = {
  Black: '#22223B',
  Red: '#E5383B',
  Orange: '#F48C06',
  Green: '#2A9D5C',
  Blue: '#2F6FED',
  Pink: '#E45C9C',
};
export const BRUSHES = { Thin: 8, Medium: 18, Thick: 40 };

const clamp = (n: number) => Math.round(Math.min(SIZE, Math.max(0, n)));

/** Converts a touch at (x, y) on a canvas `side` wide into canvas units. */
export const toCanvas = (x: number, y: number, side: number) => [
  clamp((x / side) * SIZE),
  clamp((y / side) * SIZE),
];

export function toPath({ points: [x, y, ...rest] }: Stroke) {
  let path = `M${x} ${y}`;
  if (!rest.length) return `${path}l0.1 0`; // a tap: give the round cap something to draw
  for (let i = 0; i < rest.length; i += 2) path += `L${rest[i]} ${rest[i + 1]}`;
  return path;
}
