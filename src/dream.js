// THE BONUS WORLD behind a power up, after the special stages of the first Sonic on the
// Genesis: a slowly turning sky of cycling colours, full of spinning creatures that turn
// into one another.
//
// Make your own: add a line to SCENES. Every sky goes with every dance and every cast.
import { TAU, clamp, lerp, oklch } from './math.js';
import { drawingOf, spriteFor } from './sprites.js';

const PIXEL = 2; // world units per pixel of a creature
const SKY = 2; // and the sky is this many times coarser
const LASTS = 4; // seconds until the next scene
const GAP = 50; // pixels from one creature to the next

// The letters are the colours in sprites.js.
const ART = {
  fish: [
    '......oo......',
    '....oooooo...o',
    '..ooowwoooo.oo',
    '.okooowwoooooo',
    '.oooooowwooon.',
    'ooooooowwoonnn',
    '.nooooowwooonn',
    '..nnooowwoo.on',
    '....nnnnnn...o',
    '......nn......',
  ],
  bird: [
    '......uuu.....',
    '.....uuuuu....',
    '....uukuuu..ii',
    '..yyuuuuuuuiii',
    '....uuuiiiuui.',
    '....uuuuiiii..',
    '.....uuuuiu...',
    '......uuuu....',
    '.......y.y....',
  ],
  star: [
    '......a......',
    '.....aaa.....',
    '.....aaa.....',
    'aaaaaaaaaaaaa',
    '.aaakaaakaac.',
    '..aakaaakac..',
    '...aaaaaac...',
    '..aaaaaaacc..',
    '..aaac.aacc..',
    '.aac.....cc..',
  ],
  ring: [
    '...aaaaaa...',
    '..aaaaaaaa..',
    '.aaa....aac.',
    'aaa......aac',
    'aa........ac',
    'aa........ac',
    'aa........cc',
    'aaa......acc',
    '.aac....acc.',
    '..acccccc...',
  ],
  gem: [
    '..pppppppp..',
    '.pwwppppppq.',
    'pwwpppppppqq',
    'qqqqqqqqqqqq',
    '.pppppppqqq.',
    '..pppppqqq..',
    '...pppqqq...',
    '....ppqq....',
    '.....pq.....',
  ],
  bubble: [
    '...mmmmmm...',
    '..mwwmmmmm..',
    '.mwwmmmmmmm.',
    'mmwmmmmmmmmz',
    'mmmmmmmmmmmz',
    'mmmmmmmmmmmz',
    'mmmmmmmmmmzz',
    '.mmmmmmmmzz.',
    '..mmmmmzzz..',
    '...zzzzzz...',
  ],
};

/**
 * SKIES. Each gives a number for a place (measured from the middle) and a time. Its whole
 * part picks one of eight colours, so as it grows the bands seem to travel: COLOUR CYCLING,
 * which let a Genesis animate a whole screen without moving a pixel.
 */
const SKIES = {
  waves: (x, y, t) => y / 9 + 1.6 * Math.sin(x / 15 + t * 0.7) + t,
  rings: (x, y, t) => Math.hypot(x, y) / 8 - t * 1.4,
  checks: (x, y, t) => 4 * ((Math.floor(x / 14) + Math.floor(y / 14)) & 1) + t * 0.6,
  diamonds: (x, y, t) => (Math.abs(x) + Math.abs(y)) / 10 - t * 1.2,
  swirl: (x, y, t) => (Math.atan2(y, x) / TAU) * 16 + Math.hypot(x, y) / 16 - t,
};

/** The rest of a division, also for numbers below zero. */
const wrap = (x, size) => ((x % size) + size) % size;

/** DANCES. Where everyone is, from the middle: a list of [x, y]. */
const DANCES = {
  drift(reach, t) { // a slanting parade, row beside row
    const n = 2 * Math.ceil(reach / GAP) + 2; // even, so that the rows still fit after a lap
    const size = n * GAP;
    return Array.from({ length: n * n }, (_, k) => {
      const row = Math.floor(k / n);
      return [
        wrap((k % n) * GAP + (row % 2) * (GAP / 2) + t * 13, size) - size / 2,
        wrap(row * GAP + t * 8, size) - size / 2,
      ];
    });
  },
  wheel(reach, t) { // the same, but the whole field turns, as the mazes did
    const [cos, sin] = [Math.cos(t * 0.35), Math.sin(t * 0.35)];
    return DANCES.drift(reach, 0).map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]);
  },
  orbit(reach, t) { // rings of them, every other ring the other way
    const places = [];
    for (let ring = 1; ring * GAP < reach + GAP; ring++) {
      const n = ring * 6;
      const way = ring % 2 ? 1 : -1;
      for (let k = 0; k < n; k++) {
        const angle = (k / n) * TAU + (way * t * 0.6) / Math.sqrt(ring);
        places.push([Math.cos(angle) * ring * GAP, Math.sin(angle) * ring * GAP]);
      }
    }
    return places;
  },
  rise(reach, t) { // up like bubbles, swaying
    return DANCES.drift(reach, 0).map(([x, y], k) =>
      [x + 9 * Math.sin(t * 1.3 + k * 1.7), wrap(y - t * (16 + (k % 3) * 5) + reach + GAP, 2 * (reach + GAP)) - reach - GAP]);
  },
};

/**
 *   cast   who is in it; with more than one, each turns into the next as it spins.
 *          'visitors' is whoever earned the power up
 *   spin   'coin' turns about its own height, 'roll' tumbles like a wheel
 *   hues   the sky runs from the first to the second and back, in degrees
 *   turn   how fast the sky itself goes round, in radians a second
 */
export const SCENES = [
  { sky: 'waves', dance: 'drift', cast: ['fish', 'bird'], spin: 'coin', hues: [215, 300], turn: 0 },
  { sky: 'checks', dance: 'wheel', cast: ['gem', 'ring'], spin: 'coin', hues: [330, 270], turn: 0.35 },
  { sky: 'rings', dance: 'orbit', cast: ['visitors'], spin: 'roll', hues: [160, 230], turn: 0 },
  { sky: 'diamonds', dance: 'rise', cast: ['bubble', 'fish'], spin: 'coin', hues: [190, 140], turn: 0.12 },
  { sky: 'swirl', dance: 'orbit', cast: ['star', 'ring'], spin: 'roll', hues: [60, 350], turn: 0.1 },
  { sky: 'checks', dance: 'drift', cast: ['visitors', 'star'], spin: 'coin', hues: [95, 155], turn: -0.2 },
  { sky: 'swirl', dance: 'wheel', cast: ['bird', 'gem'], spin: 'roll', hues: [280, 210], turn: -0.15 },
  { sky: 'waves', dance: 'rise', cast: ['ring', 'bubble', 'star'], spin: 'coin', hues: [20, 80], turn: 0.25 },
];

/** Linear light to the 0..255 a picture stores. */
const byte = (v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));

/** Eight pale colours, there and back, so the cycle has no seam. Pale keeps the ball readable. */
export const skyColors = ({ hues: [from, to] }) => Array.from({ length: 8 }, (_, k) => {
  const t = 1 - Math.abs(k - 4) / 4;
  return oklch(lerp(0.93, 0.83, t), lerp(0.045, 0.085, t), lerp(from, to, t)).map(byte);
});

/** Which of the eight colours is at this place. */
export const skyAt = ({ sky }, x, y, t) => wrap(Math.floor(SKIES[sky](x, y, t)), 8);
export const placesOf = ({ dance }, reach, t) => DANCES[dance](reach, t);

/** A drawing as a small picture of its own, made the first time it is needed. */
const pictures = new Map();
function pictureOf(name, family) {
  const key = name === 'visitors' ? family : name;
  if (!pictures.has(key)) {
    const { across, strips } = name === 'visitors' ? spriteFor(family, 0, 2) : drawingOf(ART[name]);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = across + 2;
    const pen = canvas.getContext('2d');
    for (const { x, y, n, color } of strips) {
      pen.fillStyle = `rgb(${color.map(byte).join(' ')})`;
      pen.fillRect(Math.round(x - n / 2 + canvas.width / 2), Math.round(canvas.height / 2 - y - 0.5), n, 1);
    }
    pictures.set(key, canvas);
  }
  return pictures.get(key);
}

export class Dream {
  constructor(canvas) {
    this.canvas = canvas;
    this.pen = canvas.getContext('2d');
    this.sky = document.createElement('canvas');
    this.began = null; // when this visit started; null while awake
    this.first = Math.floor(Math.random() * SCENES.length);
    this.seen = 0; // how many scenes have come and gone in this visit
  }

  /** `power` runs from 1 to 0 as a power up ends; `time` stands still while paused. */
  draw(width, height, unit, time, power, family) {
    if (!power || !width || !height) {
      if (this.began !== null) this.canvas.hidden = true;
      this.began = null;
      return;
    }
    if (this.began === null) {
      this.began = time;
      this.first += this.seen + 1; // carry on where the last visit left off
      this.family = family;
      this.canvas.hidden = false;
    }
    const t = time - this.began;
    this.seen = Math.floor(t / LASTS);
    this.canvas.style.opacity = clamp(t / 0.4, 0, 1) * power;

    const wide = Math.ceil(width / (PIXEL * unit));
    const high = Math.ceil(height / (PIXEL * unit));
    if (this.canvas.width !== wide || this.canvas.height !== high) {
      this.canvas.width = wide;
      this.canvas.height = high;
    }
    const show = SCENES[(this.first + this.seen) % SCENES.length];
    this.pen.imageSmoothingEnabled = false; // back to off whenever the size changes
    this.paintSky(show, wide, high, t);
    this.paintCast(show, wide, high, t);
  }

  paintSky(show, wide, high, t) {
    const w = Math.ceil(wide / SKY);
    const h = Math.ceil(high / SKY);
    if (this.sky.width !== w || this.sky.height !== h) {
      this.sky.width = w;
      this.sky.height = h;
    }
    const pen = this.sky.getContext('2d');
    const image = pen.createImageData(w, h);
    const colors = skyColors(show);
    const [cos, sin] = [Math.cos(t * show.turn), Math.sin(t * show.turn)];
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        const [dx, dy] = [x - w / 2, y - h / 2];
        const color = colors[skyAt(show, dx * cos - dy * sin, dx * sin + dy * cos, t)];
        image.data[i] = color[0];
        image.data[i + 1] = color[1];
        image.data[i + 2] = color[2];
        image.data[i + 3] = 255;
      }
    }
    pen.putImageData(image, 0, 0);
    this.pen.drawImage(this.sky, 0, 0, w * SKY, h * SKY);
  }

  paintCast(show, wide, high, t) {
    const { pen } = this;
    pen.globalAlpha = 0.6; // paler than the real visitors, which are the ones to hit
    placesOf(show, Math.hypot(wide, high) / 2, t).forEach(([x, y], k) => {
      if (Math.abs(x) > wide / 2 + 15 || Math.abs(y) > high / 2 + 15) return;
      const angle = t * 1.8 + k * 0.5;
      // Edge-on, a coin is too thin to see: the moment to turn into someone else.
      const halves = Math.floor(angle / Math.PI + 0.5);
      const picture = pictureOf(show.cast[halves % show.cast.length], this.family);
      pen.setTransform(1, 0, 0, 1, Math.round(wide / 2 + x), Math.round(high / 2 + y));
      if (show.spin === 'coin') pen.scale(Math.cos(angle), 1);
      else pen.rotate(angle);
      pen.drawImage(picture, -Math.floor(picture.width / 2), -Math.floor(picture.height / 2));
    });
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalAlpha = 1;
  }
}
