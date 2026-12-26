import { describe, expect, it } from 'vitest';
import { BOSS, CHOICES, FAMILIES, ROUND, SEASONS, POWER, PADDLE_Y, SLIDERS, STEP, defaultSettings, familyOf, worldFor } from '../src/config.js';
import { Game } from '../src/game.js';
import { BOSSES } from '../src/bosses.js';
import { cityColor, planCity } from '../src/city.js';
import { crackReach, crackWidth, planCracks } from '../src/cracks.js';
import { shares } from '../src/lettering.js';
import { LEVELS } from '../src/levels.js';
import { PATTERN_NAMES } from '../src/patterns.js';
import { ART, PALETTE, spriteFor } from '../src/sprites.js';

// Repeatable random numbers (a linear congruential generator).
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const make = (extra = {}, seed = 42, world = worldFor(4, 3)) =>
  new Game({ settings: { ...defaultSettings(), ...extra }, rng: seeded(seed), world });

describe('levels', () => {
  it.each(LEVELS)('$name is well formed', (level) => {
    expect(level.rows.length).toBeLessThanOrEqual(11);
    for (const row of level.rows) {
      expect(row).toMatch(/^[roygcbpk#@X*.]{8,16}$/);
      expect(row).toHaveLength(level.rows[0].length);
    }
  });

  // The autopilot plays every level to the end, checking the ball all the way.
  const SHAPES = { wide: worldFor(16, 9), phone: worldFor(375, 620) };
  const runs = LEVELS.flatMap((l, i) => Object.keys(SHAPES).map((shape) => [l.name, shape, i]));
  it.each(runs)('%s can be finished in a %s window', (_, shape, index) => {
    const rng = seeded(index + 5);
    const { w, h } = SHAPES[shape];
    const game = make({}, index + 1, SHAPES[shape]);
    game.start(index);
    game.lives = Infinity;
    let aim = 0;
    let steps = 0;
    const limit = (20 * 60) / STEP;
    while (game.level === index && game.state !== 'won' && steps++ < limit) {
      if (game.state === 'ready') game.launch();
      game.step(STEP, game.autopilot(aim));
      for (const e of game.events.splice(0)) if (e.type === 'paddle') aim = rng() * 1.8 - 0.9;
      const { x, y } = game.ball;
      if (!(x > 0 && x < w && y < h)) throw new Error(`ball escaped to ${x}, ${y}`);
    }
    expect(game.level > index || game.state === 'won').toBe(true);
  }, 60_000);
});

describe('play', () => {
  it('waits on the paddle until launched', () => {
    const game = make();
    game.step(STEP, 100);
    expect(game.ball.x).toBe(game.paddle.x);
    game.launch();
    game.step(STEP, 100);
    expect(game.ball.vy).toBeGreaterThan(0);
  });

  it.each([SLIDERS.paddleW.min, SLIDERS.paddleW.max])('bounces off a paddle %i wide', (paddleW) => {
    const game = make({ paddleW });
    game.launch();
    Object.assign(game.ball, { x: 320 + paddleW / 2 - 2, y: 100, vx: 0, vy: -300 });
    for (let i = 0; i < 100; i++) game.step(STEP, 320);
    expect(game.ball.vy).toBeGreaterThan(0);
    expect(game.ball.vx).toBeGreaterThan(0);
  });

  it('keeps every paddle size inside the walls', () => {
    const game = make({ paddleW: SLIDERS.paddleW.max });
    for (let i = 0; i < 200; i++) game.step(STEP, 5000);
    expect(game.paddle.x).toBeCloseTo(game.world.w - SLIDERS.paddleW.max / 2);
  });

  it('counts down balls, then ends', () => {
    const game = make();
    for (let i = 0; i < 3; i++) {
      game.launch();
      Object.assign(game.ball, { x: 600, y: PADDLE_Y, vx: 0, vy: -300 });
      for (let s = 0; s < 60; s++) game.step(STEP, 50);
    }
    expect(game.state).toBe('over');
    expect(game.lives).toBe(0);
  });

  it('cracks stone first and never breaks steel', () => {
    const game = make();
    game.loadLevel(5);
    game.build(['X#@r']);
    const steel = game.bricks.find((b) => b.kind === 'X');
    const before = game.bricks.length;
    for (let i = 0; i < 10; i++) game.hitBrick(steel);
    expect(game.bricks.length).toBe(before);
    for (const [kind, hits] of [['#', 2], ['@', 3]]) {
      const stone = game.bricks.find((b) => b.kind === kind);
      for (let k = 1; k < hits; k++) {
        game.hitBrick(stone);
        expect(game.bricks).toContain(stone);
        expect(stone.cracks).toHaveLength(k);
      }
      game.hitBrick(stone);
      expect(game.bricks).not.toContain(stone);
    }
  });

  it('slices through brick ends and rattles inside the gap', () => {
    const fly = (slice) => {
      const game = make({ slice });
      game.build(Array(8).fill('gggggggg'));
      game.launch();
      const row = game.bricks.filter((b) => b.row === 3);
      game.bricks.splice(game.bricks.indexOf(row[0]), 1); // open one end
      Object.assign(game.ball, { x: 30, y: row[0].y + 6, vx: 280, vy: 60 });
      for (let i = 0; i < 70; i++) game.step(STEP, 320);
      return { game, broken: row.slice(1).filter((b) => !game.bricks.includes(b)).length };
    };
    const on = fly(true);
    expect(on.broken).toBeGreaterThanOrEqual(1);
    expect(on.game.events.some((e) => e.type === 'brick' && e.sliced)).toBe(true);
    expect(on.game.ball.vx).toBeGreaterThan(0); // still going the same way
    expect(on.game.bricks.some((b) => b.row === 4)).toBe(true);
    expect(fly(false).game.ball.vx).toBeLessThan(0); // an ordinary bounce
  });

  it('slices through visitors from every side', () => {
    const fly = (ball, slice) => {
      const game = make({ slice });
      game.build(['XXXXXXXX']);
      game.rocks = [];
      game.launch();
      const rock = game.addRock(320, 200, 3);
      rock.vx = rock.vy = 0;
      Object.assign(game.ball, ball);
      for (let i = 0; i < 0.3 / STEP; i++) game.step(STEP, 100);
      expect(game.rocks.includes(rock)).toBe(false); // hit either way
      expect(game.events.find((e) => e.type === 'rock').sliced).toBe(true);
      return game.ball;
    };
    for (const slice of [true, false]) {
      expect(fly({ x: 260, y: 200, vx: 300, vy: 80 }, slice).vx).toBeGreaterThan(0);
      expect(fly({ x: 380, y: 200, vx: -300, vy: 80 }, slice).vx).toBeLessThan(0);
      expect(fly({ x: 320, y: 140, vx: 0.01, vy: 300 }, slice).vy).toBeGreaterThan(0);
      expect(fly({ x: 320, y: 260, vx: 0.01, vy: -300 }, slice).vy).toBeLessThan(0);
    }
  });

  it('bounces off the end of stone and steel', () => {
    const game = make();
    game.build(['##rr']);
    const stone = game.bricks[0];
    game.launch();
    game.ball.vx = 200;
    game.ball.vy = 100;
    game.resolve({ what: 'brick', ref: stone, nx: -1, ny: 0 });
    expect(game.ball.vx).toBeLessThan(0);
  });

  it('reports how hard and where the ball hit', () => {
    const game = make();
    game.launch();
    Object.assign(game.ball, { x: 320 + 45 / 2, y: 60, vx: 0, vy: -300 });
    for (let i = 0; i < 60; i++) game.step(STEP, 320);
    const hit = game.events.find((e) => e.type === 'paddle');
    expect(hit.speed).toBeCloseTo(290, 0); // straight down, so all of it counts
    expect(hit.at).toBeCloseTo(0.75);
    // Skimming a wall: only the sideways part of the velocity counts.
    game.ball.vx = 30;
    game.ball.vy = 280;
    game.resolve({ what: 'wall', nx: -1, ny: 0 });
    expect(game.events.at(-1)).toMatchObject({ type: 'wall', i: 1 });
    expect(game.events.at(-1).speed).toBeCloseTo(30);
  });

  it('celebrates every third brick in one flight', () => {
    const game = make();
    game.launch();
    for (let i = 0; i < 6; i++) game.hitBrick(game.bricks[0]);
    expect(game.events.filter((e) => e.type === 'streak').map((e) => e.count)).toEqual([3, 6]);
  });

  it('goes straight on to the next level with the ball still flying', () => {
    const game = make();
    game.build(Array(8).fill('gggggggg'));
    game.launch();
    // One brick left, high in the wall, with the ball just below it.
    game.bricks = [game.bricks.find((b) => b.row === 3)];
    const [last] = game.bricks;
    Object.assign(game.ball, { x: last.x + 20, y: last.y - 12, vx: 60, vy: 280 });
    let ghost = false;
    for (let i = 0; i < 240 && !(game.level === 1 && !game.arriving); i++) {
      game.step(STEP, 320);
      ghost ||= game.arriving;
    }
    expect(game.level).toBe(1);
    expect(game.state).toBe('play');
    expect(ghost).toBe(true);
    // It ended up trapped above the new wall, which is still complete.
    const top = Math.max(...game.bricks.map((b) => b.y + b.h));
    expect(game.ball.y - game.settings.ballR).toBeGreaterThanOrEqual(top - 1);
    const before = game.bricks.length;
    for (let i = 0; i < 240; i++) game.step(STEP, 320);
    expect(game.bricks.length).toBeLessThan(before); // and works its way down
  });

  it('breaks a big rock into 2, 4, then nothing', () => {
    const game = make({ powers: false }); // plain points
    game.rocks = [];
    game.addRock(300, 200, 3);
    const counts = [];
    for (let i = 0; i < 3; i++) {
      for (const rock of [...game.rocks]) game.hitRock(rock, 0, 1);
      counts.push(game.rocks.length);
    }
    expect(counts).toEqual([2, 4, 0]);
    expect(game.score).toBe(20 + 2 * 50 + 4 * 100);
  });

  it('hides visitors in every level, and only in the marked bricks', () => {
    const game = make();
    const sizes = new Set();
    LEVELS.forEach((_, i) => {
      game.loadLevel(i);
      expect(game.rocks).toHaveLength(0);
      const marked = game.bricks.filter((b) => b.kind === '*');
      expect(marked.length).toBeGreaterThanOrEqual(10);
      marked.forEach((b) => game.hitBrick(b));
      expect(game.rocks).toHaveLength(marked.length);
      game.rocks.forEach((r) => sizes.add(r.size));
    });
    expect([...sizes].sort()).toEqual([1, 2, 3]);
  });

  it('has no rocks when they are switched off', () => {
    const game = make({ rocks: false });
    game.loadLevel(6);
    game.hitBrick(game.bricks.find((b) => b.kind === '*'));
    expect(game.rocks).toHaveLength(0);
  });

  it('keeps everything on the board when the window changes shape', () => {
    const game = make();
    game.loadLevel(1);
    game.step(STEP, 5000);
    game.resize(worldFor(375, 620));
    const { w, h } = game.world;
    for (const b of game.bricks) expect(b.x >= 0 && b.x + b.w <= w && b.y + b.h <= h).toBe(true);
    expect(game.paddle.x + game.settings.paddleW / 2).toBeLessThanOrEqual(w);
    expect(game.ball.x).toBe(game.paddle.x);
  });
});

describe('the boss', () => {
  const meet = (level = ROUND - 1, world) => {
    const game = make({}, 42, world);
    game.loadLevel(level);
    game.launch();
    game.bricks = [];
    game.moveOn();
    return game;
  };
  /** Hit it, wait until it can be hit again, and say what happened. */
  const strike = (game) => {
    game.hitBoss();
    game.boss.hurt = 0;
    return game.events.at(-1).type;
  };

  it('comes after every third level and nowhere else', () => {
    LEVELS.forEach((_, i) => expect(!!meet(i).boss).toBe((i + 1) % ROUND === 0));
  });

  it('takes three hits, then lets you go on to the next round', () => {
    const game = meet();
    expect(game.level).toBe(ROUND - 1);
    expect([strike(game), strike(game), strike(game)]).toEqual(['boss', 'boss', 'felled']);
    game.moveOn();
    expect(game.boss).toBeNull();
    expect(game.level).toBe(ROUND);
    expect(game.bricks.length).toBeGreaterThan(0);
  });

  it('cannot be hurt twice in one moment', () => {
    const game = meet();
    game.hitBoss();
    game.hitBoss();
    expect(game.boss.hits).toBe(BOSS.hits - 1);
    expect(game.events.at(-1).type).toBe('steel');
  });

  it('wins the game when the last one falls', () => {
    const game = meet(LEVELS.length - 1);
    for (let i = 0; i < BOSS.hits; i++) strike(game);
    game.moveOn();
    expect(game.state).toBe('won');
  });

  it('keeps its wounds when you lose a ball', () => {
    const game = meet();
    strike(game);
    game.loseBall();
    expect(game.boss.hits).toBe(BOSS.hits - 1);
  });

  const windows = [['wide', 16, 9], ['phone', 375, 620], ['sideways phone', 844, 390]];
  const stages = windows.flatMap((w) => [3, 2, 1].map((hits) => [...w, hits]));
  it.each(stages)('never traps or swallows the ball (%s, %i:%i, %i hits left)', (_, a, b, hits) => {
    const game = meet(ROUND - 1, worldFor(a, b));
    game.lives = Infinity;
    game.boss.hits = hits;
    game.boss.vx = BOSS.drift[BOSS.hits - hits];
    game.hitBoss = () => { strikes += 1; }; // it never dies, so there is time to look
    let strikes = 0;
    for (let i = 0; i < 90 / STEP; i++) {
      if (game.state === 'ready') game.launch();
      if (i === 45 / STEP) game.startPower('super');
      game.step(STEP, game.autopilot(Math.sin(i / 300)));
      const { x, y } = game.ball;
      const { x: middle, w } = game.bossBox;
      if (middle - w / 2 < 34 || middle + w / 2 > game.world.w - 34) throw new Error('no room to pass');
      if (game.arriving) continue;
      const inside = game.bossBody.some((k) => x > k.x && x < k.x + k.w && y > k.y && y < k.y + k.h);
      if (inside) throw new Error(`ball inside the boss at ${x}, ${y}`);
    }
    expect(strikes).toBeGreaterThan(20);
  }, 60_000);

  it.each(BOSSES)('$name is well drawn', ({ paint, frames, bodies }) => {
    expect(frames).toHaveLength(BOSS.hits);
    for (const rows of frames) {
      for (const row of rows) {
        expect(row).toHaveLength(frames[0][0].length);
        for (const letter of row) expect(['.', ...Object.keys(paint)]).toContain(letter);
      }
    }
    for (const body of bodies) expect(body.length).toBeGreaterThan(rows(frames));
  });
});
const rows = (frames) => frames[0].length;

it('has artwork for every texture in the settings', () => {
  for (const name of Object.keys(CHOICES.texture.options)) expect(PATTERN_NAMES).toContain(name);
});

describe('visitors', () => {
  it.each(Object.entries(ART))('%s are well drawn in three sizes', (_, sizes) => {
    expect(sizes).toHaveLength(3);
    for (const rows of sizes) {
      for (const row of rows) {
        expect(row).toHaveLength(rows[0].length);
        for (const letter of row) expect(['.', ...PALETTE]).toContain(letter);
      }
    }
  });

  it('stay in their family when they split', () => {
    const game = make();
    game.rocks = [];
    game.hitRock(game.addRock(300, 200, 3, 0, 2), 0, 1);
    expect(game.rocks.map((r) => [r.size, r.look])).toEqual([[2, 2], [2, 2]]);
  });

  it('has a drawing for every choice', () => {
    for (const choice of Object.keys(CHOICES.visitors.options)) {
      expect(!!spriteFor(choice, 5, 1)).toBe(true);
    }
  });
});

it('lets visitors leave by the sides, for good', () => {
  const game = make();
  game.rocks = [];
  for (const [x, vx] of [[20, -100], [game.world.w - 20, 100], [300, 0]]) {
    Object.assign(game.addRock(x, 200, 2), { vx, vy: 0 });
  }
  game.drift(0.2);
  expect(game.rocks).toHaveLength(3); // half out still counts
  game.drift(2);
  expect(game.rocks.map((r) => r.x)).toEqual([300]);
});

it('hides one of its season\'s two visitors in every ? brick', () => {
  const pairs = [['snowmen', 'penguins'], ['flowers', 'eggs'], ['suns', 'coconuts'], ['pumpkins', 'ghosts']];
  const seen = new Set();
  for (let seed = 1; seed < 30; seed++) {
    const game = make({}, seed);
    const marked = game.bricks.filter((b) => b.kind === '*');
    const counts = [0, 1, 2, 3].map((s) => marked.filter((b) => b.season === s).length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1); // dealt out evenly
    for (const brick of marked) {
      game.rocks = [];
      game.hitBrick(brick);
      const family = familyOf('mixed', game.rocks[0].look);
      expect(pairs[brick.season]).toContain(family);
      seen.add(family);
    }
  }
  expect(seen.size).toBe(8);
});

describe('the stack', () => {
  const hit = (game, ...looks) => looks.forEach((look) => game.hitRock(game.addRock(300, 200, 1, 0, look), 0, 1));

  it('builds with one family and falls to another', () => {
    const game = make();
    hit(game, 0, 0);
    expect(game.stack).toEqual({ family: 'snowmen', count: 2 });
    expect(game.score).toBe(100 * (1 + 2));
    hit(game, 1);
    expect(game.stack).toEqual({ family: 'penguins', count: 1 });
    expect(game.events.find((e) => e.type === 'toppled')).toMatchObject({ family: 'snowmen', count: 2 });
  });

  it('is a power up at 3 and a super one at 6, never before', () => {
    const game = make();
    hit(game, 2, 2, 0, 2, 2); // four, but broken in the middle
    expect(game.power).toBeNull();
    hit(game, 2);
    expect(game.power).toBe('plain');
    hit(game, 0, 1, 3); // others do no harm while it lasts
    expect(game.stack.count).toBe(3);
    hit(game, 2, 2);
    expect(game.power).toBe('plain');
    hit(game, 2);
    expect(game.power).toBe('super');
    hit(game, 2, 2, 0);
    expect(game.stack.count).toBe(6); // it stands as it is until the power up ends
    for (let i = 0; i < 13 / STEP; i++) game.runSuper(STEP);
    expect(game.stack.count).toBe(0); // and then it is used up
    expect(game.multiplier).toBe(3);
  });

  it('multiplies every point after a power up, bricks too', () => {
    const game = make();
    hit(game, 0, 0, 0);
    const before = game.score;
    game.hitBrick(game.bricks.find((b) => /[a-z]/.test(b.kind)));
    expect(game.score - before).toBe(20);
  });

  it('lasts from level to level but not into a new game', () => {
    const game = make();
    hit(game, 3, 3);
    game.loadLevel(1);
    expect(game.stack.count).toBe(2);
    game.start(0);
    expect(game.stack.count).toBe(0);
  });

  it('can be switched off', () => {
    const game = make({ powers: false });
    hit(game, ...Array(12).fill(0));
    expect(game.score).toBe(1200);
    expect(game.power).toBeNull();
  });

  it('knows every family that has drawings', () => {
    expect(Object.keys(ART)).toEqual([...FAMILIES]);
    expect(FAMILIES).toHaveLength(2 * SEASONS.length);
  });
});

it('shares out a line among its letters exactly', () => {
  for (const seconds of [0, 1.3, 40]) {
    const parts = shares([1, 2, 0.5, 1], 800, seconds, 1);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(800);
    expect(Math.min(...parts)).toBeGreaterThan(0);
  }
});

describe('city', () => {
  it('is the same for the same seed and different for another', () => {
    expect(planCity(5, 200, 120)).toEqual(planCity(5, 200, 120));
    expect(planCity(5, 200, 120)).not.toEqual(planCity(6, 200, 120));
  });

  it('always stays far lighter than the ball and the bricks', () => {
    for (let seed = 1; seed < 30; seed++) {
      for (const part of planCity(seed, 200, 120)) {
        const [r, g, b] = cityColor(part);
        const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b; // how bright it looks, 0..1
        expect((luminance + 0.05) / 0.05).toBeGreaterThan(10); // WCAG contrast with black
      }
    }
  });
});

describe('cracks', () => {
  it('stay inside the brick, start at the hit and reach both ends', () => {
    for (let seed = 1; seed < 60; seed++) {
      const { pieces } = planCracks(seed, 105, 13.5, 0.3, seed % 2 === 0);
      for (const p of pieces) {
        for (const x of [p.x0, p.x1]) expect(x >= 0 && x <= 105).toBe(true);
        for (const y of [p.y0, p.y1]) expect(y >= 0 && y <= 13.5).toBe(true);
      }
      expect(pieces[0].x0).toBeCloseTo(31.5);
      expect(Math.min(...pieces.map((p) => p.x1))).toBeLessThan(15);
      expect(Math.max(...pieces.map((p) => p.x1))).toBeGreaterThan(75);
    }
  });

  it('only ever grow longer and wider', () => {
    for (let t = 0; t < 20; t += 0.02) {
      expect(crackReach(t + 0.02)).toBeGreaterThanOrEqual(crackReach(t));
      expect(crackWidth(t + 0.02)).toBeGreaterThan(crackWidth(t));
    }
    expect(crackReach(0)).toBe(0);
    expect(crackReach(60)).toBeCloseTo(1);
  });

  it('are remembered on the brick that was hit', () => {
    const game = make();
    game.loadLevel(3);
    const stone = game.bricks.find((b) => b.kind === '#');
    Object.assign(game.ball, { x: stone.x + stone.w * 0.25, y: stone.y - 6 });
    game.hitBrick(stone);
    expect(stone.cracks[0].at).toBeCloseTo(0.25);
    expect(stone.cracks[0].below).toBe(true);
  });
});

describe('power ups', () => {
  const begin = (kind = 'plain') => {
    const game = make();
    game.build(['XXXXXXXXXXXX', 'rrrrrrrrrrrr']);
    game.launch();
    game.startPower(kind);
    return game;
  };

  it('is much faster and cannot be lost, even without the paddle', () => {
    const game = begin();
    const normal = game.speed;
    let fastest = 0;
    for (let i = 0; i < 8 / STEP; i++) {
      game.step(STEP, game.ball.x < 320 ? 5000 : -5000); // always out of the way
      fastest = Math.max(fastest, game.speed);
      expect(game.ball.y).toBeGreaterThan(0);
      if (game.bricksLeft < 3) game.build(['XXXXXXXXXXXX', 'rrrrrrrrrrrr']);
    }
    expect(fastest).toBeGreaterThan(normal * 2);
    expect(game.lives).toBe(3);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('ends safely (try %i)', (seed) => {
    const game = begin(seed % 2 ? 'plain' : 'super');
    game.rng = seeded(seed);
    game.ball.vx = seed * 60 - 250;
    let ended = null;
    let lost = null;
    for (let t = 0; t < 60 && lost === null; t += STEP) {
      game.step(STEP, game.ball.x < 320 ? 5000 : -5000);
      if (game.bricksLeft < 3) game.build(['XXXXXXXXXXXX', 'rrrrrrrrrrrr']);
      for (const e of game.events.splice(0)) {
        if (e.type === 'superend') {
          ended = t;
          expect(game.ball.vy).toBeGreaterThan(0); // on its way up
          expect(game.boost).toBe(1); // at normal speed
        }
        if (e.type === 'lost') lost = t;
      }
    }
    expect(ended).not.toBeNull();
    expect(lost - ended).toBeGreaterThan(1.2); // time enough to get under it
  });

  it('bounces off bricks in a plain power up', () => {
    const game = begin();
    game.build(['rrrrrrrr', 'rrrrrrrr']);
    const bottom = Math.min(...game.bricks.map((b) => b.y));
    Object.assign(game.ball, { x: 300, y: bottom - 40, vx: 1, vy: 600 });
    for (let i = 0; i < 60 && game.ball.vy > 0; i++) game.step(STEP, 320);
    expect(game.ball.vy).toBeLessThan(0);
    expect(game.bricks).toHaveLength(15);
  });

  it('pays double for visitors while it lasts', () => {
    const game = begin();
    game.score = 0;
    game.hitRock(game.addRock(300, 200, 1, 0, 3), 0, 1);
    expect(game.score).toBe(200);
  });

  it('cuts through a wall without turning, and comes back from metal', () => {
    const game = begin('super');
    game.build(['XXXXXXXX', 'rrrrrrrr', '########', '@@@@@@@@', 'rrrrrrrr']);
    for (let i = 0; i < 1 / STEP; i++) game.runSuper(STEP); // at full speed and size
    const bottom = Math.min(...game.bricks.map((b) => b.y));
    Object.assign(game.ball, { x: 300, y: bottom - 40, vx: 1, vy: 600 });
    let turnedAt = 0;
    for (let i = 0; i < 100 && !turnedAt; i++) {
      game.step(STEP, 320);
      if (game.ball.vy < 0) turnedAt = game.ball.y;
    }
    const metal = game.bricks.find((b) => b.kind === 'X');
    expect(turnedAt).toBeGreaterThan(metal.y - 30); // straight through four rows
    expect(game.bricks.filter((b) => b.kind === 'X')).toHaveLength(8);
  });

  it('slices through visitors without turning', () => {
    const game = begin();
    game.bricks = [];
    game.build(['XXXXXXXX']);
    game.rocks = [];
    const rock = game.addRock(320, 200, 3);
    rock.vx = rock.vy = 0;
    Object.assign(game.ball, { x: 320, y: 120, vx: 0.01, vy: 600 });
    for (let i = 0; i < 0.22 / STEP; i++) game.step(STEP, 100);
    expect(game.rocks.some((r) => r.size === 3)).toBe(false);
    expect(game.ball.vy).toBeGreaterThan(0);
    expect(Math.abs(game.ball.x - 320)).toBeLessThan(2);
  });

  it('is bigger, but always fits above the wall, and shrinks back', () => {
    for (const ballR of [SLIDERS.ballR.min, SLIDERS.ballR.value, SLIDERS.ballR.max]) {
      const game = make({ ballR });
      game.launch();
      game.startPower('super');
      for (let i = 0; i < 2 / STEP; i++) game.runSuper(STEP);
      expect(game.ballR).toBeGreaterThan(ballR);
      expect(game.ballR * 2).toBeLessThan(36);
      for (let i = 0; i < 14 / STEP; i++) game.runSuper(STEP);
      expect(game.ballR).toBe(ballR);
    }
  });

  it('breaks stone at a touch, but not metal', () => {
    const game = begin();
    game.build(['X@#r']);
    const [metal, hard, stone] = game.bricks;
    for (const b of [metal, hard, stone]) game.hitBrick(b);
    expect(game.bricks.map((b) => b.kind)).toEqual(['X', 'r']);
  });

  it('is over with a new ball or a new game', () => {
    const game = begin();
    game.start(0);
    expect([game.super, game.net, game.boost]).toEqual([null, false, 1]);
  });
});
