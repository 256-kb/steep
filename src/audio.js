/* src/audio.js — 100% procedural Web Audio API soundscape (ski carve, powder rush, alpine wind, impacts, chimes) */
const AlpineAudio = (() => {
  let ctx = null;
  let masterGain = null;
  let skiGain = null;
  let skiFilter = null;
  let windGain = null;
  let windFilter = null;
  let noiseBuf = null;
  let muted = false;
  let initialized = false;

  function init() {
    if (initialized) {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.42;
      masterGain.connect(ctx.destination);

      // Generate 2-second pink-ish noise buffer
      const sr = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, sr * 2, sr);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.16) * 0.42;
      }

      // Ski snow carving loop
      const skiSrc = ctx.createBufferSource();
      skiSrc.buffer = noiseBuf;
      skiSrc.loop = true;
      skiFilter = ctx.createBiquadFilter();
      skiFilter.type = 'bandpass';
      skiFilter.frequency.value = 850;
      skiFilter.Q.value = 0.85;
      skiGain = ctx.createGain();
      skiGain.gain.value = 0;
      skiSrc.connect(skiFilter);
      skiFilter.connect(skiGain);
      skiGain.connect(masterGain);
      skiSrc.start();

      // Alpine wind rush loop
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 340;
      windFilter.Q.value = 1.4;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(masterGain);
      windSrc.start();

      initialized = true;
    } catch (_) {
      initialized = false;
    }
  }

  function update(speedKmh, grounded, carveAbs, brake) {
    if (!initialized || !ctx || muted) return;
    const now = ctx.currentTime;
    const speedT = AlpineMath.clamp(speedKmh / 120, 0, 1.2);

    // Silence ski hiss cleanly when airborne!
    const skiLevel = grounded
      ? AlpineMath.clamp((0.08 + speedT * 0.34 + carveAbs * 0.28 + brake * 0.42) * (speedKmh > 4 ? 1 : 0), 0, 0.72)
      : 0;
    const targetSkiFreq = 580 + speedT * 1100 + carveAbs * 850 + brake * 600;
    skiGain.gain.setTargetAtTime(skiLevel, now, 0.04);
    skiFilter.frequency.setTargetAtTime(targetSkiFreq, now, 0.05);

    // Wind rises smoothly with speed and even stronger in big air
    const airBoost = grounded ? 1.0 : 1.35;
    const windLevel = AlpineMath.clamp(Math.pow(speedT, 1.35) * 0.32 * airBoost, 0, 0.52);
    windGain.gain.setTargetAtTime(windLevel, now, 0.08);
    windFilter.frequency.setTargetAtTime(240 + speedT * 780, now, 0.08);
  }

  function playImpact(intensity = 0.5) {
    if (!initialized || !ctx || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 + intensity * 45, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    gain.gain.setValueAtTime(AlpineMath.clamp(intensity * 0.45, 0.08, 0.55), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.25);

    // Powder burst
    const puff = ctx.createBufferSource();
    puff.buffer = noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 1100;
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(AlpineMath.clamp(intensity * 0.35, 0.05, 0.4), now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    puff.connect(filt);
    filt.connect(pg);
    pg.connect(masterGain);
    puff.start(now);
    puff.stop(now + 0.3);
  }

  function playChime(pitchMul = 1.0) {
    if (!initialized || !ctx || muted) return;
    const now = ctx.currentTime;
    const freqs = [523.25 * pitchMul, 659.25 * pitchMul, 783.99 * pitchMul];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      g.gain.setValueAtTime(0.11, now + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.28);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.3);
    });
  }

  function setMuted(val) {
    muted = !!val;
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, ctx.currentTime, 0.04);
    }
    return muted;
  }

  function isMuted() { return muted; }
  function isReady() { return initialized; }

  return { init, update, playImpact, playChime, setMuted, isMuted, isReady };
})();
