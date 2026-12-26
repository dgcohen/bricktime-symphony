import { describe, expect, it } from 'vitest';
import { planCity, sceneOf } from '../src/city.js';
import { LANDMARK_ART, LANDMARK_NAMES, landmarksFor } from '../src/landmarks.js';

const SCENES = ['city', 'mars', 'wet'];
const LETTERS = ['#', ':', 'o', '.'];

describe('landmarks', () => {
  it.each(Object.entries(LANDMARK_ART))('%s is a rectangle of known characters', (_, { rows, scene }) => {
    expect(rows.length).toBeGreaterThan(3);
    for (const row of rows) {
      expect(row).toHaveLength(rows[0].length);
      for (const letter of row) expect(LETTERS).toContain(letter);
    }
    expect(SCENES).toContain(scene);
  });

  it('has enough of them, and some for every scene', () => {
    expect(LANDMARK_NAMES.length).toBeGreaterThanOrEqual(50);
    for (const scene of SCENES) expect(landmarksFor(scene).length).toBeGreaterThanOrEqual(5);
  });

  it('draws two or three on every level, whatever the scene', () => {
    const seen = new Set();
    for (let seed = 1; seed <= 150; seed++) {
      const named = planCity(seed, 150, 105).filter((p) => p.landmark);
      const names = new Set(named.map((p) => p.landmark));
      expect(names.size).toBeGreaterThanOrEqual(2);
      expect(names.size).toBeLessThanOrEqual(3);
      for (const name of names) seen.add(name);
    }
    expect(seen.size).toBeGreaterThan(20); // and not the same two every time
  });

  it('keeps every landmark inside the layer that holds it', () => {
    const high = 105;
    const limits = [0.62, 0.44, 0.26].map((share) => high * share);
    for (let seed = 1; seed <= 60; seed++) {
      for (const part of planCity(seed, 150, high)) {
        if (part.landmark) expect(part.y + part.h).toBeLessThanOrEqual(limits[part.layer]);
      }
    }
  });

  it('visits the other scenes now and then, but mostly the city', () => {
    const counts = {};
    for (let seed = 1; seed <= 400; seed++) counts[sceneOf(seed)] = (counts[sceneOf(seed)] ?? 0) + 1;
    expect(counts.city).toBeGreaterThan(250);
    for (const scene of SCENES) expect(counts[scene]).toBeGreaterThan(10);
  });
});
