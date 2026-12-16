/* src/voice.js — Chat vocal léger (12 kHz mono µ-law 8-bit) sur WebSocket port 443.
   Supporte les modes Coupé (0), Appuyer pour parler [V] (1) et Toujours ouvert avec détection vocale (2). */
const AlpineVoice = (() => {
  const SAMPLE_RATE = 12000;
  const CHUNK_SAMPLES = 1200; // 100 ms
  const VOL_MAP = [0.55, 1.0, 1.65];
  const VAD_THRESH = 0.011;
  const VAD_HOLD_MS = 450;
  const PTT_TAIL_MS = 150;
  const MULAW_BIAS = 0x84;
  const MULAW_CLIP = 32635;

  const MULAW_DEC = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const inv = ~i & 0xff;
    const sign = inv & 0x80;
    const exp = (inv >> 4) & 0x07;
    const mantissa = inv & 0x0f;
    let pcm = ((mantissa << 3) + MULAW_BIAS) << exp;
    pcm -= MULAW_BIAS;
    MULAW_DEC[i] = (sign !== 0 ? -pcm : pcm) / 32768;
  }

  function encodeMuLaw(f) {
    let pcm = Math.round(Math.max(-1, Math.min(1, f)) * 32767);
    const sign = (pcm >> 8) & 0x80;
    if (sign !== 0) pcm = -pcm;
    if (pcm > MULAW_CLIP) pcm = MULAW_CLIP;
    pcm += MULAW_BIAS;
    let exp = 7;
    for (let expMask = 0x4000; (pcm & expMask) === 0 && exp > 0; exp--, expMask >>= 1) {}
    const mantissa = (pcm >> (exp + 3)) & 0x0f;
    return (~(sign | (exp << 4) | mantissa)) & 0xff;
  }

  function decodeMuLaw(byteVal) {
    return MULAW_DEC[byteVal & 0xff];
  }

  function bytesToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    try {
      const bin = atob(b64);
      const n = Math.min(bin.length, 4096);
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch (_) {
      return null;
    }
  }

  const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  const supported = Boolean(AC);
  const micSupported = Boolean(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  let mode = 1; // 0: Coupé, 1: PTT [V], 2: Toujours ouvert
  let volIdx = 1;
  let sessionActive = false;
  let pttHeld = false;
  let pttTailUntil = 0;
  let pttTimer = 0;
  let vadUntil = 0;
  let talking = false;

  let cfg = { onPacket: null, onLocalTalk: null, onRemoteTalk: null, onError: null };

  // Playback state
  let playCtx = null;
  let masterGain = null;
  const peerTracks = new Map();

  // Capture state
  let capCtx = null;
  let micStream = null;
  let micSource = null;
  let capNode = null;
  let zeroGain = null;
  let micPromise = null;
  let workletUrl = '';

  // Resampler / framer ring
  const accBuf = new Float32Array(CHUNK_SAMPLES);
  const outBytes = new Uint8Array(CHUNK_SAMPLES);
  let accPos = 0;
  let rsSum = 0;
  let rsCount = 0;
  let rsPhase = 0;

  function setTalking(next) {
    if (talking === next) return;
    talking = next;
    if (cfg.onLocalTalk) cfg.onLocalTalk(next);
  }

  function configure(nextCfg = {}) {
    cfg = { ...cfg, ...nextCfg };
  }

  function ensurePlayCtx() {
    if (!supported) return null;
    if (!playCtx) {
      try {
        playCtx = new AC();
        masterGain = playCtx.createGain();
        masterGain.gain.value = mode === 0 ? 0 : (VOL_MAP[volIdx] ?? 1.0);
        masterGain.connect(playCtx.destination);
      } catch (_) {
        playCtx = null;
        masterGain = null;
        return null;
      }
    }
    if (playCtx.state === 'suspended') playCtx.resume().catch(() => {});
    return playCtx;
  }

  function unlockPlayback() {
    ensurePlayCtx();
  }

  function updateMasterGain() {
    if (!masterGain || !playCtx) return;
    const g = mode === 0 ? 0 : (VOL_MAP[volIdx] ?? 1.0);
    try {
      masterGain.gain.setTargetAtTime(g, playCtx.currentTime, 0.02);
    } catch (_) {
      masterGain.gain.value = g;
    }
  }

  function resetFramer() {
    accPos = 0;
    rsSum = 0;
    rsCount = 0;
    rsPhase = 0;
  }

  function processInputFrame(floatBuf, inRate) {
    if (!sessionActive || mode === 0) return;
    const step = SAMPLE_RATE / (inRate || 48000);
    for (let i = 0; i < floatBuf.length; i++) {
      rsSum += floatBuf[i];
      rsCount++;
      rsPhase += step;
      if (rsPhase >= 1.0) {
        rsPhase -= 1.0;
        accBuf[accPos++] = rsSum / rsCount;
        rsSum = 0;
        rsCount = 0;
        if (accPos >= CHUNK_SAMPLES) {
          accPos = 0;
          let sumSq = 0;
          for (let j = 0; j < CHUNK_SAMPLES; j++) sumSq += accBuf[j] * accBuf[j];
          const rms = Math.sqrt(sumSq / CHUNK_SAMPLES);
          const now = performance.now();

          let transmit = false;
          if (mode === 1) {
            transmit = pttHeld || now < pttTailUntil;
          } else if (mode === 2) {
            if (rms >= VAD_THRESH) vadUntil = now + VAD_HOLD_MS;
            transmit = now < vadUntil;
          }

          setTalking(transmit);
          if (transmit && cfg.onPacket) {
            for (let j = 0; j < CHUNK_SAMPLES; j++) outBytes[j] = encodeMuLaw(accBuf[j]);
            cfg.onPacket(SAMPLE_RATE, bytesToBase64(outBytes));
          }
        }
      }
    }
  }

  function stopMic() {
    clearTimeout(pttTimer);
    pttTimer = 0;
    pttHeld = false;
    pttTailUntil = 0;
    vadUntil = 0;
    setTalking(false);
    resetFramer();

    if (capNode) {
      try {
        if (capNode.port) capNode.port.onmessage = null;
        capNode.onaudioprocess = null;
        capNode.disconnect();
      } catch (_) {}
      capNode = null;
    }
    if (micSource) {
      try { micSource.disconnect(); } catch (_) {}
      micSource = null;
    }
    if (zeroGain) {
      try { zeroGain.disconnect(); } catch (_) {}
      zeroGain = null;
    }
    if (micStream) {
      try {
        for (const tr of micStream.getTracks()) tr.stop();
      } catch (_) {}
      micStream = null;
    }
    if (capCtx) {
      try { capCtx.close(); } catch (_) {}
      capCtx = null;
    }
    if (workletUrl) {
      try { URL.revokeObjectURL(workletUrl); } catch (_) {}
      workletUrl = '';
    }
  }

  async function ensureMic() {
    if (micStream && capCtx && capNode) {
      if (capCtx.state === 'suspended') capCtx.resume().catch(() => {});
      return true;
    }
    if (micPromise) return micPromise;
    if (!supported || !micSupported) {
      if (cfg.onError) cfg.onError('Microphone indisponible sur ce navigateur.');
      return false;
    }

    micPromise = (async () => {
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1
          }
        });
        if (!sessionActive || mode === 0 || (mode === 1 && !pttHeld && performance.now() > pttTailUntil + 500)) {
          // If session closed or muted before getUserMedia resolved, release immediately
          if (!sessionActive || mode === 0) {
            for (const tr of stream.getTracks()) tr.stop();
            return false;
          }
        }

        const c = new AC();
        if (c.state === 'suspended') await c.resume().catch(() => {});
        const src = c.createMediaStreamSource(stream);
        const zg = c.createGain();
        zg.gain.value = 0;
        zg.connect(c.destination);

        let node = null;
        if (c.audioWorklet && typeof AudioWorkletNode !== 'undefined' && typeof Blob !== 'undefined') {
          try {
            const code = `class AlpineVoiceProc extends AudioWorkletProcessor {
              process(inputs) {
                const ch = inputs[0] && inputs[0][0];
                if (ch && ch.length) {
                  const copy = new Float32Array(ch.length);
                  copy.set(ch);
                  this.port.postMessage(copy, [copy.buffer]);
                }
                return true;
              }
            }
            registerProcessor('alpine-voice-proc', AlpineVoiceProc);`;
            workletUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
            await c.audioWorklet.addModule(workletUrl);
            node = new AudioWorkletNode(c, 'alpine-voice-proc');
            node.port.onmessage = (ev) => processInputFrame(ev.data, c.sampleRate);
          } catch (_) {
            node = null;
          }
        }

        if (!node && typeof c.createScriptProcessor === 'function') {
          node = c.createScriptProcessor(2048, 1, 1);
          node.onaudioprocess = (ev) => processInputFrame(ev.inputBuffer.getChannelData(0), c.sampleRate);
        }

        if (!node) {
          for (const tr of stream.getTracks()) tr.stop();
          try { c.close(); } catch (_) {}
          if (cfg.onError) cfg.onError('Capture audio non supportée.');
          return false;
        }

        src.connect(node);
        node.connect(zg);

        micStream = stream;
        capCtx = c;
        micSource = src;
        capNode = node;
        zeroGain = zg;
        return true;
      } catch (err) {
        if (stream) {
          try { for (const tr of stream.getTracks()) tr.stop(); } catch (_) {}
        }
        const name = err && err.name;
        const msg = (name === 'NotAllowedError' || name === 'PermissionDeniedError')
          ? 'Accès micro refusé par le navigateur.'
          : (name === 'NotFoundError' ? 'Aucun microphone détecté.' : 'Impossible d’ouvrir le microphone.');
        if (cfg.onError) cfg.onError(msg);
        return false;
      } finally {
        micPromise = null;
      }
    })();

    return micPromise;
  }

  function setMode(nextMode) {
    const prev = mode;
    mode = nextMode === 0 || nextMode === 2 ? nextMode : 1;
    updateMasterGain();
    if (mode === 0) {
      stopMic();
    } else if (mode === 1) {
      if (prev === 2 && !pttHeld) stopMic();
    } else if (mode === 2) {
      if (sessionActive) ensureMic();
    }
  }

  function setVolume(idx) {
    volIdx = idx === 0 || idx === 2 ? idx : 1;
    updateMasterGain();
  }

  function setSessionActive(active) {
    sessionActive = !!active;
    if (!sessionActive) {
      stopMic();
      peerTracks.clear();
    } else if (mode === 2) {
      ensureMic();
    }
  }

  function setPTT(held) {
    if (!sessionActive || mode !== 1) return;
    clearTimeout(pttTimer);
    pttTimer = 0;
    if (held) {
      pttHeld = true;
      setTalking(true);
      ensureMic();
    } else {
      pttHeld = false;
      pttTailUntil = performance.now() + PTT_TAIL_MS;
      pttTimer = setTimeout(() => {
        if (!pttHeld) setTalking(false);
      }, PTT_TAIL_MS + 15);
    }
  }

  function playPacket(peerId, sampleRate, b64) {
    if (!sessionActive || mode === 0 || !supported) return;
    const bytes = base64ToBytes(b64);
    if (!bytes || bytes.length < 16) return;
    if (cfg.onRemoteTalk) cfg.onRemoteTalk(peerId);
    const ctx = ensurePlayCtx();
    if (!ctx || !masterGain) return;

    const rate = sampleRate === 8000 || sampleRate === 12000 || sampleRate === 16000 ? sampleRate : SAMPLE_RATE;
    const n = bytes.length;
    const buf = ctx.createBuffer(1, n, rate);
    const ch = buf.getChannelData(0);
    const fade = Math.min(48, (n >> 2));
    for (let i = 0; i < n; i++) {
      let s = MULAW_DEC[bytes[i]];
      if (i < fade) s *= i / fade;
      else if (i >= n - fade) s *= (n - 1 - i) / fade;
      ch[i] = s;
    }

    let tr = peerTracks.get(peerId);
    if (!tr) {
      tr = { nextTime: 0 };
      peerTracks.set(peerId, tr);
    }

    const now = ctx.currentTime;
    if (tr.nextTime < now + 0.01 || tr.nextTime > now + 0.35) {
      tr.nextTime = now + 0.04;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(masterGain);
    src.start(tr.nextTime);
    tr.nextTime += buf.duration;
  }

  function removePeer(peerId) {
    peerTracks.delete(peerId);
  }

  return {
    supported,
    micSupported,
    configure,
    setMode,
    setVolume,
    setSessionActive,
    setPTT,
    unlockPlayback,
    playPacket,
    removePeer,
    encodeMuLaw,
    decodeMuLaw,
    getState: () => ({ mode, micOpen: Boolean(micStream), talking, pttHeld, sessionActive })
  };
})();
