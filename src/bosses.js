// THE BOSSES. After every three levels one of them takes the middle of the board, and
// three hits send it back where it came from.
//
// Draw your own! Each string is the LEFT HALF of a row; the code mirrors it. '.' is
// nothing and every other letter is a colour of that boss's own `paint`, written as
// [lightness, chroma, hue]. The outline is added by the code.
//
// `wounds` is what changes after the first and the second hit: rows to swap by number,
// and how many rows to break off the top of the left and right horn.

const DEMON = {
  name: 'Red Demon',
  paint: {
    R: [0.55, 0.21, 27], // skin
    L: [0.66, 0.2, 33], // where the light falls
    D: [0.4, 0.15, 22], // shadow
    H: [0.88, 0.05, 85], // horn
    h: [0.68, 0.07, 65],
    E: [0.9, 0.18, 100], // eyes
    K: [0.2, 0.03, 20], // brows, pupils, cracks
    M: [0.26, 0.09, 18], // the inside of its mouth
    T: [0.97, 0.01, 90], // teeth
    F: [0.75, 0.18, 55], // a beard of fire
  },
  half: [
    '.h...........',
    'hH...........',
    'hHH..........',
    'hHH..........',
    'hHHh....RRRRR',
    '.hHHh.RRRLLLL',
    '.hhHHRRLLLLLL',
    '..hhRRLLRRRRR',
    '...RRLRRRRRRR',
    '..RKKRRRRRRRR',
    'R.RKKKKRRRRRR',
    'RRRREKKKKRRRR',
    'RDRREEEKKKRRD',
    '.DRREEKKEERRD',
    '..RRREEEERRRR',
    '..RRRRRRRRRKR',
    '..RMRRRRRRRRR',
    '..DMMMMMMMMMM',
    '..DRMTTMTTMTT',
    '...DRMTMMTMMT',
    '...DRRMMTMMTM',
    '....DDRMMMMMM',
    '.....DDRRRRRR',
    '.......DDFFRR',
    '.........FFFF',
    '...........FF',
  ],
  wounds: [
    { snap: [3, 0], rows: { 7: '..hhRRLKRRRRR', 8: '...RRLRKKRRRR', 14: '..RRREEEERRRR' } },
    {
      snap: [4, 3],
      rows: { // it has stopped smiling
        6: '.hhHHRKLLLLLL',
        7: '..hhRRLKRRLKR',
        8: '...RRLRKKRKRR',
        9: '..RRRRRRKKRRR',
        10: 'R.RRRRKKKRRRR',
        11: 'RRRKKKKRRRRRR',
        12: 'RDREEEEEERRRD',
        13: '.DREEEKEEERRD',
        14: '..REEEEEEERRR',
        16: '..RRRRRRRRRRR',
        17: '..DRRMMMMMMMM',
        18: '..DRMTTMTTMTT',
        19: '...DMMMMMMMMM',
        20: '...DMMTMMTMMT',
        21: '....DMMMMMMMM',
      },
    },
  ],
};

/** The left half, then the same again from right to left. */
const mirror = (half) => half + [...half].reverse().join('');

/** The whole drawing after 0, 1 and 2 hits. */
function frames({ half, wounds }) {
  return [{ snap: [0, 0], rows: {} }, ...wounds].map(({ snap: [left, right], rows }) =>
    half.map((row, y) => {
      const full = mirror(rows[y] ?? row);
      const none = '.'.repeat(row.length);
      return (y < left ? none : full.slice(0, row.length)) + (y < right ? none : full.slice(row.length));
    }));
}

/**
 * WHAT THE BALL HITS is what you see: every row of pixels is one box or a few. The
 * outline counts as part of it, so each pixel also fills the four around it.
 * Measured from the middle in pixels, y up, like the drawing itself.
 */
function silhouette(rows) {
  const [w, h] = [rows[0].length, rows.length];
  const at = (x, y) => (rows[y]?.[x] ?? '.') !== '.';
  const solid = (x, y) => at(x, y) || at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1);
  const boxes = [];
  for (let y = -1; y <= h; y++) {
    let box = null;
    for (let x = -1; x <= w; x++) {
      if (!solid(x, y)) box = null;
      else if (box) box.w += 1;
      else boxes.push(box = { x: x - w / 2, y: h / 2 - y - 1, w: 1, h: 1 });
    }
  }
  return boxes;
}

export const BOSSES = [DEMON].map((boss) => {
  const drawings = frames(boss);
  return { name: boss.name, paint: boss.paint, frames: drawings, bodies: drawings.map(silhouette) };
});

/** Rounds take turns, starting over when there are more of them than bosses. */
export const bossFor = (round) => BOSSES[round % BOSSES.length];
