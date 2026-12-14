/* src/game.js — Main WebGL2 rendering loop, cameras, shadow map, ski tracks, particles, HUD, and Chromebook FPS governor */
const AlpineGame = (() => {
  const WEATHERS = [
    {
      name: 'Soleil',
      zenith: [0.14, 0.40, 0.78],
      horizon: [0.74, 0.87, 0.99],
      sunCol: [1.18, 1.12, 1.00],
      skyAmb: [0.42, 0.60, 0.85],
      groundAmb: [0.28, 0.35, 0.46],
      fogCol: [0.74, 0.86, 0.98],
      sunDir: [0.66, 0.58, -0.36],
      fogDensity: 0.00125,
      night: 0.0,
      blizzard: 0.0,
      headlamp: 0.0
    },
    {
      name: 'Heure Dorée',
      zenith: [0.16, 0.24, 0.48],
      horizon: [0.96, 0.62, 0.39],
      sunCol: [1.26, 0.68, 0.34],
      skyAmb: [0.36, 0.36, 0.54],
      groundAmb: [0.25, 0.20, 0.24],
      fogCol: [0.88, 0.60, 0.42],
      sunDir: [-0.76, 0.23, -0.45],
      fogDensity: 0.00165,
      night: 0.14,
      blizzard: 0.0,
      headlamp: 0.0
    },
    {
      name: 'Blizzard',
      zenith: [0.36, 0.43, 0.52],
      horizon: [0.78, 0.82, 0.87],
      sunCol: [0.54, 0.58, 0.65],
      skyAmb: [0.52, 0.58, 0.66],
      groundAmb: [0.42, 0.46, 0.52],
      fogCol: [0.78, 0.82, 0.87],
      sunDir: [0.22, 0.82, 0.25],
      fogDensity: 0.0062,
      night: 0.0,
      blizzard: 1.0,
      headlamp: 0.0
    },
    {
      name: 'Aurore',
      zenith: [0.025, 0.055, 0.135],
      horizon: [0.075, 0.175, 0.27],
      sunCol: [0.30, 0.44, 0.64],
      skyAmb: [0.12, 0.22, 0.34],
      groundAmb: [0.08, 0.11, 0.17],
      fogCol: [0.07, 0.15, 0.24],
      sunDir: [0.42, 0.56, -0.52],
      fogDensity: 0.0019,
      night: 1.0,
      blizzard: 0.0,
      headlamp: 1.0
    }
  ];

  const QUALITIES = [
    { name: 'Éco Chromebook', maxDpr: 1.0, shadowSize: 512,  shadowTaps: 1, drawDist: 480, maxParticles: 240, ambientCount: 70 },
    { name: 'Équilibré',      maxDpr: 1.35, shadowSize: 1024, shadowTaps: 4, drawDist: 680, maxParticles: 440, ambientCount: 140 },
    { name: 'Ultra Alpin',    maxDpr: 1.9,  shadowSize: 2048, shadowTaps: 9, drawDist: 920, maxParticles: 680, ambientCount: 250 }
  ];

  const STORAGE_KEY = 'alpine_steep_3d_records_v1';

  function loadRecords() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveRecords(rec) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
    } catch (_) {}
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const d = Math.floor((sec * 10) % 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
  }

  function computeMedal(zone, state) {
    if (zone.mode === 'chrono') {
      if (state.gatesPassed < 12) return { tier: '', label: 'Hors Slalom' };
      const t = state.runTime;
      if (t <= zone.medals[2]) return { tier: 'gold', label: 'Or' };
      if (t <= zone.medals[1]) return { tier: 'silver', label: 'Argent' };
      if (t <= zone.medals[0]) return { tier: 'bronze', label: 'Bronze' };
      return { tier: '', label: 'Terminé' };
    } else {
      const s = state.score;
      if (s >= zone.medals[2]) return { tier: 'gold', label: 'Or' };
      if (s >= zone.medals[1]) return { tier: 'silver', label: 'Argent' };
      if (s >= zone.medals[0]) return { tier: 'bronze', label: 'Bronze' };
      return { tier: '', label: 'Terminé' };
    }
  }

  function boot() {
    const canvas = document.getElementById('gl-canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });

    if (!gl) {
      document.body.innerHTML = '<div style="padding:40px;color:#fff;font-family:sans-serif"><h2>WebGL2 non supporté</h2><p>Votre navigateur ou appareil ne prend pas en charge WebGL2.</p></div>';
      return;
    }

    // GPU Badge & Chromebook auto-hint
    const gpuBadge = document.getElementById('gpu-badge');
    let gpuText = 'WebGL2 GPU Actif';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const rend = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '';
        if (/SwiftShader/i.test(rend)) {
          gpuText = 'WebGL2 • SwiftShader';
        } else {
          const clean = rend
            .replace(/^ANGLE \(/, '')
            .replace(/,.*$/, '')
            .replace(/\(0x[0-9a-f]+\)/gi, '')
            .replace(/[()]/g, '')
            .trim();
          if (clean) gpuText = clean.length > 28 ? clean.slice(0, 27) + '…' : clean;
        }
      }
    } catch (_) {}
    if (gpuBadge) gpuBadge.textContent = gpuText;

    // Compile all shaders
    const progs = AlpineShaders.buildAllPrograms(gl);

    // Cache uniform locations cleanly
    function getUniforms(prog, names) {
      const u = {};
      for (const n of names) u[n] = gl.getUniformLocation(prog, n);
      return u;
    }

    const U = {
      sky: getUniforms(progs.sky, ['uInvViewProj', 'uCamPos', 'uSunDir', 'uZenithColor', 'uHorizonColor', 'uSunColor', 'uTime', 'uNightFactor', 'uBlizzardFactor']),
      terrain: getUniforms(progs.terrain, ['uViewProj', 'uLightViewProj', 'uCamPos', 'uSunDir', 'uSunColor', 'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogDensity', 'uTime', 'uShadowTexel', 'uShadowTaps', 'uShadowMap', 'uHeadlampOn', 'uHeadlampPos', 'uHeadlampDir']),
      prop: getUniforms(progs.prop, ['uViewProj', 'uLightViewProj', 'uCamPos', 'uSunDir', 'uSunColor', 'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogDensity', 'uTime', 'uShadowTexel', 'uShadowTaps', 'uShadowMap', 'uNightFactor', 'uHeadlampOn', 'uHeadlampPos', 'uHeadlampDir']),
      shadowStd: getUniforms(progs.shadowStd, ['uLightMVP']),
      shadowProp: getUniforms(progs.shadowProp, ['uLightViewProj']),
      skier: getUniforms(progs.skier, ['uModel', 'uViewProj', 'uLightViewProj', 'uCamPos', 'uSunDir', 'uSunColor', 'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogDensity', 'uTime', 'uShadowTexel', 'uShadowTaps', 'uShadowMap', 'uPartColor', 'uPartSpec', 'uPartEmissive']),
      track: getUniforms(progs.track, ['uViewProj', 'uCamPos', 'uSkyAmbient', 'uFogColor', 'uFogDensity']),
      particle: getUniforms(progs.particle, ['uViewProj', 'uCamPos', 'uSunColor', 'uSkyAmbient', 'uFogColor', 'uFogDensity'])
    };

    // Sky Fullscreen Quad VAO
    const skyVao = gl.createVertexArray();
    gl.bindVertexArray(skyVao);
    const skyVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // Build Terrain VAOs & Spatial World Props
    const terrainStrips = AlpineTerrain.createTerrainBuffers(gl);
    const { buckets, gatesList } = AlpineTerrain.buildWorldProps();

    // Build Instanced Prop VAOs (strictly unbind VAO after every setup!)
    function createInstancedProp(meshData, maxInstances) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, meshData.vertices, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 44, 24);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 44, 36);

      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, meshData.indices, gl.STATIC_DRAW);

      const instData = new Float32Array(maxInstances * 8);
      const instVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);

      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribDivisor(4, 1);

      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
      gl.vertexAttribDivisor(5, 1);

      gl.bindVertexArray(null);
      return {
        vao,
        indexCount: meshData.indexCount,
        instVbo,
        instData,
        maxInstances,
        activeCount: 0
      };
    }

    const propRenderers = {
      trees:   createInstancedProp(AlpineMeshes.createPineTreeMesh(), 900),
      rocks:   createInstancedProp(AlpineMeshes.createRockMesh(23), 350),
      chalets: createInstancedProp(AlpineMeshes.createChaletMesh(), 32),
      pylons:  createInstancedProp(AlpineMeshes.createPylonMesh(), 32),
      flags:   createInstancedProp(AlpineMeshes.createFlagMarkerMesh(), 40),
      gates:   createInstancedProp(AlpineMeshes.createGateMesh(), 24)
    };

    // Build Articulated 16-node Skier
    const skierModel = AlpineSkier.buildHierarchy(gl);

    // Persistent Ski Tracks Ring Buffer
    const MAX_TRACK_VERTS = 1680; // 420 segments x 4 verts (2 strips: left + right ski ribbons)
    const trackVertData = new Float32Array(MAX_TRACK_VERTS * 4); // x, y, z, alpha
    const trackIndices = new Uint16Array(420 * 12);
    for (let i = 0; i < 420; i++) {
      // Quad per track segment (separate segments so left/right don't bridge)
      const b = i * 4;
      const ib = i * 6;
      trackIndices[ib + 0] = b + 0;
      trackIndices[ib + 1] = b + 1;
      trackIndices[ib + 2] = b + 2;
      trackIndices[ib + 3] = b + 1;
      trackIndices[ib + 4] = b + 3;
      trackIndices[ib + 5] = b + 2;
    }
    const trackVao = gl.createVertexArray();
    gl.bindVertexArray(trackVao);
    const trackVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, trackVbo);
    gl.bufferData(gl.ARRAY_BUFFER, trackVertData.byteLength, gl.DYNAMIC_DRAW);
    const trackIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, trackIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, trackIndices.subarray(0, 420 * 6), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null);

    let trackHead = 0;
    let trackCount = 0;
    let lastTrackL = null;
    let lastTrackR = null;

    function clearTracks() {
      trackHead = 0;
      trackCount = 0;
      lastTrackL = null;
      lastTrackR = null;
    }

    function addTrackQuad(p0, p1, rightX, rightZ) {
      const halfW = 0.078;
      const idx = (trackHead % 420) * 16;
      // 4 vertices: p0-w, p0+w, p1-w, p1+w
      trackVertData[idx + 0]  = p0[0] - rightX * halfW;
      trackVertData[idx + 1]  = p0[1];
      trackVertData[idx + 2]  = p0[2] - rightZ * halfW;
      trackVertData[idx + 3]  = 1.0;

      trackVertData[idx + 4]  = p0[0] + rightX * halfW;
      trackVertData[idx + 5]  = p0[1];
      trackVertData[idx + 6]  = p0[2] + rightZ * halfW;
      trackVertData[idx + 7]  = 1.0;

      trackVertData[idx + 8]  = p1[0] - rightX * halfW;
      trackVertData[idx + 9]  = p1[1];
      trackVertData[idx + 10] = p1[2] - rightZ * halfW;
      trackVertData[idx + 11] = 1.0;

      trackVertData[idx + 12] = p1[0] + rightX * halfW;
      trackVertData[idx + 13] = p1[1];
      trackVertData[idx + 14] = p1[2] + rightZ * halfW;
      trackVertData[idx + 15] = 1.0;

      trackHead++;
      if (trackCount < 420) trackCount++;
    }

    // Instanced Powder + Snowflakes Particle Pool
    const MAX_PARTICLES = 700;
    const pMesh = AlpineMeshes.createParticleMesh();
    const pVao = gl.createVertexArray();
    gl.bindVertexArray(pVao);
    const pVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pVbo);
    gl.bufferData(gl.ARRAY_BUFFER, pMesh.vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    const pIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, pMesh.indices, gl.STATIC_DRAW);

    const pPosSizeArr = new Float32Array(MAX_PARTICLES * 4);
    const pAlphaArr = new Float32Array(MAX_PARTICLES);
    const pVelArr = new Float32Array(MAX_PARTICLES * 3);
    const pLifeArr = new Float32Array(MAX_PARTICLES);
    const pMaxLifeArr = new Float32Array(MAX_PARTICLES);

    const pInstPosVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pInstPosVbo);
    gl.bufferData(gl.ARRAY_BUFFER, pPosSizeArr.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    const pInstAlphaVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pInstAlphaVbo);
    gl.bufferData(gl.ARRAY_BUFFER, pAlphaArr.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);

    let particleCursor = 0;
    function spawnPowder(x, y, z, vx, vy, vz, size, life) {
      const i = particleCursor;
      particleCursor = (particleCursor + 1) % MAX_PARTICLES;
      pPosSizeArr[i * 4 + 0] = x;
      pPosSizeArr[i * 4 + 1] = y;
      pPosSizeArr[i * 4 + 2] = z;
      pPosSizeArr[i * 4 + 3] = size;
      pVelArr[i * 3 + 0] = vx;
      pVelArr[i * 3 + 1] = vy;
      pVelArr[i * 3 + 2] = vz;
      pLifeArr[i] = life;
      pMaxLifeArr[i] = life;
      pAlphaArr[i] = 0.88;
    }

    // Shadow Map FBO Setup
    let shadowFbo = null;
    let shadowTex = null;
    let currentShadowSize = 0;

    function ensureShadowMap(size) {
      if (size === currentShadowSize && shadowFbo) return;
      if (shadowTex) gl.deleteTexture(shadowTex);
      if (shadowFbo) gl.deleteFramebuffer(shadowFbo);

      shadowTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);

      shadowFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      currentShadowSize = size;
    }

    // Game & UI State
    let selectedZone = 0;
    let weatherIdx = 0;
    let qualityIdx = 1;
    let cameraMode = 0; // 0: Chase, 1: GoPro Helmet, 2: Drone
    let mode = 'menu'; // 'menu' | 'play' | 'drone' | 'wipeout' | 'finish'
    let hudHiddenInDrone = false;
    let touchEnabled = ('ontouchstart' in window) && window.innerWidth < 1024;
    let records = loadRecords();

    // UI Elements
    const el = {
      screenMenu: document.getElementById('screen-menu'),
      hud: document.getElementById('hud'),
      screenWipeout: document.getElementById('screen-wipeout'),
      screenFinish: document.getElementById('screen-finish'),
      droneHud: document.getElementById('drone-hud'),
      touchControls: document.getElementById('touch-controls'),
      vignette: document.getElementById('vignette-layer'),
      gforceFlash: document.getElementById('gforce-flash'),

      hudZoneName: document.getElementById('hud-zone-name'),
      hudAlt: document.getElementById('hud-alt'),
      hudTime: document.getElementById('hud-time'),
      hudGatesBox: document.getElementById('hud-gates-box'),
      hudGates: document.getElementById('hud-gates'),
      hudProgress: document.getElementById('hud-progress'),
      hudFps: document.getElementById('hud-fps'),
      hudSpeed: document.getElementById('hud-speed'),
      hudStance: document.getElementById('hud-stance'),
      hudAirTime: document.getElementById('hud-air-time'),
      hudGforceTxt: document.getElementById('hud-gforce-txt'),
      hudGforceFill: document.getElementById('hud-gforce-fill'),
      hudScore: document.getElementById('hud-score'),
      hudMult: document.getElementById('hud-mult'),
      hudTrickBox: document.getElementById('hud-trick-box'),
      hudTrickName: document.getElementById('hud-trick-name'),
      hudTrickPts: document.getElementById('hud-trick-pts'),
      hudToastStack: document.getElementById('hud-toast-stack'),
      targetBronze: document.getElementById('target-bronze'),
      targetSilver: document.getElementById('target-silver'),
      targetGold: document.getElementById('target-gold'),

      btnCam: document.getElementById('btn-cam'),
      btnWeatherHud: document.getElementById('btn-weather-hud'),
      btnMute: document.getElementById('btn-mute'),
      btnTouchToggle: document.getElementById('btn-touch-toggle'),
      audioStatusMenu: document.getElementById('audio-status-menu')
    };

    const toastList = [];
    function pushToast(text, kind = '') {
      const div = document.createElement('div');
      div.className = `event-toast ${kind}`;
      div.textContent = text;
      el.hudToastStack.appendChild(div);
      toastList.push({ node: div, ttl: 2.3 });
      if (toastList.length > 3) {
        const old = toastList.shift();
        old.node.remove();
      }
    }

    function updateMenuRecordsUI() {
      for (const z of AlpinePhysics.ZONES) {
        const rec = records[z.id];
        const mEl = document.getElementById(`medal-zone-${z.id}`);
        const bEl = document.getElementById(`best-zone-${z.id}`);
        if (!mEl || !bEl) continue;
        if (rec) {
          mEl.className = `zone-medal ${rec.tier || ''}`;
          mEl.textContent = rec.label || 'Terminé';
          bEl.textContent = z.mode === 'chrono'
            ? `Record : ${formatTime(rec.best)}`
            : `Record : ${rec.best.toLocaleString('fr-FR')} pts`;
        } else {
          mEl.className = 'zone-medal';
          mEl.textContent = 'Nouveau';
          bEl.textContent = z.mode === 'chrono' ? 'Record : --' : 'Record : 0 pts';
        }
      }
    }
    updateMenuRecordsUI();

    // Physics Engine + Event Callbacks
    const physics = AlpinePhysics.createEngine(AlpineTerrain, gatesList, buckets, {
      onJump: () => {
        AlpineAudio.playImpact(0.18);
      },
      onLand: (st, impactRel) => {
        AlpineAudio.playImpact(AlpineMath.clamp(impactRel / 18, 0.2, 1.0));
        // Emit powder burst at landing
        for (let i = 0; i < 16; i++) {
          const ang = Math.random() * Math.PI * 2;
          const sp = 2 + Math.random() * 6;
          spawnPowder(
            st.x + (Math.random() - 0.5) * 0.9,
            st.y + 0.2,
            st.z + (Math.random() - 0.5) * 0.9,
            Math.cos(ang) * sp + st.vx * 0.25,
            1.8 + Math.random() * 3.5,
            Math.sin(ang) * sp + st.vz * 0.25,
            0.22 + Math.random() * 0.25,
            0.6 + Math.random() * 0.45
          );
        }
      },
      onTrickLanded: (label, pts, qualityTxt) => {
        AlpineAudio.playChime(1.0);
        pushToast(`${label} (+${pts.toLocaleString('fr-FR')} PTS) • ${qualityTxt}`, qualityTxt === 'PARFAIT !' ? 'good' : 'warn');
      },
      onNearMiss: (bonus) => {
        AlpineAudio.playChime(1.35);
        pushToast(`FRÔLEMENT EXTRÊME +${bonus} PTS`, 'good');
      },
      onGate: (count, total, pts) => {
        AlpineAudio.playChime(1.2);
        pushToast(`PORTE ${count}/${total} (+${pts} PTS)`, 'good');
      },
      onCrash: (st) => {
        AlpineAudio.playImpact(1.0);
        mode = 'wipeout';
        document.getElementById('wipeout-reason').textContent = st.crashReason;
        document.getElementById('wipeout-lost').textContent = `${st.lostCombo.toLocaleString('fr-FR')} pts`;
        document.getElementById('wipeout-speed').textContent = `${st.crashSpeedKmh} km/h`;
        el.screenWipeout.classList.remove('hidden');
      },
      onFinish: (st) => {
        AlpineAudio.playChime(1.5);
        mode = 'finish';
        const zone = AlpinePhysics.ZONES[st.zoneId];
        const medal = computeMedal(zone, st);
        const prev = records[zone.id];
        const val = zone.mode === 'chrono' ? st.runTime : st.score;
        const isBetter = !prev || (zone.mode === 'chrono' ? (st.gatesPassed >= 12 && val < prev.best) : val > prev.best);
        if (isBetter && (zone.mode !== 'chrono' || st.gatesPassed >= 12)) {
          records[zone.id] = { best: val, tier: medal.tier, label: medal.label };
          saveRecords(records);
          updateMenuRecordsUI();
        }

        document.getElementById('finish-zone-title').textContent = zone.shortName;
        const banner = document.getElementById('finish-medal-banner');
        banner.className = `medal-banner ${medal.tier}`;
        banner.textContent = `Résultat : ${medal.label}${isBetter ? ' • NOUVEAU RECORD !' : ''}`;
        document.getElementById('finish-score').textContent = `${st.score.toLocaleString('fr-FR')} pts`;
        document.getElementById('finish-time').textContent = formatTime(st.runTime);
        document.getElementById('finish-max-speed').textContent = `${Math.round(st.maxSpeedKmh)} km/h`;
        document.getElementById('finish-best-trick').textContent = st.bestTrickName;
        el.screenFinish.classList.remove('hidden');
      }
    });

    physics.resetRun(0);

    function syncZoneTargetLabels(zoneId) {
      const z = AlpinePhysics.ZONES[zoneId];
      el.hudZoneName.textContent = z.shortName;
      el.hudGatesBox.classList.toggle('hidden', z.mode !== 'chrono');
      if (z.mode === 'chrono') {
        el.targetBronze.textContent = `Bronze <${z.medals[0]}s`;
        el.targetSilver.textContent = `Argent <${z.medals[1]}s`;
        el.targetGold.textContent   = `Or <${z.medals[2]}s`;
      } else {
        el.targetBronze.textContent = `Bronze ${(z.medals[0] / 1000).toFixed(1)}k`;
        el.targetSilver.textContent = `Argent ${(z.medals[1] / 1000).toFixed(1)}k`;
        el.targetGold.textContent   = `Or ${(z.medals[2] / 1000).toFixed(1)}k`;
      }
    }

    function startRun(zoneId = selectedZone) {
      AlpineAudio.init();
      el.audioStatusMenu.textContent = 'Audio procédural actif';
      selectedZone = zoneId;
      physics.resetRun(zoneId);
      clearTracks();
      syncZoneTargetLabels(zoneId);
      mode = 'play';
      hudHiddenInDrone = false;
      el.screenMenu.classList.add('hidden');
      el.screenWipeout.classList.add('hidden');
      el.screenFinish.classList.add('hidden');
      el.droneHud.classList.add('hidden');
      el.hud.classList.remove('hidden');
      while (toastList.length) {
        const old = toastList.pop();
        old.node.remove();
      }
      el.touchControls.classList.toggle('hidden', !touchEnabled);
      pushToast(`DROP IN : ${AlpinePhysics.ZONES[zoneId].shortName}`, 'good');
    }

    function openMenu() {
      mode = 'menu';
      physics.resetRun(selectedZone);
      clearTracks();
      el.hud.classList.add('hidden');
      el.touchControls.classList.add('hidden');
      el.screenWipeout.classList.add('hidden');
      el.screenFinish.classList.add('hidden');
      el.droneHud.classList.add('hidden');
      el.screenMenu.classList.remove('hidden');
    }

    // Camera & Drone State
    const camPos = [0, 990, -10];
    const camLook = [0, 980, -50];
    const camUp = [0, 1, 0];
    let camFov = 58 * AlpineMath.DEG2RAD;
    const drone = { x: 0, y: 985, z: -20, yaw: 0, pitch: -0.25, dragging: false, lastX: 0, lastY: 0 };

    function toggleDrone() {
      if (mode === 'play') {
        mode = 'drone';
        drone.x = camPos[0];
        drone.y = camPos[1];
        drone.z = camPos[2];
        drone.yaw = physics.state.theta;
        drone.pitch = -0.2;
        el.droneHud.classList.remove('hidden');
        el.touchControls.classList.add('hidden');
      } else if (mode === 'drone') {
        mode = 'play';
        hudHiddenInDrone = false;
        el.hud.classList.remove('hidden');
        el.droneHud.classList.add('hidden');
        el.touchControls.classList.toggle('hidden', !touchEnabled);
      }
    }

    function cycleCamera() {
      cameraMode = (cameraMode + 1) % 2;
      el.btnCam.textContent = cameraMode === 0 ? 'Caméra : Poursuite' : 'Caméra : GoPro Casque';
    }

    function cycleWeather(idxOverride = null) {
      weatherIdx = idxOverride !== null ? idxOverride : (weatherIdx + 1) % WEATHERS.length;
      el.btnWeatherHud.textContent = WEATHERS[weatherIdx].name;
      document.querySelectorAll('#weather-group .seg-btn').forEach(b => {
        b.classList.toggle('active', Number(b.dataset.weather) === weatherIdx);
      });
    }

    // Input Handling (AZERTY + QWERTY + Arrows + Touch + Gamepad)
    const keys = new Set();
    const touchState = { left: false, right: false, up: false, down: false, jump: false, grab: false };

    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);

      if ((e.code === 'Enter' || e.code === 'NumpadEnter') && mode === 'menu') {
        e.preventDefault();
        startRun(selectedZone);
        return;
      }

      if (e.code === 'KeyC' && mode === 'play') cycleCamera();
      if (e.code === 'KeyM') cycleWeather();
      if (e.code === 'KeyP' && (mode === 'play' || mode === 'drone')) toggleDrone();
      if (e.code === 'KeyH' && mode === 'drone') {
        hudHiddenInDrone = !hudHiddenInDrone;
        el.hud.classList.toggle('hidden', hudHiddenInDrone);
      }
      if (e.code === 'Escape') {
        if (mode === 'drone') toggleDrone();
        else if (mode !== 'menu') openMenu();
      }
      if (e.code === 'KeyR') {
        if (mode === 'wipeout') {
          el.screenWipeout.classList.add('hidden');
          mode = 'play';
          physics.respawnAtMarker();
          clearTracks();
        } else if (mode === 'play' || mode === 'finish') {
          startRun(selectedZone);
        }
      }
      if (e.code === 'Space' && mode === 'wipeout') {
        el.screenWipeout.classList.add('hidden');
        mode = 'play';
        physics.respawnAtMarker();
        clearTracks();
      }
    });

    window.addEventListener('keyup', (e) => keys.delete(e.code));

    // Drone mouse look
    canvas.addEventListener('mousedown', (e) => {
      if (mode === 'drone') { drone.dragging = true; drone.lastX = e.clientX; drone.lastY = e.clientY; }
    });
    window.addEventListener('mouseup', () => { drone.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!drone.dragging || mode !== 'drone') return;
      drone.yaw += (e.clientX - drone.lastX) * 0.005;
      drone.pitch = AlpineMath.clamp(drone.pitch - (e.clientY - drone.lastY) * 0.005, -1.45, 1.45);
      drone.lastX = e.clientX;
      drone.lastY = e.clientY;
    });

    // Touch controls binding
    document.querySelectorAll('#touch-controls .touch-btn').forEach(btn => {
      const k = btn.dataset.key;
      const setTouch = (v) => {
        touchState[k] = v;
        btn.classList.toggle('pressed', v);
      };
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); AlpineAudio.init(); setTouch(true); });
      btn.addEventListener('pointerup', () => setTouch(false));
      btn.addEventListener('pointercancel', () => setTouch(false));
      btn.addEventListener('pointerleave', () => setTouch(false));
    });

    // Menu & HUD Button Listeners
    document.querySelectorAll('#zone-grid .zone-card').forEach(card => {
      card.addEventListener('click', () => {
        selectedZone = Number(card.dataset.zone);
        document.querySelectorAll('#zone-grid .zone-card').forEach(c => c.classList.toggle('active', c === card));
        physics.resetRun(selectedZone);
      });
    });

    document.querySelectorAll('#weather-group .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => cycleWeather(Number(btn.dataset.weather)));
    });

    document.querySelectorAll('#quality-group .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        qualityIdx = Number(btn.dataset.quality);
        renderScale = 1.0;
        document.querySelectorAll('#quality-group .seg-btn').forEach(b => b.classList.toggle('active', b === btn));
        resizeCanvas();
      });
    });

    document.getElementById('btn-start-run').addEventListener('click', () => startRun(selectedZone));
    document.getElementById('btn-respawn-marker').addEventListener('click', () => {
      el.screenWipeout.classList.add('hidden');
      mode = 'play';
      physics.respawnAtMarker();
      clearTracks();
    });
    document.getElementById('btn-restart-wipeout').addEventListener('click', () => startRun(selectedZone));
    document.getElementById('btn-replay').addEventListener('click', () => startRun(selectedZone));
    document.getElementById('btn-back-menu').addEventListener('click', openMenu);
    document.getElementById('btn-menu-hud').addEventListener('click', openMenu);
    document.getElementById('btn-cam').addEventListener('click', cycleCamera);
    document.getElementById('btn-weather-hud').addEventListener('click', () => cycleWeather());
    document.getElementById('btn-drone').addEventListener('click', toggleDrone);
    document.getElementById('btn-exit-drone').addEventListener('click', toggleDrone);
    el.btnTouchToggle.addEventListener('click', () => {
      touchEnabled = !touchEnabled;
      el.touchControls.classList.toggle('hidden', !touchEnabled || mode !== 'play');
    });
    el.btnMute.addEventListener('click', () => {
      AlpineAudio.init();
      const m = AlpineAudio.setMuted(!AlpineAudio.isMuted());
      el.btnMute.textContent = m ? 'Son : OFF' : 'Son : ON';
    });

    // Build Input snapshot supporting AZERTY (ZQSD) + QWERTY (WASD) + Arrows + Gamepad
    function readInput() {
      const left  = keys.has('KeyQ') || keys.has('KeyA') || keys.has('ArrowLeft') || touchState.left;
      const right = keys.has('KeyD') || keys.has('ArrowRight') || touchState.right;
      const up    = keys.has('KeyZ') || keys.has('KeyW') || keys.has('ArrowUp') || touchState.up;
      const down  = keys.has('KeyS') || keys.has('ArrowDown') || touchState.down;
      const jump  = keys.has('Space') || touchState.jump;
      const grabMute = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyJ') || touchState.grab;
      const grabMethod = keys.has('KeyE') || keys.has('KeyK');
      const grabTail   = keys.has('KeyF') || keys.has('KeyL');

      let axisX = 0, axisY = 0;
      let gpJump = false, gpGrab = false;
      try {
        const gps = navigator.getGamepads ? navigator.getGamepads() : [];
        if (gps && gps[0]) {
          const gp = gps[0];
          if (Math.abs(gp.axes[0]) > 0.14) axisX = gp.axes[0];
          if (Math.abs(gp.axes[1]) > 0.14) axisY = gp.axes[1];
          gpJump = gp.buttons[0] && gp.buttons[0].pressed;
          gpGrab = gp.buttons[2] && gp.buttons[2].pressed;
        }
      } catch (_) {}

      return {
        left, right, up, down,
        jump: jump || gpJump,
        grabMute: grabMute || gpGrab,
        grabMethod,
        grabTail,
        axisX, axisY
      };
    }

    // Canvas Sizing & Chromebook Adaptive Governor
    let renderScale = 1.0;
    let cw = 1280, ch = 720;

    function resizeCanvas() {
      const w = window.innerWidth || document.documentElement.clientWidth || 1280;
      const h = window.innerHeight || document.documentElement.clientHeight || 720;
      const q = QUALITIES[qualityIdx];
      const dpr = Math.min(window.devicePixelRatio || 1, q.maxDpr) * renderScale;
      cw = Math.max(320, Math.round(w * dpr));
      ch = Math.max(240, Math.round(h * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
    }
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    // Reusable matrices
    const projMat = AlpineMath.mat4Create();
    const viewMat = AlpineMath.mat4Create();
    const viewProjMat = AlpineMath.mat4Create();
    const invViewProjMat = AlpineMath.mat4Create();
    const lightProjMat = AlpineMath.mat4Create();
    const lightViewMat = AlpineMath.mat4Create();
    const lightViewProjMat = AlpineMath.mat4Create();
    const skierBasisMat = AlpineMath.mat4Create();

    // Exact 4x4 matrix inverse for sky ray reconstruction
    function invertMat4(out, m) {
      const m00 = m[0], m01 = m[1], m02 = m[2], m03 = m[3];
      const m10 = m[4], m11 = m[5], m12 = m[6], m13 = m[7];
      const m20 = m[8], m21 = m[9], m22 = m[10], m23 = m[11];
      const m30 = m[12], m31 = m[13], m32 = m[14], m33 = m[15];
      const b00 = m00 * m11 - m01 * m10, b01 = m00 * m12 - m02 * m10;
      const b02 = m00 * m13 - m03 * m10, b03 = m01 * m12 - m02 * m11;
      const b04 = m01 * m13 - m03 * m11, b05 = m02 * m13 - m03 * m12;
      const b06 = m20 * m31 - m21 * m30, b07 = m20 * m32 - m22 * m30;
      const b08 = m20 * m33 - m23 * m30, b09 = m21 * m32 - m22 * m31;
      const b10 = m21 * m33 - m23 * m31, b11 = m22 * m33 - m23 * m32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return out;
      det = 1.0 / det;
      out[0] = (m11 * b11 - m12 * b10 + m13 * b09) * det;
      out[1] = (m02 * b10 - m01 * b11 - m03 * b09) * det;
      out[2] = (m31 * b05 - m32 * b04 + m33 * b03) * det;
      out[3] = (m22 * b04 - m21 * b05 - m23 * b03) * det;
      out[4] = (m12 * b08 - m10 * b11 - m13 * b07) * det;
      out[5] = (m00 * b11 - m02 * b08 + m03 * b07) * det;
      out[6] = (m32 * b02 - m30 * b05 - m33 * b01) * det;
      out[7] = (m20 * b05 - m22 * b02 + m23 * b01) * det;
      out[8] = (m10 * b10 - m11 * b08 + m13 * b06) * det;
      out[9] = (m01 * b08 - m00 * b10 - m03 * b06) * det;
      out[10] = (m30 * b04 - m31 * b02 + m33 * b00) * det;
      out[11] = (m21 * b02 - m20 * b04 - m23 * b00) * det;
      out[12] = (m11 * b07 - m10 * b09 - m12 * b06) * det;
      out[13] = (m00 * b09 - m01 * b07 + m02 * b06) * det;
      out[14] = (m31 * b01 - m30 * b03 - m32 * b00) * det;
      out[15] = (m20 * b03 - m21 * b01 + m22 * b00) * det;
      return out;
    }

    function collectVisibleProps(centerZ, drawDist) {
      const zFront = centerZ + 140;
      const zBack = centerZ - drawDist;
      for (const k of Object.keys(propRenderers)) propRenderers[k].activeCount = 0;

      for (let i = 0; i < terrainStrips.length; i++) {
        const s = terrainStrips[i];
        if (s.zMax < zBack || s.zMin > zFront) continue;
        const b = buckets[i];
        for (const key of Object.keys(propRenderers)) {
          const src = b[key];
          if (!src || src.length === 0) continue;
          const pr = propRenderers[key];
          const count = Math.min(src.length / 8, pr.maxInstances - pr.activeCount);
          if (count > 0) {
            pr.instData.set(src.subarray(0, count * 8), pr.activeCount * 8);
            pr.activeCount += count;
          }
        }
      }

      for (const key of Object.keys(propRenderers)) {
        const pr = propRenderers[key];
        if (pr.activeCount > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, pr.instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, pr.instData.subarray(0, pr.activeCount * 8));
        }
      }
    }

    let lastTime = performance.now();
    let globalTime = 0;
    let fpsAccum = 0;
    let fpsFrames = 0;
    let currentFps = 60;
    let ambientInit = false;

    function updateAmbientSnow(dt, count, blizzard) {
      if (!ambientInit) {
        for (let i = 0; i < 250; i++) {
          spawnPowder(
            camPos[0] + (Math.random() - 0.5) * 70,
            camPos[1] + (Math.random() - 0.5) * 30,
            camPos[2] + (Math.random() - 0.5) * 70,
            (Math.random() - 0.5) * 2,
            -2.5 - Math.random() * 2,
            (Math.random() - 0.5) * 2,
            0.09 + Math.random() * 0.08,
            3.5
          );
        }
        ambientInit = true;
      }

      const spawnRate = blizzard ? count * 2.2 : count * 0.45;
      const toSpawn = Math.min(8, Math.floor(spawnRate * dt) + (Math.random() < (spawnRate * dt) % 1 ? 1 : 0));
      for (let i = 0; i < toSpawn; i++) {
        spawnPowder(
          camPos[0] + (Math.random() - 0.5) * 62,
          camPos[1] + 10 + Math.random() * 14,
          camPos[2] - 8 + (Math.random() - 0.5) * 62,
          blizzard ? -11 - Math.random() * 5 : (Math.random() - 0.5) * 1.5,
          blizzard ? -4.5 - Math.random() * 2.5 : -2.6 - Math.random() * 1.4,
          blizzard ? -4 - Math.random() * 4 : (Math.random() - 0.5) * 1.5,
          blizzard ? 0.11 + Math.random() * 0.09 : 0.07 + Math.random() * 0.06,
          2.8
        );
      }

      // Integrate active particles
      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (pLifeArr[i] <= 0) {
          pAlphaArr[i] = 0;
          continue;
        }
        pLifeArr[i] -= dt;
        const t = Math.max(0, pLifeArr[i] / pMaxLifeArr[i]);
        pPosSizeArr[i * 4 + 0] += pVelArr[i * 3 + 0] * dt;
        pPosSizeArr[i * 4 + 1] += pVelArr[i * 3 + 1] * dt;
        pPosSizeArr[i * 4 + 2] += pVelArr[i * 3 + 2] * dt;
        pVelArr[i * 3 + 1] -= 4.2 * dt; // light gravity
        pAlphaArr[i] = t * 0.85;
      }
    }

    function frame(now) {
      requestAnimationFrame(frame);
      const rawDt = (now - lastTime) * 0.001;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      globalTime += dt;

      // FPS & Chromebook Adaptive Quality Governor
      fpsAccum += rawDt;
      fpsFrames++;
      if (fpsAccum >= 1.0) {
        currentFps = Math.round(fpsFrames / fpsAccum);
        el.hudFps.textContent = `${currentFps} FPS`;
        if (mode === 'play' && currentFps < 34 && renderScale > 0.78) {
          renderScale = Math.max(0.75, renderScale - 0.12);
          resizeCanvas();
        } else if (mode === 'play' && currentFps >= 56 && renderScale < 1.0) {
          renderScale = Math.min(1.0, renderScale + 0.08);
          resizeCanvas();
        }
        fpsAccum = 0;
        fpsFrames = 0;
      }

      const st = physics.state;
      const q = QUALITIES[qualityIdx];
      const w = WEATHERS[weatherIdx];

      // 1. Update Simulation
      if (mode === 'play') {
        const input = readInput();
        physics.step(input, dt);
        AlpineAudio.update(st.speedKmh, st.grounded, st.carveAbs, st.brake);

        // Emit ski powder spray when carving or braking
        if (st.grounded && st.speedKmh > 18 && (st.carveAbs > 0.22 || st.brake > 0.2)) {
          const sprayCount = st.brake > 0.2 ? 4 : (st.carveAbs > 0.55 ? 3 : 1);
          const lPos = skierModel.getSkiContactWorld(true);
          const rPos = skierModel.getSkiContactWorld(false);
          for (let i = 0; i < sprayCount; i++) {
            const sp = (i % 2 === 0) ? lPos : rPos;
            spawnPowder(
              sp[0] + (Math.random() - 0.5) * 0.28,
              sp[1] + 0.14,
              sp[2] + (Math.random() - 0.5) * 0.28,
              -st.vx * 0.18 + (Math.random() - 0.5) * 4.5,
              1.6 + Math.random() * 2.8 + st.brake * 2.2,
              -st.vz * 0.18 + (Math.random() - 0.5) * 4.5,
              0.18 + Math.random() * 0.22,
              0.45 + Math.random() * 0.35
            );
          }
        }
      } else if (mode === 'drone') {
        const moveSpd = 38 * dt;
        const cosY = Math.cos(drone.yaw), sinY = Math.sin(drone.yaw);
        if (keys.has('KeyZ') || keys.has('KeyW') || keys.has('ArrowUp')) {
          drone.x += sinY * moveSpd; drone.z -= cosY * moveSpd;
        }
        if (keys.has('KeyS') || keys.has('ArrowDown')) {
          drone.x -= sinY * moveSpd; drone.z += cosY * moveSpd;
        }
        if (keys.has('KeyQ') || keys.has('KeyA') || keys.has('ArrowLeft')) {
          drone.x -= cosY * moveSpd; drone.z -= sinY * moveSpd;
        }
        if (keys.has('KeyD') || keys.has('ArrowRight')) {
          drone.x += cosY * moveSpd; drone.z += sinY * moveSpd;
        }
        if (keys.has('Space')) drone.y += moveSpd * 0.7;
        if (keys.has('KeyC')) drone.y -= moveSpd * 0.7;
      }

      // 2. Update Articulated Skier Pose & World Matrices
      physics.getSkierWorldBasis(skierBasisMat);
      skierModel.updatePose(st, dt);
      skierModel.updateWorldMatrices(skierBasisMat);

      // Emit persistent tracks under both skis when grounded
      if (mode === 'play' && st.grounded && !st.crashed) {
        const curL = skierModel.getSkiContactWorld(true);
        const curR = skierModel.getSkiContactWorld(false);
        curL[1] = AlpineTerrain.getHeightRaw(curL[0], curL[2]) + 0.025;
        curR[1] = AlpineTerrain.getHeightRaw(curR[0], curR[2]) + 0.025;
        const rightX = Math.cos(st.theta);
        const rightZ = Math.sin(st.theta);
        if (lastTrackL && lastTrackR) {
          const dist = Math.hypot(curL[0] - lastTrackL[0], curL[2] - lastTrackL[2]);
          if (dist >= 1.15 && dist < 8.0) {
            addTrackQuad(lastTrackL, curL, rightX, rightZ);
            addTrackQuad(lastTrackR, curR, rightX, rightZ);
            lastTrackL = [curL[0], curL[1], curL[2]];
            lastTrackR = [curR[0], curR[1], curR[2]];
          } else if (dist >= 8.0) {
            lastTrackL = [curL[0], curL[1], curL[2]];
            lastTrackR = [curR[0], curR[1], curR[2]];
          }
        } else {
          lastTrackL = [curL[0], curL[1], curL[2]];
          lastTrackR = [curR[0], curR[1], curR[2]];
        }
      } else if (!st.grounded) {
        lastTrackL = null;
        lastTrackR = null;
      }

      // 3. Camera Setup
      if (mode === 'menu') {
        const orbit = globalTime * 0.14;
        const r = 13.5;
        camPos[0] = st.x + 5.5 + Math.sin(orbit) * r;
        camPos[1] = st.y + 4.8 + Math.sin(orbit * 0.7) * 1.1;
        camPos[2] = st.z - 6.0 + Math.cos(orbit) * r;
        camLook[0] = st.x - 1.5;
        camLook[1] = st.y + 0.9;
        camLook[2] = st.z - 14;
        camUp[0] = 0; camUp[1] = 1; camUp[2] = 0;
        camFov = 58 * AlpineMath.DEG2RAD;
      } else if (mode === 'drone') {
        camPos[0] = drone.x; camPos[1] = drone.y; camPos[2] = drone.z;
        const cp = Math.cos(drone.pitch);
        camLook[0] = drone.x + Math.sin(drone.yaw) * cp;
        camLook[1] = drone.y + Math.sin(drone.pitch);
        camLook[2] = drone.z - Math.cos(drone.yaw) * cp;
        camUp[0] = 0; camUp[1] = 1; camUp[2] = 0;
        camFov = 56 * AlpineMath.DEG2RAD;
      } else if (cameraMode === 1) {
        // GoPro Helmet 1st Person (shows twin-tip skis and rushing slope ahead + flips in air!)
        const m = skierBasisMat;
        const fx = -m[8], fy = -m[9], fz = -m[10];
        const ux = m[4], uy = m[5], uz = m[6];
        camPos[0] = m[12] + ux * 1.48 - fx * 0.04;
        camPos[1] = m[13] + uy * 1.48 - fy * 0.04;
        camPos[2] = m[14] + uz * 1.48 - fz * 0.04;
        const downPitch = st.grounded ? -0.46 : -0.26;
        camLook[0] = camPos[0] + fx * 10 + ux * (downPitch * 10);
        camLook[1] = camPos[1] + fy * 10 + uy * (downPitch * 10);
        camLook[2] = camPos[2] + fz * 10 + uz * (downPitch * 10);
        camUp[0] = ux; camUp[1] = uy; camUp[2] = uz;
        camFov = AlpineMath.damp(camFov, (88 + AlpineMath.clamp(st.speedKmh / 140, 0, 1) * 12) * AlpineMath.DEG2RAD, 8, dt);
      } else {
        // Chase Cam (Steep-style dynamic follow + speed FOV!)
        const velLen = Math.hypot(st.vx, st.vz);
        const dirX = velLen > 2 ? st.vx / velLen : Math.sin(st.theta);
        const dirZ = velLen > 2 ? st.vz / velLen : -Math.cos(st.theta);
        const chaseDist = st.tuck ? 5.6 : 6.5;
        const targetX = st.x - dirX * chaseDist;
        const targetZ = st.z - dirZ * chaseDist;
        const groundUnderCam = AlpineTerrain.getHeightRaw(targetX, targetZ);
        const targetY = Math.max(groundUnderCam + 1.8, st.y + (st.grounded ? 2.85 : 3.2));

        camPos[0] = AlpineMath.damp(camPos[0], targetX, 11, dt);
        camPos[1] = AlpineMath.damp(camPos[1], targetY, 9, dt);
        camPos[2] = AlpineMath.damp(camPos[2], targetZ, 11, dt);

        camLook[0] = AlpineMath.damp(camLook[0], st.x + dirX * 9.5, 14, dt);
        camLook[1] = AlpineMath.damp(camLook[1], st.y + 1.05, 14, dt);
        camLook[2] = AlpineMath.damp(camLook[2], st.z + dirZ * 9.5, 14, dt);
        camUp[0] = 0; camUp[1] = 1; camUp[2] = 0;

        const targetFov = (56 + AlpineMath.clamp((st.speedKmh - 25) / 115, 0, 1) * 18) * AlpineMath.DEG2RAD;
        camFov = AlpineMath.damp(camFov, targetFov, 6, dt);
      }

      // Particles update
      updateAmbientSnow(dt, q.ambientCount, w.blizzard > 0.5);

      // Compute ViewProj & Shadow Matrices
      const aspect = cw / ch;
      AlpineMath.mat4Perspective(projMat, camFov, aspect, 0.25, q.drawDist + 320);
      AlpineMath.mat4LookAt(viewMat, camPos[0], camPos[1], camPos[2], camLook[0], camLook[1], camLook[2], camUp[0], camUp[1], camUp[2]);
      AlpineMath.mat4Multiply(viewProjMat, projMat, viewMat);
      invertMat4(invViewProjMat, viewProjMat);

      // Sun Light Frustum centered ahead of skier
      const sunLen = Math.hypot(w.sunDir[0], w.sunDir[1], w.sunDir[2]);
      const sx = w.sunDir[0] / sunLen, sy = w.sunDir[1] / sunLen, sz = w.sunDir[2] / sunLen;
      const focusX = st.x;
      const focusY = st.y;
      const focusZ = st.z - 16;
      const halfSpan = 42;
      AlpineMath.mat4Ortho(lightProjMat, -halfSpan, halfSpan, -halfSpan, halfSpan, 10, 260);
      AlpineMath.mat4LookAt(lightViewMat, focusX + sx * 120, focusY + sy * 120, focusZ + sz * 120, focusX, focusY, focusZ, 0, 1, 0);
      AlpineMath.mat4Multiply(lightViewProjMat, lightProjMat, lightViewMat);

      // Collect visible instanced props
      collectVisibleProps(camPos[2], q.drawDist);

      // ===== PASS 1: SHADOW MAP =====
      ensureShadowMap(q.shadowSize);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.viewport(0, 0, q.shadowSize, q.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2.5, 4.0);

      // Render nearby terrain strips into shadow map
      gl.useProgram(progs.shadowStd);
      gl.uniformMatrix4fv(U.shadowStd.uLightMVP, false, lightViewProjMat);
      for (let i = 0; i < terrainStrips.length; i++) {
        const s = terrainStrips[i];
        if (s.zMax < focusZ - 140 || s.zMin > focusZ + 140) continue;
        gl.bindVertexArray(s.vao);
        gl.drawElements(gl.TRIANGLES, s.indexCount, gl.UNSIGNED_INT, 0);
      }

      // Render skier into shadow map
      skierModel.renderShadow(gl, U.shadowStd.uLightMVP, lightViewProjMat);

      // Render instanced props into shadow map
      gl.useProgram(progs.shadowProp);
      gl.uniformMatrix4fv(U.shadowProp.uLightViewProj, false, lightViewProjMat);
      for (const key of ['trees', 'rocks', 'chalets', 'pylons', 'gates']) {
        const pr = propRenderers[key];
        if (pr.activeCount > 0) {
          if (key === 'trees') gl.disable(gl.CULL_FACE);
          else gl.enable(gl.CULL_FACE);
          gl.bindVertexArray(pr.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, pr.indexCount, gl.UNSIGNED_SHORT, 0, pr.activeCount);
        }
      }
      gl.bindVertexArray(null);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.enable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      // ===== PASS 2: MAIN SCENE =====
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(w.fogCol[0], w.fogCol[1], w.fogCol[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // 2A. Sky Dome + Distant Alpine Silhouettes + Aurora
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(progs.sky);
      gl.uniformMatrix4fv(U.sky.uInvViewProj, false, invViewProjMat);
      gl.uniform3fv(U.sky.uCamPos, camPos);
      gl.uniform3f(U.sky.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.sky.uZenithColor, w.zenith);
      gl.uniform3fv(U.sky.uHorizonColor, w.horizon);
      gl.uniform3fv(U.sky.uSunColor, w.sunCol);
      gl.uniform1f(U.sky.uTime, globalTime);
      gl.uniform1f(U.sky.uNightFactor, w.night);
      gl.uniform1f(U.sky.uBlizzardFactor, w.blizzard);
      gl.bindVertexArray(skyVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);

      // Bind shadow map texture to unit 0
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);

      const hlPos = [st.x, st.y + 1.55, st.z];
      const hlDir = [Math.sin(st.theta), -0.32, -Math.cos(st.theta)];

      // 2B. Terrain Strips
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(progs.terrain);
      gl.uniformMatrix4fv(U.terrain.uViewProj, false, viewProjMat);
      gl.uniformMatrix4fv(U.terrain.uLightViewProj, false, lightViewProjMat);
      gl.uniform3fv(U.terrain.uCamPos, camPos);
      gl.uniform3f(U.terrain.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.terrain.uSunColor, w.sunCol);
      gl.uniform3fv(U.terrain.uSkyAmbient, w.skyAmb);
      gl.uniform3fv(U.terrain.uGroundAmbient, w.groundAmb);
      gl.uniform3fv(U.terrain.uFogColor, w.fogCol);
      gl.uniform1f(U.terrain.uFogDensity, w.fogDensity);
      gl.uniform1f(U.terrain.uTime, globalTime);
      gl.uniform1f(U.terrain.uShadowTexel, 1.0 / q.shadowSize);
      gl.uniform1i(U.terrain.uShadowTaps, q.shadowTaps);
      gl.uniform1i(U.terrain.uShadowMap, 0);
      gl.uniform1f(U.terrain.uHeadlampOn, w.headlamp);
      gl.uniform3fv(U.terrain.uHeadlampPos, hlPos);
      gl.uniform3fv(U.terrain.uHeadlampDir, hlDir);

      const stripFront = camPos[2] + 150;
      const stripBack = camPos[2] - q.drawDist - 160;
      for (let i = 0; i < terrainStrips.length; i++) {
        const s = terrainStrips[i];
        if (s.zMax < stripBack || s.zMin > stripFront) continue;
        gl.bindVertexArray(s.vao);
        gl.drawElements(gl.TRIANGLES, s.indexCount, gl.UNSIGNED_INT, 0);
      }
      gl.bindVertexArray(null);

      // 2C. Persistent Ski Tracks (double-sided, alpha-blended)
      if (trackCount > 0) {
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.useProgram(progs.track);
        gl.uniformMatrix4fv(U.track.uViewProj, false, viewProjMat);
        gl.uniform3fv(U.track.uCamPos, camPos);
        gl.uniform3fv(U.track.uSkyAmbient, w.skyAmb);
        gl.uniform3fv(U.track.uFogColor, w.fogCol);
        gl.uniform1f(U.track.uFogDensity, w.fogDensity);
        gl.bindVertexArray(trackVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, trackVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, trackVertData.subarray(0, trackCount * 16));
        gl.drawElements(gl.TRIANGLES, trackCount * 6, gl.UNSIGNED_SHORT, 0);
        gl.bindVertexArray(null);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
      }

      // 2D. Instanced Props (Trees, Rocks, Chalets, Pylons, Flags, Gates)
      gl.useProgram(progs.prop);
      gl.uniformMatrix4fv(U.prop.uViewProj, false, viewProjMat);
      gl.uniformMatrix4fv(U.prop.uLightViewProj, false, lightViewProjMat);
      gl.uniform3fv(U.prop.uCamPos, camPos);
      gl.uniform3f(U.prop.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.prop.uSunColor, w.sunCol);
      gl.uniform3fv(U.prop.uSkyAmbient, w.skyAmb);
      gl.uniform3fv(U.prop.uGroundAmbient, w.groundAmb);
      gl.uniform3fv(U.prop.uFogColor, w.fogCol);
      gl.uniform1f(U.prop.uFogDensity, w.fogDensity);
      gl.uniform1f(U.prop.uTime, globalTime);
      gl.uniform1f(U.prop.uShadowTexel, 1.0 / q.shadowSize);
      gl.uniform1i(U.prop.uShadowTaps, q.shadowTaps);
      gl.uniform1i(U.prop.uShadowMap, 0);
      gl.uniform1f(U.prop.uNightFactor, w.night);
      gl.uniform1f(U.prop.uHeadlampOn, w.headlamp);
      gl.uniform3fv(U.prop.uHeadlampPos, hlPos);
      gl.uniform3fv(U.prop.uHeadlampDir, hlDir);

      for (const key of ['trees', 'rocks', 'chalets', 'pylons', 'flags', 'gates']) {
        const pr = propRenderers[key];
        if (pr.activeCount > 0) {
          if (key === 'flags' || key === 'trees') gl.disable(gl.CULL_FACE);
          else gl.enable(gl.CULL_FACE);
          gl.bindVertexArray(pr.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, pr.indexCount, gl.UNSIGNED_SHORT, 0, pr.activeCount);
        }
      }
      gl.bindVertexArray(null);
      gl.enable(gl.CULL_FACE);

      // 2E. Articulated 16-Node Skier
      gl.useProgram(progs.skier);
      gl.uniformMatrix4fv(U.skier.uViewProj, false, viewProjMat);
      gl.uniformMatrix4fv(U.skier.uLightViewProj, false, lightViewProjMat);
      gl.uniform3fv(U.skier.uCamPos, camPos);
      gl.uniform3f(U.skier.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.skier.uSunColor, w.sunCol);
      gl.uniform3fv(U.skier.uSkyAmbient, w.skyAmb);
      gl.uniform3fv(U.skier.uGroundAmbient, w.groundAmb);
      gl.uniform3fv(U.skier.uFogColor, w.fogCol);
      gl.uniform1f(U.skier.uFogDensity, w.fogDensity);
      gl.uniform1f(U.skier.uTime, globalTime);
      gl.uniform1f(U.skier.uShadowTexel, 1.0 / q.shadowSize);
      gl.uniform1i(U.skier.uShadowTaps, q.shadowTaps);
      gl.uniform1i(U.skier.uShadowMap, 0);
      skierModel.render(
        gl, progs.skier,
        U.skier.uModel, U.skier.uPartColor, U.skier.uPartSpec, U.skier.uPartEmissive,
        (mode === 'play' && cameraMode === 1)
      );

      // 2F. Powder & Snowflakes Instanced Particles
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(progs.particle);
      gl.uniformMatrix4fv(U.particle.uViewProj, false, viewProjMat);
      gl.uniform3fv(U.particle.uCamPos, camPos);
      gl.uniform3fv(U.particle.uSunColor, w.sunCol);
      gl.uniform3fv(U.particle.uSkyAmbient, w.skyAmb);
      gl.uniform3fv(U.particle.uFogColor, w.fogCol);
      gl.uniform1f(U.particle.uFogDensity, w.fogDensity);

      gl.bindVertexArray(pVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, pInstPosVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pPosSizeArr.subarray(0, q.maxParticles * 4));
      gl.bindBuffer(gl.ARRAY_BUFFER, pInstAlphaVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pAlphaArr.subarray(0, q.maxParticles));
      gl.drawElementsInstanced(gl.TRIANGLES, pMesh.indexCount, gl.UNSIGNED_SHORT, 0, q.maxParticles);
      gl.bindVertexArray(null);

      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);

      // 3. Update HUD Telemetry & Toasts
      if (mode === 'play' || mode === 'drone') {
        const zone = AlpinePhysics.ZONES[st.zoneId];
        el.hudAlt.textContent = `${AlpineTerrain.getAltitudeMeters(st.y).toLocaleString('fr-FR')} m`;
        el.hudTime.textContent = formatTime(st.runTime);
        el.hudGates.textContent = `${st.gatesPassed} / 18`;
        const progPct = AlpineMath.clamp((zone.startZ - st.z) / (zone.startZ - zone.finishZ) * 100, 0, 100);
        el.hudProgress.style.width = `${progPct.toFixed(1)}%`;

        el.hudSpeed.textContent = Math.round(st.speedKmh);
        el.hudStance.textContent = !st.grounded
          ? (st.grabType ? `AIR • ${st.grabType.toUpperCase()}` : 'EN L\'AIR')
          : (st.brake > 0.2 ? 'FREINAGE' : (st.tuck ? 'SCHUSS AÉRO' : (st.carveAbs > 0.3 ? 'CARVING' : 'GLISSE')));
        el.hudAirTime.textContent = `AIR ${st.airTime.toFixed(1)} s`;

        const stab = Math.round(st.stability);
        el.hudGforceTxt.textContent = `${stab}%`;
        el.hudGforceFill.style.width = `${stab}%`;
        el.hudGforceFill.style.backgroundColor = stab > 55 ? '#10b981' : (stab > 28 ? '#fbbf24' : '#ef4444');

        el.hudScore.textContent = st.score.toLocaleString('fr-FR');
        el.hudMult.textContent = `x${st.comboMultiplier.toFixed(1)}`;

        // Live Trick Banner while airborne
        if (!st.grounded && st.trickPoints > 0) {
          el.hudTrickBox.classList.remove('hidden');
          el.hudTrickName.textContent = st.trickLabel || 'BIG AIR';
          el.hudTrickPts.textContent = `+${st.trickPoints.toLocaleString('fr-FR')} PTS`;
        } else {
          el.hudTrickBox.classList.add('hidden');
        }

        // Dynamic speed vignette & G-force flash
        el.vignette.style.opacity = (0.28 + AlpineMath.clamp(st.speedKmh / 145, 0, 0.55)).toFixed(2);
        el.gforceFlash.style.boxShadow = st.gForceFlash > 0.02
          ? `inset 0 0 95px rgba(239, 68, 68, ${(st.gForceFlash * 0.72).toFixed(2)})`
          : 'inset 0 0 90px rgba(239, 68, 68, 0)';

        // Expire toasts
        for (let i = toastList.length - 1; i >= 0; i--) {
          toastList[i].ttl -= dt;
          if (toastList[i].ttl <= 0) {
            toastList[i].node.remove();
            toastList.splice(i, 1);
          }
        }
      }
    }

    requestAnimationFrame(frame);
  }

  return { boot };
})();

window.addEventListener('DOMContentLoaded', AlpineGame.boot);
