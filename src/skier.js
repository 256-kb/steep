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

  // Sleek freeride twin-tip ski
  function makeSkiMesh() {
    const segs = [
      { z:  0.94, y: 0.075, w: 0.052 },
      { z:  0.72, y: 0.022, w: 0.064 },
      { z:  0.00, y: 0.018, w: 0.058 },
      { z: -0.76, y: 0.022, w: 0.068 },
      { z: -1.04, y: 0.115, w: 0.054 }
    ];
    const verts = [];
    const indices = [];
    const th = 0.022;
    for (let i = 0; i < segs.length - 1; i++) {
      const a = segs[i], b = segs[i + 1];
      const faces = [
        { n: [0, 1, 0], pts: [[-a.w, a.y, a.z], [a.w, a.y, a.z], [b.w, b.y, b.z], [-b.w, b.y, b.z]] },
        { n: [0, -1, 0], pts: [[-b.w, b.y - th, b.z], [b.w, b.y - th, b.z], [a.w, a.y - th, a.z], [-a.w, a.y - th, a.z]] },
        { n: [-1, 0, 0], pts: [[-b.w, b.y - th, b.z], [-a.w, a.y - th, a.z], [-a.w, a.y, a.z], [-b.w, b.y, b.z]] },
        { n: [1, 0, 0], pts: [[a.w, a.y - th, a.z], [b.w, b.y - th, b.z], [b.w, b.y, b.z], [a.w, a.y, a.z]] }
      ];
      for (const f of faces) {
        const base = verts.length / 6;
        for (const p of f.pts) verts.push(p[0], p[1], p[2], f.n[0], f.n[1], f.n[2]);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function createNode(name, mesh, color, spec) {
    return {
      name, mesh, color, spec,
      vao: null, indexCount: 0,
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
      root.localRot = [state.tumbling > 0 ? anim.tumble : 0, state.brake > 0.2 ? state.brakeYaw : 0, state.tumbling > 0 ? 0.55 : -anim.edge * 0.76];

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
      head.localRot  = [-anim.lean * 0.62, -anim.twist * 0.45, 0];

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
        if (skipHeadForGoPro && (n.name === 'head' || n.name === 'goggles' || n.name === 'torso' || n.name === 'collar' || n.name === 'backpack')) {
          continue;
        }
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
      if (c) {
        torso.color = c.jacket;
        lUpperArm.color = c.jacket;
        rUpperArm.color = c.jacket;
        root.color = c.pants;
        lThigh.color = c.pants;
        rThigh.color = c.pants;
        head.color = c.helmet;
        goggles.color = lv >= 14 ? [0.95, 0.78, 0.26] : c.goggles;
      }
      if (sk) {
        lSki.color = sk.color;
        rSki.color = sk.color;
        const sp = Math.min(1.0, (sk.spec || 0.65) + lv * 0.015);
        lSki.spec = sp;
        rSki.spec = sp;
      }
      // Détails visibles des améliorations (bâtons chrome/or + skis légèrement plus affûtés)
      const pCol = lv >= 10 ? [0.94, 0.78, 0.28] : (lv >= 4 ? [0.90, 0.94, 0.99] : poleCol);
      lPole.color = pCol;
      rPole.color = pCol;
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

    return {
      updatePose,
      updateWorldMatrices,
      render,
      renderShadow,
      setTint,
      setAppearance,
      getSkiContactWorld
    };
  }

  return { buildHierarchy };
})();
