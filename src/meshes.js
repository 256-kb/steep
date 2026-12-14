/* src/meshes.js — Refined procedural 3D meshes (snow-capped spruces, anchored granite rocks, wooden chalets) */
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
        this.addQuad(p0, p1, p2, p3, col, spec, emissive);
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
    const trunkCol = [0.24, 0.17, 0.12];
    const pineDeep = [0.09, 0.22, 0.15];
    const pineTop  = [0.13, 0.30, 0.19];
    const snowCol  = [0.91, 0.95, 0.99];

    mb.addCylinder(0, -0.5, 1.8, 0, 0.26, 0.12, 7, trunkCol, 0.05, 0);

    const tiers = [
      { yBase: 1.0,  yTip: 3.1, r: 1.72, segs: 11, droop: 0.32 },
      { yBase: 2.15, yTip: 4.1, r: 1.42, segs: 10, droop: 0.27 },
      { yBase: 3.25, yTip: 5.05, r: 1.12, segs: 9, droop: 0.22 },
      { yBase: 4.25, yTip: 5.9, r: 0.82, segs: 8,  droop: 0.16 },
      { yBase: 5.15, yTip: 6.75, r: 0.50, segs: 7, droop: 0.11 }
    ];

    for (let t = 0; t < tiers.length; t++) {
      const tr = tiers[t];
      const tip = [0, tr.yTip, 0];
      const under = [0, tr.yBase + 0.1, 0];
      const ring = [];
      const snowRing = [];

      for (let i = 0; i < tr.segs; i++) {
        const a = (i / tr.segs) * Math.PI * 2 + t * 0.35;
        const sc = (i % 2 === 0) ? 1.06 : 0.80;
        const r = tr.r * sc;
        const d = tr.droop * sc;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        ring.push([x, tr.yBase - d, z]);
        snowRing.push([x * 0.95, tr.yBase - d + 0.08, z * 0.95]);
      }

      for (let i = 0; i < tr.segs; i++) {
        const j = (i + 1) % tr.segs;
        mb.addTriangle(ring[i], ring[j], under, pineDeep, 0.05, 0);
        mb.addTriangle(ring[j], ring[i], tip, pineTop, 0.08, 0);
        mb.addTriangle(snowRing[j], snowRing[i], [0, tr.yTip + 0.08, 0], snowCol, 0.22, 0);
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
    const wood = [0.44, 0.28, 0.16];
    const woodDark = [0.28, 0.17, 0.10];
    const snow = [0.93, 0.96, 1.0];
    const win = [1.0, 0.76, 0.38];

    mb.addBox(0, 0.5, 0, 5.0, 1.8, 6.0, stone, 0.08, 0);
    mb.addBox(0, 2.3, 0, 4.7, 1.9, 5.7, wood, 0.1, 0);
    mb.addBox(-1.1, 2.35, 2.88, 0.85, 0.8, 0.08, win, 0.4, 1.0);
    mb.addBox( 1.1, 2.35, 2.88, 0.85, 0.8, 0.08, win, 0.4, 1.0);
    mb.addBox(-1.1, 2.35, -2.88, 0.85, 0.8, 0.08, win, 0.4, 0.9);
    mb.addBox( 1.1, 2.35, -2.88, 0.85, 0.8, 0.08, win, 0.4, 0.9);

    mb.addTriangle([-2.35, 3.25, 2.85], [2.35, 3.25, 2.85], [0, 4.95, 2.85], wood, 0.08, 0);
    mb.addTriangle([2.35, 3.25, -2.85], [-2.35, 3.25, -2.85], [0, 4.95, -2.85], wood, 0.08, 0);

    const ex = 3.1, ey = 2.95, ry = 5.2, rz = 3.55;
    mb.addQuad([-ex, ey, rz], [0, ry, rz], [0, ry, -rz], [-ex, ey, -rz], woodDark, 0.1, 0);
    mb.addQuad([0, ry, rz], [ex, ey, rz], [ex, ey, -rz], [0, ry, -rz], woodDark, 0.1, 0);
    mb.addQuad([-ex - 0.05, ey + 0.26, rz + 0.05], [0, ry + 0.26, rz + 0.05], [0, ry + 0.26, -rz - 0.05], [-ex - 0.05, ey + 0.26, -rz - 0.05], snow, 0.2, 0);
    mb.addQuad([0, ry + 0.26, rz + 0.05], [ex + 0.05, ey + 0.26, rz + 0.05], [ex + 0.05, ey + 0.26, -rz - 0.05], [0, ry + 0.26, -rz - 0.05], snow, 0.2, 0);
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

  return {
    createPineTreeMesh,
    createRockMesh,
    createChaletMesh,
    createParticleMesh
  };
})();
