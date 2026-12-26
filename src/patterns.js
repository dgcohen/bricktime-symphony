// 8 x 8 one-bit fill patterns, the way old paint programs did shading.
// '#' shows the darker shade. The 64 cells repeat across every shape.
const ART = {
  solid: ['........', '........', '........', '........', '........', '........', '........', '........'],
  dots: ['#.#.#.#.', '........', '#.#.#.#.', '........', '#.#.#.#.', '........', '#.#.#.#.', '........'],
  checks: ['##..##..', '##..##..', '..##..##', '..##..##', '##..##..', '##..##..', '..##..##', '..##..##'],
  stripes: ['#...#...', '.#...#..', '..#...#.', '...#...#', '#...#...', '.#...#..', '..#...#.', '...#...#'],
  zigzag: ['#......#', '.#....#.', '..#..#..', '...##...', '#......#', '.#....#.', '..#..#..', '...##...'],
  weave: ['#.......', '.......#', '......#.', '........', '...#....', '..#.....', '.#......', '........'],
  gravel: ['#...#...', '......#.', '..#.....', '.....#..', '#.......', '...#..#.', '.#......', '.....#..'],
  hatch: ['#...#...', '.#.#.#.#', '..#...#.', '.#.#.#.#', '#...#...', '.#.#.#.#', '..#...#.', '.#.#.#.#'],
};

export const PATTERN_NAMES = Object.keys(ART);
export const patternIndex = (name) => PATTERN_NAMES.indexOf(name);

/**
 * ORDERED DITHER. One more 8 x 8 tile, but graded 0..63 instead of on and off.
 * Comparing a value against the cell's own threshold turns a smooth shade into a
 * spray of dots, the way a 1-bit paint program had to. Each quarter of the tile
 * repeats the one before it at a finer offset, which is why the dots spread
 * evenly instead of clumping. Used for the dusty stone bricks.
 */
const grow = (small) => {
  // Four copies of the tile so far, each shifted by a quarter of the new range.
  const n = small.length;
  const offsets = [[0, 0, 0], [0, 1, 2], [1, 0, 3], [1, 1, 1]];
  const big = Array.from({ length: n * 2 }, () => new Array(n * 2));
  for (const [dy, dx, add] of offsets) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) big[y + dy * n][x + dx * n] = small[y][x] * 4 + add;
    }
  }
  return big;
};

// Thresholds sit in the middle of their step, so the lightest and darkest
// shades are treated alike.
const dither = () => grow(grow(grow([[0]]))).flat().map((v) => Math.round(((v + 0.5) / 64) * 255));

/** Where the dither tile sits in the stack, after the named patterns. */
export const DITHER_ROW = PATTERN_NAMES.length;

/** Every tile stacked into one 8-wide column of bytes. */
export const patternBytes = () => Uint8Array.from([
  ...Object.values(ART).flat().flatMap((row) => [...row].map((c) => (c === '#' ? 255 : 0))),
  ...dither(),
]);

/** How many 8-row tiles the stack holds. */
export const PATTERN_ROWS = PATTERN_NAMES.length + 1;
