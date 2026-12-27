// WORDS THAT STRETCH
//
// Everything written on the board: points, stack counts and headlines. It is
// ordinary page text in Archivo, a font whose letters can be any width.
import { lerp, smoothstep } from './math.js';
import { INTRO } from './view.js';

// THE TWO FACES THE BOARD WRITES IN. Both are variable fonts with a width axis,
// which is what makes a word able to fill its box: `narrow` and `wide` are the
// font's own limits in percent, and `cap` is the height of a capital letter as a
// share of the font size. Only the title screen asks for the serif.
export const FACES = {
  sans: { family: 'Archivo', narrow: 62, wide: 125, weight: 800, cap: 0.686 },
  serif: { family: 'Roboto Serif', narrow: 50, wide: 150, weight: 500, cap: 0.71 },
};

const GHOST = 0.46; // how much of its brightness each trail keeps from the one in front
const LAG = 0.055; // how far back in time each trail is drawn, in seconds

/** Widths of one letter at both limits, for a font size of 1. Measured once. */
const known = new Map();
function widthsOf(face, letter) {
  const key = `${face.family} ${letter}`;
  if (!known.has(key)) {
    const probe = document.createElement('span');
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${face.weight} 200px '${face.family}'`;
    probe.textContent = letter;
    document.body.append(probe);
    known.set(key, [face.narrow, face.wide].map((w) => {
      probe.style.fontStretch = `${w}%`;
      return probe.getBoundingClientRect().width / 200;
    }));
    probe.remove();
  }
  return known.get(key);
}

/**
 * SHARING OUT A FIXED TOTAL
 * Give everyone a weight, then multiply each by total / (sum of the weights). The
 * shares keep their proportions and always add up to exactly the total. So when
 * one letter widens the others give way, and the word never leaves its box.
 * The weights follow a sine wave that travels along the word.
 */
export function shares(base, total, seconds, amount, phase = 0) {
  const weights = base.map((b, i) => b * (1 + 0.72 * amount * Math.sin(seconds * 1.5 - i * 0.85 + phase)));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => (w * total) / sum);
}

/** A word that fills its box from edge to edge while its letters trade widths. */
export class StretchWord {
  /**
   * @param {{face?: keyof FACES, trails?: number}} [how] `trails` draws the word
   *   again behind itself as it was a moment ago, each copy fainter than the last.
   */
  constructor(host, text, phase = 0, { face = 'sans', trails = 0 } = {}) {
    this.host = host;
    this.phase = phase;
    this.face = FACES[face];
    this.letters = [...text.toUpperCase()];
    host.classList.add('stretch', face);
    host.setAttribute('aria-label', text);
    // One group of letters per copy, the oldest trail first and the live word
    // last, so the word itself is drawn over its own wake.
    this.groups = Array.from({ length: trails + 1 }, () => {
      const group = document.createElement('span');
      group.className = 'group';
      group.append(...this.letters.map((letter) => {
        const span = document.createElement('span');
        span.textContent = letter;
        span.setAttribute('aria-hidden', 'true');
        return span;
      }));
      return group;
    });
    host.replaceChildren(...this.groups);
    // Spaces count double, so that words stay apart even where the wave is narrow.
    this.widths = this.letters.map((letter) => widthsOf(this.face, letter).map((w) => (letter === ' ' ? w * 2 : w)));
    this.written = this.groups.map(() => []);
    this.fit(0, 0);
  }

  /**
   * @param {number} amount how far widths may swing, 0..1
   * @param {number} vivid 0 muted, 1 bright
   * @param {{width: number, height: number}} [box] the host's size, when the
   *   caller has just set it: measuring it here would force a fresh layout.
   */
  fit(seconds, amount, vivid = 0, box) {
    const clientWidth = box?.width ?? this.host.clientWidth;
    const clientHeight = box?.height ?? this.host.clientHeight;
    if (!clientWidth) return;
    const size = clientHeight / this.face.cap;
    // At rest the word still has rhythm: a wave that stands still.
    const swing = Math.max(amount, 0.55);
    const time = amount ? seconds : 0.6;
    const last = this.groups.length - 1;
    this.groups.forEach((group, g) => {
      const back = last - g; // 0 is the word itself; 1 and up are its wake
      // A standing wave has no wake, so in calm the trails are simply not drawn.
      const shown = back === 0 ? 1 : amount ? GHOST ** back : 0;
      if (group.style.opacity !== `${shown}`) group.style.opacity = `${shown}`;
      if (!shown) return;
      this.write(g, time - back * LAG, size, clientWidth, swing, amount, vivid);
    });
  }

  /** Lay one copy of the word out across `total`, as it stands at `seconds`. */
  write(g, seconds, size, total, swing, amount, vivid) {
    const group = this.groups[g];
    const written = this.written[g];
    let x = 0;
    shares(this.widths.map(([a, b]) => (a + b) / 2), total, seconds, swing, this.phase).forEach((wide, i) => {
      // First use the font's own widths, which keep the strokes well drawn. Only
      // beyond its limits is the letter itself pulled wider or pressed narrower.
      const [narrowest, widest] = this.widths[i].map((w) => w * size);
      const within = Math.min(1, Math.max(0, (wide - narrowest) / (widest - narrowest)));
      const drawn = lerp(narrowest, widest, within);
      const hue = 25 + (i / this.letters.length) * 330 + this.phase * 40 + (amount ? seconds * 25 : 0);
      const next = [
        `${size}px`,
        `${lerp(this.face.narrow, this.face.wide, within).toFixed(1)}%`,
        `translateX(${x.toFixed(1)}px) scaleX(${(wide / drawn).toFixed(3)})`,
        `oklch(${lerp(0.57, 0.64, vivid)} ${lerp(0.1, 0.17, vivid)} ${hue.toFixed(0)})`,
      ].join('|');
      if (next !== written[i]) {
        const { style } = group.children[i];
        [style.fontSize, style.fontStretch, style.transform, style.color] = next.split('|');
        written[i] = next;
      }
      x += wide;
    });
  }
}

export class Lettering {
  constructor(layer, calm) {
    this.layer = layer;
    this.calm = calm;
    this.clear();
  }

  clear() {
    this.layer.replaceChildren();
    this.times = null;
    this.cry = null;
    this.party = null;
    this.rows = [];
  }

  make(className) {
    const el = document.createElement('div');
    el.className = className;
    this.layer.append(el);
    return el;
  }

  /** Points rise from a visitor, spreading out as they fade. */
  pop({ x, y, points, stack }, world) {
    const el = this.make('pop');
    el.textContent = points.toLocaleString('en-US');
    el.style.left = `${(Math.min(world.w - 50, Math.max(50, x)) / world.w) * 100}%`;
    el.style.bottom = `${(y / world.h) * 100}%`;
    el.style.fontSize = `${Math.min(18 + stack * 1.5, 44)}px`;
    el.style.color = `oklch(0.55 0.13 ${(stack * 47) % 360})`;
    const rise = this.calm ? 0 : -50;
    el.animate([
      { fontStretch: '62%', opacity: 1, transform: 'none' },
      { fontStretch: '125%', opacity: 1, transform: `translateY(${rise * 0.8}px)`, offset: 0.55 },
      { fontStretch: '125%', opacity: 0, transform: `translateY(${rise}px)` },
    ], { duration: 1100, easing: 'ease-out' }).finished.then(() => el.remove(), () => {});
  }

  /** A few words for a new level, stretched across the board for a moment. */
  announce(words) {
    this.notice?.host.remove();
    const host = this.make('headline');
    Object.assign(host.style, { width: '92%', left: '4%', bottom: '30%', height: '13%' });
    this.notice = new StretchWord(host, words, 2);
    host.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], 2200)
      .finished.then(() => host.remove(), () => {});
  }

  /** The stack broke. The taller it was, the louder the cry. */
  ohNo({ count }) {
    this.cry?.host.remove();
    const host = this.make('headline');
    const grand = Math.min(1, (count - 1) / 4);
    const wide = lerp(24, 52, grand) * (this.layer.clientWidth < 600 ? 1.35 : 1);
    Object.assign(host.style, { width: `${wide}%`, right: '3%', bottom: '26%', height: `${lerp(6, 13, grand)}%` });
    this.cry = new StretchWord(host, 'Oh no!', 1);
    const drop = this.calm ? 'none' : 'translateY(70%) rotate(-5deg)';
    host.animate([
      { opacity: 0, transform: this.calm ? 'none' : 'scaleY(0.1)' },
      { opacity: 1, transform: 'none', offset: 0.12 },
      { opacity: 1, transform: 'none', offset: 0.65 },
      { opacity: 0, transform: drop },
    ], { duration: 1700, easing: 'ease-out' }).finished.then(() => host.remove(), () => {});
  }

  /** Follow the canvas, then write the count and any headline. */
  draw(game, view) {
    const { cssWidth: w, cssHeight: h } = view;
    if (w !== this.w || h !== this.h) {
      Object.assign(this.layer.style, { width: `${w}px`, height: `${h}px` });
      this.w = w;
      this.h = h;
    }
    const unit = w / game.world.w; // screen pixels per world unit

    this.drawTimes(game, view, unit);
    if (this.cry?.host.isConnected) this.cry.fit(performance.now() / 350, this.calm ? 0 : 1, 1);

    if (this.notice?.host.isConnected) this.notice.fit(performance.now() / 1000, this.calm ? 0 : 1, 0.6);
    this.drawSuper(view.party, w, h, game.world, view.hot);
  }

  /** "×7" beside the top of the stack, swaying along with it. */
  drawTimes({ settings, stack: { count }, world }, view, unit) {
    if (!settings.powers || !count) {
      this.times?.remove();
      this.times = null;
      return;
    }
    this.times ??= this.make('times');
    const { x, y } = view.tower(count - 1);
    this.times.textContent = `×${count}`;
    Object.assign(this.times.style, {
      right: `${(world.w - x + 14) * unit}px`,
      bottom: `${y * unit}px`,
      fontSize: `${Math.max(15, (13 + count * 2.8) * unit)}px`,
      fontStretch: `${lerp(75, 125, count / 6)}%`,
      color: `oklch(0.55 0.15 ${(count * 47) % 360})`,
    });
  }

  drawSuper(party, w, h, { w: worldW, h: worldH }, hot) {
    if (party !== this.party) {
      for (const el of [...this.rows.map((r) => r.host), this.beams, this.bonus, this.more]) el?.remove();
      this.party = party;
      this.rows = [];
      if (!party) return;
      this.notice?.host.remove(); // one headline at a time
      if (!this.calm) {
        this.beams = this.make('beams');
        this.layer.prepend(this.beams); // behind every word
        // SUNBEAMS: a gradient that runs round a point like a clock hand, coloured
        // for half of every slice and empty for the other half. Built once here and
        // then turned by a CSS animation, which the browser can do without redrawing
        // it. Rewriting the gradient every frame meant repainting the whole board.
        const count = Math.round(lerp(10, 22, party.heat));
        const slice = 360 / count;
        const wedges = Array.from({ length: count }, (_, k) => {
          const color = `oklch(0.85 0.1 ${(k * slice).toFixed(0)} / ${lerp(0.4, 0.7, party.heat)})`;
          return `${color} ${k * slice}deg ${k * slice + slice / 2}deg, transparent ${k * slice + slice / 2}deg ${(k + 1) * slice}deg`;
        });
        // A square centred on where it happened, wide enough that turning it never
        // uncovers a corner of the board.
        const at = { x: (party.x / worldW) * w, y: (1 - party.y / worldH) * h };
        const reach = Math.max(...[[0, 0], [w, 0], [0, h], [w, h]].map(([px, py]) => Math.hypot(px - at.x, py - at.y)));
        Object.assign(this.beams.style, {
          left: `${at.x - reach}px`,
          top: `${at.y - reach}px`,
          width: `${reach * 2}px`,
          height: `${reach * 2}px`,
          background: `conic-gradient(${wedges.join(', ')})`,
          animationDuration: `${(360 / lerp(20, 60, party.heat)).toFixed(1)}s`,
        });
      }
      const lines = party.kind === 'super' ? ['POWER UP', 'SUPER'] : ['POWER UP']; // from the bottom up
      lines.forEach((text, k) => {
        const host = this.make('headline');
        host.style.width = `${w * 0.96}px`;
        host.style.left = `${w * 0.02}px`;
        this.rows.push(new StretchWord(host, text, k * 1.7));
      });
      this.bonus = this.make('bonus');
      this.more = this.make('bonus');
    }
    if (!party) return;

    const { age, heat, bonus, multiplier } = party;
    const alpha = 1 - smoothstep((age - INTRO + 0.7) / 0.7);
    const open = this.calm ? 1 : smoothstep(age / 0.45); // unfolds from a thin line
    const amount = this.calm ? 0 : lerp(0.7, 1, heat);
    const n = this.rows.length;
    if (!this.calm) this.beams.style.opacity = Math.max(1 - smoothstep((age - 0.8) / 1.6), 0.45 * hot);
    const gap = h * 0.015;
    const all = h * Math.min(0.5, 0.2 + n * 0.075) - gap * (n - 1);
    // The lines trade heights in the same way as the letters trade widths.
    const heights = shares(this.rows.map(() => 1), all, age, n > 1 ? amount : 0, 1);
    let y = h * 0.27;
    this.rows.forEach((row, k) => {
      const tall = Math.max(2, heights[k] * open);
      Object.assign(row.host.style, { bottom: `${y}px`, height: `${tall}px`, opacity: alpha });
      row.fit(age * lerp(1.2, 2.2, heat), amount, 1, { width: w * 0.96, height: tall });
      y += heights[k] + gap;
    });

    const counted = Math.round((bonus * smoothstep((age - 0.3) / 1.1)) / 10) * 10;
    this.bonus.textContent = `+${counted.toLocaleString('en-US')}`;
    this.more.textContent = `Score ×${multiplier}`;
    const line = Math.min(h * 0.075, w * 0.09);
    const later = smoothstep((age - 1.1) / 0.4);
    Object.assign(this.bonus.style, {
      bottom: `${h * 0.27 - line * 1.15}px`, fontSize: `${line}px`, opacity: alpha, fontStretch: `${lerp(62, 125, smoothstep(age / 1.4))}%`,
    });
    Object.assign(this.more.style, {
      bottom: `${h * 0.27 - line * 1.95}px`, fontSize: `${line * 0.6}px`, opacity: alpha * later, fontStretch: `${lerp(62, 125, later)}%`,
    });
  }
}
