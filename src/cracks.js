// CRACKS that start where the ball hit and keep growing.
import { clamp, rng, smoothstep } from './math.js';

/**
 * A BRANCHING RANDOM WALK
 *
 * A crack runs straight for a bit, turns by a small random angle, and goes on:
 * a random walk. Now and then it forks, and the fork is a walk of its own,
 * thinner and shorter. The same rule at every size is what makes a FRACTAL, and
 * it is why real cracks, rivers and lightning look alike.
 *
 *      ____/\____            \__
 *         \      \___/\__ ___/      * = where it was hit
 *          \__       *
 *
 * Each piece knows how far along its crack it begins (`from`). Showing only what
 * lies within some distance of the hit is then enough to make it all grow.
 *
 * x and y count from the brick's bottom-left corner.
 */
export function planCracks(seed, w, h, at, below) {
  const random = rng(seed);
  const pieces = [];
  const start = { x: clamp(at, 0.04, 0.96) * w, y: below ? 0 : h };
  const inward = below ? 1 : -1;
  // Four main cracks: two run along the brick to its ends, two cut across it.
  // `aim` is the way a crack wants to go, `stray` how far it is off that now.
  const tips = [0, Math.PI, 1.1 * inward, (Math.PI - 1.2) * inward].map((aim, k) => ({
    ...start, aim, stray: k < 2 ? 0.5 * inward * (k ? -1 : 1) : 0, from: 0, wide: 1, left: k < 2 ? w : h * 2, long: k < 2,
  }));

  while (tips.length && pieces.length < 90) {
    const tip = tips.shift();
    const length = 3 + random() * 7;
    // Keep part of the old bend and add a new one: jagged, but never curling up.
    let stray = tip.stray * 0.3 + (random() - 0.5) * 1.9;
    const angle = tip.aim + stray;
    const x = clamp(tip.x + Math.cos(angle) * length, 0, w);
    const wild = tip.y + Math.sin(angle) * length;
    const y = clamp(wild, 0, h);
    if (y !== wild) stray = -stray; // long cracks turn back at the edge
    const real = Math.hypot(x - tip.x, y - tip.y);
    pieces.push({ x0: tip.x, y0: tip.y, x1: x, y1: y, from: tip.from, length: real, wide: tip.wide });

    const next = { x, y, from: tip.from + real };
    const left = tip.left - length;
    const stopped = x === 0 || x === w || left <= 0 || (y !== wild && !tip.long);
    if (!stopped) tips.push({ ...tip, ...next, stray, left });
    if (!stopped && random() < 0.34 && tip.wide > 0.5) {
      const side = random() < 0.5 ? 1 : -1;
      tips.push({
        ...next, aim: angle + side * (0.7 + random() * 0.6), stray: 0, wide: tip.wide * 0.65, left: h * (0.7 + random()), long: false,
      });
    }
  }
  return { pieces, reach: Math.max(...pieces.map((p) => p.from + p.length)) };
}

/**
 * How far cracks have run after `age` seconds, as a share of their full reach.
 * Stone gives way in jumps, not smoothly, so the first burst comes in four
 * jerks. After that they creep on, ever more slowly: 1 - e^(-t).
 */
export function crackReach(age) {
  const jerks = 4;
  const t = clamp(age / 0.55, 0, 1) * jerks;
  const step = Math.min(jerks, Math.floor(t) + smoothstep(((t % 1) - 0.5) * 2));
  return 0.5 * (step / jerks) + 0.5 * (1 - Math.exp(-Math.max(0, age - 0.55) / 3.5));
}

/** They open a little as well: from a hairline to a thin line in some ten seconds. */
export const crackWidth = (age) => 0.35 + 0.3 * (1 - Math.exp(-age / 5));

export const TRICKLE = 2.3; // seconds between a few grains falling out
