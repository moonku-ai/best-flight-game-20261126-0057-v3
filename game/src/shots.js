// ?shot= poses: deterministic moments of a full autopilot sortie, for
// screenshots. Each pose advances a fresh sim with the autopilot until its
// moment, then the page renders one frozen frame.
import { createSim, stepSim, autopilot } from './sim.js';

const DT = 1 / 60;

function advanceUntil(sim, cond, maxSeconds = 400) {
  const steps = Math.floor(maxSeconds / DT);
  for (let i = 0; i < steps; i++) {
    if (sim.done || cond(sim)) return sim;
    stepSim(sim, autopilot(sim, DT), DT);
  }
  return sim;
}

export const SHOTS = {
  // On the south runway, engine running, ready to roll.
  start(sim) {
    sim.throttle = 0.6;
    return sim;
  },
  // Mid gate run: two rings down, canyon of islands ahead.
  play(sim) {
    return advanceUntil(sim, (s) => s.gatesPassed.filter(Boolean).length >= 2);
  },
  // Supply drop: first crate away, falling toward the boat.
  drop(sim) {
    return advanceUntil(sim, (s) => s.dropsDone >= 1 || (s.crates.length > 0));
  },
  // Fire fight: water away over the volcano crater.
  fire(sim) {
    return advanceUntil(sim, (s) => s.waters.length > 0 || s.firesOut.some(Boolean));
  },
  // In the squall band, rain and murk, strip lights ahead.
  storm(sim) {
    return advanceUntil(sim, (s) => s.inStorm);
  },
  // Final approach to the north strip at dawn.
  end(sim) {
    return advanceUntil(sim, (s) => s.stage === 5 && s.pos.z < -1650);
  },
};

export function applyShot(name, seed = 7) {
  const sim = createSim(seed);
  const fn = SHOTS[name] || SHOTS.play;
  return fn(sim);
}
