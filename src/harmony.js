// KEY, MODE AND CHORD. One small object, { root, mode }, says which notes belong. The
// music and every sound effect of a level share it, so they always fit together.
// `root` counts semitones above C: 0 is C, 7 is G.
//
// Every level begins in Dorian. A power up lifts it into another key and mode, and your
// own music can be in any of them.

/**
 * MODES
 * All seven-note modes share one pattern of steps, 2 2 1 2 2 2 1, started from a
 * different place. `sharps` is how many sharps a mode has on C (flats, if below zero).
 * `five` is the pentatonic inside it: the notes that never rub against each other.
 */
export const MODES = {
  lydian: { steps: [0, 2, 4, 6, 7, 9, 11], sharps: 1, five: 'majorFive' }, // floating
  ionian: { steps: [0, 2, 4, 5, 7, 9, 11], sharps: 0, five: 'majorFive' }, // plain major
  mixolydian: { steps: [0, 2, 4, 5, 7, 9, 10], sharps: -1, five: 'majorFive' }, // easygoing
  dorian: { steps: [0, 2, 3, 5, 7, 9, 10], sharps: -2, five: 'minorFive' }, // cool
  aeolian: { steps: [0, 2, 3, 5, 7, 8, 10], sharps: -3, five: 'minorFive' }, // plain minor
};
export const FIVES = { minorFive: [0, 3, 5, 7, 10], majorFive: [0, 2, 4, 7, 9] };

const mod = (a, n) => ((a % n) + n) % n;

/**
 * A KEY FOR EVERY LEVEL, round the CIRCLE OF FIFTHS
 * Going up a fifth is 7 semitones, and past 12 it starts over: root = 7 · level mod 12.
 * That gives C G D A E B F# C# G# D# A# F. Each differs from the one before in a single note, so
 * a new level sounds new but not strange. 7 and 12 share no factor, so all
 * twelve levels differ before it comes back to C.
 */
export const keyOf = (level) => ({ root: mod(7 * level, 12), mode: 'dorian' });

/**
 * A POWER UP LIFTS EVERYTHING into another key and mode
 * On the circle of fifths a step clockwise adds a sharp, which the ear takes as
 * brighter. The place of a key is 7 · root + the sharps of its mode, on a clock of 12.
 * Picks one 1 to 3 places further round: that many notes of the scale go up, the others
 * stay, so it is a clear lift but never out of the blue. Root and mode both change.
 */
export const place = ({ root, mode }) => mod(7 * root + MODES[mode].sharps, 12);
export function lift(from, random = Math.random) {
  const choices = Array.from({ length: 12 }, (_, root) => Object.keys(MODES).map((mode) => ({ root, mode }))).flat()
    .filter((to) => {
      const up = mod(place(to) - place(from), 12);
      return up >= 1 && up <= 3 && to.root !== from.root && to.mode !== from.mode;
    });
  return choices[Math.floor(random() * choices.length)];
}

/**
 * CHORDS: every other note of the scale, starting from any of them. Step 1 of the mode
 * gives chord I, and so on.
 */
export function chordOn(mode, degree) {
  const { steps } = MODES[mode];
  return [0, 2, 4, 6].map((k) => steps[(degree + k) % 7] + 12 * Math.floor((degree + k) / 7));
}
/**
 * A chord stays the same chord in any octave. So fold every note into the octave from
 * `low` up, with a remainder: then it sits in the same comfortable place in every key.
 */
export const fold = (note, low) => low + mod(note - low, 12);

/**
 * RANDOM STACKS that still sound good
 * Take four different notes of the mode at random. The one thing that grates is two of
 * them a semitone apart, in any octave, so a draw with such a pair is thrown away and
 * drawn again (REJECTION SAMPLING: every good stack stays equally likely).
 */
export function drawNotes({ root, mode }, random = Math.random) {
  const { steps } = MODES[mode];
  for (;;) {
    const left = [...steps];
    const four = Array.from({ length: 4 }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
    const rubs = four.some((a) => four.some((b) => mod(a - b, 12) === 1));
    if (!rubs) return four.map((s) => s + root);
  }
}

/** The notes of a mode from `low` up to `high`. */
export function scaleNotes({ root, mode }, low, high) {
  const { steps } = MODES[mode];
  return Array.from({ length: high - low + 1 }, (_, k) => low + k).filter((n) => steps.includes(mod(n - root, 12)));
}

/**
 * INVERSIONS: the same chord, standing on another of its notes
 * Take the lowest note and put it an octave up, and the next one becomes the bass:
 *     C Eb G Bb  ->  Eb G Bb C  ->  G Bb C Eb  ->  Bb C Eb G  ->  C Eb G Bb, all higher
 * So after `turns` turns, note number k of a chord of n has been lifted
 *     floor((turns + n - 1 - k) / n)
 * times. Only one note moves per turn, which is why it sounds so smooth.
 */
export const invert = (chord, turns) =>
  chord.map((note, k) => note + 12 * Math.floor((turns + chord.length - 1 - k) / chord.length));

/** "G minor" or "Eb lydian" in a file name. */
export function readKey(name, otherwise = keyOf(0)) {
  const found = /(?:^|[ _-])([A-G])([b#]?)[ _-]?(major|minor|ionian|dorian|lydian|mixolydian|aeolian)/i.exec(name);
  if (!found) return otherwise;
  const root = mod({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[found[1].toUpperCase()] + { b: -1, '#': 1, '': 0 }[found[2].toLowerCase()], 12);
  const mode = found[3].toLowerCase();
  return { root, mode: { major: 'ionian', minor: 'aeolian' }[mode] ?? mode };
}
