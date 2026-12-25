// THE VISITORS: little pixel characters that drift through the game.
//
// Draw your own! Each string is a row and each letter is one square pixel.
// Every family has three sizes, small to large. When the ball hits a large one
// it splits into two of the middle size, and those into two small ones.
//
//   w snow    k coal     o orange   n dark orange   g leaf    . nothing
//   d hat     r scarf    s stick    b penguin       l belly   y beak, feet
//   p petal   q petal shadow      f flower middle
//   e cookie  h chocolate chip   v ghost  x ghost shadow
//   a sun     c sunbeam          u bluebird  i its wing and tuft  y its beak too
//   m coconut t its hairs        j coconut flesh
//
// The smallest of each family is a round smiley in that family's colours.
// Outlines are added by the code, so leave them out.

import { INK } from './colors.js';
import { familyOf } from './config.js';
import { mix, oklch } from './math.js';

const PAINT = {
  w: oklch(0.97, 0.004, 90),
  k: oklch(0.27, 0.012, 280),
  o: oklch(0.7, 0.135, 55),
  n: oklch(0.6, 0.125, 50),
  g: oklch(0.58, 0.09, 140),
  d: oklch(0.42, 0.03, 260),
  r: oklch(0.56, 0.12, 25),
  s: oklch(0.48, 0.05, 60),
  b: oklch(0.4, 0.035, 262),
  l: oklch(0.96, 0.008, 90),
  p: oklch(0.72, 0.095, 355),
  q: oklch(0.6, 0.095, 355),
  f: oklch(0.86, 0.1, 90),
  e: oklch(0.75, 0.08, 72),
  h: oklch(0.43, 0.055, 48),
  y: oklch(0.72, 0.135, 62),
  v: oklch(0.91, 0.03, 300),
  x: oklch(0.79, 0.05, 298),
  a: oklch(0.87, 0.135, 92),
  c: oklch(0.77, 0.145, 68),
  u: oklch(0.72, 0.085, 238),
  i: oklch(0.58, 0.095, 245),
  m: oklch(0.57, 0.07, 55),
  t: oklch(0.7, 0.07, 65),
  j: oklch(0.97, 0.012, 95),
};

const snowmen = [
  [
    '..wwwww..',
    '.wwwwwww.',
    'wwkwwwkww',
    'wwwwwwwww',
    'wwwwoowww',
    'wkwwwwwkw',
    '.wkkkkkw.',
    '.wwwwwww.',
    '..wwwww..',
  ],
  [
    '....dddd....',
    '...dddddd...',
    '...wwwwww...',
    '..wwkwwkww..',
    '..wwwwooow..',
    '..wwkkkkww..',
    '..rrrrrrrr..',
    '.wwwwkwwwrr.',
    'wwwwwwwwwwww',
    'wwwwwkwwwwww',
    '.wwwwwwwwww.',
    '..wwwwwwww..',
  ],
  [
    '.....dddddd.....',
    '.....dddddd.....',
    '.....rrrrrr.....',
    '...dddddddddd...',
    '....wwwwwwww....',
    '....wwkwwkww....',
    '....wwwwwooo....',
    '....wwkkkkww....',
    '....rrrrrrrr....',
    '...wwwwwwwwrr...',
    's.wwwwwkwwwwrr.s',
    '.sswwwwwwwwwwss.',
    '..wwwwwkwwwwww..',
    '..wwwwwwwwwwww..',
    '..wwwwwkwwwwww..',
    '...wwwwwwwwww...',
  ],
];

const pumpkins = [
  [
    '....gg...',
    '..onono..',
    '.ooooooo.',
    'ookoookoo',
    'onooooono',
    'ooonnnooo',
    'okoooooko',
    '.okkkkko.',
    '.ooooooo.',
    '..onono..',
  ],
  [
    '.....gg.....',
    '....gg......',
    '..oonoonoo..',
    '.oonoooonoo.',
    'oonoooooonoo',
    'oonokookonoo',
    'oonoooooonoo',
    'oonokkkkonoo',
    'oonoooooonoo',
    '.oonoooonoo.',
    '..oonoonoo..',
  ],
  [
    '.......gg.......',
    '......ggg.......',
    '...ooonoonooo...',
    '..ooonoooonooo..',
    '.ooonoooooonooo.',
    'ooonoooooooonooo',
    'ooonokooookonooo',
    'ooonoooooooonooo',
    'ooonoooooooonooo',
    'ooonookkkkoonooo',
    'ooonoooooooonooo',
    '.ooonoooooonooo.',
    '.ooonoooooonooo.',
    '..ooonoooonooo..',
    '...ooonoonooo...',
  ],
];

const penguins = [
  [
    '..bbbbb..',
    '.bbbbbbb.',
    'blklllklb',
    'blllllllb',
    'blylllylb',
    'bllyyyllb',
    'bblllllbb',
    '.bbbbbbb.',
    '..yy.yy..',
  ],
  [
    '....bbbb....',
    '...bbbbbb...',
    '..bbllllbb..',
    '..blkllklb..',
    '..blyllylb..',
    '.bbllyyllbb.',
    'bbllllllllbb',
    'bllllllllllb',
    'bllllllllllb',
    'bbllllllllbb',
    '.bbbbbbbbbb.',
    '..yyy..yyy..',
  ],
  [
    '......bbbbbb......',
    '.....bbbbbbbb.....',
    '....bbllllllbb....',
    '....blkllllklb....',
    '....bllyllyllb....',
    '...bbbllyyllbbb...',
    '..bbbllllllllbbb..',
    '.bbbllllllllllbbb.',
    'bbbllllllllllllbbb',
    'bbllllllllllllllbb',
    'bbllllllllllllllbb',
    'bbllllllllllllllbb',
    '.bllllllllllllllb.',
    '.bbllllllllllllbb.',
    '..bbbbbbbbbbbbbb..',
    '...yyyy....yyyy...',
  ],
];

const flowers = [
  [
    '..ppp.ppp..',
    '.ppffpffpp.',
    'ppfffffffpp',
    'pffkfffkffp',
    '.fffffffff.',
    'pfkfffffkfp',
    'pffkkkkkffp',
    'ppfffffffpp',
    '.ppffpffpp.',
    '..ppp.ppp..',
  ],
  [
    '...pp..pp...',
    '..pppppppp..',
    '.ppffffffpp.',
    'pppfkffkfppp',
    '.qffffffffq.',
    'pppffkkffppp',
    '.ppffffffpp.',
    '..pppppppp..',
    '...ppggpp...',
    '.gg..gg..gg.',
    '..gggggggg..',
    '.....gg.....',
  ],
  [
    '....ppp..ppp....',
    '...pppppppppp...',
    '.pppqffffffqppp.',
    'pppqffffffffqppp',
    'pppffkffffkffppp',
    '.qqffffffffffqq.',
    'pppfffkkkkfffppp',
    'pppqffffffffqppp',
    '.pppqffffffqppp.',
    '...pppppppppp...',
    '....pppggppp....',
    '..gg...gg...gg..',
    '..gggg.gg.gggg..',
    '...gggggggggg...',
    '.......gg.......',
    '.......gg.......',
  ],
];

// Just the head: a tuft, a smile of a beak and pale cheeks.
const bluebirds = [
  [
    '....ii...',
    '..uuuuu..',
    '.uuuuuuu.',
    'uukuuukuu',
    'uuuuuuuuu',
    'ulyuuuylu',
    'ullyyyllu',
    '.ulllllu.',
    '..uuuuu..',
  ],
  [
    '.....ii.....',
    '....ii.ii...',
    '...uuuuuu...',
    '..uuuuuuuu..',
    '.uuuuuuuuuu.',
    'uuukuuuukuuu',
    'uuuuuyyuuuuu',
    'ulluyyyyullu',
    'ulllyyyylllu',
    '.ullllyllll.',
    '..uulllluu..',
    '...uuuuuu...',
  ],
  [
    '.......ii.......',
    '......ii.ii.....',
    '......iiii......',
    '....uuuuuuuu....',
    '..uuuuuuuuuuuu..',
    '.uuuuuuuuuuuuuu.',
    '.uuuuuuuuuuuuuu.',
    'uuuukuuuuuukuuuu',
    'uuuuuuuyyuuuuuuu',
    'uullluyyyyulllui',
    'iullllyyyylllluu',
    'iulllllyylllllui',
    '.ullllllllllllu.',
    '..uullllllllui..',
    '...iuuuuuuuui...',
    '.....iiiiii.....',
  ],
];

const suns = [
  [
    '....c....',
    '.c.aaa.c.',
    '..aaaaa..',
    '.aakakaa.',
    'caaaaaaac',
    '.akaaaka.',
    '..akkka..',
    '.c.aaa.c.',
    '....c....',
  ],
  [
    '.....cc.....',
    '.cc..cc..cc.',
    '.cc.aaaa.cc.',
    '...aaaaaa...',
    '..aaaaaaaa..',
    'ccaakaakaacc',
    'ccaaaaaaaacc',
    '..aakkkkaa..',
    '...aaaaaa...',
    '.cc.aaaa.cc.',
    '.cc..cc..cc.',
    '.....cc.....',
  ],
  [
    '.......cc.......',
    '..c....cc....c..',
    '.ccc...cc...ccc.',
    '..cc.aaaaaa.cc..',
    '....aaaaaaaa....',
    '...aaaaaaaaaa...',
    '...aaaaaaaaaa...',
    'cccaakaaaakaaccc',
    'cccaaaaaaaaaaccc',
    '...aaaaaaaaaa...',
    '...aaakkkkaaa...',
    '....aaaaaaaa....',
    '..cc.aaaaaa.cc..',
    '.ccc...cc...ccc.',
    '..c....cc....c..',
    '.......cc.......',
  ],
];

// Hairy, with a face where a coconut has its three dark spots. The bigger ones are cut
// open at the top and have a straw.
const coconuts = [
  [
    '..mtmmm..',
    '.mmmmmtm.',
    'mtkmmmkmm',
    'mmmmmmmmt',
    'tmmmtmmmm',
    'mkmmmmmkm',
    'mmkkkkkmt',
    '.mtmmmmm.',
    '..mmmtm..',
  ],
  [
    '........rr..',
    '.......r....',
    '...jjjjrj...',
    '.mjjjjjrjjm.',
    'mmmjjjjjjmmt',
    'mtmmmmmmmmmm',
    'mmmkmmmmkmtm',
    'tmmmmmmmmmmm',
    'mmmmkkkkmmmt',
    '.mtmmmmmmtm.',
    '..mmmtmmmm..',
    '....mmmm....',
  ],
  [
    '...........rrr..',
    '..........rr....',
    '..........rr....',
    '....jjjjjjrrj...',
    '..mjjjjjjjrrjjm.',
    '.mmmjjjjjjjjjmm.',
    'mmtmmmjjjjjmmmmt',
    'mmmmmmmmmmmmtmmm',
    'mtmmkmmmmmmkmmmm',
    'mmmmmmmmtmmmmmtm',
    'tmmmmmmmmmmmmmmm',
    'mmmtmmkkkkmmmtmm',
    '.mmmmmmmmmmmmmt.',
    '.mtmmmmmtmmmtmm.',
    '..mmmtmmmmmmmm..',
    '....mmmmtmmm....',
  ],
];

const ghosts = [
  [
    '..vvvvv..',
    '.vvvvvvv.',
    'vvkvvvkvv',
    'vvkvvvkvv',
    'vvvvvvvvv',
    'vkvvvvvkv',
    'vvkkkkkvv',
    '.xvvvvvx.',
    '..xx.xx..',
  ],
  [
    '....vvvv....',
    '..vvvvvvvv..',
    '.vvvvvvvvvv.',
    '.vvkkvvkkvv.',
    '.vvkkvvkkvv.',
    '.vvvvvvvvvv.',
    'vvvvvkkvvvvv',
    'xvvvvkkvvvvx',
    '.vvvvvvvvvx.',
    '.vvvvvvvvvx.',
    '.vvvvvvvvxx.',
    '.xv..vv..xx.',
  ],
  [
    '.....vvvvvv.....',
    '...vvvvvvvvvv...',
    '..vvvvvvvvvvvv..',
    '..vvvvvvvvvvvv..',
    '.vvvkkvvvvkkvvv.',
    '.vvvkkvvvvkkvvv.',
    '.vvvkkvvvvkkvvv.',
    '.vvvvvvvvvvvvvv.',
    'vvvvvvvkkvvvvvvv',
    'vvvvvvkkkkvvvvvx',
    'xxvvvvkkkkvvvvxx',
    '..vvvvvkkvvvvx..',
    '..vvvvvvvvvvvx..',
    '..vvvvvvvvvvxx..',
    '..vvvvvvvvvvxx..',
    '..xv..vvvv..xx..',
  ],
];

// These have no season. Choose them in the settings.
// The biggest one has a bite taken out of it.
const cookies = [
  [
    '..eeeee..',
    '.ehheeee.',
    'eeeeeehhe',
    'eeeeeehhe',
    'eeehheeee',
    'eeehheeee',
    '.eeeeehe.',
    '.eheeeee.',
    '..eeeee..',
  ],
  [
    '....eeee....',
    '..eeeeeehe..',
    '.ehheeeeeee.',
    '.ehheeeeeee.',
    'eeeeeeeehhee',
    'eeeeeeeehhee',
    'eeeeehheeeee',
    'ehheehheeeee',
    '.eeeeeeehhe.',
    '.eeehheehhe.',
    '..eehheeee..',
    '....eeee....',
  ],
  [
    '.....eeeee......',
    '...eeeeeee......',
    '..eehheeeee.....',
    '.eeehheeeeee..e.',
    '.eeeeeeeeeeeeee.',
    'eeeeeeeeehheeeee',
    'eeeeeeeeehheehhe',
    'ehheeeeeeeeeehhe',
    'ehheeeehheeeeeee',
    'eeeeeeehheeeeeee',
    'eeeeeeeeeeehheee',
    '.eeeehheeeeeeee.',
    '.eeeehheeeehhee.',
    '..eeeeeeeeehhe..',
    '...eeeeeeeeee...',
    '.....eeeeee.....',
  ],
];

export const ART = { snowmen, penguins, flowers, bluebirds, suns, coconuts, pumpkins, ghosts, cookies };
export const PALETTE = Object.keys(PAINT);

/**
 * Prepare a drawing once: turn letters into horizontal strips of one colour.
 *
 * RUN-LENGTH ENCODING: "wwwwkkww" becomes 4 w, 2 k, 2 w. Three boxes to draw in
 * place of eight, and no seams inside a strip.
 *
 * The outline is every empty cell that touches a filled one, painted in a darker
 * version of its neighbour, like the borders of the bricks.
 */
function prepare(rows) {
  const w = rows[0].length;
  const h = rows.length;
  const at = (x, y) => PAINT[rows[y]?.[x]];
  const cell = (x, y) => {
    if (at(x, y)) return { key: rows[y][x], color: at(x, y) };
    for (const [i, j] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const next = at(x + i, y + j);
      if (next) return { key: `${rows[y + j][x + i]} edge`, color: mix(next, INK, 0.5) };
    }
    return null;
  };

  const strips = [];
  for (let y = -1; y <= h; y++) {
    let strip = null;
    for (let x = -1; x <= w; x++) {
      const c = cell(x, y);
      if (strip && strip.key === c?.key) {
        strip.n += 1;
        continue;
      }
      strip = c && { key: c.key, color: c.color, x, y, n: 1 };
      if (strip) strips.push(strip);
    }
  }
  // Measured from the centre in units of one pixel, with y pointing up.
  return {
    across: Math.max(w, h) + 1,
    strips: strips.map(({ x, y, n, color }) => ({ x: x + n / 2 - w / 2, y: h / 2 - y - 0.5, n, color })),
    colorAt: (x, y) => at(Math.floor(x + w / 2), Math.floor(h / 2 - y)),
  };
}

const READY = Object.fromEntries(Object.entries(ART).map(([f, sizes]) => [f, sizes.map(prepare)]));

/** The drawing for a visitor, or null when plain rocks are chosen. */
export function spriteFor(choice, look, size) {
  return READY[familyOf(choice, look)]?.[size - 1] ?? null;
}
