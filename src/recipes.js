// WHICH SOUNDS MAKE UP WHICH EVENT
//
// Turns one game event into a list of voices: { make, level, delay, echo }. `make`
// computes the samples when asked, and `notes` lists its pitches. No browser objects
// here either, so the tests can listen to every event with numbers.
//
// The pattern is always the same: one main sound that says what the thing is made
// of, plus a few quiet layers that fade in with the strength of the hit.

import { clamp } from './math.js';
import { HARD_HIT, chirp, pluck, rattle, rubble, slice, strike, touch, wallPitch } from './synth.js';
import { MODES, keyOf } from './harmony.js';
import { RULES, SCALES, detune, nearest, note, rootOf, stairs } from './tuning.js';

// Each brick colour is one step of the scale, so you can hear what you hit.
const COLORS = 'roygcbpk';
const MEDIUM = 0.4 * HARD_HIT; // for events without a speed, such as buttons

/**
 * The instruments, with the player's settings built in. Pitches given in Hz are
 * snapped to the scale and detuned; `step` picks a scale step directly.
 */
function instruments(settings, random, harmony) {
  const voices = [];
  const { land: scale, pass } = (RULES[settings.scale] ?? RULES.mixed)(harmony.mode);
  const { five } = MODES[harmony.mode];
  const root = rootOf(harmony);
  const { ratios, chord } = SCALES[scale];
  const pitch = (step) => note(scale, step, root) * detune(step, settings.detune, random);
  const snap = (freq) => pitch(nearest(scale, freq, root));
  const seed = () => 1 + Math.floor(random() * 1e9);
  const ring = settings.ring / 100;
  const hard = settings.hardness / 100;
  const body = settings.body / 100;
  const fm = settings.chirps / 100;

  const add = (make, level, delay = 0, notes = []) => {
    if (level > 0.002) voices.push({ make, level, delay, notes });
  };

  return {
    voices, chord, pitch, snap, random,
    penta: (step) => note(five, step, root) * detune(step, settings.detune, random),
    // The mode's own note right above a pentatonic one, or nothing if that is not allowed.
    between: (freq) => (pass === five ? null : note(pass, nearest(pass, freq, root) + 1, root)),
    octave: ratios.length, // this many steps make one octave

    hit(freq, o, level, delay) {
      const material = settings.material === 'object' ? o.material ?? 'wood' : settings.material;
      const model = {
        ...o, material, freq, ring: (o.ring ?? 1) * ring, bright: (o.bright ?? 1) * hard, body: (o.body ?? 0) * body,
      };
      add((rate) => strike({ rate, ...model }), level, delay, [freq]);
    },
    // Strings and chirps are quiet for their peak, hence the extra factors.
    string(freq, o, level, delay) {
      const model = { ...o, freq, ring, bright: (o.bright ?? 1) * hard, body: (o.body ?? 1) * body, seed: seed() };
      add((rate) => pluck({ rate, ...model }), level * 2.4, delay, [freq]);
    },
    fm(from, to, o, level, delay) {
      const path = stairs(pass, snap(from), snap(to), root); // lands on `scale`, passes through `pass`
      add((rate) => chirp({ rate, ...o, path, index: o.index * fm }), level * 1.8 * Math.min(1, 1.5 * fm), delay, path);
    },
    // One note, scooped up from an octave below.
    drop(freq, o, level, delay) {
      add((rate) => chirp({ rate, ...o, path: [freq], scoop: 0.5, index: o.index * fm }), level * 1.8 * Math.min(1, 1.5 * fm), delay, [freq]);
    },
    blade(freq, o, level, delay) {
      const model = { ...o, freq, seed: seed() };
      add((rate) => slice({ rate, ...model }), level, delay, [freq]);
    },
    grit(o, level, delay) {
      const model = { ...o, bright: o.bright * hard, seed: seed() };
      add((rate) => rubble({ rate, ...model }), level, delay);
    },
  };
}

/** Ball meets something that stays put. */
function contact(io, f, { material, freq, at, masonry, gain = 1 }) {
  const { power, loud, full, slam } = f;
  const pitch = io.snap(freq);
  io.hit(pitch, {
    material, at, speed: power, bright: 0.35 + 0.65 * full + 0.8 * slam, body: 0.3 + 0.7 * full + 0.5 * slam,
    ring: 0.6 + 0.4 * full, bend: 0.015 * slam,
  }, (0.08 + 0.5 * loud) * gain);
  io.fm(5.3 * pitch, 4.6 * pitch, { seconds: 0.1 + 0.1 * slam, ratio: 2, index: 3 }, 0.07 * slam);
  io.hit(io.snap(62), { speed: 1, ring: 0.6 }, 0.3 * slam);
  if (masonry) io.grit({ seconds: 0.12 + 0.2 * slam, bright: 1 }, 0.16 * slam, 0.012);
}

/**
 * Something falls apart: a thud, crumbling, and bits landing. Breaking is the
 * most common event here, so it is held back (0.8) to let the rare ones shine.
 */
function shatter(io, { power, loud, slam }, { material, freq, at = 0.5, bits = 0, gain = 0.8 }) {
  io.hit(io.snap(freq), { material, at, speed: power, body: 1, bend: 0.015 * slam }, (0.3 + 0.3 * loud) * gain);
  io.grit({ seconds: 0.3 + 0.45 * power, bright: 0.6 + 0.9 * power }, (0.25 + 0.3 * loud) * gain);
  for (const { at: when, strength } of rattle(0.09, 0.72, bits)) {
    const freqOfBit = io.snap(260 + 420 * io.random());
    io.hit(freqOfBit, { material, at: io.random(), speed: power * strength }, 0.22 * strength, 0.05 + when);
  }
}

/** A strum on the chord built above `step`. */
function success(io, { power, loud, full, slam }, step) {
  const { chord, random } = io;
  const count = 3 + Math.round(2 * slam);
  const gap = 0.13 - 0.085 * full;
  const how = {
    seconds: 1.1 + 0.7 * full, bright: 0.5 + 0.6 * full + 0.7 * slam, at: 0.38 - 0.24 * full,
  };
  for (let k = 0; k < count; k++) {
    const when = k * gap * (0.9 + 0.2 * random()); // fingers are never exact
    io.string(io.pitch(step + chord[k]), how, (0.2 + 0.16 * loud) * 1.3, when);
  }
  // BEATS: a second string a few cents away drifts in and out of step with the
  // first. The sum swells |f1 - f2| times a second, which sounds alive.
  io.string(io.pitch(step), { seconds: 1.4, bright: 0.8, at: how.at }, 0.14, 0.008);
  io.hit(io.snap(65), { speed: power, ring: 0.6 }, 0.3 * slam);
}

/**
 * The ball goes straight through: a blade, and nothing that sounds like a blow. The cut
 * lasts as long as the ball really needs, time = width / speed.
 *
 * Every cut sings another note of the level's pentatonic scale, picked at random from
 * two octaves. RANDOM BUT NEVER TWICE: of n notes choose among the n - 1 others, by
 * stepping 1 to n - 1 places on from the last one and wrapping round.
 */
const BLADE_NOTES = 11;
let lastCut = 0;
function cut(io, { loud, power }, { w = 50, hit = {} }) {
  const speed = Math.hypot(hit.vx ?? 0, hit.vy ?? 0) || 330;
  const seconds = clamp(w / speed, 0.09, 0.26);
  lastCut = (lastCut + 1 + Math.floor(io.random() * (BLADE_NOTES - 1))) % BLADE_NOTES;
  io.blade(io.penta(3 + lastCut), { seconds, bright: 0.6 + 0.6 * power }, 0.32 + 0.2 * loud);
}

function button(io, { power, loud }, on) {
  const [from, to] = on
    ? [620 * (1 + 0.3 * power), 1300 * (1 + 0.5 * power)]
    : [1200 * (1 + 0.3 * power), 560 * (1 + 0.5 * power)];
  io.fm(from, to, { seconds: 0.12 - 0.05 * power, ratio: 2, index: 1 + 1.8 * power }, 0.09 + 0.06 * loud);
  io.hit(io.snap(330), { speed: power, ring: 0.4 }, 0.08 + 0.12 * loud);
}

function fall(io, { power }) {
  io.fm(620 + 560 * power, 55, { seconds: 0.9 - 0.3 * power, ratio: 1, index: 1.8 + 1.6 * power }, 0.3);
  // It lands somewhere below. Also keeps this audible with the chirps turned off.
  io.hit(io.snap(73), { speed: 0.5, body: 1 }, 0.2, 0.75 - 0.3 * power);
}

/** The whole chord upward, each string with a tiny chirp two octaves above. */
function fanfare(io, delay = 0.3, octaves = 0) {
  io.chord.forEach((c, k) => {
    const step = c + octaves * io.octave;
    const when = delay + k * 0.09;
    io.string(io.pitch(step), { seconds: 1.8, bright: 1 }, 0.27, when);
    const high = io.pitch(step + 2 * io.octave);
    io.fm(high, io.pitch(step + 2 * io.octave + 1), { seconds: 0.09, ratio: 1, index: 1 }, 0.05, when + 0.04);
  });
}

/**
 * EACH VISITOR'S VOICE. `from` is the scale step it starts on, counted from middle
 * C, five to the octave; `note(io, freq, level, delay, k)` plays the k-th note.
 */
const VOICES = {
  // Ice: thin glass, struck at its very edge so that the high modes ring.
  snowmen: {
    from: 4, level: 0.17, seconds: 1.25,
    note(io, freq, level, delay, k) {
      io.hit(freq, { material: 'glass', at: 0.02, speed: 0.35, ring: 0.8, bright: 0.8 }, level, delay);
      if (k % 4 === 3) io.fm(freq * 2, freq * 2, { seconds: 0.4, ratio: 3, index: 0.8 }, level * 0.16, delay);
    },
  },
  // A hollow gourd: low wood with a lot of body, like a bass marimba.
  pumpkins: {
    from: -7, level: 0.34, seconds: 1.4,
    note(io, freq, level, delay) {
      io.hit(freq, { material: 'wood', at: 0.45, speed: 0.4, ring: 1.3, bright: 0.6, body: 1 }, level, delay);
    },
  },
  // Drops of water: a bubble's pitch jumps up as it closes, so each note is a
  // chirp that scoops up into its pitch. A little wood keeps it audible
  // when chirps are switched off.
  penguins: {
    from: 2, level: 0.2, seconds: 1.15,
    note(io, freq, level, delay, k) {
      io.drop(freq, { seconds: 0.18, ratio: 1, index: 0.5 }, level, delay);
      if (k % 3 === 0) io.hit(freq, { material: 'wood', at: 0.3, speed: 0.15, ring: 0.5, bright: 0.5 }, level * 0.6, delay);
    },
  },
  // A harp: plucked near the middle, soft and round.
  flowers: {
    from: 0, level: 0.13, seconds: 1.5,
    note(io, freq, level, delay) {
      io.string(freq, { seconds: 1.3, bright: 0.7, at: 0.42, body: 0.8 }, level, delay);
    },
  },
  // A songbird: each note a quick double chirp, the second one softer.
  eggs: {
    from: 7, level: 0.12, seconds: 1.2,
    note(io, freq, level, delay, k) {
      io.drop(freq, { seconds: 0.09, ratio: 2, index: 0.5 }, level, delay);
      if (k % 3 === 1) io.drop(freq, { seconds: 0.07, ratio: 2, index: 0.4 }, level * 0.5, delay + 0.055);
      if (k % 3 === 0) io.hit(freq, { material: 'glass', at: 0.2, speed: 0.2, ring: 0.2 }, level * 0.5, delay);
    },
  },
  // Warm brass: the brightness of each note swells with its loudness.
  suns: {
    from: 0, level: 0.12, seconds: 1.4,
    note(io, freq, level, delay, k) {
      io.fm(freq, freq, { seconds: 0.42, ratio: 1, index: 2.6 }, level, delay);
      if (k % 3 === 0) io.string(freq, { seconds: 0.8, bright: 1.2, at: 0.2 }, level * 0.5, delay);
    },
  },
  // Two halves of a coconut shell, knocked together like the hooves of a horse:
  // clip, and a softer clop right behind it.
  coconuts: {
    from: -2, level: 0.3, seconds: 1.25,
    note(io, freq, level, delay, k) {
      io.hit(freq, { material: 'wood', at: 0.3, speed: 0.6, ring: 0.5, bright: 0.9, body: 1 }, level, delay);
      if (k % 2) io.hit(freq, { material: 'wood', at: 0.45, speed: 0.4, ring: 0.4, bright: 0.6, body: 1 }, level * 0.5, delay + 0.05);
    },
  },
  // Hollow and pale: long, soft tones that melt into each other.
  ghosts: {
    from: -2, level: 0.11, seconds: 1.9,
    note(io, freq, level, delay, k) {
      io.fm(freq, freq, { seconds: 0.8, ratio: 2, index: 0.35, flutter: 0.008 }, level, delay);
      if (k % 3 === 0) io.hit(freq, { material: 'glass', at: 0.5, speed: 0.1, ring: 1, bright: 0.4 }, level * 0.5, delay);
    },
  },
  // The fallback voice, for any family without one of its own.
  rocks: {
    from: 0, level: 0.13, seconds: 1.2,
    note(io, freq, level, delay) {
      io.hit(freq, { material: 'metal', at: 0.1, speed: 0.4, ring: 0.4 }, level, delay);
    },
  },
};

/**
 * GLISSANDO: a hand sweeping up the scale, two octaves and more.
 *
 * It climbs the pentatonic, and in its second octave it also touches the mode's
 * own notes in the two wide gaps, softly, as a singer slides into the next note:
 *
 *     C  Eb  F  G  Bb  C (D) Eb  F  G (A) Bb
 *
 * The gaps in time shrink as it goes,
 *     time of note k = T (k / last)^0.8,
 * like a hand that speeds up, and the loudness swells and sinks as half a sine
 * wave. `echo` sends the notes into the delay line in sound.js.
 */
function glissando(io, voice, higher) {
  const count = 12;
  const run = [];
  for (let step = voice.from + higher; run.length < count; step++) {
    const freq = io.penta(step);
    const gap = io.penta(step + 1) / freq;
    run.push([freq, 1]);
    const wide = gap > 2 ** (2.5 / 12);
    const between = wide && run.length > 5 && io.between(freq);
    if (between) run.push([between, 0.5]);
  }
  const before = io.voices.length;
  run.slice(0, count).forEach(([freq, soft], k) => {
    const t = k / (count - 1);
    const when = 0.03 + voice.seconds * t ** 0.8 + 0.012 * io.random(); // not quite even
    const loud = 0.45 + 0.55 * Math.sin(Math.PI * (0.15 + 0.7 * t));
    voice.note(io, freq, voice.level * loud * soft, when, k);
  });
  for (const v of io.voices.slice(before)) v.echo = 1;
}

const RECIPES = {
  launch: (io, f) => button(io, f, true),
  on: (io, f) => button(io, f, true),
  off: (io, f) => button(io, f, false),

  // A bar twice as long sounds an octave lower here, so a wide paddle is deeper.
  paddle: (io, f, e, s) => contact(io, f, { material: 'wood', freq: 262 * (90 / s.paddleW), at: e.at }),
  wall: (io, f, e) => contact(io, f, { material: 'clay', freq: wallPitch(e.i), at: e.at, masonry: true }),

  // Built like a brick: the same thud, and a note on top. But nothing crumbles, and
  // the note is hard metal that stops at once: a "tk", not a bell.
  steel(io, { power, loud, full, slam }, e) {
    const thud = wallPitch(e.i) * 0.62;
    io.hit(io.snap(thud), { material: 'clay', at: e.at, speed: power, body: 0.8 }, (0.3 + 0.3 * loud) * 0.55);
    const how = { material: 'metal', at: 0.12, speed: power, bright: 0.8 + 0.8 * full + 0.5 * slam };
    io.hit(io.snap(thud * 4), { ...how, ring: 0.05 }, 0.12 + 0.3 * loud);
    io.hit(io.snap(thud * 12), { ...how, ring: 0.025 }, 0.05 + 0.12 * loud);
  },

  crack(io, f, e) {
    contact(io, f, { material: 'clay', freq: wallPitch(e.i), at: e.at, masonry: true });
    const about = () => 0.88 + 0.24 * io.random();
    io.fm(190 * about(), 290 * about(), {
      seconds: 0.18 - 0.1 * f.power, ratio: 1, index: 3 + 3 * f.power, flutter: 0.015,
    }, 0.08 + 0.07 * f.loud);
  },

  // A roar: a deep growl that sags, over breaking rock. `felled` lets it all go.
  boss(io, f) {
    shatter(io, f, { material: 'clay', freq: 82, at: 0.4, bits: 3 });
    io.fm(150, 82, { seconds: 0.55, ratio: 1, index: 5, flutter: 0.03 }, 0.26, 0.03);
  },
  felled(io, f) {
    shatter(io, f, { material: 'clay', freq: 65, at: 0.4, bits: 7 });
    io.fm(196, 49, { seconds: 1.3, ratio: 1, index: 6, flutter: 0.03 }, 0.3, 0.03);
  },

  brick(io, f, e) {
    const { power, loud, tap, full, slam } = f;
    const color = COLORS.indexOf(e.kind);
    if (e.sliced) cut(io, f, e);
    // The thud belongs to this one brick (always the same), around 150 Hz.
    else shatter(io, f, { material: 'clay', freq: wallPitch(e.i) * 0.62, at: e.at, bits: 3 + Math.round(4 * slam) });
    if (color >= 0 && !e.sliced) {
      io.hit(io.pitch(color), {
        material: 'wood', at: 0.12 + 0.2 * tap, speed: power, bright: 0.4 + 0.6 * full + 0.7 * slam,
        ring: 0.8 + 0.4 * full, body: 0.6, bend: 0.01 * slam,
      }, (0.2 + 0.34 * loud) * 0.8);
    }
    if (e.kind === '*') { // something small gets out
      const every = 0.1 - 0.035 * power;
      for (let k = 0; k < 3 + Math.round(2 * power); k++) {
        io.fm(1500 + 250 * k, 2700 + 300 * k, { seconds: 0.08 - 0.03 * power, ratio: 1, index: 1.2, flutter: 0.015 }, 0.16, 0.12 + k * every);
      }
    }
  },

  // A soft burst, or a slice, and then the visitor's own glissando.
  rock(io, f, e) {
    if (e.sliced) cut(io, f, e);
    else shatter(io, f, { material: 'clay', freq: 123 * Math.SQRT2 ** (3 - e.size), bits: 2, gain: 0.55 });
    // Smaller ones start higher, and every one on the stack starts one note
    // higher still. Five steps are an octave, so the sixth, the super
    // power up, starts exactly one octave above the first.
    glissando(io, VOICES[e.family] ?? VOICES.rocks, (3 - e.size) * 2 + Math.min(5, (e.stack ?? 1) - 1));
  },

  super(io, f, e) {
    const higher = e.kind === 'super' ? 4 : 0;
    success(io, touch(HARD_HIT), higher);
    // Coins: metal knocks racing up an octave.
    for (let k = 0; k < 7; k++) {
      io.hit(io.pitch(io.octave + higher + k), { material: 'metal', at: 0.1, speed: 0.5, ring: 0.35 }, 0.16, 0.25 + k * 0.07);
    }
    fanfare(io, 1, 1);
  },

  streak(io, _, e) {
    if (e.sliced) return; // a clean cut stays just that
    const f = touch(clamp(0.4 + e.count * 0.05, 0, 1) * HARD_HIT); // longer is grander
    success(io, f, Math.max(0, COLORS.indexOf(e.kind)));
  },

  // The stack falls over: "uh-oh", and wooden knocks tumbling down. Never a buzzer.
  toppled(io, f, e) {
    [[392, 0], [311, 0.19]].forEach(([freq, when]) => {
      io.fm(freq, freq, { seconds: 0.26, ratio: 1, index: 1.4 }, 0.1, when);
    });
    for (let k = 0; k < Math.min(e.count ?? 3, 6); k++) {
      io.hit(io.penta(3 - k), { material: 'wood', at: 0.4, speed: 0.25, ring: 0.5, body: 0.5 }, 0.12, 0.05 + k * 0.07);
    }
  },

  // Time is up: a sigh downwards and a soft landing.
  superend(io) {
    io.fm(900, 420, { seconds: 0.35, ratio: 1, index: 1 }, 0.1);
    io.hit(io.snap(131), { speed: 0.35, body: 1 }, 0.25, 0.12);
  },

  lost: fall,
  over(io, f) {
    fall(io, f);
    [2, 1, 0].forEach((c, k) => {
      io.string(io.pitch(io.chord[c] - io.octave), { seconds: 1.4, bright: 0.8 }, 0.35, 0.55 + k * 0.2);
    });
  },
  cleared: (io) => fanfare(io),
  won(io) {
    fanfare(io);
    fanfare(io, 0.95, 1);
  },

  // What a changed sound setting plays: a run from soft to hard, a chord, a chirp.
  sample(io) {
    for (let k = 0; k < 8; k++) {
      const { power, loud, full, slam } = touch((0.1 + 0.12 * k) * HARD_HIT);
      io.hit(io.pitch(k), {
        speed: power, at: 0.2, bright: 0.4 + 0.6 * full + 0.7 * slam, body: 0.3 + 0.7 * full,
      }, 0.12 + 0.4 * loud, k * 0.13);
    }
    success(io, { ...touch(MEDIUM) }, 0);
    for (const v of io.voices.slice(8)) v.delay += 1.15;
    io.fm(620, 1300, { seconds: 0.12, ratio: 2, index: 2 }, 0.14, 2.1);
  },
};

/** @returns {{make: (rate: number) => Float32Array, level: number, delay: number, notes: number[]}[]} */
export function voicesFor(event, { settings, random = Math.random, harmony = keyOf(0) }) {
  const recipe = RECIPES[event.type];
  if (!recipe) return [];
  const io = instruments(settings, random, harmony);
  recipe(io, touch(event.speed ?? MEDIUM), event, settings);
  return io.voices;
}

export const EVENTS = Object.keys(RECIPES);
