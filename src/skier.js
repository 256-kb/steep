/* src/skier.js — 16-node articulated 3D freeride skier with hierarchical pose & grab animations */
const AlpineSkier = (() => {
  // Build clean indexed box/tapered limb geometry for skier parts (stride 6: pos3 + norm3)
  function makeBoxMesh(sx, sy, sz, ox = 0, oy = 0, oz = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const verts = [];
    const indices = [];
    const faces = [
      { n: [0, 0, 1],  pts: [[-hx,-hy,hz], [hx,-hy,hz], [hx,hy,hz], [-hx,hy,hz]] },
      { n: [0, 0, -1], pts: [[hx,-hy,-hz], [-hx,-hy,-hz], [-hx,hy,-hz], [hx,hy,-hz]] },
      { n: [-1, 0, 0], pts: [[-hx,-hy,-hz], [-hx,-hy,hz], [-hx,hy,hz], [-hx,hy,-hz]] },
      { n: [1, 0, 0],  pts: [[hx,-hy,hz], [hx,-hy,-hz], [hx,hy,-hz], [hx,hy,hz]] },
      { n: [0, 1, 0],  pts: [[-hx,hy,hz], [hx,hy,hz], [hx,hy,-hz], [-hx,hy,-hz]] },
      { n: [0, -1, 0], pts: [[-hx,-hy,-hz], [hx,-hy,-hz], [hx,-hy,hz], [-hx,-hy,hz]] }
    ];
    for (const f of faces) {
      const b = verts.length / 6;
      for (const p of f.pts) {
        verts.push(p[0] + ox, p[1] + oy, p[2] + oz, f.n[0], f.n[1], f.n[2]);
      }
      indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // Twin-tip freeride ski with upturned nose and tail
  function makeSkiMesh() {
    const segs = [
      { z:  0.96, y: 0.085, w: 0.055 }, // tail tip
      { z:  0.76, y: 0.025, w: 0.068 },
      { z:  0.00, y: 0.022, w: 0.062 }, // waist under boot
      { z: -0.78, y: 0.025, w: 0.072 },
      { z: -1.04, y: 0.115, w: 0.058 }  // upturned powder shovel tip
    ];
    const verts = [];
    const indices = [];
    const thickness = 0.024;
    for (let i = 0; i < segs.length - 1; i++) {
      const a = segs[i], b = segs[i + 1];
      const boxFaces = [
        // Top
        { n: [0, 1, 0], pts: [[-a.w, a.y, a.z], [a.w, a.y, a.z], [b.w, b.y, b.z], [-b.w, b.y, b.z]] },
        // Bottom
        { n: [0, -1, 0], pts: [[-b.w, b.y - thickness, b.z], [b.w, b.y - thickness, b.z], [a.w, a.y - thickness, a.z], [-a.w, a.y - thickness, a.z]] },
        // Left
        { n: [-1, 0, 0], pts: [[-b.w, b.y - thickness, b.z], [-a.w, a.y - thickness, a.z], [-a.w, a.y, a.z], [-b.w, b.y, b.z]] },
        // Right
        { n: [1, 0, 0], pts: [[a.w, a.y - thickness, a.z], [b.w, b.y - thickness, b.z], [b.w, b.y, b.z], [a.w, a.y, a.z]] }
      ];
      for (const f of boxFaces) {
        const base = verts.length / 6;
        for (const p of f.pts) verts.push(p[0], p[1], p[2], f.n[0], f.n[1], f.n[2]);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function createNode(name, mesh, color, spec, emissive = 0.0) {
    return {
      name,
      mesh,
      color,
      spec,
      emissive,
      vao: null,
      indexCount: 0,
      localPos: [0, 0, 0],
      localRot: [0, 0, 0], // X, Y, Z Euler applied Y -> X -> Z
      worldMatrix: AlpineMath.mat4Create(),
      children: []
    };
  }

  function buildHierarchy(gl) {
    const suitOrange = [0.96, 0.35, 0.12];
    const jacketNavy = [0.11, 0.17, 0.25];
    const pantDark   = [0.14, 0.17, 0.22];
    const packGrey   = [0.22, 0.26, 0.31];
    const helmetWht  = [0.93, 0.96, 0.99];
    const goggleCyan = [0.18, 0.78, 0.98];
    const gloveCol   = [0.14, 0.14, 0.16];
    const bootCol    = [0.85, 0.89, 0.94];
    const skiCol     = [0.98, 0.38, 0.14];
    const poleCol    = [0.76, 0.80, 0.85];

    // 16 distinct articulated parts
    const root = createNode('pelvis', makeBoxMesh(0.38, 0.22, 0.26), pantDark, 0.12);
    const torso = createNode('torso', makeBoxMesh(0.42, 0.52, 0.26, 0, 0.26, 0), suitOrange, 0.16);
    const chestTrim = createNode('chestTrim', makeBoxMesh(0.435, 0.14, 0.275, 0, 0.39, 0), jacketNavy, 0.16);
    const backpack = createNode('backpack', makeBoxMesh(0.28, 0.38, 0.15, 0, 0.29, 0.19), packGrey, 0.15);

    const head = createNode('head', makeBoxMesh(0.25, 0.26, 0.27, 0, 0.13, 0), helmetWht, 0.65);
    const goggles = createNode('goggles', makeBoxMesh(0.22, 0.095, 0.08, 0, 0.135, -0.125), goggleCyan, 0.96, 0.08);

    const lUpperArm = createNode('lUpperArm', makeBoxMesh(0.13, 0.30, 0.13, 0, -0.13, 0), suitOrange, 0.15);
    const lForearm  = createNode('lForearm',  makeBoxMesh(0.11, 0.28, 0.11, 0, -0.13, 0), gloveCol, 0.22);
    const lPole     = createNode('lPole',     makeBoxMesh(0.022, 1.15, 0.022, 0, -0.45, -0.05), poleCol, 0.82);

    const rUpperArm = createNode('rUpperArm', makeBoxMesh(0.13, 0.30, 0.13, 0, -0.13, 0), suitOrange, 0.15);
    const rForearm  = createNode('rForearm',  makeBoxMesh(0.11, 0.28, 0.11, 0, -0.13, 0), gloveCol, 0.22);
    const rPole     = createNode('rPole',     makeBoxMesh(0.022, 1.15, 0.022, 0, -0.45, -0.05), poleCol, 0.82);

    const lThigh = createNode('lThigh', makeBoxMesh(0.16, 0.42, 0.17, 0, -0.20, 0), pantDark, 0.12);
    const lShin  = createNode('lShin',  makeBoxMesh(0.14, 0.42, 0.16, 0, -0.20, 0), bootCol, 0.42);
    const lSki   = createNode('lSki',   makeSkiMesh(), skiCol, 0.62);

    const rThigh = createNode('rThigh', makeBoxMesh(0.16, 0.42, 0.17, 0, -0.20, 0), pantDark, 0.12);
    const rShin  = createNode('rShin',  makeBoxMesh(0.14, 0.42, 0.16, 0, -0.20, 0), bootCol, 0.42);
    const rSki   = createNode('rSki',   makeSkiMesh(), skiCol, 0.62);

    // Hierarchy links
    root.children.push(torso, lThigh, rThigh);
    torso.localPos = [0, 0.09, 0];
    torso.children.push(chestTrim, backpack, head, lUpperArm, rUpperArm);

    head.localPos = [0, 0.54, -0.01];
    head.children.push(goggles);

    lUpperArm.localPos = [-0.26, 0.46, 0];
    lUpperArm.children.push(lForearm);
    lForearm.localPos = [0, -0.26, 0];
    lForearm.children.push(lPole);
    lPole.localPos = [0, -0.24, -0.03];

    rUpperArm.localPos = [0.26, 0.46, 0];
    rUpperArm.children.push(rForearm);
    rForearm.localPos = [0, -0.26, 0];
    rForearm.children.push(rPole);
    rPole.localPos = [0, -0.24, -0.03];

    lThigh.localPos = [-0.14, -0.04, 0];
    lThigh.children.push(lShin);
    lShin.localPos = [0, -0.39, 0];
    lShin.children.push(lSki);
    lSki.localPos = [0, -0.42, -0.03];

    rThigh.localPos = [0.14, -0.04, 0];
    rThigh.children.push(rShin);
    rShin.localPos = [0, -0.39, 0];
    rShin.children.push(rSki);
    rSki.localPos = [0, -0.42, -0.03];

    // Upload VAOs cleanly (and unbind VAO after setup!)
    const allNodes = [];
    function uploadNode(node) {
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
      for (const ch of node.children) uploadNode(ch);
    }
    uploadNode(root);

    const tempMat = AlpineMath.mat4Create();
    const baseMat = AlpineMath.mat4Create();

    // Smoothed pose state
    const anim = {
      kneeBend: 0.35,
      torsoLean: 0.25,
      torsoTwist: 0,
      armSpread: 0.3,
      grabBlend: 0,
      edgeTilt: 0,
      crashAngle: 0
    };

    function updatePose(state, dt) {
      const targetKnee = state.grounded
        ? (state.tuck ? 0.85 : (state.chargeJump > 0 ? 0.72 + state.chargeJump * 0.25 : 0.32 + state.compression * 0.45))
        : (state.grabType ? 1.05 : 0.55);

      const targetTorsoLean = state.grounded
        ? (state.tuck ? -0.78 : (state.brake > 0.2 ? 0.15 : -0.22 - state.carveAbs * 0.12))
        : (state.grabType ? -0.72 : -0.28);

      anim.kneeBend = AlpineMath.damp(anim.kneeBend, targetKnee, 14, dt);
      anim.torsoLean = AlpineMath.damp(anim.torsoLean, targetTorsoLean, 12, dt);
      anim.torsoTwist = AlpineMath.damp(anim.torsoTwist, -state.steer * 0.24, 12, dt);
      anim.edgeTilt = AlpineMath.damp(anim.edgeTilt, state.carveTilt, 14, dt);
      anim.grabBlend = AlpineMath.damp(anim.grabBlend, state.grabType ? 1 : 0, 16, dt);
      anim.crashAngle = AlpineMath.damp(anim.crashAngle, state.crashed ? 1.35 : 0, 10, dt);

      const pelvisY = 0.86 - anim.kneeBend * 0.26 - (state.crashed ? 0.55 : 0);
      root.localPos[0] = 0;
      root.localPos[1] = pelvisY;
      root.localPos[2] = 0;
      root.localRot[0] = state.crashed ? anim.crashAngle : 0;
      root.localRot[1] = state.brake > 0.25 ? state.brakeYaw : 0;
      root.localRot[2] = state.crashed ? 0.65 : -anim.edgeTilt * 0.78;

      // Knees bend forward (+X bends thigh forward, -X bends shin backward)
      const thighFlex = anim.kneeBend * 0.85;
      const shinFlex = -anim.kneeBend * 1.55;
      lThigh.localRot = [thighFlex, 0, -0.03];
      rThigh.localRot = [thighFlex, 0,  0.03];
      lShin.localRot  = [shinFlex, 0, 0];
      rShin.localRot  = [shinFlex, 0, 0];

      // Skis stay flat to snow or tweaked in air
      const skiPitch = -(thighFlex + shinFlex);
      const airTweak = (!state.grounded && state.grabType === 'method') ? 0.42 : 0;
      lSki.localRot = [skiPitch, state.brake > 0.25 ? 0.12 : 0, -anim.edgeTilt * 0.2 + airTweak];
      rSki.localRot = [skiPitch, state.brake > 0.25 ? -0.12 : 0, -anim.edgeTilt * 0.2 + airTweak];

      // Upper body counter-lean & aero tuck
      torso.localRot = [anim.torsoLean, anim.torsoTwist, anim.edgeTilt * 0.25];
      head.localRot  = [-anim.torsoLean * 0.65, -anim.torsoTwist * 0.5, 0];

      // Arms & ski poles
      if (state.tuck && state.grounded) {
        // Aero schuss: arms tucked tightly in front, poles pointing backward
        lUpperArm.localRot = [0.75, 0.25, -0.22];
        rUpperArm.localRot = [0.75, -0.25, 0.22];
        lForearm.localRot  = [1.15, 0, 0];
        rForearm.localRot  = [1.15, 0, 0];
        lPole.localRot     = [-2.25, 0, 0];
        rPole.localRot     = [-2.25, 0, 0];
      } else if (!state.grounded && state.grabType) {
        // Grab poses
        if (state.grabType === 'mute') {
          lUpperArm.localRot = [1.05, -0.45, 0.25];
          lForearm.localRot  = [0.55, 0, 0];
          rUpperArm.localRot = [-0.2, 0, 0.85];
          rForearm.localRot  = [0.4, 0, 0];
        } else if (state.grabType === 'method') {
          lUpperArm.localRot = [0.25, 0.2, -0.65];
          lForearm.localRot  = [0.7, 0, 0];
          rUpperArm.localRot = [0.35, -0.25, 0.65];
          rForearm.localRot  = [0.75, 0, 0];
        } else {
          // Tail grab
          lUpperArm.localRot = [-0.65, 0.2, -0.3];
          lForearm.localRot  = [0.45, 0, 0];
          rUpperArm.localRot = [0.4, 0, 0.78];
          rForearm.localRot  = [0.5, 0, 0];
        }
        lPole.localRot = [-0.55, 0, 0];
        rPole.localRot = [-0.55, 0, 0];
      } else {
        // Dynamic freeride arms & pole balance
        const sway = Math.sin(state.runTime * 4.2) * 0.06 * (state.grounded ? 1 : 0);
        lUpperArm.localRot = [0.32 + sway, 0.15, -0.38 - state.carveAbs * 0.22];
        rUpperArm.localRot = [0.32 - sway, -0.15, 0.38 + state.carveAbs * 0.22];
        lForearm.localRot  = [0.85, 0, 0];
        rForearm.localRot  = [0.85, 0, 0];
        lPole.localRot     = [-1.05, 0, 0];
        rPole.localRot     = [-1.05, 0, 0];
      }
    }

    function updateWorldMatrices(worldBasisMat) {
      AlpineMath.mat4Copy(baseMat, worldBasisMat);

      function traverse(node, parentMat) {
        AlpineMath.mat4Identity(tempMat);
        AlpineMath.mat4Translate(tempMat, tempMat, node.localPos[0], node.localPos[1], node.localPos[2]);
        if (node.localRot[1]) AlpineMath.mat4RotateY(tempMat, tempMat, node.localRot[1]);
        if (node.localRot[0]) AlpineMath.mat4RotateX(tempMat, tempMat, node.localRot[0]);
        if (node.localRot[2]) AlpineMath.mat4RotateZ(tempMat, tempMat, node.localRot[2]);
        AlpineMath.mat4Multiply(node.worldMatrix, parentMat, tempMat);
        for (const ch of node.children) traverse(ch, node.worldMatrix);
      }

      traverse(root, baseMat);
    }

    function render(gl, program, uModelLoc, uColorLoc, uSpecLoc, uEmissiveLoc, skipHeadForGoPro = false) {
      for (let i = 0; i < allNodes.length; i++) {
        const n = allNodes[i];
        if (skipHeadForGoPro && (n.name === 'head' || n.name === 'goggles' || n.name === 'torso' || n.name === 'backpack' || n.name === 'chestTrim')) {
          continue;
        }
        gl.uniformMatrix4fv(uModelLoc, false, n.worldMatrix);
        if (uColorLoc) gl.uniform3fv(uColorLoc, n.color);
        if (uSpecLoc) gl.uniform1f(uSpecLoc, n.spec);
        if (uEmissiveLoc) gl.uniform1f(uEmissiveLoc, n.emissive);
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

    function getSkiContactWorld(isLeft) {
      const m = (isLeft ? lSki : rSki).worldMatrix;
      return [m[12], m[13], m[14]];
    }

    function getHeadEyeWorld() {
      const m = head.worldMatrix;
      // Forward in skier local space is -Z, up is +Y
      return {
        pos: [m[12] - m[8] * 0.14 + m[4] * 0.15, m[13] - m[9] * 0.14 + m[5] * 0.15, m[14] - m[10] * 0.14 + m[6] * 0.15],
        fwd: [-m[8], -m[9], -m[10]],
        up:  [m[4], m[5], m[6]]
      };
    }

    return {
      updatePose,
      updateWorldMatrices,
      render,
      renderShadow,
      getSkiContactWorld,
      getHeadEyeWorld
    };
  }

  return { buildHierarchy };
})();
