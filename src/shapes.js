// Crisp flat shapes on the GPU.
//
// Every brick, rock, ball and paddle is one INSTANCE of a box or a disc: the
// outline is stored once, and each instance adds its own place, size and colours.
// A whole batch is a single draw call, however many shapes are in it.

import {
  BufferAttribute, DataTexture, DynamicDrawUsage, InstancedBufferAttribute,
  CanvasTexture, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  PlaneGeometry, RedFormat, ShaderMaterial, Vector2, Vector3,
} from 'three';
import { TAU } from './math.js';
import { DITHER_ROW, PATTERN_ROWS, patternBytes, patternIndex } from './patterns.js';

const patterns = new DataTexture(patternBytes(), 8, 8 * PATTERN_ROWS, RedFormat);
patterns.needsUpdate = true;

const vertexShader = /* glsl */ `
  attribute vec2 iPos;
  attribute vec2 iOrigin;  // where the texture starts: the middle of the whole object
  attribute vec2 iSize;
  attribute vec3 iStyle;   // x: rotation, y: a seed, a season or a pattern, z: border width
  attribute vec3 iFill;
  attribute vec3 iShade;   // second texture colour
  attribute vec3 iBorder;
  attribute float iAlpha;

  uniform vec2 uPixels;    // size of the drawing buffer

  varying vec2 vLocal;     // position inside the shape, in world units
  varying float vRadial;   // disc only: 0 in the centre, 1 on the rim
  flat varying vec2 vHalf;
  flat varying vec2 vOrigin;
  flat varying float vBorderWidth;
  flat varying vec3 vFill;
  flat varying vec3 vShade;
  flat varying vec3 vBorder;
  flat varying float vAlpha;
  flat varying float vTrait;  // a seed for stone, a season for ? bricks, a pattern for the mosaic

  void main() {
    // position.xy is on the unit outline; position.z numbers the corner, with
    // 0 for the middle, which is how the disc knows its own centre.
    vec2 p = position.xy * iSize;

    vLocal = p;
    vRadial = min(position.z, 1.0);
    vHalf = iSize * 0.5;

    // Rotation matrix. GLSL lists it column by column.
    float c = cos(iStyle.x), s = sin(iStyle.x);
    p = mat2(c, s, -s, c) * p;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(iPos + p, 0.0, 1.0);

    // Shape centre in whole pixels, so the texture travels with the shape and
    // starts the same way on each one. Clip space is -1..1; * 0.5 + 0.5 is 0..1.
    vec4 o = projectionMatrix * modelViewMatrix * vec4(iOrigin, 0.0, 1.0);
    vOrigin = floor((o.xy * 0.5 + 0.5) * uPixels);
    vBorderWidth = iStyle.z;
    vFill = iFill;
    vShade = iShade;
    vBorder = iBorder;
    vAlpha = iAlpha;
    vTrait = iStyle.y;
  }`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uPatterns;
  uniform int uPattern;
  uniform float uCell;     // width of one texture cell, in whole pixels
  uniform float uTime;     // seconds, for the shimmer on steel
  uniform float uStrength; // of the texture, 0..1
  uniform vec2 uPixels;    // size of the drawing buffer
  varying vec2 vLocal;
  varying float vRadial;
  flat varying vec2 vHalf;
  flat varying vec2 vOrigin;
  flat varying float vBorderWidth;
  flat varying vec3 vFill;
  flat varying vec3 vShade;
  flat varying vec3 vBorder;
  flat varying float vAlpha;
  flat varying float vTrait;

  /** One cell of one 8 x 8 tile in the stack. */
  float tile(ivec2 cell, int row) {
    return texelFetch(uPatterns, ivec2(cell.x, cell.y + 8 * row), 0).r;
  }

#if LOOK == 1
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  /**
   * VALUE NOISE: a random number at every whole coordinate, blended smoothly in
   * between. Two of them at different scales give rock its blotches and its grain.
   */
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f); // smoothstep, so the joins do not show
    return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
               mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y);
  }
#endif

#if LOOK == 3
  /**
   * THE FOUR SEASONS, drawn by arithmetic on a grid of square cells. x counts
   * from the middle of the brick, and y
   * downwards. Each returns 1 where the second colour goes.
   */
  float seasonBit(float which, vec2 p) {
    if (which < 0.5) {
      // WINTER: six-pointed flakes on a lattice, every other row half a step along.
      float sx = mod(p.x + 3.0 * floor(p.y / 4.0), 6.0);
      return step(abs(sx - 2.0) + abs(mod(p.y, 4.0) - 1.0), 1.0);
    }
    if (which < 1.5) {
      // SPRING: a picnic cloth. Two sets of lines crossing, one wider than the other.
      return min(1.0, step(mod(p.x, 5.0), 1.5) + step(mod(p.y, 3.0), 0.5));
    }
    if (which < 2.5) {
      // SUMMER: ripples on water, short dashes that shift along row by row.
      return step(mod(p.y, 2.0), 0.5) * step(mod(p.x + 3.0 * mod(floor(p.y / 2.0), 2.0), 6.0), 2.9);
    }
    // FALL: chevrons, pointing the way the leaves come down.
    return step(mod(abs(mod(p.x, 12.0) - 6.0) + p.y + 12.0, 7.0), 1.5);
  }
#endif

#if LOOK == 5
  /**
   * THE KALEIDOSCOPE: twelve ways to shade a wall, one per level. q counts pixels
   * from the MIDDLE OF THE WALL, and a = |q| folds it into four mirrored quarters, so
   * a pattern runs on from brick to brick across the whole picture.
   * Returns a tone: 0 the brick's own colour, 1 its second colour, 2 light, 3 dark.
   */
  int mosaic(int which, vec2 q) {
    vec2 a = floor(abs(q));
    float far = length(a);
    if (which == 0) { // facets: |x| + |y| again
      return int[4](2, 0, 1, 0)[int(mod(a.x + a.y, 16.0) / 4.0)];
    }
    if (which == 1) { // fish scales, every other row half a step along
      float row = floor(a.y / 5.0);
      float r = length(vec2(mod(a.x + 5.0 * mod(row, 2.0), 10.0) - 4.5, mod(a.y, 5.0)));
      return r > 4.8 ? 3 : r > 3.4 ? 1 : r < 1.6 ? 2 : 0;
    }
    if (which == 2) { // plaid: where two bands cross it is lightest
      return int(step(mod(a.x, 12.0), 4.0) + step(mod(a.y, 8.0), 2.0));
    }
    if (which == 3) { // rays that twist as they leave the middle
      float turn = atan(a.y, a.x) * 12.0 + far * 0.12;
      return int[4](0, 1, 0, 2)[int(mod(turn, 4.0))];
    }
    if (which == 4) { // x XOR y: squares within squares, straight out of the binary digits
      return int[4](2, 0, 1, 0)[((int(a.x) ^ int(a.y)) & 15) / 4];
    }
    if (which == 5) { // little gems, set like a chessboard
      vec2 at = mod(a, 6.0) - 2.5;
      float d = abs(at.x) + abs(at.y);
      bool odd = mod(floor(a.x / 6.0) + floor(a.y / 6.0), 2.0) > 0.5;
      return d < 1.5 ? 2 : d < 3.5 ? (odd ? 1 : 3) : 0;
    }
    if (which == 6) { // zigzags
      return int[4](1, 0, 2, 0)[int(mod(abs(mod(a.x, 16.0) - 8.0) + a.y, 12.0) / 3.0)];
    }
    if (which == 7) { // ripples from the middle
      return int[4](0, 2, 0, 1)[int(mod(far, 14.0) / 3.5)];
    }
    if (which == 8) { // x AND y: a Sierpinski triangle, full of holes
      int both = int(a.x) & int(a.y);
      return (both & 15) == 0 ? 2 : (both & 3) == 0 ? 1 : 0;
    }
    if (which == 9) { // frames inside frames
      return int[4](0, 1, 0, 3)[int(mod(max(a.x, a.y * 1.5), 16.0) / 4.0)];
    }
    if (which == 10) { // a sprinkle of round spots
      vec2 at = mod(a + vec2(4.0 * mod(floor(a.y / 8.0), 2.0), 0.0), 8.0) - 3.5;
      float r = length(at);
      return r < 1.0 ? 1 : r < 2.6 ? 2 : 0;
    }
    // petals: rings whose radius swells and sinks round the circle
    return int[4](1, 0, 2, 0)[int(mod(far + 5.0 * sin(atan(a.y, a.x) * 8.0) + 5.0, 16.0) / 4.0)];
  }
#endif

  void main() {
    // Which cell is this pixel in? "& 7" keeps the lowest three bits: the same as
    // mod 8, and it also works for negative numbers.
    vec2 grid = floor((gl_FragCoord.xy - vOrigin) / uCell);
    ivec2 cell = ivec2(grid) & 7;
    vec3 color;

#if LOOK == 1
    // DUSTY STONE. A blotchy field, coarse and fine together, then cut in two by
    // the ORDERED DITHER: comparing it against each cell's own threshold turns a
    // smooth shade into a spray of dots, the way a 1-bit paint program had to.
    float rock = noise(grid / 8.0 + vTrait) * 0.7 + noise(grid / 2.5 + vTrait * 3.0) * 0.3;
    color = mix(vFill, vShade, step(tile(cell, DITHER_ROW), rock * 1.5 - 0.25));
    // GRIT: scattered darker specks, one cell each, as if it were already crumbling.
    color = mix(color, vBorder, step(0.9, hash2(grid + vTrait * 7.0)) * 0.7);

#elif LOOK == 2
    // STEEL. A soft ramp up the face, with every other row of cells a touch
    // darker, the way brushed metal catches the light in fine lines.
    float up = vLocal.y / vHalf.y + 0.5;
    float shine = up - 0.14 * mod(grid.y, 2.0);
    // A SHIMMER that crosses the whole wall, not each brick, so it goes by the
    // position on screen: one narrow band of light, sweeping slowly.
    float band = fract((gl_FragCoord.x + gl_FragCoord.y * 0.55) / uPixels.x - uTime * 0.16);
    shine += smoothstep(0.88, 1.0, 1.0 - abs(band - 0.5) * 2.0) * 0.5;
    // Like the stone, the ORDERED DITHER cuts the ramp down to two tones: a
    // spray of dots that thickens towards the lit top, and the dark rows come
    // out as the fine lines of a brushed finish.
    color = mix(vFill, vShade, step(tile(cell, DITHER_ROW), shine));

#elif LOOK == 3
    // A ? BRICK. A tight weave, about fourteen cells down. fwidth() is the world
    // units one pixel covers, so a cell is a whole number of pixels and stays crisp.
    float side = max(1.0, floor(vHalf.y * 2.0 / fwidth(vLocal.y) / 14.0 + 0.5));
    vec2 p = floor((gl_FragCoord.xy - vOrigin) / side);
    color = mix(vFill, vShade, seasonBit(vTrait, vec2(p.x, -p.y)));

#elif LOOK == 4
    // FLAME: one soft puff. Many of them overlapping melt into a single fire.
    color = vFill;

#elif LOOK == 5
    // PIXEL ART. Its pixels are 2.5 world units, rounded to whole ones of the screen.
    float unit = 1.0 / fwidth(vLocal.y);
    float side = max(1.0, floor(unit * 2.5 + 0.5));
    int tone = mosaic(int(vTrait), (gl_FragCoord.xy - vOrigin) / side);
    vec3 light = mix(vFill, vec3(1.0), 0.42);
    vec3 dark = mix(vFill, vBorder, 0.6);
    color = tone == 0 ? vFill : tone == 1 ? mix(vFill, vShade, 0.8) : tone == 2 ? light : dark;
    // A block lit from the top left, one pixel deep.
    vec2 rim = (vHalf - abs(vLocal)) * unit / side;
    if (min(rim.x, rim.y) < 1.3) {
      bool lit = rim.x < rim.y ? vLocal.x < 0.0 : vLocal.y > 0.0;
      color = mix(color, lit ? vec3(1.0) : vBorder, lit ? 0.5 : 0.7);
    }
    // The texture from the settings lies over it all.
    color = mix(color, vBorder, step(0.5, tile(cell, uPattern)) * uStrength);

#else
    // The fill is solid; only the dots are tinted, part of the way towards ink.
    color = mix(vFill, vShade, step(0.5, tile(cell, uPattern)));
#endif

    // STRAIGHT BORDER: distance to the nearest edge, less than the border width.
    #if IS_BOX == 1
      vec2 toEdge = vHalf - abs(vLocal);
      float edge = min(toEdge.x, toEdge.y);
    #else
      float edge = (1.0 - vRadial) * vHalf.x;
    #endif
    if (edge < vBorderWidth) color = vBorder;

    float alpha = vAlpha;
    #if LOOK == 4
      alpha *= 1.0 - smoothstep(0.35, 1.0, vRadial);
    #endif
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }`;

const boxOutline = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

/** Points on a circle of diameter 1: (cos θ, sin θ) / 2 at equal steps of θ. */
const discOutline = (n) =>
  Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU) / 2, Math.sin((i / n) * TAU) / 2]);

const OUTLINES = { box: boxOutline, ball: discOutline(40) };
/** How many patterns the mosaic has. */
export const MOSAICS = 12;
/** What the fragment shader paints inside the outline. */
const LOOKS = { plain: 0, stone: 1, metal: 2, season: 3, flame: 4, mosaic: 5 };
const LAYOUT = { iPos: 2, iOrigin: 2, iSize: 2, iStyle: 3, iFill: 3, iShade: 3, iBorder: 3, iAlpha: 1 };

export class Batch {
  /**
   * @param {'box'|'ball'} shape the outline
   * @param {number} capacity most shapes per frame
   * @param {keyof LOOKS} look how the inside is painted
   */
  constructor(scene, shape, capacity, order, look = 'plain') {
    const outline = OUTLINES[shape];
    const n = outline.length;

    // Triangle fan: centre + each pair of neighbours. "% n" closes the loop.
    const position = new Float32Array([0, 0, 0, ...outline.flatMap(([x, y], i) => [x, y, i + 1])]);
    const index = outline.flatMap((_, i) => [0, i + 1, ((i + 1) % n) + 1]);

    this.capacity = capacity;
    this.geometry = new InstancedBufferGeometry();
    this.geometry.setAttribute('position', new BufferAttribute(position, 3));
    this.geometry.setIndex(index);
    this.data = {};
    for (const [name, size] of Object.entries(LAYOUT)) {
      const attribute = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      attribute.setUsage(DynamicDrawUsage);
      this.geometry.setAttribute(name, attribute);
      this.data[name] = attribute;
    }

    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      defines: { IS_BOX: shape === 'box' ? 1 : 0, LOOK: LOOKS[look], DITHER_ROW },
      uniforms: {
        uPatterns: { value: patterns },
        uPixels: { value: new Vector2(1, 1) },
        uPattern: { value: 0 },
        uCell: { value: 1 },
        uTime: { value: 0 },
        uStrength: { value: 0 },
      },
      transparent: true, // only dust uses it, but it keeps one drawing order
      depthTest: false, // flat artwork: later simply covers earlier
      depthWrite: false,
    });
    const mesh = new Mesh(this.geometry, this.material);
    mesh.frustumCulled = false; // bounds of one instance say nothing about the batch
    mesh.renderOrder = order;
    scene.add(mesh);
  }

  /** The same texture and the same clock for every shape in the batch. */
  begin(width, height, texture, cell, time, strength = 0) {
    const u = this.material.uniforms;
    u.uPixels.value.set(width, height);
    u.uPattern.value = patternIndex(texture);
    u.uCell.value = cell;
    u.uTime.value = time;
    u.uStrength.value = strength;
    this.count = 0;
  }

  /** Colours are [r, g, b] in linear light, as made by oklch(). */
  add({ x, y, w, h = w, fill, shade = fill, border = fill, line = 0, seed = 1, angle = 0, alpha = 1, origin }) {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.data.iPos.setXY(i, x, y);
    this.data.iOrigin.setXY(i, origin?.x ?? x, origin?.y ?? y);
    this.data.iSize.setXY(i, w, h);
    this.data.iStyle.setXYZ(i, angle, seed, line);
    this.data.iFill.setXYZ(i, ...fill);
    this.data.iShade.setXYZ(i, ...shade);
    this.data.iBorder.setXYZ(i, ...border);
    this.data.iAlpha.setX(i, alpha);
  }

  end() {
    this.geometry.instanceCount = this.count;
    // Send only the part in use to the graphics card, not the whole capacity.
    for (const attribute of Object.values(this.data)) {
      attribute.clearUpdateRanges();
      if (!this.count) continue;
      attribute.addUpdateRange(0, this.count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}

/**
 * The question marks: one plain black letter, drawn once into a small picture and
 * then stamped on every marked brick.
 */
export class Marks {
  constructor(scene, capacity, order) {
    const picture = document.createElement('canvas');
    picture.width = picture.height = 128;
    const pen = picture.getContext('2d');
    pen.font = "800 150px 'Archivo', sans-serif";
    pen.textAlign = 'center';
    pen.fillText('?', 64, 116);
    this.material = new MeshBasicMaterial({
      color: 0x000000, map: new CanvasTexture(picture), transparent: true, depthTest: false,
    });
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), this.material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.capacity = capacity;
    this.place = new Matrix4();
    scene.add(this.mesh);
  }

  begin(alpha) {
    this.mesh.count = 0;
    this.material.opacity = alpha;
  }

  add(x, y, size) {
    if (this.mesh.count >= this.capacity) return;
    // A matrix that scales and then moves: size on the diagonal, x and y last.
    this.mesh.setMatrixAt(this.mesh.count++, this.place.makeScale(size, size, 1).setPosition(x, y, 0));
  }

  end() {
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/**
 * THE LAVA BALL
 *
 * METABALLS: imagine some drops of warm wax, each spreading a field r² / d² that is
 * strong up close and weak far away. Add the fields up and colour every point where
 * the sum passes a threshold. Between two drops that come near each other both
 * fields help, so a bridge grows and the drops melt together, as in a lava lamp.
 *
 *      ( )   ( )       ( )~( )       (     )
 *       apart          touching      melted
 *
 * The drops drift on slow sine waves whose speeds have no common multiple, so the
 * pattern never repeats.
 */
export class LavaBall {
  constructor(scene, order) {
    this.material = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uLava: { value: 0 }, // 0 plain black, 1 full lava
        uColors: { value: [new Vector3(), new Vector3(), new Vector3()] },
      },
      vertexShader: /* glsl */ `
        varying vec2 vAt;
        void main() {
          vAt = position.xy * 2.2; // the ball's edge is at distance 1
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uLava;
        uniform vec3 uColors[3];
        varying vec2 vAt;

        float drop(vec2 middle, float r) {
          vec2 d = vAt - middle;
          return r * r / (dot(d, d) + 0.02); // the 0.02 avoids dividing by zero
        }

        // A step from 0 to 1 that is exactly one pixel wide: crisp, not jagged.
        float edge(float x) { return clamp(x / fwidth(x) + 0.5, 0.0, 1.0); }

        void main() {
          float t = uTime;
          float rising = drop(vec2(0.45 * sin(t * 0.9), 0.75 * sin(t * 1.3)), 0.36)
                       + drop(vec2(0.5 * cos(t * 1.1), 0.7 * cos(t * 0.8 + 1.0)), 0.31)
                       + drop(vec2(0.6 * sin(t * 0.7 + 2.0), 0.6 * sin(t * 1.7 + 4.0)), 0.25);
          float sinking = drop(vec2(0.55 * cos(t * 0.6 + 3.0), 0.8 * sin(t * 1.0 + 2.5)), 0.33)
                        + drop(vec2(0.4 * sin(t * 1.4 + 1.0), 0.7 * cos(t * 1.2 + 5.0)), 0.27);

          vec3 color = mix(uColors[0], uColors[1], edge(rising - 1.0));
          color = mix(color, uColors[2], edge(sinking - 1.0));
          float d = length(vAt);
          color = mix(color, vec3(0.0), edge(d - 0.9)); // a black rim, so it never gets lost
          gl_FragColor = vec4(color * uLava, edge(1.0 - d));
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthTest: false,
    });
    this.mesh = new Mesh(new PlaneGeometry(1, 1), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** @param {number[][]} colors base and two kinds of drop, in linear light */
  show(x, y, radius, lava, seconds, colors) {
    const { uTime, uLava, uColors } = this.material.uniforms;
    this.mesh.visible = lava > 0.01;
    this.mesh.position.set(x, y, 0);
    this.mesh.scale.setScalar(radius * 2.2);
    uTime.value = seconds;
    uLava.value = lava;
    colors.forEach((c, i) => uColors.value[i].set(...c));
  }

  hide() {
    this.mesh.visible = false;
  }
}
