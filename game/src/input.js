// Keyboard + mouse input. Keys never get lost: keyup always clears its key.
// Mouse position adds a gentle pitch/roll trim on top of the keys.
export function createInput() {
  const keys = {};
  let mouseX = 0, mouseY = 0; // -1..1 from screen centre
  let mouseActive = false;

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    keys[e.code] = true;
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => {
    for (const k of Object.keys(keys)) keys[k] = false;
  });
  window.addEventListener('mousemove', (e) => {
    mouseX = (e.clientX / window.innerWidth) * 2 - 1;
    mouseY = (e.clientY / window.innerHeight) * 2 - 1;
    mouseActive = true;
  });

  return {
    read() {
      let pitch = 0, roll = 0;
      if (keys.ArrowUp) pitch += 1;
      if (keys.ArrowDown) pitch -= 1;
      if (keys.ArrowLeft) roll -= 1;
      if (keys.ArrowRight) roll += 1;
      if (mouseActive) {
        pitch += -mouseY * 0.45;
        roll += mouseX * 0.45;
      }
      return {
        pitch: Math.max(-1, Math.min(1, pitch)),
        roll: Math.max(-1, Math.min(1, roll)),
        up: !!keys.KeyW,
        down: !!keys.KeyS,
        brake: !!keys.Space,
        drop: !!keys.KeyX,
        cam: !!keys.KeyC,
        pause: !!keys.KeyP,
        restart: !!keys.KeyR,
        mute: !!keys.KeyM,
      };
    },
    // Edge-triggered one-shot keys, consumed once per press.
    consume(code) {
      const v = !!keys[code];
      if (v) keys[code] = false;
      return v;
    },
    keys,
  };
}
