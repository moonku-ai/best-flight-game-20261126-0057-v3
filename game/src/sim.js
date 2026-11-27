// Fajar Airlift: Volcano Rescue — pure flight simulation.
// No THREE, no DOM: runs identically in Node (tests + autopilot) and the browser.
// World: dawn archipelago, south runway z=+1750, north strip z=-1750.
// Heading 0 = north (-z). Units: metres, seconds, radians.
import { mulberry32, clamp, wrapAngle } from './rng.js';

export { mulberry32 } from './rng.js';

export const WORLD = {
  seed: 7,
  parTime: 300,
  southStrip: { x: 0, z: 1750, y: 18, len: 220, width: 24 },
  northStrip: { x: 0, z: -1750, y: 22, len: 220, width: 24 },
  // Gaussian island bumps: {x, z, r, h}
  islands: [
    { x: 0, z: 1750, r: 260, h: 18 },
    { x: -420, z: 700, r: 200, h: 55 },
    { x: 380, z: 300, r: 220, h: 70 },
    { x: 150, z: -500, r: 240, h: 130 },
    { x: 0, z: -1750, r: 280, h: 22 },
    { x: -600, z: 1200, r: 120, h: 25 },
    { x: 550, z: 1100, r: 140, h: 30 },
    { x: -350, z: -300, r: 150, h: 40 },
    { x: 500, z: -1100, r: 130, h: 35 },
    { x: -550, z: -1400, r: 120, h: 28 },
    { x: 250, z: 1500, r: 100, h: 20 },
    // sea stacks flanking the slalom lane (kept clear of the turn arcs)
    { x: -200, z: -950, r: 26, h: 48 },
    { x: 200, z: -1120, r: 26, h: 52 },
    { x: -200, z: -1260, r: 26, h: 44 },
  ],
  gates: [
    { x: 0, y: 80, z: 1400, r: 13 },
    { x: -90, y: 95, z: 1150, r: 13 },
    { x: 60, y: 70, z: 900, r: 13 },
    { x: -60, y: 110, z: 650, r: 13 },
    { x: 90, y: 85, z: 400, r: 13 },
    { x: 0, y: 100, z: 150, r: 13 },
  ],
  boats: [
    { x: -280, z: 100 },
    { x: 280, z: -150 },
  ],
  lagoon: { x0: -160, x1: 160, z0: -200, z1: 120 },
  fires: [
    { x: 150, y: 132, z: -500, r: 40 },
    { x: 240, y: 82, z: -640, r: 40 },
  ],
  pylons: [
    { x: -70, z: -800 }, { x: 70, z: -885 }, { x: -70, z: -970 }, { x: 70, z: -1055 },
    { x: -70, z: -1140 }, { x: 70, z: -1225 }, { x: -70, z: -1310 }, { x: 70, z: -1395 },
  ],
  storm: { z0: -1420, z1: -1620 },
};

export function terrainHeight(x, z) {
  let h = 0;
  for (const isl of WORLD.islands) {
    const dx = x - isl.x, dz = z - isl.z;
    const d2 = (dx * dx + dz * dz) / (isl.r * isl.r);
    if (d2 < 9) h = Math.max(h, isl.h * Math.exp(-d2));
  }
  // Flatten the two strips so runways are level.
  for (const s of [WORLD.southStrip, WORLD.northStrip]) {
    if (Math.abs(x - s.x) < 40 && Math.abs(z - s.z) < s.len / 2 + 20) h = s.y;
  }
  return h;
}

export const STAGES = ['TAKEOFF', 'GATE RUN', 'SUPPLY DROP', 'FIRE FIGHT', 'SLALOM', 'STORM LANDING'];

export function createSim(seed = WORLD.seed) {
  const rng = mulberry32(seed);
  return {
    seed, rng,
    t: 0,
    pos: { x: 0, y: WORLD.southStrip.y + 0.5, z: WORLD.southStrip.z + 110 },
    heading: 0, pitch: 0, bank: 0,
    speed: 0, throttle: 0,
    fuel: 100, damage: 0, tank: 0,
    score: 0, combo: 0, maxCombo: 0,
    stage: 0, sub: 'roll',
    airborne: false,
    gatesPassed: WORLD.gates.map(() => false),
    gatesMissed: WORLD.gates.map(() => false),
    dropsDone: 0, cratesLeft: 2,
    firesOut: WORLD.fires.map(() => false),
    pylonsPassed: WORLD.pylons.map(() => false),
    pylonsMissed: WORLD.pylons.map(() => false),
    landingScore: 0,
    crates: [], waters: [],
    lastSplash: null, // {x, z, kind} set when a crate or water load lands
    feed: [],
    done: false, doneReason: '',
    vy: 0, inStorm: false,
    _dropPrev: false,
  };
}

function addScore(sim, base, label) {
  const mult = 1 + Math.min(sim.combo, 20) * 0.1;
  const pts = Math.round(base * mult);
  sim.score += pts;
  sim.combo += 1;
  sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
  sim.feed.push(`${label} +${pts}`);
  return pts;
}

function missCombo(sim) {
  sim.combo = 0;
}

function dirVector(heading, pitch) {
  const cp = Math.cos(pitch);
  return { x: Math.sin(heading) * cp, y: Math.sin(pitch), z: -Math.cos(heading) * cp };
}

export function stepSim(sim, input, dt) {
  if (sim.done) return sim;
  sim.t += dt;
  const rng = sim.rng;

  // --- throttle / fuel ---
  sim.throttle = clamp(input.throttle ?? 0, 0, 1);
  if (sim.fuel <= 0) sim.throttle = 0;
  sim.fuel = Math.max(0, sim.fuel - (0.10 + sim.throttle * 0.22) * dt);

  // --- speed ---
  let targetSpeed = 16 + sim.throttle * 44;
  if (input.brake) targetSpeed -= 18;
  const accel = sim.speed < targetSpeed ? 7 : 10;
  sim.speed += clamp(targetSpeed - sim.speed, -accel * dt, accel * dt);
  if (sim.speed < 0) sim.speed = 0;

  // --- bank / pitch ---
  const bankTarget = clamp(input.roll ?? 0, -1, 1) * 1.0;
  const bankRate = input.roll ? 3.4 : 2.0;
  sim.bank += clamp(bankTarget - sim.bank, -bankRate * dt, bankRate * dt);
  const pitchTarget = clamp(input.pitch ?? 0, -1, 1) * 0.42;
  sim.pitch += clamp(pitchTarget - sim.pitch, -2.4 * dt, 2.4 * dt);

  // --- storm turbulence ---
  const inStorm = sim.pos.z < WORLD.storm.z0 && sim.pos.z > WORLD.storm.z1;
  sim.inStorm = inStorm;
  if (inStorm) {
    sim.bank += (rng() - 0.5) * 0.030;
    sim.pitch += (rng() - 0.5) * 0.012;
    sim.bank = clamp(sim.bank, -1.2, 1.2);
    sim.pitch = clamp(sim.pitch, -0.5, 0.5);
  }

  // --- heading + position ---
  sim.heading = wrapAngle(sim.heading + sim.bank * sim.speed / 60 * dt);
  let vy = sim.speed * Math.sin(sim.pitch);
  if (sim.speed < 22) vy -= (22 - sim.speed) * 0.35;
  sim.vy = vy;
  const d = dirVector(sim.heading, sim.pitch);
  sim.pos.x += d.x * sim.speed * dt;
  sim.pos.z += d.z * sim.speed * dt;
  if (sim.airborne) {
    sim.pos.y += vy * dt;
  } else {
    sim.pos.y = terrainHeight(sim.pos.x, sim.pos.z) + 0.5;
    if (sim.speed >= 27 && sim.pitch > 0.05) {
      sim.airborne = true;
      sim.pos.y = terrainHeight(sim.pos.x, sim.pos.z) + 3; // liftoff clearance
    }
  }

  // --- drop edge ---
  const dropEdge = !!input.drop && !sim._dropPrev;
  sim._dropPrev = !!input.drop;

  // --- crates / water drops in flight ---
  for (const c of sim.crates) {
    c.vy -= 9.8 * dt;
    c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
  }
  for (const w of sim.waters) {
    w.vy -= 9.8 * dt;
    w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt;
  }
  resolveFalling(sim);

  // --- drop actions ---
  if (dropEdge && !sim.done) {
    if (sim.stage === 2 && sim.cratesLeft > 0 && sim.crates.length === 0) {
      sim.crates.push({ x: sim.pos.x, y: sim.pos.y - 1, z: sim.pos.z, vx: d.x * sim.speed, vy: sim.vy, vz: d.z * sim.speed, kind: 'crate' });
      sim.cratesLeft -= 1;
      sim.feed.push('Crate away');
    } else if (sim.stage === 3 && sim.sub === 'fire' && sim.tank >= 25 && sim.waters.length === 0) {
      sim.tank -= 50;
      sim.waters.push({ x: sim.pos.x, y: sim.pos.y - 1, z: sim.pos.z, vx: d.x * sim.speed, vy: sim.vy, vz: d.z * sim.speed, kind: 'water' });
      sim.feed.push('Water away');
    }
  }

  // --- scoop ---
  if (sim.stage === 3 && sim.sub === 'scoop') {
    const L = WORLD.lagoon;
    if (sim.pos.x > L.x0 && sim.pos.x < L.x1 && sim.pos.z > L.z0 && sim.pos.z < L.z1
      && sim.pos.y >= 2 && sim.pos.y <= 10 && sim.speed >= 24 && sim.speed <= 46) {
      sim.tank = Math.min(100, sim.tank + 55 * dt);
      if (sim.tank >= 100) {
        sim.sub = 'fire';
        sim.feed.push('Tank full. Fires ahead.');
      }
    }
  }

  // --- stage objectives ---
  checkStage(sim);

  // --- ground contact ---
  if (sim.airborne && !sim.done) {
    const th = terrainHeight(sim.pos.x, sim.pos.z);
    const strip = WORLD.northStrip;
    const onStrip = Math.abs(sim.pos.x - strip.x) < strip.width / 2 + 2
      && Math.abs(sim.pos.z - strip.z) < strip.len / 2 + 10;
    if (sim.pos.y <= th + 2.5) {
      if (sim.stage === 5 && onStrip && Math.abs(sim.bank) < 0.35 && sim.vy > -6
        && sim.speed >= 22 && sim.speed <= 48) {
        const soft = Math.max(0, 200 - Math.abs(sim.vy) * 8 - Math.abs(sim.pos.x) * 2 - Math.abs(sim.speed - 32) * 1.5);
        sim.landingScore = Math.max(60, Math.round(soft));
        sim.score += sim.landingScore;
        sim.done = true; sim.doneReason = 'landed';
        sim.feed.push(`Landed +${sim.landingScore}`);
      } else {
        sim.done = true; sim.doneReason = 'crash';
        sim.damage = 100;
        sim.feed.push('Crashed');
      }
    }
  }

  // --- timeout ---
  if (!sim.done && sim.t > 600) {
    sim.done = true; sim.doneReason = 'timeout';
  }
  return sim;
}

function resolveFalling(sim) {
  for (const c of sim.crates) {
    const ground = Math.max(terrainHeight(c.x, c.z), 0);
    if (c.y <= ground + 0.5) {
      let best = Infinity, bi = -1;
      WORLD.boats.forEach((b, i) => {
        const dist = Math.hypot(c.x - b.x, c.z - b.z);
        if (dist < best) { best = dist; bi = i; }
      });
      let pts = 0;
      if (best < 15) pts = 150; else if (best < 30) pts = 100; else if (best < 55) pts = 60; else pts = 20;
      sim.lastSplash = { x: c.x, z: c.z, kind: 'crate' };
      if (pts >= 100) addScore(sim, pts, `Supply drop ${bi + 1}`);
      else { sim.score += pts; missCombo(sim); sim.feed.push(`Drop off target +${pts}`); }
      sim.dropsDone += 1;
      sim.crates = sim.crates.filter((o) => o !== c);
    }
  }
  for (const w of sim.waters) {
    const ground = terrainHeight(w.x, w.z);
    if (w.y <= ground + 1) {
      let best = Infinity, bi = -1;
      WORLD.fires.forEach((f, i) => {
        if (sim.firesOut[i]) return;
        const dist = Math.hypot(w.x - f.x, w.z - f.z);
        if (dist < best) { best = dist; bi = i; }
      });
      if (bi >= 0) {
        sim.lastSplash = { x: w.x, z: w.z, kind: 'water' };
        if (best < 40) {
          sim.firesOut[bi] = true;
          addScore(sim, 150, `Fire ${bi + 1} out`);
        } else if (best < 70) {
          sim.score += 80; missCombo(sim);
          sim.feed.push('Water near the fire +80');
        } else {
          sim.feed.push('Water missed the fire');
          missCombo(sim);
        }
      }
      sim.waters = sim.waters.filter((o) => o !== w);
    }
  }
}

function checkStage(sim) {
  if (sim.done) return;
  if (sim.stage === 0) {
    if (sim.airborne && sim.pos.y > 45) {
      sim.stage = 1;
      sim.feed.push('Airborne. Gate run ahead.');
    }
    return;
  }
  if (sim.stage === 1) {
    WORLD.gates.forEach((g, i) => {
      if (sim.gatesPassed[i] || sim.gatesMissed[i]) return;
      const dist = Math.hypot(sim.pos.x - g.x, sim.pos.y - g.y, sim.pos.z - g.z);
      if (dist < g.r) {
        sim.gatesPassed[i] = true;
        addScore(sim, 100, `Gate ${i + 1}`);
      } else if (sim.pos.z < g.z - 80) {
        sim.gatesMissed[i] = true;
        missCombo(sim);
        sim.feed.push(`Gate ${i + 1} missed`);
      }
    });
    if (sim.gatesPassed.every((p, i) => p || sim.gatesMissed[i])) {
      sim.stage = 2;
      sim.feed.push('Gate run done. Drop supplies to the boats.');
    }
    return;
  }
  if (sim.stage === 2) {
    if (sim.dropsDone >= 2) {
      sim.stage = 3; sim.sub = 'scoop';
      sim.feed.push('Drops done. Scoop water from the lagoon.');
    }
    return;
  }
  if (sim.stage === 3) {
    if (sim.firesOut.every(Boolean)) {
      sim.stage = 4;
      sim.feed.push('Fires out. Slalom through the sea stacks.');
    }
    return;
  }
  if (sim.stage === 4) {
    WORLD.pylons.forEach((p, i) => {
      if (sim.pylonsPassed[i] || sim.pylonsMissed[i]) return;
      const hDist = Math.hypot(sim.pos.x - p.x, sim.pos.z - p.z);
      if (hDist < 18 && sim.pos.y < 70) {
        sim.pylonsPassed[i] = true;
        addScore(sim, 50, `Buoy ${i + 1}`);
      } else if (sim.pos.z < p.z - 70) {
        sim.pylonsMissed[i] = true;
        missCombo(sim);
        sim.feed.push(`Buoy ${i + 1} missed`);
      }
    });
    if (sim.pylonsPassed.every((p, i) => p || sim.pylonsMissed[i])) {
      sim.stage = 5;
      sim.feed.push('Slalom done. Storm ahead, then land north.');
    }
  }
}

// ---------- autopilot ----------

function steerTo(sim, tx, ty, tz, speedTarget) {
  const dx = tx - sim.pos.x, dz = tz - sim.pos.z, dy = ty - sim.pos.y;
  const hDist = Math.max(Math.hypot(dx, dz), 1);
  const desiredHeading = Math.atan2(dx, -dz);
  const diff = wrapAngle(desiredHeading - sim.heading);
  const roll = clamp(diff * 2.0, -1, 1);
  const desiredPitch = clamp(Math.atan2(dy, hDist) * 1.2, -0.42, 0.42);
  const pitch = clamp((desiredPitch - sim.pitch) * 4, -1, 1);
  const throttle = clamp(0.55 + (speedTarget - sim.speed) * 0.06, 0.05, 1);
  const brake = sim.speed > speedTarget + 8;
  return { pitch, roll, throttle, brake, drop: false };
}

function leadPoint(from, to, lead) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const len = Math.max(Math.hypot(dx, dy, dz), 1);
  return { x: to.x + (dx / len) * lead, y: to.y + (dy / len) * lead, z: to.z + (dz / len) * lead };
}

export function autopilot(sim, dt) {
  if (sim.done) return { pitch: 0, roll: 0, throttle: 0, brake: false, drop: false };
  const pos = sim.pos;

  if (sim.stage === 0) {
    if (sim.speed < 26) return { pitch: 0, roll: 0, throttle: 1, brake: false, drop: false };
    return { pitch: 0.7, roll: 0, throttle: 1, brake: false, drop: false };
  }

  if (sim.stage === 1) {
    const i = WORLD.gates.findIndex((g, k) => !sim.gatesPassed[k] && !sim.gatesMissed[k]);
    if (i < 0) return steerTo(sim, 0, 95, 300, 32);
    const g = WORLD.gates[i];
    const prev = i === 0 ? { x: 0, y: 60, z: 1750 } : WORLD.gates[i - 1];
    const aim = leadPoint(prev, g, 30);
    return steerTo(sim, aim.x, aim.y, aim.z, 34);
  }

  if (sim.stage === 2) {
    const b = WORLD.boats[Math.min(sim.dropsDone, 1)];
    const input = steerTo(sim, b.x, 90, b.z, 30);
    // Release when the ballistic travel matches the remaining distance.
    const hDist = Math.hypot(b.x - pos.x, b.z - pos.z);
    const tFall = Math.sqrt((2 * Math.max(pos.y, 1)) / 9.8);
    const travel = sim.speed * tFall;
    const desiredHeading = Math.atan2(b.x - pos.x, -(b.z - pos.z));
    const aligned = Math.abs(wrapAngle(desiredHeading - sim.heading)) < 0.12;
    const closing = pos.z > b.z; // still south of the boat, flying north
    if (sim.cratesLeft > 0 && sim.crates.length === 0 && closing && aligned
      && hDist <= travel + 6 && hDist > travel * 0.55) {
      input.drop = true;
    }
    return input;
  }

  if (sim.stage === 3) {
    if (sim.sub === 'scoop') {
      const input = steerTo(sim, 0, 6, -40, 32);
      // Stay low and level through the lagoon.
      if (pos.z < 120 && pos.z > -200 && Math.abs(pos.x) < 160) input.pitch = clamp((6 - pos.y) * 0.15 - sim.pitch * 2, -1, 1);
      return input;
    }
    const fi = sim.firesOut.findIndex((o) => !o);
    if (fi < 0) return steerTo(sim, 0, 60, -800, 30);
    const f = WORLD.fires[fi];
    // Climb first: only run at the fire once at drop altitude, otherwise
    // turn back south and keep climbing (an S-turn), never a low pass.
    // Then line up in a corridor directly south of the fire before the
    // drop run, so the run is straight at the fire and the release lines up.
    const ready = pos.y > f.y + 35;
    const inCorridor = Math.abs(pos.x - f.x) < 45 && pos.z > f.z - 100;
    let input;
    if (!ready) input = steerTo(sim, f.x, f.y + 45, f.z + 350, 30);
    else if (!inCorridor) input = steerTo(sim, f.x, f.y + 45, f.z + 250, 30);
    else input = steerTo(sim, f.x, f.y + 45, f.z - 200, 30);
    // Release when the ballistic travel matches the remaining distance.
    const hDist = Math.hypot(f.x - pos.x, f.z - pos.z);
    const tFall = Math.sqrt((2 * Math.max(pos.y - f.y, 1)) / 9.8);
    const travel = sim.speed * tFall;
    const desiredHeading = Math.atan2(f.x - pos.x, -(f.z - pos.z));
    const aligned = Math.abs(wrapAngle(desiredHeading - sim.heading)) < 0.15;
    if (sim.tank >= 25 && sim.waters.length === 0 && pos.z > f.z && aligned
      && hDist <= travel + 6 && hDist > travel * 0.5) {
      input.drop = true;
    }
    return input;
  }

  if (sim.stage === 4) {
    const i = WORLD.pylons.findIndex((p, k) => !sim.pylonsPassed[k] && !sim.pylonsMissed[k]);
    if (i < 0) return steerTo(sim, 0, 80, -1400, 32);
    const p = WORLD.pylons[i];
    const prev = i === 0 ? { x: 0, y: 45, z: -640 } : { x: WORLD.pylons[i - 1].x, y: 45, z: WORLD.pylons[i - 1].z };
    // Aim straight at the buoy: any lead pulls the pass outside the 16 m ring.
    return steerTo(sim, p.x, 40, p.z, 28);
  }

  // Stage 5: storm transit, then a continuous glide slope to the strip.
  // Overshot north of the strip: go around and re-approach from the south.
  if (pos.z < -1860) return steerTo(sim, 0, 60, -1500, 30);
  if (pos.z > -1420) return steerTo(sim, 0, 80, -1500, 35);
  const ahead = Math.max(-1860, pos.z - 120);
  const ty = 23 + Math.max(0, ahead + 1750) * 0.15;
  return steerTo(sim, 0, ty, ahead, 28);
}
