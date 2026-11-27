// Fajar Airlift: Volcano Rescue — bootstrap, render loop, camera, events.
// The sim is deterministic (seeded RNG, fixed 1/60 steps); shader time comes
// from sim.t, so ?shot= stills reproduce exactly.
import * as THREE from 'three';
import { createSim, stepSim, autopilot, WORLD } from './sim.js';
import { createSky } from './sky.js';
import { createOcean } from './ocean.js';
import { createWorld } from './islands.js';
import { createPlane } from './plane.js';
import { createParticles } from './particles.js';
import { createHud } from './hud.js';
import { createSound } from './sound.js';
import { createInput } from './input.js';
import { applyShot } from './shots.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shotName = params.get('shot');
const autoParam = params.get('auto') !== null;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 9000);

const sky = createSky();
scene.add(sky.mesh);
const ocean = createOcean();
scene.add(ocean.mesh);
const world = createWorld(scene);
const plane = createPlane();
scene.add(plane.group);
const particles = createParticles();
scene.add(particles.points);
const hud = createHud();
const sound = createSound();
const input = createInput();

let sim = createSim(seed);
let throttle = 0;
let camMode = params.get('cam') || 'chase';
let paused = false;
let snapCam = true;

const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

function fwdVector() {
  const cp = Math.cos(sim.pitch);
  return tmpV.set(Math.sin(sim.heading) * cp, Math.sin(sim.pitch), -Math.cos(sim.heading) * cp);
}

function rightVector() {
  return tmpV2.set(Math.cos(sim.heading), 0, Math.sin(sim.heading));
}

function updateCamera(dt) {
  const fwd = fwdVector();
  const right = rightVector();
  let goal, look;
  if (camMode === 'cockpit') {
    goal = new THREE.Vector3(sim.pos.x + fwd.x * 7.5, sim.pos.y + 1.2, sim.pos.z + fwd.z * 7.5);
    look = new THREE.Vector3(sim.pos.x + fwd.x * 120, sim.pos.y + fwd.y * 120 - 2, sim.pos.z + fwd.z * 120);
  } else if (camMode === 'wing') {
    goal = new THREE.Vector3(
      sim.pos.x + right.x * 18, sim.pos.y + 3, sim.pos.z + right.z * 18,
    );
    look = new THREE.Vector3(sim.pos.x, sim.pos.y, sim.pos.z);
  } else {
    const back = 26 + sim.speed * 0.12;
    const up = 8 + sim.speed * 0.03;
    goal = new THREE.Vector3(
      sim.pos.x - fwd.x * back, sim.pos.y + up, sim.pos.z - fwd.z * back,
    );
    look = new THREE.Vector3(
      sim.pos.x + fwd.x * 30, sim.pos.y + 2, sim.pos.z + fwd.z * 30,
    );
  }
  if (snapCam) {
    camPos.copy(goal);
    camLook.copy(look);
    snapCam = false;
  } else {
    const k = 1 - Math.exp(-5 * dt);
    camPos.lerp(goal, k);
    camLook.lerp(look, k);
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

function renderFrame() {
  sky.mat.uniforms.u_time.value = sim.t;
  ocean.mat.uniforms.u_time.value = sim.t;
  plane.update(sim);
  world.update(sim, sim.t);
  updateCamera(1 / 60);
  renderer.render(scene, camera);
  hud.update(sim);
}

// --- event reactions (sound + particle bursts) ---
let lastFeed = 0;
let lastGates = 0;
let lastSplash = null;
let lastDone = false;
let stormWas = false;

function handleEvents() {
  if (sim.feed.length !== lastFeed) {
    const fresh = sim.feed.slice(lastFeed);
    lastFeed = sim.feed.length;
    for (const m of fresh) {
      if (m.startsWith('Gate')) sound.play('gate');
      else if (m.startsWith('Supply drop')) sound.play('splash');
      else if (m === 'Crate away' || m === 'Water away') sound.play('drop');
      else if (m.startsWith('Fire')) sound.play('gate');
      else if (m.startsWith('Tank full')) sound.play('alarm');
      else if (m.startsWith('Landed')) { sound.play('thud'); sound.play('win'); }
      else if (m === 'Crashed') sound.play('thud');
    }
  }
  const gates = sim.gatesPassed.filter(Boolean).length;
  if (gates > lastGates) {
    const i = sim.gatesPassed.findIndex((p, k) => p && k === gates - 1);
    const g = WORLD.gates[gates - 1];
    particles.gateBurst(g.x, g.y, g.z);
    lastGates = gates;
  }
  if (sim.lastSplash && sim.lastSplash !== lastSplash) {
    lastSplash = sim.lastSplash;
    if (lastSplash.kind === 'crate') particles.splash(lastSplash.x, 1, lastSplash.z);
    else particles.dust(lastSplash.x, 2, lastSplash.z);
  }
  if (sim.inStorm && !stormWas) sound.play('alarm');
  stormWas = sim.inStorm;
  if (sim.done && !lastDone) {
    lastDone = true;
    if (sim.doneReason === 'landed') {
      particles.dust(sim.pos.x, sim.pos.y + 1, sim.pos.z);
    }
  }
  world.setGateState(sim.gatesPassed, sim.gatesMissed);
}

// --- ambient particles per frame ---
function ambientParticles(dt) {
  if (sim.airborne && sim.speed > 25) {
    plane.group.updateMatrixWorld();
    for (const s of [-1, 1]) {
      const tip = plane.group.localToWorld(new THREE.Vector3(s * 5.7, 1.05, -0.9));
      particles.contrail(tip.x, tip.y, tip.z);
    }
  }
  WORLD.fires.forEach((f, i) => {
    if (!sim.firesOut[i]) particles.smoke(f.x, f.y + 18, f.z);
  });
  if (sim.inStorm) {
    for (let i = 0; i < 10; i++) particles.rain(sim.pos.x, sim.pos.y + 10, sim.pos.z);
  }
}

// --- debug hooks (guizang pattern) ---
window.G = {
  step(n = 60, dt = 1 / 60) {
    for (let i = 0; i < n; i++) {
      const inp = autoParam ? autopilot(sim, dt) : { pitch: 0, roll: 0, throttle, brake: false, drop: false };
      stepSim(sim, inp, dt);
    }
    renderFrame();
    return G.state();
  },
  state() {
    return {
      t: +sim.t.toFixed(2), stage: sim.stage, score: sim.score, combo: sim.combo,
      pos: { x: +sim.pos.x.toFixed(1), y: +sim.pos.y.toFixed(1), z: +sim.pos.z.toFixed(1) },
      heading: +sim.heading.toFixed(3), pitch: +sim.pitch.toFixed(3), bank: +sim.bank.toFixed(3),
      speed: +sim.speed.toFixed(1), throttle: +sim.throttle.toFixed(2),
      fuel: +sim.fuel.toFixed(1), tank: +sim.tank.toFixed(1), damage: sim.damage,
      gates: sim.gatesPassed.filter(Boolean).length, drops: sim.dropsDone,
      fires: sim.firesOut.filter(Boolean).length, pylons: sim.pylonsPassed.filter(Boolean).length,
      landing: sim.landingScore, done: sim.done, reason: sim.doneReason, inStorm: sim.inStorm,
    };
  },
  autopilot(n = 600, dt = 1 / 60) {
    for (let i = 0; i < n && !sim.done; i++) stepSim(sim, autopilot(sim, dt), dt);
    renderFrame();
    return G.state();
  },
  reset() {
    sim = createSim(seed);
    throttle = 0;
    snapCam = true;
    lastFeed = 0; lastGates = 0; lastSplash = null; lastDone = false;
    renderFrame();
    return G.state();
  },
  shot(name) {
    sim = applyShot(name, seed);
    snapCam = true;
    renderFrame();
    return G.state();
  },
};
window.__scene = scene;
window.__camera = camera;

// --- shot mode: one frozen frame ---
if (shotName) {
  sim = applyShot(shotName, seed);
  snapCam = true;
  // Populate ambient particles (rain in the storm, smoke over fires,
  // contrail) so the frozen frame shows them, then render.
  for (let i = 0; i < 40; i++) {
    ambientParticles(1 / 60);
    particles.update(1 / 60);
  }
  renderFrame();
  renderFrame();
  hud.update(sim);
  window.__ready = true;
} else {
  // --- live loop ---
  let last = performance.now();
  let acc = 0;
  const DT = 1 / 60;
  function loop(now) {
    requestAnimationFrame(loop);
    const frameDt = Math.min((now - last) / 1000, 0.1);
    last = now;
    // Edge keys.
    if (input.consume('KeyC')) camMode = camMode === 'chase' ? 'cockpit' : camMode === 'cockpit' ? 'wing' : 'chase';
    if (input.consume('KeyP')) paused = !paused;
    if (input.consume('KeyR')) { sim = createSim(seed); throttle = 0; snapCam = true; lastFeed = 0; lastGates = 0; lastSplash = null; lastDone = false; }
    if (input.consume('KeyM')) sound.setMuted(!sound.isMuted());
    if (!paused) {
      const inp = input.read();
      if (inp.up) throttle = Math.min(1, throttle + DT * 0.8);
      if (inp.down) throttle = Math.max(0, throttle - DT * 0.8);
      acc += frameDt;
      while (acc >= DT) {
        const stepInput = autoParam
          ? autopilot(sim, DT)
          : { pitch: inp.pitch, roll: inp.roll, throttle, brake: inp.brake, drop: inp.drop };
        stepSim(sim, stepInput, DT);
        acc -= DT;
      }
      sound.ensure();
      sound.engine(sim.throttle, sim.speed);
      handleEvents();
      ambientParticles(frameDt);
      particles.update(frameDt);
    }
    renderFrame();
    if (!window.__ready) window.__ready = true;
  }
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  document.addEventListener('pointerdown', () => sound.ensure(), { once: true });
  document.addEventListener('keydown', () => sound.ensure(), { once: true });
  renderFrame();
  requestAnimationFrame(loop);
}
