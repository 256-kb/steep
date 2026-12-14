/* src/terrain.js — Infinite shared CPU/GPU mountain + multi-res follower mesh + cell-streamed props */
const AlpineTerrain = (() => {
  const GRID_N = 181; // 181x181 vertices, 0.22m fine center resolution for 3D snow deformation
  const FINE_HALF = 42; // 42 steps * 0.22m = +/- 9.24m crisp ski zone
  const FINE_STEP = 0.22;
  const CELL_SIZE = 38;

  function centerX(z) {
    return Math.sin(z * 0.0022) * 55.0 + Math.sin(z * 0.0009 + 1.3) * 35.0;
  }

  // Exact match to SHARED_NOISE_GLSL mountainHeight()
  function getHeight(x, z, lodDist = 0) {
    const baseY = 600.0 + z * 0.245;
    const dx = x - centerX(z);
    const absDx = Math.abs(dx);

    const wallT = Math.max(0.0, absDx - 48.0);
    const valleyU = Math.pow(wallT / 42.0, 1.75) * 16.5;

    const macro = AlpineMath.fbm2D(x * 0.006, z * 0.006) * 20.0;
    const rollers = Math.sin(z * 0.026 + x * 0.012) * 2.1 * (1.0 - AlpineMath.smoothstep(45.0, 110.0, absDx));
    const detailAmp = 1.0 - AlpineMath.smoothstep(120.0, 380.0, lodDist);
    const micro = AlpineMath.fbm2D(x * 0.028, z * 0.028) * 1.45 * detailAmp;
    const ridge = (AlpineMath.ridged2D(x * 0.013 + 3.7, z * 0.013 - 1.9) - 0.35) * 38.0 * AlpineMath.smoothstep(55.0, 155.0, absDx);

    return baseY + valleyU + macro + rollers + micro + ridge;
  }

  function getSample(x, z) {
    const h = getHeight(x, z, 0);
    const eps = 0.55;
    const hx = getHeight(x + eps, z, 0) - getHeight(x - eps, z, 0);
    const hz = getHeight(x, z + eps, 0) - getHeight(x, z - eps, 0);
    let nx = -hx / (2.0 * eps);
    let ny = 1.0;
    let nz = -hz / (2.0 * eps);
    const inv = 1.0 / Math.hypot(nx, ny, nz);
    nx *= inv; ny *= inv; nz *= inv;

    const rockSteep = 1.0 - ny;
    const snowMask = AlpineMath.smoothstep(0.28, 0.12, rockSteep);
    const depthVar = 0.72 + 0.28 * (0.5 + 0.5 * AlpineMath.noise2D(x * 0.035, z * 0.035));
    const powderDepth = 0.34 * snowMask * depthVar;

    return { height: h, nx, ny, nz, snowMask, powderDepth };
  }

  function getAltitudeMeters(y) {
    return Math.max(400, Math.round(2600 + y * 1.05));
  }

  // Build single continuous non-uniform follower grid VAO (localXZ vec2)
  function createFollowerGrid(gl) {
    const halfIdx = (GRID_N - 1) / 2; // 90
    const coords = new Float32Array(GRID_N);
    coords[halfIdx] = 0;

    let pos = 0;
    for (let k = 1; k <= halfIdx; k++) {
      let step = FINE_STEP;
      if (k > FINE_HALF) {
        const m = k - FINE_HALF; // 1..48
        step = FINE_STEP + 0.0135 * m * m;
      }
      pos += step;
      coords[halfIdx + k] = pos;
      coords[halfIdx - k] = -pos;
    }

    const verts = new Float32Array(GRID_N * GRID_N * 2);
    let vi = 0;
    for (let r = 0; r < GRID_N; r++) {
      const z = coords[r];
      for (let c = 0; c < GRID_N; c++) {
        verts[vi++] = coords[c];
        verts[vi++] = z;
      }
    }

    const indices = new Uint16Array((GRID_N - 1) * (GRID_N - 1) * 6);
    let ii = 0;
    for (let r = 0; r < GRID_N - 1; r++) {
      for (let c = 0; c < GRID_N - 1; c++) {
        const a = r * GRID_N + c;
        const b = a + 1;
        const d = a + GRID_N;
        const e = d + 1;
        // (+Z) x (+X) = +Y upward
        indices[ii++] = a; indices[ii++] = d; indices[ii++] = b;
        indices[ii++] = b; indices[ii++] = d; indices[ii++] = e;
      }
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);

    return { vao, indexCount: indices.length };
  }

  // Deterministic cell cache for trees, rocks, and chalets along the infinite descent
  const cellCache = new Map();

  function getCellData(cx, cz) {
    const key = `${cx}_${cz}`;
    if (cellCache.has(key)) return cellCache.get(key);

    // Keep cache bounded
    if (cellCache.size > 260) {
      const firstKey = cellCache.keys().next().value;
      cellCache.delete(firstKey);
    }

    const seed = ((cx * 73856093) ^ (cz * 19349663) ^ 987654321) >>> 0;
    const rng = AlpineMath.mulberry32(seed);
    const trees = [];
    const rocks = [];
    const chalets = [];
    const colliders = [];

    const x0 = cx * CELL_SIZE;
    const z0 = cz * CELL_SIZE;

    // Pine trees (natural glades along the valley flanks + sparse scattered conifers)
    const treeTries = 7;
    for (let i = 0; i < treeTries; i++) {
      const x = x0 + rng() * CELL_SIZE;
      const z = z0 + rng() * CELL_SIZE;
      // Clear spawn corridor around (centerX(-20), -20)
      if (Math.abs(z + 20) < 34 && Math.abs(x - centerX(z)) < 18) continue;

      const distCenter = Math.abs(x - centerX(z));
      if (distCenter > 155) continue;
      // More trees on the valley flanks, open powder line near center
      if (distCenter < 20 && rng() < 0.80) continue;

      const s = getSample(x, z);
      if (s.ny < 0.78) continue;

      const scale = 0.85 + rng() * 0.95;
      trees.push(x, s.height - 0.15, z, scale, rng() * Math.PI * 2, 0, 0, rng());
      colliders.push({ x, y: s.height, z, r: 0.55 * scale, h: 6.2 * scale, type: 'tree' });
    }

    // Anchored Granite Boulders
    for (let i = 0; i < 2; i++) {
      const x = x0 + rng() * CELL_SIZE;
      const z = z0 + rng() * CELL_SIZE;
      if (Math.abs(z + 20) < 34 && Math.abs(x - centerX(z)) < 18) continue;
      const distCenter = Math.abs(x - centerX(z));
      if (distCenter < 18 && rng() < 0.75) continue;
      if (distCenter > 170) continue;

      const s = getSample(x, z);
      if (s.ny < 0.68) continue;

      const scale = 0.8 + rng() * 1.9;
      const embed = (0.46 + (1.0 - s.ny) * 1.6) * scale;
      rocks.push(x, s.height - embed, z, scale, rng() * Math.PI * 2, 0, 0, rng());
      colliders.push({ x, y: s.height - embed, z, r: 1.0 * scale, h: 1.4 * scale, type: 'rock' });
    }

    // Occasional quiet Alpine Chalet on flat valley shelves
    if (rng() < 0.10) {
      const x = x0 + (0.25 + rng() * 0.5) * CELL_SIZE;
      const z = z0 + (0.25 + rng() * 0.5) * CELL_SIZE;
      const distCenter = Math.abs(x - centerX(z));
      if (distCenter > 30 && distCenter < 85 && Math.abs(z + 20) > 45) {
        const s = getSample(x, z);
        if (s.ny > 0.88) {
          const scale = 1.0 + rng() * 0.25;
          const yaw = (x > centerX(z) ? -0.45 : 0.45) + (rng() - 0.5) * 0.3;
          chalets.push(x, s.height - 0.35, z, scale, yaw, 0, 0, rng());
          colliders.push({ x, y: s.height, z, r: 3.2 * scale, h: 5.0 * scale, type: 'chalet' });
        }
      }
    }

    const cell = {
      trees: new Float32Array(trees),
      rocks: new Float32Array(rocks),
      chalets: new Float32Array(chalets),
      colliders
    };
    cellCache.set(key, cell);
    return cell;
  }

  function gatherCells(centerXPos, centerZPos, radius) {
    const minCx = Math.floor((centerXPos - radius) / CELL_SIZE);
    const maxCx = Math.floor((centerXPos + radius) / CELL_SIZE);
    const minCz = Math.floor((centerZPos - radius) / CELL_SIZE);
    const maxCz = Math.floor((centerZPos + radius) / CELL_SIZE);
    const list = [];
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        list.push(getCellData(cx, cz));
      }
    }
    return list;
  }

  return {
    FINE_STEP,
    CELL_SIZE,
    centerX,
    getHeight,
    getSample,
    getAltitudeMeters,
    createFollowerGrid,
    gatherCells
  };
})();
