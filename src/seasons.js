// THE ? BRICKS: one plain pattern in two colours for each season.
import { SEASONS } from './config.js';
import { oklch } from './math.js';

export const ROWS = 7; // pixels from top to bottom

const mod = (a, n) => ((a % n) + n) % n;

/**
 * PATTERNS FROM REMAINDERS
 * A pattern is a rule that repeats, and a remainder is what repeats: x mod 4 runs
 * 0 1 2 3 0 1 2 3. `on` says which pixels get the second colour. x counts from the
 * middle of the brick, so that both ends look alike, and y from the top.
 */
const PATTERNS = {
  // Snow: dots in rows, every other row moved half a step along.
  winter: {
    colors: [oklch(0.84, 0.045, 235), oklch(0.985, 0.004, 235)],
    on: (x, y) => y % 2 === 1 && mod(x + (y % 4 === 1 ? 0 : 2), 4) === 0,
  },
  // A picnic cloth: squares of two pixels, where the sum of their numbers is even.
  spring: {
    colors: [oklch(0.84, 0.085, 130), oklch(0.88, 0.055, 355)],
    on: (x, y) => mod(Math.floor(x / 2) + Math.floor(y / 2), 2) === 0,
  },
  // A beach towel: broad upright stripes.
  summer: {
    colors: [oklch(0.89, 0.12, 92), oklch(0.8, 0.075, 215)],
    on: (x) => mod(x + 1, 6) < 3,
  },
  // Slanting stripes. x + y stays the same along a diagonal.
  fall: {
    colors: [oklch(0.8, 0.095, 68), oklch(0.67, 0.12, 45)],
    on: (x, y) => mod(x + y, 4) < 2,
  },
};

/** The colour of one pixel, with row 0 at the top. */
export function pixelOf(season, cols, col, row) {
  const { colors, on } = PATTERNS[SEASONS[season]];
  return colors[on(col - Math.floor(cols / 2), row) ? 1 : 0];
}

const kept = new Map();
/** The whole pattern as strips of one colour, { row, from, n, color }. Worked out once. */
export function pattern(season, cols) {
  const key = `${season} ${cols}`;
  if (!kept.has(key)) {
    const strips = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < cols; col++) {
        const color = pixelOf(season, cols, col, row);
        const last = strips.at(-1);
        if (last?.row === row && last.color === color) last.n += 1;
        else strips.push({ row, from: col, n: 1, color });
      }
    }
    kept.set(key, strips);
  }
  return kept.get(key);
}
