// THE MUSIC. By default one still chord, held for the whole level. All movement comes
// from the ball: every hit adds a drum and notes of that chord. A file in src/music
// replaces the chord for one level:
//
//   level-3 120bpm G minor.mp3   audio plays as it is (also .wav .ogg .m4a .flac)
//   level-3.mid                  MIDI plays on the small FM synthesizer below
//   all 96bpm.mp3                for every level without a file of its own
//
// The tempo and key in the name let the hits and sound effects join in. MIDI knows its
// own tempo. Without a key it is the level's own; audio without a tempo just plays along.
import { Conductor } from './conductor.js';
import { DRUMS, VARIANTS } from './drums.js';
import { fold, readKey, scaleNotes } from './harmony.js';
import { readMidi } from './midi.js';
import { semitone } from './math.js';
import { pluck, strike } from './synth.js';

const FILES = import.meta.glob('./music/*.{mid,midi,mp3,wav,ogg,m4a,flac}', { query: '?url', import: 'default', eager: true });

/** @returns {[name: string, url: string] | undefined} */
export function fileFor(level, files = FILES) {
  const isMidi = (name) => /\.midi?$/i.test(name);
  const named = (stem) => Object.entries(files)
    .filter(([path]) => new RegExp(`/${stem}(?![0-9a-z])`, 'i').test(path))
    .sort(([a], [b]) => isMidi(a) - isMidi(b))[0];
  return named(`level-${level + 1}`) ?? named('all');
}
export const readTempo = (name) => Number(/(\d+(?:\.\d+)?) ?bpm/i.exec(name)?.[1]) || null;

/**
 * FM INSTRUMENTS, one for each MIDI channel. Two sine waves: the second (ratio times
 * as fast) bends the pitch of the first, which adds overtones. `bright` is how far
 * at the start and `dull` how far later on, so notes begin sharp and mellow out.
 * Ratios are whole numbers, which keeps the overtones in key.
 *   attack, release   seconds to swell up and to fade after the key is let go
 *   fade              seconds a held note takes to die down by itself (0: it holds)
 */
export const PATCHES = [
  { name: 'bass', ratio: 1, bright: 2.2, dull: 0.5, attack: 0.008, fade: 1.6, release: 0.12, gain: 0.34 },
  { name: 'pads', ratio: 2, bright: 0.25, dull: 0.7, attack: 0.5, fade: 0, release: 1.1, gain: 0.07 },
  { name: 'melody', ratio: 3, bright: 2.6, dull: 0.15, attack: 0.004, fade: 1.1, release: 0.35, gain: 0.2 },
  { name: 'arpeggio', ratio: 2, bright: 1.8, dull: 0.1, attack: 0.003, fade: 0.3, release: 0.12, gain: 0.1 },
];
// The timbres of a hit: strings, bars and glass, struck or plucked in different places.
const TUNED = {
  string: (o) => pluck({ ...o, seconds: 1.3, bright: 2.4, at: 0.2, body: 0.5 }),
  muted: (o) => pluck({ ...o, seconds: 0.45, bright: 1.3, at: 0.45, body: 0.8 }),
  marimba: (o) => strike({ ...o, material: 'wood', at: 0.45, speed: 0.4, ring: 1.2, bright: 2, body: 0.6 }),
  glass: (o) => strike({ ...o, material: 'glass', at: 0.03, speed: 0.35, ring: 0.7, bright: 1.5 }),
  chime: (o) => strike({ ...o, material: 'metal', at: 0.1, speed: 0.4, ring: 0.4, bright: 1.4 }),
};
const KICK = { ratio: 1, bright: 0.6, dull: 0, attack: 0.002, fade: 0.16, release: 0.05, gain: 0.5 };
const TICK = { ratio: 7, bright: 6, dull: 3, attack: 0.001, fade: 0.04, release: 0.02, gain: 0.05 };
export const patchFor = ({ channel, note }) =>
  (channel === 10 ? (note < 41 ? KICK : TICK) : PATCHES[(channel - 1) % PATCHES.length]);

const AHEAD = 0.3; // seconds booked in advance

export function createMusic(sound, settings) {
  const ready = new Map(); // url -> promise of { seconds, notes } or an AudioBuffer
  let now = null; // what is playing: { level, out, end, lead }
  let wanted = null;
  const places = new Map(); // level -> where it was paused, in seconds

  const load = (ctx, [name, url]) => {
    if (!ready.has(url)) {
      ready.set(url, (async () => {
        // Small files are built into the page as text. No need to fetch those.
        const bytes = url.startsWith('data:')
          ? Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0)).buffer
          : await (await fetch(url)).arrayBuffer();
        return /\.midi?$/i.test(name) ? readMidi(bytes) : ctx.decodeAudioData(bytes);
      })());
    }
    return ready.get(url);
  };

  /**
   * ONE FM NOTE
   * FM is given as an index (how many radians the phase swings), but Web Audio wants
   * the swing in Hz. The two are related by the speed of the wobble:
   *     swing in Hz = index · ratio · freq
   */
  function playNote(ctx, out, { note, loud, long, channel }, at) {
    const patch = patchFor({ channel, note });
    const drum = channel === 10;
    const freq = drum ? (patch === KICK ? 65.41 : 2093) : semitone(note - 69); // MIDI note 69 is A, 440 Hz
    const swing = patch.ratio * freq;
    const end = at + (drum ? 0.05 : Math.max(long, patch.attack));
    const gone = end + patch.release * 4;

    const carrier = new OscillatorNode(ctx, { frequency: freq });
    const wobble = new OscillatorNode(ctx, { frequency: swing });
    const depth = new GainNode(ctx, { gain: 0 });
    const level = new GainNode(ctx, { gain: 0 });
    wobble.connect(depth).connect(carrier.frequency);
    carrier.connect(level).connect(out);

    depth.gain.setValueAtTime(patch.bright * loud * swing, at); // harder is brighter
    depth.gain.setTargetAtTime(patch.dull * loud * swing, at, 0.12);
    // High notes sound louder to us, so they get a little less.
    const top = patch.gain * loud * Math.min(1, (330 / freq) ** 0.35);
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(top, at + patch.attack);
    if (patch.fade) level.gain.setTargetAtTime(0, at + patch.attack, patch.fade / 2.5);
    level.gain.setTargetAtTime(0, end, patch.release);
    for (const node of [carrier, wobble]) {
      node.start(at);
      node.stop(gone);
    }
    carrier.onended = () => [carrier, wobble, depth, level].forEach((node) => node.disconnect());
  }

  /**
   * TWO CLOCKS
   * Timers in a page are up to dozens of milliseconds late, which is easy to hear.
   * The audio clock is exact but cannot call us. So a sloppy timer wakes up often
   * and books, on the exact clock, everything due in the next moments:
   *
   *     timer    |     |      |    |       |        uneven, and it does not matter
   *     booked   [--------]
   *                    [--------]                   always overlapping
   */
  function playMidi(ctx, out, { seconds, notes }, from) {
    if (!notes.length) return () => 0;
    let round = ctx.currentTime + 0.05 - from; // when this time round began
    let k = notes.findIndex((n) => n.at >= from);
    if (k < 0) k = notes.length;
    const book = () => {
      const time = ctx.currentTime;
      for (;;) {
        if (k === notes.length) {
          if (round + seconds > time + AHEAD) return;
          k = 0;
          round += seconds;
        }
        const at = round + notes[k].at;
        if (at > time + AHEAD) return;
        if (at > time - 0.05) playNote(ctx, out, notes[k], Math.max(at, time)); // far too late: leave it out
        k += 1;
      }
    };
    book();
    const timer = setInterval(book, 60);
    return () => {
      clearInterval(timer);
      return (((ctx.currentTime - round) % seconds) + seconds) % seconds;
    };
  }

  /**
   * STRUCK AND PLUCKED THINGS are computed once and kept, since the same drum comes
   * back all the time. Three variants of each, so that no two hits in a row are alike.
   */
  const kept = new Map();
  function sampleOf(ctx, { kind, note = 60, variant = 0 }) {
    const rate = ctx.sampleRate;
    const range = { kick: 29, tom: 43, snare: 52, block: 72, bell: 79 }[kind];
    const pitch = DRUMS[kind] ? (range ? fold(note, range) : 0) : note; // drums keep to their own octave
    const key = `${kind} ${pitch} ${variant}`;
    if (!kept.has(key)) {
      const freq = semitone(pitch - 69);
      const samples = (TUNED[kind] ?? DRUMS[kind])({ rate, freq, variant, seed: 3 + pitch });
      const buffer = new AudioBuffer({ length: samples.length, sampleRate: rate });
      buffer.copyToChannel(samples, 0);
      if (kept.size > 240) kept.delete(kept.keys().next().value); // forget the oldest
      kept.set(key, buffer);
    }
    return kept.get(key);
  }

  const GAINS = {
    muted: 0.75, glass: 0.17, chime: 0.2,
    kick: 0.62, tom: 0.4, snare: 0.34, hat: 0.3, open: 0.26, crash: 0.3, shaker: 0.26, block: 0.3, bell: 0.2, string: 0.8, marimba: 0.22,
  };
  const FM = { pad: 2, bass: 1, fm: 3 }; // which patch, by its MIDI channel
  const SIDE = { hat: 0.25, open: 0.25, shaker: -0.3, block: -0.2, bell: 0.35, tom: -0.12, marimba: 0.2, string: -0.1 };
  function perform(ctx, out, n) {
    if (n.kind === 'held') return now.held?.change(n);
    const at = Math.max(n.at, ctx.currentTime);
    if (FM[n.kind]) return playNote(ctx, out, { ...n, channel: FM[n.kind] }, at);
    const source = new AudioBufferSourceNode(ctx, { buffer: sampleOf(ctx, n) });
    const level = new GainNode(ctx, { gain: GAINS[n.kind] * n.loud });
    const pan = new StereoPannerNode(ctx, { pan: SIDE[n.kind] ?? 0 });
    const chain = [source, level, pan];
    if (TUNED[n.kind]) {
      // BRIGHT, THEN MELLOW: a low-pass filter opens at 14 times the note and closes
      // towards twice the note. The ear hears ratios, so it falls by equal ratios per
      // second, which is what an exponential ramp does.
      const freq = semitone(n.note - 69);
      const top = Math.min(16000, freq * 14);
      const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: top, Q: 0.8 });
      tone.frequency.setValueAtTime(top, at + 0.02);
      tone.frequency.exponentialRampToValueAtTime(Math.min(top, freq * 2), at + 0.5);
      chain.splice(1, 0, tone);
    }
    chain.reduce((from, to) => from.connect(to)).connect(out);
    source.start(at);
    source.onended = () => chain.forEach((node) => node.disconnect());
  }

  /**
   * THE HELD TONES: see newStack() in conductor.js for what they are made of.
   *
   *   note      --+
   *   overtones --+--> resonant filter --> level --> out      five times over
   *
   * The stack hits whole. Then it empties from the top: the highest note goes first, the
   * next a moment later, until only the lowest is left. That one lingers until the next
   * stack comes. A level begins with just the lowest.
   *
   *     high  ##=-.
   *           ####=-.
   *           ######=-.
   *           ########=-.
   *     low   ########################...
   *
   * What is left holds perfectly still until a brick breaks: plain sine waves, all exactly on
   * notes of the scale, so none of them beat against each other.
   *
   * Every stack opens bright and mellows. The overtones start loud and sink to their own
   * level, and the peak of the filter comes down from two octaves above its note.
   */
  function hold(ctx, out, { stack }) {
    let bank = null;
    let free = 0; // when the next change may begin

    function change({ at, stack: next, must = false, swell = true }) {
      const begin = Math.max(at, free);
      if (begin > at + 0.2 && !must) return; // bricks break faster than this can follow
      free = begin + 0.12;
      fade(begin, 0.06); // a new set of tones instead of sliding the old ones out of key
      const every = new GainNode(ctx, { gain: 0 });
      every.gain.setTargetAtTime(swell ? 2 : 1, begin, swell ? 0.012 : 0.6);
      if (swell) every.gain.setTargetAtTime(1, begin + 0.06, 0.35);
      every.connect(out);
      const lowest = next.reduce((a, b) => (b.note < a.note ? b : a));
      const others = next.filter((v) => v !== lowest).sort((a, b) => b.note - a.note);
      const tones = [lowest, ...(swell ? others : [])].flatMap((voice, i) => {
        const { note, loud, overtones, peak, sharp } = voice;
        const leaves = begin + 0.25 + (i - 1) * 0.22; // for all but the lowest, i = 0
        const freq = semitone(peak - 69);
        const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: freq, Q: sharp });
        if (swell) {
          filter.frequency.setValueAtTime(Math.min(15000, freq * 4), begin);
          filter.frequency.setTargetAtTime(freq, begin + 0.03, 0.25);
        }
        const level = new GainNode(ctx, { gain: i ? 0.02 * loud : 0.036 });
        if (i) level.gain.setTargetAtTime(0, leaves, 0.18);
        filter.connect(level).connect(every);
        // The lowest also has its own octave, so that small speakers can carry it.
        const own = i ? [{ note, loud: 1 }] : [{ note, loud: 1 }, { note: note + 12, loud: 0.3, stays: true }];
        return [...own, ...overtones].map((tone, k) => {
          const wave = new OscillatorNode(ctx, { frequency: semitone(tone.note - 69) });
          const share = new GainNode(ctx, { gain: tone.loud });
          if (k && swell) {
            share.gain.setValueAtTime(tone.loud + 0.5, begin);
            share.gain.setTargetAtTime(tone.loud, begin + 0.03, 0.4);
          }
          // In the end only one note should be heard, so its overtones sink away as well.
          if (!i && k && !tone.stays) share.gain.setTargetAtTime(tone.loud * 0.06, begin + (swell ? 0.7 : 0), 0.35);
          wave.connect(share).connect(filter);
          wave.start(begin);
          if (i) wave.stop(leaves + 1.5);
          return wave;
        });
      });
      bank = { every, tones };
    }
    function fade(at, time) {
      if (!bank) return;
      const { every, tones } = bank;
      every.gain.cancelScheduledValues(at);
      every.gain.setTargetAtTime(0, at, time);
      tones[0].onended = () => every.disconnect(); // the lowest, which is the last to go
      for (const wave of tones) wave.stop(at + time * 8);
      bank = null;
    }
    change({ at: ctx.currentTime, stack, swell: false });
    return {
      change,
      end: () => {
        fade(Math.max(ctx.currentTime, free), 0.3);
        return 0;
      },
    };
  }

  /** Work out the sounds of a key before they are needed, one per turn. */
  function warm(ctx, { harmony, low }) {
    const reach = scaleNotes(harmony, 53, 81); // whatever stack comes, its notes are ready
    const due = [
      ...Object.keys(DRUMS).flatMap((kind) => Array.from({ length: VARIANTS }, (_, variant) => ({ kind, variant, note: low }))),
      ...Object.keys(TUNED).flatMap((kind) => reach.map((note) => ({ kind, note: note + 12 }))),
    ];
    const work = () => {
      if (!due.length) return;
      sampleOf(ctx, due.shift());
      setTimeout(work, 15);
    };
    work();
  }

  function playAudio(ctx, out, buffer, from) {
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    source.connect(out);
    const begin = ctx.currentTime - from;
    source.start(0, from);
    return () => {
      source.stop(ctx.currentTime + 1);
      return (ctx.currentTime - begin) % buffer.duration;
    };
  }

  function stop(fade) {
    const { ctx } = sound.bus;
    const { level, out, end } = now;
    places.set(level, end());
    sound.follow(null);
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
    setTimeout(() => out.disconnect(), fade * 1500);
    now = null;
  }

  /**
   * Say what should be heard: a level, or null for silence. Call it as often as you
   * like. `key` is the key and mode of the moment, see harmony.js. 
   * After a pause a file goes on where it was; a new level starts over.
   */
  async function play(level, key) {
    const { bus } = sound;
    if (!bus) return; // nobody has clicked yet
    const { ctx } = bus;
    if (settings.music === 0 || !settings.sound) level = null;
    if (level === wanted) {
      // Same level, new key: a power up. The held tones move over at once.
      if (now?.held && now.lead.harmony !== key) {
        now.held.change({ at: ctx.currentTime, must: true, ...now.lead.retune(key) });
        warm(ctx, now.lead);
      }
      return;
    }
    const file = level === null ? null : fileFor(level);
    wanted = level;
    if (now) stop(level === null ? 0.25 : 0.8);
    if (level === null) return;
    const from = places.get(level) ?? 0;
    places.clear();
    const piece = file && await load(ctx, file).catch((error) => console.warn(`Could not play ${file[0]}:`, error.message));
    if ((file && !piece) || wanted !== level || now) return; // things moved on while loading
    const out = new GainNode(ctx, { gain: 0 });
    out.connect(bus.music);
    out.gain.setTargetAtTime(1, ctx.currentTime, 0.08);
    let lead;
    let held;
    let end;
    if (!file) {
      out.connect(bus.room);
      lead = new Conductor({ harmony: key });
      held = hold(ctx, out, lead);
      end = held.end;
    } else {
      const isMidi = 'notes' in piece;
      if (isMidi) out.connect(bus.room); // finished audio brings its own room
      const begin = ctx.currentTime + (isMidi ? 0.05 : 0) - from;
      const tempo = readTempo(file[0]);
      const beat = isMidi ? piece.beat : tempo && 60 / tempo;
      if (beat) {
        lead = new Conductor({ harmony: readKey(file[0].split('/').pop(), key), beat, begin });
        sound.follow({ harmony: lead.harmony, quantise: (time) => (settings.beat ? lead.quantise(time) : time) });
      }
      end = (isMidi ? playMidi : playAudio)(ctx, out, piece, from);
    }
    now = { level, out, end, lead, held };
    if (lead) warm(ctx, lead);
  }

  /** Something was hit in the game: play its drum and chord. */
  function hit(event) {
    if (!now?.lead || !settings.beat) return;
    const { ctx } = sound.bus;
    for (const n of now.lead.hit(event, ctx.currentTime + 0.01)) perform(ctx, now.out, n);
  }

  return { play, hit, get lead() { return now?.lead; } };
}
