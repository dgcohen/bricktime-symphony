// THE CONDUCTOR. Decides what a hit adds to the music. music.js plays it.
//
// Nothing happens by itself: there is no beat, only a still chord, until the ball hits
// something. The player makes the rhythm. Every brick that breaks also turns the chord
// over: a new random stack of notes from the scale, and then it hangs still again.
// Only with a finished piece of music (see music.js) is there a beat to follow, and
// then hits wait for its next sixteenth.
import { chordOn, drawNotes, fold, invert, keyOf, scaleNotes } from './harmony.js';

const TURNS = 5; // how far up the inversions climb before they come back down

// Who plays the notes of a hit. No two hits in a row sound alike.
export const TIMBRES = ['string', 'marimba', 'glass', 'muted', 'fm', 'chime'];
// Percussion that joins in on top of a hit's own drum.
const EXTRAS = ['shaker', 'hat', 'block', 'tom', 'bell', 'open'];

/**
 * EVEN RHYTHMS   (Bjorklund, after Euclid)
 * Spread k notes over n places as evenly as whole numbers allow: place i gets a note
 * whenever floor(i k / n) moves up by one. 3 over 8 gives x..x..x. which is the Cuban
 * tresillo. Used for the starter pieces.
 */
export const spread = (k, n) => Array.from({ length: n }, (_, i) => i === 0 || Math.floor((i * k) / n) > Math.floor(((i - 1) * k) / n));

export class Conductor {
  /**
   * @param {{ harmony?: object, beat?: number | null, begin?: number }} o
   *   beat: seconds per beat of a finished piece that began at `begin`, if there is one
   */
  constructor({ harmony = keyOf(0), beat = null, begin = 0, random = Math.random } = {}) {
    this.random = random;
    this.step = 0; // how many times the chord has been turned over
    this.beat = beat;
    this.begin = begin;
    this.retune(harmony);
    this.climb = 0;
    this.turn = 0;
    this.last = new Map(); // when each drum was last struck
  }

  /**
   * QUANTISE: move a moment to the next line of a grid
   *     line k = begin + k · gap,   k = ceil((time - begin) / gap)
   * Just missed a line, by up to 15 ms? Then it counts as on it. Without a beat there
   * is no grid, and everything sounds at once.
   */
  quantise(time, parts = 32) {
    if (!this.beat) return time;
    const gap = (this.beat * 4) / parts;
    return Math.max(time, this.begin + Math.ceil((time - 0.015 - this.begin) / gap) * gap);
  }

  /** A new key and mode, and a stack of notes from it. */
  retune(harmony) {
    this.harmony = harmony;
    this.low = fold(harmony.root + chordOn(harmony.mode, 0)[0], 33);
    return this.newStack();
  }

  /**
   * THE HELD TONES: five notes piled up at random, each a small instrument of its own.
   *   overtones  a string's are 2, 3, 4 ... times its pitch. Here every note gets three
   *              of its own instead, drawn from the scale one to three octaves up, as a
   *              bell maker might tune a bell
   *   resonance  a peak that makes the overtones near it ring out: also on a note of the
   *              scale, sometimes blunt, sometimes sharp
   */
  newStack() {
    const { random, harmony } = this;
    const between = (a, b) => a + (b - a) * random();
    const four = drawNotes(harmony, random);
    // Spread them out: each one goes in the first octave above the one before, and at
    // least a third away, or it gets muddy down there. The fifth doubles one higher up.
    const notes = [];
    for (const note of four) notes.push(fold(note, notes.length ? notes.at(-1) + 3 : 43));
    notes.push(fold(four[Math.floor(random() * 4)], notes.at(-1) + 5));
    // Too high? Down by octaves, but not onto a note that is there already.
    const inReach = [];
    for (const n of notes) {
      const down = n > 76 ? fold(n, 60) : n;
      inReach.push(inReach.includes(down) ? down + 12 : down);
    }

    this.stack = inReach.map((note, k) => {
      const scale = scaleNotes(harmony, note + 12, Math.min(note + 36, 100));
      const pick = () => scale.splice(Math.floor(random() * scale.length), 1)[0];
      return {
        note,
        loud: k ? between(0.5, 0.9) : 1,
        overtones: [0, 1, 2].map(() => ({ note: pick(), loud: between(0.12, 0.5) })),
        peak: pick(),
        sharp: between(3, 16), // in decibels
      };
    });

    // The notes that hits play come from the same four, one inversion further each time:
    // up to the top and down again, a TRIANGLE WAVE of the number of steps.
    this.home = four.map((n) => fold(n, 53)).sort((a, b) => a - b);
    const turns = TURNS - Math.abs((this.step % (2 * TURNS)) - TURNS);
    this.chord = invert(this.home, turns).sort((a, b) => a - b);
    return { stack: this.stack };
  }

  /** Something other than last time. */
  another(list, name) {
    const others = list.filter((x) => x !== this[name]);
    this[name] = others[Math.floor(this.random() * others.length)];
    return this[name];
  }

  turnOver() {
    this.step += 1;
    return this.newStack();
  }

  /** The notes for one hit: { at, kind, note?, loud, long?, variant? }[] */
  hit(event, time) {
    if (event.sliced) return []; // cut, not struck: no drum, and the chord stays as it is
    if (event.speed === undefined && !['super', 'cleared', 'toppled'].includes(event.type)) return []; // nothing was touched
    const at = this.quantise(time, 16);
    const { low } = this;
    const notes = [];
    // Only a brick that breaks moves the harmony. All other hits play in the chord as it is.
    if (event.type === 'brick' && !this.beat) notes.push({ at, kind: 'held', ...this.turnOver() });
    const timbre = this.another(TIMBRES, 'timbre');
    const { chord } = this;
    const drum = (kind, loud, note, late = 0) => {
      const when = at + late;
      if (Math.abs(when - (this.last.get(kind) ?? -1)) < 0.03) return; // twice at once is only louder
      this.last.set(kind, when);
      this.turn += 1; // three variants of each drum take turns
      notes.push({ at: when, kind, loud, note, variant: this.turn % 3 });
    };
    // Over someone's own piece the chords are theirs, so hits add nothing but drums.
    const play = (kind, note, loud, late = 0) => {
      if (!this.beat) notes.push({ at: at + late, kind, note, loud, long: 0.25 });
    };
    const strum = (loud) => [...chord, chord[0] + 12].forEach((note, k) => play(timbre, note + 12, loud, k * 0.014));

    switch (event.type) {
      case 'paddle':
        drum('kick', 0.95, low);
        play('bass', low, 0.9);
        break;
      case 'wall':
        drum('block', 0.4, chord[event.i === 2 ? 3 : 1] + 12);
        break;
      case 'steel':
        drum('bell', 0.4, chord[2] + 12);
        drum('hat', 0.4);
        break;
      case 'crack':
        drum('tom', 0.7, chord[0] - 12);
        drum('shaker', 0.4);
        break;
      case 'brick': {
        // Brick after brick climbs the chord; every fourth one strums it whole.
        this.climb += 1;
        const k = this.climb % 4;
        if (k % 2) drum('snare', 0.65, low + 24);
        else drum('tom', 0.65, chord[k] - 12);
        if (k === 3) strum(0.42);
        else play(timbre, chord[k] + 12, 0.6);
        break;
      }
      case 'boss':
      case 'felled':
        drum('kick', 1, low);
        drum('crash', event.type === 'felled' ? 0.7 : 0.4);
        play('bass', low, 0.95);
        break;
      case 'super':
        strum(0.5); // the first chord of the new key
        drum('crash', 0.5);
        break;
      case 'cleared':
        drum('crash', 0.5);
        break;
      case 'toppled':
        [3, 2, 1, 0].forEach((k, j) => drum('tom', 0.7, chord[k] - 12, j * (this.beat ?? 0.44) / 4));
        break;
      default:
    }

    // MORE PERCUSSION on top: one with the hit, and after a firm hit an answer or two,
    // each softer, like something set rattling. Never the drum that just played.
    const own = new Set(notes.map((n) => n.kind));
    const free = EXTRAS.filter((kind) => !own.has(kind));
    const force = Math.min(1, (event.speed ?? 400) / 500);
    const count = 1 + (this.random() < force * 0.7);
    const gap = (this.beat ?? 0.44) / 4;
    for (let k = 0; k < count; k++) {
      const [kind] = free.splice(Math.floor(this.random() * free.length), 1);
      const pitch = chord[Math.floor(this.random() * 4)];
      drum(kind, (0.3 + 0.35 * force) * 0.7 ** k, kind === 'tom' ? pitch - 12 : pitch + 12, k * gap);
    }
    return notes;
  }
}
