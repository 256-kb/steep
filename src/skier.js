/* src/skier.js — Detailed articulated freeride skier with rich 3D skins, skis, bindings, boots & expressive animations */
const AlpineSkier = (() => {
  // Smooth tapered capsule/cylinder mesh (stride 6: pos3 + norm3)
  function makeLimbMesh(rxBottom, rzBottom, rxTop, rzTop, yBottom, yTop, segs = 10) {
    const verts = [];
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = ca, nz = sa;
      verts.push(ca * rxBottom, yBottom, sa * rzBottom, nx, -0.15, nz);
      verts.push(ca * rxTop, yTop, sa * rzTop, nx, 0.15, nz);
    }

    for (let i = 0; i < segs; i++) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }

    const botCenter = verts.length / 6;
    verts.push(0, yBottom - 0.02, 0, 0, -1, 0);
    const botRingStart = verts.length / 6;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      verts.push(Math.cos(a) * rxBottom, yBottom, Math.sin(a) * rzBottom, 0, -1, 0);
    }
    for (let i = 0; i < segs; i++) {
      indices.push(botCenter, botRingStart + i, botRingStart + i + 1);
    }

    const topCenter = verts.length / 6;
    verts.push(0, yTop + 0.02, 0, 0, 1, 0);
    const topRingStart = verts.length / 6;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      verts.push(Math.cos(a) * rxTop, yTop, Math.sin(a) * rzTop, 0, 1, 0);
    }
    for (let i = 0; i < segs; i++) {
      indices.push(topCenter, topRingStart + i + 1, topRingStart + i);
    }

    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function makeDomeMesh(rx, ry, rz, oy = 0, rings = 8, slices = 12) {
    const verts = [];
    const indices = [];
    for (let r = 0; r <= rings; r++) {
      const v = r / rings;
      const phi = v * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let s = 0; s <= slices; s++) {
        const theta = (s / slices) * Math.PI * 2;
        const ct = Math.cos(theta), st = Math.sin(theta);
        const nx = sp * ct, ny = cp, nz = sp * st;
        verts.push(nx * rx, ny * ry + oy, nz * rz, nx, ny, nz);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < slices; s++) {
        const a = r * (slices + 1) + s;
        const b = a + slices + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function makeBoxMesh(cx, cy, cz, sx, sy, sz) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const faces = [
      { n: [0, 0, 1],  pts: [[-hx,-hy, hz],[ hx,-hy, hz],[ hx, hy, hz],[-hx, hy, hz]] },
      { n: [0, 0,-1],  pts: [[ hx,-hy,-hz],[-hx,-hy,-hz],[-hx, hy,-hz],[ hx, hy,-hz]] },
      { n: [-1, 0, 0], pts: [[-hx,-hy,-hz],[-hx,-hy, hz],[-hx, hy, hz],[-hx, hy,-hz]] },
      { n: [ 1, 0, 0], pts: [[ hx,-hy, hz],[ hx,-hy,-hz],[ hx, hy,-hz],[ hx, hy, hz]] },
      { n: [0, 1, 0],  pts: [[-hx, hy, hz],[ hx, hy, hz],[ hx, hy,-hz],[-hx, hy,-hz]] },
      { n: [0,-1, 0],  pts: [[-hx,-hy,-hz],[ hx,-hy,-hz],[ hx,-hy, hz],[-hx,-hy, hz]] }
    ];
    const verts = [], indices = [];
    for (const f of faces) {
      const b = verts.length / 6;
      for (const p of f.pts) verts.push(p[0] + cx, p[1] + cy, p[2] + cz, f.n[0], f.n[1], f.n[2]);
      indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function mergeMeshes(list) {
    let vLen = 0, iLen = 0;
    for (const m of list) { vLen += m.vertices.length; iLen += m.indices.length; }
    const verts = new Float32Array(vLen);
    const indices = new Uint16Array(iLen);
    let vo = 0, io = 0, vBase = 0;
    for (const m of list) {
      verts.set(m.vertices, vo);
      for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i] + vBase;
      vo += m.vertices.length;
      io += m.indices.length;
      vBase += m.vertices.length / 6;
    }
    return { vertices: verts, indices };
  }

  function translateMesh(m, dx, dy, dz) {
    const out = new Float32Array(m.vertices);
    for (let i = 0; i < out.length; i += 6) {
      out[i] += dx; out[i + 1] += dy; out[i + 2] += dz;
    }
    return { vertices: out, indices: m.indices };
  }

  function rotMeshZ(m, a) {
    const c = Math.cos(a), sn = Math.sin(a), out = new Float32Array(m.vertices);
    for (let i = 0; i < out.length; i += 6) {
      const x = out[i], y = out[i + 1], nx = out[i + 3], ny = out[i + 4];
      out[i] = x * c - y * sn; out[i + 1] = x * sn + y * c;
      out[i + 3] = nx * c - ny * sn; out[i + 4] = nx * sn + ny * c;
    }
    return { vertices: out, indices: m.indices };
  }

  function rotMeshX(m, a) {
    const c = Math.cos(a), sn = Math.sin(a), out = new Float32Array(m.vertices);
    for (let i = 0; i < out.length; i += 6) {
      const y = out[i + 1], z = out[i + 2], ny = out[i + 4], nz = out[i + 5];
      out[i + 1] = y * c - z * sn; out[i + 2] = y * sn + z * c;
      out[i + 4] = ny * c - nz * sn; out[i + 5] = ny * sn + nz * c;
    }
    return { vertices: out, indices: m.indices };
  }

  function makeSkiMesh(shape = 'classic') {
    const profiles = {
      classic: [
        { z:  0.96, y: 0.085, w: 0.044 }, { z:  0.80, y: 0.032, w: 0.062 }, { z:  0.54, y: 0.020, w: 0.065 },
        { z:  0.00, y: 0.018, w: 0.056 }, { z: -0.58, y: 0.020, w: 0.068 }, { z: -0.84, y: 0.046, w: 0.066 },
        { z: -1.06, y: 0.125, w: 0.046 }
      ],
      fat: [
        { z:  1.04, y: 0.145, w: 0.068 }, { z:  0.84, y: 0.052, w: 0.094 }, { z:  0.52, y: 0.024, w: 0.096 },
        { z:  0.00, y: 0.020, w: 0.086 }, { z: -0.56, y: 0.024, w: 0.098 }, { z: -0.86, y: 0.065, w: 0.094 },
        { z: -1.10, y: 0.175, w: 0.066 }
      ],
      race: [
        { z:  0.98, y: 0.042, w: 0.042 }, { z:  0.76, y: 0.022, w: 0.052 }, { z:  0.42, y: 0.020, w: 0.050 },
        { z:  0.00, y: 0.020, w: 0.045 }, { z: -0.54, y: 0.020, w: 0.056 }, { z: -0.92, y: 0.042, w: 0.052 },
        { z: -1.18, y: 0.105, w: 0.028 }
      ],
      winged: [
        { z:  1.00, y: 0.100, w: 0.052 }, { z:  0.76, y: 0.028, w: 0.075 }, { z:  0.40, y: 0.022, w: 0.070 },
        { z:  0.00, y: 0.020, w: 0.062 }, { z: -0.58, y: 0.022, w: 0.082 }, { z: -0.90, y: 0.062, w: 0.072 },
        { z: -1.14, y: 0.160, w: 0.036 }
      ],
      plasma: [
        { z:  1.06, y: 0.130, w: 0.048 }, { z:  0.80, y: 0.036, w: 0.078 }, { z:  0.40, y: 0.022, w: 0.072 },
        { z:  0.00, y: 0.020, w: 0.066 }, { z: -0.60, y: 0.022, w: 0.084 }, { z: -0.92, y: 0.068, w: 0.070 },
        { z: -1.20, y: 0.180, w: 0.032 }
      ]
    };
    const segs = profiles[shape] || profiles.classic;
    const verts = [], indices = [];
    const th = shape === 'fat' ? 0.026 : 0.022;
    for (let i = 0; i < segs.length - 1; i++) {
      const a = segs[i], b = segs[i + 1];
      const faces = [
        { n: [0, 1, 0], pts: [[-a.w, a.y, a.z], [a.w, a.y, a.z], [b.w, b.y, b.z], [-b.w, b.y, b.z]] },
        { n: [0,-1, 0], pts: [[-b.w, b.y - th, b.z], [b.w, b.y - th, b.z], [a.w, a.y - th, a.z], [-a.w, a.y - th, a.z]] },
        { n: [-1, 0, 0], pts: [[-b.w, b.y - th, b.z], [-a.w, a.y - th, a.z], [-a.w, a.y, a.z], [-b.w, b.y, b.z]] },
        { n: [ 1, 0, 0], pts: [[a.w, a.y - th, a.z], [b.w, b.y - th, b.z], [b.w, b.y, b.z], [a.w, a.y, a.z]] }
      ];
      for (const f of faces) {
        const base = verts.length / 6;
        for (const pt of f.pts) verts.push(pt[0], pt[1], pt[2], f.n[0], f.n[1], f.n[2]);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function makeSkiAccentMesh(shape) {
    // Detailed 3D alpine binding (mounting plate + front toe piece + rear heel piece + side rail trim)
    const baseBinding = [
      makeBoxMesh(0, 0.029, 0.0,  0.088, 0.016, 0.42),  // binding riser plate
      makeBoxMesh(0, 0.045, -0.17, 0.076, 0.032, 0.09), // front toe jaw
      makeBoxMesh(0, 0.052,  0.17, 0.072, 0.044, 0.11), // rear heel tower
      makeBoxMesh(-0.048, 0.034, 0.12, 0.010, 0.014, 0.12), // left ski brake arm
      makeBoxMesh( 0.048, 0.034, 0.12, 0.010, 0.014, 0.12)  // right ski brake arm
    ];
    if (shape === 'fat') {
      return mergeMeshes([
        ...baseBinding,
        makeBoxMesh(0, 0.032, 0.0, 0.145, 0.018, 0.44),
        makeBoxMesh(0, 0.034, -0.74, 0.165, 0.014, 0.16),
        makeBoxMesh(0, 0.034,  0.72, 0.155, 0.014, 0.14)
      ]);
    }
    if (shape === 'race') {
      return mergeMeshes([
        ...baseBinding,
        makeBoxMesh(0, 0.034, 0.02, 0.074, 0.026, 0.62),
        makeBoxMesh(0, 0.028, -0.84, 0.088, 0.012, 0.22),
        makeBoxMesh(-0.042, 0.026, -0.10, 0.010, 0.010, 1.35),
        makeBoxMesh( 0.042, 0.026, -0.10, 0.010, 0.010, 1.35)
      ]);
    }
    if (shape === 'winged') {
      return mergeMeshes([
        ...baseBinding,
        makeBoxMesh(0, 0.036, 0, 0.10, 0.024, 0.50),
        rotMeshZ(makeBoxMesh(-0.09, 0.058, 0.52, 0.016, 0.10, 0.42), 0.48),
        rotMeshZ(makeBoxMesh( 0.09, 0.058, 0.52, 0.016, 0.10, 0.42), -0.48),
        rotMeshZ(makeBoxMesh(-0.07, 0.044, -0.66, 0.014, 0.065, 0.28), 0.35),
        rotMeshZ(makeBoxMesh( 0.07, 0.044, -0.66, 0.014, 0.065, 0.28), -0.35)
      ]);
    }
    if (shape === 'plasma') {
      return mergeMeshes([
        ...baseBinding,
        makeBoxMesh(-0.074, 0.036, -0.05, 0.018, 0.024, 1.54),
        makeBoxMesh( 0.074, 0.036, -0.05, 0.018, 0.024, 1.54),
        makeBoxMesh(0, 0.046, 0.60, 0.125, 0.056, 0.26),
        makeBoxMesh(0, 0.040, -0.78, 0.105, 0.028, 0.24)
      ]);
    }
    return mergeMeshes([
      ...baseBinding,
      makeBoxMesh(0, 0.026, -0.70, 0.096, 0.010, 0.14)
    ]);
  }

  function makeBoardMesh(shape = 'twin') {
    const profiles = {
      twin: [
        { z:  0.84, y: 0.115, w: 0.115 }, { z:  0.68, y: 0.036, w: 0.155 }, { z:  0.42, y: 0.020, w: 0.148 },
        { z:  0.00, y: 0.018, w: 0.132 }, { z: -0.42, y: 0.020, w: 0.148 }, { z: -0.68, y: 0.036, w: 0.155 },
        { z: -0.84, y: 0.115, w: 0.115 }
      ],
      swallow: [
        { z:  0.80, y: 0.085, w: 0.125 }, { z:  0.62, y: 0.030, w: 0.158 }, { z:  0.34, y: 0.020, w: 0.154 },
        { z:  0.00, y: 0.018, w: 0.146 }, { z: -0.44, y: 0.022, w: 0.168 }, { z: -0.74, y: 0.056, w: 0.174 },
        { z: -0.94, y: 0.155, w: 0.118 }
      ],
      carve: [
        { z:  0.86, y: 0.045, w: 0.126 }, { z:  0.66, y: 0.022, w: 0.136 }, { z:  0.36, y: 0.020, w: 0.128 },
        { z:  0.00, y: 0.018, w: 0.116 }, { z: -0.42, y: 0.020, w: 0.132 }, { z: -0.74, y: 0.038, w: 0.136 },
        { z: -0.94, y: 0.105, w: 0.086 }
      ],
      winged: [
        { z:  0.86, y: 0.110, w: 0.118 }, { z:  0.66, y: 0.034, w: 0.162 }, { z:  0.36, y: 0.020, w: 0.150 },
        { z:  0.00, y: 0.018, w: 0.136 }, { z: -0.40, y: 0.020, w: 0.156 }, { z: -0.72, y: 0.048, w: 0.160 },
        { z: -0.92, y: 0.140, w: 0.104 }
      ],
      plasma: [
        { z:  0.88, y: 0.125, w: 0.110 }, { z:  0.66, y: 0.038, w: 0.160 }, { z:  0.36, y: 0.020, w: 0.148 },
        { z:  0.00, y: 0.018, w: 0.136 }, { z: -0.42, y: 0.020, w: 0.154 }, { z: -0.74, y: 0.052, w: 0.158 },
        { z: -0.94, y: 0.150, w: 0.095 }
      ]
    };
    const segs = profiles[shape] || profiles.twin;
    const verts = [], indices = [];
    const th = 0.022;
    for (let i = 0; i < segs.length - 1; i++) {
      const a = segs[i], b = segs[i + 1];
      const faces = [
        { n: [0, 1, 0], pts: [[-a.w, a.y, a.z], [a.w, a.y, a.z], [b.w, b.y, b.z], [-b.w, b.y, b.z]] },
        { n: [0,-1, 0], pts: [[-b.w, b.y - th, b.z], [b.w, b.y - th, b.z], [a.w, a.y - th, a.z], [-a.w, a.y - th, a.z]] },
        { n: [-1, 0, 0], pts: [[-b.w, b.y - th, b.z], [-a.w, a.y - th, a.z], [-a.w, a.y, a.z], [-b.w, b.y, b.z]] },
        { n: [ 1, 0, 0], pts: [[a.w, a.y - th, a.z], [b.w, b.y - th, b.z], [b.w, b.y, b.z], [a.w, a.y, a.z]] }
      ];
      for (const f of faces) {
        const base = verts.length / 6;
        for (const pt of f.pts) verts.push(pt[0], pt[1], pt[2], f.n[0], f.n[1], f.n[2]);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function makeBoardAccentMesh(shape) {
    // Dual angled snowboard bindings (baseplates + ankle straps + highbacks)
    const bindings = [
      makeBoxMesh(0, 0.032, -0.25, 0.25, 0.020, 0.13), // front binding base
      makeBoxMesh(-0.11, 0.105, -0.25, 0.026, 0.145, 0.11), // front highback
      makeBoxMesh(0.01, 0.085, -0.25, 0.18, 0.030, 0.055), // front strap
      makeBoxMesh(0, 0.032,  0.25, 0.25, 0.020, 0.13), // rear binding base
      makeBoxMesh(-0.11, 0.105,  0.25, 0.026, 0.145, 0.11), // rear highback
      makeBoxMesh(0.01, 0.085,  0.25, 0.18, 0.030, 0.055)  // rear strap
    ];
    if (shape === 'swallow') {
      return mergeMeshes([
        ...bindings,
        makeBoxMesh(0, 0.034, -0.58, 0.24, 0.012, 0.20),
        makeBoxMesh(-0.085, 0.042, 0.72, 0.06, 0.022, 0.22), // swallowtail left prong
        makeBoxMesh( 0.085, 0.042, 0.72, 0.06, 0.022, 0.22)  // swallowtail right prong
      ]);
    }
    if (shape === 'carve') {
      return mergeMeshes([
        ...bindings,
        makeBoxMesh(0, 0.028, -0.05, 0.065, 0.014, 1.42), // carbon spine
        makeBoxMesh(-0.125, 0.026, -0.05, 0.012, 0.012, 1.32),
        makeBoxMesh( 0.125, 0.026, -0.05, 0.012, 0.012, 1.32)
      ]);
    }
    if (shape === 'winged') {
      return mergeMeshes([
        ...bindings,
        rotMeshZ(makeBoxMesh(-0.165, 0.055, 0.44, 0.018, 0.105, 0.42), 0.48),
        rotMeshZ(makeBoxMesh( 0.165, 0.055, 0.44, 0.018, 0.105, 0.42), -0.48),
        makeBoxMesh(0, 0.032, -0.58, 0.18, 0.018, 0.22)
      ]);
    }
    if (shape === 'plasma') {
      return mergeMeshes([
        ...bindings,
        makeBoxMesh(-0.145, 0.034, -0.02, 0.020, 0.024, 1.36),
        makeBoxMesh( 0.145, 0.034, -0.02, 0.020, 0.024, 1.36),
        makeBoxMesh(0, 0.040, -0.64, 0.16, 0.030, 0.20),
        makeBoxMesh(0, 0.040,  0.60, 0.16, 0.030, 0.20)
      ]);
    }
    return mergeMeshes([
      ...bindings,
      makeBoxMesh(0, 0.026, -0.56, 0.21, 0.010, 0.16),
      makeBoxMesh(0, 0.026,  0.56, 0.21, 0.010, 0.16)
    ]);
  }

  function makePoleMesh() {
    return mergeMeshes([
      makeLimbMesh(0.010, 0.010, 0.012, 0.012, -1.04, 0.06, 6), // shaft
      makeLimbMesh(0.020, 0.022, 0.022, 0.024, -0.04, 0.12, 6), // ergonomic grip
      makeLimbMesh(0.052, 0.052, 0.046, 0.046, -0.94, -0.92, 8) // powder snow basket
    ]);
  }

  function makeBootShinMesh() {
    return mergeMeshes([
      makeLimbMesh(0.066, 0.076, 0.074, 0.082, -0.34, 0.02, 10), // lower leg + cuff
      makeBoxMesh(0, -0.365, -0.055, 0.118, 0.105, 0.255),       // rigid ski boot shell
      makeBoxMesh(0, -0.26,  -0.075, 0.095, 0.032, 0.035),       // upper boot buckle
      makeBoxMesh(0, -0.32,  -0.085, 0.098, 0.028, 0.035)        // lower boot buckle
    ]);
  }

  function createNode(name, mesh, color, spec) {
    return {
      name, mesh, color, spec,
      vao: null, indexCount: 0, hidden: false, goProHide: false,
      localPos: [0, 0, 0],
      localRot: [0, 0, 0],
      worldMatrix: AlpineMath.mat4Create(),
      children: []
    };
  }

  function buildHierarchy(gl) {
    const jacketCol  = [0.84, 0.34, 0.22];
    const trimCol    = [0.16, 0.20, 0.26];
    const pantsCol   = [0.14, 0.17, 0.22];
    const packCol    = [0.22, 0.25, 0.30];
    const helmetCol  = [0.92, 0.94, 0.97];
    const goggleCol  = [0.16, 0.24, 0.32];
    const gloveCol   = [0.15, 0.16, 0.19];
    const bootCol    = [0.84, 0.87, 0.92];
    const skiCol     = [0.88, 0.34, 0.20];
    const poleCol    = [0.76, 0.80, 0.85];
    const lampCol    = [0.95, 0.96, 0.98];

    const root     = createNode('pelvis',    mergeMeshes([
      makeLimbMesh(0.18, 0.13, 0.19, 0.13, -0.09, 0.11),
      makeBoxMesh(0, 0.08, 0, 0.39, 0.045, 0.28) // alpine waist belt
    ]), pantsCol, 0.14);
    const torso    = createNode('torso',     makeLimbMesh(0.18, 0.12, 0.215, 0.135, 0.0, 0.50), jacketCol, 0.18);
    const collar   = createNode('collar',    mergeMeshes([
      makeLimbMesh(0.215, 0.135, 0.15, 0.11, 0.41, 0.54),
      makeBoxMesh(0, 0.25, -0.132, 0.032, 0.44, 0.018), // front jacket zip storm-flap
      makeBoxMesh(-0.11, 0.33, -0.125, 0.075, 0.065, 0.018), // chest pocket
      makeBoxMesh( 0.11, 0.33, -0.125, 0.075, 0.065, 0.018)
    ]), trimCol, 0.20);
    const backpack = createNode('backpack',  mergeMeshes([
      makeDomeMesh(0.15, 0.21, 0.10, 0.28),
      makeBoxMesh(0, 0.36, 0.09, 0.22, 0.04, 0.04), // top compression strap
      makeBoxMesh(0, 0.18, 0.09, 0.24, 0.04, 0.04)  // lower compression strap
    ]), packCol, 0.16);
    const head     = createNode('head',      mergeMeshes([
      makeDomeMesh(0.138, 0.148, 0.148, 0.13),
      makeBoxMesh(0, 0.18, -0.125, 0.17, 0.022, 0.065) // subtle helmet visor lip
    ]), helmetCol, 0.55);
    const goggles  = createNode('goggles',   mergeMeshes([
      makeDomeMesh(0.118, 0.056, 0.062, 0.135),
      makeBoxMesh(0, 0.135, 0.08, 0.275, 0.038, 0.14) // wrap-around goggle strap
    ]), goggleCol, 0.95);
    const headlamp = createNode('headlamp',  mergeMeshes([
      makeBoxMesh(0, 0.205, -0.142, 0.072, 0.044, 0.040), // headlamp housing
      makeDomeMesh(0.022, 0.022, 0.016, 0.205, 6, 8)
    ]), lampCol, 0.90);

    const lUpperArm = createNode('lUpperArm', makeLimbMesh(0.062, 0.062, 0.074, 0.074, -0.27, 0.02), jacketCol, 0.16);
    const lForearm  = createNode('lForearm',  makeLimbMesh(0.048, 0.048, 0.058, 0.058, -0.25, 0.02), gloveCol, 0.24);
    const lPole     = createNode('lPole',     makePoleMesh(), poleCol, 0.80);

    const rUpperArm = createNode('rUpperArm', makeLimbMesh(0.062, 0.062, 0.074, 0.074, -0.27, 0.02), jacketCol, 0.16);
    const rForearm  = createNode('rForearm',  makeLimbMesh(0.048, 0.048, 0.058, 0.058, -0.25, 0.02), gloveCol, 0.24);
    const rPole     = createNode('rPole',     makePoleMesh(), poleCol, 0.80);

    const lThigh = createNode('lThigh', makeLimbMesh(0.076, 0.082, 0.092, 0.096, -0.39, 0.02), pantsCol, 0.14);
    const lShin  = createNode('lShin',  makeBootShinMesh(), bootCol, 0.46);
    const lSki   = createNode('lSki',   makeSkiMesh(), skiCol, 0.65);

    const rThigh = createNode('rThigh', makeLimbMesh(0.076, 0.082, 0.092, 0.096, -0.39, 0.02), pantsCol, 0.14);
    const rShin  = createNode('rShin',  makeBootShinMesh(), bootCol, 0.46);
    const rSki   = createNode('rSki',   makeSkiMesh(), skiCol, 0.65);

    root.children.push(torso, lThigh, rThigh);
    torso.localPos = [0, 0.09, 0];
    torso.children.push(collar, backpack, head, lUpperArm, rUpperArm);

    backpack.localPos = [0, 0, 0.11];
    head.localPos = [0, 0.54, -0.01];
    goggles.localPos = [0, 0, -0.105];
    head.children.push(goggles, headlamp);

    lUpperArm.localPos = [-0.23, 0.45, 0];
    lUpperArm.children.push(lForearm);
    lForearm.localPos = [0, -0.26, 0];
    lForearm.children.push(lPole);
    lPole.localPos = [0, -0.22, -0.03];

    rUpperArm.localPos = [0.23, 0.45, 0];
    rUpperArm.children.push(rForearm);
    rForearm.localPos = [0, -0.26, 0];
    rForearm.children.push(rPole);
    rPole.localPos = [0, -0.22, -0.03];

    lThigh.localPos = [-0.14, -0.04, 0];
    lThigh.children.push(lShin);
    lShin.localPos = [0, -0.38, 0];
    lShin.children.push(lSki);
    lSki.localPos = [0, -0.40, -0.03];

    rThigh.localPos = [0.14, -0.04, 0];
    rThigh.children.push(rShin);
    rShin.localPos = [0, -0.38, 0];
    rShin.children.push(rSki);
    rSki.localPos = [0, -0.40, -0.03];

    const lSkiAcc = createNode('lSkiAcc', makeSkiAccentMesh('classic'), trimCol, 0.78);
    const rSkiAcc = createNode('rSkiAcc', makeSkiAccentMesh('classic'), trimCol, 0.78);
    lSki.children.push(lSkiAcc);
    rSki.children.push(rSkiAcc);

    const board = createNode('board', makeBoardMesh('twin'), [0.16, 0.21, 0.28], 0.70);
    const boardAcc = createNode('boardAcc', makeBoardAccentMesh('twin'), [0.90, 0.36, 0.20], 0.80);
    board.hidden = true;
    boardAcc.hidden = true;
    board.children.push(boardAcc);
    root.children.push(board);

    // Rich 3D Character Accessories (toggled per character skin)
    // 1. Explorateur (knitted beanie cuff + pom-pom + expedition pack with rolled mat & ice-axe)
    const accPom = createNode('accPom', mergeMeshes([
      makeDomeMesh(0.058, 0.058, 0.058, 0.295, 6, 8),
      makeLimbMesh(0.148, 0.155, 0.146, 0.152, 0.15, 0.20, 12) // beanie folded cuff
    ]), [0.94, 0.96, 0.99], 0.14);
    const accRoll = createNode('accRoll', mergeMeshes([
      makeBoxMesh(0, 0.27, 0.19, 0.34, 0.40, 0.18),
      translateMesh(rotMeshZ(makeLimbMesh(0.075, 0.075, 0.075, 0.075, -0.23, 0.23, 8), Math.PI * 0.5), 0, 0.50, 0.20), // top sleeping roll
      rotMeshZ(makeBoxMesh(0.02, 0.26, 0.30, 0.028, 0.66, 0.022), 0.48), // ice-axe shaft
      rotMeshZ(makeBoxMesh(-0.15, 0.52, 0.30, 0.19, 0.032, 0.026), 0.48) // ice-axe pick
    ]), [0.78, 0.56, 0.26], 0.18);
    accRoll.localPos = [0, 0.02, 0.02];

    // 2. Pilote (aero dorsal helmet fin + chin guard + twin thruster jetpack with angled wings)
    const accPilotHead = createNode('accPilotHead', mergeMeshes([
      makeBoxMesh(0, 0.24, 0.02, 0.032, 0.12, 0.25),
      makeBoxMesh(0, 0.07, -0.125, 0.18, 0.055, 0.07) // aero chin-bar
    ]), [0.95, 0.50, 0.14], 0.72);
    const accPilotPack = createNode('accPilotPack', mergeMeshes([
      makeBoxMesh(0, 0.28, 0.17, 0.28, 0.36, 0.13),
      makeLimbMesh(0.048, 0.048, 0.062, 0.062, 0.02, 0.22, 8),
      translateMesh(makeLimbMesh(0.048, 0.048, 0.062, 0.062, 0.02, 0.22, 8), -0.095, 0.04, 0.21), // left thruster
      translateMesh(makeLimbMesh(0.048, 0.048, 0.062, 0.062, 0.02, 0.22, 8),  0.095, 0.04, 0.21), // right thruster
      rotMeshZ(makeBoxMesh(-0.25, 0.31, 0.20, 0.28, 0.028, 0.24), 0.32),
      rotMeshZ(makeBoxMesh( 0.25, 0.31, 0.20, 0.28, 0.028, 0.24), -0.32)
    ]), [0.20, 0.23, 0.28], 0.68);

    // 3. Ronin Samouraï (kabuto helmet brim + neck guard + gold kuwagata crest + layered pauldrons + twin katanas with tsuba guards)
    const accKabuto = createNode('accKabuto', mergeMeshes([
      makeBoxMesh(0, 0.11, 0.04, 0.34, 0.045, 0.31),
      makeBoxMesh(0, 0.05, 0.14, 0.28, 0.09, 0.045), // shikoro neck guard
      rotMeshZ(makeBoxMesh(-0.10, 0.28, -0.11, 0.032, 0.22, 0.025), 0.54),
      rotMeshZ(makeBoxMesh( 0.10, 0.28, -0.11, 0.032, 0.22, 0.025), -0.54),
      makeDomeMesh(0.035, 0.035, 0.025, 0.20, 6, 8) // central crest emblem
    ]), [0.94, 0.76, 0.24], 0.92);
    const accKatanas = createNode('accKatanas', mergeMeshes([
      rotMeshZ(makeBoxMesh(0, 0.28, 0.18, 0.035, 1.02, 0.024), 0.58),
      rotMeshZ(makeBoxMesh(0, 0.28, 0.21, 0.035, 1.02, 0.024), -0.58),
      rotMeshZ(makeBoxMesh(-0.24, 0.53, 0.18, 0.095, 0.022, 0.065), 0.58), // left tsuba guard
      rotMeshZ(makeBoxMesh( 0.24, 0.53, 0.21, 0.095, 0.022, 0.065), -0.58), // right tsuba guard
      makeBoxMesh(-0.27, 0.42, 0, 0.15, 0.13, 0.24), // lamellar pauldrons
      makeBoxMesh( 0.27, 0.42, 0, 0.15, 0.13, 0.24),
      makeBoxMesh(-0.28, 0.34, 0, 0.14, 0.06, 0.22),
      makeBoxMesh( 0.28, 0.34, 0, 0.14, 0.06, 0.22)
    ]), [0.16, 0.17, 0.20], 0.80);

    // 4. Cosmonaute (EVA helmet + neck ring + gold curved visor + PLSS pack with twin O2 tanks, antenna & chest unit)
    const accAstroHead = createNode('accAstroHead', mergeMeshes([
      makeDomeMesh(0.168, 0.168, 0.168, 0.14, 8, 12),
      makeLimbMesh(0.155, 0.155, 0.148, 0.148, 0.0, 0.045, 12) // metal neck ring
    ]), [0.95, 0.97, 1.0], 0.78);
    const accAstroVisor = createNode('accAstroVisor', makeDomeMesh(0.138, 0.098, 0.088, 0.145, 8, 10), [0.96, 0.74, 0.20], 1.0);
    accAstroVisor.localPos = [0, 0, -0.105];
    const accAstroPack = createNode('accAstroPack', mergeMeshes([
      makeBoxMesh(0, 0.28, 0.20, 0.38, 0.48, 0.22),
      translateMesh(makeLimbMesh(0.062, 0.062, 0.062, 0.062, 0.08, 0.46, 8), -0.11, 0, 0.30), // O2 tank L
      translateMesh(makeLimbMesh(0.062, 0.062, 0.062, 0.062, 0.08, 0.46, 8),  0.11, 0, 0.30), // O2 tank R
      makeBoxMesh(0.15, 0.64, 0.24, 0.022, 0.30, 0.022), // comms antenna
      makeBoxMesh(0, 0.30, -0.155, 0.22, 0.16, 0.075)    // chest control module
    ]), [0.92, 0.94, 0.98], 0.58);

    // 5. Roi des Sommets (5-point sculpted crown + golden pauldrons + dynamically animated flowing crimson cape)
    const accCrown = createNode('accCrown', mergeMeshes([
      makeLimbMesh(0.142, 0.142, 0.150, 0.150, 0.21, 0.27, 10),
      makeBoxMesh(-0.10, 0.315, -0.10, 0.04, 0.105, 0.04),
      makeBoxMesh( 0.10, 0.315, -0.10, 0.04, 0.105, 0.04),
      makeBoxMesh( 0.00, 0.340, -0.115, 0.048, 0.145, 0.048),
      makeBoxMesh(-0.10, 0.305,  0.10, 0.04, 0.085, 0.04),
      makeBoxMesh( 0.10, 0.305,  0.10, 0.04, 0.085, 0.04)
    ]), [0.96, 0.78, 0.22], 0.98);
    // Cape pivots from upper shoulders (0, 0.46, 0.13) so we can animate its billow in wind/speed!
    const accCape = createNode('accCape', mergeMeshes([
      rotMeshX(makeBoxMesh(0, -0.40, 0.10, 0.48, 0.84, 0.032), 0.18),
      makeBoxMesh(-0.25, 0.0, -0.13, 0.15, 0.10, 0.22),
      makeBoxMesh( 0.25, 0.0, -0.13, 0.15, 0.10, 0.22)
    ]), [0.68, 0.10, 0.16], 0.26);
    accCape.localPos = [0, 0.45, 0.13];

    for (const n of [accPom, accPilotHead, accKabuto, accAstroHead, accAstroVisor, accCrown]) {
      n.hidden = true; n.goProHide = true; head.children.push(n);
    }
    for (const n of [accRoll, accPilotPack, accKatanas, accAstroPack, accCape]) {
      n.hidden = true; n.goProHide = true; torso.children.push(n);
    }
    for (const n of [head, goggles, headlamp, torso, collar, backpack]) n.goProHide = true;

    const allNodes = [];
    function upload(node) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, node.mesh.vertices, gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, node.mesh.indices, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindVertexArray(null);
      node.vao = vao;
      node.indexCount = node.mesh.indices.length;
      allNodes.push(node);
      for (const ch of node.children) upload(ch);
    }
    upload(root);

    function uploadMesh(mesh) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindVertexArray(null);
      return { vao, indexCount: mesh.indices.length };
    }

    const skiMeshes = {};
    const skiAccMeshes = {};
    for (const sh of ['classic', 'fat', 'race', 'winged', 'plasma']) {
      skiMeshes[sh] = uploadMesh(makeSkiMesh(sh));
      skiAccMeshes[sh] = uploadMesh(makeSkiAccentMesh(sh));
    }
    const boardMeshes = {};
    const boardAccMeshes = {};
    for (const sh of ['twin', 'swallow', 'carve', 'winged', 'plasma']) {
      boardMeshes[sh] = uploadMesh(makeBoardMesh(sh));
      boardAccMeshes[sh] = uploadMesh(makeBoardAccentMesh(sh));
    }

    const tempMat = AlpineMath.mat4Create();
    const baseMat = AlpineMath.mat4Create();
    const anim = {
      knee: 0.36, lean: -0.22, twist: 0, edge: 0, tumble: 0,
      airStyle: 0, grindBlend: 0, capeFlap: 0, idleTime: 0,
      lArmX: 0.30, rArmX: 0.30, lArmZ: -0.34, rArmZ: 0.34, lFore: 0.84, rFore: 0.84
    };
    let skiVisualScale = 1.0;
    let isBoard = false;

    function updatePose(state, dt) {
      anim.idleTime += dt;
      const spd = state.speedKmh || 0;
      const isIdle = state.grounded && spd < 2.2 && !state.tuck && !state.grinding && !(state.chargeJump > 0);
      const breath = Math.sin(anim.idleTime * 2.3) * 0.032;

      const airSpin = !state.grounded && (Math.abs(state.airYawVel || 0) > 1.0 || Math.abs(state.airPitchVel || 0) > 1.0 || (state.airTime || 0) > 0.32);
      const targetAirStyle = !state.grounded ? (airSpin ? 1.0 : Math.min(0.65, (state.airTime || 0) * 1.1)) : 0;
      const targetGrind = state.grinding ? 1.0 : 0.0;

      const targetKnee = state.grinding
        ? 0.66
        : state.grounded
          ? (state.tuck ? 0.86 : (state.chargeJump > 0 ? 0.74 + state.chargeJump * 0.28 : (isBoard ? 0.42 : 0.32) + state.compression * 0.52 + state.snowSink * 0.8 + (isIdle ? breath * 0.8 : 0)))
          : (0.58 + targetAirStyle * 0.38);

      const targetLean = state.grinding
        ? -0.24
        : state.grounded
          ? (state.tuck ? (isBoard ? -0.58 : -0.82) : (state.chargeJump > 0 ? -0.44 - state.chargeJump * 0.16 : (state.brake > 0.2 ? 0.16 : -0.20 - state.carveAbs * 0.14)))
          : (-0.26 - targetAirStyle * 0.20);

      anim.knee       = AlpineMath.damp(anim.knee, targetKnee, 14, dt);
      anim.lean       = AlpineMath.damp(anim.lean, targetLean, 12, dt);
      anim.twist      = AlpineMath.damp(anim.twist, -state.steer * 0.25 + (state.fakie ? 0.28 : 0), 12, dt);
      anim.edge       = AlpineMath.damp(anim.edge, state.carveTilt, 14, dt);
      anim.tumble     = AlpineMath.damp(anim.tumble, state.tumbling > 0 ? 1.25 : 0, 10, dt);
      anim.airStyle   = AlpineMath.damp(anim.airStyle, targetAirStyle, 9, dt);
      anim.grindBlend = AlpineMath.damp(anim.grindBlend, targetGrind, 14, dt);

      const pelvisY = 0.84 - anim.knee * 0.24 - state.snowSink * 0.65 - (state.tumbling > 0 ? 0.48 : 0) + (isIdle ? breath * 0.35 : 0);
      root.localPos = [0, pelvisY, 0];
      const fAng = (state.fakieAngle || 0) + (state.grinding ? (state.grindYaw || 1.38) : 0);
      const fCos = Math.cos(fAng);
      const grindSway = anim.grindBlend * Math.sin(anim.idleTime * 9.5) * 0.08;
      const idleLook = isIdle ? Math.sin(anim.idleTime * 0.75) * 0.26 : 0;

      if (isBoard) {
        // Sideways snowboard stance (~74° across the board, nose pointing -Z)
        const stanceYaw = 1.28;
        const boardYaw = fAng + (state.brake > 0.2 ? state.brakeYaw : 0);
        root.localRot = [
          state.tumbling > 0 ? anim.tumble : 0,
          boardYaw + stanceYaw,
          state.tumbling > 0 ? 0.55 : (-anim.edge * 0.14)
        ];
        // Counter-rotate board so nose points straight along travel direction, carving edge with anim.edge
        board.localPos = [0, -(pelvisY - 0.02 + state.snowSink * 0.65), 0];
        board.localRot = [0, -stanceYaw, -anim.edge * 0.58 * fCos];

        // Wide athletic snowboard stance (legs angled outward onto front & rear bindings)
        const thighFlex = anim.knee * 0.80;
        const shinFlex  = -anim.knee * 1.48;
        lThigh.localRot = [thighFlex,  0.14, -0.24];
        rThigh.localRot = [thighFlex, -0.14,  0.24];
        lShin.localRot  = [shinFlex, 0,  0.22];
        rShin.localRot  = [shinFlex, 0, -0.22];

        // Torso leans onto toe/heel edge; head looks downhill over front shoulder
        torso.localRot = [anim.lean * 0.65 + anim.edge * 0.42 * fCos, -0.32 + anim.twist * 0.7, -grindSway * 1.1];
        head.localRot  = [-anim.lean * 0.40, -0.92 + (state.fakie ? 1.55 : 0) + idleLook, 0];

        // Snowboard balance arms (no poles: wide balance, low tuck, Indy grab reach in air)
        let tLArmX = 0.16, tRArmX = 0.16, tLArmZ = -0.82, tRArmZ = 0.74, tLFore = 0.35, tRFore = 0.35;
        if (state.grinding) {
          const bal = Math.sin(anim.idleTime * 8.5) * 0.16;
          tLArmZ = -1.26 + bal; tRArmZ = 1.26 + bal; tLFore = 0.18; tRFore = 0.18;
        } else if (state.tuck && state.grounded) {
          tLArmX = 0.55; tRArmX = 0.55; tLArmZ = -0.32; tRArmZ = 0.32; tLFore = 0.95; tRFore = 0.95;
        } else if (!state.grounded) {
          // Stylish Indy / Method grab feel in mid-air
          tLArmX = 0.65 + anim.airStyle * 0.55; tRArmX = -0.18;
          tLArmZ = -0.35; tRArmZ = 1.15 + anim.airStyle * 0.25;
          tLFore = 0.65; tRFore = 0.22;
        } else {
          const sway = Math.sin((state.runTime || anim.idleTime) * 3.4) * 0.08;
          tLArmZ = -0.78 - state.carveAbs * 0.25 + sway;
          tRArmZ =  0.72 + state.carveAbs * 0.25 + sway;
        }
        anim.lArmX = AlpineMath.damp(anim.lArmX, tLArmX, 12, dt);
        anim.rArmX = AlpineMath.damp(anim.rArmX, tRArmX, 12, dt);
        anim.lArmZ = AlpineMath.damp(anim.lArmZ, tLArmZ, 12, dt);
        anim.rArmZ = AlpineMath.damp(anim.rArmZ, tRArmZ, 12, dt);
        anim.lFore = AlpineMath.damp(anim.lFore, tLFore, 12, dt);
        anim.rFore = AlpineMath.damp(anim.rFore, tRFore, 12, dt);

        lUpperArm.localRot = [anim.lArmX, 0.10, anim.lArmZ];
        rUpperArm.localRot = [anim.rArmX, -0.10, anim.rArmZ];
        lForearm.localRot  = [anim.lFore, 0, 0];
        rForearm.localRot  = [anim.rFore, 0, 0];
      } else {
        root.localRot = [
          state.tumbling > 0 ? anim.tumble : 0,
          fAng + (state.brake > 0.2 ? state.brakeYaw : 0),
          state.tumbling > 0 ? 0.55 : (-anim.edge * 0.78 * fCos + grindSway)
        ];

        const thighFlex = anim.knee * 0.86;
        const shinFlex  = -anim.knee * 1.56;
        const airSpread = anim.airStyle * 0.12;
        lThigh.localRot = [thighFlex + airSpread, anim.airStyle * 0.14, -0.02 - airSpread * 0.5];
        rThigh.localRot = [thighFlex - airSpread * 0.5, -anim.airStyle * 0.14, 0.02 + airSpread * 0.5];
        lShin.localRot  = [shinFlex - anim.airStyle * 0.16, 0, 0];
        rShin.localRot  = [shinFlex + anim.airStyle * 0.08, 0, 0];

        const skiPitch = -(thighFlex + shinFlex) + anim.airStyle * 0.18;
        const airCross = anim.airStyle * 0.18;
        lSki.localRot = [skiPitch, (state.brake > 0.2 ? 0.15 : 0) - airCross, -anim.edge * 0.24];
        rSki.localRot = [skiPitch, (state.brake > 0.2 ? -0.15 : 0) + airCross, -anim.edge * 0.24];

        torso.localRot = [anim.lean + (isIdle ? breath * 0.5 : 0), anim.twist, anim.edge * 0.25 - grindSway * 1.2];
        head.localRot  = [-anim.lean * 0.62, -anim.twist * 0.45 + (state.fakie ? 0.56 : 0) + idleLook, -anim.edge * 0.10];

        let tLArmX = 0.30, tRArmX = 0.30, tLArmZ = -0.34, tRArmZ = 0.34, tLFore = 0.84, tRFore = 0.84, tPole = -1.05;
        if (state.grinding) {
          const bal = Math.sin(anim.idleTime * 8.5) * 0.14;
          tLArmX = 0.12; tRArmX = 0.12;
          tLArmZ = -1.18 + bal; tRArmZ = 1.18 + bal;
          tLFore = 0.24; tRFore = 0.24;
          tPole  = -0.65;
        } else if (state.tuck && state.grounded) {
          tLArmX = 0.78; tRArmX = 0.78;
          tLArmZ = -0.18; tRArmZ = 0.18;
          tLFore = 1.18; tRFore = 1.18;
          tPole  = -2.28;
        } else if (!state.grounded) {
          tLArmX = 0.45 + anim.airStyle * 0.52;
          tRArmX = 0.18 - anim.airStyle * 0.15;
          tLArmZ = -0.52 - anim.airStyle * 0.38;
          tRArmZ =  0.64 + anim.airStyle * 0.48;
          tLFore = 0.96 + anim.airStyle * 0.28;
          tRFore = 0.52;
          tPole  = -0.85;
        } else if (state.chargeJump > 0) {
          tLArmX = -0.25 - state.chargeJump * 0.35;
          tRArmX = -0.25 - state.chargeJump * 0.35;
          tLArmZ = -0.45; tRArmZ = 0.45;
          tLFore = 0.65; tRFore = 0.65;
        } else {
          const sway = Math.sin((state.runTime || anim.idleTime) * (isIdle ? 1.8 : 4.2)) * (isIdle ? 0.03 : 0.065);
          tLArmX = 0.30 + sway - state.steer * 0.12;
          tRArmX = 0.30 - sway + state.steer * 0.12;
          tLArmZ = -0.34 - state.carveAbs * 0.24;
          tRArmZ =  0.34 + state.carveAbs * 0.24;
        }

        anim.lArmX = AlpineMath.damp(anim.lArmX, tLArmX, 12, dt);
        anim.rArmX = AlpineMath.damp(anim.rArmX, tRArmX, 12, dt);
        anim.lArmZ = AlpineMath.damp(anim.lArmZ, tLArmZ, 12, dt);
        anim.rArmZ = AlpineMath.damp(anim.rArmZ, tRArmZ, 12, dt);
        anim.lFore = AlpineMath.damp(anim.lFore, tLFore, 12, dt);
        anim.rFore = AlpineMath.damp(anim.rFore, tRFore, 12, dt);

        lUpperArm.localRot = [anim.lArmX, 0.16, anim.lArmZ];
        rUpperArm.localRot = [anim.rArmX, -0.16, anim.rArmZ];
        lForearm.localRot  = [anim.lFore, 0, 0];
        rForearm.localRot  = [anim.rFore, 0, 0];
        lPole.localRot     = [tPole, 0, 0];
        rPole.localRot     = [tPole, 0, 0];
      }

      if (!accCape.hidden) {
        const wind = AlpineMath.clamp(spd / 85, 0.06, 1.0) + (!state.grounded ? 0.32 : 0);
        const targetFlap = wind * 0.58 + Math.sin(anim.idleTime * (5 + wind * 11)) * (0.06 + wind * 0.12);
        anim.capeFlap = AlpineMath.damp(anim.capeFlap, targetFlap, 10, dt);
        accCape.localRot = [anim.capeFlap, 0, -anim.edge * 0.18];
      }
    }

    function updateWorldMatrices(worldBasisMat) {
      AlpineMath.mat4Copy(baseMat, worldBasisMat);
      function walk(node, parent) {
        AlpineMath.mat4Identity(tempMat);
        AlpineMath.mat4Translate(tempMat, tempMat, node.localPos[0], node.localPos[1], node.localPos[2]);
        if (node.localRot[1]) AlpineMath.mat4RotateY(tempMat, tempMat, node.localRot[1]);
        if (node.localRot[0]) AlpineMath.mat4RotateX(tempMat, tempMat, node.localRot[0]);
        if (node.localRot[2]) AlpineMath.mat4RotateZ(tempMat, tempMat, node.localRot[2]);
        if ((node === lSki || node === rSki || node === board) && skiVisualScale !== 1.0) {
          tempMat[0] *= skiVisualScale; tempMat[5] *= skiVisualScale; tempMat[10] *= skiVisualScale;
        }
        AlpineMath.mat4Multiply(node.worldMatrix, parent, tempMat);
        for (const ch of node.children) walk(ch, node.worldMatrix);
      }
      walk(root, baseMat);
    }

    function render(gl, uModelLoc, uColorLoc, uSpecLoc, skipHeadForGoPro = false) {
      for (let i = 0; i < allNodes.length; i++) {
        const n = allNodes[i];
        if (n.hidden) continue;
        if (skipHeadForGoPro && n.goProHide) continue;
        gl.uniformMatrix4fv(uModelLoc, false, n.worldMatrix);
        gl.uniform3fv(uColorLoc, n.color);
        gl.uniform1f(uSpecLoc, n.spec);
        gl.bindVertexArray(n.vao);
        gl.drawElements(gl.TRIANGLES, n.indexCount, gl.UNSIGNED_SHORT, 0);
      }
      gl.bindVertexArray(null);
    }

    function renderShadow(gl, uLightMVPLoc, lightViewProjMat) {
      for (let i = 0; i < allNodes.length; i++) {
        const n = allNodes[i];
        if (n.hidden) continue;
        AlpineMath.mat4Multiply(tempMat, lightViewProjMat, n.worldMatrix);
        gl.uniformMatrix4fv(uLightMVPLoc, false, tempMat);
        gl.bindVertexArray(n.vao);
        gl.drawElements(gl.TRIANGLES, n.indexCount, gl.UNSIGNED_SHORT, 0);
      }
      gl.bindVertexArray(null);
    }

    function setAppearance(app) {
      if (!app) return;
      const c = app.char, sk = app.ski, bd = app.board, lv = app.level || 0;
      isBoard = app.gear === 'board';

      const allAcc = [accPom, accRoll, accPilotHead, accPilotPack, accKabuto, accKatanas, accAstroHead, accAstroVisor, accAstroPack, accCrown, accCape];
      for (const n of allAcc) n.hidden = true;
      backpack.hidden = false;
      goggles.hidden = false;
      headlamp.hidden = false;

      // Toggle skis + poles vs snowboard
      lSki.hidden = isBoard; rSki.hidden = isBoard;
      lSkiAcc.hidden = isBoard; rSkiAcc.hidden = isBoard;
      lPole.hidden = isBoard; rPole.hidden = isBoard;
      board.hidden = !isBoard; boardAcc.hidden = !isBoard;

      if (c) {
        torso.color = c.jacket; lUpperArm.color = c.jacket; rUpperArm.color = c.jacket;
        root.color = c.pants; lThigh.color = c.pants; rThigh.color = c.pants;
        head.color = c.helmet;
        goggles.color = lv >= 14 ? [0.95, 0.78, 0.26] : c.goggles;

        const m = c.model || 'classic';
        if (m === 'sherpa') { accPom.hidden = false; accRoll.hidden = false; backpack.hidden = true; }
        else if (m === 'pilote') { accPilotHead.hidden = false; accPilotPack.hidden = false; backpack.hidden = true; }
        else if (m === 'samourai') { accKabuto.hidden = false; accKatanas.hidden = false; backpack.hidden = true; }
        else if (m === 'astronaut') { accAstroHead.hidden = false; accAstroVisor.hidden = false; accAstroPack.hidden = false; backpack.hidden = true; goggles.hidden = true; headlamp.hidden = true; }
        else if (m === 'king') { accCrown.hidden = false; accCape.hidden = false; backpack.hidden = true; }
      }
      if (sk) {
        const sh = sk.shape || 'classic';
        const sm = skiMeshes[sh] || skiMeshes.classic;
        const am = skiAccMeshes[sh] || skiAccMeshes.classic;
        lSki.vao = sm.vao; lSki.indexCount = sm.indexCount;
        rSki.vao = sm.vao; rSki.indexCount = sm.indexCount;
        lSkiAcc.vao = am.vao; lSkiAcc.indexCount = am.indexCount;
        rSkiAcc.vao = am.vao; rSkiAcc.indexCount = am.indexCount;
        lSki.color = sk.color; rSki.color = sk.color;
        lSkiAcc.color = sk.accent || trimCol; rSkiAcc.color = sk.accent || trimCol;
        const sp = Math.min(1.0, (sk.spec || 0.65) + lv * 0.015);
        lSki.spec = sp; rSki.spec = sp;
      }
      if (bd) {
        const sh = bd.shape || 'twin';
        const bm = boardMeshes[sh] || boardMeshes.twin;
        const bam = boardAccMeshes[sh] || boardAccMeshes.twin;
        board.vao = bm.vao; board.indexCount = bm.indexCount;
        boardAcc.vao = bam.vao; boardAcc.indexCount = bam.indexCount;
        board.color = bd.color;
        boardAcc.color = bd.accent || trimCol;
        board.spec = Math.min(1.0, (bd.spec || 0.70) + lv * 0.015);
      }
      const pCol = lv >= 10 ? [0.94, 0.78, 0.28] : (lv >= 4 ? [0.90, 0.94, 0.99] : poleCol);
      lPole.color = pCol; rPole.color = pCol;
      skiVisualScale = 1.0 + Math.min(20, lv) * 0.008;
    }

    function setTint(jacket, ski) {
      torso.color = jacket; lUpperArm.color = jacket; rUpperArm.color = jacket;
      lSki.color = ski; rSki.color = ski;
      board.color = ski;
    }

    function getSkiContactWorld(isLeft) {
      if (isBoard) {
        const m = board.worldMatrix;
        const ox = isLeft ? -0.09 : 0.09;
        return [m[12] + m[0] * ox, m[13] + m[1] * ox, m[14] + m[2] * ox];
      }
      const m = (isLeft ? lSki : rSki).worldMatrix;
      return [m[12], m[13], m[14]];
    }

    function getHeadlampWorld(outPos, outDir) {
      const m = head.worldMatrix;
      outPos[0] = m[12] + m[4] * 0.20 - m[8] * 0.14;
      outPos[1] = m[13] + m[5] * 0.20 - m[9] * 0.14;
      outPos[2] = m[14] + m[6] * 0.20 - m[10] * 0.14;
      const dx = -m[8] * 0.97 - m[4] * 0.24;
      const dy = -m[9] * 0.97 - m[5] * 0.24;
      const dz = -m[10] * 0.97 - m[6] * 0.24;
      const inv = 1 / (Math.hypot(dx, dy, dz) || 1);
      outDir[0] = dx * inv;
      outDir[1] = dy * inv;
      outDir[2] = dz * inv;
    }

    function setGearVisible(vis) {
      if (!vis) {
        lSki.hidden = true; rSki.hidden = true;
        lSkiAcc.hidden = true; rSkiAcc.hidden = true;
        lPole.hidden = true; rPole.hidden = true;
        board.hidden = true; boardAcc.hidden = true;
      }
    }

    function setShowcasePose(t = 0) {
      root.localPos = [0, 0.78, 0];
      root.localRot = [0, 0, -0.06];
      lThigh.localRot = [0.22, 0.08, -0.07];
      rThigh.localRot = [0.16, -0.08, 0.07];
      lShin.localRot  = [-0.30, 0, 0];
      rShin.localRot  = [-0.24, 0, 0];
      torso.localRot  = [-0.08, 0.04, 0.04];
      head.localRot   = [0.06, -0.04, 0];
      lUpperArm.localRot = [0.18, 0.08, -0.26];
      rUpperArm.localRot = [0.14, -0.08, 0.26];
      lForearm.localRot  = [0.42, 0, 0];
      rForearm.localRot  = [0.38, 0, 0];
      if (!accCape.hidden) {
        accCape.localRot = [0.34 + Math.sin(t * 2.4) * 0.05, 0, 0.04];
      }
    }

    return {
      updatePose,
      updateWorldMatrices,
      render,
      renderShadow,
      setTint,
      setAppearance,
      setGearVisible,
      setShowcasePose,
      getSkiContactWorld,
      getHeadlampWorld,
      isSnowboard: () => isBoard
    };
  }

  function createSkinPreviewer() {
    const COLS = 4, ROWS = 4, TW = 180, TH = 132;
    const ATLAS_W = COLS * TW, ATLAS_H = ROWS * TH;
    const cvs = document.createElement('canvas');
    cvs.width = ATLAS_W;
    cvs.height = ATLAS_H;

    let pgl = null;
    try {
      pgl = cvs.getContext('webgl2', {
        alpha: true,
        antialias: true,
        depth: true,
        premultipliedAlpha: true
      });
    } catch (_) {}

    if (!pgl) {
      return {
        available: false,
        renderCanvases() {},
        getSnapshotUrl() { return ''; }
      };
    }

    const PREVIEW_VS = `#version 300 es
      precision highp float;
      layout(location = 0) in vec3 aPos;
      layout(location = 1) in vec3 aNormal;
      uniform mat4 uModel;
      uniform mat4 uViewProj;
      out vec3 vWorldPos;
      out vec3 vNormal;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(uModel) * aNormal);
        gl_Position = uViewProj * wp;
      }
    `.trimStart();

    const PREVIEW_FS = `#version 300 es
      precision highp float;
      in vec3 vWorldPos;
      in vec3 vNormal;
      uniform vec3 uCamPos;
      uniform vec3 uPartColor;
      uniform float uPartSpec;
      out vec4 fragColor;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 L1 = normalize(vec3(0.55, 0.72, 0.58));
        vec3 L2 = normalize(vec3(-0.65, 0.28, -0.45));
        vec3 H1 = normalize(L1 + V + vec3(0.0, 1e-5, 0.0));
        float keyDiff = max(dot(N, L1), 0.0);
        float fillDiff = max(dot(N, L2), 0.0);
        vec3 hemi = mix(vec3(0.24, 0.30, 0.42), vec3(0.76, 0.84, 0.96), clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
        float f0 = clamp(1.0 - dot(N, V), 0.0, 1.0);
        float fresnel = f0 * f0 * f0;
        float spec = pow(max(dot(N, H1), 1e-5), mix(18.0, 96.0, uPartSpec)) * (0.20 + 0.85 * uPartSpec);
        vec3 col = uPartColor * (hemi * 0.75 + vec3(1.0, 0.97, 0.92) * keyDiff * 0.88 + vec3(0.48, 0.68, 0.95) * fillDiff * 0.38);
        col += vec3(1.0, 0.98, 0.94) * spec + vec3(0.72, 0.84, 1.0) * fresnel * (0.20 + 0.45 * uPartSpec);
        fragColor = vec4(col, 1.0);
      }
    `.trimStart();

    function compile(type, src) {
      const sh = pgl.createShader(type);
      pgl.shaderSource(sh, src);
      pgl.compileShader(sh);
      if (!pgl.getShaderParameter(sh, pgl.COMPILE_STATUS)) {
        pgl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    const vs = compile(pgl.VERTEX_SHADER, PREVIEW_VS);
    const fs = compile(pgl.FRAGMENT_SHADER, PREVIEW_FS);
    const prog = (vs && fs) ? pgl.createProgram() : null;
    if (prog) {
      pgl.attachShader(prog, vs);
      pgl.attachShader(prog, fs);
      pgl.linkProgram(prog);
      pgl.deleteShader(vs);
      pgl.deleteShader(fs);
    }
    if (!prog || !pgl.getProgramParameter(prog, pgl.LINK_STATUS)) {
      if (prog) pgl.deleteProgram(prog);
      return {
        available: false,
        renderCanvases() {},
        getSnapshotUrl() { return ''; }
      };
    }

    const uModel = pgl.getUniformLocation(prog, 'uModel');
    const uViewProj = pgl.getUniformLocation(prog, 'uViewProj');
    const uCamPos = pgl.getUniformLocation(prog, 'uCamPos');
    const uPartColor = pgl.getUniformLocation(prog, 'uPartColor');
    const uPartSpec = pgl.getUniformLocation(prog, 'uPartSpec');

    function upMesh(mesh) {
      const vao = pgl.createVertexArray();
      pgl.bindVertexArray(vao);
      const vbo = pgl.createBuffer();
      pgl.bindBuffer(pgl.ARRAY_BUFFER, vbo);
      pgl.bufferData(pgl.ARRAY_BUFFER, mesh.vertices, pgl.STATIC_DRAW);
      const ibo = pgl.createBuffer();
      pgl.bindBuffer(pgl.ELEMENT_ARRAY_BUFFER, ibo);
      pgl.bufferData(pgl.ELEMENT_ARRAY_BUFFER, mesh.indices, pgl.STATIC_DRAW);
      pgl.enableVertexAttribArray(0);
      pgl.vertexAttribPointer(0, 3, pgl.FLOAT, false, 24, 0);
      pgl.enableVertexAttribArray(1);
      pgl.vertexAttribPointer(1, 3, pgl.FLOAT, false, 24, 12);
      pgl.bindVertexArray(null);
      return { vao, indexCount: mesh.indices.length };
    }

    const skiMeshes = {}, skiAccMeshes = {};
    for (const sh of ['classic', 'fat', 'race', 'winged', 'plasma']) {
      skiMeshes[sh] = upMesh(makeSkiMesh(sh));
      skiAccMeshes[sh] = upMesh(makeSkiAccentMesh(sh));
    }
    const boardMeshes = {}, boardAccMeshes = {};
    for (const sh of ['twin', 'swallow', 'carve', 'winged', 'plasma']) {
      boardMeshes[sh] = upMesh(makeBoardMesh(sh));
      boardAccMeshes[sh] = upMesh(makeBoardAccentMesh(sh));
    }
    const charModel = buildHierarchy(pgl);

    const proj = AlpineMath.mat4Create();
    const view = AlpineMath.mat4Create();
    const vp = AlpineMath.mat4Create();
    const modMat = AlpineMath.mat4Create();
    const defAcc = [0.16, 0.20, 0.26];
    let lost = false;
    cvs.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    cvs.addEventListener('webglcontextrestored', () => { lost = false; });

    const snapCache = new Map();
    const snapCvs = document.createElement('canvas');
    snapCvs.width = TW;
    snapCvs.height = TH;
    const snapCtx = snapCvs.getContext('2d');

    function drawItemInTile(col, row, item, spinAngle, timeSec) {
      if (!item) return;
      const vx = col * TW;
      const vy = ATLAS_H - (row + 1) * TH;
      pgl.viewport(vx, vy, TW, TH);
      pgl.scissor(vx, vy, TW, TH);

      const fov = 38 * AlpineMath.DEG2RAD;
      const aspect = TW / TH;
      AlpineMath.mat4Perspective(proj, fov, aspect, 0.1, 20.0);

      if (item.kind === 'ski') {
        pgl.uniform3f(uCamPos, 0, 0.28, 2.95);
        AlpineMath.mat4LookAt(view, 0, 0.28, 2.95, 0, 0.02, 0, 0, 1, 0);
        AlpineMath.mat4Multiply(vp, proj, view);
        pgl.uniformMatrix4fv(uViewProj, false, vp);

        const sh = item.shape || 'classic';
        const sm = skiMeshes[sh] || skiMeshes.classic;
        const am = skiAccMeshes[sh] || skiAccMeshes.classic;
        const acc = item.accent || defAcc;
        const sp = item.spec || 0.70;

        for (let s = -1; s <= 1; s += 2) {
          AlpineMath.mat4Identity(modMat);
          AlpineMath.mat4RotateY(modMat, modMat, spinAngle);
          AlpineMath.mat4RotateZ(modMat, modMat, 0.22);
          AlpineMath.mat4RotateX(modMat, modMat, Math.PI * 0.25);
          AlpineMath.mat4Translate(modMat, modMat, s * 0.14, -0.02, 0.07);
          pgl.uniformMatrix4fv(uModel, false, modMat);

          pgl.uniform3fv(uPartColor, item.color);
          pgl.uniform1f(uPartSpec, sp);
          pgl.bindVertexArray(sm.vao);
          pgl.drawElements(pgl.TRIANGLES, sm.indexCount, pgl.UNSIGNED_SHORT, 0);

          pgl.uniform3fv(uPartColor, acc);
          pgl.uniform1f(uPartSpec, 0.82);
          pgl.bindVertexArray(am.vao);
          pgl.drawElements(pgl.TRIANGLES, am.indexCount, pgl.UNSIGNED_SHORT, 0);
        }
        pgl.bindVertexArray(null);
      } else if (item.kind === 'board') {
        pgl.uniform3f(uCamPos, 0, 0.24, 2.42);
        AlpineMath.mat4LookAt(view, 0, 0.24, 2.42, 0, 0.02, 0, 0, 1, 0);
        AlpineMath.mat4Multiply(vp, proj, view);
        pgl.uniformMatrix4fv(uViewProj, false, vp);

        const sh = item.shape || 'twin';
        const bm = boardMeshes[sh] || boardMeshes.twin;
        const bam = boardAccMeshes[sh] || boardAccMeshes.twin;
        AlpineMath.mat4Identity(modMat);
        AlpineMath.mat4RotateY(modMat, modMat, spinAngle);
        AlpineMath.mat4RotateZ(modMat, modMat, 0.24);
        AlpineMath.mat4RotateX(modMat, modMat, Math.PI * 0.25);
        AlpineMath.mat4Translate(modMat, modMat, 0, -0.03, 0.03);
        pgl.uniformMatrix4fv(uModel, false, modMat);

        pgl.uniform3fv(uPartColor, item.color);
        pgl.uniform1f(uPartSpec, item.spec || 0.72);
        pgl.bindVertexArray(bm.vao);
        pgl.drawElements(pgl.TRIANGLES, bm.indexCount, pgl.UNSIGNED_SHORT, 0);

        pgl.uniform3fv(uPartColor, item.accent || defAcc);
        pgl.uniform1f(uPartSpec, 0.82);
        pgl.bindVertexArray(bam.vao);
        pgl.drawElements(pgl.TRIANGLES, bam.indexCount, pgl.UNSIGNED_SHORT, 0);
        pgl.bindVertexArray(null);
      } else if (item.kind === 'char') {
        pgl.uniform3f(uCamPos, 0, 1.10, 3.05);
        AlpineMath.mat4LookAt(view, 0, 1.10, 3.05, 0, 0.89, 0, 0, 1, 0);
        AlpineMath.mat4Multiply(vp, proj, view);
        pgl.uniformMatrix4fv(uViewProj, false, vp);

        charModel.setAppearance({ char: item, ski: null, board: null, gear: 'ski', level: 0 });
        charModel.setGearVisible(false);
        charModel.setShowcasePose(timeSec);
        AlpineMath.mat4Identity(modMat);
        AlpineMath.mat4RotateY(modMat, modMat, spinAngle);
        charModel.updateWorldMatrices(modMat);
        charModel.render(pgl, uModel, uPartColor, uPartSpec, false);
      }
    }

    function beginBatch() {
      pgl.disable(pgl.SCISSOR_TEST);
      pgl.viewport(0, 0, ATLAS_W, ATLAS_H);
      pgl.clearColor(0, 0, 0, 0);
      pgl.clear(pgl.COLOR_BUFFER_BIT | pgl.DEPTH_BUFFER_BIT);
      pgl.enable(pgl.DEPTH_TEST);
      pgl.enable(pgl.CULL_FACE);
      pgl.cullFace(pgl.BACK);
      pgl.enable(pgl.SCISSOR_TEST);
      pgl.useProgram(prog);
    }

    function renderCanvases(entries, timeSec = 0) {
      if (lost || !entries || !entries.length) return;
      const cap = COLS * ROWS;
      for (let base = 0; base < entries.length; base += cap) {
        const count = Math.min(cap, entries.length - base);
        beginBatch();
        for (let i = 0; i < count; i++) {
          const e = entries[base + i];
          drawItemInTile(i % COLS, (i / COLS) | 0, e.item, timeSec * 1.35 + (e.phase || 0), timeSec);
        }
        pgl.disable(pgl.SCISSOR_TEST);
        pgl.flush();
        for (let i = 0; i < count; i++) {
          const e = entries[base + i];
          const tc = e.canvas;
          if (!tc) continue;
          const ctx = e.ctx || tc.getContext('2d');
          if (!ctx) continue;
          e.ctx = ctx;
          const col = i % COLS;
          const row = (i / COLS) | 0;
          ctx.clearRect(0, 0, tc.width, tc.height);
          ctx.drawImage(cvs, col * TW, row * TH, TW, TH, 0, 0, tc.width, tc.height);
        }
      }
    }

    function getSnapshotUrl(item) {
      if (lost || !item || !snapCtx) return '';
      const key = `${item.kind}:${item.id}`;
      const cached = snapCache.get(key);
      if (cached) return cached;
      beginBatch();
      drawItemInTile(0, 0, item, 0.68, 0.5);
      pgl.disable(pgl.SCISSOR_TEST);
      pgl.flush();
      snapCtx.clearRect(0, 0, TW, TH);
      snapCtx.drawImage(cvs, 0, 0, TW, TH, 0, 0, TW, TH);
      const url = snapCvs.toDataURL('image/png');
      snapCache.set(key, url);
      return url;
    }

    return {
      available: true,
      renderCanvases,
      getSnapshotUrl
    };
  }

  return { buildHierarchy, createSkinPreviewer };
})();
