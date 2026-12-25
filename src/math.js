// All of the game's geometry, as small pure functions. No three.js in here, so
// every idea can be read (and tested) on its own.
//
// Notation used in the comments:
//   p, v, n    vectors: position, velocity, surface normal (n has length 1)
//   a · b      dot product, ax*bx + ay*by
//   |v|        length of v

export const TAU = Math.PI * 2; // one full turn, in radians

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * DOT PRODUCT   a · b = |a| |b| cos(angle between them)
 * Its SIGN is what a game mostly needs: with a surface normal n,
 *   v · n < 0  means moving into the surface,
 *   v · n > 0  means moving away from it.
 */
export const dot = (ax, ay, bx, by) => ax * bx + ay * by;

/**
 * NORMALISE, THEN SCALE   v' = v / |v| * length
 * |v| comes from Pythagoras: sqrt(vx² + vy²). Dividing by it leaves a unit
 * vector (pure direction), so we can pick the speed separately.
 */
export function setLength(vx, vy, length) {
  const m = Math.hypot(vx, vy);
  return m === 0 ? { x: 0, y: length } : { x: (vx / m) * length, y: (vy / m) * length };
}

/**
 * REFLECTION   v' = v - 2 (v · n) n
 *
 * Split v into the part along n, which is (v · n) n, and the part along the
 * surface. A mirror bounce keeps the surface part and flips the other one.
 * Subtracting (v · n) n once cancels it; subtracting it twice flips it.
 *
 *      \  |n /
 *     v \ | / v'        angle in = angle out
 *  ______\|/______
 */
export function reflect(vx, vy, nx, ny) {
  const k = 2 * dot(vx, vy, nx, ny);
  return { x: vx - k * nx, y: vy - k * ny };
}

/**
 * PADDLE STEERING   polar -> cartesian
 *
 * A true mirror bounce would give the player no control, so the paddle cheats:
 * the hit position u (-1 left tip, 0 middle, +1 right tip) picks the angle.
 * Measuring the angle from straight up swaps the usual sin and cos:
 *   vx = s sin(θ),  vy = s cos(θ)
 * and sin² + cos² = 1 guarantees the speed is still exactly s.
 */
export const MAX_BOUNCE = Math.PI / 3; // 60 degrees
export function paddleBounce(u, speed) {
  const theta = clamp(u, -1, 1) * MAX_BOUNCE;
  return { x: speed * Math.sin(theta), y: speed * Math.cos(theta) };
}

/**
 * NO ENDLESS SIDEWAYS BALLS
 * If the vertical share of the velocity is too small, raise it to a minimum and
 * solve Pythagoras for the horizontal part: |vx| = sqrt(s² - vy²).
 */
export function keepSteep(vx, vy, speed, minShare = 0.2) {
  const minVy = speed * minShare;
  if (Math.abs(vy) >= minVy) return { x: vx, y: vy };
  const y = vy < 0 ? -minVy : minVy;
  const x = Math.sqrt(speed * speed - minVy * minVy) * (vx < 0 ? -1 : 1);
  return { x, y };
}

/** ROTATION by angle a: x' = x cos a - y sin a,  y' = x sin a + y cos a */
export function rotate(x, y, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: x * c - y * s, y: x * s + y * c };
}

/**
 * MOVING CIRCLE vs CIRCLE: when do they first touch?
 *
 * Work relative to the other circle, so it stands still and the ball moves
 * with v = vBall - vRock. Let m = pBall - pRock and R = r1 + r2. They touch when
 *     |m + v t| = R
 * Squaring gives a quadratic in t:
 *     (v·v) t² + 2 (m·v) t + (m·m - R²) = 0
 *         a          2b            c
 * The discriminant b² - ac says whether the path misses (< 0) or hits, and the
 * smaller root is the first touch.
 *
 * Returns { t, nx, ny } or null. t is in seconds, n points at the ball.
 */
export function sweepCircle(mx, my, vx, vy, R, maxT) {
  const b = dot(mx, my, vx, vy);
  if (b >= 0) return null; // not getting closer

  const c = dot(mx, my, mx, my) - R * R;
  let t = 0; // c < 0 means already overlapping: touch is right now
  if (c > 0) {
    const a = dot(vx, vy, vx, vy);
    const disc = b * b - a * c;
    if (disc < 0) return null;
    t = (-b - Math.sqrt(disc)) / a;
    if (t > maxT) return null;
  }
  const n = setLength(mx + vx * t, my + vy * t, 1);
  return { t, nx: n.x, ny: n.y };
}

/**
 * MOVING CIRCLE vs BOX, for bricks and the paddle.
 *
 * The simple approach is to move the ball, then ask "does it overlap?". With
 * thin bricks a fast ball can be in front of one on this frame and behind it on
 * the next: TUNNELLING. So we solve for the exact time of impact instead.
 *
 * Trick 1, Minkowski sum: a circle of radius r hitting a box is the same as a
 * POINT hitting that box grown by r on every side, with rounded corners.
 *
 *      .-----------------.
 *     /  +-------------+  \      + the real box
 *     |  |             |  |      . grown by the ball's radius
 *     \  +-------------+  /
 *      '-----------------'
 *
 * Trick 2, slabs: a box is where a vertical band and a horizontal band overlap.
 * The path x(t) = x + vx t is inside the vertical band between two times, and
 * likewise for y. It is in the box when it is inside BOTH bands, so
 *     tEnter = max(entry times),  tExit = min(exit times),
 * and there is a hit only if tEnter <= tExit. Whichever band was entered last
 * is the face that got hit, which gives the normal.
 *
 * If the point enters beside a corner, the outline there is really a quarter
 * circle, so we hand over to sweepCircle.
 *
 * box = { x, y, w, h } with x, y the bottom-left corner.
 */
export function sweepBox(px, py, vx, vy, r, box, maxT) {
  const x0 = box.x;
  const x1 = box.x + box.w;
  const y0 = box.y;
  const y1 = box.y + box.h;

  // Closest point of the box to the ball: clamp each coordinate separately.
  const qx = clamp(px, x0, x1);
  const qy = clamp(py, y0, y1);
  const gap2 = (px - qx) ** 2 + (py - qy) ** 2;

  // Already touching, e.g. the paddle grew or slid into the ball.
  if (gap2 < r * r) {
    let n;
    if (gap2 > 0) {
      n = setLength(px - qx, py - qy, 1);
    } else {
      // The centre is inside the box: leave through the nearest face.
      const faces = [
        [px - x0, -1, 0],
        [x1 - px, 1, 0],
        [py - y0, 0, -1],
        [y1 - py, 0, 1],
      ].sort((a, b) => a[0] - b[0]);
      n = { x: faces[0][1], y: faces[0][2] };
    }
    return dot(vx, vy, n.x, n.y) < 0 ? { t: 0, nx: n.x, ny: n.y } : null;
  }

  let tEnter = -Infinity;
  let tExit = Infinity;
  let nx = 0;
  let ny = 0;

  if (vx === 0) {
    if (px <= x0 - r || px >= x1 + r) return null; // parallel and outside
  } else {
    const tA = (x0 - r - px) / vx;
    const tB = (x1 + r - px) / vx;
    tEnter = Math.min(tA, tB);
    tExit = Math.max(tA, tB);
    nx = -Math.sign(vx);
  }
  if (vy === 0) {
    if (py <= y0 - r || py >= y1 + r) return null;
  } else {
    const tA = (y0 - r - py) / vy;
    const tB = (y1 + r - py) / vy;
    if (Math.min(tA, tB) > tEnter) {
      tEnter = Math.min(tA, tB);
      nx = 0;
      ny = -Math.sign(vy);
    }
    tExit = Math.min(tExit, Math.max(tA, tB));
  }
  if (tEnter > tExit || tExit < 0 || tEnter > maxT) return null;

  const t = Math.max(0, tEnter);
  const hx = px + vx * t;
  const hy = py + vy * t;
  const cx = clamp(hx, x0, x1);
  const cy = clamp(hy, y0, y1);
  if (hx !== cx && hy !== cy) {
    return sweepCircle(px - cx, py - cy, vx, vy, r, maxT); // corner region
  }
  return tEnter < 0 ? null : { t, nx, ny };
}

/**
 * SPLITTING A ROCK
 *
 * Size: two halves should have the same total area as the parent:
 *     2 π r'² = π r²   so   r' = r / √2
 *
 * Velocity: equal masses pushed apart with +k and -k leave the total momentum
 * unchanged: m(v + k) + m(v - k) = 2 m v. The push goes sideways to the hit,
 * and the perpendicular of (nx, ny) is (-ny, nx).
 */
export const halfRadius = (r) => r / Math.SQRT2;
export function splitVelocities(vx, vy, nx, ny, kick) {
  const kx = -ny * kick;
  const ky = nx * kick;
  return [
    { x: vx + kx, y: vy + ky },
    { x: vx - kx, y: vy - ky },
  ];
}

/**
 * TRIANGLE WAVE, used by the autopilot to guess where the ball will land.
 * A ball bouncing between two walls is a straight line in a world of mirrored
 * rooms. Fold that line back into the real room to undo the bounces.
 */
export function fold(x, lo, hi) {
  const span = hi - lo;
  const m = (((x - lo) % (2 * span)) + 2 * span) % (2 * span); // true modulo
  return lo + (m <= span ? m : 2 * span - m);
}

/**
 * EQUAL TEMPERAMENT   f = 440 * 2^(n/12)
 * An octave doubles the frequency and has 12 equal steps, so each semitone
 * multiplies by the twelfth root of 2.
 */
export const semitone = (n, base = 440) => base * 2 ** (n / 12);

/**
 * OKLCH -> linear RGB
 *
 * RGB is how screens work, not how eyes work. OKLCH describes a colour as
 * lightness L, chroma C (vividness) and hue h (an angle round the colour wheel),
 * spaced so equal steps look equal. That is what makes an even rainbow.
 *
 * (C, h) are polar coordinates, so step one is the usual polar -> cartesian.
 * Step two, a matrix, gives the response of the eye's three cone types; cubing
 * undoes the eye's compressed response to light; a last matrix mixes the cones
 * back into red, green and blue. Colours a screen cannot show are clamped.
 */
export function oklch(L, C, hue) {
  const h = (hue / 360) * TAU;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ].map((x) => clamp(x, 0, 1));
}

/** LINEAR INTERPOLATION: t = 0 gives a, t = 1 gives b, 0.5 is half way. */
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = (p, q, t) => p.map((x, i) => lerp(x, q[i], t));

/**
 * EXPONENTIAL DECAY   v(t) = v0 e^(-k t)
 * Air resistance removes a fixed SHARE of the speed per second, not a fixed
 * amount. Multiplying by e^(-k dt) is exact for any dt, so it looks the same at
 * every frame rate (unlike v *= 0.95 per frame).
 */
export const decay = (k, dt) => Math.exp(-k * dt);

/** SMOOTHSTEP   3t² - 2t³: from 0 to 1 with zero slope at both ends. */
export const smoothstep = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/**
 * GOLDEN RATIO SEQUENCE   frac(n φ)
 * Turns 0, 1, 2, ... into numbers in 0..1 that spread evenly and never bunch up,
 * the same ones every time. Handy for giving each object its own fixed value.
 */
export const golden = (n) => (n * 0.6180339887498949) % 1;

/**
 * REPEATABLE RANDOM NUMBERS (the "mulberry32" generator)
 * Multiplying whole numbers that overflow 32 bits scrambles them thoroughly.
 * The same seed always gives the same sequence, so a sound can be repeated.
 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * DAMPED SPRING   1 - e^(-k t) cos(w t)
 * Runs from 0 to 1 but overshoots and wobbles before it settles, like something
 * dropped onto a spring. The cosine is the wobble, the exponential calms it.
 */
export const spring = (t, k = 5, w = 13) => (t <= 0 ? 0 : 1 - Math.exp(-k * t) * Math.cos(w * t));
