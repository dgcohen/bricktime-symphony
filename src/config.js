// World units. y points UP and the origin is bottom-left, the way it is in maths
// class (and in three.js), not down as in 2D canvas.
export const BASE = 480; // the shorter side of the world is always this long

/**
 * The playfield fills the window, so its shape follows the window's.
 *   aspect = width / height, therefore width = height * aspect.
 * The shorter side stays at BASE, which keeps sizes and speeds comparable.
 * Extreme shapes are limited; the view centres those on black.
 */
export function worldFor(width, height) {
  const aspect = Math.min(2.4, Math.max(0.45, width / height || 4 / 3));
  // `bar` is how much of the top lies under the score and the buttons. The ball goes
  // there, but bricks and visitors stay below it. The view fills it in.
  return aspect >= 1 ? { w: BASE * aspect, h: BASE, bar: 0 } : { w: BASE, h: BASE / aspect, bar: 0 };
}

export const BRICK = {
  pitchY: 15, // distance from one row to the next, on a BASE-tall board
  gap: 1.5, // the thin line of background between bricks
  top: 36, // room above the first row for the ball to bounce around in
};

export const PADDLE_Y = 22; // underside of the paddle, on a BASE-tall board

/**
 * HOW TALL THIS BOARD IS, against the one the game was tuned on. A landscape
 * window is BASE tall and gets 1; a phone held upright is nearly twice that.
 * Widths already follow the window, because the wall divides it into columns
 * and the shorter side is always BASE. Heights did not, so on a phone the wall
 * huddled in the top quarter with a long empty drop below it. Stretching the
 * row pitch, the room above the wall and the paddle's place by this keeps them
 * all at the same share of the board, whatever shape the window is.
 */
export const tallness = ({ h }) => h / BASE;

export const PADDLE_KEY_SPEED = 620; // units/second when steering by keyboard
export const PADDLE_MAX_SPEED = 3200; // so a mouse flick stays a real, finite velocity

export const BALL_SPEED = 290;
export const LIVES = 3;

// What the game says where a level's name would go: one for each of the 12 levels. Up
// to 16 letters fit beside the score on a phone.
export const PHRASES = [
  'Keep going', 'Keep on bouncing', 'Nice and easy', 'Stay loose', 'Find your rhythm', 'On a roll',
  'Feel the breeze', 'Eyes on the ball', "Don't look down", 'Almost musical', 'One more brick', 'Take a bow',
];
export const phraseFor = (level) => PHRASES[level % PHRASES.length];

export const STEP = 1 / 240; // physics time step in seconds

export const ROCK_RADIUS = 28; // a size-3 rock; smaller ones derive from it
export const ROCK_POINTS = { 3: 20, 2: 50, 1: 100 };
export const ROCK_ZONE = { floor: 130, ceiling: 35 }; // rocks keep this far from bottom and top

/**
 * THE STACK: hit visitors of one family, one after another, and they line up. A
 * different family breaks the line. Three long is a POWER UP, six long a SUPER
 * POWER UP, in which nothing but metal stops the ball.
 *   speed, size   how many times faster and bigger the ball gets
 *   wild          how much the screen goes along with it, 0..1
 */
export const POWER = {
  plain: { at: 3, seconds: 8, speed: 2.2, size: 1.55, bonus: 1000, wild: 0.1 },
  super: { at: 6, seconds: 12, speed: 2.7, size: 1.95, bonus: 5000, wild: 0.8 },
};
export const POWER_RADIUS = 17; // never so big that the ball cannot fit above the wall
export const POWER_POINTS = 2; // visitors sliced while it lasts pay this much more

/**
 * FOUR SEASONS, two visitors each. A ? brick shows its season, so you know it hides one
 * of two. `look` numbers them all: season 0..3 and choice 0..1 become
 *     look = 2 · season + choice,
 * and back again: season = floor(look / 2), choice = look mod 2.
 */
export const SEASONS = ['winter', 'spring', 'summer', 'fall'];
export const FAMILIES = ['snowmen', 'penguins', 'flowers', 'eggs', 'suns', 'coconuts', 'pumpkins', 'ghosts'];
/** Which family a visitor belongs to, given the player's choice in the settings. */
export const familyOf = (choice, look) => (choice === 'mixed' ? FAMILIES[look % FAMILIES.length] : choice);

// Everything the player can change. The settings panel is built from these tables.
export const SLIDERS = {
  paddleW: { label: 'Paddle width', min: 40, max: 240, step: 10, value: 90 },
  paddleH: { label: 'Paddle height', min: 6, max: 26, step: 2, value: 10 },
  ballR: { label: 'Ball size', min: 3, max: 14, step: 1, value: 6 },
  speed: { label: 'Speed', min: 0.6, max: 1.8, step: 0.1, value: 1, unit: 'x' },
  textureStrength: { label: 'Texture strength', min: 0, max: 100, step: 5, value: 25, unit: '%' },
  backdrop: { label: 'Background dots', min: 0, max: 40, step: 2, value: 10, unit: '%' },
  city: { label: 'City strength', min: 0, max: 100, step: 5, value: 100, unit: '%' },
  breeze: { label: 'Breeze', min: 0, max: 100, step: 5, value: 0, unit: '%' },
  breezeSpeed: { label: 'Breeze speed', min: 0.2, max: 3, step: 0.1, value: 1, unit: 'x' },
  textureSize: { label: 'Texture size', min: 1, max: 6, step: 1, value: 1 },
  volume: { label: 'Volume', min: 0, max: 100, step: 5, value: 60, unit: '%', group: 'sound' },
  music: { label: 'Music', min: 0, max: 100, step: 5, value: 50, unit: '%', group: 'sound' },
  detune: { label: 'Detune', min: 0, max: 40, step: 1, value: 5, unit: ' cents', group: 'sound' },
  ring: { label: 'Ring length', min: 30, max: 300, step: 10, value: 100, unit: '%', group: 'sound' },
  hardness: { label: 'Hardness', min: 30, max: 300, step: 10, value: 100, unit: '%', group: 'sound' },
  body: { label: 'Hollow body', min: 0, max: 150, step: 5, value: 60, unit: '%', group: 'sound' },
  chirps: { label: 'FM chirps', min: 0, max: 150, step: 5, value: 60, unit: '%', group: 'sound' },
  reverb: { label: 'Reverb', min: 0, max: 100, step: 5, value: 30, unit: '%', group: 'sound' },
  echo: { label: 'Echo', min: 0, max: 100, step: 5, value: 45, unit: '%', group: 'sound' },
  roomSize: { label: 'Room size', min: 3, max: 30, step: 1, value: 9, unit: ' m', group: 'sound' },
};

export const CHOICES = {
  texture: {
    label: 'Texture',
    value: 'dots',
    options: {
      solid: 'None', dots: 'Dots', stripes: 'Stripes', checks: 'Checks', zigzag: 'Zigzag',
      weave: 'Weave', hatch: 'Crosshatch', gravel: 'Speckle',
    },
  },
  palette: {
    label: 'Colors',
    value: 'kaleido',
    options: { kaleido: 'Kaleidoscope', neutral: 'Neutral mix', spectrum: 'Full spectrum', warm: 'Warm', cool: 'Cool', pastel: 'Pastel' },
  },
  visitors: {
    label: 'Visitors',
    group: 'game',
    value: 'mixed',
    options: {
      mixed: 'By season', snowmen: 'Snowmen', penguins: 'Penguins', flowers: 'Flowers', eggs: 'Eggs',
      suns: 'Suns', coconuts: 'Coconuts', pumpkins: 'Pumpkins', ghosts: 'Ghosts',
    },
  },
  scale: {
    label: 'Notes',
    group: 'sound',
    value: 'mixed',
    options: { mixed: 'Pentatonic + passing notes', pentatonic: 'Pentatonic only', dorian: 'All seven notes' },
  },
  material: {
    label: 'Material',
    group: 'sound',
    value: 'object',
    options: { object: 'By object', clay: 'Clay', wood: 'Wood', metal: 'Metal', glass: 'Glass' },
  },
};

export const defaultSettings = () => ({
  ...Object.fromEntries(Object.entries({ ...SLIDERS, ...CHOICES }).map(([k, s]) => [k, s.value])),
  slice: true,
  oneCut: true, // a slice breaks stone at once, however many hits it has left
  powers: true,
  rocks: true,
  sound: true,
  beat: true,
});

/**
 * A finger is blunter than a mouse, and a phone is a smaller piece of glass, so the
 * same world units land on fewer screen pixels. Touch players start out chunkier.
 */
export const TOUCH = { paddleW: 140, paddleH: 16, ballR: 10 };
