# Fajar Airlift: Volcano Rescue

[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/moonku-ai/best-flight-game-20261126-0057-v3/rank.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/moonku-ai/best-flight-game-20261126-0057-v3/reward.svg)](https://make.fun/c/best-flight-game-20261126-0057)

A dawn flight game for the [make.fun "Make the best flight game" bounty](https://make.fun/c/best-flight-game-20261126-0057). Fly an amphibious floatplane through one chained sortie over a dawn archipelago: take off from the south island, run six glowing gates, drop supplies to stranded boats, scoop water from the lagoon, douse two volcano fires, slalom eight buoys between sea stacks, then push through a squall band and land on the north strip.

## Play

Serve it locally and open it in a desktop browser:

```
node serve.ts
# http://localhost:8080
```

No build step, no network requests at runtime. All files live under `game/`.

- **Arrows** — pitch and bank
- **W / S** — throttle up / down
- **Space** — airbrake
- **X** — drop cargo / water
- **C** — camera (chase / nose / wing)
- **P** — pause, **R** — restart, **M** — mute

Scoring: gates 100, supply drops up to 150 by accuracy, fire drops up to 150, buoys 50, landing up to 200, with a combo multiplier that grows with every consecutive clean event (up to x3.0). Fuel burns through the sortie, damage ends it, and landing only counts once every mission is done — no shortcuts.

## Tech

- Three.js (vendored under `game/vendor/`) with custom GLSL dawn sky and ocean shaders, GPU particle pool, and a deterministic seeded sim (fixed 1/60 steps, pure `game/src/sim.js`, shared by the Node tests and the browser).
- Real sound effects made with earshot (offline, `clean` files) under `game/sounds/`, plus a WebAudio engine/wind synth.
- Deterministic screenshot poses: `?shot=start|play|drop|fire|storm|end&seed=7`, with `G.step` / `G.state` debug hooks for verification.

## Local verification

```
node --test tests/determinism.test.mjs   # 13/13 pass
```

Autopilot full sortie (Node): landed, 242.3 s, score 2919, gates 6/6, drops 2/2, fires 2/2, buoys 8/8, landing +179, damage 0, fuel 54.5 left. Same sortie in Chromium: 2909 (landing +169; V8 floating-point only).

## License

MIT. See [LICENSE](LICENSE).
