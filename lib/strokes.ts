export const SIZE = 800; // canvas units, and the longest side of the sent image

export type Stroke = { ink: string; width: number; points: number[]; sticker?: string }; // x, y, x, y… (a sticker has one point)

export const INKS = {
  Black: '#22223B',
  Red: '#E5383B',
  Orange: '#F48C06',
  Green: '#2A9D5C',
  Blue: '#2F6FED',
  Pink: '#E45C9C',
  Purple: '#7B4FC9',
  Yellow: '#FFC93C',
  Sky: '#6EC6F1',
  Mint: '#7FD8A6',
  Brown: '#8A5A3B',
  Grey: '#8D8D9B',
  'White, for rubbing out': '#FFFFFF',
};
export const BRUSHES = { Thin: 8, Medium: 18, Thick: 40 };

const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const hole = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;
const around = (n: number) => Array.from({ length: n }, (_, i) => (i / n) * 2 * Math.PI - Math.PI / 2);
const at = (angle: number, r: number) => [Math.round(Math.cos(angle) * r), Math.round(Math.sin(angle) * r)] as const;

/** Drawn in a box from -50 to 50. Shapes, not emoji, because emoji look different on every phone. */
export const STICKERS: Record<string, string> = {
  Heart: 'M0 42C-62 0-48-46-22-44C-8-43 0-32 0-24C0-32 8-43 22-44C48-46 62 0 0 42Z',
  Star: `M${around(10).map((angle, i) => at(angle, i % 2 ? 21 : 48).join(' ')).join('L')}Z`,
  Flower: around(5).map((angle) => dot(...at(angle, 29), 18)).join(''),
  Smile: `${dot(0, 0, 45)}${hole(-16, -12, 6)}${hole(16, -12, 6)}M26 8Q0 48-26 8Q0 28 26 8Z`,
  Cloud: `${dot(-24, 8, 20)}${dot(0, -8, 26)}${dot(26, 9, 19)}M-24 8V28H26V8Z`,
  Paw: `${dot(0, 16, 22)}${dot(-33, -5, 10)}${dot(-13, -27, 11)}${dot(13, -27, 11)}${dot(33, -5, 10)}`,
};
/** The brush size also sets how big a sticker is. */
export const stickerScale = (width: number) => 0.6 + width * 0.06;

/** Whole days since 17 July 2026 on this phone's calendar. */
export const daysTogether = (today = new Date()) =>
  Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(2026, 6, 17)) / 86_400_000);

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
