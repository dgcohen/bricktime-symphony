// PLAYING THE SOUNDS. The only file that touches Web Audio.
//
//   samples > level > pan --+----------------------> limiter > volume > speakers
//                           |                           ^
//                           +-----------> room > reverb-+
//                           |              ^            |
//                           +--> echo line-+------------+     (visitors only)
//                                 ^     |
//                                 +-----+  softer and duller every time round
//
// The music (music.js) joins at the limiter, and may send some of itself to the room.

import { clamp } from './math.js';
import { voicesFor } from './recipes.js';
import { room } from './synth.js';

const MAX_VOICES = 32;
const CONTACT_GAP = 0.035; // seconds; closer together, bounces fuse into a buzz
const BREAK_GAP = 0.06; // a super ball breaks bricks faster than anyone can hear apart
const CONTACTS = new Set(['paddle', 'wall', 'steel', 'crack']);

export function createSound(settings) {
  let ctx = null;
  let out; // { limiter, volume, reverb, echo, size }
  let lastContact = -1;
  let lastBreak = -1;
  let sampleTimer;
  const playing = new Set();
  let clock = null; // the beat and key of the player's own music, if any: { quantise, harmony }

  function build() {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    // It only catches pile-ups: many bricks at once would otherwise distort.
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -8, ratio: 12, knee: 6, attack: 0.002, release: 0.12 });
    const volume = new GainNode(ctx, { gain: 0 });
    const reverb = new GainNode(ctx, { gain: 0 });
    reverb.connect(limiter).connect(volume).connect(ctx.destination);

    /**
     * ECHO: a delay line that feeds itself. Every trip round takes 0.29 s and keeps
     * a share g of the loudness, so the repeats are g, g², g³, ...: a GEOMETRIC
     * SERIES. Their sum is g / (1 - g), which stays finite as long as g < 1. The
     * filter takes some treble each time, as air and distant walls do. The repeats
     * also go into the room, so they blur into its reverb instead of just copying.
     */
    const line = new DelayNode(ctx, { delayTime: 0.29, maxDelayTime: 1 });
    const dull = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2600, Q: 0.3 });
    const again = new GainNode(ctx, { gain: 0.46 });
    const send = new GainNode(ctx, { gain: 0 });
    send.connect(line).connect(dull).connect(again).connect(line);
    dull.connect(limiter);
    const music = new GainNode(ctx, { gain: 0 });
    music.connect(limiter);
    const musicRoom = new GainNode(ctx, { gain: 0 });
    out = { limiter, volume, reverb, send, dull, music, musicRoom, echo: null, size: 0 };
  }

  /**
   * CONVOLUTION: every sample sets off its own copy of the room's echo, and all
   * the copies add up. A new size gets a new node, as swapping the echo inside
   * a running one clicks. The old one fades with what it still holds.
   */
  function setRoom(size) {
    if (out.size === size) return;
    const [left, right] = room({ rate: ctx.sampleRate, size });
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: left.length, sampleRate: ctx.sampleRate });
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);
    if (out.echo) {
      out.dull.disconnect(out.echo);
      out.musicRoom.disconnect(out.echo);
      out.echo.disconnect();
    }
    out.echo = new ConvolverNode(ctx, { buffer, disableNormalization: true });
    out.echo.connect(out.reverb);
    out.dull.connect(out.echo); // echoes sound in the room too
    out.musicRoom.connect(out.echo);
    out.size = size;
  }

  /** Bring the settings to the running sound. Glides, since jumps would click. */
  function apply() {
    if (!ctx) return;
    setRoom(settings.roomSize);
    const now = ctx.currentTime;
    out.volume.gain.setTargetAtTime(settings.sound ? settings.volume / 100 : 0, now, 0.015);
    out.music.gain.setTargetAtTime(settings.music / 100, now, 0.03);
    out.musicRoom.gain.setTargetAtTime(settings.music / 100, now, 0.03);
    out.send.gain.setTargetAtTime(settings.echo / 100, now, 0.015);
    out.reverb.gain.setTargetAtTime(settings.reverb / 100, now, 0.015);
  }

  /** Call from a click, tap or key press: browsers allow no sound before one. */
  function wake() {
    if (!ctx) {
      build();
      apply();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {}); // stay silent, no errors
  }

  function start({ make, level, delay, echo }, pan, batch) {
    // Long runs leave some voices free, so that bounces are never left silent.
    const most = echo ? MAX_VOICES - 8 : MAX_VOICES;
    if (batch.hushed || playing.size >= most) return;
    const samples = make(ctx.sampleRate);
    const buffer = new AudioBuffer({ length: samples.length, sampleRate: ctx.sampleRate });
    buffer.copyToChannel(samples, 0);
    const source = new AudioBufferSourceNode(ctx, { buffer });
    const gain = new GainNode(ctx, { gain: level });
    const panner = new StereoPannerNode(ctx, { pan });
    source.connect(gain).connect(panner);
    panner.connect(out.limiter);
    panner.connect(out.echo);
    if (echo) panner.connect(out.send);
    const voice = { source, gain };
    playing.add(voice);
    batch.voices.push(voice);
    source.onended = () => {
      playing.delete(voice);
      for (const node of [source, gain, panner]) node.disconnect();
    };
    // The sound of the hit itself is worked out first and sets the clock for the
    // rest. Computing before looking at the clock keeps the layers together.
    batch.begin ??= ctx.currentTime + 0.012;
    source.start(Math.max(batch.begin + delay, ctx.currentTime));
  }

  /** @param {{width?: number, harmony?: object}} where board width, for panning, and the key */
  function play(event, { width = 0, harmony } = {}) {
    const batch = { voices: [], begin: undefined, hushed: false };
    if (!ctx || !settings.sound) return batch;
    const now = ctx.currentTime;
    if (CONTACTS.has(event.type)) {
      if (now - lastContact < CONTACT_GAP) return batch;
      lastContact = now;
    }
    if (event.type === 'brick' && event.kind !== '*') {
      if (now - lastBreak < BREAK_GAP) return batch;
      lastBreak = now;
    }
    // Never fully to one side: in a real room both ears always hear something.
    const pan = width && event.x !== undefined ? clamp((event.x / width - 0.5) * 1.2, -0.6, 0.6) : 0;

    // SPREAD THE WORK. A strum is a quarter of a million samples, too much for
    // one frame of animation. Only what sounds at once is computed at once; each
    // later note gets a turn of its own, well before it is due.
    // Over a piece with a beat, sounds wait for its next 32nd note.
    const when = clock ? clock.quantise(now + 0.012) : now;
    if (clock) batch.begin = when;
    const voices = voicesFor(event, { settings, harmony: clock?.harmony ?? harmony }).sort((a, b) => a.delay - b.delay);
    const later = voices.filter((v) => v.delay > 0.04);
    for (const v of voices) if (v.delay <= 0.04) start(v, pan, batch);
    batch.begin ??= now + 0.012;
    const work = () => {
      if (!later.length) return;
      start(later.shift(), pan, batch);
      setTimeout(work);
    };
    if (later.length) setTimeout(work);
    return batch;
  }

  let sample = { voices: [] };
  /** A setting changed: apply it, and let the player hear it once they pause. */
  function preview(harmony) {
    wake();
    apply();
    clearTimeout(sampleTimer);
    sampleTimer = setTimeout(() => {
      const now = ctx.currentTime;
      sample.hushed = true;
      for (const { source, gain } of sample.voices) { // hush the previous sample
        gain.gain.setTargetAtTime(0, now, 0.01);
        source.stop(now + 0.06);
      }
      sample = play({ type: 'sample' }, { harmony });
    }, 180);
  }

  return {
    wake,
    play,
    preview,
    /** Follow a beat and a key, or null to stand alone. */
    follow(next) { clock = next; },
    get voices() { return playing.size; },
    /** Where the music plugs in, once there is sound at all. */
    get bus() { return ctx && { ctx, music: out.music, room: out.musicRoom }; },
  };
}
