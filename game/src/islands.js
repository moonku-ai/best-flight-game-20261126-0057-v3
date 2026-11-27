// Archipelago world: terrain from the sim's own height function, volcano,
// villages with dawn lights, runways, gates, boats, buoys, sea stacks.
// All geometry is procedural (no external assets).
import * as THREE from 'three';
import { WORLD, terrainHeight } from './sim.js';
import { mulberry32 } from './rng.js';

function terrainColor(h, slope) {
  const c = new THREE.Color();
  if (h < 2.5) c.setHex(0xc2a878); // sand
  else if (h < 30) c.setHex(0x4a7a3f); // grass
  else if (h < 70) c.setHex(0x3d6b38); // deep green
  else if (h < 105) c.setHex(0x5a5148); // rock
  else c.setHex(0x3a3230); // volcanic rock
  if (slope > 0.55 && h > 20) c.lerp(new THREE.Color(0x4a423c), 0.6);
  return c;
}

function buildTerrain() {
  const size = 4400, seg = 150;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    // Slope from neighbours.
    const hx = terrainHeight(x + 8, z) - terrainHeight(x - 8, z);
    const hz = terrainHeight(x, z + 8) - terrainHeight(x, z - 8);
    const slope = Math.min(1, Math.hypot(hx, hz) / 16);
    terrainColor(h, slope).toArray(colors, i * 3);
    // Crater glow tint near the volcano top.
    const dc = Math.hypot(x - 150, z + 500);
    if (dc < 60 && h > 100) {
      c.setHex(0x8a2a12);
      colors[i * 3] = colors[i * 3] * 0.5 + c.r * 0.5;
      colors[i * 3 + 1] = colors[i * 3 + 1] * 0.5 + c.g * 0.5;
      colors[i * 3 + 2] = colors[i * 3 + 2] * 0.5 + c.b * 0.5;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  return new THREE.Mesh(geo, mat);
}

function buildRunway(strip, name) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(strip.width, 1.2, strip.len),
    new THREE.MeshStandardMaterial({ color: 0x2e3138, roughness: 0.9 }),
  );
  base.position.set(strip.x, strip.y + 0.4, strip.z);
  g.add(base);
  // Centreline dashes.
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf5f0dc });
  for (let dz = -strip.len / 2 + 15; dz < strip.len / 2 - 10; dz += 30) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 14), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(strip.x, strip.y + 1.05, strip.z + dz);
    g.add(dash);
  }
  // Edge lights.
  const lightGeo = new THREE.SphereGeometry(0.7, 8, 6);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffc861 });
  for (let dz = -strip.len / 2 + 5; dz <= strip.len / 2 - 5; dz += 22) {
    for (const sx of [-1, 1]) {
      const l = new THREE.Mesh(lightGeo, lightMat);
      l.position.set(strip.x + sx * (strip.width / 2 + 1.5), strip.y + 1.2, strip.z + dz);
      g.add(l);
    }
  }
  // Windsock.
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.25, 9, 6),
    new THREE.MeshStandardMaterial({ color: 0xd8d8d8 }),
  );
  pole.position.set(strip.x + strip.width / 2 + 8, strip.y + 4.5, strip.z + strip.len / 2 - 12);
  g.add(pole);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 4.5, 8),
    new THREE.MeshStandardMaterial({ color: 0xea580c, emissive: 0x531a00 }),
  );
  sock.rotation.z = Math.PI / 2;
  sock.position.set(strip.x + strip.width / 2 + 6, strip.y + 8.6, strip.z + strip.len / 2 - 12);
  g.add(sock);
  g.userData.sock = sock;
  return g;
}

function buildVillage(cx, cz, count, seed) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9a4a2a, roughness: 0.9 });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = 30 + rng() * 90;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const h = terrainHeight(x, z);
    if (h < 3) continue;
    const w = 5 + rng() * 5, d = 5 + rng() * 5, hh = 3.5 + rng() * 3;
    const house = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), wallMat);
    house.position.set(x, h + hh / 2, z);
    house.rotation.y = rng() * Math.PI;
    g.add(house);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.75, 2.5, 4), roofMat);
    roof.position.set(x, h + hh + 1.2, z);
    roof.rotation.y = Math.PI / 4 + house.rotation.y;
    g.add(roof);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.0), winMat);
    win.position.set(x, h + hh * 0.55, z + d / 2 + 0.06);
    win.rotation.y = house.rotation.y;
    g.add(win);
  }
  return g;
}

function buildPalms(count, seed) {
  const rng = mulberry32(seed);
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.55, 7, 5);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 1 });
  const leafGeo = new THREE.ConeGeometry(3.2, 4.5, 6);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b2f, roughness: 0.9 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, count);
  const dummy = new THREE.Object3D();
  let placed = 0, guard = 0;
  while (placed < count && guard++ < count * 40) {
    const x = (rng() - 0.5) * 3600, z = 1900 - rng() * 3800;
    const h = terrainHeight(x, z);
    if (h < 3 || h > 45) continue;
    // Keep the strips and the lagoon clear.
    if (Math.abs(x) < 45 && Math.abs(z - 1750) < 140) continue;
    if (Math.abs(x) < 45 && Math.abs(z + 1750) < 140) continue;
    dummy.position.set(x, h + 3.5, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    dummy.position.y = h + 8.5;
    dummy.updateMatrix();
    leaves.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  trunks.count = placed;
  leaves.count = placed;
  return [trunks, leaves];
}

function buildGates() {
  const g = new THREE.Group();
  const geo = new THREE.TorusGeometry(13, 1.1, 10, 40);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xea580c, emissive: 0xea580c, emissiveIntensity: 1.6, roughness: 0.4,
  });
  const rings = [];
  for (const gate of WORLD.gates) {
    const ring = new THREE.Mesh(geo, mat);
    ring.position.set(gate.x, gate.y, gate.z);
    ring.rotation.y = 0; // ring plane faces north-south (torus lies in XY by default)
    g.add(ring);
    rings.push(ring);
  }
  return { group: g, rings };
}

function buildBoats() {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c0, roughness: 0.7 });
  const cabMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.7 });
  const boats = [];
  for (const b of WORLD.boats) {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(10, 2.2, 4), hullMat);
    hull.position.y = 0.8;
    boat.add(hull);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.2, 3), cabMat);
    cab.position.set(-1, 2.8, 0);
    boat.add(cab);
    boat.position.set(b.x, 0, b.z);
    g.add(boat);
    boats.push(boat);
  }
  return { group: g, boats };
}

function buildBuoys() {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(2.2, 10, 8);
  const mat = new THREE.MeshStandardMaterial({ color: 0xea580c, emissive: 0x7a2a00, emissiveIntensity: 0.8, roughness: 0.5 });
  const buoys = [];
  for (const p of WORLD.pylons) {
    const b = new THREE.Mesh(geo, mat);
    b.position.set(p.x, 1.2, p.z);
    g.add(b);
    buoys.push(b);
  }
  return { group: g, buoys };
}

function buildStacks() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a423c, roughness: 1 });
  for (const isl of WORLD.islands) {
    if (isl.h < 44 || isl.h > 53) continue;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(isl.r * 0.9, isl.h + 6, 8), mat);
    cone.position.set(isl.x, (isl.h + 6) / 2 - 2, isl.z);
    g.add(cone);
  }
  return g;
}

function buildFires() {
  const g = new THREE.Group();
  const flames = [];
  for (const f of WORLD.fires) {
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(14, 26, 8),
      new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85 }),
    );
    flame.position.set(f.x, f.y + 10, f.z);
    g.add(flame);
    flames.push(flame);
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(10, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffc861, transparent: true, opacity: 0.5 }),
    );
    glow.position.set(f.x, f.y + 4, f.z);
    g.add(glow);
  }
  return { group: g, flames };
}

function buildLagoonMarker() {
  const g = new THREE.Group();
  const L = WORLD.lagoon;
  const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 });
  const w = L.x1 - L.x0, d = L.z1 - L.z0;
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  frame.rotation.x = -Math.PI / 2;
  frame.position.set((L.x0 + L.x1) / 2, 0.6, (L.z0 + L.z1) / 2);
  g.add(frame);
  return g;
}

export function createWorld(scene) {
  const group = new THREE.Group();
  scene.add(group);
  group.add(buildTerrain());
  group.add(buildRunway(WORLD.southStrip, 'south'));
  group.add(buildRunway(WORLD.northStrip, 'north'));
  group.add(buildVillage(60, 1620, 26, 11));
  group.add(buildVillage(-40, -1620, 22, 12));
  group.add(buildVillage(330, 260, 18, 13));
  const [trunks, leaves] = buildPalms(220, 21);
  group.add(trunks, leaves);
  const gates = buildGates();
  group.add(gates.group);
  const boats = buildBoats();
  group.add(boats.group);
  const buoys = buildBuoys();
  group.add(buoys.group);
  group.add(buildStacks());
  const fires = buildFires();
  group.add(fires.group);
  group.add(buildLagoonMarker());

  // Lighting: low dawn sun + cool ambient + warm fill from the south so
  // the plane stays readable while flying north.
  const sun = new THREE.DirectionalLight(0xffb27a, 1.9);
  sun.position.set(900, 320, -3600);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffd9a0, 0.6);
  fill.position.set(0, 500, 3000);
  scene.add(fill);
  scene.add(new THREE.AmbientLight(0x4a5580, 1.0));
  const hemi = new THREE.HemisphereLight(0x8a7ab0, 0x1a2a3a, 0.7);
  scene.add(hemi);

  scene.fog = new THREE.FogExp2(0x6a5a7a, 0.00028);

  return {
    group,
    update(sim, t) {
      // Gate pulse.
      gates.rings.forEach((ring, i) => {
        const done = sim.gatesPassed[i];
        const s = done ? 0.9 : 1 + 0.08 * Math.sin(t * 3 + i);
        ring.scale.set(s, s, s);
        ring.material = ring.material; // shared; colour set by state below
      });
      // Boats bob.
      boats.boats.forEach((b, i) => {
        b.position.y = Math.sin(t * 0.9 + i * 2.1) * 0.35;
        b.rotation.z = Math.sin(t * 0.7 + i) * 0.03;
      });
      // Buoys bob.
      buoys.buoys.forEach((b, i) => {
        b.position.y = 1.2 + Math.sin(t * 1.1 + i * 1.7) * 0.3;
      });
      // Fire flicker; hide extinguished fires.
      fires.flames.forEach((fl, i) => {
        const out = sim.firesOut[i];
        fl.visible = !out;
        if (!out) {
          const s = 1 + 0.18 * Math.sin(t * 11 + i * 3);
          fl.scale.set(s, 1 + 0.25 * Math.sin(t * 9 + i), s);
        }
      });
    },
    setGateState(passed, missed) {
      gates.rings.forEach((ring, i) => {
        if (passed[i]) ring.material = gatesDoneMat;
        else if (missed[i]) ring.material = gatesMissedMat;
      });
    },
  };
}

const gatesDoneMat = new THREE.MeshStandardMaterial({
  color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.9, roughness: 0.4,
});
const gatesMissedMat = new THREE.MeshStandardMaterial({
  color: 0x64748b, emissive: 0x1e293b, emissiveIntensity: 0.4, roughness: 0.6,
});
