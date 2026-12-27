import { describe, expect, it } from 'vitest';
import { SCENES, placesOf, skyAt, skyColors } from '../src/dream.js';
import { PHRASES, TAUNTS, taunt } from '../src/phrases.js';

describe('the bonus world', () => {
  it.each(SCENES.map((s) => [`${s.sky}, ${s.dance}, ${s.cast}`, s]))('%s fills the screen at any moment', (_, scene) => {
    for (const color of skyColors(scene)) {
      for (const v of color) expect(v).toBeGreaterThan(120); // pale enough to see a black ball on
    }
    for (const t of [0, 1.7, 12]) {
      for (const x of [-60, 0, 33]) expect([0, 1, 2, 3, 4, 5, 6, 7]).toContain(skyAt(scene, x, -x, t));
      // Somebody in every quarter, and not so many that a phone would struggle.
      const places = placesOf(scene, 250, t);
      for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        expect(places.some(([x, y]) => x * i > 0 && y * j > 0)).toBe(true);
      }
      expect(places.length).toBeLessThan(250);
    }
  });
});

describe('what the game says', () => {
  it('fits', () => {
    for (const line of PHRASES) expect(line.length).toBeLessThanOrEqual(16);
    for (const line of TAUNTS) expect(line.length).toBeLessThanOrEqual(20);
    expect(new Set(TAUNTS).size).toBe(TAUNTS.length);
  });

  it('never repeats a taunt straight away', () => {
    let before;
    for (let i = 0; i < 300; i++) {
      const line = taunt();
      expect(line).not.toBe(before);
      before = line;
    }
  });
});
