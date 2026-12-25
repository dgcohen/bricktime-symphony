// DRUMS, as physical models: skins, wires, metal and seeds. Pure functions that return
// samples, like those in synth.js.
import { rng } from './math.js';
import { hitForce, resonate, strike } from './synth.js';

/**
 * A DRUM SKIN
 * A bare round skin vibrates at 1, 1.59, 2.14, 2.30 ... times its lowest tone, which is
 * a thud without a note. Timpani and tabla are tuned: the air in the kettle, or a black
 * patch of paste, drags those modes to 1, 1.5, 2 and 3. That gives a drum a real note,
 * so ours can follow the key.
 *
 * `bend`: a hard hit stretches the skin, tighter means higher, and as the swing dies
 * down the pitch falls back. That fall is the "ooo" in "boom".
 */
const SKIN = [1, 1.5, 2, 3];
function skin(out, { rate, freq, loss, bend = 0, bright = 1, at = 0.3 }) {
  const push = hitForce(0.0016 / bright, rate);
  SKIN.forEach((ratio, k) => {
    // Near the rim (at = 1) the higher modes move more, in the middle hardly at all.
    const share = k ? 0.75 * at ** (k * 0.5) : 1;
    resonate(out, push, freq * ratio, loss * (1 + 1.3 * k), share, rate, bend);
  });
}
const blank = (seconds, rate) => new Float32Array(Math.ceil(seconds * rate));

function done(out, peak = 0.9) {
  let top = 1e-9;
  for (const v of out) top = Math.max(top, Math.abs(v));
  const n = Math.min(out.length, 400);
  for (let k = 0; k < out.length; k++) out[k] *= (peak / top) * Math.min(1, (out.length - 1 - k) / n);
  return out;
}

export function kick({ rate, freq, bright = 1, variant = 0 }) {
  const out = blank(0.5, rate);
  skin(out, { rate, freq, loss: 9 + variant * 2, bend: 1.5 + 0.4 * variant, bright, at: 0.1 });
  return done(out);
}

export function tom({ rate, freq, bright = 1, variant = 0 }) {
  const out = blank(0.55, rate);
  skin(out, { rate, freq, loss: 10, bend: 0.12, bright, at: 0.3 + 0.2 * variant });
  return done(out);
}

/**
 * SNARE: wires lie against the lower skin. They only rattle while it pushes them away,
 * so the noise is multiplied by the skin's own movement.
 */
export function snare({ rate, freq, bright = 1, variant = 0 }) {
  const out = blank(0.32, rate);
  skin(out, { rate, freq, loss: 26, bend: 0.1, bright, at: 0.5 });
  const random = rng(11 + variant);
  let swing = 0;
  let before = 0;
  let top = 1e-9;
  for (const v of out) top = Math.max(top, Math.abs(v));
  for (let n = 0; n < out.length; n++) {
    swing = Math.max(Math.abs(out[n]) / top, swing * (1 - (16 - 2 * variant) / rate));
    const noise = random() * 2 - 1;
    out[n] = 0.55 * (out[n] / top) + 0.5 * bright * swing * (noise - before); // the difference keeps only the highs
    before = noise;
  }
  return done(out);
}

/**
 * HI-HAT AND CYMBAL: a thin metal plate has hundreds of modes, so close together that
 * no note stands out. Thirty at random between 3 and 13 kHz are enough. Closed, the
 * two plates rub and it stops at once; open, it rings.
 */
export function plate({ rate, seconds = 0.09, bright = 1, variant = 0 }) {
  const out = blank(seconds, rate);
  const random = rng(5 + variant);
  const loss = 5 / seconds;
  for (let k = 0; k < 30; k++) {
    const freq = Math.min(rate * 0.44, 3000 * (13 / 3) ** random());
    resonate(out, [1], freq, loss * (0.7 + 0.6 * random()), (0.5 + random()) * (freq / 6000) ** (bright - 1), rate);
  }
  return done(out, 0.7);
}

/**
 * SHAKER   (after Cook's particle models, 1997)
 * Seeds in a gourd. The arm gives them energy, which fades; at any moment the chance
 * that a seed strikes the wall is constant, and it strikes as hard as the energy left.
 * The shell rings briefly each time.
 */
export function shaker({ rate, variant = 0 }) {
  const out = blank(0.12, rate);
  const random = rng(31 + variant);
  const push = new Float32Array(out.length);
  for (let n = 0; n < push.length; n++) {
    const t = n / rate;
    const energy = Math.min(1, t / 0.012) * Math.exp(-38 * t);
    if (random() < 2600 / rate) push[n] = (random() * 2 - 1) * energy;
  }
  resonate(out, push, 5200 + 500 * variant, 900, 1, rate);
  resonate(out, push, 8300, 1400, 0.6, rate);
  return done(out, 0.6);
}

export const block = ({ rate, freq, bright = 1, variant = 0 }) =>
  done(strike({ rate, freq, material: 'wood', at: 0.1 + 0.12 * variant, speed: 0.7, ring: 0.4, bright: 1.2 * bright, body: 0.3 }));
export const bell = ({ rate, freq, bright = 1, variant = 0 }) =>
  done(strike({ rate, freq, material: 'metal', at: 0.05 + 0.1 * variant, speed: 0.6, ring: 0.16, bright }));

export const DRUMS = {
  kick, tom, snare, shaker, block, bell,
  hat: plate,
  open: (o) => plate({ ...o, seconds: 0.45 }),
  crash: (o) => plate({ ...o, seconds: 2.2, bright: 0.6 }),
};
export const VARIANTS = 3;
