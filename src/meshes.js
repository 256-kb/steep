/* src/meshes.js — Detailed procedural 3D alpine meshes (spruces, granite rocks, chalets, chairlifts, snowpark rails & kickers) */
const AlpineMeshes = (() => {
  class MeshBuilder {
    constructor() {
      this.verts = [];
      this.indices = [];
    }

    addTriangle(p0, p1, p2, col, spec = 0.1, emissive = 0.0) {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      const base = this.verts.length / 11;
      const pts = [p0, p1, p2];
      for (let i = 0; i < 3; i++) {
        this.verts.push(
          pts[i][0], pts[i][1], pts[i][2],
          nx, ny, nz,
          col[0], col[1], col[2],
          spec, emissive
        );
      }
      this.indices.push(base, base + 1, base + 2);
    }

    addQuad(p0, p1, p2, p3, col, spec = 0.1, emissive = 0.0) {
      this.addTriangle(p0, p1, p2, col, spec, emissive);
      this.addTriangle(p0, p2, p3, col, spec, emissive);
    }

    addSmoothTriangle(p0, n0, u0, p1, n1, u1, p2, n2, u2, col, emissive = 0.0) {
      const base = this.verts.length / 11;
      const pts = [p0, p1, p2];
      const nms = [n0, n1, n2];
      const us  = [u0, u1, u2];
      for (let i = 0; i < 3; i++) {
        const n = nms[i];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.verts.push(
          pts[i][0], pts[i][1], pts[i][2],
          n[0] / l, n[1] / l, n[2] / l,
          col[0], col[1], col[2],
          us[i], emissive
        );
      }
      this.indices.push(base, base + 1, base + 2);
    }

    addSmoothQuad(p0, n0, u0, p1, n1, u1, p2, n2, u2, p3, n3, u3, col, emissive = 0.0) {
      this.addSmoothTriangle(p0, n0, u0, p1, n1, u1, p2, n2, u2, col, emissive);
      this.addSmoothTriangle(p0, n0, u0, p2, n2, u2, p3, n3, u3, col, emissive);
    }

    addBox(cx, cy, cz, sx, sy, sz, col, spec = 0.1, emissive = 0.0, topCol = null) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const v = [
        [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
        [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
        [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
        [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz]
      ];
      this.addQuad(v[0], v[1], v[2], v[3], col, spec, emissive);
      this.addQuad(v[5], v[4], v[7], v[6], col, spec, emissive);
      this.addQuad(v[4], v[0], v[3], v[7], col, spec, emissive);
      this.addQuad(v[1], v[5], v[6], v[2], col, spec, emissive);
      this.addQuad(v[3], v[2], v[6], v[7], topCol || col, spec, emissive);
      this.addQuad(v[4], v[5], v[1], v[0], col, spec, emissive);
    }

    addCylinder(cx, y0, y1, cz, rBottom, rTop, segs, col, spec = 0.1, emissive = 0.0) {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p0 = [cx + c0 * rBottom, y0, cz + s0 * rBottom];
        const p1 = [cx + c1 * rBottom, y0, cz + s1 * rBottom];
        const p2 = [cx + c1 * rTop, y1, cz + s1 * rTop];
        const p3 = [cx + c0 * rTop, y1, cz + s0 * rTop];
        this.addQuad(p0, p3, p2, p1, col, spec, emissive);
      }
    }

    toData() {
      return {
        vertices: new Float32Array(this.verts),
        indices: new Uint16Array(this.indices),
        indexCount: this.indices.length
      };
    }
  }

  function createPineTreeMesh() {
    const mb = new MeshBuilder();
    const trunkCol = [0.23, 0.16, 0.11];
    const pineDeep = [0.06, 0.18, 0.12];
    const pineMid  = [0.10, 0.25, 0.16];
    const pineTip  = [0.13, 0.31, 0.20];
    const snowCol  = [0.92, 0.96, 1.00];

    // Tronc alpin avec base évasée ancrée profondément dans la pente
    mb.addCylinder(0, -2.8, 0.8, 0, 0.50, 0.34, 7, trunkCol, 0.05, 0);
    mb.addCylinder(0,  0.8, 3.6, 0, 0.34, 0.15, 7, trunkCol, 0.05, 0);

    // 7 couronnes asymétriques en étoile, sans aucune superposition de faces (zéro z-fighting)
    const tiers = [
      { yBase: 1.6,  yTip: 4.9,  r: 2.75, segs: 12, droop: 0.55 },
      { yBase: 3.1,  yTip: 6.3,  r: 2.38, segs: 10, droop: 0.46 },
      { yBase: 4.6,  yTip: 7.6,  r: 1.98, segs: 10, droop: 0.38 },
      { yBase: 6.0,  yTip: 8.8,  r: 1.56, segs: 9,  droop: 0.30 },
      { yBase: 7.3,  yTip: 9.9,  r: 1.16, segs: 8,  droop: 0.23 },
      { yBase: 8.5,  yTip: 10.9, r: 0.78, segs: 7,  droop: 0.16 },
      { yBase: 9.6,  yTip: 12.0, r: 0.42, segs: 6,  droop: 0.09 }
    ];

    for (let t = 0; t < tiers.length; t++) {
      const tr = tiers[t];
      const tip = [0, tr.yTip, 0];
      const under = [0, tr.yBase + 0.16, 0];
      const lowRing = [];
      const midRing = [];
      const tierCol = t >= 4 ? pineTip : pineMid;

      for (let i = 0; i < tr.segs; i++) {
        const a = (i / tr.segs) * Math.PI * 2 + t * 0.47;
        const sc = (i % 2 === 0) ? (1.10 + ((i + t) % 3) * 0.04) : 0.76;
        const r = tr.r * sc;
        const d = tr.droop * sc;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y0 = tr.yBase - d;
        lowRing.push([x, y0, z]);
        const f = 0.44 + (t / tiers.length) * 0.10;
        midRing.push([x * (1 - f), y0 + (tr.yTip - y0) * f, z * (1 - f)]);
      }

      for (let i = 0; i < tr.segs; i++) {
        const j = (i + 1) % tr.segs;
        mb.addTriangle(lowRing[i], lowRing[j], under, pineDeep, 0.05, 0);
        mb.addQuad(lowRing[j], lowRing[i], midRing[i], midRing[j], tierCol, 0.08, 0);
        mb.addTriangle(midRing[j], midRing[i], tip, snowCol, 0.24, 0);
      }
    }
    return mb.toData();
  }

  function createPineTreeLodMesh() {
    const mb = new MeshBuilder();
    const trunkCol = [0.23, 0.16, 0.11];
    const pineMid  = [0.10, 0.25, 0.16];
    const snowCol  = [0.92, 0.96, 1.00];

    mb.addCylinder(0, -2.5, 2.2, 0, 0.42, 0.20, 4, trunkCol, 0.05, 0);
    const tiers = [
      { yBase: 1.4, yTip: 7.4,  r: 2.75, segs: 5 },
      { yBase: 5.4, yTip: 12.0, r: 1.85, segs: 5 }
    ];
    for (let t = 0; t < tiers.length; t++) {
      const tr = tiers[t];
      const tip = [0, tr.yTip, 0];
      const lowRing = [];
      const midRing = [];
      for (let i = 0; i < tr.segs; i++) {
        const a = (i / tr.segs) * Math.PI * 2 + t * 0.6;
        const x = Math.cos(a) * tr.r, z = Math.sin(a) * tr.r;
        lowRing.push([x, tr.yBase, z]);
        const f = 0.50;
        midRing.push([x * (1 - f), tr.yBase + (tr.yTip - tr.yBase) * f, z * (1 - f)]);
      }
      for (let i = 0; i < tr.segs; i++) {
        const j = (i + 1) % tr.segs;
        mb.addQuad(lowRing[j], lowRing[i], midRing[i], midRing[j], pineMid, 0.08, 0);
        mb.addTriangle(midRing[j], midRing[i], tip, snowCol, 0.22, 0);
      }
    }
    return mb.toData();
  }

  function createRockMesh(seed = 19) {
    const t = (1 + Math.sqrt(5)) / 2;
    const baseV = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ];
    const baseF = [
      [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
      [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
      [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
      [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]
    ];

    const verts = baseV.map(v => {
      const l = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / l, v[1] / l, v[2] / l];
    });
    const cache = new Map();
    function mid(a, b) {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (cache.has(k)) return cache.get(k);
      const va = verts[a], vb = verts[b];
      let x = (va[0] + vb[0]) * 0.5, y = (va[1] + vb[1]) * 0.5, z = (va[2] + vb[2]) * 0.5;
      const l = Math.hypot(x, y, z) || 1;
      const idx = verts.length;
      verts.push([x / l, y / l, z / l]);
      cache.set(k, idx);
      return idx;
    }

    const faces = [];
    for (const [a, b, c] of baseF) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }

    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      const n = AlpineMath.noise2D(v[0] * 2.0 + seed, v[2] * 2.0 - seed) * 0.25;
      v[0] *= 1.24 + n;
      v[1] = v[1] * (0.82 + Math.abs(n) * 0.5);
      v[2] *= 1.15 - n * 0.5;
      if (v[1] < -0.55) v[1] = -0.55;
    }

    const mb = new MeshBuilder();
    const dark = [0.25, 0.28, 0.34];
    const light = [0.42, 0.45, 0.50];
    const snow = [0.92, 0.96, 0.99];

    for (const [ia, ib, ic] of faces) {
      const p0 = verts[ia], p1 = verts[ib], p2 = verts[ic];
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      let ny = uz * vx - ux * vz;
      const len = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx) || 1;
      ny /= len;

      const base = p0[1] > 0 ? light : dark;
      const sm = AlpineMath.smoothstep(0.45, 0.72, ny);
      const col = [
        AlpineMath.lerp(base[0], snow[0], sm),
        AlpineMath.lerp(base[1], snow[1], sm),
        AlpineMath.lerp(base[2], snow[2], sm)
      ];
      mb.addTriangle(p0, p1, p2, col, sm * 0.22 + 0.08, 0);
    }
    return mb.toData();
  }

  function createChaletMesh() {
    const mb = new MeshBuilder();
    const stone = [0.36, 0.39, 0.44];
    const wood = [0.45, 0.29, 0.17];
    const woodDark = [0.27, 0.16, 0.10];
    const shutter = [0.58, 0.18, 0.14];
    const snow = [0.93, 0.96, 1.0];
    const win = [1.0, 0.78, 0.40];

    // Stone base + timber upper floor
    mb.addBox(0, -0.8, 0, 5.1, 4.4, 6.1, stone, 0.08, 0);
    mb.addBox(0, 2.3, 0, 4.7, 1.95, 5.7, wood, 0.10, 0);
    // Corner log trim beams
    for (const sx of [-2.36, 2.36]) {
      for (const sz of [-2.86, 2.86]) {
        mb.addBox(sx, 2.3, sz, 0.18, 2.0, 0.18, woodDark, 0.08, 0);
      }
    }
    // Front wooden balcony + railing
    mb.addBox(0, 1.48, 3.35, 4.5, 0.16, 1.0, woodDark, 0.10, 0);
    mb.addBox(0, 2.12, 3.82, 4.5, 0.08, 0.08, wood, 0.10, 0);
    for (const bx of [-2.1, -1.05, 0, 1.05, 2.1]) {
      mb.addBox(bx, 1.82, 3.82, 0.08, 0.62, 0.08, woodDark, 0.08, 0);
    }
    // Warm glowing windows + alpine shutters
    for (const wx of [-1.1, 1.1]) {
      mb.addBox(wx, 2.40,  2.88, 0.85, 0.82, 0.08, win, 0.4, 1.0);
      mb.addBox(wx - 0.52, 2.40, 2.89, 0.16, 0.84, 0.06, shutter, 0.12, 0);
      mb.addBox(wx + 0.52, 2.40, 2.89, 0.16, 0.84, 0.06, shutter, 0.12, 0);
      mb.addBox(wx, 2.40, -2.88, 0.85, 0.82, 0.08, win, 0.4, 0.9);
    }
    // Entrance door on lower stone facade
    mb.addBox(0, 0.55, 3.07, 0.92, 1.55, 0.08, woodDark, 0.12, 0);

    // Gable triangles + chimney
    mb.addTriangle([-2.35, 3.25, 2.85], [2.35, 3.25, 2.85], [0, 4.98, 2.85], wood, 0.08, 0);
    mb.addTriangle([2.35, 3.25, -2.85], [-2.35, 3.25, -2.85], [0, 4.98, -2.85], wood, 0.08, 0);
    mb.addBox(1.25, 4.75, -0.8, 0.72, 1.7, 0.72, stone, 0.10, 0);
    mb.addBox(1.25, 5.65, -0.8, 0.84, 0.14, 0.84, snow, 0.22, 0);

    // Pitched roof + thick alpine snow cap
    const ex = 3.15, ey = 2.95, ry = 5.22, rz = 3.65;
    mb.addQuad([-ex, ey, rz], [0, ry, rz], [0, ry, -rz], [-ex, ey, -rz], woodDark, 0.1, 0);
    mb.addQuad([0, ry, rz], [ex, ey, rz], [ex, ey, -rz], [0, ry, -rz], woodDark, 0.1, 0);
    mb.addQuad([-ex - 0.06, ey + 0.28, rz + 0.06], [0, ry + 0.28, rz + 0.06], [0, ry + 0.28, -rz - 0.06], [-ex - 0.06, ey + 0.28, -rz - 0.06], snow, 0.22, 0);
    mb.addQuad([0, ry + 0.28, rz + 0.06], [ex + 0.06, ey + 0.28, rz + 0.06], [ex + 0.06, ey + 0.28, -rz - 0.06], [0, ry + 0.28, -rz - 0.06], snow, 0.22, 0);
    return mb.toData();
  }

  function createParticleMesh() {
    const verts = new Float32Array([
      0, 1, 0,  1, 0, 0,  0, 0, 1,  -1, 0, 0,  0, 0, -1,  0, -1, 0
    ]);
    const indices = new Uint16Array([
      0,1,2, 0,2,3, 0,3,4, 0,4,1,
      5,2,1, 5,3,2, 5,4,3, 5,1,4
    ]);
    return { vertices: verts, indices, indexCount: indices.length };
  }

  function createPylonMesh() {
    const mb = new MeshBuilder();
    const concrete = [0.46, 0.49, 0.53];
    const steel    = [0.22, 0.25, 0.29];
    const steelLt  = [0.58, 0.62, 0.67];
    const wheelCol = [0.14, 0.16, 0.19];
    const accent   = [0.90, 0.34, 0.15];
    const beacon   = [1.0, 0.45, 0.15];

    // Deep concrete foundation + steel base collar
    mb.addBox(0, -0.7, 0, 1.8, 2.6, 1.8, concrete, 0.08, 0);
    mb.addBox(0,  0.65, 0, 1.15, 0.22, 1.15, steel, 0.35, 0);
    // Tapered galvanized steel mast
    mb.addCylinder(0, 0.5, 10.75, 0, 0.38, 0.22, 8, steelLt, 0.34, 0);
    // Maintenance ladder rails & rungs on mast side
    mb.addBox(-0.14, 5.5, 0.34, 0.035, 9.2, 0.035, steel, 0.3, 0);
    mb.addBox( 0.14, 5.5, 0.34, 0.035, 9.2, 0.035, steel, 0.3, 0);
    for (let ly = 1.4; ly <= 9.8; ly += 0.85) {
      mb.addBox(0, ly, 0.34, 0.28, 0.03, 0.03, steelLt, 0.3, 0);
    }
    // Main horizontal cross-arm + top service catwalk
    mb.addBox(0, 10.62, 0, 7.0, 0.30, 0.36, steel, 0.35, 0);
    mb.addBox(0, 10.35, 0, 0.95, 0.55, 0.48, steel, 0.32, 0);
    mb.addBox(0, 10.82, 0.46, 5.4, 0.06, 0.42, steelLt, 0.28, 0);
    mb.addBox(0, 11.42, 0.65, 5.4, 0.05, 0.05, accent, 0.28, 0);
    for (const rx of [-2.6, -1.3, 0, 1.3, 2.6]) {
      mb.addBox(rx, 11.12, 0.65, 0.05, 0.60, 0.05, steel, 0.3, 0);
    }
    // Angled diagonal struts
    for (const side of [-1, 1]) {
      const x0 = side * 0.22, y0 = 9.05;
      const x1 = side * 2.25, y1 = 10.52;
      const t = 0.085;
      mb.addQuad([x0, y0 - t, t], [x1, y1 - t, t], [x1, y1 + t, t], [x0, y0 + t, t], steel, 0.3, 0);
      mb.addQuad([x1, y1 - t, -t], [x0, y0 - t, -t], [x0, y0 + t, -t], [x1, y1 + t, -t], steel, 0.3, 0);
      mb.addQuad([x0, y0 + t, t], [x1, y1 + t, t], [x1, y1 + t, -t], [x0, y0 + t, -t], steelLt, 0.3, 0);
      mb.addQuad([x0, y0 - t, -t], [x1, y1 - t, -t], [x1, y1 - t, t], [x0, y0 - t, t], steel, 0.3, 0);
    }
    // Roller-battery rocker beams + 4 visible cable sheaves per side (exact cable height y = 11.0)
    for (const sx of [-3.1, 3.1]) {
      mb.addBox(sx, 10.82, 0, 0.24, 0.26, 2.15, steel, 0.42, 0);
      mb.addBox(sx, 11.04, 0, 0.30, 0.08, 1.90, accent, 0.30, 0);
      for (const wz of [-0.75, -0.25, 0.25, 0.75]) {
        mb.addBox(sx, 10.94, wz, 0.32, 0.24, 0.24, wheelCol, 0.55, 0);
      }
    }
    // Twin glowing night safety beacons
    mb.addBox(0, 11.12, 0, 0.22, 0.26, 0.22, beacon, 0.5, 0.95);
    return mb.toData();
  }

  function createChairMesh() {
    const mb = new MeshBuilder();
    const metal = [0.22, 0.25, 0.29];
    const steel = [0.58, 0.62, 0.68];
    const seat  = [0.13, 0.18, 0.27];
    const pad   = [0.88, 0.34, 0.18];

    // Detachable cable grip + spring housing centered at y = 0
    mb.addBox(0, 0.02, 0, 0.24, 0.26, 0.46, metal, 0.48, 0);
    mb.addBox(0, 0.02, 0, 0.28, 0.10, 0.22, steel, 0.65, 0);
    // Vertical hanger bar + curved frame
    mb.addCylinder(0, -2.05, -0.06, 0, 0.058, 0.058, 6, steel, 0.48, 0);
    mb.addBox(0, -2.05, 0.18, 0.11, 0.11, 0.42, metal, 0.44, 0);
    mb.addBox(0, -2.08, 0.36, 2.12, 0.11, 0.11, metal, 0.44, 0);
    // 4-seat contoured bench + individual seat dividers + ribbed backrest
    mb.addBox(0, -2.74, 0.08, 2.24, 0.14, 0.64, seat, 0.20, 0);
    mb.addBox(0, -2.34, 0.36, 2.24, 0.72, 0.12, seat, 0.20, 0);
    mb.addBox(0, -2.06, 0.35, 2.14, 0.16, 0.14, pad, 0.22, 0);
    for (const cx of [-0.55, 0.0, 0.55]) {
      mb.addBox(cx, -2.65, 0.08, 0.04, 0.06, 0.62, metal, 0.3, 0);
      mb.addBox(cx, -2.34, 0.30, 0.04, 0.62, 0.04, metal, 0.3, 0);
    }
    // Side armrests + lowered safety restraint bar (garde-corps) + footrest posts
    mb.addBox(-1.10, -2.52, 0.06, 0.07, 0.38, 0.58, metal, 0.38, 0);
    mb.addBox( 1.10, -2.52, 0.06, 0.07, 0.38, 0.58, metal, 0.38, 0);
    mb.addBox(0, -2.36, -0.24, 2.18, 0.055, 0.055, steel, 0.55, 0); // safety bar
    mb.addBox(-1.08, -2.26, -0.02, 0.05, 0.05, 0.50, steel, 0.5, 0);
    mb.addBox( 1.08, -2.26, -0.02, 0.05, 0.05, 0.50, steel, 0.5, 0);
    mb.addBox(-0.55, -2.74, -0.24, 0.045, 0.76, 0.045, metal, 0.4, 0);
    mb.addBox( 0.55, -2.74, -0.24, 0.045, 0.76, 0.045, metal, 0.4, 0);
    mb.addBox(0, -3.14, -0.24, 2.02, 0.06, 0.12, metal, 0.42, 0);
    return mb.toData();
  }

  function createCableMesh() {
    const mb = new MeshBuilder();
    const cable = [0.15, 0.17, 0.20];
    mb.addBox(0, 0, -37.5, 0.07, 0.07, 75.0, cable, 0.35, 0);
    return mb.toData();
  }

  function createCheckpointMesh() {
    const mb = new MeshBuilder();
    const poleCol = [0.92, 0.30, 0.16];
    const white   = [0.95, 0.97, 1.00];
    const baseCol = [0.18, 0.20, 0.24];
    const glowCol = [0.28, 0.88, 1.00];

    for (const sx of [-4.2, 4.2]) {
      // Weighted base pad + bicolored alpine competition pole
      mb.addBox(sx, -1.0, 0, 0.52, 2.4, 0.52, baseCol, 0.2, 0);
      mb.addCylinder(sx, 0.2, 1.85, 0, 0.085, 0.075, 8, poleCol, 0.35, 0.20);
      mb.addCylinder(sx, 1.85, 3.55, 0, 0.075, 0.065, 8, white, 0.35, 0.18);
      // Glowing beacon cap on each gate pole
      mb.addBox(sx, 3.66, 0, 0.18, 0.18, 0.18, glowCol, 0.6, 0.95);
      // Outward alpine wing flag
      const dir = sx < 0 ? -1 : 1;
      mb.addBox(sx + dir * 0.42, 2.75, 0, 0.72, 0.42, 0.05, poleCol, 0.25, 0.25);
    }
    // Tensioned overhead gate banner + racing stripes
    mb.addBox(0, 3.05, 0, 8.3, 0.58, 0.09, white, 0.22, 0.22);
    mb.addBox(0, 3.36, 0, 8.38, 0.11, 0.11, poleCol, 0.28, 0.35);
    mb.addBox(0, 2.74, 0, 8.38, 0.09, 0.11, glowCol, 0.35, 0.55);
    return mb.toData();
  }

  function createMarkerMesh() {
    const mb = new MeshBuilder();
    const dark = [0.16, 0.18, 0.22];
    const tip  = [0.92, 0.36, 0.15];
    const disc = [0.96, 0.98, 1.00];
    mb.addCylinder(0, -1.5, 1.7, 0, 0.048, 0.042, 6, dark, 0.2, 0);
    mb.addCylinder(0, 1.7, 2.38, 0, 0.044, 0.038, 6, tip, 0.28, 0.24);
    // Circular alpine piste-number disc at top
    mb.addBox(0, 2.32, 0, 0.26, 0.26, 0.05, tip, 0.30, 0.20);
    mb.addBox(0, 2.32, 0, 0.17, 0.17, 0.065, disc, 0.25, 0.15);
    return mb.toData();
  }

  function createSideNetMesh() {
    const mb = new MeshBuilder();
    const pole   = [0.16, 0.18, 0.22];
    const cap    = [0.96, 0.86, 0.22];
    const netCol = [0.95, 0.36, 0.10];
    const band   = [0.98, 0.55, 0.16];
    for (let i = 0; i <= 3; i++) {
      const z = -i * (10.0 / 3.0);
      mb.addCylinder(0, -1.6, 1.55, z, 0.042, 0.036, 6, pole, 0.25, 0);
      mb.addBox(0, 1.59, z, 0.08, 0.08, 0.08, cap, 0.3, 0.18);
    }
    for (const y of [0.22, 0.62, 1.02, 1.42]) {
      mb.addBox(0, y, -5.0, 0.04, 0.065, 10.0, y > 1.2 ? band : netCol, 0.2, 0.10);
    }
    for (let i = 1; i < 15; i++) {
      const z = -i * (10.0 / 15.0);
      mb.addBox(0, 0.82, z, 0.032, 1.20, 0.045, netCol, 0.18, 0.08);
    }
    return mb.toData();
  }

  function createTreeNetMesh() {
    const mb = new MeshBuilder();
    const pole   = [0.16, 0.18, 0.22];
    const netCol = [0.96, 0.34, 0.09];
    const band   = [0.98, 0.88, 0.22];
    const pts = [[-1.8, -0.35], [-0.9, 0.18], [0, 0.35], [0.9, 0.18], [1.8, -0.35]];
    for (let i = 0; i < pts.length; i++) {
      if (i % 2 === 0) mb.addCylinder(pts[i][0], -0.45, 1.50, pts[i][1], 0.045, 0.038, 6, pole, 0.25, 0);
      if (i < pts.length - 1) {
        const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        for (const y of [0.22, 0.62, 1.02, 1.38]) {
          const h = y > 1.2 ? 0.09 : 0.065;
          const col = y > 1.2 ? band : netCol;
          mb.addQuad([ax, y - h, az], [bx, y - h, bz], [bx, y + h, bz], [ax, y + h, az], col, 0.2, 0.12);
          mb.addQuad([bx, y - h, bz], [ax, y - h, az], [ax, y + h, az], [bx, y + h, bz], col, 0.2, 0.12);
        }
        mb.addBox(mx, 0.80, mz, 0.05, 1.16, 0.05, netCol, 0.18, 0.08);
      }
    }
    return mb.toData();
  }

  function createRailMesh() {
    const mb = new MeshBuilder();
    const legCol   = [0.16, 0.19, 0.24];
    const railCol  = [0.96, 0.72, 0.14];
    const stripeCol = [0.14, 0.17, 0.22];
    const edgeCol  = [0.88, 0.93, 0.98];

    // 14m pro snowpark box rail along -Z (z=0 to z=-14), height 0.78m
    for (const z of [-1.0, -4.8, -9.2, -13.0]) {
      mb.addBox(0, -0.35, z, 0.15, 2.32, 0.15, legCol, 0.35, 0);
      mb.addBox(0, -0.22, z, 0.64, 0.09, 0.30, legCol, 0.25, 0);
      // Side gusset brackets under rail
      mb.addBox(0, 0.56, z, 0.38, 0.10, 0.20, legCol, 0.35, 0);
    }
    // Lower tie-beam connecting legs
    mb.addBox(0, 0.24, -7.0, 0.09, 0.09, 12.2, legCol, 0.32, 0);
    // Main yellow box body + dark side racing accent + double polished chrome grind copings
    mb.addBox(0, 0.74, -7.0, 0.36, 0.15, 14.0, railCol, 0.55, 0.08);
    mb.addBox(-0.185, 0.74, -7.0, 0.015, 0.05, 13.4, stripeCol, 0.3, 0);
    mb.addBox( 0.185, 0.74, -7.0, 0.015, 0.05, 13.4, stripeCol, 0.3, 0);
    mb.addBox(0, 0.835, -7.0, 0.40, 0.045, 14.08, edgeCol, 0.96, 0.14);
    // Beveled entry & exit steel caps
    mb.addBox(0, 0.68,   0.04, 0.36, 0.24, 0.10, legCol, 0.45, 0);
    mb.addBox(0, 0.68, -14.04, 0.36, 0.24, 0.10, legCol, 0.45, 0);
    return mb.toData();
  }

  function createRampMesh() {
    const mb = new MeshBuilder();
    const snowTop  = [0.94, 0.97, 1.00];
    const snowSide = [0.79, 0.86, 0.95];
    const lipMark  = [0.95, 0.34, 0.14];
    const blueMark = [0.16, 0.52, 0.88];
    const poleCol  = [0.95, 0.34, 0.14];
    const L = 14.0, W = 3.8, WB = 5.7, H = 4.2, B = -5.5;
    const steps = 14;

    // Buried entry apron so front edge blends seamlessly into snow
    mb.addQuad([-W, -0.85, 3.5], [W, -0.85, 3.5], [W, 0, 0], [-W, 0, 0], snowTop, 0.16, 0);
    mb.addQuad([-WB, B, 0], [-WB, B, 3.5], [-W, -0.85, 3.5], [-W, 0, 0], snowSide, 0.12, 0);
    mb.addQuad([ WB, B, 3.5], [ WB, B, 0], [ W, 0, 0], [ W, -0.85, 3.5], snowSide, 0.12, 0);
    mb.addQuad([-WB, B, 3.5], [WB, B, 3.5], [W, -0.85, 3.5], [-W, -0.85, 3.5], snowSide, 0.12, 0);

    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const z0 = -t0 * L, z1 = -t1 * L;
      const y0 = Math.pow(t0, 1.7) * H;
      const y1 = Math.pow(t1, 1.7) * H;
      mb.addQuad([-W, y0, z0], [W, y0, z0], [W, y1, z1], [-W, y1, z1], snowTop, 0.18, 0);
      mb.addQuad([-WB, B, z1], [-WB, B, z0], [-W, y0, z0], [-W, y1, z1], snowSide, 0.12, 0);
      mb.addQuad([ WB, B, z0], [ WB, B, z1], [ W, y1, z1], [ W, y0, z0], snowSide, 0.12, 0);

      // Snowpark side guide dye stripes (blue approach -> bright orange takeoff lip)
      const stripeCol = i >= steps - 4 ? lipMark : blueMark;
      if (i >= 2) {
        for (const side of [-1, 1]) {
          const xIn = side * (W - 0.26), xOut = side * (W + 0.02);
          const xa = Math.min(xIn, xOut), xb = Math.max(xIn, xOut);
          mb.addQuad([xa, y0 + 0.03, z0], [xb, y0 + 0.03, z0], [xb, y1 + 0.03, z1], [xa, y1 + 0.03, z1], stripeCol, 0.25, 0.12);
        }
      }
      // Crisp transverse orange takeoff-lip stripe right at the top edge
      if (i === steps - 1) {
        mb.addQuad([-W + 0.26, y1 - 0.08, z1 + 0.35], [W - 0.26, y1 - 0.08, z1 + 0.35], [W - 0.26, y1 + 0.03, z1], [-W + 0.26, y1 + 0.03, z1], lipMark, 0.25, 0.14);
      }
    }
    // Twin flexible snowpark lip-marker poles at the corners of the takeoff
    for (const side of [-1, 1]) {
      mb.addCylinder(side * (W + 0.18), H - 0.4, H + 1.15, -L + 0.15, 0.045, 0.035, 6, poleCol, 0.3, 0.22);
    }

    mb.addQuad([WB, B, -L], [-WB, B, -L], [-W, H, -L], [W, H, -L], snowSide, 0.12, 0);
    mb.addQuad([-WB, B, -L], [WB, B, -L], [WB, B, 3.5], [-WB, B, 3.5], snowSide, 0.10, 0);
    return mb.toData();
  }

  function createStationMesh() {
    const mb = new MeshBuilder();
    const stone  = [0.35, 0.38, 0.43];
    const wood   = [0.46, 0.29, 0.17];
    const woodDk = [0.30, 0.18, 0.10];
    const steel  = [0.21, 0.24, 0.29];
    const snow   = [0.93, 0.96, 1.00];
    const win    = [1.00, 0.80, 0.42];
    const accent = [0.88, 0.24, 0.15];
    const glass  = [0.18, 0.28, 0.38];

    mb.addBox(0, -1.0, 0, 17.5, 4.4, 11.5, stone, 0.10, 0);
    mb.addBox(0, 1.25, -7.8, 17.5, 0.35, 4.4, woodDk, 0.12, 0);
    for (const rx of [-8.2, -5.5, -2.8, 2.8, 5.5, 8.2]) {
      mb.addBox(rx, 1.9, -9.8, 0.14, 1.1, 0.14, woodDk, 0.1, 0);
    }
    mb.addBox(-5.5, 2.38, -9.8, 5.6, 0.12, 0.16, wood, 0.1, 0);
    mb.addBox( 5.5, 2.38, -9.8, 5.6, 0.12, 0.16, wood, 0.1, 0);
    for (const tx of [-5.8, 5.8]) {
      mb.addBox(tx, 1.95, -7.8, 1.8, 0.10, 1.0, wood, 0.12, 0);
      mb.addCylinder(tx, 1.4, 3.6, -7.8, 0.05, 0.05, 6, steel, 0.3, 0);
      mb.addBox(tx, 3.65, -7.8, 2.4, 0.14, 2.4, accent, 0.2, 0.05);
    }

    mb.addBox(0, 3.4, 0, 15.6, 4.2, 9.6, wood, 0.12, 0);
    for (const sx of [-5.2, -2.0, 2.0, 5.2]) {
      mb.addBox(sx, 3.4,  4.85, 2.3, 2.0, 0.12, win, 0.45, 1.0);
      mb.addBox(sx, 3.4, -4.85, 2.3, 2.0, 0.12, win, 0.45, 1.0);
    }
    for (const sz of [-2.2, 2.2]) {
      mb.addBox(-7.85, 3.4, sz, 0.12, 1.9, 2.6, win, 0.45, 1.0);
      mb.addBox( 7.85, 3.4, sz, 0.12, 1.9, 2.6, win, 0.45, 1.0);
    }
    mb.addBox(0, 5.65, 0, 16.2, 0.65, 10.2, accent, 0.25, 0.16);
    mb.addBox(0, 5.65, -5.14, 6.4, 0.42, 0.08, snow, 0.2, 0.25);

    mb.addBox(0, 5.3, -6.9, 8.2, 0.36, 4.6, steel, 0.35, 0);
    mb.addCylinder(-3.8, 1.2, 5.2, -8.9, 0.20, 0.20, 6, steel, 0.35, 0);
    mb.addCylinder( 3.8, 1.2, 5.2, -8.9, 0.20, 0.20, 6, steel, 0.35, 0);
    mb.addCylinder(0, 4.2, 5.2, -7.0, 0.07, 0.07, 6, steel, 0.4, 0);
    mb.addBox(0, 2.9, -7.0, 2.2, 2.1, 1.8, accent, 0.35, 0.08);
    mb.addBox(0, 3.15, -7.0, 2.26, 0.95, 1.55, glass, 0.85, 0.15);

    const ex = 9.0, ey = 5.8, ry = 9.1, rz = 6.0;
    mb.addQuad([-ex, ey, rz], [0, ry, rz], [0, ry, -rz], [-ex, ey, -rz], steel, 0.15, 0);
    mb.addQuad([0, ry, rz], [ex, ey, rz], [ex, ey, -rz], [0, ry, -rz], steel, 0.15, 0);
    mb.addQuad([-ex - 0.1, ey + 0.36, rz + 0.1], [0, ry + 0.36, rz + 0.1], [0, ry + 0.36, -rz - 0.1], [-ex - 0.1, ey + 0.36, -rz - 0.1], snow, 0.22, 0);
    mb.addQuad([0, ry + 0.36, rz + 0.1], [ex + 0.1, ey + 0.36, rz + 0.1], [ex + 0.1, ey + 0.36, -rz - 0.1], [0, ry + 0.36, -rz - 0.1], snow, 0.22, 0);
    mb.addTriangle([-7.8, 5.8, 4.8], [7.8, 5.8, 4.8], [0, 8.9, 4.8], wood, 0.1, 0);
    mb.addTriangle([7.8, 5.8, -4.8], [-7.8, 5.8, -4.8], [0, 8.9, -4.8], wood, 0.1, 0);
    mb.addBox(-4.6, 8.2, 1.8, 1.1, 2.8, 1.1, stone, 0.1, 0);

    mb.addCylinder(5.8, 6.8, 13.8, 0, 0.11, 0.05, 6, steel, 0.4, 0);
    mb.addBox(5.8, 11.4, 0, 1.6, 0.08, 0.08, steel, 0.4, 0);
    mb.addBox(5.8, 14.0, 0, 0.34, 0.34, 0.34, [1.0, 0.35, 0.15], 0.5, 1.0);
    return mb.toData();
  }

  function createLakeMesh() {
    const mb = new MeshBuilder();
    const bedCol   = [0.14, 0.24, 0.25];
    const snowBank = [0.92, 0.96, 1.00];
    const wood     = [0.28, 0.20, 0.14];
    const segs = 18;
    const rx = 18.0, rz = 13.7;

    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      mb.addTriangle([0, -1.6, 0], [c1 * rx * 0.92, -0.35, s1 * rz * 0.92], [c0 * rx * 0.92, -0.35, s0 * rz * 0.92], bedCol, 0.1, 0);
      const pIn0  = [c0 * rx * 0.92, -0.35, s0 * rz * 0.92];
      const pIn1  = [c1 * rx * 0.92, -0.35, s1 * rz * 0.92];
      const pRim0 = [c0 * rx * 1.12,  0.30, s0 * rz * 1.12];
      const pRim1 = [c1 * rx * 1.12,  0.30, s1 * rz * 1.12];
      const pSk0  = [c0 * rx * 1.32, -2.6,  s0 * rz * 1.32];
      const pSk1  = [c1 * rx * 1.32, -2.6,  s1 * rz * 1.32];
      mb.addQuad(pIn0, pIn1, pRim1, pRim0, snowBank, 0.16, 0);
      mb.addQuad(pRim0, pRim1, pSk1, pSk0, snowBank, 0.12, 0);
    }
    mb.addBox(rx * 0.78, 0.48, 0, 6.2, 0.16, 2.2, wood, 0.15, 0);
    for (const px of [rx * 0.58, rx * 0.78, rx * 0.96]) {
      mb.addCylinder(px, -1.5, 0.45, -0.9, 0.09, 0.08, 6, wood, 0.1, 0);
      mb.addCylinder(px, -1.5, 0.45,  0.9, 0.09, 0.08, 6, wood, 0.1, 0);
    }
    return mb.toData();
  }

  function createPineTreeAAAMesh() {
    const mb = new MeshBuilder();
    const barkDark = [0.21, 0.14, 0.09];
    const barkMid  = [0.27, 0.18, 0.12];
    const pineDeep = [0.06, 0.16, 0.10];
    const pineMid  = [0.09, 0.22, 0.13];
    const pineTip  = [0.12, 0.28, 0.16];

    // Exposed bark trunk at base, tapering inside the crown so it never pokes out at the top
    mb.addCylinder(0, -3.8, 1.2, 0, 0.48, 0.28, 8, barkDark, 0.05, -1.2);
    mb.addCylinder(0,  1.2, 10.2, 0, 0.28, 0.04, 6, barkMid,  0.05, -1.2);
    for (let r = 0; r < 4; r++) {
      const a = (r / 4) * Math.PI * 2 + 0.35;
      const rx = Math.cos(a) * 0.38, rz = Math.sin(a) * 0.38;
      mb.addBox(rx, -0.325, rz, 0.22, 1.75, 0.22, barkDark, 0.05, -1.2);
    }

    // 10 lush, wider, overlapping downward-sloping conical bough skirts
    const tiers = [
      { yIn: 2.70,  r: 3.45, droop: 1.55, lobes: 7 },
      { yIn: 3.70,  r: 3.22, droop: 1.50, lobes: 7 },
      { yIn: 4.70,  r: 2.95, droop: 1.42, lobes: 6 },
      { yIn: 5.70,  r: 2.66, droop: 1.34, lobes: 6 },
      { yIn: 6.70,  r: 2.36, droop: 1.25, lobes: 6 },
      { yIn: 7.70,  r: 2.04, droop: 1.15, lobes: 5 },
      { yIn: 8.65,  r: 1.70, droop: 1.04, lobes: 5 },
      { yIn: 9.55,  r: 1.36, droop: 0.92, lobes: 5 },
      { yIn: 10.40, r: 1.02, droop: 0.78, lobes: 4 },
      { yIn: 11.20, r: 0.68, droop: 0.60, lobes: 4 }
    ];

    for (let t = 0; t < tiers.length; t++) {
      const tr = tiers[t];
      const N = tr.lobes * 2;
      const phase = t * 0.73;
      const tierCol = t <= 2 ? pineDeep : (t >= 7 ? pineTip : pineMid);
      const pIn = [], nIn = [], pMid = [], nMid = [], pOut = [], nOut = [], uOutArr = [];

      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + phase;
        const ca = Math.cos(a), sa = Math.sin(a);
        const isLobe = (i % 2) === 0;
        const rScale = isLobe
          ? (1.12 + Math.sin(i * 2.7 + t * 1.9) * 0.10)
          : (0.72 + Math.sin(i * 3.3 + t * 2.1) * 0.06);
        const dropScale = isLobe
          ? (1.08 + Math.cos(i * 1.9 + t) * 0.07)
          : 0.78;
        const rOut = tr.r * rScale;
        const yDrop = tr.droop * dropScale;

        const rI = 0.14 * tr.r;
        const rM = rOut * 0.58;
        pIn.push([ca * rI, tr.yIn, sa * rI]);
        nIn.push([ca * 0.42, 0.91, sa * 0.42]);

        pMid.push([ca * rM, tr.yIn - yDrop * 0.36, sa * rM]);
        nMid.push([ca * 0.58, 0.81, sa * 0.58]);

        pOut.push([ca * rOut, tr.yIn - yDrop, sa * rOut]);
        nOut.push([ca * 0.84, 0.54, sa * 0.84]);
        uOutArr.push(isLobe ? 1.0 : 0.88);
      }

      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        mb.addSmoothQuad(
          pIn[i], nIn[i], 0.0,
          pIn[j], nIn[j], 0.0,
          pMid[j], nMid[j], 0.54,
          pMid[i], nMid[i], 0.54,
          tierCol, -2.0
        );
        mb.addSmoothQuad(
          pMid[i], nMid[i], 0.54,
          pMid[j], nMid[j], 0.54,
          pOut[j], nOut[j], uOutArr[j],
          pOut[i], nOut[i], uOutArr[i],
          tierCol, -2.0
        );
      }
    }

    // Fuller top crown spire (6 segs, outward-upward smooth normals)
    const spireSegs = 6;
    const tip = [0, 12.65, 0];
    const tipN = [0, 1, 0];
    const spPts = [], spN = [];
    for (let i = 0; i < spireSegs; i++) {
      const a = (i / spireSegs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      spPts.push([ca * 0.52, 11.00, sa * 0.52]);
      spN.push([ca * 0.90, 0.44, sa * 0.90]);
    }
    for (let i = 0; i < spireSegs; i++) {
      const j = (i + 1) % spireSegs;
      mb.addSmoothTriangle(
        spPts[j], spN[j], 0.55,
        spPts[i], spN[i], 0.55,
        tip, tipN, 0.25,
        pineTip, -2.0
      );
    }

    return mb.toData();
  }

  function createPineTreeLodAAAMesh() {
    const mb = new MeshBuilder();
    const trunkCol = [0.23, 0.16, 0.10];
    const tierCols = [
      [0.06, 0.16, 0.10],
      [0.07, 0.18, 0.11],
      [0.08, 0.20, 0.12],
      [0.09, 0.22, 0.13],
      [0.10, 0.24, 0.14],
      [0.11, 0.26, 0.15],
      [0.12, 0.28, 0.16]
    ];

    // Exposed deep base trunk anchored to -3.8m (never pokes out between upper tiers)
    mb.addCylinder(0, -3.8, 2.9, 0, 0.44, 0.16, 4, trunkCol, 0.05, -1.2);

    // 7 overlapping lush drooping conical skirts (no discard, full early-Z, matching outward normals)
    const lodTiers = [
      { yIn: 2.85,  r: 3.45, droop: 1.65, lobes: 5 },
      { yIn: 4.30,  r: 3.05, droop: 1.55, lobes: 5 },
      { yIn: 5.75,  r: 2.62, droop: 1.45, lobes: 5 },
      { yIn: 7.15,  r: 2.18, droop: 1.32, lobes: 4 },
      { yIn: 8.50,  r: 1.72, droop: 1.18, lobes: 4 },
      { yIn: 9.75,  r: 1.24, droop: 0.98, lobes: 4 },
      { yIn: 10.90, r: 0.78, droop: 0.74, lobes: 3 }
    ];
    for (let t = 0; t < lodTiers.length; t++) {
      const tr = lodTiers[t];
      const N = tr.lobes * 2;
      const phase = t * 0.78;
      const col = tierCols[t];
      const pIn = [], nIn = [], pOut = [], nOut = [];

      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + phase;
        const ca = Math.cos(a), sa = Math.sin(a);
        const isLobe = (i % 2) === 0;
        const rScale = isLobe ? 1.10 : 0.74;
        const dropScale = isLobe ? 1.06 : 0.78;
        const rI = 0.14 * tr.r;
        const rO = tr.r * rScale;

        pIn.push([ca * rI, tr.yIn, sa * rI]);
        nIn.push([ca * 0.44, 0.90, sa * 0.44]);

        pOut.push([ca * rO, tr.yIn - tr.droop * dropScale, sa * rO]);
        nOut.push([ca * 0.78, 0.63, sa * 0.78]);
      }

      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        mb.addSmoothQuad(
          pIn[i], nIn[i], 0.0,
          pIn[j], nIn[j], 0.0,
          pOut[j], nOut[j], 0.85,
          pOut[i], nOut[i], 0.85,
          col, -2.5
        );
      }
    }

    // Matching LOD crown tip (5 segs, outward-upward smooth normals)
    const lodSpireSegs = 5;
    const lodTip = [0, 12.55, 0];
    const lodTipN = [0, 1, 0];
    const lPts = [], lN = [];
    for (let i = 0; i < lodSpireSegs; i++) {
      const a = (i / lodSpireSegs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      lPts.push([ca * 0.48, 10.75, sa * 0.48]);
      lN.push([ca * 0.90, 0.44, sa * 0.90]);
    }
    for (let i = 0; i < lodSpireSegs; i++) {
      const j = (i + 1) % lodSpireSegs;
      mb.addSmoothTriangle(
        lPts[j], lN[j], 0.55,
        lPts[i], lN[i], 0.55,
        lodTip, lodTipN, 0.25,
        tierCols[6], -2.5
      );
    }

    return mb.toData();
  }

  function createRockAAAMesh(seed = 19) {
    const t = (1 + Math.sqrt(5)) / 2;
    const baseV = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ];
    let faces = [
      [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
      [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
      [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
      [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]
    ];

    const verts = baseV.map(v => {
      const l = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / l, v[1] / l, v[2] / l];
    });
    const cache = new Map();
    function mid(a, b) {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (cache.has(k)) return cache.get(k);
      const va = verts[a], vb = verts[b];
      const x = (va[0] + vb[0]) * 0.5, y = (va[1] + vb[1]) * 0.5, z = (va[2] + vb[2]) * 0.5;
      const l = Math.hypot(x, y, z) || 1;
      const idx = verts.length;
      verts.push([x / l, y / l, z / l]);
      cache.set(k, idx);
      return idx;
    }

    // 2 subdivisions -> 320 fractured facets per boulder (-75% vertex load; normal detail from triplanar shader)
    for (let sub = 0; sub < 2; sub++) {
      const next = [];
      for (const [a, b, c] of faces) {
        const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
        next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
      }
      faces = next;
    }

    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      const n1 = AlpineMath.noise2D(v[0] * 2.2 + seed, v[2] * 2.2 - seed);
      const ridge = 1.0 - Math.abs(AlpineMath.noise2D(v[0] * 4.1 - seed, v[1] * 3.8 + v[2] * 2.9));
      const strata = Math.sin(v[1] * 7.5 + n1 * 2.5) * 0.08;
      const scaleXZ = 1.22 + n1 * 0.24 + ridge * 0.16;
      v[0] *= scaleXZ;
      v[1] = v[1] * (0.86 + ridge * 0.26) + strata;
      v[2] *= (1.16 - n1 * 0.16 + ridge * 0.14);
      if (v[1] < -0.55) v[1] = -0.55;
    }

    const mb = new MeshBuilder();
    const dark = [0.19, 0.22, 0.27];
    const midCol = [0.34, 0.37, 0.42];
    const light = [0.46, 0.48, 0.52];
    const snow = [0.94, 0.97, 1.00];

    for (const [ia, ib, ic] of faces) {
      const p0 = verts[ia], p1 = verts[ib], p2 = verts[ic];
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      let ny = uz * vx - ux * vz;
      const len = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx) || 1;
      ny /= len;

      const avgY = (p0[1] + p1[1] + p2[1]) / 3;
      const base = avgY > 0.18 ? light : (avgY > -0.15 ? midCol : dark);
      const sm = AlpineMath.smoothstep(0.46, 0.72, ny);
      const col = [
        AlpineMath.lerp(base[0], snow[0], sm),
        AlpineMath.lerp(base[1], snow[1], sm),
        AlpineMath.lerp(base[2], snow[2], sm)
      ];
      mb.addTriangle(p0, p1, p2, col, sm * 0.28 + 0.08, 0);
    }
    return mb.toData();
  }

  function createChaletAAAMesh() {
    const mb = new MeshBuilder();
    const stone = [0.34, 0.37, 0.42];
    const stoneDark = [0.22, 0.24, 0.28];
    const wood = [0.44, 0.28, 0.16];
    const woodDark = [0.24, 0.14, 0.09];
    const shutter = [0.56, 0.16, 0.14];
    const snow = [0.95, 0.98, 1.00];
    const win = [1.0, 0.80, 0.42];

    // Soubassement en pierre de taille avec marches d'entrée
    mb.addBox(0, 0.75, 0, 7.6, 2.2, 6.2, stone, 0.10, 0, stoneDark);
    mb.addBox(0, -0.15, 3.4, 2.4, 0.6, 1.1, stoneDark, 0.10, 0);
    mb.addBox(0, 0.15, 3.1, 2.0, 0.5, 0.8, stone, 0.10, 0);

    // Corps principal en madriers + poutres d'angle
    mb.addBox(0, 2.95, 0, 6.9, 2.4, 5.5, wood, 0.10, 0);
    for (const sx of [-3.46, 3.46]) {
      for (const sz of [-2.76, 2.76]) {
        mb.addBox(sx, 2.95, sz, 0.28, 2.45, 0.28, woodDark, 0.08, 0);
      }
    }
    // Balcon bois en façade + garde-corps
    mb.addBox(0, 1.95, 3.15, 7.2, 0.16, 1.0, woodDark, 0.10, 0, snow);
    mb.addBox(0, 2.72, 3.60, 7.2, 0.10, 0.10, woodDark, 0.10, 0);
    for (let bx = -3.2; bx <= 3.2; bx += 0.8) {
      mb.addBox(bx, 2.35, 3.60, 0.09, 0.76, 0.09, woodDark, 0.08, 0);
    }

    // Pignons triangulaires bois
    mb.addTriangle([-3.45, 4.15,  2.75], [3.45, 4.15,  2.75], [0, 6.70,  2.75], woodDark, 0.10, 0);
    mb.addTriangle([ 3.45, 4.15, -2.75], [-3.45, 4.15, -2.75], [0, 6.70, -2.75], woodDark, 0.10, 0);

    // Toit débordant en bois + épaisse couche de neige sculptée
    const eaveX = 4.35, eaveY = 3.72, ridgeY = 6.95, zF = 3.55, zB = -3.55;
    mb.addQuad([-eaveX, eaveY, zF], [0, ridgeY, zF], [0, ridgeY, zB], [-eaveX, eaveY, zB], woodDark, 0.08, 0);
    mb.addQuad([0, ridgeY, zF], [eaveX, eaveY, zF], [eaveX, eaveY, zB], [0, ridgeY, zB], woodDark, 0.08, 0);
    const sOff = 0.28;
    mb.addQuad([-eaveX - 0.1, eaveY + sOff, zF + 0.08], [0, ridgeY + sOff, zF + 0.08], [0, ridgeY + sOff, zB - 0.08], [-eaveX - 0.1, eaveY + sOff, zB - 0.08], snow, 0.28, 0);
    mb.addQuad([0, ridgeY + sOff, zF + 0.08], [eaveX + 0.1, eaveY + sOff, zF + 0.08], [eaveX + 0.1, eaveY + sOff, zB - 0.08], [0, ridgeY + sOff, zB - 0.08], snow, 0.28, 0);
    // Cheminée en pierre + chapeau neige
    mb.addBox(1.9, 6.1, -1.2, 0.85, 2.2, 0.85, stone, 0.10, 0);
    mb.addBox(1.9, 7.25, -1.2, 1.02, 0.18, 1.02, snow, 0.24, 0);

    // Fenêtres chaleureuses éclairées + volets alpins
    for (const wx of [-1.75, 1.75]) {
      mb.addBox(wx, 2.95, 2.77, 1.02, 1.02, 0.12, win, 0.45, 1.15);
      mb.addBox(wx - 0.68, 2.95, 2.78, 0.30, 1.04, 0.10, shutter, 0.12, 0);
      mb.addBox(wx + 0.68, 2.95, 2.78, 0.30, 1.04, 0.10, shutter, 0.12, 0);
    }
    mb.addBox(0, 5.15, 2.77, 0.90, 0.95, 0.12, win, 0.45, 1.15);
    mb.addBox(0, 2.45, 2.77, 0.96, 1.48, 0.12, woodDark, 0.12, 0);

    return mb.toData();
  }

  return {
    MeshBuilder,
    createPineTreeMesh,
    createPineTreeLodMesh,
    createPineTreeLodAAAMesh,
    createPineTreeAAAMesh,
    createRockMesh,
    createRockAAAMesh,
    createChaletMesh,
    createChaletAAAMesh,
    createParticleMesh,
    createPylonMesh,
    createChairMesh,
    createCableMesh,
    createCheckpointMesh,
    createMarkerMesh,
    createSideNetMesh,
    createTreeNetMesh,
    createRailMesh,
    createRampMesh,
    createStationMesh,
    createLakeMesh
  };
})();
