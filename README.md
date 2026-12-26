# Bricktime

**[Play it](https://dgcohen.github.io/bricktime/)**

A full-window brick-and-paddle game on a light dotted background, in the spirit of classic Mac shareware: bricks shaded like pixel art, with a new palette, pattern and layout every level, straight edges and one faint dot texture over everything. Behind it all, a new city every level, with two or three landmarks you might know hidden among the buildings, and now and then somewhere else entirely: Mars, or a salt marsh. Hit three of the same in a row for a power up, six for a super power up. Hit a brick from its end and the ball slices through, then rattles about inside the gap. Every brick marked **?** shows a season and hides one of its two visitors: a snowman or penguin in winter, a flower or egg in spring, a sun or coconut in summer, a pumpkin or ghost in fall. The ball always slices right through them, and they split into smaller ones; an egg cracks, then hatches. Any that drift off the side of the screen are gone for good. And after every three levels a giant demon takes the middle of the board.

Built with [three.js](https://threejs.org) and [Vite](https://vite.dev). Plain modern JavaScript, no framework.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173). Edits show up as you save.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with live reload |
| `npm test` | Tests, including an autopilot that plays every level to the end |
| `npm run build` | Makes the finished site in `dist/` |
| `npm run app:html` | Builds the whole game into one file for the phone app |
| `npm run check` | Test, build, then open the finished site: do this before you push |

## Deploying

The game is live at <https://dgcohen.github.io/bricktime/>.

Every push to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes. If the tests fail, the old version stays up. To rebuild without a commit, re-run the workflow from the **Actions** tab.

There is no repository name to configure: `base: './'` in `vite.config.js` makes all links relative.

## Install it as an app

Once it is on GitHub Pages, the game can open in its own window, like any other app:

- **iPhone or iPad:** open it in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open it in Chrome, then menu > **Add to Home screen** or **Install app**.
- **Mac or Windows:** in Chrome or Edge, use the install icon in the address bar.

The name, colors and icons come from `public/app.webmanifest`. It needs a connection to start; there is no offline mode.

## On the App Store

`app/` wraps the same game, unchanged, for TestFlight and the App Store, built with [Expo](https://expo.dev) and EAS. `npm run app:html` packs the whole game into one self-contained file that travels inside it, so that one plays with no connection at all. See [app/README.md](app/README.md).

## Controls

| Input | Action |
| --- | --- |
| Mouse, finger, or arrow keys (also A / D) | Move the paddle |
| Click, tap, or Space | Launch the ball |
| `[` and `]` | Narrower or wider paddle |
| P or Esc | Pause |
| F | Full screen |

The settings button (top right) opens a panel for brick colors, texture (style, strength, size), background dots, city strength, paddle width and height, ball size, speed, slicing, the stack and power ups, visitors (by season or just one kind) and sound (volume, music, hits, notes, detune, material, ring, hardness, hollow body, chirps, reverb, echo and room size). Changes show immediately and are remembered between visits. Starting values and ranges are in `src/config.js`.

## Levels run on

When the last brick breaks, the next level starts at once around the moving ball. If the ball is up among the bricks, it carries on to the ceiling, the new wall closes underneath, and it works its way down from the top. Every level has a new city behind it.

## The boss

After levels 3, 6, 9 and 12 a demon fills the middle of the board. It fades in as a harmless ghost, then drifts from side to side. Hit it three times to go on to the next round. Every hit breaks something off it, makes it faster and leaves it untouchable for a second. It keeps its wounds if you lose a ball. The numbers are in `BOSS` in `src/config.js`, and the drawings in `src/bosses.js`, where you can add your own: with more than one, they take turns.

## Colors and patterns

*Kaleidoscope*, the default, gives each level its own eight colors (`THEMES` in `src/colors.js`) and its own pixel pattern, mirrored about the middle of the wall (`mosaic` in `src/shapes.js`). The other choices under *Colors* paint every level in one style: neutral, full spectrum, warm, cool or pastel.

## The stack and power ups

Bricks marked **?** hide a visitor. The pattern on the brick tells you the season, so it is always one of two. The visitors you hit pile up on the right, as long as they are all of **the same family**. The higher the stack, the more it wobbles. A different one breaks it (oh no!) and starts a new one. Each is worth more the higher the stack.

- **3 of the same: power up.** For 8 seconds the ball is bigger, glows like a lava lamp, trails fire and sparks and flies more than twice as fast. Visitors pay double, and it breaks stone at a touch, and bounces off a solid floor, so it cannot be lost. Wrong visitors do not knock the stack down while it lasts.
- **6 of the same: super power up.** For 12 seconds it is bigger and faster still, and slices through everything except metal.

You can still hit the ball with the paddle. The bright part of the floor shows the time left. It ends safely: the ball shrinks and slows to normal, and the floor only opens after its next bounce upwards. Every power up pays a bonus and raises the score multiplier by one, which applies to all points.

The numbers are in `POWER` in `src/config.js`.

## Make your own levels

Levels are text drawings in `src/levels.js`:

```js
{
  name: 'Smile',
  rows: ['.y*yy*y.', 'yybyybyy', 'yyy**yyy', 'yryyyyry', '.yrrrry.'],
}
```

Rows can be 8 to 16 bricks wide. The legend, with stone (two hits), hard stone (three hits) and metal (never breaks), is at the top of that file. New levels appear in the picker and are tested automatically.

## Sound

There are no audio files. Every sound is computed from a small physical model at the moment it is needed: struck bars and plates, plucked strings, FM chirps, falling grit and one shared room.

- **How hard:** each event carries the speed at which the ball met the surface. Harder hits are louder, brighter and gain extra layers.
- **Which note:** every level starts in Dorian, in a key of its own, and power ups change it. Music and sound effects always share it. Sounds land on its pentatonic scale, whose notes never clash, and move through the other two. Each brick color has its own note.
- **Visitors:** each one answers with a long run up the scale in its own voice: ice bells for snowmen, hollow wood for pumpkins, water drops for penguins, a harp for flowers, chirps for eggs, warm brass for suns, a clip-clop for coconuts, hollow long tones for ghosts. The runs echo and fade into the room.
- **Streaks:** every third brick broken without touching the paddle earns a strummed chord.

To change what an event sounds like, edit `src/recipes.js`.

## Music: you play it

Without you nothing happens: one low tone hangs in the air, quiet and perfectly still. All rhythm and all change come from the ball.

- **Every hit adds a drum and notes of the level's chord,** at once. Paddle: kick and bass. Bricks: tom and snare, with plucked strings climbing the chord. Walls: wood block. Metal: bell and hi-hat.
- **Every brick that breaks changes the held tones.** Five notes are stacked at random from the seven of the scale, leaving out pairs that grate. Each has its own three overtones, also random notes of the scale, and its own resonance. A stack opens bright and mellows while its notes drop out from the top, until only the lowest is left. That one lingers, still, until the next brick breaks. The notes of your hits come from the same stack.
- **Every hit has a new timbre:** string, muted string, marimba, glass, chime or FM.
- **Slicing is not hitting.** When the ball goes straight through a brick or a character you hear a blade singing a random note of the level's scale, a different one each time, with no drums and no change of chord. Characters still sing.
- **Every hit adds more percussion** on top of its own drum: shaker, hi-hat, block, tom or bell, one with the hit and, after a firm one, a softer answer.
- **Every power up lifts everything** into another key, scale and chord: one to three places brighter on the circle of fifths. Music and sound effects move together and stay there until the next power up or the next level. (Levels with your own music keep their key.)
- **Every level starts in its own key,** in Dorian: C, G, D, A, E, B, F♯, C♯, G♯, D♯, A♯ and F. Each is a fifth above the last, so only one note of the scale changes.
- **Physical models.** Skins with tuned overtones, snare wires, thin metal plates, seeds in a shaker and plucked strings: `src/drums.js` and `src/synth.js`. The held tones are plain sine waves through resonant filters, and the bass is FM.

The settings have a music volume and a switch for *Hits play drums and chords*. What each hit plays is in `src/conductor.js`, the keys in `src/harmony.js`.

### Put in your own

A file in `src/music` replaces the held chord on its level, looping:

| File | Plays |
| --- | --- |
| `level-3 120bpm G minor.mp3` (or .wav .ogg .m4a .flac) | Your audio on level 3. Hits add drums in time, and the effects use your key |
| `level-3.mid` | Your MIDI, on the game's FM instruments. The tempo is read from the file |
| `all 96bpm.mp3` or `all.mid` | On every level that has no file of its own |

Keys are written like `C dorian`, `Eb lydian`, `F# minor` or `Bb major` (also ionian, mixolydian, aeolian). Without one it is the level's own key, listed above. Audio without a tempo in its name plays without added drums. Start audio exactly on the first beat and cut it to whole bars of 4/4; use .ogg or .wav, since MP3 adds a little silence.

MIDI channel 1 is bass, 2 pads, 3 melody, 4 arpeggio, 10 drums; other channels repeat 1 to 4. Tempo changes and velocity count, but the added drums keep to the first tempo. Pedal, pitch bend and program changes are ignored.

`starters/` holds twelve simple MIDI loops, each in its level's key, to open in a music program and build on. `npm run starters` writes back any that are missing.

## Where things are

| File | Contents |
| --- | --- |
| `src/math.js` | All the geometry, explained in comments |
| `src/game.js` | Rules and physics; no graphics, so it runs in tests |
| `src/view.js` | Turns the game into a picture |
| `src/shapes.js` | Shaders for the bricks, borders and textures |
| `src/cracks.js` | Cracks that fork and spread through stone bricks |
| `src/city.js` | The random pixel city in the background |
| `src/lettering.js` | Points, counts and headlines in stretching letters |
| `src/seasons.js` | The colours of the ? bricks; the shader draws their patterns |
| `src/landmarks.js` | Fifty-one landmarks, as pixel drawings |
| `src/sprites.js` | The visitors, as small pixel drawings you can edit |
| `src/patterns.js` | The 8 x 8 textures |
| `src/colors.js` | The color palettes |
| `src/levels.js`, `src/config.js` | Levels, sizes, speeds, slider ranges |
| `src/synth.js` | The sound models, as plain arrays of samples |
| `src/music/` | Your own music, if any |
| `src/harmony.js` | Keys, modes and chords |
| `src/conductor.js` | Decides what every hit plays |
| `src/drums.js` | Physical models of drums |
| `src/music.js` | Plays the held chord, the hits and your files |
| `src/midi.js` | Reads and writes MIDI files |
| `scripts/starters.js` | Writes the MIDI loops in `starters/` |
| `src/tuning.js` | Scales, snapping to a note, slight detuning |
| `src/recipes.js` | Which sounds make up which event |
| `src/sound.js` | Plays them; the only file that touches Web Audio |
| `src/ui.js`, `src/main.js` | Dialogs and options, and the wiring |

### The maths, and where to find it

| Idea | Used for | Look for |
| --- | --- | --- |
| Dot product and reflection | Bouncing | `reflect` |
| Polar coordinates | Steering with the paddle | `paddleBounce` |
| Swept collision, Minkowski sum | Fast balls never skip through thin bricks | `sweepBox` |
| Quadratic formula | When a ball meets a visitor | `sweepCircle` |
| Conservation of area and momentum | Splitting visitors | `halfRadius`, `splitVelocities` |
| Surface normals | Telling a brick's end from its face, for slicing | `resolve` in `game.js` |
| Modular arithmetic | A key for every level, tiled textures | `harmony.js`, `shapes.js` |
| Damped spring, travelling waves | Bouncing faces, rippling bricks | `spring`, `draw` in `view.js` |
| Sharing out a fixed total | Letters that trade widths and still fill the line | `shares` in `lettering.js` |
| Branching random walk, fractals | Cracks in stone | `planCracks` |
| Circle equations, aerial perspective | Domes, wheels and fading distance in the city | `city.js` |
| Ordered dither, value noise | Dusty stone bricks | `dither` in `patterns.js`, `LOOK == 1` in `shapes.js` |
| Remainders again | The four seasonal patterns, drawn per pixel | `seasonBit` in `shapes.js` |
| Rectified sine | The hop of a ? brick | `bounce` in `view.js` |
| Fisher-Yates shuffle | Which landmarks a level gets | `shuffled` in `city.js` |
| Run-length encoding | Drawing pixel characters with few boxes | `prepare` in `sprites.js` |
| Turning the color wheel | Striped **?** bricks | `stripeColor` in `colors.js` |
| Metaballs | The lava lamp inside the super ball | `LavaBall` in `shapes.js` |
| Golden ratio sequence | Varied brick tones that never clump | `scatter` in `colors.js` |
| Polar color space, interpolation | Evenly spaced colors, texture opacity | `oklch`, `mix`, `colors.js` |
| Aspect ratio | Filling any window | `worldFor` in `config.js` |
| Triangle wave | Autopilot predicting the ball | `fold` |
| Euler integration, fixed time step | Same speed on every screen | `view.js`, `main.js` |
| Air drag, terminal speed, Stokes' law | Blocks turning to dust: powder hangs, grains sink | `burst` and `animate` in `view.js`, `decay` |
| Rotation matrix | Crack lines lying at any angle | `shapes.js` |
| Dot product again | How hard the ball hit | `resolve` in `game.js` |
| Powers of the twelfth root of 2 | Musical notes | `semitone`, `tuning.js` |
| Logarithms | Distance between pitches | `nearest` |
| Damped oscillator as a recurrence | One vibration of a bar or plate | `resonate` |
| Modes and still points | Why wood, clay and metal differ, and why it matters where you hit | `MATERIALS`, `strike` |
| Delay loop with an all-pass filter | Plucked strings, in tune | `pluck` |
| Phase modulation (FM) | Chirps | `chirp` |
| Geometric series | Bits bouncing to a stop | `rattle` |
| Image method, Sabine's formula | Echoes of the room | `room` |
| Geometric series again | Echoes that fade | `build` in `sound.js` |
| Convolution | Placing every sound in that room | `setRoom` in `sound.js` |

## From the book to today's three.js

The project follows ideas from *Conquering JavaScript: Three.js* (Sufyan bin Uzayr, 2023), with newer tools where the book's have been replaced. Page numbers are the printed ones.

| In the book | Here |
| --- | --- |
| Webpack project (p. 60) | Vite |
| `requestAnimationFrame` loop moving things per frame (pp. 95, 107) | `renderer.setAnimationLoop` with a fixed physics step |
| `outputEncoding = sRGBEncoding`, `convertSRGBToLinear()` (p. 162) | Automatic colour management; the custom shader includes `colorspace_fragment` |
| Overlap test with `Box3` (p. 79) | Exact time of impact |
| Merging geometry to save draw calls (pp. 130-139) | Instancing: all bricks are drawn together but can still change one by one |
| Eight new meshes per explosion (p. 82) | One instanced batch, reused for every grain of dust |
| Resizing the drawing buffer by hand (p. 17) | Same idea, driven by `ResizeObserver` |
