// Draw your own levels! Each string is a row, each character is one brick.
//
//   r o y g c b p k   red, orange, yellow, green, cyan, blue, purple, pink.
//                     One hit. Each level mixes its own eight: see THEMES in colors.js.
//   #                 stone, two hits
//   @                 hard stone, three hits
//   X                 metal, never breaks and is not needed to finish
//   *                 marked with a ?: breaks open and lets a surprise visitor out
//   .                 nothing
//
// All rows of a level must be equally long, from 8 to 16 bricks; the bricks
// stretch to fill the board. Keep to 11 rows or fewer so the ball has room.
//
// The walls below come in rounds of three with a boss after each (ROUND in config.js).
// The middle one is a picture, the others follow one geometric idea, noted above
// them. x and y are measured from the middle of the wall.

export const LEVELS = [
  { // distance |x| + |y| makes diamonds
    name: 'Diamond Rings',
    rows: [
      '.o*.p**p.*o.',
      'or.pbccbp.ro',
      '*.p*c..c*p.*',
      '.pbc.##.cbp.',
      'p*c.#oo#.c*p',
      'bc.#o**o#.cb',
      'p*c.#oo#.c*p',
      '.pbc.##.cbp.',
      '*.p*c..c*p.*',
      'or.pbccbp.ro',
      '.o*.p**p.*o.',
    ],
  },
  { // a picture: a heart
    name: 'Sweetheart',
    rows: [
      '..kkk...kkk..',
      '.kprrk.krrpk.',
      'kprrrrkrrrrpk',
      'kpr*rrrrr*rpk',
      'kprr*rrr*rrpk',
      '.kprr*r*rrpk.',
      'y.kpr*o*rpk.y',
      '*y.kpr*rpk.y*',
      'b*y.kprpk.y*b',
      'cb*y.kpk.y*bc',
      '*cb*y.k.y*bc*',
    ],
  },
  { // two checkerboards of different sizes
    name: 'Basket Weave',
    rows: [
      'r*##y*##c*##',
      'rr..yy..cc..',
      '##y*ggc*bbp*',
      '..yy..cc..pp',
      'y*ggc*##p*kk',
      'yy..cc..pp..',
      '##c*##p*##r*',
      '..cc..pp..rr',
      'c*bbp*##r*oo',
      'cc..pp..rr..',
      '##p*kkr*ooy*',
    ],
  },
  { // the angle from the middle, cut into slices
    name: 'Starburst',
    rows: [
      'y*...cc...*p',
      '**y..cc..p**',
      '.yy*.**.*pp.',
      '...*y##p*...',
      'r...y@@p...r',
      'rr*rr@@rr*rr',
      'r...p@@y...r',
      '...*p##y*...',
      '.pp*.**.*yy.',
      '**p..cc..y**',
      'p*...cc...*y',
    ],
  },
  { // a picture: a visitor from an old arcade
    name: 'Invader',
    rows: [
      '..g.......g..',
      '*..g.....g..*',
      '..ggggggggg..',
      '.gg**ggg**gg.',
      'ggg**ggg**ggg',
      'ggggggggggggg',
      'g.gcccccccg.g',
      'g.g*.....*g.g',
      '...pp...pp...',
      '*o...*.*...o*',
      'ro.r.oro.r.or',
    ],
  },
  { // cells that shift by half in every other column
    name: 'Honeycomb',
    rows: [
      '.##.@**@.##.',
      'roorgccgpkkp',
      '@**@.##.@**@',
      'roorbppbpkkp',
      '.##.@**@.##.',
      'yggybppbroor',
      '@**@.##.@**@',
      'yggykrrkroor',
      '.##.@**@.##.',
      'cbbckrrkyggy',
      '@**@.##.@**@',
    ],
  },
  { // a triangle wave, repeated
    name: 'Zig Zag',
    rows: [
      'y.orrro.y.or',
      '*y.o*#.y*y.o',
      'gyy.o.yygyy.',
      '.#*y.y*g.#*y',
      'c.gyyyg.c.gy',
      '*c.g*#.c*c.g',
      'bcc.g.ccbcc.',
      '.#*c.c*b.#*c',
      'p.bcccb.p.bc',
      '*p.b*#.p*p.b',
      'kpp.b.ppkpp.',
    ],
  },
  { // a picture: wings either side of a golden body
    name: 'Butterfly',
    rows: [
      '.pp..k.k..pp.',
      'pkkp..y..pkkp',
      'pk*kp.y.pk*kp',
      'pkokkpypkkokp',
      '.pk*okyko*kp.',
      '..ppkkykkpp..',
      '..cbb*y*bbc..',
      '.cb*bbybb*bc.',
      '.cbyb.y.bybc.',
      '*.cbb...bbc.*',
      '*g.cc.*.cc.g*',
    ],
  },
  { // filled where the binary digits of x and y never overlap
    name: 'Fractal',
    rows: [
      '*r..c@@c..r*',
      'r.*.c..c.*.r',
      'r*yy*cc*yy*r',
      '*..........*',
      'rr........rr',
      'r.y......y.r',
      '*gb*....*bg*',
      'g...k..k...g',
      'g*..*@@*..*g',
      '*.b.k..k.b.*',
      'gg*bk**kb*gg',
    ],
  },
  { // rings inside rings
    name: 'Vault',
    rows: [
      '*bbXbb*bX*bb',
      'b..........*',
      'X.o@*oo*@o.X',
      '*.@......*.b',
      'b.*.@*@*.o.*',
      'b.o.@..*.o.b',
      'X.o.@*@*.@.X',
      'b.*......o.*',
      'b.@o*oo@oo.b',
      '*..........b',
      'X###....###X',
    ],
  },
  { // a picture: a toadstool in the grass
    name: 'Toadstool',
    rows: [
      '....rrrrr....',
      '..rrr*y*rrr..',
      '.ryyrr*rryyr.',
      '.r**rrrrr**r.',
      'rryyrr*rryyrr',
      'rrrrr*y*rrrrr',
      '.oo#ooooo#oo.',
      '...o#ooo#o...',
      '...ooo*ooo...',
      'g...ooooo...g',
      'gg*g*ggg*g*gg',
    ],
  },
  { // x squared plus y squared, modulo 7
    name: 'Mandala',
    rows: [
      'X..X*cc*X..X',
      '.cc..##..cc.',
      '.yc..##..cy.',
      'p..p*cc*p..p',
      'X..@#**#@..X',
      'y##yp**py##y',
      'X..@#**#@..X',
      'p..p*cc*p..p',
      '.yc..##..cy.',
      '.cc..##..cc.',
      'X..X*cc*X..X',
    ],
  },
];
