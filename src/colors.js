// Brick colours, mixed in OKLCH so that equal steps look equal to the eye.
import { mix, oklch } from './math.js';

const WHEEL = 'roygcbpk';

// [lightness, chroma, hue in degrees] for each letter, then red again (one full
// turn later) so that pink can slide back into it.
const STOPS = [
  [0.63, 0.25, 27], [0.74, 0.18, 55], [0.87, 0.18, 98], [0.74, 0.21, 145],
  [0.79, 0.14, 205], [0.6, 0.21, 260], [0.61, 0.25, 300], [0.7, 0.23, 350],
  [0.63, 0.25, 387],
];

/**
 * GOLDEN RATIO SCATTER   frac(n φ), with φ = 0.618...
 * For n = 0, 1, 2, ... this gives numbers in 0..1 that look random but never
 * bunch up: φ is the hardest number to approximate with a fraction, so each new
 * value lands in one of the largest gaps left. Other irrational steps (such as
 * √2) give a second, unrelated sequence.
 */
const scatter = (n, step = 0.6180339887) => (n * step) % 1;

// Each palette turns u (position 0..1 round the wheel) and n (which brick it is)
// into an OKLCH colour.
const PALETTES = {
  // Clay, ochre, sage, slate, mauve... Modest chroma keeps the tones earthy but
  // solid. Each LETTER gets its own lightness, chroma and hue, so the parts of a
  // figure stand apart; each BRICK then differs only slightly, so they hold together.
  neutral: (u, n, letter) => [
    0.5 + 0.24 * scatter(letter + 1) + 0.035 * scatter(n),
    0.065 + 0.06 * scatter(letter + 1, Math.SQRT2) + 0.012 * scatter(n, Math.SQRT2),
    25 + 360 * u + 10 * (scatter(n, Math.sqrt(3)) - 0.5),
  ],
  spectrum(u) {
    const at = u * WHEEL.length;
    const i = Math.min(Math.floor(at), WHEEL.length - 1);
    return mix(STOPS[i], STOPS[i + 1], at - i); // blend the two nearest stops
  },
  warm: (u) => [0.58 + 0.3 * u, 0.22 - 0.03 * u, 350 + 112 * u],
  cool: (u) => [0.84 - 0.27 * u, 0.15 + 0.08 * u, 160 + 155 * u],
  pastel: (u) => [0.84, 0.095, 20 + 360 * u],
};

export const WHITE = [1, 1, 1];
export const BLACK = [0, 0, 0]; // paddle and ball, the darkest things on the page
export const INK = oklch(0.3, 0.012, 280); // dots, borders, cracks
const SPECIAL = {
  '#': oklch(0.68, 0.01, 80), // stone
  '@': oklch(0.5, 0.014, 260), // hard stone
  X: oklch(0.43, 0.012, 260), // steel
  '*': oklch(0.45, 0.02, 280), // marked with a ?: seasons.js paints it
};
// Steel, from the bottom of the brick to the top. The steps are too small to see
// one by one; together they shade it softly.
export const METAL = [0.6, 0.615, 0.63, 0.645, 0.66, 0.675, 0.69].map((light) => oklch(light, 0.012, 245));
export const ROCK = oklch(0.66, 0.04, 70);
export const CRATER = oklch(0.46, 0.04, 65);

/**
 * The letter chooses 1/8 of the wheel, and the brick's place across the wall
 * slides a little way through that slice. Then the whole wheel turns by a golden
 * step per level, so that no two levels share their colours:
 *     u = frac((letter + 0.35 across) / 8 + level φ)
 */
export function brickColor({ kind, row, col, across, level = 0 }, palette) {
  if (SPECIAL[kind]) return SPECIAL[kind];
  const letter = WHEEL.indexOf(kind);
  const u = ((letter + 0.35 * across) / WHEEL.length + scatter(level)) % 1;
  return oklch(...PALETTES[palette](u, row * 16 + col + 1, letter));
}
