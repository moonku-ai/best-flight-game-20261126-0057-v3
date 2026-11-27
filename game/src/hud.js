// HUD: instruments, checklist, minimap, attitude, weather radar, banner, feed.
// DOM lives in index.html; this file only updates it from sim state.
import { WORLD, STAGES } from './sim.js';

const STAGE_HINT = [
  'Roll down the runway, rotate at 70 kt.',
  'Fly the glowing rings. Clean run, no misses.',
  'Drop crates on the boats. Release on the cue.',
  'Scoop water low over the lagoon, then douse the fires.',
  'Thread the buoys between the sea stacks.',
  'Through the squall, then land on the north strip.',
];

function el(id) { return document.getElementById(id); }

function fmt(n, pad = 0) {
  return String(Math.round(n)).padStart(pad, '0');
}

function dropWindow(sim) {
  // Mirrors the autopilot release rule, so the cue matches the real window.
  if (sim.stage === 2 && sim.cratesLeft > 0 && sim.crates.length === 0) {
    const b = WORLD.boats[Math.min(sim.dropsDone, 1)];
    const hDist = Math.hypot(b.x - sim.pos.x, b.z - sim.pos.z);
    const tFall = Math.sqrt((2 * Math.max(sim.pos.y, 1)) / 9.8);
    const travel = sim.speed * tFall;
    return sim.pos.z > b.z && hDist <= travel + 6 && hDist > travel * 0.55;
  }
  if (sim.stage === 3 && sim.sub === 'fire' && sim.tank >= 25 && sim.waters.length === 0) {
    const fi = sim.firesOut.findIndex((o) => !o);
    if (fi < 0) return false;
    const f = WORLD.fires[fi];
    const hDist = Math.hypot(f.x - sim.pos.x, f.z - sim.pos.z);
    const tFall = Math.sqrt((2 * Math.max(sim.pos.y - f.y, 1)) / 9.8);
    const travel = sim.speed * tFall;
    return sim.pos.z > f.z && hDist <= travel + 6 && hDist > travel * 0.5;
  }
  return false;
}

export function createHud() {
  const map = el('minimap');
  const mapCtx = map.getContext('2d');
  const radar = el('radar');
  const radarCtx = radar.getContext('2d');
  const att = el('attitude');
  const attCtx = att.getContext('2d');

  const checklistEl = el('checklist');
  checklistEl.innerHTML = STAGES.map((s, i) => (
    `<div class="cl-row" id="cl-${i}"><span class="cl-mark"></span><span class="cl-name">${s}</span><span class="cl-prog"></span></div>`
  )).join('');

  function drawMinimap(sim) {
    const W = map.width, H = map.height;
    const sc = 0.052, cx = W / 2, cz = H / 2;
    const X = (x) => cx + x * sc;
    const Z = (z) => cz + z * sc;
    mapCtx.fillStyle = '#12325e';
    mapCtx.fillRect(0, 0, W, H);
    // Islands.
    for (const isl of WORLD.islands) {
      if (isl.r < 90) continue;
      mapCtx.fillStyle = '#3d6b38';
      mapCtx.beginPath();
      mapCtx.arc(X(isl.x), Z(isl.z), Math.max(2, isl.r * sc), 0, Math.PI * 2);
      mapCtx.fill();
    }
    // Lagoon.
    const L = WORLD.lagoon;
    mapCtx.fillStyle = 'rgba(56,189,248,0.35)';
    mapCtx.fillRect(X(L.x0), Z(L.z0), (L.x1 - L.x0) * sc, (L.z1 - L.z0) * sc);
    // Storm band.
    mapCtx.fillStyle = 'rgba(255,255,255,0.22)';
    mapCtx.fillRect(0, Z(WORLD.storm.z1), W, (WORLD.storm.z0 - WORLD.storm.z1) * sc);
    // Strips.
    for (const s of [WORLD.southStrip, WORLD.northStrip]) {
      mapCtx.fillStyle = '#f5f0dc';
      mapCtx.fillRect(X(s.x) - 2, Z(s.z - s.len / 2), 4, s.len * sc);
    }
    // Gates.
    for (let i = 0; i < WORLD.gates.length; i++) {
      const g = WORLD.gates[i];
      mapCtx.strokeStyle = sim.gatesPassed[i] ? '#22c55e' : sim.gatesMissed[i] ? '#64748b' : '#ea580c';
      mapCtx.lineWidth = 1.5;
      mapCtx.beginPath();
      mapCtx.arc(X(g.x), Z(g.z), 4, 0, Math.PI * 2);
      mapCtx.stroke();
    }
    // Boats, fires, pylons.
    for (const b of WORLD.boats) {
      mapCtx.fillStyle = '#38bdf8';
      mapCtx.fillRect(X(b.x) - 2, Z(b.z) - 2, 4, 4);
    }
    WORLD.fires.forEach((f, i) => {
      mapCtx.fillStyle = sim.firesOut[i] ? '#64748b' : '#ff5a1a';
      mapCtx.beginPath();
      mapCtx.arc(X(f.x), Z(f.z), 3.5, 0, Math.PI * 2);
      mapCtx.fill();
    });
    for (let i = 0; i < WORLD.pylons.length; i++) {
      const p = WORLD.pylons[i];
      mapCtx.fillStyle = sim.pylonsPassed[i] ? '#22c55e' : '#f59e0b';
      mapCtx.beginPath();
      mapCtx.arc(X(p.x), Z(p.z), 2.5, 0, Math.PI * 2);
      mapCtx.fill();
    }
    // Plane.
    mapCtx.save();
    mapCtx.translate(X(sim.pos.x), Z(sim.pos.z));
    mapCtx.rotate(Math.PI - sim.heading);
    mapCtx.fillStyle = '#ffffff';
    mapCtx.beginPath();
    mapCtx.moveTo(0, -6); mapCtx.lineTo(4, 5); mapCtx.lineTo(-4, 5);
    mapCtx.closePath();
    mapCtx.fill();
    mapCtx.restore();
  }

  function drawRadar(sim) {
    const W = radar.width, H = radar.height;
    radarCtx.fillStyle = '#0a1a12';
    radarCtx.fillRect(0, 0, W, H);
    const range = 600, sc = (W / 2) / range;
    const px = sim.pos.x, pz = sim.pos.z;
    // Storm band in range.
    radarCtx.fillStyle = 'rgba(120,220,120,0.5)';
    const z0 = Math.max(WORLD.storm.z1, pz - range), z1 = Math.min(WORLD.storm.z0, pz + range);
    if (z1 > z0) {
      radarCtx.fillRect(0, H / 2 - (z0 - pz) * sc, W, (z1 - z0) * sc);
    }
    // Precipitation speckle (deterministic shimmer from sim time).
    radarCtx.fillStyle = 'rgba(120,220,120,0.8)';
    for (let i = 0; i < 40; i++) {
      const a = (i * 137.5 + sim.t * 7) % 360;
      const r = ((i * 89.3) % range);
      const x = W / 2 + Math.sin(a) * r * sc;
      const y = H / 2 - Math.cos(a) * r * sc;
      if (Math.abs((pz - r * Math.cos(a)) - (WORLD.storm.z0 + WORLD.storm.z1) / 2) < 120) {
        radarCtx.fillRect(x, y, 1.5, 1.5);
      }
    }
    // Plane at centre.
    radarCtx.fillStyle = '#ffffff';
    radarCtx.beginPath();
    radarCtx.arc(W / 2, H / 2, 3, 0, Math.PI * 2);
    radarCtx.fill();
  }

  function drawAttitude(sim) {
    const W = att.width, H = att.height;
    attCtx.save();
    attCtx.translate(W / 2, H / 2);
    attCtx.rotate(-sim.bank);
    attCtx.translate(0, sim.pitch * 90);
    attCtx.fillStyle = '#3b82f6';
    attCtx.fillRect(-W, -H, W * 2, H);
    attCtx.fillStyle = '#8a5a2a';
    attCtx.fillRect(-W, 0, W * 2, H);
    attCtx.fillStyle = '#ffffff';
    attCtx.fillRect(-W, -1, W * 2, 2);
    attCtx.restore();
    attCtx.strokeStyle = '#ffffff';
    attCtx.lineWidth = 2;
    attCtx.beginPath();
    attCtx.moveTo(W / 2 - 14, H / 2); attCtx.lineTo(W / 2 - 4, H / 2);
    attCtx.moveTo(W / 2 + 4, H / 2); attCtx.lineTo(W / 2 + 14, H / 2);
    attCtx.stroke();
    attCtx.fillStyle = '#ffffff';
    attCtx.beginPath();
    attCtx.arc(W / 2, H / 2, 2.5, 0, Math.PI * 2);
    attCtx.fill();
  }

  let lastFeedLen = 0;
  function update(sim) {
    // Instruments.
    el('v-ias').textContent = fmt(sim.speed * 1.94);
    el('v-alt').textContent = fmt(sim.pos.y);
    el('v-hdg').textContent = fmt(((sim.heading * 180 / Math.PI) % 360 + 360) % 360, 3);
    el('v-vsi').textContent = (sim.vy >= 0 ? '+' : '') + sim.vy.toFixed(1);
    el('v-thr').textContent = `${fmt(sim.throttle * 100)}%`;
    el('v-fuel').textContent = `${fmt(sim.fuel)}%`;
    el('v-water').textContent = `${fmt(sim.tank)}%`;
    el('v-dmg').textContent = `${fmt(sim.damage)}%`;
    el('v-score').textContent = fmt(sim.score);
    el('v-combo').textContent = `x${(1 + Math.min(sim.combo, 20) * 0.1).toFixed(2)}`;
    el('v-time').textContent = `${Math.floor(sim.t / 60)}:${String(Math.floor(sim.t % 60)).padStart(2, '0')}`;
    el('v-stage').textContent = `STAGE ${sim.stage + 1}/6 ${STAGES[sim.stage]}`;
    el('v-banner').textContent = STAGE_HINT[sim.stage];
    // Bars.
    el('bar-thr').style.width = `${sim.throttle * 100}%`;
    el('bar-fuel').style.width = `${sim.fuel}%`;
    el('bar-water').style.width = `${sim.tank}%`;
    el('bar-dmg').style.width = `${sim.damage}%`;
    el('bar-fuel').className = sim.fuel < 20 ? 'bar low' : 'bar';
    // Checklist.
    const prog = [
      `${sim.airborne ? 'Airborne' : 'On runway'}`,
      `${sim.gatesPassed.filter(Boolean).length}/6`,
      `${sim.dropsDone}/2`,
      sim.sub === 'scoop' ? `Tank ${fmt(sim.tank)}%` : `Fires ${sim.firesOut.filter(Boolean).length}/2`,
      `${sim.pylonsPassed.filter(Boolean).length}/8`,
      sim.doneReason === 'landed' ? 'Landed' : sim.inStorm ? 'In the storm' : 'Land north',
    ];
    for (let i = 0; i < 6; i++) {
      const row = el(`cl-${i}`);
      const done = i < sim.stage || (sim.stage === 5 && sim.doneReason === 'landed');
      const cur = i === sim.stage && !sim.done;
      row.className = `cl-row${done ? ' done' : ''}${cur ? ' cur' : ''}`;
      row.querySelector('.cl-mark').textContent = done ? '✓' : cur ? '▶' : '·';
      row.querySelector('.cl-prog').textContent = prog[i];
    }
    // Feed.
    if (sim.feed.length !== lastFeedLen) {
      lastFeedLen = sim.feed.length;
      el('feed').innerHTML = sim.feed.slice(-3).map((m) => `<div>${m}</div>`).join('');
    }
    // Drop cue.
    el('drop-cue').style.display = dropWindow(sim) ? 'block' : 'none';
    // Storm warning.
    el('storm-warn').style.display = sim.inStorm ? 'block' : 'none';
    // End screen.
    if (sim.done) {
      const end = el('end-screen');
      end.style.display = 'block';
      el('end-title').textContent = sim.doneReason === 'landed' ? 'SORTIE COMPLETE' : sim.doneReason === 'crash' ? 'CRASHED' : 'TIME UP';
      el('end-score').textContent = `Score ${sim.score}  ·  Gates ${sim.gatesPassed.filter(Boolean).length}/6  ·  Drops ${sim.dropsDone}/2  ·  Fires ${sim.firesOut.filter(Boolean).length}/2  ·  Buoys ${sim.pylonsPassed.filter(Boolean).length}/8  ·  Landing +${sim.landingScore}`;
      el('end-hint').textContent = 'Press R to fly again';
    } else {
      el('end-screen').style.display = 'none';
    }
    drawMinimap(sim);
    drawRadar(sim);
    drawAttitude(sim);
  }

  return { update };
}
