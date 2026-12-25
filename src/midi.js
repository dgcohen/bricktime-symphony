// READING AND WRITING MIDI FILES. No browser objects, so it is tested in Node.
//
// A MIDI file holds no sound, only what to play: which key goes down, how hard,
// and how long until the next thing happens.

/**
 * NUMBERS OF ANY LENGTH, seven bits at a time
 * Waiting times are usually small and sometimes huge. So each byte carries 7 bits
 * and its top bit says "more to come". That is counting in base 128:
 *     200 = 1 · 128 + 72   ->   1000 0001   0100 1000
 */
export function toSevens(n) {
  const bytes = [n & 127];
  while ((n >>= 7) > 0) bytes.unshift((n & 127) | 128);
  return bytes;
}

/**
 * @param {ArrayBuffer | Uint8Array} file
 * @returns {{ seconds: number, beat: number, notes: { at: number, long: number, note: number, loud: number, channel: number }[] }}
 *   times in seconds, loud 0..1, channel 1..16. `seconds` is the length of one
 *   round, up to the end of its last bar.
 */
export function readMidi(file) {
  const b = file instanceof Uint8Array ? file : new Uint8Array(file);
  let p = 0;
  const big = (n) => { let v = 0; while (n--) v = v * 256 + b[p++]; return v; };
  const sevens = () => { let v = 0; let x; do { x = b[p++]; v = v * 128 + (x & 127); } while (x & 128); return v; };
  const word = () => String.fromCharCode(b[p++], b[p++], b[p++], b[p++]);

  if (word() !== 'MThd') throw new Error('This is not a MIDI file.');
  const headerEnd = big(4) + p;
  big(2); // the format: one track or many, which is handled the same way
  const tracks = big(2);
  const perBeat = big(2);
  if (perBeat & 0x8000) throw new Error('This MIDI file counts in film frames. Export it with ticks per beat.');
  p = headerEnd;

  const notes = [];
  const tempos = [{ tick: 0, beat: 0.5 }]; // seconds per beat; 120 a minute unless told
  let bar = 4 * perBeat;
  for (let t = 0; t < tracks && p < b.length; t++) {
    const kind = word();
    const end = big(4) + p;
    if (kind !== 'MTrk') { p = end; t--; continue; }
    let tick = 0;
    let status = 0;
    const held = new Map();
    while (p < end) {
      tick += sevens();
      if (b[p] & 128) status = b[p++]; // otherwise the same kind of event as before
      if (status === 0xff) { // about the file, not a note
        const what = b[p++];
        const next = sevens() + p;
        if (what === 0x51) tempos.push({ tick, beat: big(3) / 1e6 });
        if (what === 0x58 && tick === 0) bar = (b[p] * 4 * perBeat) / 2 ** b[p + 1];
        p = next;
      } else if (status >= 0xf0) p = sevens() + p; // settings for one brand of synthesizer
      else {
        const type = status >> 4;
        const channel = (status & 15) + 1;
        const one = b[p++];
        const two = type === 0xc || type === 0xd ? 0 : b[p++];
        if (type !== 9 && type !== 8) continue;
        const key = channel * 128 + one;
        const open = held.get(key);
        if (open) open.end = tick; // released, or struck again
        held.delete(key);
        if (type === 9 && two > 0) {
          const note = { tick, end: tick + perBeat, note: one, loud: two / 127, channel };
          held.set(key, note);
          notes.push(note);
        }
      }
    }
    p = end;
  }

  /**
   * TICKS TO SECONDS
   * A tempo holds until the next one, so time is a line with corners. Add up the
   * length of every stretch before this tick, each at its own speed.
   */
  tempos.sort((x, y) => x.tick - y.tick);
  const time = (tick) => tempos.reduce((sum, { tick: from, beat }, k) => {
    const to = Math.min(tick, tempos[k + 1]?.tick ?? Infinity);
    return sum + (Math.max(0, to - from) / perBeat) * beat;
  }, 0);

  const last = notes.reduce((m, n) => Math.max(m, n.end), 0);
  return {
    seconds: time(Math.max(1, Math.ceil(last / bar - 0.02)) * bar),
    beat: (tempos.findLast((t) => t.tick === 0) ?? tempos[0]).beat, // seconds, at the start
    notes: notes
      .map((n) => ({ at: time(n.tick), long: time(n.end) - time(n.tick), note: n.note, loud: n.loud, channel: n.channel }))
      .sort((x, y) => x.at - y.at),
  };
}

/** @param {{ tempo: number, root?: number, tracks: { name: string, channel: number, notes: { beat: number, long: number, note: number, loud: number }[] }[] }} score */
export function writeMidi({ tempo, tracks, root = 0 }) {
  const perBeat = 480;
  const text = (s) => [...s].map((c) => c.charCodeAt(0));
  const four = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const chunk = (events) => {
    let before = 0;
    const body = events.sort((x, y) => x.tick - y.tick || x.order - y.order)
      .flatMap(({ tick, bytes }) => {
        const wait = toSevens(tick - before);
        before = tick;
        return [...wait, ...bytes];
      });
    body.push(0, 0xff, 0x2f, 0); // end of track
    return [...text('MTrk'), ...four(body.length), ...body];
  };
  const about = (what, bytes) => ({ tick: 0, order: 0, bytes: [0xff, what, bytes.length, ...bytes] });
  const head = chunk([
    about(0x51, four(Math.round(6e7 / tempo)).slice(1)),
    about(0x58, [4, 2, 24, 8]), // 4/4
    // Sharps (or flats, below zero): C Dorian has two flats, and each fifth up adds a sharp.
    about(0x59, [(((root * 7 + 4) % 12) - 6) & 255, 1]),
  ]);
  const parts = tracks.map(({ name, channel, notes }) => chunk([
    about(0x03, text(name)),
    ...notes.flatMap(({ beat, long, note, loud }) => [
      { tick: Math.round(beat * perBeat), order: 2, bytes: [0x90 + channel - 1, note, Math.round(loud * 127)] },
      { tick: Math.round((beat + long) * perBeat), order: 1, bytes: [0x80 + channel - 1, note, 0] },
    ]),
  ]));
  return Uint8Array.from([
    ...text('MThd'), ...four(6), 0, 1, 0, parts.length + 1, perBeat >> 8, perBeat & 255, ...head, ...parts.flat(),
  ]);
}
