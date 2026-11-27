// Dawn sky dome: gradient (indigo top, peach horizon), low sun disc, fbm clouds.
// Pure function of u_time (sim time) — deterministic for ?shot= stills.
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // pin to the far plane
}`;

const FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform float u_time;
uniform vec3 u_sunDir;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.05, 1.0);
  // Dawn gradient: indigo zenith, peach band at the horizon, warm haze below.
  vec3 zenith = vec3(0.10, 0.16, 0.38);
  vec3 mid = vec3(0.45, 0.35, 0.62);
  vec3 horizon = vec3(0.98, 0.62, 0.32);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
  col = mix(col, zenith, smoothstep(0.18, 0.75, h));
  // Low sun disc + glow toward the north-east dawn.
  float sun = max(dot(d, normalize(u_sunDir)), 0.0);
  col += vec3(1.0, 0.75, 0.45) * pow(sun, 350.0) * 1.6; // disc
  col += vec3(1.0, 0.55, 0.25) * pow(sun, 8.0) * 0.35;  // halo
  // fbm cloud bands, drifting slowly with time, lit peach from below.
  if (d.y > 0.02) {
    vec2 cuv = d.xz / max(d.y, 0.08);
    float n = fbm(cuv * 1.4 + vec2(u_time * 0.008, u_time * 0.003));
    float cl = smoothstep(0.58, 0.85, n) * smoothstep(0.02, 0.12, d.y);
    vec3 cloudCol = mix(vec3(0.35, 0.30, 0.50), vec3(1.0, 0.72, 0.52), pow(sun, 2.0) * 0.8 + 0.15);
    col = mix(col, cloudCol, cl * 0.45);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export function createSky() {
  const geo = new THREE.SphereGeometry(4200, 32, 20);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      u_time: { value: 0 },
      u_sunDir: { value: new THREE.Vector3(0.25, 0.10, -1).normalize() },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}
