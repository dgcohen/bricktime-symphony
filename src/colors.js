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

/**
 * KALEIDOSCOPE: eight picked colours for every level, in the order of the letters, as
 * a pixel artist would mix a palette. Bricks of one letter share their colour exactly,
 * so a picture stays readable; the patterns inside them are in shapes.js.
 */
const THEMES = [
  'ff004d ffa300 ffec27 00d95a 29adff 3f51d8 8a4fff ff77a8', // arcade
  'e01e4f ff7f51 ffc75f 6bd4a0 5ec8e5 5465c9 a23e9c ff6fa3', // valentine
  'ff5d5d ff9f1c ffe156 1fbf9f 5ce1e6 1f7fa8 9b5de5 f15bb5', // reef
  'e5383b ff7b00 ffd000 9ddb5f 3fbfa5 3a5ba0 7b2cbf f72585', // sunset
  'ff206e fb8b24 fbf236 41e86b 0cd8d8 3a66ff a64dff ff5cd6', // neon
  'd1495b f08a24 ffd23f 7fb84f 00a6a6 30638e 8e5aa8 f49cbb', // honey
  'ff3864 ff9e00 f9ea5a 2de2a6 2dc8f2 3d5afe 9d4edd ff6ec7', // laser
  'ee4266 ff8c42 ffd23f 3bceac 4cc9f0 4361ee 8b3fd9 f72585', // butterfly house
  'e4572e f4a261 f2cc5c 57a773 2ab5a5 2f6690 8a4f9e ef5675', // jungle
  'c1121f f3722c f9c74f 43aa8b 48cae4 277da1 7b4fa6 ff70a6', // gems
  'e63946 ffb26b ffe8a3 70c15a 7fd6e8 457b9d 9a6fb0 ffa6c9', // storybook
  'ff595e ff924c ffca3a 8ac926 36c9c6 1982c4 7a4fb3 ff85c0', // carnival
].map((line) => line.split(' ').map(hex));

/** '#rrggbb' without the '#', to linear light: undo the sRGB curve of the screen. */
function hex(code) {
  return [0, 2, 4].map((k) => {
    const v = parseInt(code.slice(k, k + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
}

/** The second colour in a brick's pattern: two places on, always a clear contrast. */
export const accentColor = ({ kind, level }) => themeColor(level, WHEEL.indexOf(kind) + 2);
const themeColor = (level, letter) => THEMES[level % THEMES.length][letter % WHEEL.length];

export const WHITE = [1, 1, 1];
export const BLACK = [0, 0, 0]; // paddle and ball, the darkest things on the page
export const INK = oklch(0.3, 0.012, 280); // dots, borders, cracks
const SPECIAL = {
  '#': oklch(0.68, 0.01, 80), // stone
  '@': oklch(0.5, 0.014, 260), // hard stone
  X: oklch(0.43, 0.012, 260), // steel
  '*': oklch(0.45, 0.02, 280), // marked with a ?: seasons.js paints it
};
// Steel: the shader dithers the dark foot of the brick against its lit top, and
// sweeps one band of light across the whole wall. The two tones sit well apart,
// or the dither has too little room to spread the dots out in.
export const STEEL = { low: oklch(0.5, 0.012, 245), high: oklch(0.78, 0.012, 245) };

/**
 * The letter chooses 1/8 of the wheel, and the brick's place across the wall
 * slides a little way through that slice. Then the whole wheel turns by a golden
 * step per level, so that no two levels share their colours:
 *     u = frac((letter + 0.35 across) / 8 + level φ)
 */
export function brickColor({ kind, row, col, across, level = 0 }, palette) {
  if (SPECIAL[kind]) return SPECIAL[kind];
  const letter = WHEEL.indexOf(kind);
  if (palette === 'kaleido') return themeColor(level, letter);
  const u = ((letter + 0.35 * across) / WHEEL.length + scatter(level)) % 1;
  return oklch(...PALETTES[palette](u, row * 16 + col + 1, letter));
}
