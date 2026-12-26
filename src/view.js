// Turns the state of a Game into a picture. Reads the game, never changes it
// (except to tell it the shape of the window).

import { OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { BRICK, POWER, worldFor } from './config.js';
import { BLACK, INK, STEEL, WHITE, brickColor } from './colors.js';
import { TAU, decay, golden, lerp, mix, oklch, smoothstep } from './math.js';
import { TRICKLE, crackReach, crackWidth, planCracks } from './cracks.js';
import { Batch, LavaBall, Marks } from './shapes.js';
import { MOTIF_SHARE, seasonColors } from './seasons.js';
import { spriteFor } from './sprites.js';

const MAX_GRAINS = 8000;
const GRAIN = 1.7; // side of one grain while it is still part of the block, in world units
// Real gravity is 9.8 m/s². Reading 45 world units as 1 metre makes the board
// about 10 m tall and gives 441 units/s². A larger scene looks slower, just as a
// far-off building seems to fall in slow motion.
const UNITS_PER_METRE = 45;
const GRAVITY = -9.8 * UNITS_PER_METRE;

const HEAD = 26; // size of a character in the stack
const DROP = 0.2; // seconds a new one takes to land
const STEP = 22; // from one to the next: a little less, so that they touch

// THE ? BRICKS SHIVER now and then, each waiting out its own share of a long
// cycle before taking its turn. |sin| rises and falls like a ball, with a
// flat-footed moment at the bottom of every hop.
const BOUNCE = { height: 1.8, rate: 2.5, period: 7, burst: 1.2 }; // units, hops/second, seconds

export const INTRO = 2.6; // seconds the headline stays

// THE FIRE behind a powered ball, drawn in square cells like a 16-bit console game.
const FIRE = {
  max: 3000, // cells alight at once
  cell: 3, // side of one cell, in world units; everything snaps to this grid
  every: 0.5, // world units of flight per flame in a super power up
  life: 1.6, // seconds the longest flame burns, which sets the length of the trail
  wave: 20, // how far the tail swings to each side
  rise: 26, // units/second² that hot gas gains going up
};
// White hot, then yellow, orange, red and soot: how a flame cools.
const HEAT = [
  oklch(0.97, 0.07, 100), oklch(0.88, 0.17, 92), oklch(0.77, 0.18, 65),
  oklch(0.65, 0.22, 40), oklch(0.5, 0.18, 28), oklch(0.4, 0.05, 30),
];

export class View {
  constructor(canvas, calm = false) {
    this.calm = calm;
    this.time = 0; // seconds of animation, standing still while paused
    this.cracks = new WeakMap(); // forgets a brick's cracks when the brick is gone
    this.canvas = canvas;
    // MSAA costs a lot of memory bandwidth on a phone and buys little here: almost
    // every pixel belongs to a box whose edges span() has already snapped to whole
    // device pixels. Keep it only where there are few device pixels to hide steps.
    const dense = window.devicePixelRatio > 1.5;
    this.renderer = new WebGLRenderer({ canvas, antialias: !dense, alpha: true, stencil: false });
    // Clear to fully transparent: the dotted background is the page's own, so it
    // runs on without a seam behind the score line and the board.
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new Scene();

    // Orthographic: parallel projection, no perspective. One world unit is the
    // same size everywhere. resize() sets the edges.
    this.camera = new OrthographicCamera(0, 1, 1, 0, -1, 1);

    // One batch per look, because each compiles its own shader. Stone, steel and
    // the ? bricks go first, so that cracks and the carved frame land on top.
    this.stone = new Batch(this.scene, 'box', 200, 0, 'stone');
    this.metal = new Batch(this.scene, 'box', 200, 1, 'metal');
    this.seasons = new Batch(this.scene, 'box', 200, 2, 'season');
    this.boxes = new Batch(this.scene, 'box', 12000, 3);
    this.marks = new Marks(this.scene, 160, 4);
    this.pixels = new Batch(this.scene, 'box', 16000, 5); // the visitors, strip by strip
    this.paddle = new Batch(this.scene, 'box', 1, 6); // what you play with stays on top
    this.balls = new Batch(this.scene, 'ball', 1, 7);
    this.lava = new LavaBall(this.scene, 8);

    this.dustBatch = new Batch(this.scene, 'box', MAX_GRAINS, 4);
    this.fireBatch = new Batch(this.scene, 'box', FIRE.max, 4); // over the bricks, under the visitors
    this.clear();
  }

  /** Forget every effect in progress, for a new game. */
  clear() {
    this.dust = [];
    this.tossed = []; // smileys thrown in the air by a super ball
    this.landed = 9; // seconds since the stack last grew
    this.high = 0; // how many are on it
    this.sway = 0; // where it is in its swing, in radians
    this.lean = 0; // how far each one tips, in radians
    this.solid = 1;
    this.hot = 0; // 1 while a super ball is on, fading to 0 as it ends
    this.fire = [];
    this.flown = null; // where the fire was last lit, and how far the ball had come
    this.party = null; // the super ball being celebrated
  }

  /** Fill the space given, and give the game a world of the same shape. */
  resize(width, height, game) {
    if (!width || !height) return;
    const world = worldFor(width, height);
    // `scale` = screen pixels per world unit. The smaller of the two ratios is
    // the largest one that still fits both ways.
    const scale = Math.min(width / world.w, height / world.h);
    // Two device pixels per CSS pixel is enough for the fine dots, which are one
    // device pixel wide at any ratio. A phone reporting 3 would otherwise draw
    // 2.25 times as many pixels for no visible gain.
    const ratio = Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(ratio);
    this.cssWidth = Math.round(world.w * scale);
    this.cssHeight = Math.round(world.h * scale);
    this.renderer.setSize(this.cssWidth, this.cssHeight);
    this.scale = scale; // CSS pixels per world unit
    this.unit = scale * ratio; // device pixels per world unit

    this.camera.right = world.w;
    this.camera.top = world.h;
    this.camera.updateProjectionMatrix();
    game.resize(world);
    this.draw(game); // resizing clears the canvas, so repaint straight away
  }

  /**
   * TURN TO DUST. The block is cut into a grid of tiny grains that sit exactly
   * where it was, so nothing seems to change at first. Then they come loose in a
   * wave that starts where the ball hit:
   *
   *     hit here         delay = distance / wave speed, plus a little chance
   *        v
   *     . : [####]       so the block is eaten away from that point outwards
   *
   * `share` below 1 only knocks off some grains and leaves the block standing.
   */
  burst(event, share = 1) {
    const { type, x, y, w, h, hit } = event;
    const visitor = type === 'rock';
    const sprite = visitor ? spriteFor(this.visitors, event.look, event.size) : null;
    const base = sprite ? null : brickColor(event, this.palette);
    // A visitor reports one and a half times its radius, so its drawing is a
    // little wider than that; a brick is simply as wide as it looks.
    const wide = visitor ? (w / 1.5) * 2 : w;
    const high = visitor ? (w / 1.5) * 2 : h;
    const cols = Math.max(1, Math.round(wide / GRAIN));
    const rows = Math.max(1, Math.round(high / GRAIN));

    const crowded = this.dust.length > 2500;

    for (let k = 0; k < cols * rows; k++) {
      if (this.dust.length >= MAX_GRAINS) return;
      if (share < 1 && Math.random() > share) continue;
      if (crowded && k % 3) continue; // a super ball breaks dozens at once

      // One counter for the whole grid: remainder = column, quotient = row.
      const dx = (((k % cols) + 0.5) / cols - 0.5) * wide;
      const dy = ((Math.floor(k / cols) + 0.5) / rows - 0.5) * high;
      // Visitors crumble in their own colours: look up the pixel under this grain.
      const perPixel = sprite && sprite.across / wide;
      // A ? brick crumbles in its season's two colours, in roughly the mix the
      // pattern showed. Which grain is which no longer has to match the pattern:
      // at one or two pixels across, nobody can tell.
      const tint = sprite ? sprite.colorAt(dx * perPixel, dy * perPixel)
        : event.kind === '*' ? seasonColors(event.season)[Math.random() < MOTIF_SHARE ? 1 : 0]
          : base;
      if (!tint) continue; // a see-through pixel of the drawing

      const px = x + dx;
      const py = y + dy;
      const far = Math.hypot(px - hit.x, py - hit.y);
      const size = 0.7 + Math.random() ** 2; // mostly fine powder
      const angle = Math.random() * TAU;
      const puff = 10 + 90 * Math.random() ** 2;
      this.dust.push({
        x: px,
        y: py,
        // A soft puff in every direction, and a breath of the ball's own motion.
        vx: Math.cos(angle) * puff + hit.vx * 0.07,
        vy: Math.sin(angle) * puff + hit.vy * 0.07,
        size,
        // STOKES' LAW: air resistance per unit of weight grows as 1 / size².
        // Fine powder hangs in the air while coarser grains drop out of it.
        drag: 10 / (size * size),
        wait: share < 1 ? 0 : far / 420 + Math.random() * 0.1,
        age: 0,
        life: 0.6 + Math.random() * 1,
        fill: mix(tint, INK, Math.random() * 0.25), // the block's colour, unevenly lit
      });
    }
  }

  /** The stack grew by one, so its top lands with a bounce. */
  grow() {
    this.landed = 0;
  }

  /**
   * A TOWER THAT GETS LESS STABLE
   *
   * Each joint tips a little, and carries all those above it along. The characters
   * themselves stay upright; only their places move. So the
   * k-th one sits at the sum of all the tips below:
   *     x_k = x_0 + STEP (sin a_1 + ... + sin a_k)
   * The higher up, the more tips add up, so the top swings furthest. On top of that
   *   - the tip itself grows with n², where n is the number of characters:
   *     two stand almost still, six look sure to fall
   *   - like a longer pendulum, a taller tower swings slower, by 1 / sqrt(n)
   *   - each one follows the one below a little late, which makes it snake
   */
  tower(k, count = this.high) {
    const t = this.landed - DROP;
    // The newest falls onto the stack, height = H (1 - (t / T)²), and squashes it.
    const drop = k === count - 1 && t < 0 && !this.calm ? 46 * (1 - (this.landed / DROP) ** 2) : 0;
    const jolt = t > 0 && !this.calm ? Math.exp(-5 * t) : 0;
    const tight = 1 - 0.2 * jolt * Math.cos(22 * t) + (this.calm ? 0 : 0.035 * Math.sin(this.time * 6));
    let x = this.camera.right - 48;
    for (let j = 1; j <= k; j++) {
      const angle = this.calm ? 0 : this.lean * (1 + 1.2 * jolt)
        * (Math.sin(this.sway - j * 0.42) + 0.25 * Math.sin(this.sway * 2.7 + j * 0.9));
      x += STEP * Math.sin(angle);
    }
    return { x, y: HEAD / 2 + k * STEP * tight + drop };
  }

  /**
   * The wrong kind: the stack breaks and falls. It starts out as a falling tree
   * does, turning about its foot, so the sideways speed is v = w h: the higher up,
   * the faster. From there each one flies and bounces on its own.
   */
  topple({ family, count }, calm) {
    if (calm) return;
    for (let k = 0; k < count; k++) {
      const { x, y } = this.tower(k, count);
      const fast = 1.5 * y * (0.7 + 0.6 * Math.random());
      this.tossed.push({
        family, x, y, vx: -20 - fast, vy: 30 + Math.random() * 110, size: HEAD, age: 0,
      });
    }
    this.high = this.lean = 0;
  }

  /** Throw smileys in the air from one or more places: [x, y, lean]. */
  toss(family, count, places, spread) {
    for (let i = 0; i < count && this.tossed.length < 170; i++) {
      const from = places[i % places.length];
      const lean = from[2] + (Math.random() - 0.5) * 0.9; // radians from straight up
      const speed = 330 + Math.random() * 330;
      this.tossed.push({
        family,
        x: from[0],
        y: from[1],
        vx: Math.sin(lean) * speed,
        vy: Math.cos(lean) * speed,
        size: 14 + 24 * Math.random() ** 2,
        age: -Math.random() * spread, // they do not all start at once
      });
    }
  }

  /**
   * A power up begins. `heat` says how wild it gets, 0..1: a little for a plain
   * one, a lot for a super one. `calm` is for people who asked for less motion.
   */
  celebrate({ family, kind, bonus, multiplier, x, y }, calm) {
    const heat = POWER[kind].wild;
    this.party = { age: 0, heat, kind, bonus, multiplier, x, y, calm };
    if (calm) return;
    const wide = this.camera.right;
    // Fountains: from where it happened and from both bottom corners.
    this.toss(family, Math.round(lerp(45, 150, heat)), [[x, y, 0], [0, 0, 0.5], [wide, 0, -0.5]], lerp(0.8, 2.2, heat));
  }

  animate(dt, arriving = false) {
    this.time += dt;
    // A new wall starts as a ghost and hardens when the ball is clear of it.
    this.solid = arriving ? 0.3 : Math.min(1, this.solid + dt * 4);
    if (this.party && (this.party.age += dt) > INTRO && !this.hot) this.party = null;
    this.landed += dt;
    // Taller is slower but wider: see tower().
    this.sway += (9 / Math.sqrt(Math.max(1, this.high))) * dt;
    this.lean = lerp(0.0075 * this.high ** 2, this.lean, decay(4, dt));
    const wide = this.camera.right;
    for (const s of this.tossed) {
      s.age += dt;
      if (s.age < 0) continue;
      s.vy += GRAVITY * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      // Bounce off the sides and the floor, keeping 60% of the speed.
      if ((s.x < 0 && s.vx < 0) || (s.x > wide && s.vx > 0)) s.vx *= -0.6;
      if (s.y < s.size / 2 && s.vy < 0) s.vy *= -0.6;
    }
    this.tossed = this.tossed.filter((s) => s.age < 2.6);

    for (const g of this.dust) {
      if (g.wait > 0) { // still part of the block
        g.wait -= dt;
        continue;
      }
      // FALLING THROUGH AIR: gravity pulls with g, drag pushes back with k v.
      // They balance at the TERMINAL SPEED, v = g / k, and the gap between the
      // current speed and that one shrinks as e^(-k t). So dust does not rush
      // down like a stone: it slows at once, then sinks steadily.
      const keep = decay(g.drag, dt);
      const terminal = GRAVITY / g.drag;
      g.vx *= keep;
      g.vy = terminal + (g.vy - terminal) * keep;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.age += dt;
    }
    this.dust = this.dust.filter((g) => g.age < g.life);

    for (const f of this.fire) {
      f.age += dt;
      f.vy += (f.spark ? GRAVITY * 0.6 : FIRE.rise) * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
    }
    this.fire = this.fire.filter((f) => f.age < f.life);
  }

  /** The cracks of one brick, planned the first time they are needed. */
  crackOf(brick, crack, k) {
    let state = this.cracks.get(crack);
    if (!state || state.w !== brick.w) { // new, or the window changed shape
      state = {
        born: state?.born ?? this.time,
        w: brick.w,
        shaken: 0,
        limit: 0.45,
        seen: this.time,
        // A little smaller than the brick, so thick lines stay within its edges.
        plan: planCracks(brick.row * 31 + brick.col * 7 + 1 + k * 400, brick.w - 2, brick.h - 2, crack.at, crack.below),
      };
      this.cracks.set(crack, state);
    }
    // While it can still take more, cracks stop half way. On the last hit left
    // they are let loose and race to the far ends.
    const target = brick.hits === 1 ? 1 : 0.45;
    state.limit = Math.min(target, state.limit + (this.time - state.seen) * 1.2);
    if (this.calm) state.limit = target;
    state.seen = this.time;
    state.age = this.calm ? 6 : this.time - state.born;
    return state;
  }

  /** Hairlines, as far as they have run by now. */
  drawCracks({ plan, age, limit }, left, low, stone) {
    const reach = crackReach(age) * limit * plan.reach;
    const line = mix(stone, INK, 0.8);
    for (const p of plan.pieces) {
      const shown = Math.min(1, (reach - p.from) / p.length);
      if (shown <= 0) continue;
      const wide = Math.max(0.28, crackWidth(age) * p.wide);
      this.boxes.add({
        x: left + p.x0 + ((p.x1 - p.x0) * shown) / 2,
        y: low + p.y0 + ((p.y1 - p.y0) * shown) / 2,
        w: p.length * shown + wide * 0.5, // overlap a little, so the corners join up
        h: wide,
        angle: Math.atan2(p.y1 - p.y0, p.x1 - p.x0),
        fill: line,
      });
    }
  }

  /** The characters hit in a row, piled up on the floor at the right. */
  drawStack({ stack: { family, count } }, drawSprite) {
    this.high = count;
    if (!count) return; // nothing piled up yet, and so no family to draw
    const icon = spriteFor(family, 0, 1);
    for (let k = 0; k < count; k++) {
      const { x, y } = this.tower(k);
      drawSprite(icon, x, y, HEAD);
    }
  }

  /** The solid floor. The bright part is the time left; then it glows until it opens. */
  drawNet({ world, super: { left, total } }) {
    const parts = 32;
    const wide = world.w / parts;
    for (let k = 0; k < parts; k++) {
      const lit = left > 0 ? k / parts < left / total : Math.sin(this.time * 9) > -0.4 || this.calm;
      this.boxes.add({
        x: (k + 0.5) * wide, y: 2, w: wide, h: 4,
        fill: left > 0 ? oklch(0.66, 0.16, k * 11 + (this.calm ? 0 : this.time * 120)) : INK, alpha: lit ? 1 : 0.22,
      });
    }
  }

  /**
   * Light new flames along the way the ball has come since the last frame. Going
   * by distance, not by time, keeps the trail even at any speed or frame rate.
   */
  feedFire({ ball, power, ballR }) {
    if (!power || this.calm) {
      this.flown = null;
      return;
    }
    const from = this.flown ?? { x: ball.x, y: ball.y, far: 0 };
    const dx = ball.x - from.x;
    const dy = ball.y - from.y;
    const step = Math.hypot(dx, dy);
    this.flown = { x: ball.x, y: ball.y, far: from.far + step };
    if (!step) return;
    const [ux, uy] = [dx / step, dy / step];
    const count = step / (power === 'super' ? FIRE.every : FIRE.every * 2);
    // The part of a flame left over is a matter of chance, so none get lost.
    for (let k = Math.floor(count + Math.random()); k > 0 && this.fire.length < FIRE.max; k--) {
      const t = Math.random();
      const side = (Math.random() + Math.random() - 1) * ballR; // mostly near the middle
      const spark = Math.random() < 0.14;
      const angle = Math.random() * TAU;
      const speed = spark ? 50 + Math.random() * 130 : Math.random() * 32;
      this.fire.push({
        x: from.x + dx * t - uy * side,
        y: from.y + dy * t + ux * side,
        // Sparks fly off sideways and backwards; flames only drift apart.
        vx: Math.cos(angle) * speed - (spark ? ux * 60 : 0),
        vy: Math.sin(angle) * speed - (spark ? uy * 60 : 0),
        nx: -uy, // the way the trail swings: square to the flight
        ny: ux,
        far: from.far + step * t,
        spark,
        // Fire is hottest in the middle: the edges start out part way cooled.
        cool: spark ? 0 : (Math.abs(side) / ballR) * 0.45 + Math.random() * 0.12,
        size: spark ? 1 : 1 + Math.random() * (ballR / FIRE.cell),
        age: 0,
        life: FIRE.life * (spark ? 0.3 + 0.5 * Math.random() : 0.35 + 0.65 * Math.random()),
      });
    }
  }

  /**
   * A TRAVELLING WAVE, sin(k x - w t), swings the trail from side to side. It
   * grows with age, so the fire leaves the ball straight and whips about at the tail.
   */
  drawFire() {
    const { cell, wave } = FIRE;
    const snap = (v) => Math.round(v / cell) * cell;
    // Coolest first, so that the hot core always shows through the redder edges.
    const heat = (f) => Math.min(HEAT.length - 1, Math.floor((f.cool + (f.age / f.life) * (f.spark ? 0.7 : 1)) * HEAT.length));
    for (const f of [...this.fire].sort((a, b) => heat(b) - heat(a))) {
      const t = f.age / f.life;
      const swing = f.spark ? 0 : Math.sin(f.far * 0.035 - this.time * 9) * wave * Math.min(1, f.age / 0.6);
      const w = Math.max(1, Math.round(f.size * (1 - t * t))) * cell;
      this.fireBatch.add({
        x: snap(f.x + f.nx * swing),
        y: snap(f.y + f.ny * swing),
        w,
        fill: HEAT[heat(f)],
        alpha: t < 0.75 ? 1 : 0.5,
      });
    }
  }

  /** Steel: a dark foot, a lit top, brushed lines and a slow band of shine. */
  drawMetal(left, low, w, h) {
    this.metal.add({
      x: left + w / 2, y: low + h / 2, w, h, fill: STEEL.low, shade: STEEL.high, border: INK, line: 0.8, alpha: this.solid,
    });
  }

  /** A few grains trickle out of the cracks now and then. */
  shed(brick, crack) {
    const count = Math.floor(crack.age / TRICKLE);
    if (this.calm || count <= crack.shaken) return;
    crack.shaken = count;
    const color = brickColor(brick, this.palette);
    for (let k = 0; k < 3 && this.dust.length < MAX_GRAINS; k++) {
      const p = crack.plan.pieces[Math.floor(Math.random() * crack.plan.pieces.length)];
      const size = 0.9 + Math.random();
      this.dust.push({
        x: brick.x + p.x1, y: brick.y + p.y1, vx: (Math.random() - 0.5) * 24, vy: -Math.random() * 20,
        size, drag: 10 / (size * size), wait: 0, age: 0.12, life: 0.8 + Math.random() * 0.8, fill: mix(color, INK, Math.random() * 0.4),
      });
    }
  }

  draw(game) {
    const { paddleW, paddleH, texture, textureStrength, textureSize, backdrop, palette, visitors } = game.settings;
    this.palette = palette;
    this.visitors = visitors;
    const batches = [this.stone, this.metal, this.seasons, this.boxes,
      this.dustBatch, this.fireBatch, this.pixels, this.paddle, this.balls];
    // A whole number of pixels per texture cell keeps every cell the same size.
    const cell = Math.max(1, Math.round((textureSize * this.unit) / 2));
    // The page's dots use the same grid as the bricks', converted to CSS pixels.
    // Writing them every frame would ask the browser to re-check the whole page,
    // so only say anything when they have actually moved.
    const dots = `${cell / this.renderer.getPixelRatio()}px ${backdrop}%`;
    if (dots !== this.dots) {
      const page = document.documentElement.style;
      page.setProperty('--cell', `${cell / this.renderer.getPixelRatio()}px`);
      page.setProperty('--dots', `${backdrop}%`);
      this.dots = dots;
    }

    const { width, height } = this.canvas;
    for (const batch of batches) batch.begin(width, height, texture, cell, this.time);
    this.marks.begin(this.solid);

    // One rule for every surface. The fill is solid; only the dots
    // are tinted, part of the way from the fill towards ink.
    const paint = (fill) => ({
      fill, shade: mix(fill, INK, textureStrength / 100), border: mix(fill, INK, 0.4), line: 1,
    });

    // Snap brick edges to whole screen pixels: world -> pixels, round, and back.
    // An edge half way across a pixel would be blended and look see-through.
    const perX = width / game.world.w;
    const perY = height / game.world.h;
    // Rounding each edge alone would make some gaps a pixel wider than others,
    // which shows when they are this thin. So round the line midway between two
    // bricks, then step back from it by the same whole number of pixels each time.
    const gap = Math.max(1, Math.round(BRICK.gap * perX));
    const after = Math.floor(gap / 2);
    const before = gap - after;
    const half = BRICK.gap / 2;
    const span = (start, length, per) => [
      (Math.round((start - half) * per) + after) / per,
      (Math.round((start + length + half) * per) - before) / per,
    ];

    // |sin| rises and falls like a ball and sits flat for a moment at the bottom.
    // golden() spreads the seeds evenly over the cycle, so no two bricks take
    // their turn together and the wall is never still for long.
    const bounce = (seed) => {
      const t = ((this.time / BOUNCE.period + golden(seed)) % 1) * BOUNCE.period;
      if (t > BOUNCE.burst) return 0; // resting until its turn comes round again
      // Three quick hops, smallest at each end, so it eases in and settles again.
      return Math.abs(Math.sin(t * Math.PI * BOUNCE.rate)) * BOUNCE.height * Math.sin((t / BOUNCE.burst) * Math.PI);
    };

    const { party } = this;
    this.hot = game.super ? Math.min(1, game.super.left / 1.5) : 0;
    // How wild things are: 1 as it starts, then steady until the time runs out.
    const wild = party && !party.calm ? Math.max(1 - smoothstep((party.age - 0.8) / 1.6), 0.4 * this.hot) : 0;
    // A short shake of the camera: a fast sine that dies away.
    this.camera.position.x = wild ? Math.sin(party.age * 45) * lerp(4, 11, party.heat) * Math.exp(-3 * party.age) : 0;

    const drawSprite = (sprite, x, y, width, alpha = 1) => {
      const pixel = width / sprite.across;
      for (const s of sprite.strips) {
        // A touch larger than its place, so no light shows between the rows.
        this.pixels.add({
          x: x + s.x * pixel, y: y + s.y * pixel, w: (s.n + 0.06) * pixel, h: 1.06 * pixel,
          origin: { x, y }, ...paint(s.color), line: 0, alpha,
        });
      }
    };

    for (const b of game.bricks) {
      const [left, right] = span(b.x, b.w, perX);
      const [low, high] = span(b.y, b.h, perY);
      const x = (left + right) / 2;
      const y = (low + high) / 2;
      let color = brickColor(b, palette);
      let lift = 0;
      const cracks = b.cracks.map((c, k) => this.crackOf(b, c, k));
      if (wild > 0) {
        // A RIPPLE: a sine wave of the distance from where it began, moving outwards
        // because time is subtracted. The colours run round the wheel with it.
        const far = Math.hypot(x - party.x, y - party.y);
        lift = Math.sin(far * 0.045 - party.age * 9) * lerp(5, 13, party.heat) * wild;
        color = mix(color, oklch(0.72, lerp(0.11, 0.19, party.heat), far * 0.7 - party.age * 170), wild);
      }
      if (b.kind === 'X') {
        this.drawMetal(left, low + lift, right - left, high - low);
        continue;
      }
      // A ? BRICK is one shape: the shader draws its season's pattern inside, and
      // it hops on the spot. Snap the hop to whole pixels, as span() does for the
      // edges, or the top and bottom would blur as it moves.
      if (b.kind === '*') {
        const [back, motif] = seasonColors(b.season);
        if (!this.calm) lift += Math.round(bounce(b.row * 31 + b.col * 7 + 1) * perY) / perY;
        this.seasons.add({
          x,
          y: y + lift,
          w: right - left,
          h: high - low,
          fill: mix(back, color, wild),
          shade: mix(motif, color, wild),
          border: color,
          line: 1,
          seed: b.season,
          alpha: this.solid,
        });
        this.marks.add(x, y + lift, b.h * 0.62);
        continue;
      }
      // Stone crumbles: the shader dithers a blotchy rock face between the two
      // tones. It needs more contrast than the fine dots do, or the dither has
      // nothing to spread out.
      const isStone = b.kind === '#' || b.kind === '@';
      (isStone ? this.stone : this.boxes).add({
        x,
        y: y + lift,
        w: right - left,
        h: high - low,
        ...paint(color),
        ...(isStone && { shade: mix(color, INK, 0.34) }),
        seed: b.row * 31 + b.col * 7 + 1,
        alpha: this.solid,
      });
      if (b.kind === '@') { // a carved frame marks the hardest stone
        const pale = mix(color, WHITE, 0.3);
        const inner = { w: right - left - 5, h: high - low - 5 };
        // Four bars, not one box: a filled box would hide the rock behind it.
        for (const [dx, dy, w, h] of [
          [0, inner.h / 2, inner.w, 1], [0, -inner.h / 2, inner.w, 1],
          [inner.w / 2, 0, 1, inner.h], [-inner.w / 2, 0, 1, inner.h],
        ]) this.boxes.add({ x: x + dx, y: y + lift + dy, w, h, fill: pale });
      }
      for (const crack of cracks) {
        this.drawCracks(crack, left + 1, low + lift + 1, color);
        this.shed(b, crack);
      }
    }

    this.paddle.add({ x: game.paddle.x, y: game.paddleY + paddleH / 2, w: paddleW, h: paddleH, fill: BLACK });

    for (const { x, y, r, look, size } of game.rocks) {
      drawSprite(spriteFor(visitors, look, size), x, y, r * 2); // always upright, however it moves
    }

    if (game.settings.powers) this.drawStack(game, drawSprite);
    for (const t of this.tossed) {
      if (t.age < 0) continue;
      const icon = spriteFor(t.family, 0, 1);
      drawSprite(icon, t.x, t.y, t.size, 1 - smoothstep((t.age - 1.9) / 0.7));
    }
    if (game.net) this.drawNet(game);
    this.feedFire(game);
    this.drawFire();
    if (game.state !== 'over') {
      this.balls.add({ x: game.ball.x, y: game.ball.y, w: game.ballR * 2, fill: BLACK });
    }
    if (this.hot > 0 && game.state !== 'over') {
      // Molten, in the colours of its own fire. It darkens to the everyday black as
      // the time runs out.
      const seconds = this.calm ? 1 : this.time;
      this.lava.show(game.ball.x, game.ball.y, game.ballR, this.hot, seconds * 1.6, [HEAT[3], HEAT[1], HEAT[2]]);
    } else {
      this.lava.hide();
    }

    for (const g of this.dust) {
      // A grain fills its place in the block until it comes loose, then quickly
      // shrinks to powder and thins out to nothing.
      const loose = smoothstep(g.age / 0.12);
      this.dustBatch.add({
        x: g.x, y: g.y, w: lerp(GRAIN * 1.08, g.size, loose), fill: g.fill, alpha: 1 - smoothstep(g.age / g.life),
      });
    }
    for (const batch of batches) batch.end();
    this.marks.end();

    this.renderer.render(this.scene, this.camera);
  }
}
