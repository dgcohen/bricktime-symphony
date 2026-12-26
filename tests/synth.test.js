import { describe, expect, it } from 'vitest';
import { FAMILIES, defaultSettings } from '../src/config.js';
import { rng } from '../src/math.js';
import { EVENTS, voicesFor } from '../src/recipes.js';
import {
  HARD_HIT, MATERIALS, chirp, lossOf, pluck, rattle, resonate, reverbTime, room, rubble, slice, strike, t60, touch,
} from '../src/synth.js';
import { MODES, keyOf } from '../src/harmony.js';
import { RULES, SCALES, detune, nearest, note, rootOf, stairs } from '../src/tuning.js';

const rate = 48000;
const TAU = Math.PI * 2;

/** How much of one frequency is in a sound: compare it with a sine and a cosine. */
function amount(x, freq, from = 0, to = x.length) {
  let re = 0;
  let im = 0;
  for (let n = from; n < to; n++) {
    const window = 0.5 - 0.5 * Math.cos((TAU * (n - from)) / (to - from));
    re += x[n] * window * Math.cos((TAU * freq * n) / rate);
    im += x[n] * window * Math.sin((TAU * freq * n) / rate);
  }
  return (Math.hypot(re, im) * 4) / (to - from);
}
const cents = (f, g) => 1200 * Math.log2(f / g);
const peakOf = (x) => x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
const energy = (x, from = 0, to = x.length) => x.subarray(from, to).reduce((a, v) => a + v * v, 0);
/** Share of quick changes: a simple stand-in for brightness. */
const brightness = (x) => Math.sqrt(x.reduce((a, v, n) => a + (n ? (v - x[n - 1]) ** 2 : 0), 0) / energy(x));

describe('models', () => {
  it.each([110, 196, 262, 440, 659, 880, 1320])('tunes a %i Hz string within 6 cents', (freq) => {
    const x = pluck({ rate, freq, seconds: 2 });
    let best = [0, 0];
    for (let c = -25; c <= 25; c += 0.5) {
      const a = amount(x, freq * 2 ** (c / 1200), 0, rate);
      if (a > best[1]) best = [c, a];
    }
    expect(Math.abs(best[0])).toBeLessThan(6);
  });

  it('rings a metal bar at 1 and 3, without an octave', () => {
    const x = strike({ rate, freq: 400, material: 'metal', at: 0, ring: 1 });
    expect(amount(x, 1200, 0, rate)).toBeGreaterThan(20 * amount(x, 800, 0, rate));
    expect(amount(x, 400, 0, rate)).toBeGreaterThan(20 * amount(x, 800, 0, rate));
  });

  it('fades by 60 dB in the predicted time', () => {
    const loss = 12;
    const x = new Float32Array(rate);
    resonate(x, [1], 500, loss, 1, rate);
    const n = Math.round(t60(loss) * rate);
    const drop = 10 * Math.log10(energy(x, n, n + 960) / energy(x, 0, 960));
    expect(drop).toBeCloseTo(-60, 0);
  });

  it('cannot start a mode at its still point', () => {
    const at = (x) => amount(strike({ rate, freq: 400, material: 'metal', at: x }), 400, 0, rate);
    expect(at(0.25)).toBeLessThan(at(0) * 0.02); // cos(2π · 1/4) = 0
  });

  it('gets brighter with a harder hit', () => {
    for (const material of Object.keys(MATERIALS)) {
      const hit = (speed) => brightness(strike({ rate, freq: 262, material, speed, at: 0.1, bright: 0.35 }));
      expect(hit(1)).toBeGreaterThan(hit(0.05));
    }
    expect(lossOf('clay', 300)).toBeGreaterThan(lossOf('metal', 300));
  });

  it('adds FM tones one modulator step to each side', () => {
    const x = chirp({ rate, path: [1000], seconds: 1, ratio: 0.3, index: 1.5 });
    const between = Math.max(amount(x, 850), amount(x, 1150));
    expect(amount(x, 700)).toBeGreaterThan(10 * between);
    expect(amount(x, 1300)).toBeGreaterThan(10 * between);
  });

  it.each([3, 9, 18, 30])('gives a %i m room the decay Sabine predicts', (size) => {
    const [left, right] = room({ rate, size });
    // Schroeder's method: the energy still to come falls in a straight line of dB.
    const left_ = Float64Array.from(left);
    for (let n = left_.length - 2, sum = 0; n >= 0; n--) left_[n] = sum += left[n] ** 2;
    const when = (dB) => left_.findIndex((v) => v < left_[0] * 10 ** (dB / 10)) / rate;
    const measured = (when(-25) - when(-5)) * 3;
    const wanted = Math.max(0.1, reverbTime(size, 0.24));
    expect(Math.abs(measured / wanted - 1)).toBeLessThan(0.2);
    for (const side of [left, right]) expect(energy(side)).toBeCloseTo(1, 2);
  });

  it('bounces ever faster and weaker', () => {
    const hops = rattle(0.1, 0.6, 5);
    for (let k = 2; k < 5; k++) {
      expect(hops[k].at - hops[k - 1].at).toBeLessThan(hops[k - 1].at - hops[k - 2].at);
      expect(hops[k].strength).toBeLessThan(hops[k - 1].strength);
    }
  });

  it('has no steps between soft and hard', () => {
    let before = touch(0);
    for (let v = 0; v <= HARD_HIT * 1.1; v += HARD_HIT / 1000) {
      const now = touch(v);
      for (const key of Object.keys(now)) expect(Math.abs(now[key] - before[key])).toBeLessThan(0.02);
      before = now;
    }
  });

  it('is the same grit for the same seed', () => {
    expect(rubble({ rate, seed: 5 })).toEqual(rubble({ rate, seed: 5 }));
  });
});

describe('slicing', () => {
  it('sings its note, gets sharper on the way and does not start with a blow', () => {
    for (const freq of [392, 880, 1760]) {
      const x = slice({ rate, freq, seconds: 0.2 });
      const cut = 0.2 * rate;
      expect(amount(x, freq, 0, cut)).toBeGreaterThan(8 * amount(x, freq * 1.12, 0, cut)); // the note, not its neighbour
      const high = (from, to) => amount(x, freq * 4, from, to) / amount(x, freq, from, to);
      expect(high(cut / 2, cut)).toBeGreaterThan(2 * high(0, cut / 2));
      expect(peakOf(x.subarray(0, 48))).toBeLessThan(0.2 * peakOf(x));
      expect(peakOf(x)).toBeLessThan(2);
    }
  });

  it('replaces the thud, with another note of the scale every time', () => {
    const random = rng(1);
    const seen = new Set();
    let before = 0;
    for (let i = 0; i < 200; i++) {
      const voices = voicesFor({ type: 'brick', kind: 'r', i: 3, at: 0, speed: 300, w: 50, hit: { vx: 300, vy: 50 }, sliced: true }, { settings: { ...defaultSettings(), detune: 0 }, random, harmony: keyOf(3) });
      expect(voices).toHaveLength(1);
      const [freq] = voices[0].notes;
      expect(freq).not.toBeCloseTo(before);
      const root = rootOf(keyOf(3));
      expect(Math.abs(cents(freq, note('minorFive', nearest('minorFive', freq, root), root)))).toBeLessThan(0.01);
      seen.add(Math.round(freq));
      before = freq;
    }
    expect(seen.size).toBe(11);
  });
});

describe('tuning', () => {
  it.each(Object.keys(SCALES))('%s rises, repeats at the octave and snaps', (scale) => {
    const size = SCALES[scale].ratios.length;
    for (let s = -size; s < 2 * size; s++) {
      expect(note(scale, s + 1)).toBeGreaterThan(note(scale, s));
      expect(note(scale, s + size)).toBeCloseTo(2 * note(scale, s));
      expect(nearest(scale, note(scale, s) * 1.01)).toBe(s);
    }
  });
  it('walks a slide up or down in scale notes', () => {
    const c = note('dorian', 0);
    expect(stairs('dorian', c, 2 * c)).toHaveLength(8);
    expect(stairs('minorFive', 2 * c, c)).toEqual([5, 4, 3, 2, 1, 0].map((s) => note('minorFive', s)));
  });
  it('fits the pentatonic scale inside Dorian', () => {
    for (let s = 0; s < 5; s++) {
      const f = note('minorFive', s);
      expect(Math.abs(cents(note('dorian', nearest('dorian', f)), f))).toBeLessThan(0.01);
    }
  });
  it.each(Object.keys(SCALES))('keeps the 8 brick colours apart in %s at full detune', (scale) => {
    for (let s = 0; s < 7; s++) {
      // Worst luck: the lower note as sharp and the upper as flat as they get.
      const low = note(scale, s) * detune(s, 40, () => 1);
      const high = note(scale, s + 1) * detune(s + 1, 40, () => 0);
      expect(cents(high, low)).toBeGreaterThan(25);
    }
  });
});

describe('visitors', () => {
  const families = [...FAMILIES, 'rocks']; // 'rocks' is the fallback voice
  const run = (family, extra = {}, event = {}) =>
    voicesFor({ type: 'rock', speed: 300, size: 2, stack: 1, family, ...event }, { settings: { ...defaultSettings(), detune: 0, ...extra }, random: rng(4) });

  it.each(families)('%s sing a long run upwards, with echo', (family) => {
    const notes = run(family).filter((v) => v.echo);
    expect(notes.length).toBeGreaterThanOrEqual(12);
    expect(Math.max(...notes.map((v) => v.delay))).toBeGreaterThan(1);
    for (const v of run(family, { chirps: 0 })) expect(v.make(rate).every(Number.isFinite)).toBe(true);
    expect(run(family, { chirps: 0 }).filter((v) => v.echo).length).toBeGreaterThan(3);
    expect(run(family).length).toBeLessThanOrEqual(24);
  });

  it('play only pentatonic notes, each higher than the last', () => {
    const notes = run('flowers', { scale: 'pentatonic' }).filter((v) => v.echo).sort((a, b) => a.delay - b.delay);
    const wanted = [0, 1, 2, 3].map((k) => note('minorFive', 2 + k)); // size 2 starts two steps up
    wanted.forEach((freq, k) => {
      const x = notes[k].make(rate);
      expect(amount(x, freq, 0, 24000)).toBeGreaterThan(5 * amount(x, freq * 2 ** (1 / 12), 0, 24000));
    });
  });
});

describe('the key', () => {
  /** Distance in cents to the closest note of a scale. */
  const off = (scale, f, root) => Math.abs(cents(f, note(scale, nearest(scale, f, root), root)));
  const notesOf = (type, scale, harmony = keyOf(0)) => [0, 0.4, 2].flatMap((v) => ['r', 'k', '#', '*'].flatMap((kind) => FAMILIES.flatMap((family) =>
    voicesFor({ type, speed: v * HARD_HIT, kind, family, i: 7, at: 0.2, size: 1, stack: 4, count: 6 }, { settings: { ...defaultSettings(), detune: 0, scale }, random: rng(2), harmony })
      .flatMap((voice) => voice.notes))));

  it.each(EVENTS)('holds for %s, in every key and mode', (type) => {
    for (const mode of Object.keys(MODES)) {
      for (const root of [0, 5, 11]) {
        for (const scale of Object.keys(RULES)) {
          const worst = Math.max(...notesOf(type, scale, { root, mode }).map((f) => off(RULES[scale](mode).pass, f, rootOf({ root }))));
          expect(worst).toBeLessThan(1);
        }
      }
    }
  });

  it('is mostly pentatonic, with some Dorian', () => {
    const run = notesOf('rock', 'mixed');
    const share = run.filter((f) => off('minorFive', f) > 1).length / run.length;
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThan(0.3);
  });

  it('holds for the overtones of every pentatonic note too', () => {
    for (const { modes } of Object.values(MATERIALS))
      for (const { ratio } of modes)
        for (let s = 0; s < 5; s++) expect(off('dorian', note('minorFive', s) * ratio)).toBeLessThan(5);
  });
});

describe('every event', () => {
  const extremes = {
    defaults: {},
    low: { ring: 30, hardness: 30, body: 0, chirps: 0, detune: 0 },
    high: { ring: 300, hardness: 300, body: 150, chirps: 150, detune: 40, material: 'glass' },
  };
  const cases = Object.keys(extremes).flatMap((name) => EVENTS.map((type) => [type, name]));
  it.each(cases)('%s is clean with %s settings', (type, name) => {
    const settings = { ...defaultSettings(), ...extremes[name] };
    for (const speed of [0, 0.4 * HARD_HIT, 2 * HARD_HIT]) {
      for (const kind of type === 'brick' ? ['r', 'k', '#', '*'] : ['g']) {
        const event = { type, speed, kind, i: 13, at: 0, size: 2, count: 6 };
        const voices = voicesFor(event, { settings, level: 1, random: rng(9) });
        expect(voices.length).toBeGreaterThan(0);
        expect(voices.length).toBeLessThanOrEqual(24);
        for (const { make, level, delay } of voices) {
          const x = make(rate);
          expect(Number.isFinite(energy(x)) && Number.isFinite(level + delay)).toBe(true);
          expect(peakOf(x)).toBeLessThan(6);
          expect(Math.abs(x.at(-1))).toBeLessThan(1e-3);
        }
      }
    }
  }, 30_000);
});
