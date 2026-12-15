/* src/game.js — Minimalist 3D ski engine with toroidal 3D snow deformation, 5 smoothly-blended themes, and Chromebook FPS governor */
const AlpineGame = (() => {
  const THEMES = [
    {
      name: 'Zénith',
      zenith: [0.16, 0.42, 0.78],
      horizon: [0.76, 0.88, 0.99],
      sunCol: [1.14, 1.10, 1.00],
      skyAmb: [0.42, 0.58, 0.82],
      groundAmb: [0.28, 0.36, 0.46],
      fogCol: [0.77, 0.88, 0.98],
      sunDir: [0.64, 0.56, -0.38],
      fogDensity: 0.00115,
      night: 0.0,
      whiteout: 0.0,
      headlamp: 0.0
    },
    {
      name: 'Golden Hour',
      zenith: [0.17, 0.26, 0.50],
      horizon: [0.97, 0.65, 0.41],
      sunCol: [1.32, 0.72, 0.35],
      skyAmb: [0.38, 0.36, 0.54],
      groundAmb: [0.26, 0.21, 0.25],
      fogCol: [0.90, 0.63, 0.44],
      sunDir: [-0.82, 0.22, -0.46],
      fogDensity: 0.00145,
      night: 0.10,
      whiteout: 0.0,
      headlamp: 0.0
    },
    {
      name: 'Crépuscule',
      zenith: [0.12, 0.16, 0.34],
      horizon: [0.82, 0.50, 0.56],
      sunCol: [0.94, 0.58, 0.62],
      skyAmb: [0.30, 0.29, 0.48],
      groundAmb: [0.19, 0.18, 0.27],
      fogCol: [0.66, 0.46, 0.54],
      sunDir: [0.75, 0.18, -0.52],
      fogDensity: 0.00165,
      night: 0.35,
      whiteout: 0.0,
      headlamp: 0.0
    },
    {
      name: 'Minuit',
      zenith: [0.025, 0.055, 0.135],
      horizon: [0.08, 0.17, 0.27],
      sunCol: [0.34, 0.46, 0.66],
      skyAmb: [0.13, 0.23, 0.35],
      groundAmb: [0.08, 0.12, 0.18],
      fogCol: [0.075, 0.155, 0.245],
      sunDir: [0.42, 0.54, -0.52],
      fogDensity: 0.00175,
      night: 1.0,
      whiteout: 0.0,
      headlamp: 1.0
    },
    {
      name: 'Jour Blanc',
      zenith: [0.64, 0.70, 0.77],
      horizon: [0.85, 0.88, 0.92],
      sunCol: [0.56, 0.59, 0.64],
      skyAmb: [0.60, 0.65, 0.71],
      groundAmb: [0.48, 0.52, 0.58],
      fogCol: [0.85, 0.88, 0.92],
      sunDir: [0.25, 0.82, -0.25],
      fogDensity: 0.0054,
      night: 0.0,
      whiteout: 1.0,
      headlamp: 0.0
    }
  ];

  // Quality presets: Auto starts Balanced and adapts on Chromebook
  const QUALITIES = [
    { label: 'Auto',  maxDpr: 1.15, shadowSize: 768,  shadowTaps: 2, drawRadius: 280, maxParticles: 240, snowRate: 80 },
    { label: 'Éco',   maxDpr: 0.90, shadowSize: 512,  shadowTaps: 1, drawRadius: 200, maxParticles: 110, snowRate: 40 },
    { label: 'Haute', maxDpr: 1.60, shadowSize: 1536, shadowTaps: 4, drawRadius: 390, maxParticles: 480, snowRate: 150 }
  ];

  const TOROID_SPAN = 96.0;
  const DEFORM_TEX_SIZE = 1024;

  function boot() {
    const canvas = document.getElementById('gl-canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });

    if (!gl) {
      document.body.innerHTML = '<p style="padding:32px;color:#fff;font-family:sans-serif">WebGL2 est requis pour exécuter ce jeu.</p>';
      return;
    }

    const progs = AlpineShaders.buildAllPrograms(gl);

    function getUniforms(prog, list) {
      const u = {};
      for (const n of list) u[n] = gl.getUniformLocation(prog, n);
      return u;
    }

    const U = {
      stamp: getUniforms(progs.stamp, ['uP0', 'uP1', 'uHalfWidth', 'uDepth', 'uBerm', 'uBermBias', 'uWrapShift']),
      sky: getUniforms(progs.sky, ['uInvViewProj', 'uCamPos', 'uSunDir', 'uZenithColor', 'uHorizonColor', 'uSunColor', 'uTime', 'uNightFactor', 'uWhiteoutFactor']),
      terrain: getUniforms(progs.terrain, ['uMapA', 'uMapB', 'uMapC', 'uMapD', 'uAnchorXZ', 'uSkierPos', 'uViewProj', 'uLightViewProj', 'uNoiseTex', 'uSnowDeformTex', 'uCamPos', 'uSunDir', 'uSunColor', 'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogDensity', 'uShadowTexel', 'uShadowTaps', 'uShadowMap', 'uHeadlampOn', 'uHeadlampPos', 'uHeadlampDir']),
      prop: getUniforms(progs.prop, ['uViewProj', 'uLightViewProj', 'uCamPos', 'uSunDir', 'uSunColor', 'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogDensity', 'uShadowTexel', 'uShadowTaps', 'uShadowMap', 'uNightFactor', 'uHeadlampOn', 'uHeadlampPos', 'uHeadlampDir']),
      shadowStd: getUniforms(progs.shadowStd, ['uLightMVP']),
      shadowTerrain: getUniforms(progs.shadowTerrain, ['uMapA', 'uMapB', 'uMapC', 'uMapD', 'uAnchorXZ', 'uSkierPos', 'uLightViewProj', 'uNoiseTex']),
      shadowProp: getUniforms(progs.shadowProp, ['uLightViewProj']),
      skier: getUniforms(progs.skier, ['uModel', 'uViewProj', 'uLightViewProj', 'uCamPos', 'uSunDir', 'uSunColor', 'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogDensity', 'uShadowTexel', 'uShadowTaps', 'uShadowMap', 'uPartColor', 'uPartSpec']),
      particle: getUniforms(progs.particle, ['uViewProj', 'uCamPos', 'uSunColor', 'uSkyAmbient', 'uFogColor', 'uFogDensity']),
      water: getUniforms(progs.water, ['uViewProj', 'uCamPos', 'uSunDir', 'uSunColor', 'uZenithColor', 'uHorizonColor', 'uFogColor', 'uFogDensity', 'uTime'])
    };

    // 1. Shared CPU/GPU 256x256 R8 Noise Texture
    const noiseTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, AlpineMath.NOISE_TABLE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // 2. Toroidal 1024x1024 RGBA8 Snow Deformation FBO (R: depression, G: lateral powder berm)
    const deformTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, deformTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, DEFORM_TEX_SIZE, DEFORM_TEX_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.bindTexture(gl.TEXTURE_2D, null);

    const deformFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, deformFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, deformTex, 0);
    gl.viewport(0, 0, DEFORM_TEX_SIZE, DEFORM_TEX_SIZE);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Stamp Brush Unit Quad VAO ([-1..1] x [0..1])
    const stampVao = gl.createVertexArray();
    gl.bindVertexArray(stampVao);
    const stampVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, stampVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // 3. Sky Quad VAO
    const skyVao = gl.createVertexArray();
    gl.bindVertexArray(skyVao);
    const skyVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // 4. Follower Terrain Grid + Props + Skier + Particles
    const terrainGrid = AlpineTerrain.createFollowerGrid(gl);
    const distantGrid = AlpineTerrain.createDistantGrid(gl);
    const skierModel = AlpineSkier.buildHierarchy(gl);
    skierModel.setAppearance(AlpineShop.getAppearance());

    function createInstancedProp(meshData, maxCount) {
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

      const instData = new Float32Array(maxCount * 8);
      const instVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribDivisor(4, 1);
      gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
      gl.vertexAttribDivisor(5, 1);
      gl.bindVertexArray(null);

      return { vao, indexCount: meshData.indexCount, instVbo, instData, maxCount, active: 0 };
    }

    const props = {
      trees:       createInstancedProp(AlpineMeshes.createPineTreeMesh(), 2600),
      rocks:       createInstancedProp(AlpineMeshes.createRockMesh(19), 520),
      chalets:     createInstancedProp(AlpineMeshes.createChaletMesh(), 40),
      stations:    createInstancedProp(AlpineMeshes.createStationMesh(), 4),
      lakes:       createInstancedProp(AlpineMeshes.createLakeMesh(), 18),
      groomers:    createInstancedProp(AlpineMeshes.createGroomerMesh(), 8),
      pylons:      createInstancedProp(AlpineMeshes.createPylonMesh(), 40),
      cables:      createInstancedProp(AlpineMeshes.createCableMesh(), 80),
      chairs:      createInstancedProp(AlpineMeshes.createChairMesh(), 80),
      checkpoints: createInstancedProp(AlpineMeshes.createCheckpointMesh(), 32),
      markers:     createInstancedProp(AlpineMeshes.createMarkerMesh(), 480),
      sideNets:    createInstancedProp(AlpineMeshes.createSideNetMesh(), 520),
      treeNets:    createInstancedProp(AlpineMeshes.createTreeNetMesh(), 120),
      rails:       createInstancedProp(AlpineMeshes.createRailMesh(), 48),
      ramps:       createInstancedProp(AlpineMeshes.createRampMesh(), 36)
    };
    const PROP_KEYS = ['trees', 'rocks', 'chalets', 'stations', 'lakes', 'groomers', 'pylons', 'cables', 'chairs', 'checkpoints', 'markers', 'sideNets', 'treeNets', 'rails', 'ramps'];
    const SHADOW_PROP_KEYS = ['trees', 'rocks', 'chalets', 'stations', 'lakes', 'groomers', 'pylons', 'chairs', 'checkpoints', 'rails', 'ramps'];

    // Cache GPU des tunnels souterrains continus (1 seul VAO par tunnel, zéro couture, 100% enfoui dans le sol!)
    const worldTunnelCache = new Map();
    let activeWorldTunnels = [];
    function syncWorldTunnels(cx, cz, radius) {
      const specs = AlpineTerrain.getVisibleTunnelSpecs(cx, cz, radius);
      const list = [];
      for (let i = 0; i < specs.length; i++) {
        const sp = specs[i];
        let entry = worldTunnelCache.get(sp.id);
        if (!entry) {
          if (worldTunnelCache.size >= 8) {
            const oldKey = worldTunnelCache.keys().next().value;
            worldTunnelCache.delete(oldKey);
          }
          const mesh = AlpineMeshes.createWorldTunnelMesh(sp.slices, AlpineTerrain.getBaseHeight);
          entry = createInstancedProp(mesh, 1);
          entry.instData.set([0, 0, 0, 1, 0, 0, 0, 0]);
          gl.bindBuffer(gl.ARRAY_BUFFER, entry.instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, entry.instData);
          entry.active = 1;
          worldTunnelCache.set(sp.id, entry);
        }
        list.push(entry);
      }
      activeWorldTunnels = list;
    }


    // Transparent reflective Alpine lake water disc VAO
    const MAX_LAKES = 24;
    const waterDiscVerts = [0, 0];
    const waterDiscIdx = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      waterDiscVerts.push(Math.cos(a), Math.sin(a));
      if (i > 0) waterDiscIdx.push(0, i, i + 1);
    }
    const waterVao = gl.createVertexArray();
    gl.bindVertexArray(waterVao);
    const wVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, wVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(waterDiscVerts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const wIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(waterDiscIdx), gl.STATIC_DRAW);
    const waterInstData = new Float32Array(MAX_LAKES * 4);
    const waterInstVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, waterInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, waterInstData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    let activeWaterLakes = 0;

    const MAX_PARTICLES = 620;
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

    const pPosSize = new Float32Array(MAX_PARTICLES * 4);
    const pAlpha = new Float32Array(MAX_PARTICLES);
    const pVel = new Float32Array(MAX_PARTICLES * 3);
    const pLife = new Float32Array(MAX_PARTICLES);
    const pMaxLife = new Float32Array(MAX_PARTICLES);

    const pPosVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pPosVbo);
    gl.bufferData(gl.ARRAY_BUFFER, pPosSize.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    const pAlphaVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pAlphaVbo);
    gl.bufferData(gl.ARRAY_BUFFER, pAlpha.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);

    let pCursor = 0;
    function spawnPowder(x, y, z, vx, vy, vz, size, life) {
      const i = pCursor;
      pCursor = (pCursor + 1) % MAX_PARTICLES;
      pPosSize[i * 4 + 0] = x; pPosSize[i * 4 + 1] = y; pPosSize[i * 4 + 2] = z; pPosSize[i * 4 + 3] = size;
      pVel[i * 3 + 0] = vx; pVel[i * 3 + 1] = vy; pVel[i * 3 + 2] = vz;
      pLife[i] = life;
      pMaxLife[i] = life;
      pAlpha[i] = 0.85;
    }

    // Shadow Map FBO
    let shadowFbo = null, shadowTex = null, shadowSizeNow = 0;
    function ensureShadowMap(sz) {
      if (sz === shadowSizeNow && shadowFbo) return;
      if (shadowTex) gl.deleteTexture(shadowTex);
      if (shadowFbo) gl.deleteFramebuffer(shadowFbo);

      shadowTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, sz, sz, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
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
      shadowSizeNow = sz;
    }

    // Toroidal Clear & Continuous Ski Stamping Helpers
    const remotes = new Map(); // joueurs distants (multijoueur P2P)
    let prevClearX = 0, prevClearZ = -20;

    function resetSnowDeform(cx, cz) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, deformFbo);
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, DEFORM_TEX_SIZE, DEFORM_TEX_SIZE);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      prevClearX = cx;
      prevClearZ = cz;
      localTrk.L = null;
      localTrk.R = null;
      for (const r of remotes.values()) { r.trk.L = null; r.trk.R = null; }
    }

    function clearToroidSpan(axis, w0, w1, fixedX0, fixedX1) {
      const a = Math.min(w0, w1);
      const b = Math.max(w0, w1);
      if (b - a < 0.05) return;
      if (b - a >= TOROID_SPAN) {
        gl.disable(gl.SCISSOR_TEST);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }
      const modA = ((a % TOROID_SPAN) + TOROID_SPAN) % TOROID_SPAN;
      const p0 = Math.floor((modA / TOROID_SPAN) * DEFORM_TEX_SIZE);
      const lenPx = Math.ceil(((b - a) / TOROID_SPAN) * DEFORM_TEX_SIZE) + 3;

      gl.enable(gl.SCISSOR_TEST);
      const slices = (p0 + lenPx <= DEFORM_TEX_SIZE)
        ? [[p0, lenPx]]
        : [[p0, DEFORM_TEX_SIZE - p0], [0, p0 + lenPx - DEFORM_TEX_SIZE]];

      for (const [start, count] of slices) {
        if (count <= 0) continue;
        if (axis === 0) gl.scissor(start, 0, count, DEFORM_TEX_SIZE);
        else gl.scissor(0, start, DEFORM_TEX_SIZE, count);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.disable(gl.SCISSOR_TEST);
    }

    function updateToroidWindow(cx, cz) {
      const dx = cx - prevClearX;
      const dz = cz - prevClearZ;
      if (Math.abs(dx) < 0.2 && Math.abs(dz) < 0.2) return;

      gl.bindFramebuffer(gl.FRAMEBUFFER, deformFbo);
      gl.viewport(0, 0, DEFORM_TEX_SIZE, DEFORM_TEX_SIZE);
      gl.clearColor(0, 0, 0, 1);

      const half = TOROID_SPAN * 0.5;
      if (Math.abs(dx) >= 0.2) {
        if (dx > 0) clearToroidSpan(0, prevClearX + half, cx + half);
        else clearToroidSpan(0, cx - half, prevClearX - half);
        prevClearX = cx;
      }
      if (Math.abs(dz) >= 0.2) {
        if (dz > 0) clearToroidSpan(1, prevClearZ + half, cz + half);
        else clearToroidSpan(1, cz - half, prevClearZ - half);
        prevClearZ = cz;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function stampTrackSegment(p0, p1, halfW, depth, berm, bias) {
      const midX = (p0[0] + p1[0]) * 0.5;
      const midZ = (p0[2] + p1[2]) * 0.5;
      const bx = Math.floor(midX / TOROID_SPAN) * TOROID_SPAN;
      const bz = Math.floor(midZ / TOROID_SPAN) * TOROID_SPAN;

      gl.uniform2f(U.stamp.uP0, p0[0], p0[2]);
      gl.uniform2f(U.stamp.uP1, p1[0], p1[2]);
      gl.uniform1f(U.stamp.uHalfWidth, halfW);
      gl.uniform1f(U.stamp.uDepth, depth);
      gl.uniform1f(U.stamp.uBerm, berm);
      gl.uniform1f(U.stamp.uBermBias, bias);

      const minX = Math.min(p0[0], p1[0]) - halfW - 0.5 - bx;
      const maxX = Math.max(p0[0], p1[0]) + halfW + 0.5 - bx;
      const minZ = Math.min(p0[2], p1[2]) - halfW - 0.5 - bz;
      const maxZ = Math.max(p0[2], p1[2]) + halfW + 0.5 - bz;

      const xShifts = [0];
      if (minX < 0) xShifts.push(-TOROID_SPAN);
      if (maxX > TOROID_SPAN) xShifts.push(TOROID_SPAN);
      const zShifts = [0];
      if (minZ < 0) zShifts.push(-TOROID_SPAN);
      if (maxZ > TOROID_SPAN) zShifts.push(TOROID_SPAN);

      for (let ix = 0; ix < xShifts.length; ix++) {
        for (let iz = 0; iz < zShifts.length; iz++) {
          gl.uniform2f(U.stamp.uWrapShift, bx + xShifts[ix], bz + zShifts[iz]);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
    }

    const localTrk = { L: null, R: null };
    function stampSkis(st, model = skierModel, trk = localTrk) {
      if (!st.grounded || st.grinding) {
        trk.L = null;
        trk.R = null;
        return;
      }
      const curL = model.getSkiContactWorld(true);
      const curR = model.getSkiContactWorld(false);
      if (!trk.L || !trk.R) {
        trk.L = curL;
        trk.R = curR;
        return;
      }
      const prevSkiL = trk.L, prevSkiR = trk.R;

      const dL = Math.hypot(curL[0] - prevSkiL[0], curL[2] - prevSkiL[2]);
      const dR = Math.hypot(curR[0] - prevSkiR[0], curR[2] - prevSkiR[2]);
      if (dL < 0.04 && dR < 0.04) return;
      if (dL > 8 || dR > 8) { trk.L = curL; trk.R = curR; return; }

      const depth = AlpineMath.clamp(0.45 + st.snowSink * 1.65 + st.compression * 0.45, 0.34, 0.98) * (st.powderDepth > 0.05 ? 1 : 0.3);
      const berm  = AlpineMath.clamp(0.38 + st.carveAbs * 0.52 + st.brake * 0.55 + st.compression * 0.35, 0.25, 1.0);
      const halfW = 0.25 + st.carveAbs * 0.14 + st.brake * 0.22;
      const bias  = st.steer * 0.85;

      gl.bindFramebuffer(gl.FRAMEBUFFER, deformFbo);
      gl.viewport(0, 0, DEFORM_TEX_SIZE, DEFORM_TEX_SIZE);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(progs.stamp);
      gl.bindVertexArray(stampVao);

      stampTrackSegment(prevSkiL, curL, halfW, depth, berm, bias);
      stampTrackSegment(prevSkiR, curR, halfW, depth, berm, bias);

      gl.bindVertexArray(null);
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      trk.L = curL;
      trk.R = curR;
    }

    // Suspension / amortisseur caméra 3e personne (ressort amorti)
    let camSpringY = 0, camSpringVel = 0, camShake = 0, camFovKick = 0, camRoll = 0, camLatOff = 0;
    const camBase = [0, 606, -10];

    // Physics + Callbacks
    const physics = AlpinePhysics.createEngine({
      onJump: () => { AlpineAudio.playPowderThump(0.25); camSpringVel += 1.8; },
      onRail: () => { AlpineAudio.playRail(); camSpringVel -= 2.2; },
      onTrick: (label, pts) => { AlpineShop.addPoints(pts); refreshBankUI(); AlpineAudio.playTrick(); showToast(`${label}  +${pts}`); },
      onLand: (impactRel) => {
        AlpineAudio.playPowderThump(AlpineMath.clamp(impactRel / 16, 0.22, 1.0));
        // Intensité réelle de l'atterrissage : doux (0.15) -> moyen (0.6) -> dur (1.5)
        const hardness = AlpineMath.clamp((impactRel - 2.0) / 14.0, 0.12, 1.5);
        camSpringVel -= (1.8 + hardness * 7.2);
        camShake = Math.min(1.0, camShake + Math.max(0, hardness - 0.45) * 0.42);
        camFovKick = Math.min(0.09, camFovKick + hardness * 0.042);
        const st = physics.state;
        const count = Math.min(20, Math.round(8 + impactRel));
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 1.5 + Math.random() * 5.0;
          spawnPowder(
            st.x + (Math.random() - 0.5) * 0.8,
            st.y + 0.15,
            st.z + (Math.random() - 0.5) * 0.8,
            Math.cos(a) * sp + st.vx * 0.2,
            1.6 + Math.random() * 3.0,
            Math.sin(a) * sp + st.vz * 0.2,
            0.18 + Math.random() * 0.20,
            0.55 + Math.random() * 0.45
          );
        }
      }
    });
    physics.reset(true);
    resetSnowDeform(physics.state.x, physics.state.z);

    // State & Theme Blending
    let mode = 'menu'; // 'menu' | 'play'
    let themeIdx = 0;
    let qualityIdx = 0; // 0: Auto, 1: Éco, 2: Haute
    let cameraMode = 0; // 0: Poursuite, 1: GoPro
    let touchOn = ('ontouchstart' in window) && window.innerWidth < 1024;

    const liveTheme = {
      zenith: [...THEMES[0].zenith],
      horizon: [...THEMES[0].horizon],
      sunCol: [...THEMES[0].sunCol],
      skyAmb: [...THEMES[0].skyAmb],
      groundAmb: [...THEMES[0].groundAmb],
      fogCol: [...THEMES[0].fogCol],
      sunDir: [...THEMES[0].sunDir],
      fogDensity: THEMES[0].fogDensity,
      night: THEMES[0].night,
      whiteout: THEMES[0].whiteout,
      headlamp: THEMES[0].headlamp
    };

    function blendTheme(dt) {
      const t = THEMES[themeIdx];
      const rate = 4.8;
      for (let i = 0; i < 3; i++) {
        liveTheme.zenith[i]    = AlpineMath.damp(liveTheme.zenith[i], t.zenith[i], rate, dt);
        liveTheme.horizon[i]   = AlpineMath.damp(liveTheme.horizon[i], t.horizon[i], rate, dt);
        liveTheme.sunCol[i]    = AlpineMath.damp(liveTheme.sunCol[i], t.sunCol[i], rate, dt);
        liveTheme.skyAmb[i]    = AlpineMath.damp(liveTheme.skyAmb[i], t.skyAmb[i], rate, dt);
        liveTheme.groundAmb[i] = AlpineMath.damp(liveTheme.groundAmb[i], t.groundAmb[i], rate, dt);
        liveTheme.fogCol[i]    = AlpineMath.damp(liveTheme.fogCol[i], t.fogCol[i], rate, dt);
        liveTheme.sunDir[i]    = AlpineMath.damp(liveTheme.sunDir[i], t.sunDir[i], rate, dt);
      }
      liveTheme.fogDensity = AlpineMath.damp(liveTheme.fogDensity, t.fogDensity, rate, dt);
      liveTheme.night      = AlpineMath.damp(liveTheme.night, t.night, rate, dt);
      liveTheme.whiteout   = AlpineMath.damp(liveTheme.whiteout, t.whiteout, rate, dt);
      liveTheme.headlamp   = AlpineMath.damp(liveTheme.headlamp, t.headlamp, rate, dt);
    }

    // UI Bindings
    const el = {
      menu: document.getElementById('menu'),
      hud: document.getElementById('hud'),
      touch: document.getElementById('touch-ui'),
      fps: document.getElementById('hud-fps'),
      speed: document.getElementById('hud-speed'),
      alt: document.getElementById('hud-alt'),
      score: document.getElementById('hud-score'),
      toast: document.getElementById('trick-toast'),
      scoreboard: document.getElementById('scoreboard'),
      hint: document.getElementById('hud-hint'),
      btnMouseHud: document.getElementById('btn-mouse-hud'),
      btnThemeHud: document.getElementById('btn-theme-hud'),
      btnCamHud: document.getElementById('btn-cam-hud'),
      btnResetHud: document.getElementById('btn-reset-hud'),
      btnSound: document.getElementById('btn-sound'),
      mouseBar: document.getElementById('mouse-bar'),
      mouseDot: document.getElementById('mouse-dot')
    };

    function setTheme(idx) {
      themeIdx = (idx + THEMES.length) % THEMES.length;
      el.btnThemeHud.textContent = `${THEMES[themeIdx].name} [T]`;
      document.querySelectorAll('#menu-themes .pill').forEach(p => {
        p.classList.toggle('active', Number(p.dataset.theme) === themeIdx);
      });
    }

    function startSki() {
      AlpineAudio.init();
      mode = 'play';
      nextCpIdx = 1;
      physics.reset(true);
      offsetSpawn();
      camSpringY = 0; camSpringVel = 0; camShake = 0; camFovKick = 0; camRoll = 0; camLatOff = 0;
      camBase[0] = physics.state.x; camBase[1] = physics.state.y + 3.2; camBase[2] = physics.state.z + 6.5;
      resetSnowDeform(physics.state.x, physics.state.z);
      shopEl.modal.classList.add('hidden');
      setEl.modal.classList.add('hidden');
      el.menu.classList.add('hidden');
      el.hud.classList.remove('hidden');
      el.touch.classList.toggle('hidden', !touchOn);
      el.hint.style.opacity = '1';
      setTimeout(() => { if (mode === 'play') el.hint.style.opacity = '0.35'; }, 6000);
    }

    function backToMenu() {
      mode = 'menu';
      physics.reset(true);
      resetSnowDeform(physics.state.x, physics.state.z);
      el.hud.classList.add('hidden');
      el.touch.classList.add('hidden');
      el.menu.classList.remove('hidden');
    }

    let toastTimer = 0;
    let nextCpIdx = 1;
    function showToast(msg) {
      el.toast.textContent = msg;
      el.toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2100);
    }

    function toggleCam() {
      cameraMode = (cameraMode + 1) % 2;
      el.btnCamHud.textContent = cameraMode === 0 ? 'Vue [C]' : 'GoPro [C]';
    }

    document.querySelectorAll('#menu-themes .pill').forEach(btn => {
      btn.addEventListener('click', () => setTheme(Number(btn.dataset.theme)));
    });
    document.getElementById('btn-play').addEventListener('click', startSki);
    document.getElementById('btn-menu-hud').addEventListener('click', backToMenu);
    document.getElementById('btn-theme-hud').addEventListener('click', () => setTheme(themeIdx + 1));
    document.getElementById('btn-cam-hud').addEventListener('click', toggleCam);
    document.getElementById('btn-reset-hud').addEventListener('click', () => {
      physics.reset(false);
      resetSnowDeform(physics.state.x, physics.state.z);
    });
    // ===== Réglages persistants =====
    const RENDER_DISTS = [
      { radius: 360,  far: 6500,  fogScale: 0.42 },
      { radius: 560,  far: 9500,  fogScale: 0.26 },
      { radius: 780,  far: 11500, fogScale: 0.17 },
      { radius: 1040, far: 13000, fogScale: 0.11 }
    ];
    const PARTICLE_MULT = [0.45, 1.0, 1.65];
    const CAM_DYN_MULT  = [0.45, 1.0, 1.45];

    const settings = { quality: 0, renderDist: 1, shadows: 1, particles: 1, camDyn: 1, mouseCtrl: 0 };
    try {
      const raw = localStorage.getItem('poudreuse.settings.v1');
      if (raw) Object.assign(settings, JSON.parse(raw));
    } catch (_) {}
    qualityIdx = AlpineMath.clamp(settings.quality | 0, 0, 2);

    const setEl = {
      btn: document.getElementById('btn-settings'),
      modal: document.getElementById('settings-modal'),
      close: document.getElementById('settings-close')
    };
    function saveSettings() {
      try { localStorage.setItem('poudreuse.settings.v1', JSON.stringify(settings)); } catch (_) {}
    }
    function syncMouseUI() {
      const on = !!settings.mouseCtrl;
      if (el.btnMouseHud) el.btnMouseHud.textContent = on ? 'Souris : On [M]' : 'Souris [M]';
      if (el.mouseBar) el.mouseBar.classList.toggle('hidden', !on);
      if (!on) { mouseState.axisX = 0; mouseState.tuck = false; mouseState.brake = false; mouseState.jump = false; }
    }
    function toggleMouseCtrl() {
      settings.mouseCtrl = settings.mouseCtrl ? 0 : 1;
      saveSettings();
      syncSettingsUI();
      if (mode === 'play') showToast(settings.mouseCtrl ? 'Contrôle souris activé (Clic G : Saut • Clic D : Frein)' : 'Contrôle clavier');
    }
    function syncSettingsUI() {
      document.querySelectorAll('.set-opts').forEach(grp => {
        const k = grp.dataset.set;
        grp.querySelectorAll('button').forEach(b => {
          b.classList.toggle('active', Number(b.dataset.val) === Number(settings[k]));
        });
      });
      syncMouseUI();
    }
    document.querySelectorAll('.set-opts').forEach(grp => {
      const k = grp.dataset.set;
      grp.querySelectorAll('button').forEach(b => {
        b.addEventListener('click', () => {
          settings[k] = Number(b.dataset.val);
          if (k === 'quality') { qualityIdx = settings.quality; renderScale = 1.0; resizeCanvas(); }
          if (k === 'renderDist') { lastPropCellKey = ''; }
          saveSettings();
          syncSettingsUI();
        });
      });
    });
    if (el.btnMouseHud) el.btnMouseHud.addEventListener('click', toggleMouseCtrl);
    setEl.btn.addEventListener('click', () => { syncSettingsUI(); setEl.modal.classList.remove('hidden'); });
    setEl.close.addEventListener('click', () => setEl.modal.classList.add('hidden'));
    setEl.modal.addEventListener('click', (e) => { if (e.target === setEl.modal) setEl.modal.classList.add('hidden'); });
    const mouseState = { axisX: 0, tuck: false, brake: false, jump: false };
    syncSettingsUI();
    el.btnSound.addEventListener('click', () => {
      AlpineAudio.init();
      const m = AlpineAudio.setMuted(!AlpineAudio.isMuted());
      el.btnSound.textContent = m ? 'Son : Coupé' : 'Son : Activé';
    });


    // ===== Banque & Boutique =====
    const shopEl = {
      btn: document.getElementById('btn-shop'),
      modal: document.getElementById('shop-modal'),
      bank: document.getElementById('shop-bank'),
      body: document.getElementById('shop-body'),
      close: document.getElementById('shop-close')
    };
    let shopTab = 'skis';

    function refreshBankUI() {
      const b = AlpineShop.getSave().bank.toLocaleString('fr-FR');
      shopEl.btn.textContent = `Boutique · ${b} pts`;
      shopEl.bank.textContent = `${b} pts`;
    }
    function applyLocalAppearance() {
      skierModel.setAppearance(AlpineShop.getAppearance());
      if (AlpineNet.isActive()) AlpineNet.sendMeta();
    }
    function renderShop() {
      const sv = AlpineShop.getSave();
      refreshBankUI();
      document.querySelectorAll('#shop-tabs .pill').forEach(b => b.classList.toggle('active', b.dataset.tab === shopTab));
      shopEl.body.classList.toggle('upg-list', shopTab === 'upgrades');

      if (shopTab === 'skis' || shopTab === 'chars') {
        const isSki = shopTab === 'skis';
        const list = isSki ? AlpineShop.SKI_SKINS : AlpineShop.CHAR_SKINS;
        const owned = isSki ? sv.ownedSkis : sv.ownedChars;
        const cur = isSki ? sv.ski : sv.char;
        shopEl.body.innerHTML = list.map(it => {
          const isOwned = owned.includes(it.id);
          const isEq = cur === it.id;
          const canBuy = sv.bank >= it.price;
          const lbl = isEq ? 'Équipé' : (isOwned ? 'Équiper' : `${it.price.toLocaleString('fr-FR')} pts`);
          const cls = `shop-item${isEq ? ' equipped' : ''}${!isOwned && !canBuy ? ' locked' : ''}`;
          return `<button type="button" class="${cls}" data-id="${it.id}">
            <span class="shop-swatch" style="background:${it.hex}"></span>
            <span class="shop-name">${it.name}</span>
            <span class="shop-tag">${it.tag || ''}</span>
            <span class="shop-price">${lbl}</span>
          </button>`;
        }).join('');
        shopEl.body.querySelectorAll('.shop-item').forEach(btn => {
          btn.addEventListener('click', () => {
            const res = isSki ? AlpineShop.buyOrEquipSki(btn.dataset.id) : AlpineShop.buyOrEquipChar(btn.dataset.id);
            if (res.ok) {
              if (res.bought) AlpineAudio.playCheckpoint();
              applyLocalAppearance();
              renderShop();
            }
          });
        });
      } else {
        shopEl.body.innerHTML = AlpineShop.UPGRADES.map(u => {
          const lv = sv.upg[u.id] || 0;
          const max = u.costs.length;
          const cost = lv < max ? u.costs[lv] : 0;
          const can = lv < max && sv.bank >= cost;
          const dots = Array.from({ length: max }, (_, i) => `<span class="upg-dot${i < lv ? ' on' : ''}"></span>`).join('');
          const btnTxt = lv >= max ? 'Max' : `${cost.toLocaleString('fr-FR')} pts`;
          return `<div class="upg-row">
            <div class="upg-info">
              <span class="upg-title">${u.name} <span style="opacity:.6">Niv. ${lv}/${max}</span></span>
              <span class="upg-desc">${u.desc}</span>
              <div class="upg-dots">${dots}</div>
            </div>
            <button type="button" class="mini-btn mp-primary upg-btn" data-upg="${u.id}" ${can ? '' : 'disabled'}>${btnTxt}</button>
          </div>`;
        }).join('');
        shopEl.body.querySelectorAll('[data-upg]').forEach(btn => {
          btn.addEventListener('click', () => {
            const res = AlpineShop.buyUpgrade(btn.dataset.upg);
            if (res.ok) {
              AlpineAudio.playCheckpoint();
              applyLocalAppearance();
              renderShop();
            }
          });
        });
      }
    }
    shopEl.btn.addEventListener('click', () => { renderShop(); shopEl.modal.classList.remove('hidden'); });
    shopEl.close.addEventListener('click', () => shopEl.modal.classList.add('hidden'));
    shopEl.modal.addEventListener('click', (e) => { if (e.target === shopEl.modal) shopEl.modal.classList.add('hidden'); });
    document.querySelectorAll('#shop-tabs .pill').forEach(b => {
      b.addEventListener('click', () => { shopTab = b.dataset.tab; renderShop(); });
    });
    refreshBankUI();

    // ===== Cartes =====
    let mapIdx = 3;
    function applyMap(i, silent) {
      mapIdx = ((i % AlpineTerrain.MAPS.length) + AlpineTerrain.MAPS.length) % AlpineTerrain.MAPS.length;
      AlpineTerrain.setMap(mapIdx);
      document.querySelectorAll('#menu-maps .pill').forEach(p => p.classList.toggle('active', Number(p.dataset.map) === mapIdx));
      if (el.btnResetHud) el.btnResetHud.textContent = AlpineTerrain.getMap().openMountain ? 'Sommet [R]' : 'Centre [R]';
      nextCpIdx = 1;
      physics.reset(true);
      offsetSpawn();
      resetSnowDeform(physics.state.x, physics.state.z);
      camBase[0] = camPos[0] = physics.state.x; camBase[1] = camPos[1] = physics.state.y + 4; camBase[2] = camPos[2] = physics.state.z + 6;
      if (!silent && AlpineNet.isActive()) AlpineNet.sendMeta();
    }
    function offsetSpawn() {
      if (!AlpineNet.isActive()) return;
      const st = physics.state;
      st.x += (Math.random() - 0.5) * 7;
      st.y = AlpineTerrain.getHeight(st.x, st.z, 0);
    }
    document.querySelectorAll('#menu-maps .pill').forEach(btn => {
      btn.addEventListener('click', () => applyMap(Number(btn.dataset.map)));
    });

    // ===== Multijoueur P2P =====
    const PLAYER_COLORS = [
      [0.20, 0.50, 0.90], [0.18, 0.72, 0.45], [0.92, 0.75, 0.18], [0.65, 0.35, 0.85],
      [0.90, 0.30, 0.50], [0.15, 0.75, 0.80], [0.95, 0.55, 0.15], [0.60, 0.65, 0.70]
    ];
    const mpEl = {
      btn: document.getElementById('btn-mp'),
      panel: document.getElementById('mp-panel'),
      setup: document.getElementById('mp-setup'),
      active: document.getElementById('mp-active'),
      name: document.getElementById('mp-name'),
      code: document.getElementById('mp-code'),
      codeShow: document.getElementById('mp-code-show'),
      status: document.getElementById('mp-status'),
      create: document.getElementById('mp-create'),
      join: document.getElementById('mp-join'),
      copy: document.getElementById('mp-copy'),
      leave: document.getElementById('mp-leave'),
      hud: document.getElementById('hud-session'),
      tags: document.getElementById('nametags')
    };
    try {
      mpEl.name.value = localStorage.getItem('poudreuse.name') || '';
      mpEl.code.value = localStorage.getItem('poudreuse.code') || '';
    } catch (_) {}

    function hashStr(str) { let h = 7; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0; return h; }
    function pack(st) {
      const r = (v) => Math.round(v * 1000) / 1000;
      return [r(st.x), r(st.y), r(st.z), r(st.theta), r(st.vx), r(st.vy), r(st.vz), st.grounded ? 1 : 0, st.tuck ? 1 : 0,
        r(st.carveTilt), r(st.carveAbs), r(st.steer), r(st.brake), r(st.brakeYaw), r(st.compression), r(st.chargeJump),
        r(st.snowSink), r(st.tumbling), r(st.airSpin), r(st.airFlip), r(st.groundNormal[0]), r(st.groundNormal[1]), r(st.groundNormal[2]), r(st.speedKmh), Math.round(st.score || 0), r((st.fakieAngle || 0) + (st.grinding ? (st.grindYaw || 1.38) : 0))];
    }
    function newRemoteState() {
      return { x: 0, y: 0, z: 0, theta: 0, vx: 0, vy: 0, vz: 0, grounded: true, tuck: false, carveTilt: 0, carveAbs: 0, steer: 0,
        brake: 0, brakeYaw: 0, compression: 0, chargeJump: 0, snowSink: 0.08, snowSinkVel: 0, tumbling: 0, airSpin: 0, airFlip: 0,
        groundNormal: [0, 1, 0], speedKmh: 0, powderDepth: 0.34, runTime: 0, wasCharging: false, fakie: false, fakieAngle: 0 };
    }
    function getRemote(id, name) {
      let r = remotes.get(id);
      if (!r) {
        if (remotes.size >= 8) return null;
        const col = PLAYER_COLORS[hashStr(id) % PLAYER_COLORS.length];
        const tag = document.createElement('div');
        tag.className = 'nametag';
        tag.style.display = 'none';
        mpEl.tags.appendChild(tag);
        r = {
          id, name: name || 'Skieur', model: AlpineSkier.buildHierarchy(gl), st: newRemoteState(), tgt: null, last: 0,
          basis: AlpineMath.mat4Create(), tag, col, ski: col.map(c => Math.min(1, c * 0.8 + 0.1)), trk: { L: null, R: null }, seen: false
        };
        tag.textContent = r.name;
        tag.style.borderColor = `rgb(${col.map(c => Math.round(c * 255)).join(',')})`;
        remotes.set(id, r);
      }
      if (name) { r.name = name; r.tag.textContent = name; }
      return r;
    }
    function removeRemote(id) {
      const r = remotes.get(id);
      if (!r) return;
      r.tag.remove();
      remotes.delete(id);
    }
    function onRemoteState(id, d) {
      const r = getRemote(id);
      if (!r || d.length < 24) return;
      r.tgt = d;
      r.last = performance.now();
      if (!r.seen) {
        r.seen = true;
        const st = r.st;
        st.x = d[0]; st.y = d[1]; st.z = d[2]; st.theta = d[3];
      }
    }
    function updateRemotes(dt, now) {
      for (const r of remotes.values()) {
        const d = r.tgt;
        if (!d || now - r.last > 3000) { r.active = false; continue; }
        r.active = true;
        const st = r.st;
        const age = Math.min(0.25, (now - r.last) * 0.001);
        const k = 1 - Math.exp(-14 * dt);
        const tx = d[0] + d[4] * age, tz = d[2] + d[6] * age;
        st.x += (tx - st.x) * k;
        st.z += (tz - st.z) * k;
        const grounded = d[7] > 0.5;
        const ty = grounded ? AlpineTerrain.getHeight(st.x, st.z, 0) : d[1] + d[5] * age;
        st.y += (ty - st.y) * (grounded ? 1 : k);
        st.theta += AlpineMath.wrapAngle(d[3] - st.theta) * k;
        st.vx = d[4]; st.vy = d[5]; st.vz = d[6];
        st.grounded = grounded; st.tuck = d[8] > 0.5;
        const kk = 1 - Math.exp(-10 * dt);
        st.carveTilt += (d[9] - st.carveTilt) * kk; st.carveAbs += (d[10] - st.carveAbs) * kk;
        st.steer += (d[11] - st.steer) * kk; st.brake = d[12]; st.brakeYaw = d[13];
        st.compression += (d[14] - st.compression) * kk; st.chargeJump = d[15];
        st.snowSink += (d[16] - st.snowSink) * kk; st.tumbling = d[17];
        st.airSpin = d[18]; st.airFlip = d[19];
        st.groundNormal[0] += (d[20] - st.groundNormal[0]) * kk;
        st.groundNormal[1] += (d[21] - st.groundNormal[1]) * kk;
        st.groundNormal[2] += (d[22] - st.groundNormal[2]) * kk;
        st.speedKmh = d[23]; st.score = d[24] || 0; const fa = d[25] || 0; st.fakieAngle = AlpineMath.wrapAngle((st.fakieAngle || 0) + AlpineMath.wrapAngle(fa - (st.fakieAngle || 0)) * k); st.fakie = Math.abs(st.fakieAngle) > Math.PI * 0.5;
        st.runTime += dt * Math.min(8, st.speedKmh * 0.1);
        r.model.updatePose(st, dt);
        AlpinePhysics.basisFromState(st, r.basis);
        r.model.updateWorldMatrices(r.basis);
      }
    }
    function mpStatusText(s) {
      if (!AlpineNet.isActive()) return;
      const n = s.peers;
      if (n > 0) {
        const list = (s.names && s.names.length) ? ' : ' + s.names.join(', ') : '';
        mpEl.status.textContent = `${n + 1} joueurs prêts${list} — Clique sur Skier !`;
      } else {
        mpEl.status.textContent = s.trackers > 0
          ? 'En attente d’amis… Partage le code ou le lien, puis clique Skier.'
          : 'Connexion au réseau…';
      }
      mpEl.hud.textContent = `${AlpineNet.code()} · ${n + 1} 👥`;
      mpEl.btn.textContent = `Session ${AlpineNet.code()} (${n + 1})`;
    }
    function mpStart(rawCode) {
      if (!AlpineNet.supported) { mpEl.status.textContent = 'WebRTC indisponible sur ce navigateur.'; return; }
      const code = AlpineNet.normCode(rawCode);
      if (code.length < 3) { mpEl.status.textContent = 'Entre un code (3 lettres/chiffres min.) ou clique « Créer une session ».'; return; }
      const name = AlpineNet.cleanName(mpEl.name.value);
      mpEl.code.value = code;
      mpEl.name.value = name === 'Skieur' && !mpEl.name.value ? '' : name;
      try { localStorage.setItem('poudreuse.name', mpEl.name.value); localStorage.setItem('poudreuse.code', code); } catch (_) {}
      mpJoinedAt = Date.now();
      mpEl.status.textContent = 'Connexion…';
      AlpineNet.join(code, {
        name,
        getMeta: () => { const sv = AlpineShop.getSave(); return { map: mapIdx, t: mpJoinedAt, ch: sv.char, sk: sv.ski, lv: AlpineShop.getTotalLevel() }; },
        onStatus: mpStatusText,
        onHello: (id, info) => {
          const r = getRemote(id, info.name);
          if (r && info.meta) {
            const lv = Number(info.meta.lv) || 0;
            r.lv = lv;
            if (info.meta.ch || info.meta.sk) {
              r.hasSkin = true;
              r.model.setAppearance(AlpineShop.getAppearance(info.meta.ch, info.meta.sk, lv));
              const c = AlpineShop.getAppearance(info.meta.ch, info.meta.sk, lv).char.jacket;
              r.col = c;
              r.tag.style.borderColor = `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;
            }
            r.tag.textContent = lv > 0 ? `${r.name} ★${lv}` : r.name;
          }
          const m = info.meta && info.meta.map;
          const rt = info.meta && info.meta.t;
          if (typeof m === 'number' && m !== mapIdx) {
            const peerOlder = typeof rt === 'number' ? (rt < mpJoinedAt || (rt === mpJoinedAt && id < AlpineNet.myId())) : (id < AlpineNet.myId());
            if (peerOlder) applyMap(m, true);
            else AlpineNet.sendMeta();
          }
        },
        onState: onRemoteState,
        onLeave: removeRemote
      }).then(ok => {
        if (!ok) return;
        mpEl.setup.classList.add('hidden');
        mpEl.active.classList.remove('hidden');
        mpEl.codeShow.textContent = code;
        mpEl.hud.classList.remove('hidden');
        el.scoreboard.classList.remove('hidden');
        mpEl.hud.textContent = `${code} · 1 👥`;
        mpEl.btn.textContent = `Session ${code}`;
      });
    }
    function mpLeave() {
      AlpineNet.leave();
      for (const id of [...remotes.keys()]) removeRemote(id);
      mpEl.setup.classList.remove('hidden');
      mpEl.active.classList.add('hidden');
      mpEl.hud.classList.add('hidden');
      el.scoreboard.classList.add('hidden');
      mpEl.btn.textContent = 'Jouer à plusieurs';
      mpEl.status.textContent = '';
    }
    mpEl.btn.addEventListener('click', () => mpEl.panel.classList.toggle('hidden'));
    mpEl.create.addEventListener('click', () => mpStart(AlpineNet.generateCode()));
    mpEl.join.addEventListener('click', () => mpStart(mpEl.code.value));
    mpEl.leave.addEventListener('click', mpLeave);
    mpEl.copy.addEventListener('click', () => {
      const url = `${location.origin}${location.pathname}?s=${AlpineNet.code()}`;
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).catch(() => {});
      mpEl.copy.textContent = 'Lien copié !';
      setTimeout(() => { mpEl.copy.textContent = 'Copier lien'; }, 1800);
    });
    mpEl.code.addEventListener('keydown', (e) => { if (e.code === 'Enter') mpStart(mpEl.code.value); });
    const urlCode = new URLSearchParams(location.search).get('s');
    if (urlCode) {
      mpEl.panel.classList.remove('hidden');
      mpEl.code.value = AlpineNet.normCode(urlCode);
      mpStart(mpEl.code.value);
    }
    let netTimer = 0, mpJoinedAt = 0;

    // Inputs
    const keys = new Set();
    const touchState = { left: false, right: false, up: false, down: false, jump: false };

    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      keys.add(e.code);

      if (e.code === 'Escape' && !setEl.modal.classList.contains('hidden')) { setEl.modal.classList.add('hidden'); return; }
      if (e.code === 'Escape' && !shopEl.modal.classList.contains('hidden')) { shopEl.modal.classList.add('hidden'); return; }
      if (!shopEl.modal.classList.contains('hidden') || !setEl.modal.classList.contains('hidden')) return;
      if (mode === 'menu' && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')) {
        startSki();
        return;
      }
      if (e.code === 'KeyT') setTheme(themeIdx + 1);
      if (e.code === 'KeyM' && mode === 'play') toggleMouseCtrl();
      if (e.code === 'KeyC' && mode === 'play') toggleCam();
      if (e.code === 'KeyR' && mode === 'play') {
        physics.reset(false);
        resetSnowDeform(physics.state.x, physics.state.z);
      }
      if (e.code === 'Escape' && mode === 'play') backToMenu();
    });

    window.addEventListener('keyup', (e) => { if (e.target && e.target.tagName === 'INPUT') return; keys.delete(e.code); });

    // Contrôle fluide à la souris (gauche/droite = virer, haut = schuss, clic gauche = saut, clic droit = frein)
    window.addEventListener('mousemove', (e) => {
      if (!settings.mouseCtrl || mode !== 'play') return;
      const w = window.innerWidth || 1280, h = window.innerHeight || 720;
      const nx = (e.clientX / w) * 2 - 1;
      const absX = Math.abs(nx);
      const ax = absX < 0.06 ? 0 : Math.sign(nx) * Math.pow(Math.min(1, (absX - 0.06) / 0.72), 1.12);
      mouseState.axisX = ax;
      mouseState.tuck = (e.clientY / h) < 0.22;
      if (el.mouseDot) el.mouseDot.style.left = `${(50 + ax * 44).toFixed(1)}%`;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!settings.mouseCtrl || mode !== 'play') return;
      AlpineAudio.init();
      if (e.button === 0) mouseState.jump = true;
      if (e.button === 2) mouseState.brake = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) mouseState.jump = false;
      if (e.button === 2) mouseState.brake = false;
    });
    canvas.addEventListener('contextmenu', (e) => {
      if (settings.mouseCtrl && mode === 'play') e.preventDefault();
    });
    window.addEventListener('blur', () => {
      mouseState.axisX = 0; mouseState.tuck = false; mouseState.brake = false; mouseState.jump = false;
    });

    document.querySelectorAll('#touch-ui .touch-circle').forEach(btn => {
      const k = btn.dataset.k;
      const setT = (v) => { touchState[k] = v; btn.classList.toggle('active', v); };
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); AlpineAudio.init(); setT(true); });
      btn.addEventListener('pointerup', () => setT(false));
      btn.addEventListener('pointercancel', () => setT(false));
      btn.addEventListener('pointerleave', () => setT(false));
    });

    function readInput() {
      let axisX = 0, axisY = 0, gpJump = false;
      try {
        const gps = navigator.getGamepads ? navigator.getGamepads() : [];
        if (gps && gps[0]) {
          if (Math.abs(gps[0].axes[0]) > 0.14) axisX = gps[0].axes[0];
          if (Math.abs(gps[0].axes[1]) > 0.14) axisY = gps[0].axes[1];
          gpJump = gps[0].buttons[0] && gps[0].buttons[0].pressed;
        }
      } catch (_) {}

      const mOn = !!settings.mouseCtrl;
      if (mOn) axisX = AlpineMath.clamp(axisX + mouseState.axisX, -1, 1);

      return {
        left:  keys.has('KeyQ') || keys.has('KeyA') || keys.has('ArrowLeft') || touchState.left,
        right: keys.has('KeyD') || keys.has('ArrowRight') || touchState.right,
        up:    keys.has('KeyZ') || keys.has('KeyW') || keys.has('ArrowUp') || touchState.up || (mOn && mouseState.tuck),
        down:  keys.has('KeyS') || keys.has('ArrowDown') || touchState.down || (mOn && mouseState.brake),
        jump:  keys.has('Space') || touchState.jump || gpJump || (mOn && mouseState.jump),
        axisX, axisY
      };
    }

    // Canvas & Chromebook Adaptive Quality Governor
    let renderScale = 1.0, cw = 1280, ch = 720;
    function resizeCanvas() {
      const w = window.innerWidth || document.documentElement.clientWidth || 1280;
      const h = window.innerHeight || document.documentElement.clientHeight || 720;
      const q = QUALITIES[qualityIdx];
      const dpr = Math.min(window.devicePixelRatio || 1, q.maxDpr) * renderScale;
      cw = Math.max(320, Math.round(w * dpr));
      ch = Math.max(240, Math.round(h * dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    }
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    const projMat = AlpineMath.mat4Create();
    const viewMat = AlpineMath.mat4Create();
    const vpMat = AlpineMath.mat4Create();
    const invVpMat = AlpineMath.mat4Create();
    const lProjMat = AlpineMath.mat4Create();
    const lViewMat = AlpineMath.mat4Create();
    const lVpMat = AlpineMath.mat4Create();
    const skierBasis = AlpineMath.mat4Create();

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

    let lastPropCellKey = '';
    const STATIC_CELL_KEYS = ['trees', 'rocks', 'chalets', 'stations', 'lakes', 'pylons', 'cables', 'checkpoints', 'markers', 'sideNets', 'treeNets', 'rails', 'ramps'];

    function uploadVisibleProps(cx, cz, radius) {
      const cellX = Math.floor(cx / AlpineTerrain.CELL_SIZE);
      const cellZ = Math.floor(cz / AlpineTerrain.CELL_SIZE);
      const key = `${cellX}_${cellZ}_${radius}_${AlpineTerrain.getMapIndex()}`;

      if (key !== lastPropCellKey) {
        lastPropCellKey = key;
        syncWorldTunnels(cx, cz, radius);
        const cells = AlpineTerrain.gatherCells(cx, cz, radius);
        for (const k of STATIC_CELL_KEYS) props[k].active = 0;
        activeWaterLakes = 0;
        for (let i = 0; i < cells.length; i++) {
          const cell = cells[i];
          if (cell.lakeWaters && cell.lakeWaters.length) {
            const wn = Math.min(cell.lakeWaters.length / 4, MAX_LAKES - activeWaterLakes);
            if (wn > 0) { waterInstData.set(cell.lakeWaters.subarray(0, wn * 4), activeWaterLakes * 4); activeWaterLakes += wn; }
          }
          for (const k of STATIC_CELL_KEYS) {
            const src = cell[k];
            if (!src || !src.length) continue;
            const pr = props[k];
            const n = Math.min(src.length / 8, pr.maxCount - pr.active);
            if (n > 0) {
              pr.instData.set(src.subarray(0, n * 8), pr.active * 8);
              pr.active += n;
            }
          }
        }
        if (activeWaterLakes > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, waterInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, waterInstData.subarray(0, activeWaterLakes * 4));
        }
        for (const k of STATIC_CELL_KEYS) {
          const pr = props[k];
          if (pr.active > 0) {
            gl.bindBuffer(gl.ARRAY_BUFFER, pr.instVbo);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, pr.instData.subarray(0, pr.active * 8));
          }
        }
      }

      // Sièges de télésiège animés (seul buffer dynamique à mettre à jour chaque frame)
      const ch = props.chairs;
      ch.active = 0;
      if (AlpineTerrain.getMap().lift) {
        const spacing = 30;
        const speed = 4.6;
        const liftRad = Math.min(radius, 240);
        const zStart = Math.floor((cz - liftRad) / spacing) * spacing;
        const zEnd = AlpineTerrain.getMap().openMountain ? Math.min(-4, cz + liftRad * 0.7) : (cz + liftRad * 0.7);
        const shiftUp = (globalTime * speed) % spacing;
        const shiftDn = ((-globalTime * speed) % spacing + spacing) % spacing;
        for (let zBase = zStart; zBase <= zEnd && ch.active + 2 <= ch.maxCount; zBase += spacing) {
          for (const [side, sh, flip] of [[-1, shiftUp, 0], [1, shiftDn, Math.PI]]) {
            const p = AlpineTerrain.getLiftPos(zBase + sh, side);
            const idx = ch.active * 8;
            ch.instData[idx] = p.x; ch.instData[idx + 1] = p.y; ch.instData[idx + 2] = p.z;
            ch.instData[idx + 3] = 1.0;
            ch.instData[idx + 4] = p.yaw + flip;
            ch.instData[idx + 5] = Math.sin(globalTime * 1.4 + zBase) * 0.03;
            ch.instData[idx + 6] = 0; ch.instData[idx + 7] = 0;
            ch.active++;
          }
        }
        if (ch.active > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ch.instData.subarray(0, ch.active * 8));
        }
      }
      // Dameuses animées en train de damer la neige (Easy, Normal, Snowpark, Libre)
      const gr = props.groomers;
      gr.active = 0;
      const curMap = AlpineTerrain.getMap();
      if (curMap.id === 'easy' || curMap.id === 'normal' || curMap.id === 'snowpark' || curMap.id === 'libre') {
        const gSpeed = 5.2;
        if (curMap.openMountain) {
          // 1 seule dameuse en mode Libre (sur la piste Sud, en dehors du tunnel)
          const pAng = [0.0];
          for (let i = 0; i < 1 && gr.active < gr.maxCount; i++) {
            const rr = 75 + ((globalTime * gSpeed) % 165);
            const a0 = pAng[i] + Math.sin(rr * 0.0045) * 0.14;
            const dx0 = Math.sin(a0), dz0 = -Math.cos(a0);
            const rx0 = Math.cos(a0), rz0 = Math.sin(a0);
            const side = (i % 2 === 0 ? 1 : -1) * 7.5;
            const gx = dx0 * rr + rx0 * side, gz = dz0 * rr + rz0 * side;
            const gxA = gx - dx0 * 4.0, gzA = gz - dz0 * 4.0;
            const gxB = gx + dx0 * 4.0, gzB = gz + dz0 * 4.0;
            const gy = AlpineTerrain.getBaseHeight(gx, gz, 0);
            const gyA = AlpineTerrain.getBaseHeight(gxA, gzA, 0), gyB = AlpineTerrain.getBaseHeight(gxB, gzB, 0);
            const idx = gr.active * 8;
            gr.instData[idx] = gx; gr.instData[idx + 1] = gy; gr.instData[idx + 2] = gz;
            gr.instData[idx + 3] = 1.0;
            gr.instData[idx + 4] = Math.atan2(-(gxB - gxA), -(gzB - gzA));
            gr.instData[idx + 5] = Math.atan2(gyB - gyA, 8.0);
            gr.instData[idx + 6] = 0; gr.instData[idx + 7] = 0;
            gr.active++;
          }
        } else {
          // 1 seule dameuse rare tous les 1 600 m (jamais dans les tunnels)
          const gSpace = 1600;
          const zBase = Math.floor(cz / gSpace) * gSpace;
          const shift = (globalTime * gSpeed) % gSpace;
          const hw = AlpineTerrain.pisteHalfW();
          for (let k = -1; k <= 0 && gr.active < gr.maxCount; k++) {
            const gz = zBase + k * gSpace - shift;
            if (gz > -90) continue;
            const gTun = AlpineTerrain.getTunnelSpanForZ(gz);
            if (gTun && gz <= gTun.zStart + 25 && gz >= gTun.zEnd - 25) continue;
            const side = ((Math.abs(Math.floor(gz / gSpace)) % 2 === 0) ? 1 : -1);
            const sp0 = AlpineTerrain.pisteSplit(gz);
            const gx = AlpineTerrain.centerX(gz) + side * (sp0 + hw * 0.42);
            const gzA = gz + 4.0, gzB = gz - 4.0;
            const gxA = AlpineTerrain.centerX(gzA) + side * (AlpineTerrain.pisteSplit(gzA) + hw * 0.42);
            const gxB = AlpineTerrain.centerX(gzB) + side * (AlpineTerrain.pisteSplit(gzB) + hw * 0.42);
            const gy = AlpineTerrain.getBaseHeight(gx, gz, 0);
            const gyA = AlpineTerrain.getBaseHeight(gxA, gzA, 0), gyB = AlpineTerrain.getBaseHeight(gxB, gzB, 0);
            const idx = gr.active * 8;
            gr.instData[idx] = gx; gr.instData[idx + 1] = gy; gr.instData[idx + 2] = gz;
            gr.instData[idx + 3] = 1.0;
            gr.instData[idx + 4] = Math.atan2(-(gxB - gxA), 8.0);
            gr.instData[idx + 5] = Math.atan2(gyB - gyA, Math.hypot(gxB - gxA, 8.0));
            gr.instData[idx + 6] = 0; gr.instData[idx + 7] = 0;
            gr.active++;
          }
        }
        if (gr.active > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, gr.instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, gr.instData.subarray(0, gr.active * 8));
        }
      }

    }

    const camPos = [0, 606, -10];
    const camLook = [0, 596, -40];
    const camUp = [0, 1, 0];
    let camFov = 58 * AlpineMath.DEG2RAD;

    let lastTime = performance.now();
    let globalTime = 0, fpsAcc = 0, fpsFrames = 0;

    function updateSnowParticles(dt, snowRate, whiteout, night) {
      const rate = whiteout > 0.4 ? snowRate * 2.1 : (night > 0.5 ? snowRate * 0.65 : snowRate * 0.2);
      const nSpawn = Math.min(6, Math.floor(rate * dt) + (Math.random() < (rate * dt) % 1 ? 1 : 0));
      for (let i = 0; i < nSpawn; i++) {
        spawnPowder(
          camPos[0] + (Math.random() - 0.5) * 58,
          camPos[1] + 8 + Math.random() * 14,
          camPos[2] - 8 + (Math.random() - 0.5) * 58,
          whiteout > 0.4 ? -8 - Math.random() * 4 : (Math.random() - 0.5) * 1.4,
          -2.4 - Math.random() * 1.8,
          whiteout > 0.4 ? -4 - Math.random() * 3 : (Math.random() - 0.5) * 1.4,
          whiteout > 0.4 ? 0.10 + Math.random() * 0.08 : 0.06 + Math.random() * 0.05,
          2.6
        );
      }

      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (pLife[i] <= 0) { pAlpha[i] = 0; continue; }
        pLife[i] -= dt;
        const t = Math.max(0, pLife[i] / pMaxLife[i]);
        pPosSize[i * 4 + 0] += pVel[i * 3 + 0] * dt;
        pPosSize[i * 4 + 1] += pVel[i * 3 + 1] * dt;
        pPosSize[i * 4 + 2] += pVel[i * 3 + 2] * dt;
        pVel[i * 3 + 1] -= 3.8 * dt;
        pAlpha[i] = t * 0.82;
      }
    }

    function frame(now) {
      requestAnimationFrame(frame);
      const rawDt = (now - lastTime) * 0.001;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      globalTime += dt;

      fpsAcc += rawDt;
      fpsFrames++;
      if (fpsAcc >= 1.0) {
        const fps = Math.round(fpsFrames / fpsAcc);
        el.fps.textContent = `${fps} fps`;
        if (mode === 'play' && qualityIdx === 0) {
          if (fps < 44 && renderScale > 0.66) { renderScale = Math.max(0.65, renderScale - 0.10); resizeCanvas(); }
          else if (fps >= 56 && renderScale < 1.0) { renderScale = Math.min(1.0, renderScale + 0.06); resizeCanvas(); }
        }
        fpsAcc = 0; fpsFrames = 0;
      }

      blendTheme(dt);
      const q = QUALITIES[qualityIdx];
      const st = physics.state;

      if (mode === 'play') {
        const input = readInput();
        physics.step(input, dt);
        AlpineAudio.update(st.speedKmh, st.grounded, st.carveAbs, st.brake, st.snowSink);

        // Passage des checkpoints (uniquement sur les pistes)
        if (!AlpineTerrain.getMap().openMountain) {
        let cp = AlpineTerrain.getCheckpointAt(nextCpIdx);
        while (st.z < cp.z - 14) { nextCpIdx++; cp = AlpineTerrain.getCheckpointAt(nextCpIdx); }
        if (st.z <= cp.z + 1.5 && Math.abs(st.x - cp.x) < 5.4) {
          st.score += 150;
          AlpineShop.addPoints(150);
          refreshBankUI();
          AlpineAudio.playCheckpoint();
          showToast('Checkpoint  +150');
          nextCpIdx++;
        }
        }

        // Emit soft powder spray from deep snow carves & braking
        if (st.grounded && st.speedKmh > 16 && (st.carveAbs > 0.22 || st.brake > 0.2 || st.snowSink > 0.14)) {
          const cnt = st.brake > 0.2 ? 4 : (st.carveAbs > 0.45 ? 3 : 1);
          const lPos = skierModel.getSkiContactWorld(true);
          const rPos = skierModel.getSkiContactWorld(false);
          for (let i = 0; i < cnt; i++) {
            const p = (i % 2 === 0) ? lPos : rPos;
            spawnPowder(
              p[0] + (Math.random() - 0.5) * 0.28,
              p[1] + 0.14,
              p[2] + (Math.random() - 0.5) * 0.28,
              -st.vx * 0.16 + (Math.random() - 0.5) * 3.8,
              1.4 + Math.random() * 2.5 + st.brake * 2.0,
              -st.vz * 0.16 + (Math.random() - 0.5) * 3.8,
              0.16 + Math.random() * 0.18,
              0.42 + Math.random() * 0.35
            );
          }
        }
      }

      // Multijoueur : envoi 15 Hz + mise à jour des joueurs distants
      if (mode === 'play' && AlpineNet.isActive()) {
        netTimer += dt;
        if (netTimer >= 0.066) { netTimer = 0; AlpineNet.sendState(pack(st)); }
      }
      if (remotes.size) updateRemotes(dt, performance.now());

      // Skier matrices & 3D powder deformation stamping
      physics.getSkierWorldBasis(skierBasis);
      skierModel.updatePose(st, dt);
      skierModel.updateWorldMatrices(skierBasis);

      if (mode === 'play') {
        updateToroidWindow(st.x, st.z);
        stampSkis(st);
        for (const r of remotes.values()) {
          if (!r.active) continue;
          const dxr = r.st.x - st.x, dzr = r.st.z - st.z;
          if (dxr * dxr + dzr * dzr < 1225) stampSkis(r.st, r.model, r.trk);
          else { r.trk.L = null; r.trk.R = null; }
        }
      }

      // Camera
      if (mode === 'menu') {
        const orb = globalTime * 0.12;
        camPos[0] = st.x + Math.sin(orb) * 18;
        camPos[1] = st.y + 7.2 + Math.sin(orb * 0.7) * 1.2;
        camPos[2] = st.z + Math.cos(orb) * 18;
        camLook[0] = st.x;
        camLook[1] = st.y + 1.0;
        camLook[2] = st.z - 22;
        camUp[0] = 0; camUp[1] = 1; camUp[2] = 0;
        camFov = 56 * AlpineMath.DEG2RAD;
      } else if (cameraMode === 1) {
        const m = skierBasis;
        const fx = -m[8], fy = -m[9], fz = -m[10];
        const ux = m[4], uy = m[5], uz = m[6];
        camPos[0] = m[12] + ux * 1.46 - fx * 0.04;
        camPos[1] = m[13] + uy * 1.46 - fy * 0.04;
        camPos[2] = m[14] + uz * 1.46 - fz * 0.04;
        const dp = st.grounded ? -0.46 : -0.25;
        camLook[0] = camPos[0] + fx * 10 + ux * (dp * 10);
        camLook[1] = camPos[1] + fy * 10 + uy * (dp * 10);
        camLook[2] = camPos[2] + fz * 10 + uz * (dp * 10);
        camUp[0] = ux; camUp[1] = uy; camUp[2] = uz;
        camFov = AlpineMath.damp(camFov, (86 + AlpineMath.clamp(st.speedKmh / 140, 0, 1) * 12) * AlpineMath.DEG2RAD, 8, dt);
      } else {
        // Amortisseur ressort-masse (ne s'accumule jamais dans camBase)
        const springF = -62.0 * camSpringY - 9.2 * camSpringVel;
        camSpringVel += springF * dt;
        camSpringY = AlpineMath.clamp(camSpringY + camSpringVel * dt, -0.95, 0.55);
        camShake = AlpineMath.damp(camShake, 0, 13, dt);
        camFovKick = AlpineMath.damp(camFovKick, 0, 7, dt);

        const vLen = Math.hypot(st.vx, st.vz);
        const dirX = vLen > 2 ? st.vx / vLen : Math.sin(st.theta);
        const dirZ = vLen > 2 ? st.vz / vLen : -Math.cos(st.theta);
        const rightX = -dirZ, rightZ = dirX; // vecteur droite perpendiculaire à la trajectoire

        // Intensité dynamique des virages (carving proportionnel à la vitesse et l'angle)
        const spdFactor = AlpineMath.clamp(st.speedKmh / 95, 0.15, 1.25);
        const carveDyn = st.grounded ? st.carveTilt * spdFactor : 0;
        const carveAbsDyn = Math.abs(carveDyn);
        camLatOff = AlpineMath.damp(camLatOff, -carveDyn * 1.15, 6.5, dt);

        const airPull = st.grounded ? 0 : Math.min(1.15, st.airTime * 0.9);
        const dist = (st.tuck ? 5.3 : 6.2) + airPull + camSpringY * 0.45;
        const tx = st.x - dirX * dist + rightX * camLatOff;
        const tz = st.z - dirZ * dist + rightZ * camLatOff;
        const gTarget = AlpineTerrain.getHeight(tx, tz, 0);
        const carveDrop = carveAbsDyn * 0.30;
        const baseTy = Math.max(gTarget + 1.85, st.y + (st.grounded ? 2.75 - carveDrop : 3.0));

        camBase[0] = AlpineMath.damp(camBase[0], tx, 8.5, dt);
        camBase[1] = AlpineMath.damp(camBase[1], baseTy, st.grounded ? 9.0 : 6.0, dt);
        camBase[2] = AlpineMath.damp(camBase[2], tz, 8.5, dt);

        // Position finale = base + amortisseur + micro-secousse (puis clamp strict sur la VRAIE hauteur du sol sous la caméra!)
        const joltX = camShake > 0.01 ? (Math.sin(globalTime * 70) * camShake * 0.16) : 0;
        const joltY = camShake > 0.01 ? (Math.cos(globalTime * 86) * camShake * 0.13) : 0;
        camPos[0] = camBase[0] + joltX;
        camPos[2] = camBase[2];

        const gActual = Math.max(
          AlpineTerrain.getHeight(camPos[0], camPos[2], 0),
          AlpineTerrain.getHeight(camPos[0], camPos[2] - 0.7, 0),
          AlpineTerrain.getHeight(camPos[0], camPos[2] + 0.7, 0)
        );
        const minCamY = gActual + 1.25;
        const cDyn = CAM_DYN_MULT[settings.camDyn] ?? 1.0;
        const rawCamY = camBase[1] + camSpringY * cDyn + joltY * cDyn;
        if (rawCamY < minCamY) {
          camPos[1] = minCamY;
          if (camBase[1] < minCamY) camBase[1] = minCamY;
          if (camSpringVel < 0) camSpringVel *= -0.25;
        } else {
          camPos[1] = rawCamY;
        }
        const camTun = AlpineTerrain.getTunnelInfo(camPos[0], camPos[2]);
        if (camTun && camTun.active && st._inTunnel) {
          if (Math.abs(camTun.latOff) > 4.4) {
            const sign = Math.sign(camTun.latOff) || 1;
            const ex = Math.abs(camTun.latOff) - 4.4;
            camPos[0] -= camTun.rightX * sign * ex;
            camPos[2] -= camTun.rightZ * sign * ex;
          }
          camPos[1] = Math.min(camPos[1], gActual + 4.7);
        }

        camLook[0] = AlpineMath.damp(camLook[0], st.x + dirX * 9.0 + rightX * (carveDyn * 1.4), 12, dt);
        camLook[1] = AlpineMath.damp(camLook[1], st.y + 0.95 + camSpringY * 0.35, 12, dt);
        camLook[2] = AlpineMath.damp(camLook[2], st.z + dirZ * 9.0 + rightZ * (carveDyn * 1.4), 12, dt);

        // Inclinaison de la caméra proportionnelle à la force du virage (jusqu'à ~6°)
        camRoll = AlpineMath.damp(camRoll, -carveDyn * 0.095 * cDyn, 7.5, dt);
        camUp[0] = Math.sin(camRoll); camUp[1] = Math.cos(camRoll); camUp[2] = 0;
        const baseFov = (54 + AlpineMath.clamp((st.speedKmh - 20) / 115, 0, 1) * 17) * AlpineMath.DEG2RAD;
        camFov = AlpineMath.damp(camFov, baseFov + camFovKick, 7, dt);
      }

      const rd = RENDER_DISTS[settings.renderDist] || RENDER_DISTS[1];
      const pMult = PARTICLE_MULT[settings.particles] ?? 1.0;
      const activeMaxParticles = Math.min(MAX_PARTICLES, Math.round(q.maxParticles * pMult));
      const activeFog = liveTheme.fogDensity * rd.fogScale;
      updateSnowParticles(dt, q.snowRate * pMult, liveTheme.whiteout, liveTheme.night);

      // Snap follower grid anchor to 0.22m increments so fine inner snow vertices stay world-locked!
      const anchorX = Math.round(st.x / AlpineTerrain.FINE_STEP) * AlpineTerrain.FINE_STEP;
      const anchorZ = Math.round(st.z / AlpineTerrain.FINE_STEP) * AlpineTerrain.FINE_STEP;

      AlpineMath.mat4Perspective(projMat, camFov, cw / ch, 0.25, rd.far);
      AlpineMath.mat4LookAt(viewMat, camPos[0], camPos[1], camPos[2], camLook[0], camLook[1], camLook[2], camUp[0], camUp[1], camUp[2]);
      AlpineMath.mat4Multiply(vpMat, projMat, viewMat);
      invertMat4(invVpMat, vpMat);

      const sLen = Math.hypot(liveTheme.sunDir[0], liveTheme.sunDir[1], liveTheme.sunDir[2]) || 1;
      const sx = liveTheme.sunDir[0] / sLen, sy = liveTheme.sunDir[1] / sLen, sz = liveTheme.sunDir[2] / sLen;
      const isOpenMtn = AlpineTerrain.getMap().openMountain;
      const fx = st.x + (isOpenMtn ? Math.sin(st.theta) * 14 : 0), fy = st.y, fz = st.z + (isOpenMtn ? -Math.cos(st.theta) * 14 : -16);
      const halfSpan = 42;
      AlpineMath.mat4Ortho(lProjMat, -halfSpan, halfSpan, -halfSpan, halfSpan, 10, 260);
      AlpineMath.mat4LookAt(lViewMat, fx + sx * 120, fy + sy * 120, fz + sz * 120, fx, fy, fz, 0, 1, 0);
      AlpineMath.mat4Multiply(lVpMat, lProjMat, lViewMat);

      uploadVisibleProps(st.x + (isOpenMtn ? Math.sin(st.theta) * 28 : 0), st.z + (isOpenMtn ? -Math.cos(st.theta) * 28 : -35), rd.radius);

      // ===== PASS 1: SHADOW MAP =====
      ensureShadowMap(q.shadowSize);
      if (settings.shadows) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.viewport(0, 0, q.shadowSize, q.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2.5, 4.0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, noiseTex);

      // Terrain self-shadow skipped for Chromebook 60 FPS (skier + props cast full shadows)

      gl.useProgram(progs.shadowStd);
      skierModel.renderShadow(gl, U.shadowStd.uLightMVP, lVpMat);
      for (const r of remotes.values()) if (r.active) r.model.renderShadow(gl, U.shadowStd.uLightMVP, lVpMat);

      gl.useProgram(progs.shadowProp);
      gl.uniformMatrix4fv(U.shadowProp.uLightViewProj, false, lVpMat);
      for (const k of SHADOW_PROP_KEYS) {
        const pr = props[k];
        if (pr.active > 0) {
          if (k === 'trees') gl.disable(gl.CULL_FACE);
          else gl.enable(gl.CULL_FACE);
          gl.bindVertexArray(pr.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, pr.indexCount, gl.UNSIGNED_SHORT, 0, pr.active);
        }
      }
      gl.enable(gl.CULL_FACE);
      for (let i = 0; i < activeWorldTunnels.length; i++) {
        const wt = activeWorldTunnels[i];
        gl.bindVertexArray(wt.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, wt.indexCount, gl.UNSIGNED_SHORT, 0, 1);
      }
      gl.bindVertexArray(null);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.enable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      } else { gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo); gl.viewport(0, 0, q.shadowSize, q.shadowSize); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }

      // ===== PASS 2: MAIN SCENE =====
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(liveTheme.fogCol[0], liveTheme.fogCol[1], liveTheme.fogCol[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // 2A. Sky Dome
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(progs.sky);
      gl.uniformMatrix4fv(U.sky.uInvViewProj, false, invVpMat);
      gl.uniform3fv(U.sky.uCamPos, camPos);
      gl.uniform3f(U.sky.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.sky.uZenithColor, liveTheme.zenith);
      gl.uniform3fv(U.sky.uHorizonColor, liveTheme.horizon);
      gl.uniform3fv(U.sky.uSunColor, liveTheme.sunCol);
      gl.uniform1f(U.sky.uTime, globalTime);
      gl.uniform1f(U.sky.uNightFactor, liveTheme.night);
      gl.uniform1f(U.sky.uWhiteoutFactor, liveTheme.whiteout);
      gl.bindVertexArray(skyVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);

      // Texture units: 0 = noiseTex, 1 = shadowTex, 2 = deformTex
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, deformTex);

      const hlPos = [st.x, st.y + 1.5, st.z];
      const hlDir = [Math.sin(st.theta), -0.34, -Math.cos(st.theta)];

      // 2B. Continuous Deformable Powder Terrain
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(progs.terrain);
      AlpineTerrain.uploadMapUniforms(gl, U.terrain);
      gl.uniform2f(U.terrain.uAnchorXZ, anchorX, anchorZ);
      gl.uniform3f(U.terrain.uSkierPos, st.x, st.y, st.z);
      gl.uniformMatrix4fv(U.terrain.uViewProj, false, vpMat);
      gl.uniformMatrix4fv(U.terrain.uLightViewProj, false, lVpMat);
      gl.uniform1i(U.terrain.uNoiseTex, 0);
      gl.uniform1i(U.terrain.uShadowMap, 1);
      gl.uniform1i(U.terrain.uSnowDeformTex, 2);
      gl.uniform3fv(U.terrain.uCamPos, camPos);
      gl.uniform3f(U.terrain.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.terrain.uSunColor, liveTheme.sunCol);
      gl.uniform3fv(U.terrain.uSkyAmbient, liveTheme.skyAmb);
      gl.uniform3fv(U.terrain.uGroundAmbient, liveTheme.groundAmb);
      gl.uniform3fv(U.terrain.uFogColor, liveTheme.fogCol);
      gl.uniform1f(U.terrain.uFogDensity, activeFog);
      gl.uniform1f(U.terrain.uShadowTexel, 1.0 / q.shadowSize);
      gl.uniform1i(U.terrain.uShadowTaps, q.shadowTaps);
      gl.uniform1f(U.terrain.uHeadlampOn, liveTheme.headlamp);
      gl.uniform3fv(U.terrain.uHeadlampPos, hlPos);
      gl.uniform3fv(U.terrain.uHeadlampDir, hlDir);

      gl.bindVertexArray(terrainGrid.vao);
      gl.drawElements(gl.TRIANGLES, terrainGrid.indexCount, gl.UNSIGNED_SHORT, 0);
      // Distant Horizons 3D outer mountain range (1.1 km -> 8.6 km!)
      gl.uniform2f(U.terrain.uAnchorXZ, Math.round(st.x / 120) * 120, Math.round(st.z / 120) * 120);
      gl.bindVertexArray(distantGrid.vao);
      gl.drawElements(gl.TRIANGLES, distantGrid.indexCount, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);

      // 2C. Instanced Trees, Rocks & Chalets
      gl.useProgram(progs.prop);
      gl.uniformMatrix4fv(U.prop.uViewProj, false, vpMat);
      gl.uniformMatrix4fv(U.prop.uLightViewProj, false, lVpMat);
      gl.uniform1i(U.prop.uShadowMap, 1);
      gl.uniform3fv(U.prop.uCamPos, camPos);
      gl.uniform3f(U.prop.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.prop.uSunColor, liveTheme.sunCol);
      gl.uniform3fv(U.prop.uSkyAmbient, liveTheme.skyAmb);
      gl.uniform3fv(U.prop.uGroundAmbient, liveTheme.groundAmb);
      gl.uniform3fv(U.prop.uFogColor, liveTheme.fogCol);
      gl.uniform1f(U.prop.uFogDensity, activeFog);
      gl.uniform1f(U.prop.uShadowTexel, 1.0 / q.shadowSize);
      gl.uniform1i(U.prop.uShadowTaps, q.shadowTaps);
      gl.uniform1f(U.prop.uNightFactor, liveTheme.night);
      gl.uniform1f(U.prop.uHeadlampOn, liveTheme.headlamp);
      gl.uniform3fv(U.prop.uHeadlampPos, hlPos);
      gl.uniform3fv(U.prop.uHeadlampDir, hlDir);

      for (const k of PROP_KEYS) {
        const pr = props[k];
        if (pr.active > 0) {
          if (k === 'trees') gl.disable(gl.CULL_FACE);
          else gl.enable(gl.CULL_FACE);
          gl.bindVertexArray(pr.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, pr.indexCount, gl.UNSIGNED_SHORT, 0, pr.active);
        }
      }
      gl.enable(gl.CULL_FACE);
      for (let i = 0; i < activeWorldTunnels.length; i++) {
        const wt = activeWorldTunnels[i];
        gl.bindVertexArray(wt.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, wt.indexCount, gl.UNSIGNED_SHORT, 0, 1);
      }
      gl.bindVertexArray(null);
      gl.enable(gl.CULL_FACE);

      // 2D. Sleek Articulated Skier
      gl.useProgram(progs.skier);
      gl.uniformMatrix4fv(U.skier.uViewProj, false, vpMat);
      gl.uniformMatrix4fv(U.skier.uLightViewProj, false, lVpMat);
      gl.uniform1i(U.skier.uShadowMap, 1);
      gl.uniform3fv(U.skier.uCamPos, camPos);
      gl.uniform3f(U.skier.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.skier.uSunColor, liveTheme.sunCol);
      gl.uniform3fv(U.skier.uSkyAmbient, liveTheme.skyAmb);
      gl.uniform3fv(U.skier.uGroundAmbient, liveTheme.groundAmb);
      gl.uniform3fv(U.skier.uFogColor, liveTheme.fogCol);
      gl.uniform1f(U.skier.uFogDensity, activeFog);
      gl.uniform1f(U.skier.uShadowTexel, 1.0 / q.shadowSize);
      gl.uniform1i(U.skier.uShadowTaps, q.shadowTaps);
      skierModel.render(gl, U.skier.uModel, U.skier.uPartColor, U.skier.uPartSpec, mode === 'play' && cameraMode === 1);
      for (const r of remotes.values()) {
        if (!r.active) continue;
        if (!r.hasSkin) r.model.setTint(r.col, r.ski);
        r.model.render(gl, U.skier.uModel, U.skier.uPartColor, U.skier.uPartSpec, false);
      }

      // 2D-bis. Transparent Reflective Alpine Lake Water
      if (activeWaterLakes > 0) {
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.useProgram(progs.water);
        gl.uniformMatrix4fv(U.water.uViewProj, false, vpMat);
        gl.uniform3fv(U.water.uCamPos, camPos);
        gl.uniform3f(U.water.uSunDir, sx, sy, sz);
        gl.uniform3fv(U.water.uSunColor, liveTheme.sunCol);
        gl.uniform3fv(U.water.uZenithColor, liveTheme.zenith);
        gl.uniform3fv(U.water.uHorizonColor, liveTheme.horizon);
        gl.uniform3fv(U.water.uFogColor, liveTheme.fogCol);
        gl.uniform1f(U.water.uFogDensity, activeFog);
        gl.uniform1f(U.water.uTime, globalTime);
        gl.bindVertexArray(waterVao);
        gl.drawElementsInstanced(gl.TRIANGLES, waterDiscIdx.length, gl.UNSIGNED_SHORT, 0, activeWaterLakes);
        gl.bindVertexArray(null);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
      }

      // 2E. Soft Powder Spray Particles
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(progs.particle);
      gl.uniformMatrix4fv(U.particle.uViewProj, false, vpMat);
      gl.uniform3fv(U.particle.uCamPos, camPos);
      gl.uniform3fv(U.particle.uSunColor, liveTheme.sunCol);
      gl.uniform3fv(U.particle.uSkyAmbient, liveTheme.skyAmb);
      gl.uniform3fv(U.particle.uFogColor, liveTheme.fogCol);
      gl.uniform1f(U.particle.uFogDensity, activeFog);

      gl.bindVertexArray(pVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, pPosVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pPosSize.subarray(0, activeMaxParticles * 4));
      gl.bindBuffer(gl.ARRAY_BUFFER, pAlphaVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pAlpha.subarray(0, activeMaxParticles));
      gl.drawElementsInstanced(gl.TRIANGLES, pMesh.indexCount, gl.UNSIGNED_SHORT, 0, activeMaxParticles);
      gl.bindVertexArray(null);

      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);

      // Pseudos au-dessus des joueurs distants
      if (remotes.size) {
        const tw = el.hud.clientWidth || window.innerWidth, th = el.hud.clientHeight || window.innerHeight;
        for (const r of remotes.values()) {
          let show = false;
          if (r.active && mode === 'play') {
            const wx = r.st.x, wy = r.st.y + 2.3, wz = r.st.z;
            const cx = vpMat[0] * wx + vpMat[4] * wy + vpMat[8] * wz + vpMat[12];
            const cy = vpMat[1] * wx + vpMat[5] * wy + vpMat[9] * wz + vpMat[13];
            const cw2 = vpMat[3] * wx + vpMat[7] * wy + vpMat[11] * wz + vpMat[15];
            const dist = Math.hypot(wx - camPos[0], wy - camPos[1], wz - camPos[2]);
            if (cw2 > 0.2 && dist < 260) {
              const px = (cx / cw2 * 0.5 + 0.5) * tw, py = (1 - (cy / cw2 * 0.5 + 0.5)) * th;
              r.tag.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-100%)`;
              r.tag.style.opacity = String(Math.max(0.35, 1 - dist / 260));
              show = true;
            }
          }
          r.tag.style.display = show ? 'block' : 'none';
        }
      }

      // Minimal HUD update
      if (mode === 'play') {
        el.speed.textContent = Math.round(st.speedKmh);
        el.alt.textContent = `${AlpineTerrain.getAltitudeMeters(st.y).toLocaleString('fr-FR')} m`;
        el.score.textContent = `${Math.round(st.score).toLocaleString('fr-FR')} pts`;

        if (AlpineNet.isActive() && Math.floor(globalTime * 4) !== Math.floor((globalTime - dt) * 4)) {
          const rows = [{ name: AlpineNet.cleanName(mpEl.name.value), pts: Math.round(st.score), col: '#ffffff', me: true }];
          for (const r of remotes.values()) {
            rows.push({ name: r.name, pts: Math.round(r.st.score || 0), col: `rgb(${r.col.map(c => Math.round(c * 255)).join(',')})`, me: false });
          }
          rows.sort((a, b) => b.pts - a.pts);
          el.scoreboard.innerHTML = rows.slice(0, 6).map((row, idx) =>
            `<div class="sb-row${row.me ? ' sb-me' : ''}"><span class="sb-name"><span class="sb-dot" style="background:${row.col}"></span>${idx + 1}. ${row.name}</span><span class="sb-pts">${row.pts.toLocaleString('fr-FR')}</span></div>`
          ).join('');
        }
      }
    }

    requestAnimationFrame(frame);
  }

  return { boot };
})();

window.addEventListener('DOMContentLoaded', AlpineGame.boot);
