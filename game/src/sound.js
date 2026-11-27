// Audio: WebAudio synth for engine + wind, earshot one-shots for events.
// Starts on the first user gesture (browser autoplay policy).
const FILES = ['gate', 'splash', 'drop', 'thud', 'alarm', 'win'];

export function createSound() {
  let ctx = null, master = null, engOsc = null, engOsc2 = null, engGain = null, engFilter = null;
  let windSrc = null, windGain = null, windFilter = null;
  const buffers = {};
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass.
    engOsc = ctx.createOscillator();
    engOsc.type = 'sawtooth';
    engOsc.frequency.value = 55;
    engOsc2 = ctx.createOscillator();
    engOsc2.type = 'sawtooth';
    engOsc2.frequency.value = 82;
    engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 420;
    engGain = ctx.createGain();
    engGain.gain.value = 0;
    engOsc.connect(engFilter);
    engOsc2.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);
    engOsc.start();
    engOsc2.start();
    // Wind: looped noise buffer through a bandpass.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    windSrc = ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();
    // Preload the earshot one-shots.
    for (const name of FILES) {
      fetch(`sounds/${name}.ogg`).then((r) => r.arrayBuffer())
        .then((ab) => ctx.decodeAudioData(ab))
        .then((b) => { buffers[name] = b; })
        .catch(() => {});
    }
    started = true;
  }

  return {
    ensure,
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.6;
    },
    isMuted() { return muted; },
    engine(throttle, speed) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engOsc.frequency.setTargetAtTime(42 + throttle * 55 + speed * 0.5, t, 0.1);
      engOsc2.frequency.setTargetAtTime(63 + throttle * 80 + speed * 0.7, t, 0.1);
      engGain.gain.setTargetAtTime(0.05 + throttle * 0.10, t, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.22, speed * 0.004), t, 0.1);
      windFilter.frequency.setTargetAtTime(400 + speed * 18, t, 0.1);
    },
    play(name) {
      if (!ctx || !buffers[name]) return;
      const src = ctx.createBufferSource();
      src.buffer = buffers[name];
      src.connect(master);
      src.start();
    },
    isStarted() { return started; },
  };
}
