import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS, compose } from '../scripts/starters.js';
import { rng } from '../src/math.js';
import { Conductor, TIMBRES, spread } from '../src/conductor.js';
import { DRUMS } from '../src/drums.js';
import { MODES, invert, keyOf, lift, readKey } from '../src/harmony.js';
import { LEVELS as BOARDS } from '../src/levels.js';
import { readMidi, toSevens, writeMidi } from '../src/midi.js';
import { fileFor, readTempo } from '../src/music.js';

describe('MIDI files', () => {
  it('counts in base 128', () => {
    expect(toSevens(0)).toEqual([0]);
    expect(toSevens(127)).toEqual([127]);
    expect(toSevens(200)).toEqual([0x81, 0x48]);
    expect(toSevens(0x0fffffff)).toEqual([0xff, 0xff, 0xff, 0x7f]);
  });

  it('reads back what it wrote', () => {
    const notes = [{ beat: 0, long: 1, note: 60, loud: 1 }, { beat: 1, long: 0.5, note: 60, loud: 0.5 }, { beat: 5, long: 1, note: 67, loud: 1 }];
    const score = readMidi(writeMidi({ tempo: 60, tracks: [{ name: 'x', channel: 3, notes }] }));
    expect(score.notes.map((n) => [n.at, n.long, n.note, n.channel])).toEqual([[0, 1, 60, 3], [1, 0.5, 60, 3], [5, 1, 67, 3]]);
    expect(score.seconds).toBe(8); // two whole bars
    expect(score.beat).toBe(1);
  });

  it('reads files from other programs: one track, shorthand, tempo changes', () => {
    const track = [
      0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, // 0.5 s a beat
      0, 0xc0, 5, // a program change, ignored
      0, 0x90, 60, 100, 96, 60, 0, // on, then off as "on with no force", in shorthand
      0, 0xff, 0x51, 3, 0x0f, 0x42, 0x40, // 1 s a beat
      0, 0xf0, 2, 1, 0xf7, // one brand's own message, ignored
      0, 0x90, 64, 100, 96, 0x80, 64, 0,
      0, 0xff, 0x2f, 0,
    ];
    const file = Uint8Array.from([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 77, 84, 114, 107, 0, 0, 0, track.length, ...track]);
    const { notes, seconds } = readMidi(file);
    expect(notes.map((n) => [n.at, n.long])).toEqual([[0, 0.5], [0.5, 1]]);
    expect(seconds).toBe(3.5); // four beats: one fast, three slow
    expect(() => readMidi(new Uint8Array(20))).toThrow('not a MIDI file');
  });
});

describe('the starters', () => {
  it('has a readable file for every level', () => {
    expect(LEVELS).toHaveLength(BOARDS.length);
    const folder = new URL('../starters/', import.meta.url);
    const files = readdirSync(folder).filter((f) => /\.midi?$/.test(f));
    for (const f of files) expect(readMidi(readFileSync(new URL(f, folder))).notes.length).toBeGreaterThan(0);
  });

  it.each(LEVELS.map((l, k) => [k + 1, l]))('for level %i keeps to the key and holds only pentatonic notes', (k, level) => {
    const { notes, seconds } = readMidi(writeMidi(compose(level, k)));
    expect(seconds).toBeCloseTo((64 * 60) / level.tempo, 2);
    for (const { note, long } of notes) {
      const step = (note - keyOf(k - 1).root + 120) % 12;
      expect(MODES.dorian.steps).toContain(step);
      if ([2, 9].includes(step)) expect(long * (level.tempo / 60)).toBeLessThan(0.5);
      expect(note).toBeGreaterThan(28);
      expect(note).toBeLessThan(100);
    }
  });

  it('spreads notes evenly', () => {
    const draw = (k, n) => spread(k, n).map((on) => (on ? 'x' : '.')).join('');
    for (let k = 1; k <= 16; k++) expect(spread(k, 16).filter(Boolean)).toHaveLength(k);
    expect(draw(4, 16)).toBe('x...x...x...x...');
  });
});

describe('finding files', () => {
  it('prefers audio, then MIDI, then the file for all levels', () => {
    const files = { './music/level-1.mid': 'a', './music/level-1.mp3': 'b', './music/level-2.mid': 'c', './music/all.ogg': 'd' };
    expect([0, 1, 2].map((l) => fileFor(l, files)[1])).toEqual(['b', 'c', 'd']);
    expect(fileFor(0, { './music/level-1 120bpm G minor.mp3': 'y' })[1]).toBe('y');
    expect(fileFor(9, {})).toBeUndefined();
    expect(fileFor(0, { './music/level-10.mid': 'x' })).toBeUndefined();
  });
});

describe('keys', () => {
  it('gives every level its own Dorian, one note away from the last', () => {
    const roots = BOARDS.map((_, k) => keyOf(k).root);
    expect(roots).toEqual([0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5]);
    const notes = (k) => MODES.dorian.steps.map((s) => (s + roots[k]) % 12);
    for (let k = 1; k < roots.length; k++) {
      expect(keyOf(k).mode).toBe('dorian');
      expect(notes(k).filter((n) => !notes(k - 1).includes(n))).toHaveLength(1);
    }
  });

  it('lifts to a new root and mode that raises one to three notes', () => {
    const random = rng(8);
    const notes = ({ root, mode }) => MODES[mode].steps.map((s) => (s + root) % 12);
    const seen = new Set();
    let at = keyOf(0);
    for (let i = 0; i < 300; i++) {
      const to = lift(at, random);
      expect(to.root).not.toBe(at.root);
      expect(to.mode).not.toBe(at.mode);
      const fresh = notes(to).filter((n) => !notes(at).includes(n));
      expect(fresh.length).toBeGreaterThanOrEqual(1);
      expect(fresh.length).toBeLessThanOrEqual(3);
      for (const n of fresh) expect(notes(at)).toContain((n + 11) % 12); // up by a semitone
      seen.add(to.root + to.mode);
      at = to;
    }
    expect(seen.size).toBeGreaterThan(40); // of 60
  });

  it('reads tempo and key from a file name', () => {
    expect(readTempo('level-3 120bpm G minor.mp3')).toBe(120);
    expect(readTempo('level-3.mp3')).toBeNull();
    expect(readKey('level-3 120bpm G minor.mp3')).toEqual({ root: 7, mode: 'aeolian' });
    expect(readKey('all Eb lydian.ogg')).toEqual({ root: 3, mode: 'lydian' });
    expect(readKey('all_F#-dorian.ogg')).toEqual({ root: 6, mode: 'dorian' });
    expect(readKey('level-3.mp3', keyOf(2))).toEqual(keyOf(2));
  });
});

describe('the conductor', () => {
  const EVENTS = ['paddle', 'wall', 'brick', 'brick', 'crack', 'steel', 'rock', 'toppled', 'super', 'cleared', 'lost'];

  it('answers hits at once, always in the key of the level', () => {
    for (let level = 0; level < 8; level++) {
      const lead = new Conductor({ harmony: keyOf(level) });
      const steps = MODES.dorian.steps.map((s) => (s + keyOf(level).root) % 12);
      for (let t = 1; t < 60; t += 0.37) {
        const type = EVENTS[Math.round(t * 7) % EVENTS.length];
        const notes = lead.hit({ type, i: 1, speed: type === 'lost' ? undefined : 300 }, t);
        if (type !== 'lost') expect(Math.min(...notes.map((n) => n.at))).toBe(t);
        for (const n of notes) if (n.note !== undefined) expect(steps).toContain(n.note % 12);
      }
    }
  });

  it('piles up new held tones whenever a brick breaks, and only then', () => {
    const random = rng(6);
    for (const harmony of [keyOf(2), { root: 5, mode: 'lydian' }, { root: 11, mode: 'aeolian' }]) {
      const lead = new Conductor({ harmony, random });
      const inScale = (n) => MODES[harmony.mode].steps.includes((n - harmony.root + 120) % 12);
      const timbres = new Set();
      const stacks = new Set();
      let before;
      for (let t = 1; t < 300; t++) {
        const notes = lead.hit({ type: 'brick', speed: 300 }, t);
        const { stack } = notes.find((n) => n.kind === 'held');
        const timbre = notes.find((n) => TIMBRES.includes(n.kind)).kind;
        expect(timbre).not.toBe(before);
        timbres.add(before = timbre);
        stacks.add(stack.map((s) => s.note).join());

        expect(new Set(stack.map((s) => s.note)).size).toBe(5);
        const held = stack.map((s) => s.note);
        for (const { note, overtones, peak } of stack) {
          for (const n of [note, peak, ...overtones.map((o) => o.note)]) expect(inScale(n)).toBe(true);
          expect(new Set(overtones.map((o) => o.note)).size).toBe(3);
          expect(note).toBeGreaterThanOrEqual(43);
          expect(note).toBeLessThanOrEqual(84);
          for (const other of held) expect([1, 11]).not.toContain(Math.abs(note - other) % 12); // no rubbing
        }
        for (const n of lead.chord) expect(held.map((h) => h % 12)).toContain(n % 12); // hits play the same notes
      }
      const { stack } = lead;
      for (const type of ['paddle', 'wall', 'steel', 'crack', 'rock', 'toppled', 'super', 'cleared']) {
        expect(lead.hit({ type, i: 1, speed: 300 }, 400).some((n) => n.kind === 'held')).toBe(false);
        expect(lead.stack).toBe(stack);
      }
      expect(timbres.size).toBe(TIMBRES.length);
      expect(stacks.size).toBeGreaterThan(100);
    }
    expect(invert([0, 3, 7, 10], 2)).toEqual([12, 15, 7, 10]);
  });

  it('adds percussion to every hit, on top of its own drum', () => {
    const lead = new Conductor();
    for (const type of ['paddle', 'wall', 'brick', 'crack', 'steel']) {
      for (let t = 1; t < 30; t++) {
        const drums = lead.hit({ type, i: 1, speed: 300 }, t).filter((n) => n.kind in DRUMS);
        expect(drums.length).toBeGreaterThanOrEqual(2);
        expect(drums.length).toBeLessThanOrEqual(5);
        expect(new Set(drums.map((n) => n.kind)).size).toBe(drums.length);
      }
    }
    expect(lead.hit({ type: 'launch' }, 40)).toEqual([]);
  });

  it('stays out of it when the ball slices through', () => {
    const lead = new Conductor();
    const { chord } = lead;
    for (const type of ['brick', 'rock', 'streak']) expect(lead.hit({ type, speed: 300, sliced: true }, 1)).toEqual([]);
    expect(lead.chord).toBe(chord);
  });

  it('plays in the new key after a power up, music and held chord alike', () => {
    const random = rng(2);
    const lead = new Conductor();
    for (let k = 0; k < 40; k++) {
      const key = lift(lead.harmony, random);
      const held = lead.retune(key).stack.map((s) => s.note);
      const steps = MODES[key.mode].steps.map((s) => (s + key.root) % 12);
      for (const n of held) expect(steps).toContain(n % 12);
      for (const type of ['super', 'brick', 'paddle', 'rock'])
        for (const n of lead.hit({ type, speed: 300 }, k)) if (n.note !== undefined) expect(steps).toContain(n.note % 12);
    }
  });

  it('strikes the same drum only once at a time', () => {
    const lead = new Conductor();
    expect(lead.hit({ type: 'paddle', speed: 300 }, 1).some((n) => n.kind === 'kick')).toBe(true);
    expect(lead.hit({ type: 'paddle', speed: 300 }, 1.01).some((n) => n.kind === 'kick')).toBe(false);
    expect(lead.hit({ type: 'paddle', speed: 300 }, 1.2).some((n) => n.kind === 'kick')).toBe(true);
  });

  it('adds only drums to a finished piece, on its sixteenths', () => {
    const lead = new Conductor({ beat: 0.5, begin: 10 });
    for (let t = 11; t < 40; t += 0.31) {
      for (const n of lead.hit({ type: 'brick', speed: 300 }, t)) {
        expect(n.kind in DRUMS).toBe(true);
        expect(n.at - t).toBeGreaterThanOrEqual(0);
        expect(n.at - t).toBeLessThanOrEqual(0.375); // an answer may follow
        const place = (n.at - 10) / 0.125;
        expect(Math.abs(place - Math.round(place))).toBeLessThan(0.121); // or a moment ago
      }
    }
  });
});

describe('drums', () => {
  it.each(Object.keys(DRUMS))('%s is clean, in three variants', (kind) => {
    const all = [0, 1, 2].map((variant) => DRUMS[kind]({ rate: 48000, freq: 110, variant }));
    for (const x of all) {
      const peak = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
      expect(peak).toBeGreaterThan(0.4);
      expect(peak).toBeLessThanOrEqual(1);
      expect(Math.abs(x.at(-1))).toBeLessThan(1e-3);
    }
    expect(all[0]).not.toEqual(all[1]);
  });
});
