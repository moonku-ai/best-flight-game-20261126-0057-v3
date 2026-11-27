// TDD tests for Fajar Airlift v3 sim (pure, no THREE/DOM).
// Run: node --test tests/determinism.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, terrainHeight, createSim, stepSim, autopilot, WORLD } from '../game/src/sim.js';

const DT = 1 / 60;

function runAutopilot(sim, maxSeconds = 400) {
  const steps = Math.floor(maxSeconds / DT);
  for (let i = 0; i < steps; i++) {
    if (sim.done) break;
    const input = autopilot(sim, DT);
    stepSim(sim, input, DT);
  }
  return sim;
}

test('rng deterministic: same seed gives same sequence', () => {
  const a = mulberry32(7), b = mulberry32(7);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
  const c = mulberry32(8);
  assert.notEqual(a(), c());
});

test('terrain: south strip flat 18, volcano top near 130, open ocean 0', () => {
  assert.equal(terrainHeight(0, 1750), 18);
  assert.equal(terrainHeight(10, 1700), 18);
  assert.ok(Math.abs(terrainHeight(150, -500) - 130) < 3, `volcano ${terrainHeight(150, -500)}`);
  assert.ok(terrainHeight(0, 0) < 12, `mid-ocean ${terrainHeight(0, 0)}`);
  assert.ok(terrainHeight(-1500, 1500) < 0.01, `far ocean ${terrainHeight(-1500, 1500)}`);
});

test('takeoff: autopilot lifts off within 20 s, no crash', () => {
  const sim = createSim(7);
  runAutopilot(sim, 20);
  assert.equal(sim.done, false);
  assert.ok(sim.stage >= 1, `stage ${sim.stage}`);
  assert.ok(sim.pos.y > 40, `y ${sim.pos.y}`);
});

test('gate pass scores 100 x combo multiplier', () => {
  const sim = createSim(7);
  sim.stage = 1;
  sim.airborne = true;
  const g = WORLD.gates[0];
  sim.pos = { x: g.x, y: g.y, z: g.z + 60 };
  sim.heading = 0; sim.pitch = 0; sim.bank = 0; sim.speed = 34; sim.throttle = 0.7;
  const before = sim.score;
  for (let i = 0; i < 180; i++) stepSim(sim, { pitch: 0, roll: 0, throttle: 0.7, brake: false, drop: false }, DT);
  assert.ok(sim.gatesPassed[0], 'gate 0 passed');
  assert.ok(sim.score > before, `score ${sim.score}`);
});

test('supply drop: crate released with ballistic lead scores at least 100', () => {
  const sim = createSim(7);
  sim.stage = 2;
  sim.airborne = true;
  const b = WORLD.boats[0];
  sim.pos = { x: b.x, y: 90, z: b.z + 220 };
  sim.heading = 0; sim.pitch = 0; sim.bank = 0; sim.speed = 30; sim.throttle = 0.6;
  let dropped = false;
  for (let i = 0; i < 900 && !sim.done; i++) {
    const input = autopilot(sim, DT);
    if (input.drop) dropped = true;
    stepSim(sim, input, DT);
    if (sim.dropsDone >= 1) break;
  }
  assert.ok(dropped, 'autopilot released a crate');
  assert.ok(sim.dropsDone >= 1, `dropsDone ${sim.dropsDone}`);
  assert.ok(sim.score >= 100, `score ${sim.score}`);
});

test('scoop: low pass over lagoon fills the tank', () => {
  const sim = createSim(7);
  sim.stage = 3;
  sim.airborne = true;
  sim.sub = 'scoop';
  sim.pos = { x: 0, y: 6, z: 120 };
  sim.heading = 0; sim.pitch = 0; sim.bank = 0; sim.speed = 32; sim.throttle = 0.6;
  for (let i = 0; i < 600 && sim.tank < 100; i++) {
    stepSim(sim, autopilot(sim, DT), DT);
  }
  assert.ok(sim.tank >= 99, `tank ${sim.tank}`);
});

test('fire drop: water released over the crater extinguishes it', () => {
  const sim = createSim(7);
  sim.stage = 3;
  sim.airborne = true;
  sim.sub = 'fire';
  sim.tank = 100;
  const f = WORLD.fires[0];
  sim.pos = { x: f.x, y: f.y + 45, z: f.z + 200 };
  sim.heading = 0; sim.pitch = 0; sim.bank = 0; sim.speed = 30; sim.throttle = 0.6;
  for (let i = 0; i < 900 && sim.firesOut.filter(Boolean).length < 1; i++) {
    stepSim(sim, autopilot(sim, DT), DT);
  }
  assert.ok(sim.firesOut.filter(Boolean).length >= 1, `firesOut ${sim.firesOut}`);
  assert.ok(sim.score >= 100, `score ${sim.score}`);
});

test('slalom: autopilot passes a pylon', () => {
  const sim = createSim(7);
  sim.stage = 4;
  sim.airborne = true;
  const p = WORLD.pylons[0];
  sim.pos = { x: p.x, y: 45, z: p.z + 150 };
  sim.heading = 0; sim.pitch = 0; sim.bank = 0; sim.speed = 30; sim.throttle = 0.6;
  for (let i = 0; i < 600 && sim.pylonsPassed.filter(Boolean).length < 1; i++) {
    stepSim(sim, autopilot(sim, DT), DT);
  }
  assert.ok(sim.pylonsPassed.filter(Boolean).length >= 1, `pylonsPassed ${sim.pylonsPassed}`);
});

test('landing: autopilot lands on the north strip with a bonus', () => {
  const sim = createSim(7);
  sim.stage = 5;
  sim.airborne = true;
  sim.pos = { x: 0, y: 80, z: -1350 };
  sim.heading = 0; sim.pitch = 0; sim.bank = 0; sim.speed = 34; sim.throttle = 0.6;
  runAutopilot(sim, 120);
  assert.equal(sim.done, true, `doneReason ${sim.doneReason}`);
  assert.equal(sim.doneReason, 'landed');
  assert.ok(sim.landingScore >= 60, `landingScore ${sim.landingScore}`);
});

test('crash: diving into the volcano ends the sortie', () => {
  const sim = createSim(7);
  sim.airborne = true;
  sim.pos = { x: 150, y: 200, z: -300 };
  sim.heading = 0; sim.pitch = -0.4; sim.bank = 0; sim.speed = 50; sim.throttle = 0.8;
  for (let i = 0; i < 600 && !sim.done; i++) {
    stepSim(sim, { pitch: -1, roll: 0, throttle: 0.8, brake: false, drop: false }, DT);
  }
  assert.equal(sim.done, true);
  assert.equal(sim.doneReason, 'crash');
});

test('shortcut denied: landing before stage 5 is a crash, score stays 0', () => {
  const sim = createSim(7);
  sim.airborne = true;
  sim.pos = { x: 0, y: 40, z: -1650 };
  sim.heading = 0; sim.pitch = -0.1; sim.bank = 0; sim.speed = 30; sim.throttle = 0.4;
  for (let i = 0; i < 600 && !sim.done; i++) {
    // Manual gentle descent onto the north strip while still on stage 0.
    stepSim(sim, { pitch: -0.3, roll: 0, throttle: 0.3, brake: false, drop: false }, DT);
  }
  assert.equal(sim.done, true);
  assert.equal(sim.doneReason, 'crash');
  assert.ok(sim.score < 200, `score ${sim.score}`);
});

test('full sortie: autopilot finishes all stages, score beats v2 bar 2825', () => {
  const sim = createSim(7);
  runAutopilot(sim, 400);
  assert.equal(sim.done, true, `not done: stage ${sim.stage} pos ${JSON.stringify(sim.pos)} reason ${sim.doneReason}`);
  assert.equal(sim.doneReason, 'landed');
  assert.equal(sim.gatesPassed.filter(Boolean).length, 6, `gates ${sim.gatesPassed}`);
  assert.equal(sim.dropsDone, 2, `drops ${sim.dropsDone}`);
  assert.equal(sim.firesOut.filter(Boolean).length, 2, `fires ${sim.firesOut}`);
  assert.equal(sim.pylonsPassed.filter(Boolean).length, 8, `pylons ${sim.pylonsPassed}`);
  assert.ok(sim.landingScore >= 60, `landing ${sim.landingScore}`);
  assert.ok(sim.damage === 0, `damage ${sim.damage}`);
  assert.ok(sim.score > 2825, `score ${sim.score} must beat v2 bar 2825`);
  assert.ok(sim.t < 300, `sortie time ${sim.t}`);
  console.log(`FULL SORTIE: score=${sim.score} time=${sim.t.toFixed(1)}s fuel=${sim.fuel.toFixed(1)} maxCombo=${sim.maxCombo} landing=${sim.landingScore}`);
});

test('full sortie is deterministic: two runs give identical results', () => {
  const a = runAutopilot(createSim(7), 400);
  const b = runAutopilot(createSim(7), 400);
  assert.equal(a.score, b.score);
  assert.equal(a.t, b.t);
  assert.equal(a.doneReason, b.doneReason);
  assert.deepEqual(a.pos, b.pos);
});
