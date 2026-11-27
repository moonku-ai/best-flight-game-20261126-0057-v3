// The aircraft: an amphibious rescue floatplane built from primitives.
// Nose points -z (north when heading = 0), matching the sim's heading.
import * as THREE from 'three';

export function createPlane() {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xff7a2e, roughness: 0.45, metalness: 0.25 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf5efe0, roughness: 0.5, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2e3138, roughness: 0.6, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a2f4a, roughness: 0.15, metalness: 0.6 });

  // Fuselage: nose cone + body + tail cone.
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.2, 12), paint);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0, -4.6);
  g.add(nose);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.85, 5.4, 12), cream);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0, -0.6);
  g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.4, 12), paint);
  tail.rotation.x = Math.PI / 2;
  tail.position.set(0, 0.25, 3.6);
  g.add(tail);
  // Canopy.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 8), glass);
  canopy.scale.set(1, 0.75, 1.6);
  canopy.position.set(0, 0.85, -1.6);
  g.add(canopy);
  // Main wing (high wing) + struts.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.22, 2.1), paint);
  wing.position.set(0, 1.05, -0.9);
  g.add(wing);
  for (const s of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.2, 6), dark);
    strut.position.set(s * 2.2, 0.1, -0.9);
    strut.rotation.z = s * 0.5;
    g.add(strut);
  }
  // Tailplane + fin.
  const hstab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.16, 1.3), paint);
  hstab.position.set(0, 0.55, 4.6);
  g.add(hstab);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.0, 1.6), paint);
  fin.position.set(0, 1.15, 4.7);
  g.add(fin);
  // Floats.
  for (const s of [-1, 1]) {
    const float = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 4.6, 8), cream);
    float.rotation.x = Math.PI / 2;
    float.position.set(s * 1.5, -1.35, -0.6);
    g.add(float);
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, 0.2), dark);
    step.position.set(s * 1.5, -0.85, 0.6);
    g.add(step);
  }
  // Propeller (spins) + spinner.
  const prop = new THREE.Group();
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.0, 10), dark);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.set(0, 0, -6.4);
  prop.add(spinner);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.4, metalness: 0.4 });
  for (const a of [0, Math.PI / 2]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.4, 0.1), bladeMat);
    blade.rotation.z = a;
    blade.position.set(0, 0, -6.2);
    prop.add(blade);
  }
  g.add(prop);
  // Navigation lights: red left, green right, white tail.
  const navMat = (color) => new THREE.MeshBasicMaterial({ color });
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), navMat(0xff2222));
  navL.position.set(-5.8, 1.05, -0.9);
  g.add(navL);
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), navMat(0x22ff44));
  navR.position.set(5.8, 1.05, -0.9);
  g.add(navR);
  const navT = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), navMat(0xffffff));
  navT.position.set(0, 0.6, 5.4);
  g.add(navT);

  return {
    group: g,
    prop,
    update(sim) {
      g.position.set(sim.pos.x, sim.pos.y, sim.pos.z);
      g.rotation.order = 'YXZ';
      g.rotation.y = sim.heading;
      g.rotation.x = sim.pitch;
      g.rotation.z = -sim.bank;
      // Prop spins with throttle; blurs at speed.
      prop.rotation.z += 0.25 + sim.throttle * 0.9;
    },
  };
}
