/* src/terrain.js — 4.4km alpine mountain generator, static chunk VAOs, snowpark kickers, and instanced props */
const AlpineTerrain = (() => {
  const Z_START = 80;
  const Z_END = -4320;
  const STRIP_LEN = 200; // 22 strips total
  const NUM_STRIPS = Math.ceil((Z_START - Z_END) / STRIP_LEN);
  const CORE_HALF_W = 164;
  const CORE_STEP = 4; // 82 columns = 4m grid in playable corridor
  const WING_STEPS = [200, 245, 300, 365, 440, 530];

  // 4 Mega Snowpark Kickers (zCenter, halfWidth, rampLen, height)
  const KICKERS = [
    { xOff: -12, z: -2160, hw: 11, len: 24, h: 4.8 },
    { xOff:  14, z: -2420, hw: 12, len: 26, h: 5.8 },
    { xOff: -8,  z: -2690, hw: 13, len: 28, h: 6.8 },
    { xOff:  6,  z: -2970, hw: 14, len: 30, h: 7.4 }
  ];

  // Cliff Drops in Glacier zone (drop along Z creating steep natural launch lips)
  const CLIFFS = [
    { xOff: -22, z: -1180, hw: 24, depth: 7.5 },
    { xOff:  28, z: -1490, hw: 26, depth: 8.8 },
    { xOff: -14, z: -1790, hw: 28, depth: 9.5 }
  ];

  function getCenterlineX(z) {
    return Math.sin(z * 0.0021) * 56 + Math.sin(z * 0.00085 + 1.1) * 34;
  }

  function getHeightRaw(x, z) {
    // Base descent slope from summit (z=0 -> ~985m) to valley (z=-4150 -> ~35m)
    const distDown = Math.max(0, -z);
    // Steep summit & couloir, flowing mid-glacier, groomed park, gentle valley runout
    const steepZone = AlpineMath.smoothstep(200, 1200, distDown) * (1 - AlpineMath.smoothstep(2100, 3200, distDown));
    let y = 985 - distDown * 0.228 - Math.max(0, 220 - distDown) * 0.14;
    // Extra vertical drop in steep couloir / glacier section
    y -= AlpineMath.smoothstep(350, 2100, distDown) * 75;
    // Flatten gently in village valley
    y += AlpineMath.smoothstep(3300, 4150, distDown) * 65;

    const cx = getCenterlineX(z);
    const dx = x - cx;
    const absDx = Math.abs(dx);

    // Valley U-shape walls: wide bowl at top, dramatic mountain walls outside playable corridor
    const bowlWidth = 92 + AlpineMath.smoothstep(1800, 3600, distDown) * 45;
    const wallT = Math.max(0, absDx - bowlWidth * 0.55);
    y += Math.pow(wallT / 44, 1.75) * 18.5;

    // Large alpine ridges & bowls (attenuated near snowpark center)
    const parkFlatten = 1.0 - AlpineMath.smoothstep(1950, 2120, distDown) * (1.0 - AlpineMath.smoothstep(3100, 3280, distDown)) * 0.78 * (1.0 - AlpineMath.smoothstep(18, 52, absDx));
    const macroNoise = AlpineMath.fbm2D(x * 0.0055, z * 0.0055, 4) * 26.0 * (0.42 + 0.58 * steepZone) * parkFlatten;
    const ridgeNoise = (AlpineMath.ridged2D(x * 0.011 + 4.3, z * 0.011 - 2.1, 3) - 0.35) * 11.5 * (0.35 + 0.65 * AlpineMath.smoothstep(45, 160, absDx));
    const rollers = Math.sin(z * 0.028 + x * 0.012) * 2.2 * parkFlatten;

    y += macroNoise + ridgeNoise + rollers;

    // Outer mountain peak walls outside 165m
    if (absDx > 155) {
      const outer = (absDx - 155) / 100;
      const spire = AlpineMath.ridged2D(x * 0.014, z * 0.014, 3) * 75;
      y += outer * outer * 62 + spire * Math.min(1.5, outer);
    }

    // Sculpted Snowpark Kickers (smooth ramp up toward -Z, sharp lip, clean landing slope)
    for (let i = 0; i < KICKERS.length; i++) {
      const k = KICKERS[i];
      const kz = z - k.z; // positive uphill of lip, negative downhill
      if (Math.abs(kz) < k.len + 12) {
        const kx = x - (getCenterlineX(k.z) + k.xOff);
        const wx = 1.0 - AlpineMath.smoothstep(k.hw * 0.65, k.hw, Math.abs(kx));
        if (wx > 0.001) {
          if (kz >= 0 && kz <= k.len) {
            // Smooth upward ramp reaching lip at kz=0
            const t = 1.0 - kz / k.len;
            y += Math.pow(t, 1.55) * k.h * wx;
          } else if (kz < 0 && kz > -10) {
            // Crisp lip drop into landing transition
            const dropT = 1.0 - (-kz / 10);
            y += Math.pow(dropT, 2.2) * (k.h * 0.25) * wx;
          }
        }
      }
    }

    // Natural Glacier Cliff Drops (steep downward step creating cliff jump!)
    for (let i = 0; i < CLIFFS.length; i++) {
      const c = CLIFFS[i];
      const cz = z - c.z;
      if (Math.abs(cz) < 26) {
        const kx = x - (getCenterlineX(c.z) + c.xOff);
        const wx = 1.0 - AlpineMath.smoothstep(c.hw * 0.6, c.hw, Math.abs(kx));
        if (wx > 0.001) {
          // Raised cornice shelf just above cz=0, sharp drop below cz=0
          const shelf = AlpineMath.smoothstep(18, 2, cz) * (cz > 0 ? 1 : 0);
          const drop = AlpineMath.smoothstep(2, -12, cz);
          y += (shelf * 2.2 - drop * c.depth) * wx;
        }
      }
    }

    return y;
  }

  function getTerrainSample(x, z) {
    const h = getHeightRaw(x, z);
    const eps = 0.65;
    const hx = getHeightRaw(x + eps, z) - getHeightRaw(x - eps, z);
    const hz = getHeightRaw(x, z + eps) - getHeightRaw(x, z - eps);
    let nx = -hx / (2 * eps);
    let ny = 1.0;
    let nz = -hz / (2 * eps);
    const invLen = 1.0 / Math.hypot(nx, ny, nz);
    nx *= invLen; ny *= invLen; nz *= invLen;

    const distDown = Math.max(0, -z);
    const dx = Math.abs(x - getCenterlineX(z));
    const inParkZ = AlpineMath.smoothstep(1960, 2080, distDown) * (1.0 - AlpineMath.smoothstep(3140, 3260, distDown));
    const pisteMask = inParkZ * (1.0 - AlpineMath.smoothstep(24, 44, dx));

    const inGlacierZ = AlpineMath.smoothstep(860, 1020, distDown) * (1.0 - AlpineMath.smoothstep(1960, 2120, distDown));
    const glacierMask = inGlacierZ * AlpineMath.clamp(0.4 + 0.6 * (1.0 - ny) * 3.0, 0, 1);

    return { height: h, nx, ny, nz, pisteMask, glacierMask };
  }

  function getAltitudeMeters(y) {
    // Map world Y (~985 summit .. ~35 valley) to Mont-Blanc style 3842m .. 1420m
    const t = AlpineMath.clamp((y - 35) / (985 - 35), 0, 1.15);
    return Math.round(1420 + t * (3842 - 1420));
  }

  function buildStripMesh(zMax, zMin) {
    const rows = 51; // 200m / 50 = 4m step
    const coreCols = (CORE_HALF_W * 2) / CORE_STEP + 1; // 83 cols
    const totalCols = coreCols + WING_STEPS.length * 2;
    const xOffsets = new Float32Array(totalCols);

    let ci = 0;
    for (let i = WING_STEPS.length - 1; i >= 0; i--) xOffsets[ci++] = -WING_STEPS[i];
    for (let x = -CORE_HALF_W; x <= CORE_HALF_W; x += CORE_STEP) xOffsets[ci++] = x;
    for (let i = 0; i < WING_STEPS.length; i++) xOffsets[ci++] = WING_STEPS[i];

    // Stride 10: pos(3), norm(3), data(4)
    const verts = new Float32Array(rows * totalCols * 10);
    const indices = new Uint32Array((rows - 1) * (totalCols - 1) * 6);

    let vi = 0;
    for (let r = 0; r < rows; r++) {
      const z = AlpineMath.lerp(zMax, zMin, r / (rows - 1));
      const cx = getCenterlineX(z);
      for (let c = 0; c < totalCols; c++) {
        const wx = cx + xOffsets[c];
        const s = getTerrainSample(wx, z);
        // Curvature AO approximation
        const hAvg = (getHeightRaw(wx - 4, z) + getHeightRaw(wx + 4, z) + getHeightRaw(wx, z - 4) + getHeightRaw(wx, z + 4)) * 0.25;
        const ao = AlpineMath.clamp(1.0 + (s.height - hAvg) * 0.08, 0.55, 1.10);

        verts[vi++] = wx;
        verts[vi++] = s.height;
        verts[vi++] = z;
        verts[vi++] = s.nx;
        verts[vi++] = s.ny;
        verts[vi++] = s.nz;
        verts[vi++] = ao;
        verts[vi++] = s.pisteMask;
        verts[vi++] = s.glacierMask;
        verts[vi++] = 0;
      }
    }

    let ii = 0;
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < totalCols - 1; c++) {
        const a = r * totalCols + c;
        const b = a + 1;
        const d = a + totalCols;
        const e = d + 1;
        indices[ii++] = a; indices[ii++] = b; indices[ii++] = d;
        indices[ii++] = b; indices[ii++] = e; indices[ii++] = d;
      }
    }

    return { vertices: verts, indices, indexCount: indices.length, zMax, zMin };
  }

  function createTerrainBuffers(gl) {
    const strips = [];
    for (let i = 0; i < NUM_STRIPS; i++) {
      const zMax = Z_START - i * STRIP_LEN;
      const zMin = zMax - STRIP_LEN;
      const data = buildStripMesh(zMax, zMin);

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
      gl.bindVertexArray(null);

      strips.push({ vao, indexCount: data.indexCount, zMax, zMin });
    }
    return strips;
  }

  // Build deterministic spatial-bucketed props (trees, rocks, chalets, pylons, flags, slalom gates)
  function buildWorldProps() {
    const rng = AlpineMath.mulberry32(20261214);
    const buckets = Array.from({ length: NUM_STRIPS }, () => ({
      trees: [],
      rocks: [],
      chalets: [],
      pylons: [],
      flags: [],
      gates: [],
      colliders: []
    }));
    const gatesList = [];

    function bucketIdx(z) {
      return AlpineMath.clamp(Math.floor((Z_START - z) / STRIP_LEN), 0, NUM_STRIPS - 1);
    }

    function pushProp(type, x, y, z, scale, yaw, tiltX, tiltZ, variant, colRadius = 0, colH = 0) {
      const bi = bucketIdx(z);
      buckets[bi][type].push(x, y, z, scale, yaw, tiltX, tiltZ, variant);
      if (colRadius > 0) {
        buckets[bi].colliders.push({ x, y, z, r: colRadius, h: colH, type });
      }
    }

    // 1. Snowpark Kicker Marker Flags & Drop Zone Start Markers
    for (const k of KICKERS) {
      const cx = getCenterlineX(k.z) + k.xOff;
      for (const side of [-1, 1]) {
        for (const dz of [0, k.len * 0.55]) {
          const fx = cx + side * (k.hw - 0.5);
          const fz = k.z + dz;
          const fy = getHeightRaw(fx, fz);
          pushProp('flags', fx, fy, fz, 1.15, side > 0 ? 0 : Math.PI, 0, 0, 0.5);
        }
      }
    }
    for (const dzStart of [-54, -438, -998, -2028]) {
      const cx = getCenterlineX(dzStart);
      for (const side of [-1, 1]) {
        const fx = cx + side * 8.5;
        const fy = getHeightRaw(fx, dzStart);
        pushProp('flags', fx, fy, dzStart, 1.25, side > 0 ? 0 : Math.PI, 0, 0, 0.8);
      }
    }

    // 2. 18 Slalom Géant Gates (Course zone z: -1080 to -3920)
    for (let i = 0; i < 18; i++) {
      const t = i / 17;
      const gz = AlpineMath.lerp(-1120, -3900, t);
      const sway = (i % 2 === 0 ? 1 : -1) * (18 + Math.sin(i * 1.4) * 10);
      const gx = getCenterlineX(gz) + sway;
      const s = getTerrainSample(gx, gz);
      const nextCx = getCenterlineX(gz - 20);
      const yaw = Math.atan2(nextCx - getCenterlineX(gz), -20);
      pushProp('gates', gx, s.height, gz, 1.0, yaw, 0, 0, i / 18);
      gatesList.push({ index: i, x: gx, y: s.height, z: gz, width: 5.4, passed: false });
    }

    // 3. Chairlift Pylons parallel to the slope (z: -1650 to -3950)
    for (let pz = -1650; pz >= -3950; pz -= 85) {
      const px = getCenterlineX(pz) + 56;
      const s = getTerrainSample(px, pz);
      pushProp('pylons', px, s.height - 0.2, pz, 1.0, 0, 0, 0, 0.5, 0.9, 10.5);
    }

    // 4. Savoyard Chalets in the Valley Village (z: -3220 to -4140)
    for (let cz = -3250; cz >= -4120; cz -= 95) {
      const cx = getCenterlineX(cz);
      for (const side of [-1, 1]) {
        const offset = 36 + rng() * 32;
        const x = cx + side * offset;
        const z = cz + (rng() - 0.5) * 35;
        const s = getTerrainSample(x, z);
        if (s.ny > 0.84) {
          const scale = 1.05 + rng() * 0.35;
          const yaw = (side > 0 ? -0.4 : 0.4) + (rng() - 0.5) * 0.5;
          pushProp('chalets', x, s.height - 0.35, z, scale, yaw, 0, 0, rng(), 3.4 * scale, 5.2 * scale);
        }
      }
    }

    // 5. Alpine Granite Boulders (~480)
    for (let i = 0; i < 480; i++) {
      const z = -60 - rng() * 4050;
      const cx = getCenterlineX(z);
      const sideBias = rng() < 0.72 ? (rng() < 0.5 ? -1 : 1) * (20 + rng() * 95) : (rng() - 0.5) * 38;
      const x = cx + sideBias;
      // Keep snowpark runway clear
      if (z < -2020 && z > -3180 && Math.abs(x - cx) < 28) continue;
      // Keep slalom gates clear
      let nearGate = false;
      for (let g = 0; g < gatesList.length; g++) {
        if (Math.abs(z - gatesList[g].z) < 16 && Math.abs(x - gatesList[g].x) < 12) { nearGate = true; break; }
      }
      if (nearGate) continue;

      const s = getTerrainSample(x, z);
      if (s.ny < 0.68) continue;
      const scale = 0.85 + rng() * 2.2 + (Math.abs(x - cx) > 65 ? 1.1 : 0);
      const embedDepth = (0.42 + (1.0 - s.ny) * 1.65) * scale;
      pushProp(
        'rocks',
        x, s.height - embedDepth, z,
        scale, rng() * Math.PI * 2, (rng() - 0.5) * 0.25, (rng() - 0.5) * 0.25,
        rng(),
        1.05 * scale, 1.35 * scale
      );
    }

    // 6. Snow-capped Pine Forest (~1,750 trees: sparse alpine flanks from z=-140, dense subalpine below z=-850)
    for (let i = 0; i < 1850; i++) {
      const z = -140 - rng() * 4060;
      const cx = getCenterlineX(z);
      const spread = 165;
      const dx = (rng() * 2 - 1) * spread;
      const x = cx + dx;

      // Upper altitude: keep trees on outer flanks so high summit stays open & alpine
      if (z > -820 && Math.abs(dx) < 26) continue;
      // Clear central snowpark & valley piste corridors, leave exciting freeride glades!
      const inPark = (z < -2000 && z > -3220 && Math.abs(dx) < 34);
      const inValleyCenter = (z <= -3220 && Math.abs(dx) < 22);
      const inSummitClear = (Math.abs(dx) < 14 && rng() < 0.75);
      if (inPark || inValleyCenter || inSummitClear) continue;

      // Keep lift line clear
      if (Math.abs(dx - 56) < 10) continue;

      // Keep slalom gates clear
      let nearGate = false;
      for (let g = 0; g < gatesList.length; g++) {
        if (Math.abs(z - gatesList[g].z) < 18 && Math.abs(x - gatesList[g].x) < 12) { nearGate = true; break; }
      }
      if (nearGate) continue;

      const s = getTerrainSample(x, z);
      if (s.ny < 0.78) continue; // trees don't grow on sheer vertical rock cliffs

      const scale = (z > -820 ? 0.65 + rng() * 0.55 : 0.95 + rng() * 0.95);
      pushProp(
        'trees',
        x, s.height - 0.15, z,
        scale, rng() * Math.PI * 2, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.08,
        rng(),
        0.55 * scale, 6.2 * scale
      );
    }

    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i];
      b.trees = new Float32Array(b.trees);
      b.rocks = new Float32Array(b.rocks);
      b.chalets = new Float32Array(b.chalets);
      b.pylons = new Float32Array(b.pylons);
      b.flags = new Float32Array(b.flags);
      b.gates = new Float32Array(b.gates);
    }

    return { buckets, gatesList };
  }

  return {
    Z_START,
    Z_END,
    STRIP_LEN,
    NUM_STRIPS,
    getCenterlineX,
    getHeightRaw,
    getTerrainSample,
    getAltitudeMeters,
    createTerrainBuffers,
    buildWorldProps
  };
})();
