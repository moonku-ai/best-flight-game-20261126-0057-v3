// One GPU Points pool for every effect: wingtip contrail, gate bursts,
// crate splash, volcano smoke, storm rain, landing dust.
// CPU-integrated (a few hundred live particles), shader-drawn soft points.
import * as THREE from 'three';
import { mulberry32 } from './rng.js';

const MAX = 2400;

const VERT = /* glsl */`
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (240.0 / max(1.0, -mv.z));
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
precision mediump float;
varying float vAlpha;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.05, d) * vAlpha;
  gl_FragColor = vec4(vColor, a);
}`;

export function createParticles() {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  const size = new Float32Array(MAX);
  const alpha = new Float32Array(MAX);
  pos.fill(99999); // park unused particles far away
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  const parts = [];
  for (let i = 0; i < MAX; i++) {
    parts.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1, r: 1, g: 1, b: 1, a: 1, drag: 0, grav: 0, grow: 0 });
  }
  let cursor = 0;
  const rng = mulberry32(99);

  function spawn(o) {
    for (let n = 0; n < MAX; n++) {
      const p = parts[cursor];
      cursor = (cursor + 1) % MAX;
      if (!p.alive) {
        p.alive = true;
        p.x = o.x; p.y = o.y; p.z = o.z;
        p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
        p.life = 0; p.maxLife = o.life || 1;
        p.size = o.size || 2; p.r = o.r ?? 1; p.g = o.g ?? 1; p.b = o.b ?? 1;
        p.a = o.a ?? 0.8; p.drag = o.drag ?? 0; p.grav = o.grav ?? 0; p.grow = o.grow ?? 0;
        return;
      }
    }
  }

  function burst(x, y, z, count, opt) {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const e = (rng() - 0.5) * Math.PI;
      const s = (opt.speed || 12) * (0.4 + rng() * 0.8);
      spawn({
        x, y, z,
        vx: Math.cos(a) * Math.cos(e) * s,
        vy: Math.sin(e) * s + (opt.up || 0),
        vz: Math.sin(a) * Math.cos(e) * s,
        life: (opt.life || 0.8) * (0.7 + rng() * 0.6),
        size: (opt.size || 2.5) * (0.7 + rng() * 0.6),
        r: opt.r ?? 1, g: opt.g ?? 0.6, b: opt.b ?? 0.2,
        a: opt.a ?? 0.9, drag: opt.drag ?? 1.5, grav: opt.grav ?? -6, grow: opt.grow ?? 0,
      });
    }
  }

  function update(dt) {
    for (let i = 0; i < MAX; i++) {
      const p = parts[i];
      if (!p.alive) { alpha[i] = 0; continue; }
      p.life += dt;
      if (p.life >= p.maxLife) { p.alive = false; alpha[i] = 0; pos[i * 3] = 99999; continue; }
      const dragF = Math.max(0, 1 - p.drag * dt);
      p.vx *= dragF; p.vy *= dragF; p.vz *= dragF;
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = 1 - p.life / p.maxLife;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      col[i * 3] = p.r; col[i * 3 + 1] = p.g; col[i * 3 + 2] = p.b;
      size[i] = p.size * (1 + p.grow * p.life);
      alpha[i] = p.a * k;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  return {
    points, spawn, burst, update,
    contrail(x, y, z) {
      spawn({ x, y, z, vx: 0, vy: 0.2, vz: 0, life: 1.1, size: 1.6, r: 1, g: 0.95, b: 0.9, a: 0.4, drag: 0.2, grow: 1.2 });
    },
    gateBurst(x, y, z) {
      burst(x, y, z, 70, { speed: 16, life: 0.9, size: 3, r: 1, g: 0.55, b: 0.15, up: 4 });
    },
    splash(x, y, z) {
      burst(x, y, z, 50, { speed: 10, life: 0.9, size: 2.6, r: 0.75, g: 0.9, b: 1, up: 8, grav: -14 });
    },
    smoke(x, y, z) {
      spawn({ x: x + (rng() - 0.5) * 10, y, z: z + (rng() - 0.5) * 10, vx: (rng() - 0.5) * 2, vy: 6 + rng() * 4, vz: (rng() - 0.5) * 2, life: 3.5, size: 6, r: 0.25, g: 0.22, b: 0.22, a: 0.5, drag: 0.1, grow: 1.5 });
    },
    rain(x, y, z) {
      spawn({ x: x + (rng() - 0.5) * 90, y: y + 30 + rng() * 20, z: z + (rng() - 0.5) * 90, vx: -4, vy: -65, vz: 6, life: 0.8, size: 1.4, r: 0.65, g: 0.8, b: 1, a: 0.35, drag: 0 });
    },
    dust(x, y, z) {
      burst(x, y, z, 40, { speed: 6, life: 1.1, size: 3, r: 0.75, g: 0.65, b: 0.5, up: 2, grav: -2, drag: 2 });
    },
  };
}
