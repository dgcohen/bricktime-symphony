// Wires the pieces together: input -> game -> picture, sound and dialogs.
import './style.css';
import { PADDLE_KEY_SPEED, STEP } from './config.js';
import { City } from './city.js';
import { Dream } from './dream.js';
import { Game } from './game.js';
import { clamp } from './math.js';
import { Lettering } from './lettering.js';
import { keyOf, lift } from './harmony.js';
import { createMusic, fileFor } from './music.js';
import { phraseFor, taunt } from './phrases.js';
import { createSound } from './sound.js';
import { buildLock, buildSettings, hideDialog, loadSettings, showDialog, showStatus, stretchTitle } from './ui.js';
import { View } from './view.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('board');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Letters are measured to be stretched, so have the font ready first. If it takes
// too long, start with whatever the browser has.
await Promise.race([
  Promise.all([
    document.fonts.load("800 20px 'Archivo'"),
    document.fonts.load("500 20px 'Roboto Serif'"),
  ]).catch(() => {}),
  new Promise((done) => setTimeout(done, 1500)),
]);

const settings = loadSettings();
const game = new Game({ settings });
const view = new View(canvas, calm);
const city = new City(document.getElementById('city'));
const dream = new Dream(document.getElementById('dream'));
const lettering = new Lettering(document.getElementById('lettering'), calm);
const sound = createSound(settings);
const music = createMusic(sound, settings);
let key = keyOf(0); // the key and mode of the moment, for all music and sound
let keyLevel = 0; // the level it belongs to
const hear = (event) => sound.play(event, { width: game.world.w, harmony: key });

let demo = true;
let paused = false;
let target = 0;
const keys = new Set();

// ---------------------------------------------------------------- dialogs

function begin(level = 0) {
  demo = false;
  paused = false;
  hideDialog();
  view.clear();
  lettering.clear();
  city.renew();
  game.start(level);
  key = keyOf(level);
  keyLevel = level;
  hear({ type: 'on' });
  document.activeElement?.blur();
}

function title() {
  demo = true;
  paused = false;
  game.start(0);
  if (!calm) game.launch();
  showDialog({
    heading: 'Bricktime',
    serif: 'Symphony',
    text: 'Slide the paddle with your mouse, finger or arrow keys. Click or press Space to launch. Pick a level or start from the top.',
    button: 'Play',
    onOk: () => begin(0),
    onLevel: begin,
  });
}

function setPaused(on) {
  if (demo || on === paused || !['ready', 'play'].includes(game.state)) return;
  paused = on;
  if (!on) {
    hideDialog();
    hear({ type: 'on' });
    document.activeElement?.blur();
    return;
  }
  showDialog({
    heading: 'Paused',
    text: phraseFor(game.level),
    button: 'Keep playing',
    onOk: () => setPaused(false),
    second: 'New game',
    onSecond: title,
  });
}

// Asked for by the player, so it clicks. Losing focus also pauses, but silently.
function togglePause() {
  if (!paused && !demo && ['ready', 'play'].includes(game.state)) hear({ type: 'off' });
  setPaused(!paused);
}

const DIALOGS = {
  over: () => showDialog({
    heading: 'Oops!',
    text: `That was the last ball. You scored ${game.score.toLocaleString('en-US')}.`,
    button: 'Try this level again',
    onOk: () => begin(game.level),
    onLevel: begin,
  }),
  won: () => showDialog({
    heading: 'You did it!',
    text: `Every level cleared with ${game.score.toLocaleString('en-US')} points.`,
    button: 'Play again',
    onOk: () => begin(0),
    onLevel: begin,
  }),
};

// ------------------------------------------------------------------ input

const panel = buildSettings(settings, {
  // Freeze the game behind the panel. A ball in flight waits for "Keep playing".
  onSound: () => sound.preview(key),
  onOpen: () => {
    if (!demo) paused = true;
  },
  onClose: () => {
    if (demo || !paused) return;
    paused = false;
    if (game.state === 'play') setPaused(true);
    else if (game.state === 'ready') hideDialog();
  },
});
document.getElementById('pause').onclick = () => togglePause();
document.getElementById('settings').onclick = () => {
  hear({ type: 'on' });
  panel.open();
};

buildLock();

const full = document.getElementById('full');
full.hidden = !document.fullscreenEnabled;
const toggleFull = () => {
  const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  change.catch(() => {}); // the browser may say no; the game still fills the window
};
full.onclick = toggleFull;

// The playfield takes the shape of the space it has. Its size is remembered
// here, so that the frame loop never has to measure the page: asking for a size
// right after writing a style makes the browser lay the whole page out again.
let screenW = 0;
let screenH = 0;
const hud = document.querySelector('.hud');
function fit() {
  screenW = innerWidth; // the city runs to the very edges, notch and all
  screenH = innerHeight;
  const bar = hud.getBoundingClientRect().bottom - stage.getBoundingClientRect().top;
  view.resize(stage.clientWidth, stage.clientHeight, bar, game);
}
new ResizeObserver(fit).observe(stage);

// Sound may only start from something the player does. Capturing means this runs
// before any other handler, so the very first click is already heard.
for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, sound.wake, { capture: true });

// Linear map from screen pixels to world units: subtract the origin, then scale.
const pointAt = (e) => {
  const box = canvas.getBoundingClientRect();
  target = ((e.clientX - box.left) / box.width) * game.world.w;
};
addEventListener('pointermove', (e) => {
  if (!panel.isOpen()) pointAt(e);
});
const inPlay = (e) => !demo && !paused && !e.target.closest('button');
stage.addEventListener('pointerdown', (e) => {
  pointAt(e);
  if (e.pointerType === 'mouse' && inPlay(e)) game.launch();
});
// On touch, wait for the finger to lift so it can aim first.
stage.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'mouse' && inPlay(e)) game.launch();
});

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || panel.isOpen()) return;
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') return togglePause();
  if (e.key === 'f') return toggleFull();
  if (e.key === '[') return panel.nudge('paddleW', -1);
  if (e.key === ']') return panel.nudge('paddleW', 1);
  if (e.target.closest?.('input, button')) return; // let controls use their own keys
  if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(e.key)) {
    keys.add(e.key);
    e.preventDefault();
  }
  if (e.key === ' ' && !demo && !paused) {
    game.launch();
    e.preventDefault();
  }
});
addEventListener('keyup', (e) => keys.delete(e.key));
addEventListener('blur', () => {
  keys.clear();
  setPaused(true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
  playMusic(); // a hidden page draws no frames, so do it here
});

/** Music while playing, and while the settings are open so that you can set it. */
function playMusic() {
  const on = !demo && !document.hidden && ['ready', 'play'].includes(game.state) && (!paused || panel.isOpen());
  music.play(on ? game.level : null, key);
}

// ------------------------------------------------------------------- loop

/**
 * FIXED TIME STEP
 * Screens refresh at 60, 120 or 144 Hz. If physics ran once per frame the game
 * would run at a different speed on each. Instead real time is poured into
 * `bank`, and we take out equal 1/240 s steps until less than one is left.
 */
let last;
let bank = 0;
let aim = 0.3;

function frame(now) {
  // At most 0.1 s, so a hiccup never turns into a huge catch-up.
  const dt = clamp((now - (last ?? now)) / 1000, 0, 0.1);
  last = now;

  if (!paused && !panel.isOpen()) {
    bank += dt;
    const dir = (keys.has('ArrowRight') || keys.has('d')) - (keys.has('ArrowLeft') || keys.has('a'));
    if (dir) {
      const half = settings.paddleW / 2;
      target = clamp(game.paddle.x + dir * PADDLE_KEY_SPEED * dt, half, game.world.w - half);
    }
    while (bank >= STEP) {
      bank -= STEP;
      if (!demo || !calm) game.step(STEP, demo ? game.autopilot(aim) : target);
    }
    view.animate(dt, game.arriving);
  }

  // A new level brings its own key, and a power up lifts it. Do this before any event
  // of this frame is heard, so that all of them are in the new key already.
  const events = game.events.splice(0);
  if (game.level !== keyLevel) {
    key = keyOf(game.level);
    keyLevel = game.level;
  } else if (!demo && events.some((e) => e.type === 'super') && !fileFor(game.level)) key = lift(key);
  playMusic();

  for (const event of events) {
    if (event.type === 'paddle') aim = Math.random() * 1.6 - 0.8;
    if (event.type === 'brick') view.burst(event);
    if (event.type === 'crack') view.burst(event, 0.12);
    if (event.type === 'rock') {
      view.burst(event);
      if (event.stack === game.stack.count) view.grow();
      lettering.pop(event, game.world);
    }
    if (event.type === 'spent') view.topple(event, calm);
    if (event.type === 'toppled') {
      view.topple(event, calm);
      if (!demo) lettering.broke(event, taunt());
    }
    if (event.type === 'super') view.celebrate(event, calm);
    if (event.type === 'cleared') {
      city.renew();
      if (!demo) lettering.announce(phraseFor(game.level));
    }
    if (demo) {
      if (['cleared', 'lost', 'over'].includes(event.type)) {
        if (event.type !== 'lost') game.start(0);
        game.launch();
      }
      continue;
    }
    music.hit(event);
    hear(event);
    DIALOGS[event.type]?.();
  }

  stage.classList.toggle('playing', !demo && !paused && game.state === 'play');
  stage.classList.toggle('waiting', !demo && !paused && game.state === 'ready');
  showStatus(game, demo);
  view.draw(game);
  city.draw(screenW, screenH, view.scale, settings.city);
  city.blow(dt, calm ? 0 : settings.breeze / 100, settings.breezeSpeed);
  dream.draw(screenW, screenH, view.scale, view.time, calm ? 0 : view.hot, view.party?.family);
  lettering.draw(game, view);
  stretchTitle(now / 1000, calm ? 0 : 1);
}

fit();
target = game.world.w / 2;
title();
view.renderer.setAnimationLoop(frame);
