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

  // Quality presets: Auto starts Balanced and adapts on Chromebook; Turbo = Max FPS
  const QUALITIES = [
    { label: 'Auto',  maxDpr: 1.00, shadowSize: 512,  shadowTaps: 1, shadowSkip: 2, maxParticles: 180, snowRate: 60 },
    { label: 'Éco',   maxDpr: 0.85, shadowSize: 512,  shadowTaps: 1, shadowSkip: 3, maxParticles: 90,  snowRate: 30 },
    { label: 'Haute', maxDpr: 1.00, shadowSize: 1024, shadowTaps: 4, shadowSkip: 2, maxParticles: 340, snowRate: 110 },
    { label: 'Turbo', maxDpr: 0.72, shadowSize: 256,  shadowTaps: 0, shadowSkip: 99, maxParticles: 0,  snowRate: 0 }
  ];

  const TOROID_SPAN = 96.0;
  const DEFORM_TEX_SIZE = 1024;

  function boot() {
    const canvas = document.getElementById('gl-canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      desynchronized: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });

    if (!gl) {
      document.body.innerHTML = `<div style="padding:32px;color:#fff;font-family:sans-serif;max-width:520px">
        <p style="font-size:16px;margin-bottom:12px">WebGL2 est requis pour exécuter ce jeu (ou le processus GPU vient de redémarrer).</p>
        <button type="button" onclick="try{const s=JSON.parse(localStorage.getItem('poudreuse.settings.v1')||'{}');s.fpsUncapped=0;s.frameGen=0;localStorage.setItem('poudreuse.settings.v1',JSON.stringify(s));}catch(_){}location.reload();" style="padding:10px 16px;border-radius:8px;border:none;background:#38bdf8;color:#081018;font-weight:700;cursor:pointer">Réinitialiser VSync et recharger</button>
      </div>`;
      return;
    }

    let glLost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); glLost = true; });
    canvas.addEventListener('webglcontextrestored', () => { glLost = false; });

    const progs = AlpineShaders.buildAllPrograms(gl);

    function getUniforms(prog, list) {
      const u = {};
      for (const n of list) u[n] = gl.getUniformLocation(prog, n);
      return u;
    }

    const U = {
      stamp: getUniforms(progs.stamp, ['uP0', 'uP1', 'uHalfWidth', 'uDepth', 'uBerm', 'uBermBias', 'uWrapShift']),
      sky: getUniforms(progs.sky, ['uInvViewProj', 'uCamPos', 'uSunDir', 'uZenithColor', 'uHorizonColor', 'uSunColor', 'uTime', 'uNightFactor', 'uWhiteoutFactor', 'uRealistic']),
      terrain: getUniforms(progs.terrain, ['uMapA', 'uMapB', 'uMapC', 'uMapD', 'uMapE', 'uAnchorXZ', 'uSkierPos', 'uViewProj', 'uLightViewProj', 'uNoiseTex', 'uSnowDeformTex', 'uDetailTex', 'uCamPos', 'uCamFwdXZ', 'uRingParams', 'uRingMeta', 'uSunDir', 'uSunColor', 'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogDensity', 'uShadowTexel', 'uShadowTaps', 'uShadowMap', 'uHeadlampOn', 'uHeadlampPos', 'uHeadlampDir', 'uRealistic']),
      prop: getUniforms(progs.prop, ['uViewProj', 'uLightViewProj', 'uDetailTex', 'uCamPos', 'uSunDir', 'uSunColor', 'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogDensity', 'uShadowTexel', 'uShadowTaps', 'uShadowMap', 'uNightFactor', 'uHeadlampOn', 'uHeadlampPos', 'uHeadlampDir', 'uRealistic']),
      shadowStd: getUniforms(progs.shadowStd, ['uLightMVP']),
      shadowTerrain: getUniforms(progs.shadowTerrain, ['uMapA', 'uMapB', 'uMapC', 'uMapD', 'uMapE', 'uAnchorXZ', 'uSkierPos', 'uLightViewProj', 'uNoiseTex']),
      shadowProp: getUniforms(progs.shadowProp, ['uLightViewProj']),
      skier: getUniforms(progs.skier, ['uModel', 'uViewProj', 'uLightViewProj', 'uCamPos', 'uSunDir', 'uSunColor', 'uSkyAmbient', 'uGroundAmbient', 'uFogColor', 'uFogDensity', 'uShadowTexel', 'uShadowTaps', 'uShadowMap', 'uDetailTex', 'uPartColor', 'uPartSpec', 'uRealistic']),
      particle: getUniforms(progs.particle, ['uViewProj', 'uCamPos', 'uSunColor', 'uSkyAmbient', 'uFogColor', 'uFogDensity']),
      water: getUniforms(progs.water, ['uViewProj', 'uCamPos', 'uSunDir', 'uSunColor', 'uZenithColor', 'uHorizonColor', 'uFogColor', 'uFogDensity', 'uTime', 'uRealistic']),
      reproj: getUniforms(progs.reproj, ['uColorTex', 'uDepthTex', 'uReprojMat', 'uDoReproj']),
      post: getUniforms(progs.post, ['uColorTex', 'uTexelSize', 'uSpeedBlur'])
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

    // 1B. Mipmapped & Anisotropic 256x256 RGBA8 Detail Texture for AAA (R: granite, G: fissures, B: sastrugi, A: pine needles)
    const detailData = new Uint8Array(256 * 256 * 4);
    const nt = AlpineMath.NOISE_TABLE;
    const sampleNT = (x, y, freq) => {
      const fx = (((x * freq) % 256) + 256) % 256;
      const fy = (((y * freq) % 256) + 256) % 256;
      const x0 = Math.floor(fx) & 255, y0 = Math.floor(fy) & 255;
      const x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255;
      const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const n00 = nt[y0 * 256 + x0] / 255, n10 = nt[y0 * 256 + x1] / 255;
      const n01 = nt[y1 * 256 + x0] / 255, n11 = nt[y1 * 256 + x1] / 255;
      return (n00 * (1 - sx) + n10 * sx) * (1 - sy) + (n01 * (1 - sx) + n11 * sx) * sy;
    };
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;
        const g1 = sampleNT(x, y, 0.25) * 0.52 + sampleNT(x, y, 0.5) * 0.30 + sampleNT(x, y, 1.0) * 0.18;
        const f1 = sampleNT(x + 37, y + 91, 0.25) * 0.55 + sampleNT(x + 13, y + 53, 0.5) * 0.30 + sampleNT(x, y, 1.0) * 0.15;
        const s1 = sampleNT(x * 0.5, y * 1.5, 0.25) * 0.60 + sampleNT(x, y * 2.0, 0.5) * 0.40;
        const bough = Math.sin((x / 256) * Math.PI * 16.0 + (y / 256) * Math.PI * 4.0) * 0.5 + 0.5;
        const needle = sampleNT(x * 1.5, y * 0.75, 0.5) * 0.60 + sampleNT(x, y, 1.0) * 0.40;
        detailData[i]     = Math.max(0, Math.min(255, Math.round(g1 * 255)));
        detailData[i + 1] = Math.max(0, Math.min(255, Math.round(f1 * 255)));
        detailData[i + 2] = Math.max(0, Math.min(255, Math.round(s1 * 255)));
        detailData[i + 3] = Math.max(0, Math.min(255, Math.round((needle * 0.72 + bough * 0.28) * 255)));
      }
    }
    const detailTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, detailTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, detailData);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
    if (anisoExt) {
      const maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
    }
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

    // 4. World-Locked Nested Clipmap Terrain Rings + Props + Skier + Particles
    const clipRingsClassic = AlpineTerrain.createClipmapRings(gl, false);
    const clipRingsAAA = AlpineTerrain.createClipmapRings(gl, true);
    const skierModel = AlpineSkier.buildHierarchy(gl);
    skierModel.setAppearance(AlpineShop.getAppearance());

    function createInstancedProp(meshData, maxCount, aaaMeshData = null) {
      const instData = new Float32Array(maxCount * 8);
      const instVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);

      function buildPropVao(md) {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, md.vertices, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 12);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 44, 24);
        gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 44, 36);

        const ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, md.indices, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
        gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
        gl.vertexAttribDivisor(4, 1);
        gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
        gl.vertexAttribDivisor(5, 1);
        gl.bindVertexArray(null);
        return { vao, indexCount: md.indexCount };
      }

      const classic = buildPropVao(meshData);
      const aaa = aaaMeshData ? buildPropVao(aaaMeshData) : null;
      return {
        vao: classic.vao, indexCount: classic.indexCount,
        classicVao: classic.vao, classicIndexCount: classic.indexCount,
        aaaVao: aaa ? aaa.vao : null, aaaIndexCount: aaa ? aaa.indexCount : 0,
        instVbo, instData, maxCount, active: 0
      };
    }

    const props = {
      trees:       createInstancedProp(AlpineMeshes.createPineTreeMesh(), 1200, AlpineAssets.getPropMesh('pine', 'high')),
      treesLod:    createInstancedProp(AlpineMeshes.createPineTreeLodMesh(), 3600, AlpineAssets.getPropMesh('pine', 'lod')),
      rocks:       createInstancedProp(AlpineMeshes.createRockMesh(19), 520, AlpineAssets.getPropMesh('rock', 'high')),
      chalets:     createInstancedProp(AlpineMeshes.createChaletMesh(), 40, AlpineAssets.getPropMesh('chalet', 'high')),
      stations:    createInstancedProp(AlpineMeshes.createStationMesh(), 4),
      lakes:       createInstancedProp(AlpineMeshes.createLakeMesh(), 18),
      pylons:      createInstancedProp(AlpineMeshes.createPylonMesh(), 40),
      cables:      createInstancedProp(AlpineMeshes.createCableMesh(), 80),
      chairs:      createInstancedProp(AlpineMeshes.createChairMesh(), 80),
      checkpoints: createInstancedProp(AlpineMeshes.createCheckpointMesh(), 32, AlpineAssets.getPropMesh('checkpoint', 'high')),
      markers:     createInstancedProp(AlpineMeshes.createMarkerMesh(), 480, AlpineAssets.getPropMesh('marker', 'high')),
      sideNets:    createInstancedProp(AlpineMeshes.createSideNetMesh(), 520, AlpineAssets.getPropMesh('sideNet', 'high')),
      treeNets:    createInstancedProp(AlpineMeshes.createTreeNetMesh(), 120, AlpineAssets.getPropMesh('treeNet', 'high')),
      rails:       createInstancedProp(AlpineMeshes.createRailMesh(), 48),
      ramps:       createInstancedProp(AlpineMeshes.createRampMesh(), 36)
    };
    const PROP_KEYS = ['trees', 'treesLod', 'rocks', 'chalets', 'stations', 'lakes', 'pylons', 'cables', 'chairs', 'checkpoints', 'markers', 'sideNets', 'treeNets', 'rails', 'ramps'];
    const SHADOW_PROP_KEYS = ['trees', 'rocks', 'chalets', 'stations', 'lakes', 'pylons', 'chairs', 'checkpoints', 'rails', 'ramps'];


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

    // Zero-Latency x2 Frame Generation FBO (Color + Depth)
    let fgFbo = null, fgColorTex = null, fgDepthTex = null, fgW = 0, fgH = 0;
    let fgPhase = 0, fgHasPrev = false;
    const fgPrevVP = new Float32Array(16), fgReprojMat = new Float32Array(16);
    const fgVao = gl.createVertexArray();
    function ensureFgFbo(w, h) {
      if (w === fgW && h === fgH && fgFbo) return;
      if (fgColorTex) gl.deleteTexture(fgColorTex);
      if (fgDepthTex) gl.deleteTexture(fgDepthTex);
      if (fgFbo) gl.deleteFramebuffer(fgFbo);

      fgColorTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, fgColorTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      fgDepthTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, fgDepthTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);

      fgFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fgFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fgColorTex, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, fgDepthTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      fgW = w; fgH = h;
      fgHasPrev = false;
      fgPhase = 0;
    }

    function drawReprojPass(doReproj, targetFbo = null) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo);
      gl.viewport(0, 0, cw, ch);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.ALWAYS);
      gl.depthMask(true);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.useProgram(progs.reproj);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fgColorTex);
      gl.uniform1i(U.reproj.uColorTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, fgDepthTex);
      gl.uniform1i(U.reproj.uDepthTex, 1);
      gl.uniform1i(U.reproj.uDoReproj, doReproj ? 1 : 0);
      if (doReproj) gl.uniformMatrix4fv(U.reproj.uReprojMat, false, fgReprojMat);
      gl.bindVertexArray(fgVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.depthFunc(gl.LESS);
      gl.enable(gl.CULL_FACE);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    }

    // Lightweight AAA Post-Processing FBO (allocated & used ONLY in Réaliste mode)
    let postFbo = null, postColorTex = null, postDepthRb = null, postW = 0, postH = 0;
    function ensurePostFbo(w, h) {
      if (w === postW && h === postH && postFbo) return;
      if (postColorTex) gl.deleteTexture(postColorTex);
      if (postDepthRb) gl.deleteRenderbuffer(postDepthRb);
      if (postFbo) gl.deleteFramebuffer(postFbo);

      postColorTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, postColorTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);

      postDepthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, postDepthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);

      postFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, postFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, postColorTex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, postDepthRb);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      postW = w; postH = h;
    }

    function drawPostPass(speedBlur) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.depthMask(false);
      gl.useProgram(progs.post);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, postColorTex);
      gl.uniform1i(U.post.uColorTex, 0);
      gl.uniform2f(U.post.uTexelSize, 1.0 / cw, 1.0 / ch);
      gl.uniform1f(U.post.uSpeedBlur, speedBlur);
      gl.bindVertexArray(fgVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
    }

    // Toroidal Clear & Continuous Ski Stamping Helpers
    const remotes = new Map(); // joueurs distants (multijoueur P2P)
    let prevClearX = 0, prevClearZ = -20;

    function resetSnowDeform(cx, cz) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, null);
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

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, null);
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

      const isSb = model.isSnowboard && model.isSnowboard();
      const depth = AlpineMath.clamp(0.45 + st.snowSink * 1.65 + st.compression * 0.45, 0.34, 0.98) * (st.powderDepth > 0.05 ? 1 : 0.3);
      const berm  = AlpineMath.clamp(0.38 + st.carveAbs * 0.52 + st.brake * 0.55 + st.compression * 0.35, 0.25, 1.0);
      const halfW = (isSb ? 0.35 : 0.25) + st.carveAbs * 0.14 + st.brake * 0.22;
      const bias  = st.steer * 0.85;

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, null);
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
    function spawnBurst(x, y, z, count, spread, upMin, upMax) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.2 + Math.random() * spread;
        spawnPowder(
          x + (Math.random() - 0.5) * 0.6,
          y + 0.25 + Math.random() * 0.4,
          z + (Math.random() - 0.5) * 0.6,
          Math.cos(a) * sp,
          upMin + Math.random() * (upMax - upMin),
          Math.sin(a) * sp,
          0.14 + Math.random() * 0.16,
          0.45 + Math.random() * 0.40
        );
      }
    }

    const physics = AlpinePhysics.createEngine({
      onJump: () => {
        AlpineAudio.playPowderThump(0.25);
        camSpringVel += 2.1;
        camFovKick = Math.min(0.08, camFovKick + 0.025);
        const st = physics.state;
        spawnBurst(st.x, st.y, st.z, 8, 2.8, 1.0, 2.4);
      },
      onRail: () => {
        AlpineAudio.playRail();
        camSpringVel -= 2.2;
        camShake = Math.min(1.0, camShake + 0.18);
        const st = physics.state;
        spawnBurst(st.x, st.y, st.z, 10, 3.6, 1.4, 3.2);
      },
      onTrick: (label, pts, comboCount = 1, bonus = 0) => {
        awardProgress(pts, pts);
        AlpineAudio.playTrick();
        camFovKick = Math.min(0.10, camFovKick + 0.036);
        showToast(comboCount > 1 ? `×${comboCount} COMBO · ${label}  +${pts}` : `${label}  +${pts}`);
        pulseEl(el.score, 'pop');
        const st = physics.state;
        spawnBurst(st.x, st.y + 0.5, st.z, 14, 4.4, 2.2, 4.8);
      },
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
    function detectTouchDevice() {
      const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      const hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
      return coarse || (hasTouch && window.innerWidth <= 1100);
    }
    let touchOn = detectTouchDevice();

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
    const commEl = {
      box: document.getElementById('comm-box'),
      log: document.getElementById('chat-log'),
      form: document.getElementById('chat-form'),
      input: document.getElementById('chat-input'),
      send: document.getElementById('chat-send'),
      btnVoice: document.getElementById('btn-voice')
    };

    let lastPtsSyncMs = 0;
    function syncSocialProgress(force = false) {
      const now = performance.now();
      if (!force && now - lastPtsSyncMs < 4000) return;
      lastPtsSyncMs = now;
      AlpineSocial.updateStatus({
        plv: AlpineShop.getLevelInfo().level,
        pts: AlpineShop.getTotalPoints(),
        state: mode === 'play' ? 'play' : 'menu',
        room: AlpineNet.code(),
        map: typeof mapIdx !== 'undefined' ? mapIdx : 3
      });
    }

    function setTheme(idx) {
      themeIdx = (idx + THEMES.length) % THEMES.length;
      el.btnThemeHud.textContent = `${THEMES[themeIdx].name} [T]`;
      document.querySelectorAll('#menu-themes .pill').forEach(p => {
        p.classList.toggle('active', Number(p.dataset.theme) === themeIdx);
      });
    }

    function pulseEl(node, cls) {
      if (!node) return;
      node.classList.remove(cls);
      void node.offsetWidth;
      node.classList.add(cls);
    }

    function startSki(preserveLevel = false) {
      const keepLvl = preserveLevel === true;
      if (!keepLvl && typeof stopLevelRun === 'function') stopLevelRun(true);
      AlpineAudio.init();
      AlpineVoice.unlockPlayback();
      mode = 'play';
      nextCpIdx = 1;
      physics.reset(true);
      offsetSpawn();
      camSpringY = 0; camSpringVel = 0; camShake = 0; camFovKick = 0.04; camRoll = 0; camLatOff = 0;
      // Smooth swoop from current menu camera into gameplay (clamped if far away)
      const dxC = camPos[0] - physics.state.x, dzC = camPos[2] - physics.state.z;
      if (dxC * dxC + dzC * dzC < 900) {
        camBase[0] = camPos[0]; camBase[1] = camPos[1]; camBase[2] = camPos[2];
      } else {
        camBase[0] = physics.state.x; camBase[1] = physics.state.y + 5.2; camBase[2] = physics.state.z + 11.0;
      }
      resetSnowDeform(physics.state.x, physics.state.z);
      shopEl.modal.classList.add('hidden');
      setEl.modal.classList.add('hidden');
      if (typeof lbEl !== 'undefined' && lbEl.modal) lbEl.modal.classList.add('hidden');
      if (typeof lvlUi !== 'undefined') {
        if (lvlUi.modal) lvlUi.modal.classList.add('hidden');
        if (lvlUi.fin) lvlUi.fin.classList.add('hidden');
      }
      if (typeof socialEl !== 'undefined') {
        if (socialEl.nameModal) socialEl.nameModal.classList.add('hidden');
        if (socialEl.friendsModal) socialEl.friendsModal.classList.add('hidden');
      }
      if (!keepLvl) raceStart();
      el.menu.classList.add('hidden');
      el.hud.classList.remove('hidden');
      pulseEl(el.hud, 'hud-enter');
      el.touch.classList.toggle('hidden', !touchOn);
      el.hint.style.opacity = '1';
      syncCommUI();
      syncSocialProgress(true);
      setTimeout(() => { if (mode === 'play') el.hint.style.opacity = '0.35'; }, 6000);
    }

    function backToMenu() {
      mode = 'menu';
      AlpineVoice.setPTT(false);
      raceStop();
      if (typeof stopLevelRun === 'function') stopLevelRun(true);
      physics.reset(true);
      resetSnowDeform(physics.state.x, physics.state.z);
      el.hud.classList.add('hidden');
      el.touch.classList.add('hidden');
      el.menu.classList.remove('hidden');
      syncCommUI();
      syncSocialProgress(true);
      if (typeof renderLeaderboard === 'function') renderLeaderboard();
      AlpineSocial.requestLeaderboard();
    }

    let toastTimer = 0;
    let lastShownTrickKey = '';
    let nextCpIdx = 1;
    function showToast(msg, variant = '') {
      el.toast.textContent = msg;
      el.toast.classList.remove('show', 'toast-lvl', 'toast-cp');
      if (variant) el.toast.classList.add(variant);
      void el.toast.offsetWidth;
      el.toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.toast.classList.remove('show'), variant === 'toast-lvl' ? 3000 : 2100);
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
    if (el.btnResetHud) el.btnResetHud.addEventListener('click', () => {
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

    const settings = { gfxMode: 1, quality: 0, renderDist: 1, shadows: 1, particles: 1, camDyn: 1, mouseCtrl: 0, touchCtrl: 0, frameGen: 0, fpsUncapped: 0, chatOn: 1, voiceMode: 1, voiceVol: 1 };
    try {
      const raw = localStorage.getItem('poudreuse.settings.v1');
      if (raw) Object.assign(settings, JSON.parse(raw));
    } catch (_) {}
    qualityIdx = AlpineMath.clamp(settings.quality | 0, 0, 3);

    const setEl = {
      btn: document.getElementById('btn-settings'),
      modal: document.getElementById('settings-modal'),
      close: document.getElementById('settings-close')
    };
    const clEl = {
      btn: document.getElementById('btn-changelog'),
      modal: document.getElementById('changelog-modal'),
      close: document.getElementById('changelog-close')
    };
    if (clEl.btn && clEl.modal) {
      clEl.btn.addEventListener('click', () => clEl.modal.classList.remove('hidden'));
      clEl.close?.addEventListener('click', () => clEl.modal.classList.add('hidden'));
      clEl.modal.addEventListener('click', (e) => { if (e.target === clEl.modal) clEl.modal.classList.add('hidden'); });
    }
    function saveSettings() {
      try { localStorage.setItem('poudreuse.settings.v1', JSON.stringify(settings)); } catch (_) {}
    }
    function syncTouchUI() {
      touchOn = settings.touchCtrl === 1 ? true : (settings.touchCtrl === 2 ? false : detectTouchDevice());
      document.body.classList.toggle('touch-active', touchOn);
      if (mode === 'play') el.touch.classList.toggle('hidden', !touchOn);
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
    function syncGfxMode() {
      const isAAA = !!settings.gfxMode;
      for (const k of PROP_KEYS) {
        const pr = props[k];
        if (!pr || !pr.aaaVao) continue;
        pr.vao = isAAA ? pr.aaaVao : pr.classicVao;
        pr.indexCount = isAAA ? pr.aaaIndexCount : pr.classicIndexCount;
      }
    }
    function syncSettingsUI() {
      document.querySelectorAll('#settings-modal .set-opts[data-set]').forEach(grp => {
        const k = grp.dataset.set;
        grp.querySelectorAll('button').forEach(b => {
          b.classList.toggle('active', Number(b.dataset.val) === Number(settings[k]));
        });
      });
      syncGfxMode();
      AlpineVoice.setMode(Number(settings.voiceMode));
      AlpineVoice.setVolume(Number(settings.voiceVol));
      syncMouseUI();
      syncTouchUI();
      if (typeof syncCommUI === 'function') syncCommUI();
    }
    document.querySelectorAll('#settings-modal .set-opts[data-set]').forEach(grp => {
      const k = grp.dataset.set;
      grp.querySelectorAll('button').forEach(b => {
        b.addEventListener('click', () => {
          settings[k] = Number(b.dataset.val);
          if (k === 'quality') { qualityIdx = settings.quality; renderScale = 1.0; resizeCanvas(); }
          if (k === 'renderDist') { lastPropCellKey = ''; }
          if (k === 'voiceMode' && settings.voiceMode > 0) AlpineVoice.unlockPlayback();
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

    // ===== PWA : Service Worker & installation =====
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
    }
    const btnInstall = document.getElementById('btn-install');
    let deferredInstallPrompt = null;
    const isStandaloneApp = (window.matchMedia && window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) || window.navigator.standalone === true;
    const isIosDevice = /iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (btnInstall && !isStandaloneApp) {
      if (isIosDevice) btnInstall.classList.remove('hidden');
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        btnInstall.classList.remove('hidden');
      });
      window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        btnInstall.classList.add('hidden');
        showToast('VERTIGE installé !');
      });
      btnInstall.addEventListener('click', async () => {
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          try {
            const res = await deferredInstallPrompt.userChoice;
            if (res && res.outcome === 'accepted') btnInstall.classList.add('hidden');
          } catch (_) {}
          deferredInstallPrompt = null;
        } else if (isIosDevice) {
          btnInstall.textContent = 'Partager → Écran d’accueil';
          setTimeout(() => { btnInstall.textContent = 'Installer l\'app'; }, 4200);
        }
      });
    }


    // ===== Banque, Niveaux & Boutique =====
    const lvlEl = {
      menuNum: document.getElementById('menu-lvl-num'),
      menuRank: document.getElementById('menu-lvl-rank'),
      menuFill: document.getElementById('menu-lvl-fill'),
      menuXp: document.getElementById('menu-lvl-xp'),
      hudTxt: document.getElementById('hud-lvl-txt'),
      hudFill: document.getElementById('hud-lvl-fill'),
      shopLvl: document.getElementById('shop-lvl')
    };
    const shopEl = {
      btn: document.getElementById('btn-shop'),
      modal: document.getElementById('shop-modal'),
      bank: document.getElementById('shop-bank'),
      body: document.getElementById('shop-body'),
      close: document.getElementById('shop-close')
    };
    let shopTab = 'cases';
    let lockerSub = 'skis';
    let caseSpinRaf = 0;
    let caseSpinning = false;
    let distXpAccum = 0;

    function refreshBankUI() {
      const b = AlpineShop.getSave().bank.toLocaleString('fr-FR');
      shopEl.btn.textContent = `Boutique · ${b} pts`;
      shopEl.bank.textContent = `${b} pts`;
    }
    function refreshLevelUI() {
      const lv = AlpineShop.getLevelInfo();
      const pct = `${(lv.progress * 100).toFixed(1)}%`;
      if (lvlEl.menuNum) lvlEl.menuNum.textContent = `Niv. ${lv.level}`;
      if (lvlEl.menuRank) lvlEl.menuRank.textContent = lv.rank;
      if (lvlEl.menuFill) lvlEl.menuFill.style.width = pct;
      if (lvlEl.menuXp) lvlEl.menuXp.textContent = `${lv.curXp.toLocaleString('fr-FR')} / ${lv.nextXp.toLocaleString('fr-FR')} XP`;
      if (lvlEl.hudTxt) lvlEl.hudTxt.textContent = `Niv. ${lv.level}`;
      if (lvlEl.hudFill) lvlEl.hudFill.style.width = pct;
      if (lvlEl.shopLvl) lvlEl.shopLvl.textContent = `Niv. ${lv.level} · ${lv.rank}`;
    }
    function awardProgress(pts, xp = pts) {
      if (pts > 0) AlpineShop.addPoints(pts);
      const res = xp > 0 ? AlpineShop.addXp(xp) : { leveledUp: false };
      refreshBankUI();
      refreshLevelUI();
      if (res.leveledUp) {
        AlpineAudio.playLevelUp();
        showToast(`Niveau ${res.level} ! · ${res.rank} (+${res.bonusPts} pts)`, 'toast-lvl');
        if (mode === 'play') {
          const st = physics.state;
          spawnBurst(st.x, st.y + 0.8, st.z, 22, 5.5, 2.8, 5.8);
          camFovKick = Math.min(0.11, camFovKick + 0.045);
        }
        if (AlpineNet.isActive()) AlpineNet.sendMeta();
      }
      if ((pts > 0 || res.leveledUp) && typeof syncSocialProgress === 'function') {
        syncSocialProgress(res.leveledUp);
      }
      if (mode === 'menu' && typeof renderLeaderboard === 'function') {
        renderLeaderboard();
      }
      return res;
    }
    refreshLevelUI();
    function applyLocalAppearance() {
      skierModel.setAppearance(AlpineShop.getAppearance());
      if (AlpineNet.isActive()) AlpineNet.sendMeta();
    }
    let skinPreviewer = null;
    function getPreviewer() {
      if (!skinPreviewer) skinPreviewer = AlpineSkier.createSkinPreviewer();
      return skinPreviewer;
    }

    function updateShop3DPreviews(timeSec = globalTime) {
      if (!shopEl.body || shopEl.modal.classList.contains('hidden')) return;
      const pv = getPreviewer();
      if (!pv.available) return;
      const canvases = shopEl.body.querySelectorAll('canvas.skin-3d-canvas');
      if (!canvases.length) return;
      const br = shopEl.body.getBoundingClientRect();
      const entries = [];
      for (let i = 0; i < canvases.length; i++) {
        const c = canvases[i];
        const r = c.getBoundingClientRect();
        if (r.width <= 0 || r.bottom < br.top - 40 || r.top > br.bottom + 40) continue;
        const item = AlpineShop.getSkinItem(c.dataset.kind, c.dataset.id);
        if (!item) continue;
        entries.push({ canvas: c, item, phase: i * 0.55 });
      }
      if (entries.length) pv.renderCanvases(entries, timeSec);
    }

    function stopCaseSpin() {
      if (caseSpinRaf) { cancelAnimationFrame(caseSpinRaf); caseSpinRaf = 0; }
      caseSpinning = false;
    }

    function startCaseSpin(caseId) {
      if (caseSpinning) return;
      AlpineAudio.init();
      const res = AlpineShop.openCase(caseId);
      if (!res.ok) {
        showToast('Pas assez de points pour cette caisse !');
        return;
      }
      caseSpinning = true;
      refreshBankUI();
      shopEl.body.className = 'shop-body cases-view';

      const pv = getPreviewer();
      const cardsHtml = res.strip.map(it => {
        const rar = AlpineShop.getRarity(it.rarity);
        const snap = pv.available ? pv.getSnapshotUrl(it) : '';
        const visual = snap
          ? `<img class="rc-3d" src="${snap}" alt="" />`
          : `<span class="rc-swatch" style="background:${it.hex}"></span>`;
        return `<div class="roulette-card" style="--rar-col:${rar.color}">
          ${visual}
          <span class="rc-kind">${it.kindLabel}</span>
          <span class="rc-name">${it.name}</span>
        </div>`;
      }).join('');

      shopEl.body.innerHTML = `
        <div class="roulette-stage">
          <div class="roulette-title">${res.caseDef.name}</div>
          <div class="roulette-wrap" id="roulette-wrap">
            <div class="roulette-needle" aria-hidden="true"></div>
            <div class="roulette-track" id="roulette-track">${cardsHtml}</div>
          </div>
          <div id="case-result-slot"></div>
        </div>
      `;

      const wrap = document.getElementById('roulette-wrap');
      const track = document.getElementById('roulette-track');
      const slot = document.getElementById('case-result-slot');
      const stride = 124; // 116px card + 8px gap
      const wrapW = wrap ? wrap.clientWidth : 520;
      // Petit décalage aléatoire réaliste dans la carte gagnante (±34px) façon CS
      const jitter = (Math.random() - 0.5) * 68;
      const targetX = Math.max(0, res.winIndex * stride + 58 - wrapW * 0.5 + jitter);
      const duration = 3800;
      const t0 = performance.now();
      let lastTickIdx = -1;

      function showResult() {
        caseSpinning = false;
        caseSpinRaf = 0;
        refreshBankUI();
        const won = res.won;
        const rar = AlpineShop.getRarity(won.rarity);
        if (rar.order >= 3) AlpineAudio.playLevelUp();
        else AlpineAudio.playCheckpoint();

        const svNow = AlpineShop.getSave();
        const canAgain = svNow.bank >= res.caseDef.price;
        const subTxt = res.isDuplicate
          ? `${won.kindLabel} · Doublon (+${res.refund.toLocaleString('fr-FR')} pts remboursés)`
          : `${won.kindLabel} · ${won.tag || 'Nouveau skin débloqué !'}`;
        const wonVisual = pv.available
          ? `<canvas class="skin-3d-canvas res-3d" width="216" height="158" data-kind="${won.kind}" data-id="${won.id}"></canvas>`
          : `<span class="rc-swatch" style="background:${won.hex};--rar-col:${rar.color};width:38px;height:38px"></span>`;

        if (!slot) return;
        slot.innerHTML = `
          <div class="case-result" style="--rar-col:${rar.color}">
            <span class="res-badge">${rar.name}</span>
            ${wonVisual}
            <div class="res-name">${won.name}</div>
            <div class="res-sub">${subTxt}</div>
            <div class="res-actions">
              <button type="button" class="mini-btn mp-primary" id="btn-case-equip">Équiper</button>
              <button type="button" class="mini-btn" id="btn-case-again" ${canAgain ? '' : 'disabled'}>Rouvrir (${res.caseDef.price.toLocaleString('fr-FR')} pts)</button>
              <button type="button" class="mini-btn" id="btn-case-back">Caisses</button>
            </div>
          </div>
        `;
        updateShop3DPreviews(globalTime);
        const btnEq = document.getElementById('btn-case-equip');
        if (btnEq) btnEq.addEventListener('click', () => {
          AlpineShop.equipItem(won.kind, won.id);
          applyLocalAppearance();
          btnEq.textContent = 'Équipé ✓';
          btnEq.disabled = true;
          showToast(`${won.name} équipé !`);
        });
        const btnAg = document.getElementById('btn-case-again');
        if (btnAg) btnAg.addEventListener('click', () => startCaseSpin(res.caseDef.id));
        const btnBk = document.getElementById('btn-case-back');
        if (btnBk) btnBk.addEventListener('click', () => renderShop());
      }

      function tickSpin(now) {
        const p = Math.min(1, (now - t0) / duration);
        const ease = 1 - Math.pow(1 - p, 4);
        const curX = targetX * ease;
        if (track) track.style.transform = `translate3d(${-curX.toFixed(2)}px,0,0)`;
        const idx = Math.floor((curX + wrapW * 0.5) / stride);
        if (idx !== lastTickIdx) {
          lastTickIdx = idx;
          AlpineAudio.playTick(0.92 + (1 - p) * 0.25);
        }
        if (p < 1) caseSpinRaf = requestAnimationFrame(tickSpin);
        else showResult();
      }
      caseSpinRaf = requestAnimationFrame(tickSpin);
    }

    function renderShop() {
      stopCaseSpin();
      const sv = AlpineShop.getSave();
      refreshBankUI();
      document.querySelectorAll('#shop-tabs .pill').forEach(b => b.classList.toggle('active', b.dataset.tab === shopTab));
      shopEl.body.className = 'shop-body' + (shopTab === 'upgrades' ? ' upg-list' : (shopTab === 'cases' ? ' cases-view' : ' locker-view'));

      if (shopTab === 'cases') {
        const tiers = {
          vallee: {
            code: 'TIER I',
            svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17l8-10 8 10"/><path d="M9 17h6"/></svg>'
          },
          alpage: {
            code: 'TIER II',
            svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6.5-9 4.5 6 2.5-3.5L21 17"/><path d="M3 17h18"/></svg>'
          },
          sommet: {
            code: 'TIER III',
            svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 3 21 12 12 21 3 12"/><polyline points="8.5 13.5 12 9 15.5 13.5"/></svg>'
          },
          glacier: {
            code: 'TIER IV',
            svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="2" x2="12" y2="22"/><line x1="3.3" y1="7" x2="20.7" y2="17"/><line x1="20.7" y1="7" x2="3.3" y2="17"/></svg>'
          },
          avalanche: {
            code: 'TIER V',
            svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10"/></svg>'
          },
          zenith: {
            code: 'TIER VI',
            svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.1 8.4 22 9.4 17 14.2 18.2 21 12 17.8 5.8 21 7 14.2 2 9.4 8.9 8.4"/></svg>'
          }
        };
        const rarOrder = ['common', 'rare', 'epic', 'legendary', 'mythic', 'secret'];
        shopEl.body.innerHTML = `
          <div class="cases-grid">
            ${AlpineShop.CASES.map(cs => {
              const can = sv.bank >= cs.price;
              const t = tiers[cs.id] || tiers.vallee;
              const oddsHtml = rarOrder.filter(k => (cs.odds[k] || 0) > 0).map(k => {
                const r = AlpineShop.getRarity(k);
                return `<span class="odd-pill"><span class="odd-dot" style="background:${r.color}"></span>${r.name} ${cs.odds[k]}%</span>`;
              }).join('');
              return `<div class="case-card" style="--case-col:${cs.accent}">
                <div class="case-head">
                  <div class="case-icon">${t.svg}</div>
                  <span class="case-tier num">${t.code}</span>
                </div>
                <div class="case-title">${cs.name}</div>
                <div class="case-tag">${cs.tag}</div>
                <div class="case-odds num">${oddsHtml}</div>
                <button type="button" class="mini-btn mp-primary case-open-btn" data-case="${cs.id}" ${can ? '' : 'disabled'}>Ouvrir · ${cs.price.toLocaleString('fr-FR')} pts</button>
              </div>`;
            }).join('')}
          </div>
          <div class="cases-foot">${AlpineShop.DROP_POOL.length} équipements 3D (Skis, Snowboards & Tenues) · Les doublons sont remboursés en points.</div>
        `;
        shopEl.body.querySelectorAll('[data-case]').forEach(btn => {
          btn.addEventListener('click', () => startCaseSpin(btn.dataset.case));
        });
      } else if (shopTab === 'locker') {
        const isSki = lockerSub === 'skis';
        const isBoard = lockerSub === 'boards';
        const kind = isSki ? 'ski' : (isBoard ? 'board' : 'char');
        const list = isSki ? AlpineShop.SKI_SKINS : (isBoard ? AlpineShop.BOARD_SKINS : AlpineShop.CHAR_SKINS);
        const owned = isSki ? sv.ownedSkis : (isBoard ? sv.ownedBoards : sv.ownedChars);
        const cur = isSki ? sv.ski : (isBoard ? sv.board : sv.char);

        // Tri : débloqués en premier, puis par rareté croissante
        const sorted = [...list].sort((a, b) => {
          const oa = owned.includes(a.id) ? 0 : 1;
          const ob = owned.includes(b.id) ? 0 : 1;
          if (oa !== ob) return oa - ob;
          return AlpineShop.getRarity(a.rarity).order - AlpineShop.getRarity(b.rarity).order;
        });

        const totalOwned = sv.ownedSkis.length + sv.ownedBoards.length + sv.ownedChars.length;
        const totalAll = AlpineShop.SKI_SKINS.length + AlpineShop.BOARD_SKINS.length + AlpineShop.CHAR_SKINS.length;
        const use3d = getPreviewer().available;

        shopEl.body.innerHTML = `
          <div class="locker-bar">
            <div class="locker-tabs" id="locker-tabs">
              <button type="button" class="mini-btn${isSki ? ' active' : ''}" data-sub="skis">Skis (${sv.ownedSkis.length}/${AlpineShop.SKI_SKINS.length})</button>
              <button type="button" class="mini-btn${isBoard ? ' active' : ''}" data-sub="boards">Snowboards (${sv.ownedBoards.length}/${AlpineShop.BOARD_SKINS.length})</button>
              <button type="button" class="mini-btn${!isSki && !isBoard ? ' active' : ''}" data-sub="chars">Tenues (${sv.ownedChars.length}/${AlpineShop.CHAR_SKINS.length})</button>
            </div>
            <span class="locker-count num">${totalOwned} / ${totalAll} débloqués</span>
          </div>
          <div class="locker-grid">
            ${sorted.map(it => {
              const isOwned = owned.includes(it.id);
              const isEq = cur === it.id && (isSki ? sv.gear === 'ski' : (isBoard ? sv.gear === 'board' : true));
              const rar = AlpineShop.getRarity(it.rarity);
              const lbl = isEq ? 'Équipé' : (isOwned ? 'Équiper' : 'Caisse');
              const cls = `shop-item rar-item${isEq ? ' equipped' : ''}${!isOwned ? ' locked' : ''}`;
              const previewEl = use3d
                ? `<canvas class="skin-3d-canvas shop-3d" width="180" height="132" data-kind="${kind}" data-id="${it.id}"></canvas>`
                : `<span class="shop-swatch" style="background:${it.hex}"></span>`;
              return `<button type="button" class="${cls}" data-id="${it.id}" style="--rar-col:${rar.color}" ${isOwned ? '' : 'disabled'}>
                ${previewEl}
                <span class="shop-rar-lbl">${rar.name}</span>
                <span class="shop-name">${it.name}</span>
                <span class="shop-tag">${it.tag || ''}</span>
                <span class="shop-price">${lbl}</span>
              </button>`;
            }).join('')}
          </div>
        `;
        shopEl.body.querySelectorAll('#locker-tabs [data-sub]').forEach(b => {
          b.addEventListener('click', () => { lockerSub = b.dataset.sub; renderShop(); });
        });
        shopEl.body.querySelectorAll('.shop-item:not([disabled])').forEach(btn => {
          btn.addEventListener('click', () => {
            const res = AlpineShop.equipItem(kind, btn.dataset.id);
            if (res.ok) {
              applyLocalAppearance();
              renderShop();
            }
          });
        });
        updateShop3DPreviews(globalTime);
      } else {
        shopEl.body.innerHTML = AlpineShop.UPGRADES.map(u => {
          const lv = sv.upg[u.id] || 0;
          const max = u.costs.length;
          const cost = lv < max ? u.costs[lv] : 0;
          const can = lv < max && sv.bank >= cost;
          const dots = Array.from({ length: max }, (_, i) => `<span class="upg-dot${i < lv ? ' on' : ''}"></span>`).join('');
          const btnTxt = lv >= max ? 'Max' : `${cost.toLocaleString('fr-FR')} pts`;
          const bonusTxt = (u.bonus && lv > 0) ? u.bonus(lv) : '';
          return `<div class="upg-row">
            <div class="upg-info">
              <span class="upg-title">${u.name} <span style="opacity:.6">Niv. ${lv}/${max}</span>${bonusTxt ? `<span class="upg-bonus num">${bonusTxt}</span>` : ''}</span>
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
    shopEl.btn.addEventListener('click', () => { shopEl.modal.classList.remove('hidden'); renderShop(); });
    shopEl.close.addEventListener('click', () => { stopCaseSpin(); shopEl.modal.classList.add('hidden'); });
    shopEl.modal.addEventListener('click', (e) => { if (e.target === shopEl.modal) { stopCaseSpin(); shopEl.modal.classList.add('hidden'); } });
    if (shopEl.body) shopEl.body.addEventListener('scroll', () => updateShop3DPreviews(globalTime), { passive: true });
    document.querySelectorAll('#shop-tabs .pill').forEach(b => {
      b.addEventListener('click', () => { shopTab = b.dataset.tab; renderShop(); });
    });
    refreshBankUI();

    // ===== Cartes =====
    let mapIdx = 3;
    function applyMap(i, silent) {
      if (typeof stopLevelRun === 'function') stopLevelRun(true);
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
      AlpineSocial.updateStatus({ map: mapIdx });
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

    // ===== Défis : 20 Niveaux Chronométrés =====
    const LEVELS_KEY = 'vertige.levels.v1';
    function loadLevelRecords() {
      try {
        const raw = localStorage.getItem(LEVELS_KEY);
        if (raw) { const d = JSON.parse(raw); if (d && typeof d === 'object') return d; }
      } catch (_) {}
      return {};
    }
    const levelRecords = loadLevelRecords();
    function saveLevelRecords() {
      try { localStorage.setItem(LEVELS_KEY, JSON.stringify(levelRecords)); } catch (_) {}
    }
    function fmtChrono(sec) {
      const s = Math.max(0, Number(sec) || 0);
      const m = Math.floor(s / 60);
      const r = s - m * 60;
      const whole = Math.floor(r);
      const cs = Math.floor((r - whole) * 100);
      return `${m}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
    }
    function medalFor(lvl, sec) {
      if (sec <= lvl.gold)   return { tier: 3, icon: '🥇', label: 'Or',     pts: 1200 };
      if (sec <= lvl.silver) return { tier: 2, icon: '🥈', label: 'Argent', pts: 700 };
      if (sec <= lvl.bronze) return { tier: 1, icon: '🥉', label: 'Bronze', pts: 400 };
      return { tier: 0, icon: '✓', label: 'Terminé', pts: 200 };
    }

    const lvlUi = {
      btn: document.getElementById('btn-levels'),
      modal: document.getElementById('levels-modal'),
      close: document.getElementById('levels-close'),
      body: document.getElementById('levels-body'),
      summary: document.getElementById('levels-summary'),
      hud: document.getElementById('level-hud'),
      lhName: document.getElementById('lh-name'),
      lhTime: document.getElementById('lh-time'),
      lhFill: document.getElementById('lh-fill'),
      lhDist: document.getElementById('lh-dist'),
      lhTarget: document.getElementById('lh-target'),
      fin: document.getElementById('level-finish'),
      finTitle: document.getElementById('lvl-fin-title'),
      finMedal: document.getElementById('lvl-fin-medal'),
      finTime: document.getElementById('lvl-fin-time'),
      finRec: document.getElementById('lvl-fin-record'),
      finTargets: document.getElementById('lvl-fin-targets'),
      finReward: document.getElementById('lvl-fin-reward'),
      btnRetry: document.getElementById('btn-lvl-retry'),
      btnNext: document.getElementById('btn-lvl-next'),
      btnList: document.getElementById('btn-lvl-list')
    };

    const levelRun = { active: false, idx: -1, lvl: null, time: 0, startZ: 0, finished: false };

    function renderLevelsModal() {
      const levels = AlpineTerrain.LEVELS;
      let completed = 0, medals = 0;
      for (const lv of levels) {
        const best = levelRecords[lv.id];
        if (typeof best === 'number') {
          completed++;
          medals += medalFor(lv, best).tier;
        }
      }
      if (lvlUi.summary) lvlUi.summary.textContent = `${completed} / ${levels.length} complétés · ${medals} / ${levels.length * 3} 🏅`;

      const tiers = ['Vallée', 'Alpage', 'Haute Montagne', 'Extrême'];
      lvlUi.body.innerHTML = tiers.map(tier => {
        const items = levels.filter(l => l.tier === tier);
        const cards = items.map(lv => {
          const best = levelRecords[lv.id];
          const hasBest = typeof best === 'number';
          const med = hasBest ? medalFor(lv, best) : null;
          return `<button type="button" class="lvl-card${hasBest ? ' done' : ''}" data-lvl="${lv.num - 1}">
            <div class="lvl-card-top">
              <span class="lvl-num num">NIVEAU ${String(lv.num).padStart(2, '0')}</span>
              <span class="lvl-medal">${med ? med.icon : '—'}</span>
            </div>
            <div class="lvl-name">${lv.name}</div>
            <div class="lvl-tag">${lv.tag}</div>
            <div class="lvl-meta num">
              <span>${lv.dist.toLocaleString('fr-FR')} m</span>
              <span class="lvl-best">${hasBest ? fmtChrono(best) : `🥇 ${fmtChrono(lv.gold)}`}</span>
            </div>
          </button>`;
        }).join('');
        return `<div><div class="lvl-tier-title">${tier}</div><div class="lvl-grid">${cards}</div></div>`;
      }).join('');

      lvlUi.body.querySelectorAll('.lvl-card').forEach(card => {
        card.addEventListener('click', () => startLevel(Number(card.dataset.lvl)));
      });
    }

    function stopLevelRun(clearMap = false) {
      levelRun.active = false;
      levelRun.finished = false;
      levelRun.lvl = null;
      levelRun.idx = -1;
      if (lvlUi.hud) lvlUi.hud.classList.add('hidden');
      if (lvlUi.fin) lvlUi.fin.classList.add('hidden');
      if (clearMap) AlpineTerrain.clearLevel();
    }

    function startLevel(idx) {
      const lvl = AlpineTerrain.setLevel(idx);
      setTheme(lvl.theme);
      if (typeof raceCfg !== 'undefined') raceCfg.enabled = 0;
      if (lvlUi.modal) lvlUi.modal.classList.add('hidden');
      if (lvlUi.fin) lvlUi.fin.classList.add('hidden');
      levelRun.active = true;
      levelRun.idx = idx;
      levelRun.lvl = lvl;
      levelRun.time = 0;
      levelRun.finished = false;
      startSki(true);
      levelRun.startZ = physics.state.z;
      if (lvlUi.hud) {
        lvlUi.lhName.textContent = `Niv. ${lvl.num} · ${lvl.name}`;
        lvlUi.lhTime.textContent = '0:00.00';
        lvlUi.lhFill.style.width = '0%';
        lvlUi.lhDist.textContent = `0 / ${lvl.dist.toLocaleString('fr-FR')} m`;
        lvlUi.lhTarget.textContent = `🥇 ${fmtChrono(lvl.gold)}`;
        lvlUi.hud.classList.remove('hidden');
      }
      showToast(`Niveau ${lvl.num} · ${lvl.name}`, 'toast-cp');
    }

    function finishLevel() {
      if (!levelRun.active || levelRun.finished) return;
      levelRun.finished = true;
      const lvl = levelRun.lvl;
      const t = levelRun.time;
      const prev = levelRecords[lvl.id];
      const isRecord = typeof prev !== 'number' || t < prev;
      if (isRecord) {
        levelRecords[lvl.id] = Number(t.toFixed(2));
        saveLevelRecords();
      }
      const med = medalFor(lvl, t);
      const bonus = isRecord ? Math.round(med.pts * 0.5) : 0;
      const totalPts = med.pts + bonus;
      awardProgress(totalPts, totalPts);
      AlpineAudio.playLevelUp();
      const st = physics.state;
      spawnBurst(st.x, st.y + 0.8, st.z, 24, 5.5, 2.8, 5.8);

      lvlUi.finTitle.textContent = `Niveau ${lvl.num} · ${lvl.name}`;
      lvlUi.finMedal.textContent = `${med.icon} ${med.label}`;
      lvlUi.finTime.textContent = fmtChrono(t);
      lvlUi.finRec.classList.toggle('hidden', !isRecord);
      lvlUi.finTargets.innerHTML = `<span>🥇 ${fmtChrono(lvl.gold)}</span><span>🥈 ${fmtChrono(lvl.silver)}</span><span>🥉 ${fmtChrono(lvl.bronze)}</span>`;
      lvlUi.finReward.textContent = `+${totalPts.toLocaleString('fr-FR')} pts${isRecord ? ' (Record !)' : ''}`;
      lvlUi.btnNext.classList.toggle('hidden', levelRun.idx >= AlpineTerrain.LEVELS.length - 1);
      lvlUi.fin.classList.remove('hidden');
    }

    if (lvlUi.btn) lvlUi.btn.addEventListener('click', () => { renderLevelsModal(); lvlUi.modal.classList.remove('hidden'); });
    if (lvlUi.close) lvlUi.close.addEventListener('click', () => lvlUi.modal.classList.add('hidden'));
    if (lvlUi.modal) lvlUi.modal.addEventListener('click', (e) => { if (e.target === lvlUi.modal) lvlUi.modal.classList.add('hidden'); });
    if (lvlUi.btnRetry) lvlUi.btnRetry.addEventListener('click', () => { if (levelRun.idx >= 0) startLevel(levelRun.idx); });
    if (lvlUi.btnNext) lvlUi.btnNext.addEventListener('click', () => { if (levelRun.idx >= 0 && levelRun.idx + 1 < AlpineTerrain.LEVELS.length) startLevel(levelRun.idx + 1); });
    if (lvlUi.btnList) lvlUi.btnList.addEventListener('click', () => { backToMenu(); renderLevelsModal(); lvlUi.modal.classList.remove('hidden'); });
    const lvlFinClose = document.getElementById('lvl-fin-close');
    if (lvlFinClose) lvlFinClose.addEventListener('click', backToMenu);

    // ===== Multijoueur WebSocket =====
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
    function formatRemoteTag(r) {
      if (!r || !r.tag) return;
      const mic = r.speakingUntil > performance.now() ? ' 🎙' : '';
      r.tag.textContent = `Niv.${r.plv || 1} ${r.name}${mic}`;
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
          id, name: name || 'Skieur', plv: 1, lv: 0, joinedNotified: false, speakingUntil: 0, talkingShown: false,
          model: AlpineSkier.buildHierarchy(gl), st: newRemoteState(), tgt: null, last: 0,
          basis: AlpineMath.mat4Create(), tag, col, ski: col.map(c => Math.min(1, c * 0.8 + 0.1)), trk: { L: null, R: null }, seen: false
        };
        formatRemoteTag(r);
        tag.style.borderColor = `rgb(${col.map(c => Math.round(c * 255)).join(',')})`;
        remotes.set(id, r);
      }
      if (name) { r.name = name; formatRemoteTag(r); }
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

    // ===== Chat Texte & Vocal Multijoueur =====
    let chatFadeTimer = 0;

    function resetChatFade() {
      if (!commEl.log) return;
      commEl.log.classList.remove('faded');
      clearTimeout(chatFadeTimer);
      chatFadeTimer = setTimeout(() => {
        if (commEl.log && document.activeElement !== commEl.input) {
          commEl.log.classList.add('faded');
        }
      }, 7000);
    }

    function addChatLine({ name, plv, txt, self, sys }) {
      if (!commEl.log || !txt || !settings.chatOn) return;
      const row = document.createElement('div');
      row.className = 'chat-msg' + (sys ? ' chat-sys' : '') + (self ? ' chat-self' : '');
      if (sys) {
        row.textContent = txt;
      } else {
        if (plv) {
          const lv = document.createElement('span');
          lv.className = 'chat-lvl';
          lv.textContent = `Niv.${plv}`;
          row.appendChild(lv);
        }
        const author = document.createElement('span');
        author.className = 'chat-author';
        author.textContent = `${name || 'Skieur'}:`;
        row.appendChild(author);
        row.appendChild(document.createTextNode(txt));
      }
      commEl.log.appendChild(row);
      while (commEl.log.children.length > 40) commEl.log.firstElementChild.remove();
      commEl.log.scrollTop = commEl.log.scrollHeight;
      resetChatFade();
    }

    function syncCommUI() {
      if (!commEl.box) return;
      const netOn = AlpineNet.isActive();
      const chatOn = !!Number(settings.chatOn);
      const vMode = Number(settings.voiceMode);
      const show = netOn && (chatOn || vMode > 0);
      commEl.box.classList.toggle('hidden', !show);
      if (commEl.log) commEl.log.classList.toggle('hidden', !chatOn);
      if (commEl.form) commEl.form.classList.toggle('hidden', !chatOn);
      if (commEl.btnVoice) {
        const vs = AlpineVoice.getState();
        commEl.btnVoice.classList.toggle('talking', !!vs.talking);
        commEl.btnVoice.classList.toggle('open-mic', vMode === 2 && !vs.talking);
        commEl.btnVoice.classList.toggle('muted', vMode === 0);
        if (vMode === 0) {
          commEl.btnVoice.textContent = '🎙 Coupé';
          commEl.btnVoice.title = 'Vocal coupé (cliquer pour réactiver)';
        } else if (vMode === 2) {
          commEl.btnVoice.textContent = vs.talking ? '🎙 Parle…' : '🎙 Ouvert';
          commEl.btnVoice.title = 'Micro toujours ouvert (cliquer pour couper)';
        } else {
          commEl.btnVoice.textContent = vs.talking ? '🎙 Parle…' : '🎙 V';
          commEl.btnVoice.title = 'Maintenir V ou ce bouton pour parler';
        }
      }
    }

    AlpineVoice.configure({
      onPacket: (rate, b64) => AlpineNet.sendVoice(rate, b64),
      onLocalTalk: () => syncCommUI(),
      onRemoteTalk: (peerId) => {
        const r = remotes.get(peerId);
        if (r) {
          r.speakingUntil = performance.now() + 550;
          if (!r.talkingShown) {
            r.talkingShown = true;
            r.tag.classList.add('talking');
            formatRemoteTag(r);
          }
        }
      },
      onError: (msg) => {
        showToast(msg);
        if (AlpineNet.isActive() && settings.chatOn) addChatLine({ sys: true, txt: msg });
      }
    });
    syncCommUI();

    function submitChatInput() {
      if (!commEl.input || !AlpineNet.isActive()) return;
      const sent = AlpineNet.sendChat(commEl.input.value);
      if (sent) {
        addChatLine({
          name: AlpineNet.cleanName(mpEl.name.value),
          plv: AlpineShop.getLevelInfo().level,
          txt: sent,
          self: true
        });
      }
      commEl.input.value = '';
      commEl.input.blur();
    }
    if (commEl.send) commEl.send.addEventListener('click', submitChatInput);
    if (commEl.input) {
      commEl.input.addEventListener('focus', resetChatFade);
      commEl.input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.preventDefault();
          submitChatInput();
        } else if (e.code === 'Escape') {
          e.preventDefault();
          commEl.input.blur();
          resetChatFade();
        }
      });
    }
    if (commEl.btnVoice) {
      commEl.btnVoice.addEventListener('pointerdown', (e) => {
        if (Number(settings.voiceMode) === 1) {
          e.preventDefault();
          AlpineVoice.unlockPlayback();
          AlpineVoice.setPTT(true);
        }
      });
      const endPtt = () => { if (Number(settings.voiceMode) === 1) AlpineVoice.setPTT(false); };
      commEl.btnVoice.addEventListener('pointerup', endPtt);
      commEl.btnVoice.addEventListener('pointercancel', endPtt);
      commEl.btnVoice.addEventListener('pointerleave', endPtt);
      commEl.btnVoice.addEventListener('click', () => {
        AlpineVoice.unlockPlayback();
        const vm = Number(settings.voiceMode);
        if (vm === 0) {
          settings.voiceMode = 1;
          saveSettings();
          syncSettingsUI();
          showToast('Vocal activé : Appuyer [V] (Réglages pour changer)');
        } else if (vm === 2) {
          settings.voiceMode = 0;
          saveSettings();
          syncSettingsUI();
          showToast('Micro coupé');
        }
      });
    }

    function mpStatusText(s) {
      if (s && s.error === 'unconfigured') {
        mpEl.status.textContent = 'Relais WebSocket non configuré : déploie worker/ puis mets son URL dans src/net.js (ou ?ws=wss://...).';
        return;
      }
      if (!AlpineNet.isActive()) return;
      const n = (s && s.peers) || 0;
      if (s && s.error === 'room_full') {
        mpEl.status.textContent = 'Session complète (8 joueurs max).';
      } else if (n > 0) {
        const list = (s.names && s.names.length) ? ' : ' + s.names.join(', ') : '';
        mpEl.status.textContent = `${n + 1} joueurs prêts${list} — Clique sur Skier !`;
      } else if (s && s.connected) {
        mpEl.status.textContent = 'Connecté · En attente d’amis… Partage le code ou le lien, puis clique Skier.';
      } else if (s && s.error === 'reconnecting') {
        mpEl.status.textContent = 'Reconnexion au relais WebSocket…';
      } else {
        mpEl.status.textContent = 'Connexion au relais WebSocket…';
      }
      mpEl.hud.textContent = `${AlpineNet.code()} · ${n + 1} 👥`;
      mpEl.btn.textContent = `Session ${AlpineNet.code()} (${n + 1})`;
    }
    function mpStart(rawCode) {
      if (!AlpineNet.supported) { mpEl.status.textContent = 'WebSocket indisponible sur ce navigateur.'; return; }
      const code = AlpineNet.normCode(rawCode);
      if (code.length < 3) { mpEl.status.textContent = 'Entre un code (3 lettres/chiffres min.) ou clique « Créer une session ».'; return; }
      if (!AlpineNet.isConfigured()) {
        mpEl.status.textContent = 'Relais WebSocket non configuré : déploie worker/ puis mets son URL dans src/net.js (ou ?ws=wss://...).';
        return;
      }
      const name = AlpineNet.cleanName(mpEl.name.value);
      mpEl.code.value = code;
      mpEl.name.value = name === 'Skieur' && !mpEl.name.value ? '' : name;
      try { localStorage.setItem('poudreuse.name', mpEl.name.value); localStorage.setItem('poudreuse.code', code); } catch (_) {}
      mpJoinedAt = Date.now();
      mpEl.status.textContent = 'Connexion au relais WebSocket…';
      AlpineVoice.unlockPlayback();
      AlpineNet.join(code, {
        name,
        getMeta: () => {
          const sv = AlpineShop.getSave();
          return {
            map: mapIdx,
            t: mpJoinedAt,
            ch: sv.char,
            sk: sv.ski,
            gr: sv.gear,
            bd: sv.board,
            lv: AlpineShop.getTotalLevel(),
            plv: AlpineShop.getLevelInfo().level
          };
        },
        onStatus: mpStatusText,
        onHello: (id, info) => {
          const r = getRemote(id, info.name);
          const firstHello = r && !r.joinedNotified;
          if (r) {
            r.joinedNotified = true;
            if (info.meta) {
              const lv = Number(info.meta.lv) || 0;
              r.lv = lv;
              r.plv = Math.max(1, Number(info.meta.plv) || 1);
              if (info.meta.ch || info.meta.sk || info.meta.bd) {
                r.hasSkin = true;
                const app = AlpineShop.getAppearance(info.meta.ch, info.meta.sk, lv, info.meta.gr, info.meta.bd);
                r.model.setAppearance(app);
                const c = app.char.jacket;
                r.col = c;
                r.tag.style.borderColor = `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;
              }
            }
            formatRemoteTag(r);
            if (firstHello && settings.chatOn) addChatLine({ sys: true, txt: `${r.name} a rejoint la piste` });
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
        onChat: (id, senderName, txt) => {
          const r = remotes.get(id);
          addChatLine({ name: (r && r.name) || senderName, plv: (r && r.plv) || 1, txt, self: false });
        },
        onVoice: (id, sampleRate, b64) => AlpineVoice.playPacket(id, sampleRate, b64),
        onLeave: (id) => {
          AlpineVoice.removePeer(id);
          const r = remotes.get(id);
          if (r && r.joinedNotified && settings.chatOn) addChatLine({ sys: true, txt: `${r.name} a quitté` });
          removeRemote(id);
        }
      }).then(ok => {
        if (!ok) return;
        AlpineVoice.setSessionActive(true);
        syncCommUI();
        mpEl.setup.classList.add('hidden');
        mpEl.active.classList.remove('hidden');
        mpEl.codeShow.textContent = code;
        mpEl.hud.classList.remove('hidden');
        el.scoreboard.classList.remove('hidden');
        mpEl.hud.textContent = `${code} · 1 👥`;
        mpEl.btn.textContent = `Session ${code}`;
        AlpineSocial.updateStatus({ room: code, map: mapIdx });
      });
    }
    function mpLeave() {
      AlpineVoice.setSessionActive(false);
      AlpineNet.leave();
      for (const id of [...remotes.keys()]) {
        AlpineVoice.removePeer(id);
        removeRemote(id);
      }
      if (commEl.log) commEl.log.innerHTML = '';
      syncCommUI();
      mpEl.setup.classList.remove('hidden');
      mpEl.active.classList.add('hidden');
      mpEl.hud.classList.add('hidden');
      el.scoreboard.classList.add('hidden');
      mpEl.btn.textContent = 'Jouer à plusieurs';
      mpEl.status.textContent = '';
      AlpineSocial.updateStatus({ room: '' });
    }
    mpEl.btn.addEventListener('click', () => {
      if (raceEl && raceEl.panel) raceEl.panel.classList.add('hidden');
      mpEl.panel.classList.toggle('hidden');
    });
    mpEl.create.addEventListener('click', () => mpStart(AlpineNet.generateCode()));
    mpEl.join.addEventListener('click', () => mpStart(mpEl.code.value));
    mpEl.leave.addEventListener('click', mpLeave);
    mpEl.copy.addEventListener('click', () => {
      const params = new URLSearchParams();
      params.set('s', AlpineNet.code());
      const customWs = new URLSearchParams(location.search).get('ws');
      if (customWs && AlpineNet.getRelayUrl()) params.set('ws', AlpineNet.getRelayUrl());
      const url = `${location.origin}${location.pathname}?${params.toString()}`;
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

    // ===== Profil, Pseudo & Système d'Amis =====
    const socialEl = {
      btnProfile: document.getElementById('btn-profile'),
      profName: document.getElementById('menu-prof-name'),
      profCode: document.getElementById('menu-prof-code'),
      btnFriends: document.getElementById('btn-friends'),
      nameModal: document.getElementById('name-modal'),
      nameTitle: document.getElementById('name-modal-title'),
      nameSub: document.getElementById('name-modal-sub'),
      nameClose: document.getElementById('name-close'),
      nameInput: document.getElementById('name-input'),
      nameSave: document.getElementById('name-save'),
      nameCodeShow: document.getElementById('name-code-show'),
      nameCopy: document.getElementById('name-copy-code'),
      nameErr: document.getElementById('name-err'),
      acctStatus: document.getElementById('acct-status'),
      acctList: document.getElementById('acct-list'),
      acctForm: document.getElementById('acct-form'),
      acctPass: document.getElementById('acct-pass'),
      acctCreate: document.getElementById('acct-create'),
      acctLogin: document.getElementById('acct-login'),
      acctLogout: document.getElementById('acct-logout'),
      acctHint: document.getElementById('acct-hint'),
      acctErr: document.getElementById('acct-err'),
      friendsModal: document.getElementById('friends-modal'),
      friendsClose: document.getElementById('friends-close'),
      friendsMyCode: document.getElementById('friends-my-code'),
      friendsTabs: document.getElementById('friends-tabs'),
      ftabReqs: document.getElementById('ftab-reqs'),
      addBar: document.getElementById('friends-add-bar'),
      searchInput: document.getElementById('friends-search-input'),
      addSubmit: document.getElementById('friends-add-submit'),
      friendsBody: document.getElementById('friends-body'),
      dmView: document.getElementById('dm-view'),
      dmBack: document.getElementById('dm-back'),
      dmPeerDot: document.getElementById('dm-peer-dot'),
      dmPeerName: document.getElementById('dm-peer-name'),
      dmPeerSub: document.getElementById('dm-peer-sub'),
      dmInvite: document.getElementById('dm-invite'),
      dmThread: document.getElementById('dm-thread'),
      dmInput: document.getElementById('dm-input'),
      dmSend: document.getElementById('dm-send'),
      inviteBanner: document.getElementById('invite-banner'),
      inviteText: document.getElementById('invite-text'),
      inviteAccept: document.getElementById('invite-accept'),
      inviteDecline: document.getElementById('invite-decline')
    };

    let friendsTab = 'list';
    let activeDmUid = '';
    let lookupResults = [];
    let lookupTimer = 0;
    let pendingInvite = null;
    let inviteTimer = 0;

    function copyText(txt, btn, origLabel) {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => {});
      if (btn) {
        btn.textContent = 'Copié !';
        setTimeout(() => { btn.textContent = origLabel; }, 1600);
      }
    }

    function refreshProfileUI() {
      const p = AlpineSocial.getProfile();
      if (socialEl.profName) socialEl.profName.textContent = p.name;
      if (socialEl.profCode) socialEl.profCode.textContent = `#${p.uid}`;
      if (socialEl.nameCodeShow) socialEl.nameCodeShow.textContent = `#${p.uid}`;
      if (socialEl.friendsMyCode) socialEl.friendsMyCode.textContent = `#${p.uid}`;
      if (mpEl.name && p.rawName) mpEl.name.value = p.rawName;
    }

    function acctErrText(e) {
      return ({
        name_taken: 'Ce pseudo est déjà pris par un compte.',
        bad_name: 'Pseudo invalide (2 à 14 caractères).',
        bad_pass: 'Mot de passe : 4 caractères minimum.',
        bad_login: 'Pseudo ou mot de passe incorrect.',
        network: 'Serveur injoignable, réessaie.',
        offline: 'Connexion en ligne indisponible ici.',
        busy: 'Patiente un instant…',
        bad_session: 'Session expirée, reconnecte-toi.'
      })[e] || 'Erreur, réessaie.';
    }

    function renderAcct() {
      const cur = AlpineAccount.current();
      if (socialEl.acctStatus) {
        socialEl.acctStatus.textContent = '';
        if (cur) {
          socialEl.acctStatus.append('Connecté : ');
          const s = document.createElement('strong');
          s.textContent = cur;
          socialEl.acctStatus.append(s, ' · progression sauvegardée en ligne');
        } else {
          socialEl.acctStatus.textContent = 'Invité · progression sauvegardée uniquement sur cet appareil';
        }
      }
      if (socialEl.acctList) {
        socialEl.acctList.textContent = '';
        for (const n of AlpineAccount.list()) {
          if (cur && n.toLowerCase() === cur.toLowerCase()) continue;
          const wrap = document.createElement('span');
          wrap.className = 'acct-chip';
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'mini-btn';
          b.textContent = `Passer à ${n}`;
          b.addEventListener('click', async () => {
            if (socialEl.acctErr) socialEl.acctErr.textContent = '';
            const r = await AlpineAccount.switchTo(n);
            if (!r.ok && socialEl.acctErr) socialEl.acctErr.textContent = acctErrText(r.error);
            renderAcct();
          });
          const x = document.createElement('button');
          x.type = 'button';
          x.className = 'mini-btn';
          x.title = 'Oublier ce compte sur cet appareil';
          x.textContent = '×';
          x.addEventListener('click', () => { AlpineAccount.forget(n); renderAcct(); });
          wrap.append(b, x);
          socialEl.acctList.appendChild(wrap);
        }
      }
      if (socialEl.acctCreate) socialEl.acctCreate.classList.toggle('hidden', !!cur);
      if (socialEl.acctLogin) socialEl.acctLogin.textContent = cur ? 'Ajouter un compte' : 'Se connecter';
      if (socialEl.acctLogout) socialEl.acctLogout.classList.toggle('hidden', !cur);
      if (socialEl.nameSave) socialEl.nameSave.classList.toggle('hidden', !!cur);
      if (socialEl.acctHint) {
        socialEl.acctHint.textContent = cur
          ? 'Pour ajouter un autre compte, saisis son pseudo dans le champ ci-dessus et son mot de passe.'
          : 'Le pseudo ci-dessus devient le nom du compte. Créer un compte enregistre ta progression actuelle en ligne.';
      }
    }

    function openNameModal(firstVisit) {
      if (!socialEl.nameModal) return;
      const p = AlpineSocial.getProfile();
      const cur = AlpineAccount.current();
      if (socialEl.nameTitle) socialEl.nameTitle.textContent = firstVisit ? 'Bienvenue sur VERTIGE' : (cur ? 'Mon compte' : 'Changer de pseudo');
      if (socialEl.nameSub) socialEl.nameSub.textContent = firstVisit
        ? 'Choisis ton pseudo de skieur, ou connecte-toi à ton compte. Tes amis pourront t’ajouter avec ton code.'
        : 'Ton pseudo est visible par tes amis et dans les sessions multijoueur.';
      if (socialEl.nameClose) socialEl.nameClose.classList.toggle('hidden', !!firstVisit);
      if (socialEl.nameErr) socialEl.nameErr.textContent = '';
      if (socialEl.acctErr) socialEl.acctErr.textContent = '';
      if (socialEl.acctPass) socialEl.acctPass.value = '';
      renderAcct();
      if (socialEl.nameInput) {
        socialEl.nameInput.value = cur ? '' : (p.rawName || '');
        socialEl.nameInput.placeholder = cur ? 'Pseudo d’un autre compte' : 'Ton pseudo (2–14 car.)';
        setTimeout(() => { try { socialEl.nameInput.focus(); socialEl.nameInput.select(); } catch (_) {} }, 40);
      }
      socialEl.nameModal.classList.remove('hidden');
    }

    async function submitNameModal() {
      if (!socialEl.nameInput) return;
      const wanted = AlpineSocial.cleanName(socialEl.nameInput.value);
      if (wanted.length < 2) {
        if (socialEl.nameErr) socialEl.nameErr.textContent = 'Entre un pseudo d’au moins 2 caractères.';
        return;
      }
      // Un pseudo de compte est unique : on vérifie qu'il n'est pas pris
      const chk = await AlpineAccount.check(wanted);
      if (chk && chk.ok && chk.available === false) {
        if (socialEl.nameErr) socialEl.nameErr.textContent = 'Ce pseudo est déjà pris par un compte.';
        return;
      }
      const saved = AlpineSocial.setName(wanted);
      if (!saved) {
        if (socialEl.nameErr) socialEl.nameErr.textContent = 'Entre un pseudo d’au moins 2 caractères.';
        return;
      }
      refreshProfileUI();
      if (typeof syncSocialProgress === 'function') syncSocialProgress(true);
      if (typeof renderLeaderboard === 'function') renderLeaderboard();
      if (AlpineNet.isActive()) AlpineNet.sendMeta();
      socialEl.nameModal.classList.add('hidden');
      showToast(`Pseudo : ${saved}`);
    }

    async function acctAction(kind) {
      if (socialEl.acctErr) socialEl.acctErr.textContent = '';
      const name = AlpineSocial.cleanName(socialEl.nameInput ? socialEl.nameInput.value : '');
      const pass = socialEl.acctPass ? socialEl.acctPass.value : '';
      if (/\s/.test(name) || /\s/.test(pass)) { if (socialEl.acctErr) socialEl.acctErr.textContent = 'Pas d\'espaces dans le pseudo ni le mot de passe.'; return; }
      if (/\s/.test(name) || /\s/.test(pass)) { if (socialEl.acctErr) socialEl.acctErr.textContent = 'Pas d\'espaces dans le pseudo ni le mot de passe.'; return; }
      if (name.length < 2) { if (socialEl.acctErr) socialEl.acctErr.textContent = acctErrText('bad_name'); return; }
      if (kind === 'create' && pass.length < 4) { if (socialEl.acctErr) socialEl.acctErr.textContent = acctErrText('bad_pass'); return; }
      if (kind === 'login' && !pass) { if (socialEl.acctErr) socialEl.acctErr.textContent = acctErrText('bad_login'); return; }
      if (kind === 'login' && !AlpineAccount.current() &&
          !confirm('Ta progression actuelle sur cet appareil sera remplacée par celle du compte. Continuer ?')) return;
      if (socialEl.acctErr) socialEl.acctErr.textContent = 'Connexion…';
      const r = kind === 'create' ? await AlpineAccount.register(name, pass) : await AlpineAccount.login(name, pass);
      if (!r || !r.ok) {
        if (socialEl.acctErr) socialEl.acctErr.textContent = acctErrText(r && r.error);
        return;
      }
      if (socialEl.acctErr) socialEl.acctErr.textContent = kind === 'create' ? 'Compte créé, rechargement…' : 'Connecté, rechargement…';
    }

    function refreshFriendsButton() {
      if (!socialEl.btnFriends) return;
      const online = AlpineSocial.getOnlineCount();
      const unread = AlpineSocial.getTotalUnread();
      const reqs = AlpineSocial.getRequests().length;
      if (unread > 0) {
        socialEl.btnFriends.textContent = `Amis (${unread})`;
      } else if (online > 0) {
        socialEl.btnFriends.textContent = `Amis · ${online} en ligne`;
      } else {
        socialEl.btnFriends.textContent = 'Amis';
      }
      if (socialEl.ftabReqs) {
        socialEl.ftabReqs.textContent = reqs > 0 ? `Demandes (${reqs})` : 'Demandes';
      }
    }

    function inviteFriendByUid(uid) {
      let roomCode = AlpineNet.isActive() ? AlpineNet.code() : '';
      if (!roomCode) {
        roomCode = AlpineNet.generateCode();
        mpStart(roomCode);
      }
      AlpineSocial.sendInvite(uid, roomCode, mapIdx);
    }

    function renderDmView() {
      if (!socialEl.dmView || !activeDmUid) return;
      const friend = AlpineSocial.getFriends().find((f) => f.uid === activeDmUid) || {
        uid: activeDmUid, name: activeDmUid, online: false, state: 'offline', room: ''
      };
      if (socialEl.dmPeerDot) socialEl.dmPeerDot.classList.toggle('online', !!friend.online);
      if (socialEl.dmPeerName) socialEl.dmPeerName.textContent = friend.name;
      if (socialEl.dmPeerSub) {
        socialEl.dmPeerSub.textContent = friend.online
          ? (friend.room ? `Session ${friend.room}` : (friend.state === 'play' ? 'En piste' : 'En ligne'))
          : 'Hors ligne';
      }
      if (socialEl.dmInvite) socialEl.dmInvite.disabled = !friend.online;

      const myUid = AlpineSocial.getProfile().uid;
      const msgs = AlpineSocial.getDMs(activeDmUid);
      socialEl.dmThread.innerHTML = '';
      if (!msgs.length) {
        const empty = document.createElement('div');
        empty.className = 'friend-empty';
        empty.textContent = 'Aucun message pour l’instant. Dis bonjour !';
        socialEl.dmThread.appendChild(empty);
      } else {
        for (const m of msgs) {
          const b = document.createElement('div');
          b.className = 'dm-bubble' + (m.from === myUid ? ' me' : '');
          b.textContent = m.txt;
          socialEl.dmThread.appendChild(b);
        }
        socialEl.dmThread.scrollTop = socialEl.dmThread.scrollHeight;
      }
    }

    function openDm(uid) {
      activeDmUid = AlpineSocial.normCode(uid);
      AlpineSocial.markRead(activeDmUid);
      if (socialEl.addBar) socialEl.addBar.classList.add('hidden');
      if (socialEl.friendsBody) socialEl.friendsBody.classList.add('hidden');
      if (socialEl.dmView) socialEl.dmView.classList.remove('hidden');
      renderDmView();
      refreshFriendsButton();
      setTimeout(() => { try { socialEl.dmInput && socialEl.dmInput.focus(); } catch (_) {} }, 30);
    }

    function closeDm() {
      activeDmUid = '';
      if (socialEl.dmView) socialEl.dmView.classList.add('hidden');
      if (socialEl.friendsBody) socialEl.friendsBody.classList.remove('hidden');
      renderFriendsModal();
    }

    function renderFriendsModal() {
      refreshFriendsButton();
      if (!socialEl.friendsModal || socialEl.friendsModal.classList.contains('hidden')) return;
      if (activeDmUid) {
        renderDmView();
        return;
      }

      if (socialEl.friendsTabs) {
        socialEl.friendsTabs.querySelectorAll('.pill').forEach((p) => {
          p.classList.toggle('active', p.dataset.ftab === friendsTab);
        });
      }
      if (socialEl.addBar) socialEl.addBar.classList.toggle('hidden', friendsTab !== 'add');
      if (socialEl.friendsBody) socialEl.friendsBody.classList.remove('hidden');
      if (socialEl.dmView) socialEl.dmView.classList.add('hidden');

      const body = socialEl.friendsBody;
      body.innerHTML = '';

      if (friendsTab === 'list') {
        const list = AlpineSocial.getFriends();
        if (!list.length) {
          const empty = document.createElement('div');
          empty.className = 'friend-empty';
          empty.textContent = `Aucun ami pour l’instant. Partage ton code #${AlpineSocial.getProfile().uid} ou va dans « Ajouter ».`;
          body.appendChild(empty);
          return;
        }
        for (const f of list) {
          const row = document.createElement('div');
          row.className = 'friend-row';

          const main = document.createElement('div');
          main.className = 'friend-main';
          const dot = document.createElement('span');
          dot.className = 'status-dot' + (f.online ? ' online' : '');
          const meta = document.createElement('div');
          meta.className = 'friend-meta';
          const nLine = document.createElement('div');
          nLine.className = 'friend-name-line';
          nLine.textContent = `${f.name} · Niv.${f.plv}`;
          const sub = document.createElement('div');
          sub.className = 'friend-sub';
          const statusTxt = f.online
            ? (f.room ? `En session ${f.room}` : (f.state === 'play' ? 'En train de skier' : 'En ligne · Menu'))
            : 'Hors ligne';
          sub.textContent = `${statusTxt} · #${f.uid}`;
          meta.appendChild(nLine);
          meta.appendChild(sub);
          main.appendChild(dot);
          main.appendChild(meta);

          const acts = document.createElement('div');
          acts.className = 'friend-acts';

          if (f.online && f.room) {
            const btnJoin = document.createElement('button');
            btnJoin.type = 'button';
            btnJoin.className = 'mini-btn mp-primary';
            btnJoin.textContent = 'Rejoindre';
            btnJoin.addEventListener('click', () => {
              socialEl.friendsModal.classList.add('hidden');
              if (typeof f.map === 'number') applyMap(f.map, true);
              mpStart(f.room);
              showToast(`Session ${f.room} rejointe !`);
            });
            acts.appendChild(btnJoin);
          } else if (f.online) {
            const btnInv = document.createElement('button');
            btnInv.type = 'button';
            btnInv.className = 'mini-btn mp-primary';
            btnInv.textContent = 'Inviter';
            btnInv.addEventListener('click', () => inviteFriendByUid(f.uid));
            acts.appendChild(btnInv);
          }

          const btnDm = document.createElement('button');
          btnDm.type = 'button';
          btnDm.className = 'mini-btn';
          btnDm.textContent = '💬';
          btnDm.title = 'Message privé';
          if (f.unread > 0) {
            const b = document.createElement('span');
            b.className = 'badge-cnt';
            b.textContent = String(f.unread);
            btnDm.appendChild(b);
          }
          btnDm.addEventListener('click', () => openDm(f.uid));
          acts.appendChild(btnDm);

          const btnDel = document.createElement('button');
          btnDel.type = 'button';
          btnDel.className = 'mini-btn';
          btnDel.textContent = '✕';
          btnDel.title = 'Retirer cet ami';
          btnDel.addEventListener('click', () => AlpineSocial.removeFriend(f.uid));
          acts.appendChild(btnDel);

          row.appendChild(main);
          row.appendChild(acts);
          body.appendChild(row);
        }
      } else if (friendsTab === 'add') {
        const q = (socialEl.searchInput ? socialEl.searchInput.value : '').trim();
        if (!q) {
          const tip = document.createElement('div');
          tip.className = 'friend-empty';
          tip.textContent = `Entre le code ami (#XXXXXX) ou le pseudo d’un joueur en ligne. Ton code : #${AlpineSocial.getProfile().uid}`;
          body.appendChild(tip);
        } else if (!lookupResults.length) {
          const empty = document.createElement('div');
          empty.className = 'friend-empty';
          empty.textContent = 'Aucun joueur en ligne trouvé. Si tu as son code #XXXXXX, clique sur « Ajouter » pour lui envoyer une demande.';
          body.appendChild(empty);
        } else {
          for (const res of lookupResults) {
            const row = document.createElement('div');
            row.className = 'friend-row';
            const main = document.createElement('div');
            main.className = 'friend-main';
            const dot = document.createElement('span');
            dot.className = 'status-dot online';
            const meta = document.createElement('div');
            meta.className = 'friend-meta';
            const nLine = document.createElement('div');
            nLine.className = 'friend-name-line';
            nLine.textContent = `${res.name} · Niv.${res.plv}`;
            const sub = document.createElement('div');
            sub.className = 'friend-sub';
            sub.textContent = `En ligne · #${res.uid}`;
            meta.appendChild(nLine);
            meta.appendChild(sub);
            main.appendChild(dot);
            main.appendChild(meta);

            const acts = document.createElement('div');
            acts.className = 'friend-acts';
            const btnAdd = document.createElement('button');
            btnAdd.type = 'button';
            btnAdd.className = 'mini-btn mp-primary';
            btnAdd.textContent = 'Ajouter';
            btnAdd.addEventListener('click', () => {
              if (AlpineSocial.sendFriendRequest(res.uid, res.name)) {
                btnAdd.textContent = 'Envoyé';
                btnAdd.disabled = true;
              }
            });
            acts.appendChild(btnAdd);
            row.appendChild(main);
            row.appendChild(acts);
            body.appendChild(row);
          }
        }
      } else if (friendsTab === 'reqs') {
        const reqs = AlpineSocial.getRequests();
        if (!reqs.length) {
          const empty = document.createElement('div');
          empty.className = 'friend-empty';
          empty.textContent = 'Aucune demande d’ami en attente.';
          body.appendChild(empty);
          return;
        }
        for (const r of reqs) {
          const row = document.createElement('div');
          row.className = 'friend-row';
          const main = document.createElement('div');
          main.className = 'friend-main';
          const meta = document.createElement('div');
          meta.className = 'friend-meta';
          const nLine = document.createElement('div');
          nLine.className = 'friend-name-line';
          nLine.textContent = `${r.name} · Niv.${r.plv}`;
          const sub = document.createElement('div');
          sub.className = 'friend-sub';
          sub.textContent = `Demande d’ami · #${r.uid}`;
          meta.appendChild(nLine);
          meta.appendChild(sub);
          main.appendChild(meta);

          const acts = document.createElement('div');
          acts.className = 'friend-acts';
          const btnOk = document.createElement('button');
          btnOk.type = 'button';
          btnOk.className = 'mini-btn mp-primary';
          btnOk.textContent = 'Accepter';
          btnOk.addEventListener('click', () => {
            AlpineSocial.acceptRequest(r.uid);
            showToast(`${r.name} ajouté aux amis !`);
          });
          const btnNo = document.createElement('button');
          btnNo.type = 'button';
          btnNo.className = 'mini-btn';
          btnNo.textContent = 'Refuser';
          btnNo.addEventListener('click', () => AlpineSocial.declineRequest(r.uid));
          acts.appendChild(btnOk);
          acts.appendChild(btnNo);
          row.appendChild(main);
          row.appendChild(acts);
          body.appendChild(row);
        }
      }
    }

    function hideInviteBanner() {
      pendingInvite = null;
      clearTimeout(inviteTimer);
      if (socialEl.inviteBanner) socialEl.inviteBanner.classList.add('hidden');
    }

    function showInviteBanner(inv) {
      if (!socialEl.inviteBanner || !socialEl.inviteText) return;
      pendingInvite = inv;
      const mapObj = AlpineTerrain.MAPS[inv.map] || AlpineTerrain.MAPS[3];
      socialEl.inviteText.textContent = `${inv.name} t’invite à skier (${mapObj.name}) · ${inv.room}`;
      socialEl.inviteBanner.classList.remove('hidden');
      AlpineAudio.playCheckpoint();
      clearTimeout(inviteTimer);
      inviteTimer = setTimeout(hideInviteBanner, 20000);
    }

    if (socialEl.btnProfile) socialEl.btnProfile.addEventListener('click', () => openNameModal(false));
    if (socialEl.nameClose) socialEl.nameClose.addEventListener('click', () => socialEl.nameModal.classList.add('hidden'));
    if (socialEl.nameSave) socialEl.nameSave.addEventListener('click', submitNameModal);
    if (socialEl.acctCreate) socialEl.acctCreate.addEventListener('click', () => acctAction('create'));
    if (socialEl.acctLogin) socialEl.acctLogin.addEventListener('click', () => acctAction('login'));
    if (socialEl.acctLogout) socialEl.acctLogout.addEventListener('click', () => {
      if (confirm('Se déconnecter ? Cet appareil repartira en invité.')) AlpineAccount.logout();
    });
    if (socialEl.acctPass) socialEl.acctPass.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') acctAction('login');
    });
    const noSpace = (el) => el && el.addEventListener('input', () => { if (/\s/.test(el.value)) el.value = el.value.replace(/\s+/g, ''); });
    noSpace(socialEl.nameInput); noSpace(socialEl.acctPass);
    if (socialEl.nameInput) {
      socialEl.nameInput.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); submitNameModal(); }
      });
    }
    if (socialEl.nameCopy) {
      socialEl.nameCopy.addEventListener('click', () => copyText(AlpineSocial.getProfile().uid, socialEl.nameCopy, 'Copier'));
    }
    if (socialEl.friendsMyCode) {
      socialEl.friendsMyCode.addEventListener('click', () => {
        const c = AlpineSocial.getProfile().uid;
        copyText(c, socialEl.friendsMyCode, `#${c}`);
      });
    }
    if (socialEl.btnFriends) {
      socialEl.btnFriends.addEventListener('click', () => {
        activeDmUid = '';
        socialEl.friendsModal.classList.remove('hidden');
        renderFriendsModal();
      });
    }
    if (socialEl.friendsClose) socialEl.friendsClose.addEventListener('click', () => { activeDmUid = ''; socialEl.friendsModal.classList.add('hidden'); });
    if (socialEl.friendsModal) {
      socialEl.friendsModal.addEventListener('click', (e) => {
        if (e.target === socialEl.friendsModal) { activeDmUid = ''; socialEl.friendsModal.classList.add('hidden'); }
      });
    }
    if (socialEl.friendsTabs) {
      socialEl.friendsTabs.querySelectorAll('.pill').forEach((p) => {
        p.addEventListener('click', () => {
          activeDmUid = '';
          friendsTab = p.dataset.ftab;
          renderFriendsModal();
          if (friendsTab === 'add' && socialEl.searchInput) socialEl.searchInput.focus();
        });
      });
    }
    if (socialEl.searchInput) {
      socialEl.searchInput.addEventListener('input', () => {
        clearTimeout(lookupTimer);
        const q = socialEl.searchInput.value.trim();
        if (q.length < 2) { lookupResults = []; renderFriendsModal(); return; }
        lookupTimer = setTimeout(() => AlpineSocial.searchOnline(q), 180);
      });
      socialEl.searchInput.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.code === 'Enter' || e.code === 'NumpadEnter') {
          e.preventDefault();
          if (socialEl.addSubmit) socialEl.addSubmit.click();
        }
      });
    }
    if (socialEl.addSubmit) {
      socialEl.addSubmit.addEventListener('click', () => {
        const raw = (socialEl.searchInput ? socialEl.searchInput.value : '').trim();
        const code = AlpineSocial.normCode(raw);
        if (lookupResults.length === 1) {
          AlpineSocial.sendFriendRequest(lookupResults[0].uid, lookupResults[0].name);
          if (socialEl.searchInput) socialEl.searchInput.value = '';
          lookupResults = [];
          friendsTab = 'list';
          renderFriendsModal();
          return;
        }
        if (code.length < 4 || code === AlpineSocial.getProfile().uid) {
          showToast('Entre un code ami valide (#XXXXXX) ou un pseudo en ligne.');
          return;
        }
        AlpineSocial.sendFriendRequest(code);
        if (socialEl.searchInput) socialEl.searchInput.value = '';
        lookupResults = [];
        friendsTab = 'list';
        renderFriendsModal();
      });
    }
    if (socialEl.dmBack) socialEl.dmBack.addEventListener('click', closeDm);
    if (socialEl.dmInvite) socialEl.dmInvite.addEventListener('click', () => { if (activeDmUid) inviteFriendByUid(activeDmUid); });
    function submitDm() {
      if (!activeDmUid || !socialEl.dmInput) return;
      const sent = AlpineSocial.sendDM(activeDmUid, socialEl.dmInput.value);
      if (sent) {
        socialEl.dmInput.value = '';
        renderDmView();
      }
    }
    if (socialEl.dmSend) socialEl.dmSend.addEventListener('click', submitDm);
    if (socialEl.dmInput) {
      socialEl.dmInput.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); submitDm(); }
      });
    }
    if (socialEl.inviteDecline) socialEl.inviteDecline.addEventListener('click', hideInviteBanner);
    if (socialEl.inviteAccept) {
      socialEl.inviteAccept.addEventListener('click', () => {
        const inv = pendingInvite;
        hideInviteBanner();
        if (!inv) return;
        if (socialEl.friendsModal) socialEl.friendsModal.classList.add('hidden');
        if (typeof inv.map === 'number') applyMap(inv.map, true);
        mpStart(inv.room);
        showToast(`Session ${inv.room} rejointe !`);
      });
    }

    // ===== Classement mondial (Menu principal & Modal) =====
    const lbEl = {
      menuCard: document.getElementById('menu-leaderboard'),
      miniMeta: document.getElementById('lb-mini-meta'),
      miniList: document.getElementById('lb-mini-list'),
      btnAll: document.getElementById('btn-lb-all'),
      btnRefresh: document.getElementById('btn-lb-refresh'),
      btnNav: document.getElementById('btn-lb-nav'),
      modal: document.getElementById('lb-modal'),
      fullMeta: document.getElementById('lb-full-meta'),
      fullList: document.getElementById('lb-full-list'),
      meBar: document.getElementById('lb-me-bar'),
      btnModalRefresh: document.getElementById('lb-modal-refresh'),
      btnClose: document.getElementById('lb-close')
    };

    function buildLeaderboardRow(entry, rank, isMe, showCode = false) {
      const row = document.createElement('div');
      row.className = 'lb-row' + (isMe ? ' is-me' : '');

      const rEl = document.createElement('span');
      rEl.className = 'lb-rank num' + (rank <= 3 ? ` r${rank}` : '');
      rEl.textContent = String(rank);

      const who = document.createElement('div');
      who.className = 'lb-who';
      if (entry.online) {
        const dot = document.createElement('span');
        dot.className = 'lb-dot';
        dot.title = 'En ligne';
        who.appendChild(dot);
      }
      const nameEl = document.createElement('span');
      nameEl.className = 'lb-name';
      nameEl.textContent = entry.name || 'Skieur';
      who.appendChild(nameEl);

      const lvlElNode = document.createElement('span');
      lvlElNode.className = 'lb-lvl num';
      lvlElNode.textContent = `Niv.${entry.plv || 1}`;
      who.appendChild(lvlElNode);

      if (showCode && entry.uid) {
        const codeEl = document.createElement('span');
        codeEl.className = 'lb-code num';
        codeEl.textContent = `#${entry.uid}`;
        who.appendChild(codeEl);
      }

      const ptsEl = document.createElement('span');
      ptsEl.className = 'lb-pts num';
      ptsEl.textContent = `${(entry.pts || 0).toLocaleString('fr-FR')} pts`;

      row.appendChild(rEl);
      row.appendChild(who);
      row.appendChild(ptsEl);
      return row;
    }

    function renderLeaderboard() {
      const lb = AlpineSocial.getLeaderboard();
      const prof = AlpineSocial.getProfile();
      const myPts = AlpineShop.getTotalPoints();
      const myLvl = AlpineShop.getLevelInfo().level;
      const myUid = prof.uid;

      const entries = (lb.entries || []).map((it) => ({ ...it }));
      const existingIdx = entries.findIndex((it) => it.uid === myUid);
      if (existingIdx >= 0) {
        entries[existingIdx].name = prof.name || entries[existingIdx].name;
        entries[existingIdx].pts = Math.max(entries[existingIdx].pts || 0, myPts);
        entries[existingIdx].plv = Math.max(entries[existingIdx].plv || 1, myLvl);
        entries[existingIdx].online = true;
      } else if (myPts > 0 || prof.rawName || entries.length === 0) {
        entries.push({
          uid: myUid,
          name: prof.name,
          pts: myPts,
          plv: myLvl,
          online: true
        });
      }

      entries.sort((a, b) => {
        if (b.pts !== a.pts) return b.pts - a.pts;
        if (b.plv !== a.plv) return b.plv - a.plv;
        if (a.uid === myUid) return -1;
        if (b.uid === myUid) return 1;
        return String(a.name || '').localeCompare(String(b.name || ''), 'fr');
      });

      const myIdx = entries.findIndex((it) => it.uid === myUid);
      const totalCount = Math.max(lb.total || 0, entries.length);
      const onlineCount = Math.max(lb.online || 0, entries.reduce((acc, it) => acc + (it.online ? 1 : 0), 0));

      if (lbEl.miniMeta) {
        if (!lb.loaded) lbEl.miniMeta.textContent = '…';
        else if (!lb.synced) lbEl.miniMeta.textContent = 'Hors ligne';
        else lbEl.miniMeta.textContent = `${totalCount} joueur${totalCount > 1 ? 's' : ''}`;
      }
      if (lbEl.miniList) {
        lbEl.miniList.textContent = '';
        if (entries.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'lb-empty';
          empty.textContent = 'Aucun score enregistré';
          lbEl.miniList.appendChild(empty);
        } else {
          const top = entries.slice(0, 8);
          for (let i = 0; i < top.length; i++) {
            lbEl.miniList.appendChild(buildLeaderboardRow(top[i], i + 1, top[i].uid === myUid, false));
          }
          if (myIdx >= 8) {
            const sep = document.createElement('div');
            sep.className = 'lb-sep';
            lbEl.miniList.appendChild(sep);
            lbEl.miniList.appendChild(buildLeaderboardRow(entries[myIdx], myIdx + 1, true, false));
          }
        }
      }
      if (lbEl.btnAll) {
        lbEl.btnAll.textContent = totalCount > 0 ? `Voir tout (${totalCount})` : 'Voir tout le classement';
      }

      if (lbEl.modal && !lbEl.modal.classList.contains('hidden')) {
        if (lbEl.fullMeta) {
          lbEl.fullMeta.textContent = lb.synced
            ? `${totalCount} joueur${totalCount > 1 ? 's' : ''} · ${onlineCount} en ligne · Points cumulés`
            : 'Mode hors ligne · Points cumulés';
        }
        if (lbEl.fullList) {
          lbEl.fullList.textContent = '';
          if (entries.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'lb-empty';
            empty.textContent = 'Aucun score enregistré';
            lbEl.fullList.appendChild(empty);
          } else {
            for (let i = 0; i < entries.length; i++) {
              lbEl.fullList.appendChild(buildLeaderboardRow(entries[i], i + 1, entries[i].uid === myUid, true));
            }
          }
        }
        if (lbEl.meBar) {
          if (myIdx >= 0) {
            lbEl.meBar.classList.remove('hidden');
            lbEl.meBar.textContent = '';
            const left = document.createElement('span');
            left.className = 'num';
            left.textContent = `Ton rang : #${myIdx + 1} / ${totalCount}`;
            const right = document.createElement('strong');
            right.className = 'num';
            right.textContent = `${(entries[myIdx].pts || 0).toLocaleString('fr-FR')} pts`;
            lbEl.meBar.appendChild(left);
            lbEl.meBar.appendChild(right);
          } else {
            lbEl.meBar.classList.add('hidden');
          }
        }
      }
    }

    function refreshLeaderboardData() {
      if (lbEl.btnRefresh) {
        lbEl.btnRefresh.classList.remove('spinning');
        void lbEl.btnRefresh.offsetWidth;
        lbEl.btnRefresh.classList.add('spinning');
        setTimeout(() => { if (lbEl.btnRefresh) lbEl.btnRefresh.classList.remove('spinning'); }, 580);
      }
      AlpineSocial.requestLeaderboard();
      AlpineSocial.fetchLeaderboard();
    }

    function openLbModal() {
      if (!lbEl.modal) return;
      lbEl.modal.classList.remove('hidden');
      renderLeaderboard();
      AlpineSocial.requestLeaderboard();
    }

    if (lbEl.btnAll) lbEl.btnAll.addEventListener('click', openLbModal);
    if (lbEl.btnNav) lbEl.btnNav.addEventListener('click', openLbModal);
    if (lbEl.btnClose) lbEl.btnClose.addEventListener('click', () => lbEl.modal.classList.add('hidden'));
    if (lbEl.modal) {
      lbEl.modal.addEventListener('click', (e) => {
        if (e.target === lbEl.modal) lbEl.modal.classList.add('hidden');
      });
    }
    if (lbEl.btnRefresh) lbEl.btnRefresh.addEventListener('click', refreshLeaderboardData);
    if (lbEl.btnModalRefresh) lbEl.btnModalRefresh.addEventListener('click', refreshLeaderboardData);

    refreshProfileUI();
    refreshFriendsButton();
    syncSocialProgress(true);
    renderLeaderboard();
    AlpineSocial.connect({
      onChange: () => {
        refreshFriendsButton();
        renderFriendsModal();
      },
      onLeaderboard: () => {
        renderLeaderboard();
      },
      onLookup: (_q, results) => {
        lookupResults = results;
        renderFriendsModal();
      },
      onRequest: (req) => {
        showToast(`Demande d’ami de ${req.name}`);
        refreshFriendsButton();
        renderFriendsModal();
      },
      onDM: (fromUid, msg) => {
        const dmOpen = socialEl.friendsModal && !socialEl.friendsModal.classList.contains('hidden') && activeDmUid === fromUid;
        if (dmOpen) {
          AlpineSocial.markRead(fromUid);
          renderDmView();
        } else {
          showToast(`💬 ${msg.name} : ${msg.txt.slice(0, 48)}`);
        }
        refreshFriendsButton();
      },
      onInvite: (inv) => showInviteBanner(inv),
      onNotice: (txt) => showToast(txt)
    });
    if (typeof AlpineAccount !== 'undefined') AlpineAccount.init();
    if (AlpineSocial.needsName() && !urlCode) {
      openNameModal(true);
    }

    // ===== Mode Course (IA / Bots) =====
    const botMgr = AlpineBots.createManager(gl, mpEl.tags);
    const raceCfg = { enabled: 0, bots: 5, diff: 1, dist: 2000 };
    const raceState = { phase: 'idle', countdown: 0, lastTick: 4, time: 0, startZ: -20, finished: false, finishTime: 0, goFlash: 0 };
    const raceEl = {
      btn: document.getElementById('btn-race'),
      panel: document.getElementById('race-panel'),
      hud: document.getElementById('hud-race'),
      countdown: document.getElementById('race-countdown'),
      finish: document.getElementById('race-finish'),
      fTitle: document.getElementById('race-finish-title'),
      fTime: document.getElementById('race-finish-time'),
      fReward: document.getElementById('race-finish-reward'),
      standings: document.getElementById('race-standings'),
      retry: document.getElementById('btn-race-retry'),
      menu: document.getElementById('btn-race-menu')
    };
    function fmtRaceTime(sec) {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      const cs = Math.floor((sec * 100) % 100);
      return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
    }
    function syncRaceUI() {
      document.querySelectorAll('.set-opts[data-race]').forEach(grp => {
        const k = grp.dataset.race;
        grp.querySelectorAll('button').forEach(b => {
          b.classList.toggle('active', Number(b.dataset.val) === Number(raceCfg[k]));
        });
      });
      if (raceCfg.enabled) {
        const dName = AlpineBots.DIFFS[raceCfg.diff]?.name || 'Normal';
        raceEl.btn.textContent = `Course : ${raceCfg.bots} bots · ${dName}`;
      } else {
        raceEl.btn.textContent = 'Course (IA)';
      }
    }
    raceEl.btn.addEventListener('click', () => {
      mpEl.panel.classList.add('hidden');
      raceEl.panel.classList.toggle('hidden');
    });
    document.querySelectorAll('.set-opts[data-race]').forEach(grp => {
      const k = grp.dataset.race;
      grp.querySelectorAll('button').forEach(b => {
        b.addEventListener('click', () => {
          raceCfg[k] = Number(b.dataset.val);
          if (k !== 'enabled') raceCfg.enabled = 1;
          syncRaceUI();
        });
      });
    });
    raceEl.retry.addEventListener('click', startSki);
    raceEl.menu.addEventListener('click', backToMenu);
    const raceFinishClose = document.getElementById('race-finish-close');
    if (raceFinishClose) raceFinishClose.addEventListener('click', backToMenu);
    const racePanelClose = document.getElementById('race-panel-close');
    if (racePanelClose) racePanelClose.addEventListener('click', () => raceEl.panel.classList.add('hidden'));
    const mpPanelClose = document.getElementById('mp-panel-close');
    if (mpPanelClose) mpPanelClose.addEventListener('click', () => mpEl.panel.classList.add('hidden'));
    syncRaceUI();

    function renderRaceScoreboard() {
      const rows = getRaceRows();
      const myIdx = rows.findIndex(r => r.me);
      const myRow = rows[myIdx];
      const remMe = Math.max(0, Math.round(raceCfg.dist - myRow.progress));
      raceEl.hud.textContent = `${myIdx + 1}/${rows.length} · ${remMe.toLocaleString('fr-FR')} m · ${fmtRaceTime(raceState.time)}`;
      const shown = rows.slice(0, 6);
      if (myIdx >= 6) shown[5] = myRow;
      el.scoreboard.innerHTML = shown.map((row) => {
        const rank = rows.indexOf(row) + 1;
        const val = row.finished
          ? fmtRaceTime(row.finishTime)
          : `${Math.max(0, Math.round(raceCfg.dist - row.progress)).toLocaleString('fr-FR')} m`;
        return `<div class="sb-row${row.me ? ' sb-me' : ''}"><span class="sb-name"><span class="sb-dot" style="background:${row.col}"></span>${rank}. ${row.name}</span><span class="sb-pts">${val}</span></div>`;
      }).join('');
    }

    function raceStart() {
      raceEl.finish.classList.add('hidden');
      raceEl.countdown.classList.add('hidden');
      if (!raceCfg.enabled) {
        raceState.phase = 'idle';
        botMgr.clear();
        raceEl.hud.classList.add('hidden');
        if (!AlpineNet.isActive()) el.scoreboard.classList.add('hidden');
        return;
      }
      const st = physics.state;
      raceState.phase = 'countdown';
      raceState.countdown = 2.4;
      raceState.lastTick = 4;
      raceState.time = 0;
      raceState.startZ = st.z;
      raceState.finished = false;
      raceState.finishTime = 0;
      raceState.goFlash = 0;
      st.vx = 0; st.vy = 0; st.vz = 0; st.speed = 0; st.speedKmh = 0;
      botMgr.spawn(raceCfg.bots, raceCfg.diff, st.x, st.z);
      raceEl.hud.classList.remove('hidden');
      el.scoreboard.classList.remove('hidden');
      raceEl.countdown.textContent = '3';
      raceEl.countdown.classList.remove('hidden');
      renderRaceScoreboard();
    }

    function raceStop() {
      raceState.phase = 'idle';
      botMgr.clear();
      raceEl.finish.classList.add('hidden');
      raceEl.countdown.classList.add('hidden');
      raceEl.hud.classList.add('hidden');
      if (!AlpineNet.isActive()) el.scoreboard.classList.add('hidden');
    }

    function getRaceRows() {
      const st = physics.state;
      const isOpen = !!AlpineTerrain.getMap().openMountain;
      const meProg = botMgr.getProgress(st.x, st.z, raceState.startZ, isOpen);
      const rows = [{
        name: AlpineNet.cleanName(mpEl.name.value) || 'Toi',
        col: '#ffffff',
        me: true,
        finished: raceState.finished,
        finishTime: raceState.finishTime,
        progress: meProg
      }];
      for (let i = 0; i < botMgr.bots.length; i++) {
        const b = botMgr.bots[i];
        rows.push({
          name: b.name,
          col: b.colHex,
          me: false,
          finished: b.finished,
          finishTime: b.finishTime,
          progress: b.progress
        });
      }
      rows.sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.progress - a.progress;
      });
      return rows;
    }

    function finishRace() {
      raceState.finished = true;
      raceState.finishTime = raceState.time;
      raceState.phase = 'finished';
      const rows = getRaceRows();
      const myRank = rows.findIndex(r => r.me) + 1;
      const total = rows.length;
      const diff = AlpineBots.DIFFS[raceCfg.diff] || AlpineBots.DIFFS[1];
      const rankMult = myRank === 1 ? 1.0 : (myRank === 2 ? 0.60 : (myRank === 3 ? 0.35 : 0.15));
      const distMult = raceCfg.dist / 2000;
      const reward = Math.round(diff.reward * rankMult * distMult);
      awardProgress(reward, reward);
      AlpineAudio.playTrick();

      const medal = myRank === 1 ? '🥇 1er · Victoire !' : (myRank === 2 ? `🥈 2e / ${total}` : (myRank === 3 ? `🥉 3e / ${total}` : `${myRank}e / ${total}`));
      raceEl.fTitle.textContent = medal;
      raceEl.fTime.textContent = fmtRaceTime(raceState.finishTime);
      raceEl.fReward.textContent = `+${reward.toLocaleString('fr-FR')} pts & XP · ${diff.name} (${myRank === 1 ? '1er' : `${myRank}e`})`;
      raceEl.standings.innerHTML = rows.map((r, idx) => {
        const val = r.finished ? fmtRaceTime(r.finishTime) : `reste ${Math.max(1, Math.round(raceCfg.dist - r.progress)).toLocaleString('fr-FR')} m`;
        return `<div class="sb-row${r.me ? ' sb-me' : ''}"><span class="sb-name"><span class="sb-dot" style="background:${r.col}"></span>${idx + 1}. ${r.name}</span><span class="sb-pts">${val}</span></div>`;
      }).join('');
      raceEl.finish.classList.remove('hidden');
    }

    // Inputs
    const keys = new Set();
    const touchState = { left: false, right: false, up: false, down: false, jump: false };

    let gameClosed = false;
    function instantCloseGame() {
      if (gameClosed) return;
      gameClosed = true;
      keys.clear();
      try { AlpineAudio.setMuted(true); } catch (_) {}
      try { AlpineVoice.setPTT(false); AlpineVoice.setSessionActive(false); } catch (_) {}
      try { AlpineNet.leave(); } catch (_) {}
      try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (_) {}
      try {
        document.title = '';
        document.documentElement.style.display = 'none';
      } catch (_) {}
      try { window.open('', '_self'); } catch (_) {}
      try { window.close(); } catch (_) {}
      setTimeout(() => {
        try { window.location.replace('about:blank'); } catch (_) {}
      }, 40);
    }

    // ===== PANEL ADMIN CACHÉ =====
    const ADM_KEY_STORAGE = 'vertige.adm.k';
    const admEl = {
      modal: document.getElementById('admin-modal'),
      close: document.getElementById('admin-close'),
      lock: document.getElementById('admin-lock'),
      authView: document.getElementById('admin-auth-view'),
      panelView: document.getElementById('admin-panel-view'),
      keyInput: document.getElementById('admin-key'),
      unlockBtn: document.getElementById('admin-unlock'),
      err: document.getElementById('admin-err'),
      meLabel: document.getElementById('admin-me-label'),
      ptsInput: document.getElementById('admin-pts-input'),
      ptsSet: document.getElementById('admin-pts-set'),
      pts10k: document.getElementById('admin-pts-10k'),
      pts100k: document.getElementById('admin-pts-100k'),
      unlockSkins: document.getElementById('admin-unlock-skins'),
      maxUpg: document.getElementById('admin-max-upg'),
      zeroUpg: document.getElementById('admin-zero-upg'),
      upgs: document.getElementById('admin-upgs'),
      resetMe: document.getElementById('admin-reset-me'),
      search: document.getElementById('admin-search'),
      refresh: document.getElementById('admin-refresh'),
      tabs: document.getElementById('admin-tabs'),
      list: document.getElementById('admin-list'),
      status: document.getElementById('admin-status')
    };
    let admKey = '';
    try { admKey = sessionStorage.getItem(ADM_KEY_STORAGE) || ''; } catch (_) {}
    let admTab = 'accounts';
    let admData = { accounts: [], lb: [] };

    function admSetStatus(msg) {
      if (admEl.status) admEl.status.textContent = msg || '';
    }
    function renderAdmUpgs() {
      if (!admEl.upgs) return;
      const sv = AlpineShop.getSave();
      admEl.upgs.innerHTML = '';
      for (const u of AlpineShop.UPGRADES) {
        const maxLv = u.costs.length;
        const lv = Math.max(0, Math.min(maxLv, (sv.upg && sv.upg[u.id]) || 0));
        const row = document.createElement('div');
        row.className = 'adm-upg-row';
        const left = document.createElement('div');
        const lbl = document.createElement('span');
        lbl.className = 'adm-upg-lbl';
        lbl.textContent = u.name;
        const lvx = document.createElement('span');
        lvx.className = 'adm-upg-lvl num';
        lvx.textContent = `Niv. ${lv}/${maxLv}`;
        left.append(lbl, lvx);

        const acts = document.createElement('div');
        acts.className = 'adm-row';
        const mkBtn = (txt, nextLv, cls = 'mini-btn') => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = cls;
          b.textContent = txt;
          b.addEventListener('click', () => {
            AlpineShop.adminMutate(s => {
              if (!s.upg) s.upg = {};
              s.upg[u.id] = Math.max(0, Math.min(maxLv, nextLv));
            });
            syncAfterAdmShopEdit();
            admSetStatus(`${u.name} : Niv. ${Math.max(0, Math.min(maxLv, nextLv))}/${maxLv}`);
          });
          return b;
        };
        acts.append(
          mkBtn('−', lv - 1),
          mkBtn('+', lv + 1),
          mkBtn('0', 0, 'mini-btn adm-danger'),
          mkBtn('Max', maxLv)
        );
        row.append(left, acts);
        admEl.upgs.appendChild(row);
      }
    }
    function syncAfterAdmShopEdit(syncLb = false) {
      if (typeof renderShop === 'function') renderShop();
      if (typeof updateBankHud === 'function') updateBankHud();
      if (typeof rebuildSkier === 'function') rebuildSkier();
      if (typeof AlpineSocial !== 'undefined') AlpineSocial.syncProfile();
      renderAdmUpgs();
      if (syncLb && admKey && typeof AlpineSocial !== 'undefined') {
        AlpineAccount.adminCall(admKey, {
          action: 'set_lb',
          uid: AlpineSocial.getUid(),
          name: AlpineSocial.getName(),
          pts: AlpineShop.getTotalPoints(),
          plv: AlpineShop.getLevelInfo().level
        }).then(() => { if (admEl.modal && !admEl.modal.classList.contains('hidden')) refreshAdmList(); });
      }
    }
    function makeAllSkinsShop(baseShop) {
      const s = baseShop && typeof baseShop === 'object' ? { ...baseShop } : { ...AlpineShop.getSave() };
      s.ownedSkis = AlpineShop.SKI_SKINS.map(x => x.id);
      s.ownedBoards = AlpineShop.BOARD_SKINS.map(x => x.id);
      s.ownedChars = AlpineShop.CHAR_SKINS.map(x => x.id);
      return s;
    }
    function renderAdmList() {
      if (!admEl.list) return;
      const q = (admEl.search ? admEl.search.value : '').trim().toLowerCase();
      admEl.list.innerHTML = '';
      const items = admTab === 'accounts' ? (admData.accounts || []) : (admData.lb || []);
      const filtered = items.filter(it => {
        if (!q) return true;
        return String(it.name || '').toLowerCase().includes(q) || String(it.uid || '').toLowerCase().includes(q);
      });
      if (!filtered.length) {
        const empty = document.createElement('div');
        empty.className = 'adm-item-meta';
        empty.textContent = 'Aucun résultat.';
        admEl.list.appendChild(empty);
        return;
      }
      for (const it of filtered) {
        const row = document.createElement('div');
        row.className = 'adm-item';
        const info = document.createElement('div');
        info.className = 'adm-item-info';
        const nm = document.createElement('div');
        nm.className = 'adm-item-name';
        nm.textContent = `${it.name || 'Skieur'} (#${it.uid || '?'})`;
        const meta = document.createElement('div');
        meta.className = 'adm-item-meta num';
        meta.textContent = admTab === 'accounts'
          ? `${(it.totalPts || 0).toLocaleString('fr-FR')} pts · ${it.skinsCount || 0} skins · Compte créé`
          : `${(it.pts || 0).toLocaleString('fr-FR')} pts · Niv. ${it.plv || 1} · ${it.hasAccount ? 'Compte créé' : 'Invité (sans compte)'}${it.online ? ' · En ligne' : ''}`;
        info.appendChild(nm);
        info.appendChild(meta);

        const acts = document.createElement('div');
        acts.className = 'adm-item-acts';
        if (admTab === 'accounts') {
          const btnLogin = document.createElement('button');
          btnLogin.type = 'button';
          btnLogin.className = 'mini-btn mp-primary';
          btnLogin.textContent = 'Se connecter';
          btnLogin.addEventListener('click', async () => {
            admSetStatus(`Connexion à ${it.name}…`);
            const r = await AlpineAccount.adminCall(admKey, { action: 'impersonate', name: it.name });
            if (!r || !r.ok) { admSetStatus('Erreur : ' + (r && r.error || 'échec')); return; }
            AlpineAccount.impersonate(r);
          });

          const btn10k = document.createElement('button');
          btn10k.type = 'button';
          btn10k.className = 'mini-btn';
          btn10k.textContent = '+10k pts';
          btn10k.addEventListener('click', async () => {
            const rImp = await AlpineAccount.adminCall(admKey, { action: 'impersonate', name: it.name });
            if (!rImp || !rImp.ok) return;
            const sh = (rImp.save && rImp.save.shop) ? { ...rImp.save.shop } : { ...AlpineShop.getSave(), ownedSkis: ['alpin'], ownedBoards: ['sb_freeride'], ownedChars: ['terracotta'] };
            sh.bank = Math.max(0, Math.floor(Number(sh.bank) || 0)) + 10000;
            sh.totalPts = Math.max(sh.bank, Math.floor(Number(sh.totalPts) || 0) + 10000);
            const rUpd = await AlpineAccount.adminCall(admKey, { action: 'update_save', name: it.name, shop: sh });
            if (rUpd && rUpd.ok) { admSetStatus(`+10 000 pts ajoutés à ${it.name}.`); refreshAdmList(); }
          });

          const btnSkins = document.createElement('button');
          btnSkins.type = 'button';
          btnSkins.className = 'mini-btn';
          btnSkins.textContent = 'Tous skins';
          btnSkins.addEventListener('click', async () => {
            const rImp = await AlpineAccount.adminCall(admKey, { action: 'impersonate', name: it.name });
            if (!rImp || !rImp.ok) return;
            const sh = makeAllSkinsShop(rImp.save && rImp.save.shop);
            const rUpd = await AlpineAccount.adminCall(admKey, { action: 'update_save', name: it.name, shop: sh });
            if (rUpd && rUpd.ok) { admSetStatus(`Tous les skins débloqués pour ${it.name}.`); refreshAdmList(); }
          });

          const btnDel = document.createElement('button');
          btnDel.type = 'button';
          btnDel.className = 'mini-btn adm-danger';
          btnDel.textContent = 'Suppr.';
          btnDel.addEventListener('click', async () => {
            if (!confirm(`Supprimer définitivement le compte "${it.name}" (#${it.uid}) ?`)) return;
            const r = await AlpineAccount.adminCall(admKey, { action: 'delete_account', name: it.name });
            if (r && r.ok) { admSetStatus(`Compte ${it.name} supprimé.`); refreshAdmList(); }
            else admSetStatus('Erreur : ' + (r && r.error || 'échec'));
          });

          acts.append(btnLogin, btn10k, btnSkins, btnDel);
        } else {
          if (it.hasAccount && it.accName) {
            const btnLoginLb = document.createElement('button');
            btnLoginLb.type = 'button';
            btnLoginLb.className = 'mini-btn mp-primary';
            btnLoginLb.textContent = 'Se connecter';
            btnLoginLb.addEventListener('click', async () => {
              admSetStatus(`Connexion à ${it.accName}…`);
              const r = await AlpineAccount.adminCall(admKey, { action: 'impersonate', name: it.accName });
              if (!r || !r.ok) { admSetStatus('Erreur : ' + (r && r.error || 'échec')); return; }
              AlpineAccount.impersonate(r);
            });
            acts.appendChild(btnLoginLb);
          }

          const btnSetLbPts = document.createElement('button');
          btnSetLbPts.type = 'button';
          btnSetLbPts.className = 'mini-btn';
          btnSetLbPts.textContent = 'Définir pts';
          btnSetLbPts.addEventListener('click', async () => {
            const raw = prompt(`Nouveau score dans le classement pour "${it.name}" (#${it.uid}) :`, String(it.pts || 0));
            if (raw === null) return;
            const pts = Math.max(0, Math.min(999999999, Math.floor(Number(raw) || 0)));
            const r = await AlpineAccount.adminCall(admKey, { action: 'set_lb', uid: it.uid, name: it.name, pts, plv: it.plv || 1 });
            if (r && r.ok) {
              if (typeof AlpineSocial !== 'undefined' && AlpineSocial.getUid() === it.uid) {
                AlpineShop.adminMutate(s => { s.bank = pts; s.totalPts = pts; });
                syncAfterAdmShopEdit(false);
              }
              admSetStatus(`Classement de ${it.name} défini à ${pts.toLocaleString('fr-FR')} pts.`);
              refreshAdmList();
            }
          });
          acts.appendChild(btnSetLbPts);

          const btnDelLb = document.createElement('button');
          btnDelLb.type = 'button';
          btnDelLb.className = 'mini-btn adm-danger';
          btnDelLb.textContent = 'Retirer';
          btnDelLb.addEventListener('click', async () => {
            if (!confirm(`Retirer "${it.name}" (#${it.uid}) du classement ?`)) return;
            const r = await AlpineAccount.adminCall(admKey, { action: 'delete_lb', uid: it.uid });
            if (r && r.ok) { admSetStatus(`${it.name} retiré du classement.`); refreshAdmList(); }
          });
          acts.appendChild(btnDelLb);
        }
        row.append(info, acts);
        admEl.list.appendChild(row);
      }
    }
    async function refreshAdmList() {
      if (!admKey) return;
      admSetStatus('Chargement…');
      const r = await AlpineAccount.adminCall(admKey, { action: 'list' });
      if (!r || !r.ok) {
        if (r && (r.error === 'bad_admin_key' || r.error === 'admin_not_configured')) {
          admKey = '';
          try { sessionStorage.removeItem(ADM_KEY_STORAGE); } catch (_) {}
          showAdmView(false);
          if (admEl.err) admEl.err.textContent = r.error === 'admin_not_configured'
            ? 'Variable ADMIN_KEY absente sur le Worker Cloudflare.'
            : 'Clé admin invalide.';
        } else {
          admSetStatus('Erreur réseau / serveur.');
        }
        return;
      }
      admData = { accounts: r.accounts || [], lb: r.lb || [] };
      admSetStatus(`${admData.accounts.length} comptes · ${admData.lb.length} au classement · ${r.online || 0} en ligne`);
      renderAdmList();
    }
    function showAdmView(unlocked) {
      if (admEl.authView) admEl.authView.classList.toggle('hidden', unlocked);
      if (admEl.panelView) admEl.panelView.classList.toggle('hidden', !unlocked);
      if (admEl.lock) admEl.lock.classList.toggle('hidden', !unlocked);
      if (unlocked && admEl.meLabel) {
        const cur = typeof AlpineAccount !== 'undefined' ? AlpineAccount.current() : '';
        admEl.meLabel.textContent = cur || `Invité (${AlpineSocial.getName()})`;
      }
      if (unlocked) renderAdmUpgs();
    }
    function openAdminModal() {
      if (!admEl.modal) return;
      if (admEl.err) admEl.err.textContent = '';
      admSetStatus('');
      admEl.modal.classList.remove('hidden');
      if (admKey) {
        showAdmView(true);
        refreshAdmList();
      } else {
        showAdmView(false);
        if (admEl.keyInput) { admEl.keyInput.value = ''; setTimeout(() => admEl.keyInput.focus(), 40); }
      }
    }
    async function unlockAdmin() {
      const k = admEl.keyInput ? admEl.keyInput.value : '';
      if (!k) { if (admEl.err) admEl.err.textContent = 'Entre la clé admin.'; return; }
      if (admEl.err) admEl.err.textContent = 'Vérification…';
      const r = await AlpineAccount.adminCall(k, { action: 'ping' });
      if (!r || !r.ok) {
        if (admEl.err) {
          if (r && r.error === 'admin_not_configured') admEl.err.textContent = 'ADMIN_KEY non configurée sur le Worker Cloudflare.';
          else if (r && r.error === 'bad_admin_key') admEl.err.textContent = 'Clé admin incorrecte.';
          else admEl.err.textContent = 'Serveur injoignable.';
        }
        return;
      }
      admKey = k;
      try { sessionStorage.setItem(ADM_KEY_STORAGE, k); } catch (_) {}
      if (admEl.err) admEl.err.textContent = '';
      showAdmView(true);
      refreshAdmList();
    }

    if (admEl.close) admEl.close.addEventListener('click', () => admEl.modal.classList.add('hidden'));
    if (admEl.lock) admEl.lock.addEventListener('click', () => {
      admKey = '';
      try { sessionStorage.removeItem(ADM_KEY_STORAGE); } catch (_) {}
      showAdmView(false);
    });
    if (admEl.unlockBtn) admEl.unlockBtn.addEventListener('click', unlockAdmin);
    if (admEl.keyInput) admEl.keyInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') unlockAdmin();
    });
    if (admEl.search) admEl.search.addEventListener('input', renderAdmList);
    if (admEl.refresh) admEl.refresh.addEventListener('click', refreshAdmList);
    if (admEl.tabs) {
      admEl.tabs.querySelectorAll('[data-atab]').forEach(b => {
        b.addEventListener('click', () => {
          admTab = b.dataset.atab || 'accounts';
          admEl.tabs.querySelectorAll('[data-atab]').forEach(x => x.classList.toggle('active', x === b));
          renderAdmList();
        });
      });
    }
    if (admEl.ptsSet) admEl.ptsSet.addEventListener('click', () => {
      const v = Math.max(0, Math.min(999999999, Math.floor(Number(admEl.ptsInput && admEl.ptsInput.value) || 0)));
      AlpineShop.adminMutate(s => { s.bank = v; s.totalPts = v; });
      syncAfterAdmShopEdit(true);
      admSetStatus(`Points et classement définis à ${v.toLocaleString('fr-FR')} pts.`);
    });
    if (admEl.pts10k) admEl.pts10k.addEventListener('click', () => {
      AlpineShop.adminMutate(s => { s.bank += 10000; s.totalPts += 10000; });
      syncAfterAdmShopEdit(true);
      admSetStatus('+10 000 pts ajoutés.');
    });
    if (admEl.pts100k) admEl.pts100k.addEventListener('click', () => {
      AlpineShop.adminMutate(s => { s.bank += 100000; s.totalPts += 100000; });
      syncAfterAdmShopEdit(true);
      admSetStatus('+100 000 pts ajoutés.');
    });
    if (admEl.unlockSkins) admEl.unlockSkins.addEventListener('click', () => {
      AlpineShop.adminMutate(s => {
        s.ownedSkis = AlpineShop.SKI_SKINS.map(x => x.id);
        s.ownedBoards = AlpineShop.BOARD_SKINS.map(x => x.id);
        s.ownedChars = AlpineShop.CHAR_SKINS.map(x => x.id);
      });
      syncAfterAdmShopEdit();
      admSetStatus('Tous les skins débloqués.');
    });
    if (admEl.maxUpg) admEl.maxUpg.addEventListener('click', () => {
      AlpineShop.adminMutate(s => {
        if (!s.upg) s.upg = {};
        for (const u of AlpineShop.UPGRADES) s.upg[u.id] = u.costs.length;
      });
      syncAfterAdmShopEdit();
      admSetStatus('Toutes les améliorations au maximum.');
    });
    if (admEl.zeroUpg) admEl.zeroUpg.addEventListener('click', () => {
      AlpineShop.adminMutate(s => {
        if (!s.upg) s.upg = {};
        for (const u of AlpineShop.UPGRADES) s.upg[u.id] = 0;
      });
      syncAfterAdmShopEdit();
      admSetStatus('Toutes les améliorations remises à 0.');
    });
    if (admEl.resetMe) admEl.resetMe.addEventListener('click', () => {
      if (!confirm('Réinitialiser points, skins et améliorations de cette session ?')) return;
      AlpineShop.adminMutate(s => {
        s.bank = 0; s.totalPts = 0; s.xp = 0;
        s.ownedSkis = ['alpin']; s.ownedBoards = ['sb_freeride']; s.ownedChars = ['terracotta'];
        s.ski = 'alpin'; s.board = 'sb_freeride'; s.char = 'terracotta';
        for (const k of Object.keys(s.upg || {})) s.upg[k] = 0;
      });
      syncAfterAdmShopEdit(true);
      admSetStatus('Session réinitialisée.');
    });
    // 5 clics rapides sur le titre VERTIGE comme raccourci secours
    const menuTitleEl = document.querySelector('.menu-title');
    if (menuTitleEl) {
      let titleClicks = 0, titleTimer = 0;
      menuTitleEl.addEventListener('click', () => {
        titleClicks++;
        clearTimeout(titleTimer);
        titleTimer = setTimeout(() => { titleClicks = 0; }, 1200);
        if (titleClicks >= 5) { titleClicks = 0; openAdminModal(); }
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === '²' || e.code === 'Backquote') {
        e.preventDefault();
        e.stopImmediatePropagation();
        instantCloseGame();
      }
      if (e.ctrlKey && e.altKey && e.shiftKey && ((e.key && e.key.toLowerCase() === 'a') || e.code === 'KeyA')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openAdminModal();
      }
    }, true);

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (commEl.input && document.activeElement === commEl.input) return;
        if (admEl.modal && !admEl.modal.classList.contains('hidden')) { admEl.modal.classList.add('hidden'); return; }
        if (!setEl.modal.classList.contains('hidden')) { setEl.modal.classList.add('hidden'); return; }
        if (clEl.modal && !clEl.modal.classList.contains('hidden')) { clEl.modal.classList.add('hidden'); return; }
        if (!shopEl.modal.classList.contains('hidden')) { shopEl.modal.classList.add('hidden'); return; }
        if (typeof lbEl !== 'undefined' && lbEl.modal && !lbEl.modal.classList.contains('hidden')) { lbEl.modal.classList.add('hidden'); return; }
        if (lvlUi.modal && !lvlUi.modal.classList.contains('hidden')) { lvlUi.modal.classList.add('hidden'); return; }
        if (socialEl.friendsModal && !socialEl.friendsModal.classList.contains('hidden')) { activeDmUid = ''; socialEl.friendsModal.classList.add('hidden'); return; }
        if (socialEl.nameModal && !socialEl.nameModal.classList.contains('hidden') && !AlpineSocial.needsName()) { socialEl.nameModal.classList.add('hidden'); return; }
        if (raceEl.finish && !raceEl.finish.classList.contains('hidden')) { backToMenu(); return; }
        if (lvlUi.fin && !lvlUi.fin.classList.contains('hidden')) { backToMenu(); return; }
        if (mode === 'menu' && raceEl.panel && !raceEl.panel.classList.contains('hidden')) { raceEl.panel.classList.add('hidden'); return; }
        if (mode === 'menu' && mpEl.panel && !mpEl.panel.classList.contains('hidden')) { mpEl.panel.classList.add('hidden'); return; }
      }
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      keys.add(e.code);

      if (!shopEl.modal.classList.contains('hidden') || !setEl.modal.classList.contains('hidden') ||
          (clEl.modal && !clEl.modal.classList.contains('hidden')) ||
          (admEl.modal && !admEl.modal.classList.contains('hidden')) ||
          (typeof lbEl !== 'undefined' && lbEl.modal && !lbEl.modal.classList.contains('hidden')) ||
          (lvlUi.modal && !lvlUi.modal.classList.contains('hidden')) ||
          (socialEl.friendsModal && !socialEl.friendsModal.classList.contains('hidden')) ||
          (socialEl.nameModal && !socialEl.nameModal.classList.contains('hidden')) ||
          (raceEl.finish && !raceEl.finish.classList.contains('hidden')) ||
          (lvlUi.fin && !lvlUi.fin.classList.contains('hidden'))) return;
      if (mode === 'menu' && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')) {
        startSki();
        return;
      }
      if (mode === 'play' && (e.code === 'Enter' || e.code === 'NumpadEnter') && AlpineNet.isActive() && settings.chatOn && commEl.input) {
        e.preventDefault();
        keys.clear();
        commEl.input.focus();
        return;
      }
      if (e.code === 'KeyV' && !e.repeat && AlpineNet.isActive() && Number(settings.voiceMode) === 1) {
        AlpineVoice.unlockPlayback();
        AlpineVoice.setPTT(true);
      }
      if (e.code === 'KeyT') setTheme(themeIdx + 1);
      if (e.code === 'KeyM' && mode === 'play') toggleMouseCtrl();
      if (e.code === 'KeyC' && mode === 'play') toggleCam();
      if (e.code === 'KeyR' && mode === 'play') {
        if (levelRun.active && levelRun.idx >= 0) { startLevel(levelRun.idx); return; }
        if (raceCfg.enabled) { startSki(); return; }
        physics.reset(false);
        resetSnowDeform(physics.state.x, physics.state.z);
      }
      if (e.code === 'Escape' && mode === 'play') backToMenu();
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyV') AlpineVoice.setPTT(false);
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      keys.delete(e.code);
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) AlpineVoice.setPTT(false); });
    window.addEventListener('blur', () => { keys.clear(); AlpineVoice.setPTT(false); });
    window.addEventListener('pointerdown', () => { if (AlpineNet.isActive()) AlpineVoice.unlockPlayback(); }, { passive: true });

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

    // Contrôles tactiles multi-touch (pad analogique gauche + boutons Saut/Schuss/Frein/Reset à droite)
    let touchSteerAxis = 0, steerPointerId = null;
    const touchSteerEl = document.getElementById('touch-steer');
    const touchKnobEl = document.getElementById('touch-knob');
    function updateTouchSteer(clientX) {
      if (!touchSteerEl) return;
      const rect = touchSteerEl.getBoundingClientRect();
      const nx = AlpineMath.clamp(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -1, 1);
      touchSteerAxis = Math.abs(nx) < 0.08 ? 0 : nx;
      if (touchKnobEl) touchKnobEl.style.left = `${(50 + nx * 36).toFixed(1)}%`;
    }
    function clearTouchSteer() {
      steerPointerId = null;
      touchSteerAxis = 0;
      if (touchSteerEl) touchSteerEl.classList.remove('active');
      if (touchKnobEl) touchKnobEl.style.left = '50%';
    }
    if (touchSteerEl) {
      touchSteerEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        AlpineAudio.init();
        steerPointerId = e.pointerId;
        if (touchSteerEl.setPointerCapture) touchSteerEl.setPointerCapture(e.pointerId);
        touchSteerEl.classList.add('active');
        updateTouchSteer(e.clientX);
      });
      touchSteerEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== steerPointerId) return;
        e.preventDefault();
        updateTouchSteer(e.clientX);
      });
      touchSteerEl.addEventListener('pointerup', (e) => { if (e.pointerId === steerPointerId) clearTouchSteer(); });
      touchSteerEl.addEventListener('pointercancel', (e) => { if (e.pointerId === steerPointerId) clearTouchSteer(); });
    }

    document.querySelectorAll('#touch-ui .touch-circle[data-k]').forEach(btn => {
      const k = btn.dataset.k;
      let activePid = null;
      const setT = (v) => { touchState[k] = v; btn.classList.toggle('active', v); };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        AlpineAudio.init();
        activePid = e.pointerId;
        if (btn.setPointerCapture) btn.setPointerCapture(e.pointerId);
        setT(true);
      });
      btn.addEventListener('pointerup', (e) => { if (e.pointerId === activePid) { activePid = null; setT(false); } });
      btn.addEventListener('pointercancel', (e) => { if (e.pointerId === activePid) { activePid = null; setT(false); } });
    });

    const touchResetBtn = document.getElementById('touch-reset');
    if (touchResetBtn) {
      touchResetBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        AlpineAudio.init();
        if (raceCfg.enabled) { startSki(); return; }
        physics.reset(false);
        resetSnowDeform(physics.state.x, physics.state.z);
      });
    }
    if (el.touch) {
      el.touch.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    }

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
      if (touchSteerAxis !== 0) axisX = AlpineMath.clamp(axisX + touchSteerAxis, -1, 1);

      let trickKey = 0;
      if (keys.has('Digit1') || keys.has('Numpad1')) trickKey = 1;
      else if (keys.has('Digit2') || keys.has('Numpad2')) trickKey = 2;
      else if (keys.has('Digit3') || keys.has('Numpad3')) trickKey = 3;
      else if (keys.has('Digit4') || keys.has('Numpad4')) trickKey = 4;
      else if (keys.has('Digit5') || keys.has('Numpad5')) trickKey = 5;
      else if (keys.has('Digit6') || keys.has('Numpad6')) trickKey = 6;

      return {
        left:  keys.has('KeyA') || keys.has('ArrowLeft') || touchState.left,
        right: keys.has('KeyD') || keys.has('ArrowRight') || touchState.right,
        up:    keys.has('KeyZ') || keys.has('KeyW') || keys.has('ArrowUp') || touchState.up || (mOn && mouseState.tuck),
        down:  keys.has('KeyS') || keys.has('ArrowDown') || touchState.down || (mOn && mouseState.brake),
        jump:  keys.has('Space') || touchState.jump || gpJump || (mOn && mouseState.jump),
        grab:  keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyE'),
        tweak: keys.has('KeyF'),
        recover: keys.has('KeyQ'),
        trickKey,
        axisX, axisY
      };
    }

    // Canvas & Chromebook Adaptive Quality Governor
    let renderScale = 1.0, cw = 1280, ch = 720;
    function resizeCanvas() {
      const vv = window.visualViewport;
      const w = canvas.clientWidth || (vv ? vv.width : window.innerWidth) || 1280;
      const h = canvas.clientHeight || (vv ? vv.height : window.innerHeight) || 720;
      const q = QUALITIES[qualityIdx];
      const dpr = Math.min(window.devicePixelRatio || 1, q.maxDpr) * renderScale;
      cw = Math.max(160, Math.round(w * dpr));
      ch = Math.max(160, Math.round(h * dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    }
    function onViewportChange() {
      resizeCanvas();
      syncTouchUI();
      clearTouchSteer();
    }
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', () => {
      onViewportChange();
      setTimeout(onViewportChange, 150);
    });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onViewportChange);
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

    function uploadVisibleProps(cx, cz, radius, fwdX = 0, fwdZ = 0) {
      const cellX = Math.floor(cx / AlpineTerrain.CELL_SIZE);
      const cellZ = Math.floor(cz / AlpineTerrain.CELL_SIZE);
      const dirBin = (fwdX * fwdX + fwdZ * fwdZ) > 0.01 ? Math.round(Math.atan2(fwdX, fwdZ) / (Math.PI * 0.25)) : 9;
      const key = `${cellX}_${cellZ}_${radius}_${dirBin}_${AlpineTerrain.getMapIndex()}_${settings.gfxMode}`;

      if (key !== lastPropCellKey) {
        lastPropCellKey = key;
        const cells = AlpineTerrain.gatherCells(cx, cz, radius, fwdX, fwdZ);
        for (const k of STATIC_CELL_KEYS) props[k].active = 0;
        props.treesLod.active = 0;
        activeWaterLakes = 0;
        const treeLodDist = settings.gfxMode ? (touchOn ? 95 : 135) : (touchOn ? 130 : 185);
        const TREE_LOD_SQ = treeLodDist * treeLodDist;
        for (let i = 0; i < cells.length; i++) {
          const cell = cells[i];
          const isFarTree = (cell._distSq || 0) > TREE_LOD_SQ;
          if (cell.lakeWaters && cell.lakeWaters.length) {
            const wn = Math.min(cell.lakeWaters.length / 4, MAX_LAKES - activeWaterLakes);
            if (wn > 0) { waterInstData.set(cell.lakeWaters.subarray(0, wn * 4), activeWaterLakes * 4); activeWaterLakes += wn; }
          }
          for (const k of STATIC_CELL_KEYS) {
            const src = cell[k];
            if (!src || !src.length) continue;
            const pr = (k === 'trees' && isFarTree) ? props.treesLod : props[k];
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
        if (props.treesLod.active > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, props.treesLod.instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, props.treesLod.instData.subarray(0, props.treesLod.active * 8));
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
            ch.instData[idx + 5] = Math.sin(globalTime * 1.65 + zBase * 0.14) * 0.048;
            ch.instData[idx + 6] = Math.cos(globalTime * 1.15 + zBase * 0.19) * 0.024; ch.instData[idx + 7] = 0;
            ch.active++;
          }
        }
        if (ch.active > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ch.instData.subarray(0, ch.active * 8));
        }
      }
    }

    const camPos = [0, 606, -10];
    const camLook = [0, 596, -40];
    const camUp = [0, 1, 0];
    let camFov = 58 * AlpineMath.DEG2RAD;

    let lastTime = performance.now();
    let globalTime = 0, fpsAcc = 0, fpsFrames = 0, frameCount = 0;
    const hlPos = new Float32Array(3);
    const hlDir = new Float32Array(3);

    function updateSnowParticles(dt, snowRate, whiteout, night, maxP) {
      if (maxP <= 0) return;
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

      for (let i = 0; i < maxP; i++) {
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

    let frameScheduled = false, fgSync = null;
    function scheduleNextFrame() {
      if (gameClosed || frameScheduled) return;
      frameScheduled = true;
      if (settings.fpsUncapped && !document.hidden) {
        setTimeout(() => { frameScheduled = false; frame(performance.now()); }, 0);
      } else {
        requestAnimationFrame((t) => { frameScheduled = false; frame(t); });
      }
    }

    function frame(now) {
      if (gameClosed) return;
      if (document.hidden || glLost || gl.isContextLost()) { lastTime = now; scheduleNextFrame(); return; }
      if (settings.fpsUncapped && fgSync) {
        const stSync = gl.getSyncParameter(fgSync, gl.SYNC_STATUS);
        if (stSync === gl.UNSIGNALED) { scheduleNextFrame(); return; }
        gl.deleteSync(fgSync);
        fgSync = null;
      }
      frameCount++;
      const rawDt = Math.max(0, (now - lastTime) * 0.001);
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      globalTime += dt;

      fpsAcc += rawDt;
      fpsFrames++;
      if (fpsAcc >= 0.5) {
        const fps = Math.round(fpsFrames / fpsAcc);
        el.fps.textContent = settings.frameGen ? `${fps} fps · FG` : `${fps} fps`;
        if (mode === 'play' && (qualityIdx === 0 || (touchOn && qualityIdx === 2))) {
          const floorScale = qualityIdx === 2 ? 0.80 : 0.68;
          if (fps < 52 && renderScale > floorScale) { renderScale = Math.max(floorScale, renderScale - 0.06); resizeCanvas(); }
          else if (fps >= 58 && renderScale < 1.0) { renderScale = Math.min(1.0, renderScale + 0.04); resizeCanvas(); }
        }
        fpsAcc = 0; fpsFrames = 0;
      }

      blendTheme(dt);
      const q = QUALITIES[qualityIdx];
      const st = physics.state;

      if (mode === 'play') {
        if (raceState.phase === 'countdown') {
          raceState.countdown -= dt;
          const tick = Math.ceil(raceState.countdown / 0.8);
          if (tick !== raceState.lastTick && tick >= 1 && tick <= 3) {
            raceState.lastTick = tick;
            raceEl.countdown.textContent = String(tick);
            pulseEl(raceEl.countdown, 'cd-pop');
            AlpineAudio.playPowderThump(0.25);
          }
          botMgr.update(dt, false, 0, raceCfg.dist, raceState.startZ);
          if (raceState.countdown <= 0) {
            raceState.phase = 'racing';
            raceState.goFlash = 0.75;
            raceEl.countdown.textContent = 'GO !';
            pulseEl(raceEl.countdown, 'cd-pop');
            camFovKick = Math.min(0.10, camFovKick + 0.055);
            AlpineAudio.playCheckpoint();
          }
        } else {
          if (raceState.goFlash > 0) {
            raceState.goFlash -= dt;
            if (raceState.goFlash <= 0) raceEl.countdown.classList.add('hidden');
          }
          const input = readInput();
          physics.step(input, dt);
          AlpineAudio.update(st.speedKmh, st.grounded, st.carveAbs, st.brake, st.snowSink);

          if (st.speedKmh > 12) {
            distXpAccum += Math.hypot(st.vx, st.vz) * dt;
            if (distXpAccum >= 120) {
              const chunks = Math.floor(distXpAccum / 120);
              distXpAccum -= chunks * 120;
              awardProgress(0, chunks * 15);
            }
          }

          if (raceState.phase === 'racing' || raceState.phase === 'finished') {
            raceState.time += dt;
            botMgr.update(dt, true, raceState.time, raceCfg.dist, raceState.startZ);
            if (raceState.phase === 'racing') {
              const prog = botMgr.getProgress(st.x, st.z, raceState.startZ, !!AlpineTerrain.getMap().openMountain);
              if (prog >= raceCfg.dist) finishRace();
            }
          }

          if (levelRun.active && !levelRun.finished && levelRun.lvl) {
            levelRun.time += dt;
            const prog = Math.max(0, levelRun.startZ - st.z);
            const pct = Math.min(100, (prog / levelRun.lvl.dist) * 100);
            if (lvlUi.lhTime) lvlUi.lhTime.textContent = fmtChrono(levelRun.time);
            if (lvlUi.lhFill) lvlUi.lhFill.style.width = `${pct.toFixed(1)}%`;
            if (lvlUi.lhDist) lvlUi.lhDist.textContent = `${Math.min(levelRun.lvl.dist, Math.round(prog)).toLocaleString('fr-FR')} / ${levelRun.lvl.dist.toLocaleString('fr-FR')} m`;
            if (prog >= levelRun.lvl.dist) finishLevel();
          }
        }

        // Passage des checkpoints (uniquement sur les pistes)
        if (!AlpineTerrain.getMap().openMountain && raceState.phase !== 'countdown') {
        let cp = AlpineTerrain.getCheckpointAt(nextCpIdx);
        while (st.z < cp.z - 14) { nextCpIdx++; cp = AlpineTerrain.getCheckpointAt(nextCpIdx); }
        if (st.z <= cp.z + 1.5 && Math.abs(st.x - cp.x) < 5.4) {
          st.score += 150;
          awardProgress(150, 150);
          AlpineAudio.playCheckpoint();
          camFovKick = Math.min(0.10, camFovKick + 0.045);
          showToast('Checkpoint  +150', 'toast-cp');
          pulseEl(el.score, 'pop');
          spawnBurst(cp.x - 3.2, st.y + 1.2, cp.z, 8, 2.5, 1.8, 4.0);
          spawnBurst(cp.x + 3.2, st.y + 1.2, cp.z, 8, 2.5, 1.8, 4.0);
          nextCpIdx++;
        }
        }

        // Emit soft powder spray from deep snow carves, braking & rail grinding
        if (q.maxParticles > 0 && st.grinding && st.speedKmh > 10) {
          spawnPowder(
            st.x + (Math.random() - 0.5) * 0.25,
            st.y + 0.12,
            st.z + (Math.random() - 0.5) * 0.25,
            (Math.random() - 0.5) * 4.2,
            1.2 + Math.random() * 2.2,
            -st.vz * 0.12 + (Math.random() - 0.5) * 3.0,
            0.09 + Math.random() * 0.09,
            0.28 + Math.random() * 0.22
          );
        }
        if (q.maxParticles > 0 && st.grounded && st.speedKmh > 16 && (st.carveAbs > 0.22 || st.brake > 0.2 || st.snowSink > 0.14)) {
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

      // Live in-air trick HUD feedback (shows [1-6] trick name and variant 1/4..4/4)
      if (mode === 'play' && !st.grounded && st.grabType >= 1 && st.grabType <= 6) {
        const tk = `${st.grabType}_${st.grabVariant || 0}`;
        if (tk !== lastShownTrickKey) {
          lastShownTrickKey = tk;
          const vIdx = (st.grabVariant || 0) % 4;
          const tName = (AlpinePhysics.TRICK_NAMES && AlpinePhysics.TRICK_NAMES[st.grabType - 1])
            ? AlpinePhysics.TRICK_NAMES[st.grabType - 1][vIdx]
            : '';
          if (tName) showToast(`[${st.grabType}] ${tName} (${vIdx + 1}/4)`);
        }
      } else if (lastShownTrickKey) {
        lastShownTrickKey = '';
      }

      // Skier matrices & 3D powder deformation stamping
      physics.getSkierWorldBasis(skierBasis);
      skierModel.updatePose(st, dt);
      skierModel.updateWorldMatrices(skierBasis);

      const useFg = !!settings.frameGen;
      if (!useFg) { fgHasPrev = false; fgPhase = 0; }
      const doReprojFrame = useFg && fgHasPrev && fgPhase === 1 && fgW === cw && fgH === ch;

      if (mode === 'play' && !doReprojFrame) {
        updateToroidWindow(st.x, st.z);
        stampSkis(st);
        for (const r of remotes.values()) {
          if (!r.active) continue;
          const dxr = r.st.x - st.x, dzr = r.st.z - st.z;
          if (dxr * dxr + dzr * dzr < 1225) stampSkis(r.st, r.model, r.trk);
          else { r.trk.L = null; r.trk.R = null; }
        }
        for (let i = 0; i < botMgr.bots.length; i++) {
          const b = botMgr.bots[i];
          const dxb = b.st.x - st.x, dzb = b.st.z - st.z;
          if (dxb * dxb + dzb * dzb < 1225) stampSkis(b.st, b.model, b.trk);
          else { b.trk.L = null; b.trk.R = null; }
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
      const mobilePMult = touchOn ? 0.65 : 1.0;
      const activeMaxParticles = Math.min(MAX_PARTICLES, Math.round(q.maxParticles * pMult * mobilePMult));
      const activeFog = liveTheme.fogDensity * rd.fogScale;
      updateSnowParticles(dt, q.snowRate * pMult * mobilePMult, liveTheme.whiteout, liveTheme.night, activeMaxParticles);

      // Snap follower grid anchor to FINE_STEP increments so fine inner snow vertices stay world-locked!
      const anchorX = Math.round(st.x / AlpineTerrain.FINE_STEP) * AlpineTerrain.FINE_STEP;
      const anchorZ = Math.round(st.z / AlpineTerrain.FINE_STEP) * AlpineTerrain.FINE_STEP;

      const aspect = cw / ch;
      const effFov = aspect < 1.0 ? Math.min(1.42, camFov * (1.0 + (1.0 - aspect) * 0.42)) : camFov;
      AlpineMath.mat4Perspective(projMat, effFov, aspect, 0.25, rd.far);
      AlpineMath.mat4LookAt(viewMat, camPos[0], camPos[1], camPos[2], camLook[0], camLook[1], camLook[2], camUp[0], camUp[1], camUp[2]);
      AlpineMath.mat4Multiply(vpMat, projMat, viewMat);
      invertMat4(invVpMat, vpMat);

      const sLen = Math.hypot(liveTheme.sunDir[0], liveTheme.sunDir[1], liveTheme.sunDir[2]) || 1;
      const sx = liveTheme.sunDir[0] / sLen, sy = liveTheme.sunDir[1] / sLen, sz = liveTheme.sunDir[2] / sLen;
      const isOpenMtn = AlpineTerrain.getMap().openMountain;
      const fx = st.x + (isOpenMtn ? Math.sin(st.theta) * 14 : 0), fy = st.y, fz = st.z + (isOpenMtn ? -Math.cos(st.theta) * 14 : -16);
      const halfSpan = 42;
      const shadowSz = (settings.gfxMode && q.shadowSize > 0) ? Math.min(1536, Math.max(q.shadowSize, 1024)) : q.shadowSize;
      AlpineMath.mat4Ortho(lProjMat, -halfSpan, halfSpan, -halfSpan, halfSpan, 10, 260);
      AlpineMath.mat4LookAt(lViewMat, fx + sx * 120, fy + sy * 120, fz + sz * 120, fx, fy, fz, 0, 1, 0);
      AlpineMath.mat4Multiply(lVpMat, lProjMat, lViewMat);
      if (settings.gfxMode && shadowSz > 0) {
        const texStep = 2.0 / shadowSz;
        lVpMat[12] = Math.round(lVpMat[12] / texStep) * texStep;
        lVpMat[13] = Math.round(lVpMat[13] / texStep) * texStep;
      }

      const activeShadowTaps = (settings.shadows && q.shadowTaps > 0) ? q.shadowTaps : 0;
      let finalFbo = null;
      if (settings.gfxMode) {
        ensurePostFbo(cw, ch);
        finalFbo = postFbo;
      }

      if (!doReprojFrame) {
      const propRadius = qualityIdx === 3 ? Math.min(rd.radius, 340) : rd.radius;
      const cfX = camLook[0] - camPos[0], cfZ = camLook[2] - camPos[2];
      const cfLen = Math.hypot(cfX, cfZ) || 1;
      uploadVisibleProps(
        st.x + (isOpenMtn ? Math.sin(st.theta) * 28 : 0),
        st.z + (isOpenMtn ? -Math.cos(st.theta) * 28 : -35),
        propRadius,
        cfX / cfLen,
        cfZ / cfLen
      );

      // ===== PASS 1: SHADOW MAP (Half-rate, closest-first culled!) =====
      ensureShadowMap(shadowSz);
      if (activeShadowTaps > 0 && (frameCount % q.shadowSkip === 0 || frameCount < 4)) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
        gl.viewport(0, 0, shadowSz, shadowSz);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(2.5, 4.0);

        gl.useProgram(progs.shadowStd);
        skierModel.renderShadow(gl, U.shadowStd.uLightMVP, lVpMat);
        for (const r of remotes.values()) if (r.active) r.model.renderShadow(gl, U.shadowStd.uLightMVP, lVpMat);
        if (botMgr.bots.length) botMgr.renderShadow(gl, U.shadowStd.uLightMVP, lVpMat, st.x, st.z);

        gl.useProgram(progs.shadowProp);
        gl.uniformMatrix4fv(U.shadowProp.uLightViewProj, false, lVpMat);
        gl.enable(gl.CULL_FACE);
        for (const k of SHADOW_PROP_KEYS) {
          const pr = props[k];
          if (pr.active > 0) {
            const cnt = k === 'trees' ? Math.min(pr.active, 220) : (k === 'rocks' ? Math.min(pr.active, 90) : pr.active);
            const useProxy = k === 'trees' || k === 'rocks';
            gl.bindVertexArray(useProxy ? pr.classicVao : pr.vao);
            gl.drawElementsInstanced(gl.TRIANGLES, useProxy ? pr.classicIndexCount : pr.indexCount, gl.UNSIGNED_SHORT, 0, cnt);
          }
        }
        gl.bindVertexArray(null);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.enable(gl.CULL_FACE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      // ===== PASS 2: MAIN SCENE (Opaque first -> Early-Z Sky Dome -> Transparent) =====
      if (useFg) {
        ensureFgFbo(cw, ch);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fgFbo);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, finalFbo);
      }
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(liveTheme.fogCol[0], liveTheme.fogCol[1], liveTheme.fogCol[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // Texture units: 0 = noiseTex, 1 = shadowTex, 2 = deformTex, 3 = detailTex
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, deformTex);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, detailTex);

      skierModel.getHeadlampWorld(hlPos, hlDir);
      const realisticVal = settings.gfxMode ? 1.0 : 0.0;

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
      gl.uniform1i(U.terrain.uDetailTex, 3);
      gl.uniform3fv(U.terrain.uCamPos, camPos);
      gl.uniform2f(U.terrain.uCamFwdXZ, cfX / cfLen, cfZ / cfLen);
      gl.uniform3f(U.terrain.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.terrain.uSunColor, liveTheme.sunCol);
      gl.uniform3fv(U.terrain.uSkyAmbient, liveTheme.skyAmb);
      gl.uniform3fv(U.terrain.uGroundAmbient, liveTheme.groundAmb);
      gl.uniform3fv(U.terrain.uFogColor, liveTheme.fogCol);
      gl.uniform1f(U.terrain.uFogDensity, activeFog);
      gl.uniform1f(U.terrain.uShadowTexel, 1.0 / shadowSz);
      gl.uniform1i(U.terrain.uShadowTaps, activeShadowTaps);
      gl.uniform1f(U.terrain.uHeadlampOn, liveTheme.headlamp);
      gl.uniform3fv(U.terrain.uHeadlampPos, hlPos);
      gl.uniform3fv(U.terrain.uHeadlampDir, hlDir);
      gl.uniform1f(U.terrain.uRealistic, realisticVal);

      const rings = settings.gfxMode ? clipRingsAAA : clipRingsClassic;
      for (let ri = 0; ri < rings.length; ri++) {
        const ring = rings[ri];
        if (ring.isDistant && qualityIdx === 3) continue;
        gl.uniform2f(U.terrain.uAnchorXZ, Math.round(st.x / ring.step) * ring.step, Math.round(st.z / ring.step) * ring.step);
        gl.uniform4f(U.terrain.uRingParams, ring.lod, ring.eps, ring.innerTuck, ring.outerSkirt);
        gl.uniform2f(U.terrain.uRingMeta, ring.mtnShadow, ring.fadeMicro);
        gl.bindVertexArray(ring.vao);
        gl.drawElements(gl.TRIANGLES, ring.indexCount, gl.UNSIGNED_SHORT, 0);
      }
      gl.bindVertexArray(null);

      // 2C. Instanced Trees, Rocks & Chalets
      gl.useProgram(progs.prop);
      gl.uniformMatrix4fv(U.prop.uViewProj, false, vpMat);
      gl.uniformMatrix4fv(U.prop.uLightViewProj, false, lVpMat);
      gl.uniform1i(U.prop.uShadowMap, 1);
      gl.uniform1i(U.prop.uDetailTex, 3);
      gl.uniform3fv(U.prop.uCamPos, camPos);
      gl.uniform3f(U.prop.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.prop.uSunColor, liveTheme.sunCol);
      gl.uniform3fv(U.prop.uSkyAmbient, liveTheme.skyAmb);
      gl.uniform3fv(U.prop.uGroundAmbient, liveTheme.groundAmb);
      gl.uniform3fv(U.prop.uFogColor, liveTheme.fogCol);
      gl.uniform1f(U.prop.uFogDensity, activeFog);
      gl.uniform1f(U.prop.uShadowTexel, 1.0 / shadowSz);
      gl.uniform1i(U.prop.uShadowTaps, activeShadowTaps);
      gl.uniform1f(U.prop.uNightFactor, liveTheme.night);
      gl.uniform1f(U.prop.uHeadlampOn, liveTheme.headlamp);
      gl.uniform3fv(U.prop.uHeadlampPos, hlPos);
      gl.uniform3fv(U.prop.uHeadlampDir, hlDir);
      gl.uniform1f(U.prop.uRealistic, realisticVal);

      for (const k of PROP_KEYS) {
        const pr = props[k];
        if (pr.active > 0) {
          if (k === 'trees' || (k === 'treesLod' && settings.gfxMode)) gl.disable(gl.CULL_FACE);
          else gl.enable(gl.CULL_FACE);
          gl.bindVertexArray(pr.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, pr.indexCount, gl.UNSIGNED_SHORT, 0, pr.active);
        }
      }
      gl.bindVertexArray(null);
      gl.enable(gl.CULL_FACE);

      // 2D-sky. Early-Z Sky Dome (only shades pixels not covered by snow/mountains/trees!)
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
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
      gl.uniform1f(U.sky.uRealistic, realisticVal);
      gl.bindVertexArray(skyVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.enable(gl.CULL_FACE);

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
        gl.uniform1f(U.water.uRealistic, realisticVal);
        gl.bindVertexArray(waterVao);
        gl.drawElementsInstanced(gl.TRIANGLES, waterDiscIdx.length, gl.UNSIGNED_SHORT, 0, activeWaterLakes);
        gl.bindVertexArray(null);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
      }

        if (useFg) {
          fgPrevVP.set(vpMat);
          fgHasPrev = true;
          fgPhase = 1;
          drawReprojPass(false, finalFbo);
        }
      } else {
        fgPhase = 0;
        AlpineMath.mat4Multiply(fgReprojMat, fgPrevVP, invVpMat);
        drawReprojPass(true, finalFbo);
      }

      // 2D. Sleek Articulated Skier (rendered fresh EVERY frame — 0 ghosting, 0 latency!)
      gl.useProgram(progs.skier);
      gl.uniformMatrix4fv(U.skier.uViewProj, false, vpMat);
      gl.uniformMatrix4fv(U.skier.uLightViewProj, false, lVpMat);
      gl.uniform1i(U.skier.uShadowMap, 1);
      gl.uniform1i(U.skier.uDetailTex, 3);
      gl.uniform3fv(U.skier.uCamPos, camPos);
      gl.uniform3f(U.skier.uSunDir, sx, sy, sz);
      gl.uniform3fv(U.skier.uSunColor, liveTheme.sunCol);
      gl.uniform3fv(U.skier.uSkyAmbient, liveTheme.skyAmb);
      gl.uniform3fv(U.skier.uGroundAmbient, liveTheme.groundAmb);
      gl.uniform3fv(U.skier.uFogColor, liveTheme.fogCol);
      gl.uniform1f(U.skier.uFogDensity, activeFog);
      gl.uniform1f(U.skier.uShadowTexel, 1.0 / shadowSz);
      gl.uniform1i(U.skier.uShadowTaps, activeShadowTaps);
      gl.uniform1f(U.skier.uRealistic, settings.gfxMode ? 1.0 : 0.0);
      skierModel.render(gl, U.skier.uModel, U.skier.uPartColor, U.skier.uPartSpec, mode === 'play' && cameraMode === 1);
      for (const r of remotes.values()) {
        if (!r.active) continue;
        const rDist = Math.hypot(r.st.x - camPos[0], r.st.y - camPos[1], r.st.z - camPos[2]);
        if (rDist > 250) continue;
        if (!r.hasSkin) r.model.setTint(r.col, r.ski);
        r.model.render(gl, U.skier.uModel, U.skier.uPartColor, U.skier.uPartSpec, false, rDist > 48);
      }
      if (botMgr.bots.length) botMgr.render(gl, U.skier.uModel, U.skier.uPartColor, U.skier.uPartSpec, camPos);

      // 2E. Soft Powder Spray Particles (rendered fresh EVERY frame)
      if (activeMaxParticles > 0) {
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
      }

      if (settings.gfxMode && finalFbo) {
        const speedBlur = mode === 'play' ? AlpineMath.clamp((st.speedKmh - 55) / 65, 0, 1) * (st.tuck ? 1.0 : 0.65) : 0.0;
        drawPostPass(speedBlur);
      }

      // Pseudos au-dessus des joueurs distants & bots IA
      const hudW = el.hud.clientWidth || window.innerWidth, hudH = el.hud.clientHeight || window.innerHeight;
      if (remotes.size) {
        const nowVoice = performance.now();
        for (const r of remotes.values()) {
          const isSpeaking = r.speakingUntil > nowVoice;
          if (isSpeaking !== r.talkingShown) {
            r.talkingShown = isSpeaking;
            r.tag.classList.toggle('talking', isSpeaking);
            formatRemoteTag(r);
          }
          let show = false;
          if (r.active && mode === 'play') {
            const wx = r.st.x, wy = r.st.y + 2.3, wz = r.st.z;
            const cx = vpMat[0] * wx + vpMat[4] * wy + vpMat[8] * wz + vpMat[12];
            const cy = vpMat[1] * wx + vpMat[5] * wy + vpMat[9] * wz + vpMat[13];
            const cw2 = vpMat[3] * wx + vpMat[7] * wy + vpMat[11] * wz + vpMat[15];
            const dist = Math.hypot(wx - camPos[0], wy - camPos[1], wz - camPos[2]);
            if (cw2 > 0.2 && dist < 260) {
              const px = (cx / cw2 * 0.5 + 0.5) * hudW, py = (1 - (cy / cw2 * 0.5 + 0.5)) * hudH;
              r.tag.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-100%)`;
              r.tag.style.opacity = String(Math.max(0.35, 1 - dist / 260));
              show = true;
            }
          }
          r.tag.style.display = show ? 'block' : 'none';
        }
      }
      if (botMgr.bots.length) {
        botMgr.updateNametags(vpMat, camPos, hudW, hudH, mode === 'play');
      }

      // Minimal HUD update
      if (mode === 'play') {
        el.speed.textContent = Math.round(st.speedKmh);
        el.speed.classList.toggle('speed-fast', st.speedKmh >= 85);
        el.alt.textContent = `${AlpineTerrain.getAltitudeMeters(st.y).toLocaleString('fr-FR')} m`;
        el.score.textContent = `${Math.round(st.score).toLocaleString('fr-FR')} pts`;

        if (Math.floor(globalTime * 5) !== Math.floor((globalTime - dt) * 5)) {
          if (raceState.phase !== 'idle') {
            renderRaceScoreboard();
          } else if (AlpineNet.isActive()) {
            const myPlv = AlpineShop.getLevelInfo().level;
            const rows = [{ name: AlpineNet.cleanName(mpEl.name.value), plv: myPlv, pts: Math.round(st.score), col: '#ffffff', me: true }];
            for (const r of remotes.values()) {
              rows.push({ name: r.name, plv: r.plv || 1, pts: Math.round(r.st.score || 0), col: `rgb(${r.col.map(c => Math.round(c * 255)).join(',')})`, me: false });
            }
            rows.sort((a, b) => b.pts - a.pts);
            el.scoreboard.innerHTML = rows.slice(0, 6).map((row, idx) =>
              `<div class="sb-row${row.me ? ' sb-me' : ''}"><span class="sb-name"><span class="sb-dot" style="background:${row.col}"></span>${idx + 1}. ${row.name} <span class="chat-lvl">Niv.${row.plv}</span></span><span class="sb-pts">${row.pts.toLocaleString('fr-FR')}</span></div>`
            ).join('');
          }
        }
      }

      if (!shopEl.modal.classList.contains('hidden')) {
        updateShop3DPreviews(globalTime);
      }
      if (settings.fpsUncapped && !doReprojFrame) {
        if (fgSync) gl.deleteSync(fgSync);
        fgSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      } else if (fgSync && (!settings.fpsUncapped || doReprojFrame)) {
        gl.deleteSync(fgSync);
        fgSync = null;
      }
      scheduleNextFrame();
    }

    scheduleNextFrame();
  }

  return { boot };
})();

window.addEventListener('DOMContentLoaded', AlpineGame.boot);
