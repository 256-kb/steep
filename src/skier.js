/* src/skier.js — Sleek rounded-capsule 16-node articulated freeride skier */
const AlpineSkier = (() => {
  // Smooth tapered capsule/cylinder mesh (stride 6: pos3 + norm3)
  function makeLimbMesh(rxBottom, rzBottom, rxTop, rzTop, yBottom, yTop, segs = 10) {
    const verts = [];
    const indices = [];

    // Ring bottom & top + flat/domed caps
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = ca, nz = sa;
      verts.push(ca * rxBottom, yBottom, sa * rzBottom, nx, -0.15, nz);
      verts.push(ca * rxTop, yTop, sa * rzTop, nx, 0.15, nz);
    }

    for (let i = 0; i < segs; i++) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 2, b + 3, b + 1);
    }

    // Bottom cap
    const botCenter = verts.length / 6;
    verts.push(0, yBottom - 0.02, 0, 0, -1, 0);
    const botRingStart = verts.length / 6;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      verts.push(Math.cos(a) * rxBottom, yBottom, Math.sin(a) * rzBottom, 0, -1, 0);
    }
    for (let i = 0; i < segs; i++) {
      indices.push(botCenter, botRingStart + i + 1, botRingStart + i);
    }

    // Top cap
    const topCenter = verts.length / 6;
    verts.push(0, yTop + 0.02, 0, 0, 1, 0);
    const topRingStart = verts.length / 6;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      verts.push(Math.cos(a) * rxTop, yTop, Math.sin(a) * rzTop, 0, 1, 0);
    }
    for (let i = 0; i < segs; i++) {
      indices.push(topCenter, topRingStart + i, topRingStart + i + 1);
    }

    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // Smooth rounded sphere/helmet mesh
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
        indices.push(a, b, a + 1, b, b + 1, a + 1);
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
        { z:  0.94, y: 0.075, w: 0.052 }, { z:  0.72, y: 0.022, w: 0.064 },
        { z:  0.00, y: 0.018, w: 0.058 }, { z: -0.76, y: 0.022, w: 0.068 }, { z: -1.04, y: 0.115, w: 0.054 }
      ],
      fat: [
        { z:  1.00, y: 0.13,  w: 0.078 }, { z:  0.70, y: 0.026, w: 0.095 },
        { z:  0.00, y: 0.020, w: 0.088 }, { z: -0.72, y: 0.026, w: 0.098 }, { z: -1.08, y: 0.16,  w: 0.076 }
      ],
      race: [
        { z:  0.96, y: 0.04,  w: 0.044 }, { z:  0.76, y: 0.022, w: 0.052 },
        { z:  0.00, y: 0.020, w: 0.046 }, { z: -0.84, y: 0.022, w: 0.056 }, { z: -1.16, y: 0.095, w: 0.032 }
      ],
      winged: [
        { z:  0.98, y: 0.09,  w: 0.062 }, { z:  0.70, y: 0.024, w: 0.074 },
        { z:  0.00, y: 0.020, w: 0.064 }, { z: -0.76, y: 0.024, w: 0.082 }, { z: -1.12, y: 0.15,  w: 0.042 }
      ],
      plasma: [
        { z:  1.04, y: 0.12,  w: 0.056 }, { z:  0.72, y: 0.024, w: 0.078 },
        { z:  0.00, y: 0.020, w: 0.068 }, { z: -0.78, y: 0.024, w: 0.084 }, { z: -1.18, y: 0.17,  w: 0.036 }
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
    if (shape === 'fat') {
      return mergeMeshes([makeBoxMesh(0, 0.032, 0, 0.14, 0.022, 0.42), makeBoxMesh(0, 0.036, -0.74, 0.16, 0.016, 0.14)]);
    }
    if (shape === 'race') {
      return mergeMeshes([makeBoxMesh(0, 0.034, 0.02, 0.07, 0.028, 0.56), makeBoxMesh(0, 0.030, -0.82, 0.09, 0.014, 0.18)]);
    }
    if (shape === 'winged') {
      return mergeMeshes([
        makeBoxMesh(0, 0.036, 0, 0.10, 0.026, 0.48),
        rotMeshZ(makeBoxMesh(-0.085, 0.055, 0.55, 0.016, 0.09, 0.38), 0.45),
        rotMeshZ(makeBoxMesh( 0.085, 0.055, 0.55, 0.016, 0.09, 0.38), -0.45)
      ]);
    }
    if (shape === 'plasma') {
      return mergeMeshes([
        makeBoxMesh(-0.072, 0.036, -0.05, 0.018, 0.024, 1.48),
        makeBoxMesh( 0.072, 0.036, -0.05, 0.018, 0.024, 1.48),
        makeBoxMesh(0, 0.044, 0.62, 0.12, 0.055, 0.24)
      ]);
    }
    return makeBoxMesh(0, 0.030, 0, 0.09, 0.020, 0.36);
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
    // Sober alpine palette (terracotta jacket, dark slate pants, matte helmet, anodized skis)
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

    const root     = createNode('pelvis',    makeLimbMesh(0.18, 0.13, 0.19, 0.13, -0.09, 0.11), pantsCol, 0.14);
    const torso    = createNode('torso',     makeLimbMesh(0.18, 0.12, 0.21, 0.13, 0.0, 0.50), jacketCol, 0.18);
    const collar   = createNode('collar',    makeLimbMesh(0.215, 0.135, 0.15, 0.11, 0.41, 0.54), trimCol, 0.18);
    const backpack = createNode('backpack',  makeDomeMesh(0.15, 0.21, 0.10, 0.28), packCol, 0.14);
    const head     = createNode('head',      makeDomeMesh(0.135, 0.145, 0.145, 0.13), helmetCol, 0.55);
    const goggles  = createNode('goggles',   makeDomeMesh(0.115, 0.055, 0.06, 0.135), goggleCol, 0.95);

    const lUpperArm = createNode('lUpperArm', makeLimbMesh(0.062, 0.062, 0.072, 0.072, -0.27, 0.02), jacketCol, 0.16);
    const lForearm  = createNode('lForearm',  makeLimbMesh(0.048, 0.048, 0.058, 0.058, -0.25, 0.02), gloveCol, 0.22);
    const lPole     = createNode('lPole',     makeLimbMesh(0.011, 0.011, 0.012, 0.012, -1.02, 0.10, 6), poleCol, 0.80);

    const rUpperArm = createNode('rUpperArm', makeLimbMesh(0.062, 0.062, 0.072, 0.072, -0.27, 0.02), jacketCol, 0.16);
    const rForearm  = createNode('rForearm',  makeLimbMesh(0.048, 0.048, 0.058, 0.058, -0.25, 0.02), gloveCol, 0.22);
    const rPole     = createNode('rPole',     makeLimbMesh(0.011, 0.011, 0.012, 0.012, -1.02, 0.10, 6), poleCol, 0.80);

    const lThigh = createNode('lThigh', makeLimbMesh(0.075, 0.08, 0.09, 0.095, -0.39, 0.02), pantsCol, 0.14);
    const lShin  = createNode('lShin',  makeLimbMesh(0.064, 0.074, 0.072, 0.08, -0.39, 0.02), bootCol, 0.42);
    const lSki   = createNode('lSki',   makeSkiMesh(), skiCol, 0.65);

    const rThigh = createNode('rThigh', makeLimbMesh(0.075, 0.08, 0.09, 0.095, -0.39, 0.02), pantsCol, 0.14);
    const rShin  = createNode('rShin',  makeLimbMesh(0.064, 0.074, 0.072, 0.08, -0.39, 0.02), bootCol, 0.42);
    const rSki   = createNode('rSki',   makeSkiMesh(), skiCol, 0.65);

    root.children.push(torso, lThigh, rThigh);
    torso.localPos = [0, 0.09, 0];
    torso.children.push(collar, backpack, head, lUpperArm, rUpperArm);

    backpack.localPos = [0, 0, 0.11];
    head.localPos = [0, 0.54, -0.01];
    goggles.localPos = [0, 0, -0.105];
    head.children.push(goggles);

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


    // 3D Ski accents (bindings, aero fins, plasma rails)
    const lSkiAcc = createNode('lSkiAcc', makeSkiAccentMesh('classic'), trimCol, 0.75);
    const rSkiAcc = createNode('rSkiAcc', makeSkiAccentMesh('classic'), trimCol, 0.75);
    lSki.children.push(lSkiAcc);
    rSki.children.push(rSkiAcc);

    // Real 3D Character Accessories (toggled per character skin)
    // 1. Explorateur (pom-pom beanie + fur collar + expedition bedroll pack)
    const accPom = createNode('accPom', makeDomeMesh(0.055, 0.055, 0.055, 0.29, 6, 8), [0.94, 0.96, 0.99], 0.12);
    const accRoll = createNode('accRoll', mergeMeshes([
      makeBoxMesh(0, 0.27, 0.19, 0.34, 0.38, 0.18),
      rotMeshZ(makeLimbMesh(0.075, 0.075, 0.075, 0.075, -0.22, 0.22, 8), Math.PI * 0.5)
    ]), [0.78, 0.56, 0.26], 0.15);
    accRoll.localPos = [0, 0.02, 0.02];

    // 2. Pilote (aero dorsal helmet fin + shoulder pads + twin jet pack fins)
    const accPilotHead = createNode('accPilotHead', makeBoxMesh(0, 0.24, 0.02, 0.03, 0.11, 0.22), [0.95, 0.50, 0.14], 0.7);
    const accPilotPack = createNode('accPilotPack', mergeMeshes([
      makeBoxMesh(0, 0.28, 0.17, 0.26, 0.34, 0.12),
      rotMeshZ(makeBoxMesh(-0.22, 0.30, 0.20, 0.24, 0.03, 0.22), 0.35),
      rotMeshZ(makeBoxMesh( 0.22, 0.30, 0.20, 0.24, 0.03, 0.22), -0.35)
    ]), [0.20, 0.23, 0.28], 0.65);

    // 3. Ronin Samouraï (kabuto helmet brim + gold kuwagata crescent + pauldrons + twin crossed katanas)
    const accKabuto = createNode('accKabuto', mergeMeshes([
      makeBoxMesh(0, 0.11, 0.04, 0.33, 0.045, 0.30),
      rotMeshZ(makeBoxMesh(-0.09, 0.27, -0.11, 0.03, 0.19, 0.025), 0.52),
      rotMeshZ(makeBoxMesh( 0.09, 0.27, -0.11, 0.03, 0.19, 0.025), -0.52)
    ]), [0.94, 0.76, 0.24], 0.92);
    const accKatanas = createNode('accKatanas', mergeMeshes([
      rotMeshZ(makeBoxMesh(0, 0.28, 0.18, 0.035, 0.95, 0.022), 0.58),
      rotMeshZ(makeBoxMesh(0, 0.28, 0.20, 0.035, 0.95, 0.022), -0.58),
      makeBoxMesh(-0.26, 0.42, 0, 0.14, 0.12, 0.22),
      makeBoxMesh( 0.26, 0.42, 0, 0.14, 0.12, 0.22)
    ]), [0.16, 0.17, 0.20], 0.78);

    // 4. Cosmonaute (big EVA gold visor + bulky white PLSS life-support pack + antenna + chest box)
    const accAstroHead = createNode('accAstroHead', makeDomeMesh(0.165, 0.165, 0.165, 0.14, 8, 12), [0.95, 0.97, 1.0], 0.75);
    const accAstroVisor = createNode('accAstroVisor', makeDomeMesh(0.135, 0.095, 0.085, 0.145, 8, 10), [0.96, 0.74, 0.20], 1.0);
    accAstroVisor.localPos = [0, 0, -0.105];
    const accAstroPack = createNode('accAstroPack', mergeMeshes([
      makeBoxMesh(0, 0.28, 0.20, 0.38, 0.48, 0.22),
      makeBoxMesh(0.14, 0.62, 0.24, 0.025, 0.26, 0.025),
      makeBoxMesh(0, 0.30, -0.15, 0.20, 0.15, 0.07)
    ]), [0.92, 0.94, 0.98], 0.55);

    // 5. Roi des Sommets (5-point gold crown + flowing royal crimson cape + golden pauldrons)
    const accCrown = createNode('accCrown', mergeMeshes([
      makeBoxMesh(0, 0.24, 0, 0.25, 0.06, 0.25),
      makeBoxMesh(-0.10, 0.31, -0.10, 0.04, 0.10, 0.04),
      makeBoxMesh( 0.10, 0.31, -0.10, 0.04, 0.10, 0.04),
      makeBoxMesh( 0.00, 0.33, -0.11, 0.045, 0.13, 0.045),
      makeBoxMesh(-0.10, 0.30,  0.10, 0.04, 0.08, 0.04),
      makeBoxMesh( 0.10, 0.30,  0.10, 0.04, 0.08, 0.04)
    ]), [0.96, 0.78, 0.22], 0.98);
    const accCape = createNode('accCape', mergeMeshes([
      rotMeshX(makeBoxMesh(0, 0.06, 0.24, 0.46, 0.78, 0.035), 0.22),
      makeBoxMesh(-0.25, 0.45, 0, 0.14, 0.10, 0.20),
      makeBoxMesh( 0.25, 0.45, 0, 0.14, 0.10, 0.20)
    ]), [0.68, 0.10, 0.16], 0.25);

    for (const n of [accPom, accPilotHead, accKabuto, accAstroHead, accAstroVisor, accCrown]) {
      n.hidden = true; n.goProHide = true; head.children.push(n);
    }
    for (const n of [accRoll, accPilotPack, accKatanas, accAstroPack, accCape]) {
      n.hidden = true; n.goProHide = true; torso.children.push(n);
    }
    for (const n of [head, goggles, torso, collar, backpack]) n.goProHide = true;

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


    const tempMat = AlpineMath.mat4Create();
    const baseMat = AlpineMath.mat4Create();
    const anim = { knee: 0.36, lean: -0.22, twist: 0, edge: 0, tumble: 0 };
    let skiVisualScale = 1.0;

    function updatePose(state, dt) {
      const targetKnee = state.grounded
        ? (state.tuck ? 0.84 : (state.chargeJump > 0 ? 0.72 + state.chargeJump * 0.24 : 0.32 + state.compression * 0.45 + state.snowSink * 0.8))
        : 0.56;
      const targetLean = state.grounded
        ? (state.tuck ? -0.78 : (state.brake > 0.2 ? 0.14 : -0.22 - state.carveAbs * 0.12))
        : -0.28;

      anim.knee   = AlpineMath.damp(anim.knee, targetKnee, 13, dt);
      anim.lean   = AlpineMath.damp(anim.lean, targetLean, 11, dt);
      anim.twist  = AlpineMath.damp(anim.twist, -state.steer * 0.22, 12, dt);
      anim.edge   = AlpineMath.damp(anim.edge, state.carveTilt, 14, dt);
      anim.tumble = AlpineMath.damp(anim.tumble, state.tumbling > 0 ? 1.25 : 0, 10, dt);

      // Sink pelvis physically with snowSink so skis settle directly into the deformed snow trough!
      const pelvisY = 0.84 - anim.knee * 0.24 - state.snowSink * 0.65 - (state.tumbling > 0 ? 0.48 : 0);
      root.localPos = [0, pelvisY, 0];
      const fAng = (state.fakieAngle || 0) + (state.grinding ? (state.grindYaw || 1.38) : 0);
      const fCos = Math.cos(fAng);
      root.localRot = [state.tumbling > 0 ? anim.tumble : 0, fAng + (state.brake > 0.2 ? state.brakeYaw : 0), state.tumbling > 0 ? 0.55 : -anim.edge * 0.76 * fCos];

      const thighFlex = anim.knee * 0.84;
      const shinFlex  = -anim.knee * 1.54;
      lThigh.localRot = [thighFlex, 0, -0.02];
      rThigh.localRot = [thighFlex, 0,  0.02];
      lShin.localRot  = [shinFlex, 0, 0];
      rShin.localRot  = [shinFlex, 0, 0];

      const skiPitch = -(thighFlex + shinFlex);
      lSki.localRot = [skiPitch, state.brake > 0.2 ? 0.14 : 0, -anim.edge * 0.22];
      rSki.localRot = [skiPitch, state.brake > 0.2 ? -0.14 : 0, -anim.edge * 0.22];

      torso.localRot = [anim.lean, anim.twist, anim.edge * 0.24];
      head.localRot  = [-anim.lean * 0.62, -anim.twist * 0.45 + (state.fakie ? 0.48 : 0), 0];

      if (state.tuck && state.grounded) {
        lUpperArm.localRot = [0.75, 0.24, -0.20];
        rUpperArm.localRot = [0.75, -0.24, 0.20];
        lForearm.localRot  = [1.15, 0, 0];
        rForearm.localRot  = [1.15, 0, 0];
        lPole.localRot     = [-2.25, 0, 0];
        rPole.localRot     = [-2.25, 0, 0];
      } else {
        const sway = Math.sin(state.runTime * 3.8) * 0.05 * (state.grounded ? 1 : 0);
        lUpperArm.localRot = [0.30 + sway, 0.14, -0.34 - state.carveAbs * 0.20];
        rUpperArm.localRot = [0.30 - sway, -0.14, 0.34 + state.carveAbs * 0.20];
        lForearm.localRot  = [0.84, 0, 0];
        rForearm.localRot  = [0.84, 0, 0];
        lPole.localRot     = [-1.05, 0, 0];
        rPole.localRot     = [-1.05, 0, 0];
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
        if ((node === lSki || node === rSki) && skiVisualScale !== 1.0) {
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

    // Apparence complète : tenue, skis et finition visuelle des améliorations (local + multijoueur)
    function setAppearance(app) {
      if (!app) return;
      const c = app.char, sk = app.ski, lv = app.level || 0;
      const allAcc = [accPom, accRoll, accPilotHead, accPilotPack, accKabuto, accKatanas, accAstroHead, accAstroVisor, accAstroPack, accCrown, accCape];
      for (const n of allAcc) n.hidden = true;
      backpack.hidden = false;
      goggles.hidden = false;

      if (c) {
        torso.color = c.jacket; lUpperArm.color = c.jacket; rUpperArm.color = c.jacket;
        root.color = c.pants; lThigh.color = c.pants; rThigh.color = c.pants;
        head.color = c.helmet;
        goggles.color = lv >= 14 ? [0.95, 0.78, 0.26] : c.goggles;

        const m = c.model || 'classic';
        if (m === 'sherpa') { accPom.hidden = false; accRoll.hidden = false; backpack.hidden = true; }
        else if (m === 'pilote') { accPilotHead.hidden = false; accPilotPack.hidden = false; backpack.hidden = true; }
        else if (m === 'samourai') { accKabuto.hidden = false; accKatanas.hidden = false; backpack.hidden = true; }
        else if (m === 'astronaut') { accAstroHead.hidden = false; accAstroVisor.hidden = false; accAstroPack.hidden = false; backpack.hidden = true; goggles.hidden = true; }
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
      const pCol = lv >= 10 ? [0.94, 0.78, 0.28] : (lv >= 4 ? [0.90, 0.94, 0.99] : poleCol);
      lPole.color = pCol; rPole.color = pCol;
      skiVisualScale = 1.0 + Math.min(20, lv) * 0.008;
    }

    function setTint(jacket, ski) {
      torso.color = jacket; lUpperArm.color = jacket; rUpperArm.color = jacket;
      lSki.color = ski; rSki.color = ski;
    }

    function getSkiContactWorld(isLeft) {
      const m = (isLeft ? lSki : rSki).worldMatrix;
      return [m[12], m[13], m[14]];
    }

    function getHeadlampWorld(outPos, outDir) {
      const m = head.worldMatrix;
      // Front du casque en repère local tête : (0, +0.20, -0.14)
      outPos[0] = m[12] + m[4] * 0.20 - m[8] * 0.14;
      outPos[1] = m[13] + m[5] * 0.20 - m[9] * 0.14;
      outPos[2] = m[14] + m[6] * 0.20 - m[10] * 0.14;
      // Direction frontale attachée à la tête (-Z local, légère inclinaison -0.24 Y local)
      const dx = -m[8] * 0.97 - m[4] * 0.24;
      const dy = -m[9] * 0.97 - m[5] * 0.24;
      const dz = -m[10] * 0.97 - m[6] * 0.24;
      const inv = 1 / (Math.hypot(dx, dy, dz) || 1);
      outDir[0] = dx * inv;
      outDir[1] = dy * inv;
      outDir[2] = dz * inv;
    }

    return {
      updatePose,
      updateWorldMatrices,
      render,
      renderShadow,
      setTint,
      setAppearance,
      getSkiContactWorld,
      getHeadlampWorld
    };
  }

  return { buildHierarchy };
})();
