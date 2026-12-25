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
import { PATTERN_NAMES, patternBytes, patternIndex } from './patterns.js';

const patterns = new DataTexture(patternBytes(), 8, 8 * PATTERN_NAMES.length, RedFormat);
patterns.needsUpdate = true;

const vertexShader = /* glsl */ `
  attribute vec2 iPos;
  attribute vec2 iOrigin;  // where the texture starts: the middle of the whole object
  attribute vec2 iSize;
  attribute vec4 iStyle;   // x: rotation, y: seed, z: bumpiness, w: border width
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

  // Repeatable pseudo-random number in 0..1. sin() of a big number changes
  // wildly for small input changes; fract() keeps only the noisy digits.
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

  void main() {
    // position.xy is on the unit outline; position.z numbers the corner, with
    // 0 for the middle. Rocks push each corner in or out: hash is 0..1, so
    // (hash - 0.5) * 2 is -1..1.
    float corner = position.z;
    float bump = (hash(corner + iStyle.y * 17.0) - 0.5) * 2.0 * iStyle.z;
    vec2 p = position.xy * iSize * (1.0 + bump);

    vLocal = p;
    vRadial = min(corner, 1.0);
    vHalf = iSize * 0.5;

    // Rotation matrix. GLSL lists it column by column.
    float c = cos(iStyle.x), s = sin(iStyle.x);
    p = mat2(c, s, -s, c) * p;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(iPos + p, 0.0, 1.0);

    // Shape centre in whole pixels, so the texture travels with the shape and
    // starts the same way on each one. Clip space is -1..1; * 0.5 + 0.5 is 0..1.
    vec4 o = projectionMatrix * modelViewMatrix * vec4(iOrigin, 0.0, 1.0);
    vOrigin = floor((o.xy * 0.5 + 0.5) * uPixels);
    vBorderWidth = iStyle.w;
    vFill = iFill;
    vShade = iShade;
    vBorder = iBorder;
    vAlpha = iAlpha;
  }`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uPatterns;
  uniform int uPattern;
  uniform float uCell;     // width of one texture cell, in whole pixels
  varying vec2 vLocal;
  varying float vRadial;
  flat varying vec2 vHalf;
  flat varying vec2 vOrigin;
  flat varying float vBorderWidth;
  flat varying vec3 vFill;
  flat varying vec3 vShade;
  flat varying vec3 vBorder;
  flat varying float vAlpha;

  void main() {
    // Which of the 8 x 8 cells is this pixel in? "& 7" keeps the lowest three
    // bits: the same as mod 8, and it also works for negative numbers.
    ivec2 cell = ivec2(floor((gl_FragCoord.xy - vOrigin) / uCell)) & 7;
    float bit = texelFetch(uPatterns, ivec2(cell.x, cell.y + 8 * uPattern), 0).r;
    vec3 color = mix(vFill, vShade, step(0.5, bit));

    // STRAIGHT BORDER: distance to the nearest edge, less than the border width.
    #if IS_BOX == 1
      vec2 toEdge = vHalf - abs(vLocal);
      float edge = min(toEdge.x, toEdge.y);
    #else
      float edge = (1.0 - vRadial) * vHalf.x;
    #endif
    if (edge < vBorderWidth) color = vBorder;

    gl_FragColor = vec4(color, vAlpha);
    #include <colorspace_fragment>
  }`;

const boxOutline = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

/** Points on a circle of diameter 1: (cos θ, sin θ) / 2 at equal steps of θ. */
const discOutline = (n) =>
  Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU) / 2, Math.sin((i / n) * TAU) / 2]);

const OUTLINES = { box: boxOutline, rock: discOutline(12), ball: discOutline(40) };
const LAYOUT = { iPos: 2, iOrigin: 2, iSize: 2, iStyle: 4, iFill: 3, iShade: 3, iBorder: 3, iAlpha: 1 };

export class Batch {
  /** @param {'box'|'rock'|'ball'} shape @param {number} capacity most shapes per frame */
  constructor(scene, shape, capacity, order) {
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
      defines: { IS_BOX: shape === 'box' ? 1 : 0 },
      uniforms: {
        uPatterns: { value: patterns },
        uPixels: { value: new Vector2(1, 1) },
        uPattern: { value: 0 },
        uCell: { value: 1 },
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

  /** The same texture for every shape in the batch. */
  begin(width, height, texture, cell) {
    const u = this.material.uniforms;
    u.uPixels.value.set(width, height);
    u.uPattern.value = patternIndex(texture);
    u.uCell.value = cell;
    this.count = 0;
  }

  /** Colours are [r, g, b] in linear light, as made by oklch(). */
  add({ x, y, w, h = w, fill, shade = fill, border = fill, line = 0, seed = 1, bumpy = 0, angle = 0, alpha = 1, origin }) {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.data.iPos.setXY(i, x, y);
    this.data.iOrigin.setXY(i, origin?.x ?? x, origin?.y ?? y);
    this.data.iSize.setXY(i, w, h);
    this.data.iStyle.setXYZW(i, angle, seed, bumpy, line);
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
