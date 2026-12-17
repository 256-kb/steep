/* src/audio.js — Soft, natural procedural Web Audio powder snow & alpine wind soundscape */
const AlpineAudio = (() => {
  let ctx = null;
  let master = null;
  let powderGain = null;
  let powderFilter = null;
  let windGain = null;
  let windFilter = null;
  let noiseBuf = null;
  let muted = false;
  let ready = false;

  function init() {
    if (ready) {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.36;
      master.connect(ctx.destination);

      const sr = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, sr * 2, sr);
      const d = noiseBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.025;
        b1 = 0.985 * b1 + w * 0.028;
        b2 = 0.945 * b2 + w * 0.042;
        d[i] = (b0 + b1 + b2 + w * 0.10) * 0.42;
      }

      // Soft silky powder glide sound (bandpass/lowpass warm snow rush)
      const pSrc = ctx.createBufferSource();
      pSrc.buffer = noiseBuf;
      pSrc.loop = true;
      powderFilter = ctx.createBiquadFilter();
      powderFilter.type = 'lowpass';
      powderFilter.frequency.value = 620;
      powderFilter.Q.value = 0.7;
      powderGain = ctx.createGain();
      powderGain.gain.value = 0;
      pSrc.connect(powderFilter);
      powderFilter.connect(powderGain);
      powderGain.connect(master);
      pSrc.start();

      // Gentle alpine wind
      const wSrc = ctx.createBufferSource();
      wSrc.buffer = noiseBuf;
      wSrc.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 280;
      windFilter.Q.value = 1.1;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      wSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      wSrc.start();

      ready = true;
    } catch (_) {
      ready = false;
    }
  }

  function update(speedKmh, grounded, carveAbs, brake, snowSink) {
    if (!ready || !ctx || muted) return;
    const now = ctx.currentTime;
    const st = AlpineMath.clamp(speedKmh / 115, 0, 1.2);
    const sinkBoost = AlpineMath.clamp(snowSink * 2.4, 0.2, 1.0);

    const pLevel = grounded && speedKmh > 3
      ? AlpineMath.clamp((0.06 + st * 0.30 + carveAbs * 0.25 + brake * 0.36) * (0.65 + 0.35 * sinkBoost), 0, 0.65)
      : 0;
    const pFreq = 440 + st * 780 + carveAbs * 520 + brake * 380;
    powderGain.gain.setTargetAtTime(pLevel, now, 0.05);
    powderFilter.frequency.setTargetAtTime(pFreq, now, 0.06);

    const wLevel = AlpineMath.clamp(Math.pow(st, 1.3) * 0.28 * (grounded ? 1.0 : 1.35), 0, 0.45);
    windGain.gain.setTargetAtTime(wLevel, now, 0.09);
    windFilter.frequency.setTargetAtTime(220 + st * 620, now, 0.09);
  }

  function playPowderThump(intensity = 0.5) {
    if (!ready || !ctx || muted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(520 + intensity * 400, now);
    f.frequency.exponentialRampToValueAtTime(180, now + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(AlpineMath.clamp(intensity * 0.38, 0.08, 0.45), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(now);
    src.stop(now + 0.3);
  }

  function tone(freq, dur, vol, delay = 0) {
    if (!ready || !ctx || muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function playCheckpoint() { tone(587.3, 0.14, 0.16, 0); tone(880.0, 0.22, 0.14, 0.08); }
  function playTrick() { tone(659.3, 0.12, 0.13, 0); tone(987.8, 0.18, 0.11, 0.06); }
  function playRail() { tone(330, 0.09, 0.12, 0); tone(495, 0.12, 0.09, 0.03); }
  function playLevelUp() {
    tone(523.25, 0.14, 0.14, 0);
    tone(659.25, 0.14, 0.14, 0.08);
    tone(783.99, 0.16, 0.14, 0.16);
    tone(1046.5, 0.28, 0.16, 0.24);
  }

  function playTick(pitch = 1.0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(720 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(220 * pitch, t + 0.028);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.11, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.04);
  }

  function setMuted(v) {
    muted = !!v;
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.36, ctx.currentTime, 0.04);
    return muted;
  }

  function isMuted() { return muted; }

  return { init, update, playPowderThump, playCheckpoint, playTrick, playRail, playLevelUp, playTick, setMuted, isMuted };
})();
