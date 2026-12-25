// KEEPING EVERYTHING IN KEY, and only just in tune.
import { FIVES, MODES } from './harmony.js';
import { golden, semitone } from './math.js';

/**
 * LAND ON FIVE, MOVE THROUGH SEVEN. In C Dorian:
 *
 *     semitone     0  1  2  3  4  5  6  7  8  9 10 11
 *     pentatonic   C        Eb    F     G       Bb       landing notes
 *     the mode        D                    A             passing notes
 *
 * The pentatonic scale has no two notes a semitone apart, so any of its notes can
 * ring over any others. It leaves two gaps of three semitones, and the mode's two
 * extra notes fill exactly those. So the rule is: sounds LAND on the pentatonic and
 * MOVE through the mode. The extra notes add colour in passing. Every level has its
 * own key: see harmony.js.
 *
 * As frequency ratios, n semitones up is 2^(n/12). `chord` lists scale steps that
 * sound good stacked together.
 */
const equal = (steps) => steps.map((n) => 2 ** (n / 12));
export const SCALES = {
  minorFive: { ratios: equal(FIVES.minorFive), chord: [0, 3, 5, 6, 8] }, // C G C Eb G
  majorFive: { ratios: equal(FIVES.majorFive), chord: [0, 3, 5, 7, 8] }, // C G C E G
  ...Object.fromEntries(Object.entries(MODES).map(([name, { steps }]) => [name, { ratios: equal(steps), chord: [0, 4, 7, 9, 11] }])),
};

/** What the Scale setting means: which notes to land on, and which to pass. */
export const RULES = {
  mixed: (mode) => ({ land: MODES[mode].five, pass: mode }),
  pentatonic: (mode) => ({ land: MODES[mode].five, pass: MODES[mode].five }),
  dorian: (mode) => ({ land: mode, pass: mode }), // the whole mode; the name is from when there was only one
};

/** The root as a frequency near middle C, never more than half an octave away. */
export const rootOf = ({ root }) => semitone((root > 6 ? root - 12 : root) - 9);
const C = rootOf({ root: 0 });

/** Frequency of a scale step. Going past the end carries on an octave higher. */
export function note(scale, step, root = C) {
  const { ratios } = SCALES[scale];
  const size = ratios.length;
  return root * ratios[((step % size) + size) % size] * 2 ** Math.floor(step / size);
}

/**
 * SNAP TO THE SCALE
 * We hear ratios, not differences: 100 -> 200 Hz is the same leap as 400 -> 800.
 * So distance between pitches is |log2(f / g)|, in octaves.
 */
export function nearest(scale, freq, root = C) {
  const { ratios } = SCALES[scale];
  const start = Math.floor(Math.log2(freq / note(scale, 0, root))) * ratios.length;
  let best = start;
  const off = (step) => Math.abs(Math.log2(freq / note(scale, step, root)));
  for (let s = start; s <= start + ratios.length; s++) if (off(s) < off(best)) best = s;
  return best;
}

/**
 * STAIRS, NOT SLIDES
 * A smooth slide passes through every pitch, and most of those are in no key. So
 * walk the scale instead: every note of it from one frequency to the other.
 */
export function stairs(scale, from, to, root = C) {
  const a = nearest(scale, from, root);
  const b = nearest(scale, to, root);
  const way = Math.sign(b - a);
  return Array.from({ length: Math.abs(b - a) + 1 }, (_, k) => note(scale, a + way * k, root));
}

/**
 * HUMAN TUNING   factor = 2^(cents / 1200)
 * A cent is 1/100 of a semitone. 60% of the error belongs to the note itself, as
 * on an old piano, so it stays recognisable; 40% is new each time it is played.
 */
export function detune(step, cents, random = Math.random) {
  const fixed = golden(Math.abs(step) * 7 + 3) * 2 - 1;
  const loose = random() * 2 - 1;
  return 2 ** ((cents * (0.6 * fixed + 0.4 * loose)) / 1200);
}
