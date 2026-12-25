// THE CITY BEHIND EVERYTHING: a new pixel skyline for every level.
//
// It borrows building shapes from all over the world, mixes them at random, and
// stays pale so that the game in front is always easy to see.
import { clamp, lerp, oklch, rng } from './math.js';

const PIXEL = 4; // world units per city pixel

/**
 * Each style draws one building with `put(x, y, w, h, tone)`, where x and y count
 * from its bottom-left corner. Tones: 0 wall, 1 shadow, 2 window.
 */
const STYLES = {
  tower(put, w, h, random) {
    put(0, 0, w, h);
    put(w - 1, 0, 1, h, 1);
    if (random() < 0.5) put(Math.floor(w / 2), h, 1, 3 + Math.floor(random() * 6)); // mast
    windows(put, w, h, random);
  },
  stepped(put, w, h, random) { // set back twice, like the towers of the 1930s
    put(0, 0, w, Math.floor(h * 0.6));
    put(1, 0, w - 2, Math.floor(h * 0.85));
    put(3, 0, Math.max(1, w - 6), h);
    put(Math.floor(w / 2), h, 1, 6);
    windows(put, w, Math.floor(h * 0.6), random);
  },
  dome(put, w, h) {
    const base = Math.floor(h * 0.45);
    put(0, 0, w, base);
    // CIRCLE EQUATION: at height y the half width is sqrt(r² - y²).
    const r = w / 2;
    for (let y = 0; y < r; y++) {
      const half = Math.round(Math.sqrt(r * r - y * y));
      put(Math.round(r) - half, base + y, half * 2, 1);
    }
    put(Math.round(r), base + Math.ceil(r), 1, 4);
    for (let x = 1; x < w - 1; x += 3) put(x, 1, 1, base - 3, 1); // columns
  },
  pagoda(put, w, h) {
    const floors = Math.max(3, Math.floor(h / 6));
    for (let k = 0; k < floors; k++) {
      const inset = Math.floor((k / floors) * (w / 2 - 1));
      put(inset + 2, k * 5, Math.max(1, w - 2 * inset - 4), 5);
      put(inset, k * 5 + 4, Math.max(2, w - 2 * inset), 1, 1); // wide roof
    }
    put(Math.floor(w / 2), floors * 5, 1, 4);
  },
  pyramid(put, w, h) {
    const rows = Math.min(Math.floor(h * 0.7), w);
    for (let y = 0; y < rows; y++) {
      const inset = Math.floor((y / rows) * (w / 2));
      put(inset, y, w - 2 * inset, 1);
      put(Math.floor(w / 2), y, Math.ceil(w / 2) - inset, 1, 1); // the shaded side
    }
  },
  clock(put, w, h) {
    const wide = Math.max(5, Math.floor(w * 0.6));
    put(0, 0, wide, h);
    put(1, h - 5, wide - 2, 4, 2);
    for (let y = 0; y < wide; y++) put(Math.floor(y / 2), h + y, Math.max(1, wide - 2 * Math.floor(y / 2)), 1, 1);
  },
  houses(put, w, h, random) {
    for (let x = 0; x < w; x += 6) {
      const tall = 5 + Math.floor(random() * 6);
      put(x, 0, 5, tall);
      put(x + 1, tall, 3, 1, 1);
      put(x + 2, tall + 1, 1, 1, 1);
      put(x + 1, 2, 1, 2, 2);
      put(x + 3, 2, 1, 2, 2);
    }
  },
  wheel(put, w) {
    const r = Math.floor(w / 2);
    // PARAMETRIC CIRCLE: (r cos a, r sin a) as the angle a goes once round.
    for (let k = 0; k < r * 7; k++) {
      const a = (k / (r * 7)) * Math.PI * 2;
      put(Math.round(r + r * Math.cos(a)), Math.round(r + 4 + r * Math.sin(a)), 1, 1);
    }
    for (let k = -r; k <= r; k++) {
      put(r + k, r + 4, 1, 1, 1);
      put(r, r + 4 + k, 1, 1, 1);
    }
    for (let y = 0; y < r + 4; y++) {
      put(Math.round(r - (r + 4 - y) * 0.4), y, 1, 1);
      put(Math.round(r + (r + 4 - y) * 0.4), y, 1, 1);
    }
  },
};

function windows(put, w, h, random) {
  for (let y = 3; y < h - 2; y += 3) for (let x = 1; x < w - 2; x += 2) if (random() < 0.6) put(x, y, 1, 1, 2);
}

/**
 * Plan a whole city as a list of small rectangles. The same seed always gives
 * the same city, so it survives a change of window size.
 */
export function planCity(seed, wide, high) {
  const random = rng(seed);
  const names = Object.keys(STYLES);
  const hue = random() * 360; // every city has its own light
  const parts = [];
  // Three layers, far to near: further away is taller, paler and drawn first.
  for (let layer = 0; layer < 3; layer++) {
    const limit = high * [0.62, 0.44, 0.26][layer];
    let x = -Math.floor(random() * 8);
    while (x < wide) {
      const name = layer === 2 && random() < 0.4 ? 'houses' : names[Math.floor(random() * names.length)];
      const w = 9 + Math.floor(random() * 13);
      const h = Math.floor(limit * (0.45 + 0.55 * random()));
      const tint = hue + (random() - 0.5) * 110;
      const left = x;
      STYLES[name]((px, py, pw, ph, tone = 0) => {
        if (pw > 0 && ph > 0) parts.push({ x: left + px, y: py, w: pw, h: ph, tone, layer, tint });
      }, w, h, random);
      x += w + Math.floor(random() * 5) - 1;
    }
  }
  return parts;
}

/**
 * AERIAL PERSPECTIVE: air scatters light, so distant things fade towards the
 * colour of the sky. Here lightness rises from 0.84 nearby to 0.93 far away,
 * while bricks sit between 0.50 and 0.75. That gap is what keeps them readable.
 */
export function cityColor({ layer, tone, tint }) {
  const near = layer / 2;
  const light = lerp(0.93, 0.84, near) - [0, 0.025, -0.03][tone];
  return oklch(clamp(light, 0, 0.96), lerp(0.018, 0.035, near), tint);
}

export class City {
  constructor(canvas) {
    this.canvas = canvas;
    this.renew();
  }

  /** A different city next time it is drawn. */
  renew() {
    this.seed = 1 + Math.floor(Math.random() * 1e9);
    this.drawn = '';
  }

  /** Paint only when something changed. `unit` is screen pixels per world unit. */
  draw(width, height, unit, strength) {
    const key = [this.seed, width, height].join();
    this.canvas.style.opacity = strength / 100;
    if (key === this.drawn || !width || !height) return;
    this.drawn = key;
    // One city pixel is one canvas pixel; CSS enlarges it without smoothing.
    const wide = Math.ceil(width / (PIXEL * unit));
    const high = Math.ceil(height / (PIXEL * unit));
    this.canvas.width = wide;
    this.canvas.height = high;
    const pen = this.canvas.getContext('2d');
    for (const part of planCity(this.seed, wide, high)) {
      // oklch() gives linear light; the CSS colour space "srgb-linear" takes that.
      pen.fillStyle = `color(srgb-linear ${cityColor(part).map((v) => v.toFixed(4)).join(' ')})`;
      pen.fillRect(part.x, high - part.y - part.h, part.w, part.h);
    }
  }
}
