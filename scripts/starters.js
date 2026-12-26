// STARTER PIECES: writes starters/level-1.mid to level-12.mid, simple loops to open in a
// music program and build on. The game does not play them until you copy one, or your
// own version of it, to src/music.
//
//   npm run starters            writes only the files that are missing
//   npm run starters -- --all   writes all twelve again, over yours too
//
// Each is in Dorian, in the key of its level, as the sound effects are. They are written
// in C and then moved.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { spread } from '../src/conductor.js';
import { keyOf } from '../src/harmony.js';
import { rng } from '../src/math.js';
import { writeMidi } from '../src/midi.js';

const C3 = 48;
const PENTATONIC = [0, 3, 5, 7, 10]; // C Eb F G Bb: these can be held
const PASSING = { 2: 1, 9: 1 }; // D and A: these only pass by

/** Step number of the pentatonic scale to MIDI note; 5 steps are an octave. */
const pent = (step) => C3 + PENTATONIC[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5);

// `roots`: the bass note of each bar, as steps: 0 C, 1 Eb, 2 F, 3 G, 4 Bb. The
// first is home. `pulses`: how many of the 16 sixteenths the arpeggio plays.
export const LEVELS = [
  { tempo: 92, roots: [0, 0, 2, 4], pulses: 7 },
  { tempo: 100, roots: [0, 1, 4, 2], pulses: 9 },
  { tempo: 104, roots: [0, 2, 1, 2], pulses: 10 },
  { tempo: 88, roots: [0, 1, 4, 0], pulses: 6 },
  { tempo: 112, roots: [0, 4, 1, 2], pulses: 11 },
  { tempo: 84, roots: [0, 2, 1, 3], pulses: 5 },
  { tempo: 120, roots: [0, 3, 0, 4], pulses: 11 },
  { tempo: 108, roots: [0, 2, 1, 4], pulses: 9 },
  { tempo: 96, roots: [0, 4, 2, 1], pulses: 7 },
  { tempo: 116, roots: [0, 1, 2, 4], pulses: 10 },
  { tempo: 90, roots: [0, 3, 1, 4], pulses: 6 },
  { tempo: 124, roots: [0, 2, 4, 1], pulses: 11 },
];

const NAMES = ['C', 'G', 'D', 'A', 'E', 'B', 'F sharp', 'C sharp', 'G sharp', 'D sharp', 'A sharp', 'F'];

/** @param {number} seed the level, counted from 1 */
export function compose({ tempo, roots, pulses }, seed) {
  const { root } = keyOf(seed - 1);
  const move = root > 6 ? root - 12 : root; // the shorter way, up or down
  const random = rng(seed * 101 + 7);
  const bass = [];
  const pads = [];
  const melody = [];
  const arpeggio = [];
  const rhythm = spread(pulses, 16);

  // One phrase of the melody, 4 bars: a RANDOM WALK. Each note is a small step from
  // the last, because tunes mostly move to a neighbour. Long steps are rare.
  const phrase = () => {
    const notes = [];
    let step = roots[0] + 5;
    for (let beat = 0; beat < 15;) {
      const long = [0.5, 0.5, 1, 1, 1.5, 2][Math.floor(random() * 6)];
      if (random() < 0.72) notes.push({ beat, long, step });
      const move = Math.round((random() + random() + random() - 1.5) * 3); // mostly -1, 0 or 1
      step = Math.min(12, Math.max(4, step + move));
      beat += long;
    }
    return notes;
  };
  const first = phrase();
  const second = phrase();
  // A A B A: a tune needs repeats to be one, and one change to be missed.
  [first, first, second, first].forEach((notes, part) => {
    notes.forEach(({ beat, long, step }, k) => {
      const at = part * 16 + beat;
      const note = pent(step);
      melody.push({ beat: at, long: long * 0.9, note, loud: 0.55 + 0.2 * random() });
      // Colour: where the next note is across a wide gap, slip D or A in between.
      const next = notes[k + 1];
      const between = next && pent(Math.max(step, next.step)) - 1;
      if (next && Math.abs(next.step - step) === 1 && PASSING[between % 12] && next.beat - beat >= 1) {
        melody.at(-1).long = long - 0.5;
        melody.push({ beat: part * 16 + next.beat - 0.5, long: 0.4, note: between, loud: 0.42 });
      }
    });
  });

  for (let bar = 0; bar < 16; bar++) {
    const root = roots[bar % 4];
    const at = bar * 4;
    const low = pent(root) - 12;
    bass.push({ beat: at, long: 1.6, note: low, loud: 0.75 }, { beat: at + 2.5, long: 1, note: low, loud: 0.55 });
    // Every other note of the pentatonic: open chords of fourths and fifths.
    for (const step of [0, 2, 4]) pads.push({ beat: at, long: 3.9, note: pent(root + step), loud: 0.5 });
    if (bar < 4) continue; // let it build
    let n = 0;
    rhythm.forEach((on, i) => {
      if (!on) return;
      const climb = [0, 2, 4, 5, 7, 5, 4, 2][n++ % 8];
      arpeggio.push({ beat: at + i / 4, long: 0.22, note: pent(root + 5 + climb), loud: i % 4 ? 0.4 : 0.55 });
    });
  }
  // The channel decides the instrument: see PATCHES in src/music.js.
  for (const part of [bass, pads, melody, arpeggio]) for (const n of part) n.note += move;
  return {
    tempo,
    root,
    tracks: [
      { name: 'Bass', channel: 1, notes: bass }, { name: 'Pads', channel: 2, notes: pads },
      { name: 'Melody', channel: 3, notes: melody }, { name: 'Arpeggio', channel: 4, notes: arpeggio },
    ],
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const folder = new URL('../starters/', import.meta.url);
  mkdirSync(folder, { recursive: true });
  LEVELS.forEach((level, k) => {
    const file = new URL(`level-${k + 1}.mid`, folder);
    const skip = existsSync(file) && !process.argv.includes('--all');
    if (!skip) writeFileSync(file, writeMidi(compose(level, k + 1)));
    console.log(`level-${k + 1}.mid  ${NAMES[k]} Dorian, ${level.tempo} bpm${skip ? '  (kept yours)' : ''}`);
  });
}
