// The rules. This file knows nothing about the screen: it moves numbers around
// and reports what happened through `events`, which main.js turns into sound
// and dust. That separation is what makes the game testable in Node.

import {
  BALL_SPEED, BASE, BOSS, BRICK, LIVES, PADDLE_MAX_SPEED, PADDLE_Y, POWER, POWER_POINTS, POWER_RADIUS, tallness,
  ROCK_POINTS, ROCK_RADIUS, ROCK_ZONE, ROUND, familyOf, worldFor,
} from './config.js';
import { bossFor } from './bosses.js';
import { LEVELS } from './levels.js';
import {
  TAU, clamp, decay, dot, fold, halfRadius, keepSteep, paddleBounce, reflect, rotate, setLength,
  splitVelocities, sweepBox, sweepCircle,
} from './math.js';

const HITS = { '#': 2, '@': 3, X: Infinity };
const POINTS = { '#': 30, '@': 60, '*': 25 };

export class Game {
  /** @param {{settings: object, rng?: () => number}} options */
  constructor({ settings, rng = Math.random, world = worldFor(4, 3) }) {
    this.settings = settings;
    this.world = world;
    this.rng = rng;
    this.events = [];
    this.start(0);
  }

  start(level = 0) {
    this.score = 0;
    this.lives = LIVES;
    this.stack = { family: null, count: 0 };
    this.powers = 0; // power ups so far
    this.paddle = { x: this.world.w / 2, vx: 0 };
    this.loadLevel(level);
  }

  /** `flying` keeps the ball and visitors going from the level before. */
  loadLevel(index, flying = false) {
    this.level = index;
    this.boss = null;
    this.build(LEVELS[index].rows);
    this.finished = false;
    this.arriving = flying && this.insideWall;
    if (flying) {
      // Caught inside the new wall? Then head for the ceiling. See `arriving`.
      if (this.arriving) this.ball.vy = Math.abs(this.ball.vy);
      return;
    }
    this.rocks = []; // visitors come only out of the bricks marked with a ?
    this.serve();
  }

  /** Turn the rows of a level drawing into bricks. */
  build(rows) {
    this.cols = rows[0].length;
    this.rows = rows.length;
    // DEALT, NOT ROLLED: shuffle the four seasons, deal them out, shuffle again. So no
    // wall is short of any season, as could happen with dice.
    let hand = [];
    const season = () => {
      if (!hand.length) hand = [0, 1, 2, 3];
      return hand.splice(Math.floor(this.rng() * hand.length), 1)[0];
    };
    this.bricks = rows.flatMap((row, r) =>
      [...row].flatMap((kind, c) =>
        kind === '.' ? [] : [{
          kind,
          row: r,
          col: c,
          across: c / row.length, // 0..1, shifts the colour a little
          level: this.level,
          cracks: [], // one entry per hit it has survived
          hits: HITS[kind] ?? 1,
          season: kind === '*' ? season() : 0, // a marked brick's, 0..3
        }]));
    this.placeBricks();
  }

  /** Brick rectangles follow from row, column and the size of the world. */
  placeBricks() {
    const pitchX = this.world.w / this.cols;
    const { pitchY } = this;
    for (const b of this.bricks) {
      b.x = b.col * pitchX + BRICK.gap / 2;
      b.y = this.wallTop - (b.row + 1) * pitchY;
      b.w = pitchX - BRICK.gap;
      b.h = pitchY - BRICK.gap;
    }
  }

  /** The board's height against the one the game was tuned on. */
  get tall() {
    return tallness(this.world);
  }

  /**
   * From one row to the next. A little more than its share on a tall board, where the
   * bricks are narrow and there is height to spare: that makes them chunkier.
   */
  get pitchY() {
    return BRICK.pitchY * this.tall ** 1.25;
  }

  /** Where the first row of bricks begins, below the room left for the ball. */
  get wallTop() {
    return this.world.h - BRICK.top * this.tall;
  }

  /** The underside of the paddle, the same share up the board on any window. */
  get paddleY() {
    return PADDLE_Y * this.tall;
  }

  /**
   * The window changed shape. Scaling every position by new / old keeps things
   * at the same FRACTION of the way across, so nothing ends up outside.
   */
  resize(world) {
    const sx = world.w / this.world.w;
    const sy = world.h / this.world.h;
    this.world = world;
    this.placeBricks();
    if (this.boss) this.boss.x *= sx;
    for (const thing of [this.ball, ...this.rocks]) {
      thing.x *= sx;
      thing.y *= sy;
    }
    const half = this.settings.paddleW / 2;
    this.paddle.x = clamp(this.paddle.x * sx, half, world.w - half);
    if (this.state === 'ready') this.holdBall();
  }

  /**
   * A NEW WALL AROUND A MOVING BALL
   * The next level starts at once, and the ball is often still up among the
   * bricks. Solid bricks on top of it would be a mess, so while `arriving` the
   * wall is only a ghost: the ball flies up through it, the wall hardens
   * underneath, and the ball is trapped above, working its way down.
   */
  get insideWall() {
    const r = this.ballR;
    if (this.boss) {
      const { x, y, w, h } = this.bossBox;
      return this.boss.age < BOSS.enter
        || (Math.abs(this.ball.x - x) < w / 2 + r && Math.abs(this.ball.y - y) < h / 2 + r);
    }
    const bottom = Math.min(...this.bricks.map((b) => b.y));
    return this.ball.y + r > bottom && this.ball.y - r < this.wallTop;
  }

  /** Put a fresh ball on the paddle. */
  serve() {
    this.state = 'ready';
    this.arriving = false;
    this.super = null; // { kind, left, total } while the super ball is on
    this.net = false; // is the floor solid?
    this.boost = 1; // how many times faster than normal the ball flies
    this.size = 1; // and how many times bigger it is
    this.rally = 1;
    this.dullBounces = 0;
    this.streak = 0; // bricks broken since the paddle was last touched
    this.ball = { x: 0, y: 0, vx: 0, vy: 0 };
    this.holdBall();
  }

  holdBall() {
    this.ball.x = this.paddle.x;
    this.ball.y = this.paddleY + this.settings.paddleH + this.ballR;
  }

  launch() {
    if (this.state !== 'ready') return;
    this.state = 'play';
    // A little left or right, never dead straight.
    const u = (0.15 + this.rng() * 0.3) * (this.rng() < 0.5 ? -1 : 1);
    const v = paddleBounce(u, this.speed);
    this.ball.vx = v.x;
    this.ball.vy = v.y;
    this.emit('launch', { x: this.ball.x });
  }

  /** Later levels and longer rallies are quicker; the slider scales it all. */
  get speed() {
    // A tall window means a longer trip; the square root meets it half way.
    const tall = Math.sqrt(this.world.h / BASE);
    return BALL_SPEED * tall * (1 + this.level * 0.03) * this.rally * this.settings.speed * this.boost;
  }

  get ballR() {
    const { ballR } = this.settings;
    return Math.min(ballR * this.size, Math.max(ballR, POWER_RADIUS));
  }

  get paddleBox() {
    const { paddleW: w, paddleH: h } = this.settings;
    return { x: this.paddle.x - w / 2, y: this.paddleY, w, h };
  }

  /** Every power up adds one. It applies to all points. */
  get multiplier() {
    return 1 + this.powers;
  }

  /** Add points, multiplied, and say how many it came to. */
  award(points) {
    const total = points * this.multiplier;
    this.score += total;
    return total;
  }

  /** What you are up against: the name of the level, or of the boss. */
  get title() {
    return this.boss ? bossFor(this.boss.round).name : LEVELS[this.level].name;
  }

  /** The middle of the boss, its size, and how large one pixel of it is. */
  get bossBox() {
    const rows = bossFor(this.boss.round).frames[0];
    // The outline adds a pixel on every side.
    const [across, down] = [rows[0].length + 2, rows.length + 2];
    const pixel = Math.min((this.world.w * BOSS.wide) / across, (this.world.h * BOSS.high) / down);
    return { x: this.boss.x, y: this.world.h * BOSS.middle, w: across * pixel, h: down * pixel, pixel };
  }

  /** The boxes the ball can hit, one for each run of pixels. */
  get bossBody() {
    const { x, y, pixel } = this.bossBox;
    return bossFor(this.boss.round).bodies[BOSS.hits - this.boss.hits].map((b) => ({
      x: x + b.x * pixel, y: y + b.y * pixel, w: b.w * pixel, h: b.h * pixel,
    }));
  }

  get bricksLeft() {
    return this.bricks.filter((b) => b.hits !== Infinity).length;
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  /**
   * Advance by dt seconds. `target` is where the player wants the paddle.
   *
   * Everything moves in a straight line until the next collision, so we find
   * the earliest one, move time forward to exactly that moment, handle it, and
   * go again with the time left over.
   */
  step(dt, target) {
    if (this.state !== 'ready' && this.state !== 'play') return;

    const half = this.settings.paddleW / 2;
    const goal = clamp(target, half, this.world.w - half);
    // velocity = distance / time, limited so the paddle never teleports
    this.paddle.vx = clamp((goal - this.paddle.x) / dt, -PADDLE_MAX_SPEED, PADDLE_MAX_SPEED);

    if (this.state === 'ready') {
      this.drift(dt);
      this.holdBall();
      return;
    }

    this.runSuper(dt);
    const v = setLength(this.ball.vx, this.ball.vy, this.speed);
    this.ball.vx = v.x;
    this.ball.vy = v.y;

    let left = dt;
    for (let i = 0; i < 8 && left > 0 && this.state === 'play' && !this.finished; i++) {
      const hit = this.firstHit(left);
      const t = hit ? hit.t : left;
      this.ball.x += this.ball.vx * t;
      this.ball.y += this.ball.vy * t;
      this.drift(t);
      left -= t;
      if (hit) this.resolve(hit);
    }
    if (this.finished) this.moveOn();
    if (this.arriving && !this.insideWall) this.arriving = false;
    if (this.state === 'play' && this.ball.y < -this.ballR * 2) this.loseBall();
  }

  /**
   * POWER UPS, and how it ends without costing a ball
   *
   *   1. on       big and very fast, and the floor is solid; it slices through
   *               visitors, and in a SUPER power up through all but metal
   *   2. slowing  time is up; speed and size glide back, the floor is still solid
   *   3. landing  at normal speed again, waiting for one more bounce at the bottom
   *   4. off      the floor opens just as the ball leaves it, going UP
   *
   * So the player always gets one whole trip to the wall and back to get ready.
   * The glide is exponential decay again: each moment closes a fixed share of the
   * gap between the speed now and the speed wanted.
   */
  startPower(kind) {
    const { seconds } = POWER[kind];
    this.super = { kind, left: seconds, total: seconds };
    this.net = true;
  }

  /** Is the ball powered right now? 'plain', 'super' or null. */
  get power() {
    return this.super?.left > 0 ? this.super.kind : null;
  }

  runSuper(dt) {
    if (this.super) this.super.left = Math.max(0, this.super.left - dt);
    if (this.stack.count >= POWER.super.at && this.power !== 'super') { // used up
      this.emit('spent', { ...this.stack });
      this.stack = { family: null, count: 0 };
    }
    if (!this.super) return;
    const { speed, size } = this.power ? POWER[this.power] : { speed: 1, size: 1 };
    const keep = decay(3.5, dt);
    this.boost = speed + (this.boost - speed) * keep;
    this.size = size + (this.size - size) * keep;
    if (!this.power && this.boost < 1.05) this.boost = this.size = 1;
  }

  /**
   * One more visitor for the stack. Returns how many of its kind that makes.
   *   - another family knocks the stack down and starts a new one
   *   - but not during a power up, when the ball cannot be aimed that well
   *   - during a super power up nothing is stacked, or it would never end
   */
  pile(family) {
    if (!this.settings.powers || this.power === 'super') return 1;
    if (family === this.stack.family) this.stack.count += 1;
    else if (this.power) return 1;
    else {
      if (this.stack.count > 1) this.emit('toppled', { ...this.stack });
      this.stack = { family, count: 1 };
    }
    return this.stack.count;
  }

  /** Called whenever the ball leaves the paddle or the floor, on its way up. */
  bouncedUp() {
    if (this.super && !this.power && this.boost === 1) {
      this.super = null;
      this.net = false;
      this.emit('superend', { x: this.ball.x });
    }
  }

  /** Paddle and rocks: position += velocity * time (Euler integration). */
  drift(t) {
    const half = this.settings.paddleW / 2;
    this.paddle.x = clamp(this.paddle.x + this.paddle.vx * t, half, this.world.w - half);
    if (this.boss) this.driftBoss(t);
    for (const rock of this.rocks) {
      rock.x += rock.vx * t;
      rock.y += rock.vy * t;
      rock.angle += rock.spin * t;
      rock.grace -= t;
      if (rock.y < ROCK_ZONE.floor) rock.vy = Math.abs(rock.vy);
      if (rock.y > this.world.h - ROCK_ZONE.ceiling) rock.vy = -Math.abs(rock.vy);
    }
    // Once the whole visitor is past the left or right edge, it is gone for good.
    this.rocks = this.rocks.filter((k) => k.x > -k.r && k.x < this.world.w + k.r);
  }

  driftBoss(t) {
    const { boss } = this;
    boss.age += t;
    boss.hurt = Math.max(0, boss.hurt - t);
    if (this.arriving) return;
    const reach = this.bossBox.w / 2 + BOSS.room;
    boss.x += boss.vx * t;
    if (boss.x < reach) boss.vx = Math.abs(boss.vx);
    if (boss.x > this.world.w - reach) boss.vx = -Math.abs(boss.vx);
  }

  /** The earliest thing the ball touches within `maxT` seconds, or null. */
  firstHit(maxT) {
    const { x, y, vx, vy } = this.ball;
    const r = this.ballR;
    let best = null;
    const consider = (hit, what, ref) => {
      if (hit && hit.t <= maxT && (!best || hit.t < best.t)) best = { ...hit, what, ref };
    };

    // Walls: solve x + vx t = r for t. There is no floor (that is how you lose)
    // except under a super ball.
    if (vx < 0) consider({ t: Math.max(0, (r - x) / vx), nx: 1, ny: 0 }, 'wall');
    if (vx > 0) consider({ t: Math.max(0, (this.world.w - r - x) / vx), nx: -1, ny: 0 }, 'wall');
    if (vy > 0) consider({ t: Math.max(0, (this.world.h - r - y) / vy), nx: 0, ny: -1 }, 'wall');

    if (vy < 0 && this.net) consider({ t: Math.max(0, (r - y) / vy), nx: 0, ny: 1 }, 'floor');

    // The paddle moves too, so use velocity RELATIVE to it.
    if (vy < 0) consider(sweepBox(x, y, vx - this.paddle.vx, vy, r, this.paddleBox, maxT), 'paddle');

    if (!this.arriving) for (const b of this.bricks) consider(sweepBox(x, y, vx, vy, r, b, maxT), 'brick', b);

    // The boss moves, so again it is the relative velocity that counts.
    if (this.boss && !this.arriving) {
      for (const b of this.bossBody) consider(sweepBox(x, y, vx - this.boss.vx, vy, r, b, maxT), 'boss', this.boss);
    }

    for (const k of this.rocks) {
      if (k.grace > 0) continue;
      consider(sweepCircle(x - k.x, y - k.y, vx - k.vx, vy - k.vy, r + k.r, maxT), 'rock', k);
    }
    return best;
  }

  resolve({ what, ref, nx, ny }) {
    const { ball, settings } = this;

    // HOW HARD WAS IT? Only the part of the velocity that goes INTO the surface
    // counts: |v · n|, relative to whatever was hit. A ball skimming along a
    // wall touches it softly however fast it is. The sounds are built on this.
    const speed = Math.abs(dot(ball.vx - (ref?.vx ?? 0), ball.vy - (ref?.vy ?? 0), nx, ny));

    if (what === 'paddle') {
      const reach = settings.paddleW / 2 + this.ballR;
      this.rally = Math.min(this.rally * 1.01, 1.35);
      const at = clamp((ball.x - this.paddle.x) / settings.paddleW + 0.5, 0, 1);
      this.streak = 0;
      const v = paddleBounce((ball.x - this.paddle.x) / reach, this.speed);
      ball.vx = v.x;
      ball.vy = v.y;
      ball.y = Math.max(ball.y, this.paddleY + settings.paddleH + this.ballR);
      this.dullBounces = 0;
      this.emit('paddle', { speed, at, x: ball.x });
      this.bouncedUp();
      return;
    }

    // SLICING. The normal tells us which face was hit: mostly sideways (|nx| is
    // bigger) means the end of a brick. Those break without turning the ball, so
    // it cuts a channel along the row. The rows above and below still reflect
    // it, which is what makes it rattle about inside the gap.
    // In a super power up it cuts through every face of everything but metal.
    const cuts = this.power === 'super'
      ? ref?.hits !== Infinity
      : settings.slice && ref?.hits === 1 && Math.abs(nx) > Math.abs(ny);
    // Visitors never stop the ball: it slices through them from every side.
    if (what === 'rock') {
      this.dullBounces = 0;
      this.hitRock(ref, nx, ny, speed, true);
      return;
    }
    if (what === 'brick' && cuts) {
      this.dullBounces = 0;
      this.hitBrick(ref, speed, true);
      return;
    }

    // Reflect as the surface sees it: take its own velocity off, and put it back after.
    const push = what === 'boss' ? ref.vx : 0;
    let v = reflect(ball.vx - push, ball.vy, nx, ny);
    v.x += push;
    if (what === 'brick') this.hitBrick(ref, speed);
    else if (what === 'boss') this.hitBoss(speed);
    else {
      // i tells the walls apart: 0 left, 1 right, 2 ceiling, 3 floor.
      const i = ny > 0 ? 3 : ny ? 2 : nx > 0 ? 0 : 1;
      this.emit('wall', { speed, i, at: ny ? ball.x / this.world.w : ball.y / this.world.h, x: ball.x });
    }

    // Stuck in a loop between steel and walls? Turn the path by a few degrees.
    this.dullBounces = what === 'wall' || what === 'floor' || ref?.hits === Infinity ? this.dullBounces + 1 : 0;
    if (this.dullBounces > 24) {
      v = rotate(v.x, v.y, (this.rng() - 0.5) * 0.6);
      this.dullBounces = 12;
    }
    v = keepSteep(v.x, v.y, this.speed);
    ball.vx = v.x;
    ball.vy = v.y;
    if (what === 'floor') this.bouncedUp();
  }

  /** `sliced`: the ball went straight through instead of bouncing off. */
  hitBrick(brick, speed = this.speed, sliced = false) {
    const { kind, row, col, across, level, season, w, h } = brick;
    const at = {
      x: brick.x + w / 2, y: brick.y + h / 2, kind, row, col, across, level, season, w, h, speed, sliced,
      i: row * 16 + col,
      at: clamp((this.ball.x - brick.x) / w, 0, 1), // where along its face
      hit: { ...this.ball },
    };
    if (brick.hits === Infinity) return this.emit('steel', at);

    if (this.power) brick.hits = 1; // nothing but metal withstands it
    brick.hits -= 1;
    if (brick.hits > 0) {
      // Remember where it was hit: the cracks spread from there.
      brick.cracks.push({ at: at.at, below: this.ball.y < at.y });
      return this.emit('crack', at);
    }

    this.bricks.splice(this.bricks.indexOf(brick), 1);
    this.award(POINTS[brick.kind] ?? 10);
    if (brick.kind === '*' && this.settings.rocks) this.release(at.x, at.y, brick.season);
    this.emit('brick', at);
    this.streak += 1;
    if (this.streak % 3 === 0) this.emit('streak', { count: this.streak, kind, x: at.x, sliced });

    if (this.bricksLeft === 0) this.finished = true; // step() moves on
  }

  /** Three of these and it is gone. Just after one, the ball only clanks off. */
  hitBoss(speed = this.speed) {
    const { boss } = this;
    const { x, y, w, h } = this.bossBox;
    const at = { x, y, w, h, speed, round: boss.round, hit: { ...this.ball } };
    if (boss.hurt > 0) return this.emit('steel', { ...at, i: 0, at: 0.5 });
    const wound = BOSS.hits - boss.hits; // the drawing it had until now
    boss.hits -= 1;
    boss.hurt = BOSS.shield;
    if (boss.hits === 0) {
      this.finished = true; // step() moves on
      return this.emit('felled', { ...at, wound, points: this.award(BOSS.points + BOSS.bonus) });
    }
    boss.vx = Math.sign(boss.vx) * BOSS.drift[wound + 1];
    this.emit('boss', { ...at, wound, points: this.award(BOSS.points) });
  }

  /**
   * A surprise visitor. WEIGHTED CHANCE: one random number 0..1 lands in one of
   * three stretches, and a longer stretch is hit more often.
   *     0 |---- small 45% ----|--- middle 35% ---|- big 20% -| 1
   * On a crowded board only small ones appear, so the ball still has room.
   */
  release(x, y, season = Math.floor(this.rng() * 4)) {
    const pick = this.rng();
    const size = this.rocks.length >= 8 || pick < 0.45 ? 1 : pick < 0.8 ? 2 : 3;
    // One of the season's two. `look` is only a number here: what a visitor looks
    // like is up to the drawing code.
    this.addRock(x, y, size, 0.25, 2 * season + (this.rng() < 0.5 ? 0 : 1));
  }

  addRock(x, y, size, grace = 0, look = 0) {
    // Pick a random direction in polar form, then convert to x and y.
    const a = this.rng() * TAU;
    const speed = 30 + this.rng() * 35;
    // Each step down from size 3 halves the area, so divides r by √2.
    let r = ROCK_RADIUS;
    for (let s = 3; s > size; s--) r = halfRadius(r);
    const rock = {
      x, y, size, r, grace, look,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed * 0.6,
      angle: a,
      spin: (this.rng() - 0.5) * 1.6,
      seed: 1 + Math.floor(this.rng() * 500),
    };
    this.rocks.push(rock);
    return rock;
  }

  hitRock(rock, nx, ny, speed = this.speed, sliced = false) {
    this.rocks = this.rocks.filter((k) => k !== rock);
    const family = familyOf(this.settings.visitors, rock.look);
    const stack = this.pile(family);
    // The third in a stack counts three times, more in a power up, and then the
    // multiplier goes on top.
    const points = this.award(ROCK_POINTS[rock.size] * stack * (this.power ? POWER_POINTS : 1));
    this.emit('rock', { speed, sliced, family, stack, points, x: rock.x, y: rock.y, size: rock.size, look: rock.look, w: rock.r * 1.5, h: rock.r * 1.5, hit: { ...this.ball } });
    const kind = Object.keys(POWER).find((k) => POWER[k].at === stack);
    if (kind) {
      const bonus = this.award(POWER[kind].bonus);
      this.powers += 1;
      this.startPower(kind);
      this.emit('super', { kind, family, bonus, multiplier: this.multiplier, x: rock.x, y: rock.y });
    }
    if (rock.size === 1) return;
    // `grace` lets the ball get clear before it can hit the new pieces.
    for (const v of splitVelocities(rock.vx, rock.vy, nx, ny, 45)) {
      const piece = this.addRock(rock.x, rock.y, rock.size - 1, 0.2, rock.look);
      piece.vx = v.x;
      piece.vy = v.y;
    }
  }

  loseBall() {
    const how = { speed: this.speed, x: this.ball.x };
    this.lives -= 1;
    if (this.lives > 0) {
      this.serve();
      this.emit('lost', how);
    } else {
      this.state = 'over';
      this.emit('over', how);
    }
  }

  /** A boss after every third wall, then the next wall, until there are none left. */
  moveOn() {
    const next = this.level + 1;
    if (!this.boss && next % ROUND === 0) this.summon(next / ROUND - 1);
    else if (next < LEVELS.length) this.loadLevel(next, true);
    else {
      this.boss = null;
      this.state = 'won';
      this.emit('won');
      return;
    }
    this.emit('cleared', { name: this.title });
  }

  /** The boss appears round the moving ball, as a new wall does: see `insideWall`. */
  summon(round) {
    this.bricks = []; // any metal left over
    this.finished = false;
    this.boss = {
      round, hits: BOSS.hits, x: this.world.w / 2, vx: BOSS.drift[0] * (this.rng() < 0.5 ? -1 : 1), hurt: 0, age: 0,
    };
    this.arriving = true;
  }

  /**
   * Where a perfect player would stand. Runs the demo behind the title screen
   * and lets the tests play whole levels.
   * Time to reach the paddle is distance / speed; unfold the side walls with
   * fold(). `aim` (-1..1) hits off-centre so shots vary.
   */
  autopilot(aim = 0) {
    const { x, y, vx, vy } = this.ball;
    const r = this.ballR;
    if (this.state !== 'play' || vy >= 0) return x;
    const t = (y - this.paddleY - this.settings.paddleH - r) / -vy;
    const landing = fold(x + vx * Math.max(0, t), r, this.world.w - r);
    return landing - aim * this.settings.paddleW * 0.45;
  }
}
