// THE SOUND MODELS
// Small physical models that return plain arrays of samples, computed fresh for
// every hit. Nothing here knows about browsers, so all of it can be measured in
// Node. `rate` is samples per second (usually 48000).

import { TAU, clamp, golden, lerp, rng, smoothstep as smooth } from './math.js';

/**
 * HOW LONG DOES IT RING?   T60 = ln(1000) / loss
 * A vibration dies away as e^(-loss t). 60 dB quieter means 1/1000 of the
 * amplitude, so solve e^(-loss t) = 1/1000 for t.
 */
const LN1000 = Math.log(1000);
export const t60 = (loss) => LN1000 / loss;

/**
 * ONE VIBRATION MODE: a weight on a spring, being pushed
 *
 * Its motion is a fading sine, r^n sin(w n). Calling sin() for each sample would
 * be slow and could not react to a push. But a fading sine obeys a simple rule:
 * each sample follows from the two before it,
 *     y[n] = 2 r cos(w) y[n-1] - r² y[n-2] + push[n]
 *   w = 2π freq / rate   angle turned per sample
 *   r = e^(-loss / rate) share of the amplitude left after one sample
 * `bend` starts the pitch a little high and lets it settle, as in a drum skin
 * that is stretched tighter while it is hit hard.
 */
export function resonate(out, push, freq, loss, gain, rate, bend = 0) {
  const w = (TAU * freq) / rate;
  const r = Math.exp(-loss / rate);
  let a = 2 * r * Math.cos(w);
  const b = -r * r;
  const g = gain * Math.sin(w);
  let y1 = 0;
  let y2 = 0;
  for (let n = 0; n < out.length; n++) {
    if (bend > 0 && n % 32 === 0) a = 2 * r * Math.cos(w * (1 + bend * Math.exp((-2 * loss * n) / rate)));
    const y = a * y1 + b * y2 + (n < push.length ? push[n] * g : 0);
    out[n] += y;
    y2 = y1;
    y1 = y;
  }
}

/**
 * OVERTONES THAT STAY IN KEY
 *
 * A plain bar is stiff, and its modes sit at 1, 2.756, 5.404, 8.933 times the
 * lowest: a clank that belongs to no key. Makers of marimbas and xylophones cut
 * away wood under the middle until the overtones land on notes. Here they become
 * 1, 3, 6, 9, which is close enough to still sound like a bar.
 *
 * Why these? Doubling is an octave: the same note again. Tripling is an octave and
 * a fifth, and going up a fifth from any pentatonic note stays in Dorian. So does
 * going up two (x9). Factors of 5 or 7 would leave it.
 *
 * A plate with sides 1 and sqrt(2) has modes at (m² + 2n²) / 3. For the six chosen
 * here that is exactly 1, 2, 3, 4, 6 and 8, all made of twos and threes.
 *
 * `shape` says how far each mode moves at position x along the object. At a
 * still point (a node) a hit cannot start that mode at all:
 *
 *     mode 1   \__       __/      ends swing, still points about 1/4 in
 *                 \_____/
 *     hit here ^  ^ or here: a different mix of overtones
 */
const bar = [1, 3, 6, 9].map((ratio, k) => ({
  ratio,
  shape: (x) => Math.cos((k + 2) * Math.PI * x),
}));

const plate = [[1, 1], [2, 1], [1, 2], [2, 2], [4, 1], [4, 2]].map(([m, n]) => ({
  ratio: (m * m + 2 * n * n) / 3,
  shape: (x) => Math.sin(m * Math.PI * lerp(0.12, 0.88, x)) * Math.sin(n * Math.PI * 0.4),
}));

/**
 * MATERIALS   loss(f) = b0 + b1 f²
 * Every material rubs away energy inside, high tones much faster (the f²), so a
 * knock starts bright and ends mellow. Clay loses a lot, metal hardly any.
 * `contact` is how long the ball stays in touch, in seconds.
 */
export const MATERIALS = {
  clay: { label: 'Clay', modes: plate, b0: 26, b1: 4e-5, contact: 0.0009 },
  wood: { label: 'Wood', modes: bar, b0: 9, b1: 1.6e-5, contact: 0.0007 },
  metal: { label: 'Metal', modes: bar, b0: 2, b1: 6e-7, contact: 0.00025 },
  glass: { label: 'Glass', modes: bar, b0: 4.5, b1: 1.6e-6, contact: 0.00015 },
};
export const lossOf = (material, freq, ring = 1) =>
  (MATERIALS[material].b0 + MATERIALS[material].b1 * freq * freq) / ring;

// A hollow box behind it all, like a guitar's: three low, short resonances, tuned
// to B flat, G and G so that the box is in key too.
const BODY = [[116.54, 24, 1], [196, 30, 0.8], [392, 42, 0.45]]; // Hz, loss, weight

/**
 * HARDER IS BRIGHTER   contact time ~ speed^(-1/5)   (Hertz, 1882)
 * Two objects squeeze together and spring apart. The faster they meet, the
 * stiffer the squeeze and the shorter the touch. A push lasting T seconds can
 * only excite tones up to about 1/T, so a shorter touch lets more highs through.
 */
export const contactTime = (material, speed, bright = 1) =>
  MATERIALS[material].contact / (bright * Math.max(0.05, speed) ** 0.2);

// The push itself: half a sine wave, scaled so its total is 1.
export function hitForce(seconds, rate) {
  const n = Math.max(1, Math.round(seconds * rate));
  const push = Float32Array.from({ length: n }, (_, k) => Math.sin((Math.PI * (k + 0.5)) / n));
  const sum = push.reduce((a, b) => a + b, 0);
  return push.map((v) => v / sum);
}

/** A hit on a bar or plate: the sum of its modes (MODAL SYNTHESIS). */
export function strike({
  rate, freq, material = 'wood', speed = 0.5, at = 0.5, ring = 1, bright = 1, body = 0, bend = 0,
}) {
  const { modes } = MATERIALS[material];
  const push = hitForce(contactTime(material, speed, bright), rate);
  const longest = Math.max(t60(lossOf(material, freq, ring)), body > 0 ? 0.3 : 0);
  const out = new Float32Array(Math.ceil(clamp(longest, 0.05, 3) * rate));
  modes.forEach((m, k) => {
    const f = freq * m.ratio;
    if (f > rate * 0.45) return;
    resonate(out, push, f, lossOf(material, f, ring), m.shape(at) / (1 + k * 0.6), rate, bend);
  });
  for (const [f, loss, weight] of BODY)
    if (body > 0) resonate(out, push, f, loss, body * weight * 0.8, rate);
  return finish(out, rate);
}

/**
 * A PLUCKED STRING   (Karplus and Strong, 1983)
 *
 *     random burst --> [ loop holding one period ] --+--> out
 *                            ^                       |
 *                            +-- average of two <----+
 *
 * Noise that repeats every N samples has the pitch rate / N. Averaging each pair
 * of neighbours on every lap softens the high tones first, just as a string does.
 *
 * The catch: N must be a whole number, but rate / freq rarely is. At 1000 Hz and
 * 48 samples, one sample is 36 cents out, more than a third of a semitone. An
 * ALL-PASS FILTER delays by a fraction of a sample without changing loudness.
 *
 * Plucking at `at` cannot sound a mode that is still there, so the burst minus a
 * shifted copy of itself leaves those tones out.
 */
export function pluck({ rate, freq, seconds = 1.2, ring = 1, bright = 1, at = 0.3, body = 0, seed = 1 }) {
  const decayTime = seconds * ring;
  const g = Math.pow(1000, -1 / (freq * decayTime));
  const period = rate / freq;
  const N = Math.floor(period - 0.5 - 0.1);
  const part = period - 0.5 - N;
  const c = (1 - part) / (1 + part);

  const random = rng(seed);
  const loop = new Float32Array(N);
  let soft = 0;
  const open = clamp(0.35 * bright, 0.08, 1); // a soft thumb or a hard pick
  for (let k = 0; k < N; k++) loop[k] = soft += open * (random() * 2 - 1 - soft);
  const shift = Math.max(1, Math.round(N * at));
  const burst = loop.map((v, k) => v - loop[(k + N - shift) % N]);
  const mean = burst.reduce((a, b) => a + b, 0) / N;
  const peak = burst.reduce((a, b) => Math.max(a, Math.abs(b - mean)), 1e-9);
  burst.forEach((v, k) => (loop[k] = (v - mean) / peak));

  const out = new Float32Array(Math.ceil(clamp(decayTime, 0.1, 3) * rate));
  let last = 0;
  let inBefore = 0;
  let outBefore = 0;
  for (let n = 0, k = 0; n < out.length; n++, k = (k + 1) % N) {
    const now = loop[k];
    out[n] = now * 0.6;
    const mixed = g * 0.5 * (now + last);
    last = now;
    outBefore = c * mixed + inBefore - c * outBefore;
    inBefore = mixed;
    loop[k] = outBefore;
  }
  if (body > 0) {
    const string = out.slice();
    for (const [f, loss, weight] of BODY) resonate(out, string, f, loss, (body * weight * 4 * loss) / rate, rate);
  }
  return finish(out, rate);
}

/**
 * FM SYNTHESIS   sin(p + index · sin(ratio · p))   (Chowning, 1967)
 * One sine wobbles the phase of another. When the wobble is fast we hear new
 * tones instead: at f ± ratio f, f ± 2 ratio f, ... The index sets how many. A
 * fading index makes each sound start bright and end pure.
 *
 * `path` lists the notes to step through. The phase p runs on from one to the next,
 * so there is no click. With a `scoop` below 1 the pitch starts that much lower and
 * rises into the note during the first eighth, as in a drop of water.
 */
export function chirp({ rate, path, scoop = 1, seconds = 0.15, ratio = 2, index = 2, flutter = 0 }) {
  const out = new Float32Array(Math.ceil(seconds * rate));
  let p = 0;
  for (let n = 0; n < out.length; n++) {
    const t = n / out.length;
    const rise = scoop ** Math.max(0, 1 - 8 * t);
    const f = path[Math.floor(t * path.length)] * rise * (1 + flutter * Math.sin(TAU * 28 * (n / rate)));
    p += (TAU * f) / rate;
    const loud = Math.min(1, t / 0.08) * Math.exp(-LN1000 * Math.max(0, t - 0.08));
    out[n] = loud * Math.sin(p + index * (1 - t) ** 2 * Math.sin(ratio * p));
  }
  return finish(out, rate);
}

/**
 * A SLICE: a blade drawn through something, singing
 *
 * STICK AND SLIP: the edge catches, bends and lets go, hundreds of times a second, as a
 * bow does on a string. That steady rate is a PITCH, `freq`. Its overtones are whole
 * multiples; only 1, 2, 3, 4, 6 and 8 are used, which stay in the scale.
 *
 * While it cuts, a hump of loudness slides up over those overtones, from the 1st to
 * the 8th: the note stays put but gets sharper, "shiiing". Around it is the hiss of
 * tearing fibres, noise through a band that rises along with the hump. The band is a
 * STATE VARIABLE FILTER, a weight on a spring: `band` is its speed, `low` its position,
 * and f = 2 sin(π center / rate) how stiff the spring is.
 *
 *     loud |      __--\
 *          |  _--      \__        swells while cutting, and once it is
 *          |-'            ''--.   free the blade rings on for a moment
 */
export function slice({ rate, freq, seconds = 0.16, bright = 1, seed = 1 }) {
  const random = rng(seed);
  const tail = 0.32;
  const out = new Float32Array(Math.ceil((seconds + tail) * rate));
  // Each tone is a sine from the same rule as in resonate(): y = 2 cos(w) y1 - y2.
  const tones = [1, 2, 3, 4, 6, 8].filter((k) => k * freq < rate * 0.4).map((k) => {
    const w = (TAU * k * freq) / rate;
    return { k, a: 2 * Math.cos(w), y1: 0, y2: -Math.sin(w), share: 0, next: 0 };
  });
  let low = 0;
  let band = 0;
  let f = 0;
  let hiss = 0;
  const BLOCK = 32; // loudness changes slowly, so work it out now and then and draw lines between
  for (let n = 0; n < out.length; n++) {
    const part = (n % BLOCK) / BLOCK;
    if (part === 0) {
      const after = Math.max(0, n / rate - seconds);
      for (const tone of tones) {
        const { k } = tone;
        const t = Math.min(1, (n + BLOCK) / rate / seconds); // how far through
        const away = Math.log2(k) - 3 * t; // the hump climbs three octaves
        const share = (k === 1 ? 0.55 : 0) + bright * 0.5 * Math.exp(-away * away * 1.6);
        tone.share = tone.next;
        // High overtones die away first once the blade is free.
        tone.next = share * Math.exp(-after * (9 + 7 * k)) * Math.min(1, t / 0.08) * (0.4 + 0.6 * t);
      }
      const t = Math.min(1, n / rate / seconds);
      f = 2 * Math.sin((Math.PI * Math.min(freq * 2 ** (1 + 3 * t), rate / 7)) / rate);
      hiss = 0.12 * bright * Math.min(1, t / 0.08) * (0.4 + 0.6 * t) * Math.exp(-after * 60);
    }
    let sum = 0;
    for (const tone of tones) {
      const y = tone.a * tone.y1 - tone.y2;
      tone.y2 = tone.y1;
      tone.y1 = y;
      sum += (tone.share + (tone.next - tone.share) * part) * y;
    }
    low += f * band;
    band += f * ((random() * 2 - 1) - low - 0.25 * band);
    out[n] = 0.5 * sum + hiss * band;
  }
  return finish(out, rate);
}

/**
 * FALLING GRIT: noise, in random grains
 * Many small independent knocks arrive at random (a Poisson process) and ever
 * more rarely. A low-pass filter that slowly closes makes it settle into dust.
 */
export function rubble({ rate, seconds = 0.4, bright = 1, seed = 1 }) {
  const random = rng(seed);
  const out = new Float32Array(Math.ceil(seconds * rate));
  let low = 0;
  let grain = 0;
  for (let n = 0; n < out.length; n++) {
    const t = n / out.length;
    if (random() < (90 * (1 - t)) / rate) grain = 0.4 + random() * 0.6;
    grain *= 1 - 140 / rate;
    low += clamp(0.22 * bright * (1 - 0.7 * t), 0.01, 1) * (random() * 2 - 1 - low);
    out[n] = low * (grain + 0.5 * (1 - t) ** 3) * 1.6;
  }
  return finish(out, rate);
}

// Fade the last 6 ms to zero: stopping in mid-swing would click.
function finish(out, rate) {
  const n = Math.min(out.length, Math.round(rate * 0.006));
  for (let k = 0; k < n; k++) out[out.length - 1 - k] *= k / n;
  return out;
}

/**
 * SABINE'S FORMULA   RT = 0.161 V / (S · absorb)
 * The time for echoes to fall by 60 dB. More volume V means longer between
 * bounces, more wall area S means more places to lose energy.
 */
export const roomShape = (size) => [size, size * 0.8, size * 0.42];
export function reverbTime(size, absorb) {
  const [x, y, z] = roomShape(size);
  return (0.161 * x * y * z) / (2 * (x * y + y * z + x * z) * absorb);
}

/**
 * THE ROOM'S ECHOES   (image method, Allen and Berkley, 1979)
 *
 * A wall echoes like a mirror: the reflected sound seems to come from a copy of
 * the source behind the wall. So mirror the room again and again, and each copy
 * is one echo, late by distance / speed of sound and weaker by distance.
 *
 *     copy |  source   ear  |  copy
 *       *  |     *      o   |    *
 *
 * After about three bounces there are too many to count, and fading noise with
 * Sabine's decay sounds the same. Left and right ear differ, which gives width.
 */
export function room({ rate, size = 9, absorb = 0.24, seed = 3 }) {
  const rt = clamp(reverbTime(size, absorb), 0.1, 3);
  const loss = LN1000 / rt;
  const dims = roomShape(size);
  const from = dims.map((d, k) => d * [0.37, 0.61, 0.45][k]);
  const length = Math.ceil(rt * 1.1 * rate);
  const c = 343; // speed of sound, m/s

  return [-0.1, 0.1].map((ear, side) => {
    const out = new Float32Array(length);
    const to = dims.map((d, k) => d * [0.68, 0.33, 0.45][k] + (k === 0 ? ear : 0));

    const order = 3;
    const keep = Math.sqrt(1 - absorb); // amplitude left after one bounce
    const axis = dims.map((d, k) => {
      const list = [];
      for (let m = -order; m <= order; m++) {
        list.push([2 * m * d + from[k] - to[k], Math.abs(2 * m)]);
        list.push([2 * m * d - from[k] - to[k], Math.abs(2 * m - 1)]);
      }
      return list;
    });
    const direct = Math.hypot(...from.map((v, k) => v - to[k]));
    for (const [x, bx] of axis[0])
      for (const [y, by] of axis[1])
        for (const [z, bz] of axis[2]) {
          const bounces = bx + by + bz;
          if (bounces === 0 || bounces > order) continue; // the dry sound is separate
          const d = Math.hypot(x, y, z);
          const n = Math.round(((d - direct) / c) * rate);
          if (n < length) out[n] += (direct / d) * keep ** bounces;
        }

    const random = rng(seed + side);
    const start = (size * 1.2) / c; // one crossing of the room, roughly
    let low = 0;
    for (let n = 0; n < length; n++) {
      const t = n / rate;
      const open = 0.12 + 0.6 * Math.exp((-3 * t) / rt);
      low += open * (random() * 2 - 1 - low);
      const fadeIn = clamp((t - start * 0.3) / start, 0, 1);
      out[n] += (low / Math.sqrt(open / (2 - open))) * 0.14 * fadeIn * Math.exp(-loss * t);
    }
    const energy = Math.sqrt(out.reduce((a, v) => a + v * v, 0));
    return finish(out.map((v) => v / energy), rate);
  });
}

/**
 * ONE SPEED, SEVERAL LAYERS
 * HARD_HIT was measured on this game: ordinary bounces meet a surface at about
 * 370 units/s, glancing ones near 120, and fast rallies reach 500 to 650. So a
 * normal bounce comes out firm, and slams are left for the fast moments.
 *
 *     1 |tap__       ___full____      ___slam
 *       |     \__   /            \    /
 *     0 |________\_/______________\__/____ power
 */
export const HARD_HIT = 750;
export function touch(speed) {
  const power = clamp(speed / HARD_HIT, 0.04, 1);
  return {
    power,
    loud: power ** 0.7,
    tap: 1 - smooth(power / 0.45),
    full: smooth((power - 0.12) / 0.4),
    slam: smooth((power - 0.5) / 0.4),
  };
}

/**
 * RATTLE   gaps g, g e, g e², ...
 * Each bounce keeps a share e of the speed, and time in the air is proportional
 * to speed, so the gaps shrink by e every time: tok... tok.. tok. toktok.
 */
export function rattle(first, e = 0.6, count = 5) {
  const hops = [];
  for (let k = 0, at = first; k < count; k++) {
    hops.push({ at, strength: e ** (k + 1) });
    at += first * e ** (k + 1);
  }
  return hops;
}

/** A steady pitch for object number i, between 170 and 340 Hz. */
export const wallPitch = (i) => 170 * 2 ** golden(i);
