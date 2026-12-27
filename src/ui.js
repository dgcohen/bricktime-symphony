// Everything around the drawing: status line, option sliders, dialogs.
import { CHOICES, SLIDERS, TOUCH, defaultSettings } from './config.js';
import { StretchWord } from './lettering.js';
import { LEVELS } from './levels.js';
import { phraseFor } from './phrases.js';

const $ = (id) => document.getElementById(id);

// Storage can be blocked (private windows, embedded pages); play on regardless.
const store = {
  get(key) {
    try {
      // The game had other names before: anything saved then still counts.
      const saved = ['bricktime', 'brainbricks', 'brickteroids']
        .map((name) => localStorage.getItem(`${name}.${key}`)).find((value) => value !== null);
      return JSON.parse(saved);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try { localStorage.setItem(`bricktime.${key}`, JSON.stringify(value)); } catch { /* fine */ }
  },
};

const touch = () => matchMedia('(pointer: coarse)').matches;
/** Where a new player begins, and what Reset goes back to. */
const startingSettings = () => ({ ...defaultSettings(), ...(touch() && TOUCH) });

// Every setting is saved at once, touched or not. One still at a starting value of the
// past was never chosen, so it moves along to the new one; the rest are kept.
const PAST = { palette: ['neutral'] };
const PAST_TOUCH = { ...PAST, paddleW: [120, 90], paddleH: [10], ballR: [8, 6] };

export function loadSettings() {
  const settings = startingSettings();
  let saved = store.get('settings.v5');
  if (!saved && (saved = store.get('settings.v4')) && saved.breeze === 40) delete saved.breeze;
  if (!saved && (saved = store.get('settings.v3'))) {
    for (const [key, past] of Object.entries(touch() ? PAST_TOUCH : PAST)) {
      if (past.includes(saved[key])) delete saved[key];
    }
  }
  if (!saved) {
    // Saved before the fine-dot texture: keep everything else, take the new texture.
    const { texture, textureStrength, textureSize, backdrop, ...rest } = 
      store.get('settings.v2') ?? { ...store.get('settings'), palette: null };
    saved = rest;
  }
  saved.powers ??= saved.supers ?? saved.jackpots; // its older names
  if (saved.visitors === 'carrots') saved.visitors = 'pumpkins';
  if (saved.visitors === 'bluebirds') saved.visitors = 'eggs';
  if (saved.visitors === 'birds') saved.visitors = 'penguins'; // they grew up
  if (saved.visitors === 'melons') saved.visitors = 'coconuts';
  for (const key of Object.keys(settings)) {
    if (typeof saved[key] !== typeof settings[key]) continue;
    const s = SLIDERS[key];
    if (s) settings[key] = Math.min(s.max, Math.max(s.min, saved[key]));
    else if (!CHOICES[key] || saved[key] in CHOICES[key].options) settings[key] = saved[key];
  }
  return settings;
}

export function buildSettings(settings, { onOpen, onClose, onSound }) {
  const dialog = $('panel');
  const form = $('options');
  const slider = ([key, s]) => `
    <label class="slider"><span>${s.label}</span><output id="${key}-out"></output>
      <input type="range" name="${key}" min="${s.min}" max="${s.max}" step="${s.step}" /></label>`;
  const choice = ([key, c]) => `
    <label class="choice"><span>${c.label}</span><select name="${key}">${Object.entries(c.options)
    .map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select></label>`;
  const isTexture = ([key]) => key.startsWith('texture') || key.startsWith('breeze') || key === 'backdrop' || key === 'city';
  const isSound = ([, s]) => s.group === 'sound';
  const sliders = Object.entries(SLIDERS);

  form.innerHTML = `
    <h3>Look</h3>${Object.entries(CHOICES).filter(([, c]) => !c.group).reverse().map(choice).join('')}${sliders.filter(isTexture).map(slider).join('')}
    <h3>Paddle and ball</h3>${sliders.filter((s) => !isTexture(s) && !isSound(s)).map(slider).join('')}
    <h3>Game</h3>
    <label class="switch"><span>Slice through brick ends</span><input type="checkbox" name="slice" /></label>
    <label class="switch"><span>Slices break stone in one hit</span><input type="checkbox" name="oneCut" /></label>
    <label class="switch"><span>Visitors in ? bricks</span><input type="checkbox" name="rocks" /></label>
    <label class="switch"><span>Stack and power ups</span><input type="checkbox" name="powers" /></label>
    ${choice(['visitors', CHOICES.visitors])}
    <h3>Sound</h3>
    <label class="switch"><span>Sound</span><input type="checkbox" name="sound" /></label>
    <label class="switch"><span>Hits play drums and chords</span><input type="checkbox" name="beat" /></label>
    ${Object.entries(CHOICES).filter(isSound).map(choice).join('')}${sliders.filter(isSound).map(slider).join('')}
    <button type="button" id="reset">Reset to defaults</button>`;

  const show = () => {
    for (const [key, s] of sliders) {
      form.elements[key].value = settings[key];
      $(`${key}-out`).textContent = (s.step < 1 ? settings[key].toFixed(1) : settings[key]) + (s.unit ?? '');
    }
    for (const key of Object.keys(CHOICES)) form.elements[key].value = settings[key];
    for (const key of ['slice', 'oneCut', 'powers', 'rocks', 'sound', 'beat']) form.elements[key].checked = settings[key];
  };
  const set = (changes) => {
    Object.assign(settings, changes);
    store.set('settings.v5', settings);
    show();
  };

  form.addEventListener('input', ({ target: t }) => {
    const isSoundSetting = ['sound', 'beat'].includes(t.name) || (SLIDERS[t.name] ?? CHOICES[t.name])?.group === 'sound';
    set({ [t.name]: t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value });
    if (isSoundSetting) onSound();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('reset').onclick = () => {
    set(startingSettings());
    onSound();
  };
  $('close').onclick = () => dialog.close();
  dialog.addEventListener('close', onClose); // also covers the Esc key
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close()); // click outside
  show();

  return {
    open() {
      onOpen();
      dialog.showModal();
    },
    isOpen: () => dialog.open,
    nudge(key, steps) {
      const s = SLIDERS[key];
      set({ [key]: Math.min(s.max, Math.max(s.min, settings[key] + steps * s.step)) });
    },
  };
}

/** The padlock. The phone app watches the saved value and does the locking. */
export function buildLock() {
  const button = $('lock');
  button.hidden = !window.canLockRotation;
  const show = (locked) => button.setAttribute('aria-pressed', locked);
  show(store.get('locked') === true);
  button.onclick = () => {
    const locked = button.getAttribute('aria-pressed') !== 'true';
    store.set('locked', locked);
    show(locked);
  };
}

let shown = '';
export function showStatus(game, demo) {
  const score = demo ? 0 : game.score;
  const best = Math.max(store.get('best') ?? 0, score);
  const key = [score, game.level, game.lives, demo, best, game.multiplier].join();
  if (key === shown) return; // touch the DOM only when something changed
  shown = key;
  if (!demo) store.set('best', best);
  $('score').textContent = score.toLocaleString('en-US');
  $('best').textContent = best.toLocaleString('en-US');
  $('multiplier').hidden = demo || game.multiplier === 1;
  $('multiplier').textContent = `×${game.multiplier}`;
  $('level').textContent = demo ? 'Demo' : phraseFor(game.level);
  $('balls').innerHTML = demo ? '' : '<i></i>'.repeat(game.lives);
  $('balls').setAttribute('aria-label', demo ? '' : `${game.lives} balls left`);
}

let titles = [];
/** Keep the heading of the open dialog moving. The title screen has two words. */
export const stretchTitle = (seconds, amount) => {
  for (const word of titles) word.fit(seconds, amount);
};

export function hideDialog() {
  $('dialog').hidden = true;
  titles = [];
}

/** @param {{heading: string, serif?: string, text: string, button: string, onOk: () => void, second?: string, onSecond?: () => void, onLevel?: (i: number) => void}} d */
export function showDialog({ heading, serif, text, button, onOk, second, onSecond, onLevel }) {
  const el = $('dialog');
  // The title screen's heading is two words in two faces, so it needs a host for each.
  const head = serif ? '<h2 class="stacked"><span></span><span></span></h2>' : '<h2></h2>';
  el.innerHTML = `${head}<p>${text}</p>${onLevel ? `
    <div class="levels" role="group" aria-label="Start at level">${LEVELS.map((l, i) =>
    `<button type="button" data-level="${i}" title="${l.name}" aria-label="Level ${i + 1}, ${l.name}">${i + 1}</button>`).join('')}</div>` : ''}
    <button type="button" class="default">${button}</button>${second ? `<button type="button" class="second">${second}</button>` : ''}`;
  if (second) el.querySelector('.second').onclick = onSecond;
  el.hidden = false;
  const h2 = el.querySelector('h2');
  if (serif) {
    titles = [
      new StretchWord(h2.children[0], heading),
      new StretchWord(h2.children[1], serif, 1.3, { face: 'serif', trails: 5 }),
    ];
    // Two hosts, but one thing to read out.
    h2.setAttribute('aria-label', `${heading} ${serif}`);
    for (const host of h2.children) host.setAttribute('aria-hidden', 'true');
  } else {
    titles = [new StretchWord(h2, heading)];
  }
  el.querySelector('.default').onclick = onOk;
  for (const b of el.querySelectorAll('[data-level]')) b.onclick = () => onLevel(Number(b.dataset.level));
  el.querySelector('.default').focus({ preventScroll: true });
}
