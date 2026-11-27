// Dawn ocean: a large shader plane with fbm swell + sun glitter.
// Pure function of u_time (sim time).
import * as THREE from 'three';

const VERT = /* glsl */`
uniform float u_time;
varying vec2 vXZ;
varying float vWave;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec3 p = position;
  float w = noise(p.xz * 0.02 + vec2(u_time * 0.05, u_time * 0.03)) * 1.6
          + noise(p.xz * 0.08 - vec2(u_time * 0.04, 0.0)) * 0.5;
  p.y += w;
  vWave = w;
  vXZ = p.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */`
precision highp float;
varying vec2 vXZ;
varying float vWave;
uniform float u_time;
uniform vec3 u_sunDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec3 deep = vec3(0.05, 0.16, 0.30);
  vec3 shallow = vec3(0.10, 0.32, 0.48);
  vec3 col = mix(deep, shallow, clamp(vWave * 0.35 + 0.25, 0.0, 1.0));
  // Sun glitter: sparkle where the noise ridge faces the dawn sun.
  float g = noise(vXZ * 0.35 + vec2(u_time * 0.10, -u_time * 0.06));
  float glitter = smoothstep(0.85, 0.97, g) * 0.35;
  vec3 toSun = vec3(0.25, 0.10, -1.0);
  float facing = clamp(0.5 + 0.5 * sin(vXZ.x * 0.01 + vXZ.y * 0.013), 0.0, 1.0);
  col += vec3(1.0, 0.65, 0.35) * glitter * (0.35 + 0.65 * facing);
  // Dawn haze near the horizon is handled by scene fog; keep the water dark blue.
  gl_FragColor = vec4(col, 1.0);
}`;

export function createOcean() {
  const geo = new THREE.PlaneGeometry(9000, 9000, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { u_time: { value: 0 }, u_sunDir: { value: new THREE.Vector3(0.25, 0.10, -1).normalize() } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0, 0);
  return { mesh, mat };
}
