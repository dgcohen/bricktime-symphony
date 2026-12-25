import { describe, expect, it } from 'vitest';
import {
  MAX_BOUNCE, fold, halfRadius, keepSteep, paddleBounce, oklch, reflect, semitone, smoothstep, splitVelocities,
  decay, sweepBox, sweepCircle,
} from '../src/math.js';

const box = { x: 100, y: 100, w: 76, h: 13 };

describe('bounces', () => {
  it('reflects off a floor and a 45 degree slope', () => {
    expect(reflect(3, -4, 0, 1)).toEqual({ x: 3, y: 4 });
    const v = reflect(0, -1, Math.SQRT1_2, Math.SQRT1_2);
    expect(v.x).toBeCloseTo(1);
    expect(v.y).toBeCloseTo(0);
  });
  it('steers by where the paddle was hit and keeps the speed', () => {
    expect(paddleBounce(0, 300).x).toBeCloseTo(0);
    const v = paddleBounce(1, 300);
    expect(Math.atan2(v.x, v.y)).toBeCloseTo(MAX_BOUNCE);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(300);
  });
  it('raises shallow paths without changing speed or direction', () => {
    const v = keepSteep(-300, -1, 300);
    expect(v.x).toBeLessThan(0);
    expect(v.y).toBeCloseTo(-60);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(300);
  });
});

describe('sweepBox', () => {
  it('finds the exact time a ball reaches a face', () => {
    expect(sweepBox(138, 50, 0, 100, 6, box, 1)).toEqual({ t: 0.44, nx: 0, ny: -1 });
  });
  it('does not tunnel through a thin brick, however fast', () => {
    expect(sweepBox(138, 0, 0, 1e6, 6, box, 1)).toMatchObject({ ny: -1 });
  });
  it('treats corners as round', () => {
    // Path x = 96 is 4 left of the box: inside r = 6, so it clips the corner.
    const hit = sweepBox(96, 50, 0, 100, 6, box, 1);
    expect(hit.nx).toBeCloseTo(-4 / 6);
    expect(Math.hypot(hit.nx, hit.ny)).toBeCloseTo(1);
    // This diagonal crosses the grown square's corner but misses the curve.
    expect(sweepBox(90, 99, 10, -10, 6, box, 1)).toBeNull();
  });
  it('ignores misses, late hits and things behind', () => {
    expect(sweepBox(50, 50, 0, 100, 6, box, 1)).toBeNull();
    expect(sweepBox(138, 50, 0, 100, 6, box, 0.1)).toBeNull();
    expect(sweepBox(138, 50, 0, -100, 6, box, 1)).toBeNull();
  });
  it('agrees with brute force on random paths', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 400; i++) {
      const [px, py] = [40 + rnd() * 200, 40 + rnd() * 140];
      const [vx, vy] = [(rnd() - 0.5) * 400, (rnd() - 0.5) * 400];
      const gapAt = (t) => {
        const [x, y] = [px + vx * t, py + vy * t];
        return Math.hypot(x - Math.min(176, Math.max(100, x)), y - Math.min(113, Math.max(100, y))) - 6;
      };
      if (gapAt(0) <= 0) continue;
      let brute = null;
      for (let t = 0; t <= 1; t += 0.0005) if (gapAt(t) < -0.02) { brute = t; break; }
      const hit = sweepBox(px, py, vx, vy, 6, box, 1);
      if (brute !== null) {
        expect(hit).not.toBeNull();
        expect(Math.abs(gapAt(hit.t))).toBeLessThan(1e-6);
        expect(hit.t).toBeLessThanOrEqual(brute);
      }
    }
  });
});

describe('rocks', () => {
  it('solves the circle quadratic', () => {
    expect(sweepCircle(0, -100, 0, 50, 20, 5)).toEqual({ t: 1.6, nx: 0, ny: -1 });
    expect(sweepCircle(30, -100, 0, 50, 20, 5)).toBeNull();
  });
  it('splits with area and momentum conserved', () => {
    expect(2 * halfRadius(28) ** 2).toBeCloseTo(28 ** 2);
    const [a, b] = splitVelocities(10, -5, 0.6, 0.8, 45);
    expect(a.x + b.x).toBeCloseTo(20);
    expect(a.y + b.y).toBeCloseTo(-10);
  });
});

it('folds a path back between the walls', () => {
  expect(fold(700, 0, 640)).toBe(580);
  expect(fold(-50, 0, 640)).toBe(50);
  expect(fold(1300, 0, 640)).toBe(20);
});

it('doubles the frequency every 12 semitones', () => {
  expect(semitone(12)).toBeCloseTo(880);
});

it('converts OKLCH to linear RGB', () => {
  oklch(1, 0, 0).forEach((x) => expect(x).toBeCloseTo(1, 3));
  const red = oklch(0.62796, 0.25768, 29.234); // pure sRGB red
  [1, 0, 0].forEach((x, i) => expect(red[i]).toBeCloseTo(x, 2));
});

describe('fragments', () => {
  it('slows by the same amount at any frame rate', () => {
    expect(decay(3, 0.1) ** 2).toBeCloseTo(decay(3, 0.2));
  });
  it('eases from 0 to 1', () => {
    expect([smoothstep(-1), smoothstep(0.5), smoothstep(2)]).toEqual([0, 0.5, 1]);
  });
});
