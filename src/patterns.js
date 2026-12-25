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

/** All patterns stacked into one 8-wide column of bytes: 0 or 255. */
export const patternBytes = () =>
  Uint8Array.from(Object.values(ART).flat().flatMap((row) => [...row].map((c) => (c === '#' ? 255 : 0))));
