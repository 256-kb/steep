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
    const pineDeep = [0.08, 0.21, 0.14];
    const pineTop  = [0.12, 0.29, 0.18];
    const snowCol  = [0.92, 0.96, 1.00];

    // Grand sapin alpin (~11.5 m de base -> 12 à 24 m avec l'échelle) sans AUCUNE face superposée (zéro z-fighting!)
    mb.addCylinder(0, -0.8, 3.0, 0, 0.36, 0.16, 7, trunkCol, 0.05, 0);

    const tiers = [
      { yBase: 1.8, yTip: 5.2,  r: 2.55, segs: 10, droop: 0.48 },
      { yBase: 3.6, yTip: 6.8,  r: 2.15, segs: 10, droop: 0.42 },
      { yBase: 5.3, yTip: 8.2,  r: 1.72, segs: 9,  droop: 0.34 },
      { yBase: 6.8, yTip: 9.5,  r: 1.28, segs: 8,  droop: 0.26 },
      { yBase: 8.2, yTip: 10.6, r: 0.86, segs: 7,  droop: 0.18 },
      { yBase: 9.4, yTip: 11.7, r: 0.46, segs: 6,  droop: 0.10 }
    ];

    for (let t = 0; t < tiers.length; t++) {
      const tr = tiers[t];
      const tip = [0, tr.yTip, 0];
      const under = [0, tr.yBase + 0.15, 0];
      const lowRing = [];
      const midRing = [];

      for (let i = 0; i < tr.segs; i++) {
        const a = (i / tr.segs) * Math.PI * 2 + t * 0.4;
        const sc = (i % 2 === 0) ? 1.08 : 0.80;
        const r = tr.r * sc;
        const d = tr.droop * sc;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y0 = tr.yBase - d;
        lowRing.push([x, y0, z]);
        // Jointure propre à 46% de hauteur : bas vert, chapeau haut enneigé — zéro chevauchement !
        const f = 0.46;
        midRing.push([x * (1 - f), y0 + (tr.yTip - y0) * f, z * (1 - f)]);
      }

      for (let i = 0; i < tr.segs; i++) {
        const j = (i + 1) % tr.segs;
        // Dessous vert foncé
        mb.addTriangle(lowRing[i], lowRing[j], under, pineDeep, 0.05, 0);
        // Bande inférieure verte (quad)
        mb.addQuad(lowRing[j], lowRing[i], midRing[i], midRing[j], pineTop, 0.08, 0);
        // Calotte supérieure blanche enneigée (triangle jusqu'à la pointe)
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


  function createPylonMesh() {
    const mb = new MeshBuilder();
    const concrete = [0.46, 0.49, 0.53];
    const steel    = [0.24, 0.27, 0.31];
    const steelLt  = [0.56, 0.60, 0.65];
    const accent   = [0.88, 0.34, 0.16];
    const beacon   = [1.0, 0.45, 0.15];

    // Deep concrete foundation so it never floats on steep slopes
    mb.addBox(0, -0.7, 0, 1.7, 2.6, 1.7, concrete, 0.08, 0);
    // Tapered galvanized steel mast
    mb.addCylinder(0, 0.5, 10.75, 0, 0.36, 0.22, 8, steelLt, 0.32, 0);
    // Main horizontal cross-arm
    mb.addBox(0, 10.62, 0, 6.9, 0.30, 0.34, steel, 0.35, 0);
    // Center gusset collar
    mb.addBox(0, 10.35, 0, 0.9, 0.55, 0.46, steel, 0.32, 0);
    // Angled diagonal struts from mast (y=9.1) to cross-arm (x=+-2.2, y=10.55)
    for (const side of [-1, 1]) {
      const x0 = side * 0.22, y0 = 9.05;
      const x1 = side * 2.25, y1 = 10.52;
      const t = 0.08;
      mb.addQuad([x0, y0 - t, t], [x1, y1 - t, t], [x1, y1 + t, t], [x0, y0 + t, t], steel, 0.3, 0);
      mb.addQuad([x1, y1 - t, -t], [x0, y0 - t, -t], [x0, y0 + t, -t], [x1, y1 + t, -t], steel, 0.3, 0);
      mb.addQuad([x0, y0 + t, t], [x1, y1 + t, t], [x1, y1 + t, -t], [x0, y0 + t, -t], steelLt, 0.3, 0);
      mb.addQuad([x0, y0 - t, -t], [x1, y1 - t, -t], [x1, y1 - t, t], [x0, y0 - t, t], steel, 0.3, 0);
    }
    // Roller-battery sheaves at x = +-3.1, y = 11.0 (exact cable height)
    for (const sx of [-3.1, 3.1]) {
      mb.addBox(sx, 10.86, 0, 0.26, 0.32, 1.95, steel, 0.4, 0);
      mb.addBox(sx, 11.04, 0, 0.32, 0.10, 1.75, accent, 0.28, 0);
    }
    // Night safety beacon at mast top
    mb.addBox(0, 11.05, 0, 0.20, 0.24, 0.20, beacon, 0.5, 0.95);
    return mb.toData();
  }

  function createChairMesh() {
    const mb = new MeshBuilder();
    const metal = [0.22, 0.25, 0.29];
    const seat  = [0.14, 0.19, 0.28];
    const pad   = [0.85, 0.33, 0.18];

    // Cable grip clamp centered at y = 0 (locks onto cable)
    mb.addBox(0, 0.0, 0, 0.20, 0.22, 0.38, metal, 0.45, 0);
    // Vertical hanger bar
    mb.addCylinder(0, -2.05, -0.05, 0, 0.055, 0.055, 6, metal, 0.45, 0);
    // Top frame bar behind backrest
    mb.addBox(0, -2.05, 0.18, 0.10, 0.10, 0.42, metal, 0.42, 0);
    mb.addBox(0, -2.08, 0.36, 2.05, 0.10, 0.10, metal, 0.42, 0);
    // 4-seat padded bench + backrest
    mb.addBox(0, -2.74, 0.08, 2.20, 0.14, 0.62, seat, 0.18, 0);
    mb.addBox(0, -2.34, 0.36, 2.20, 0.72, 0.12, seat, 0.18, 0);
    mb.addBox(0, -2.06, 0.35, 2.10, 0.16, 0.14, pad, 0.20, 0);
    // Side armrests & footrest bar
    mb.addBox(-1.08, -2.52, 0.06, 0.07, 0.38, 0.56, metal, 0.35, 0);
    mb.addBox( 1.08, -2.52, 0.06, 0.07, 0.38, 0.56, metal, 0.35, 0);
    mb.addBox(0, -3.14, -0.22, 1.95, 0.06, 0.10, metal, 0.4, 0);
    return mb.toData();
  }

  function createCableMesh() {
    const mb = new MeshBuilder();
    const cable = [0.15, 0.17, 0.20];
    // Single 75m cable segment from (0,0,0) to (0,0,-75), scaled uniformly to exact 3D pylon-to-pylon distance
    mb.addBox(0, 0, -37.5, 0.07, 0.07, 75.0, cable, 0.35, 0);
    return mb.toData();
  }

  function createCheckpointMesh() {
    const mb = new MeshBuilder();
    const poleCol = [0.92, 0.30, 0.16];
    const baseCol = [0.18, 0.20, 0.24];
    const banner  = [0.95, 0.97, 1.00];
    const trim    = [0.92, 0.30, 0.16];

    for (const sx of [-4.2, 4.2]) {
      mb.addCylinder(sx, -0.3, 0.2, 0, 0.14, 0.12, 6, baseCol, 0.2, 0);
      mb.addCylinder(sx, 0.2, 3.5, 0, 0.07, 0.06, 6, poleCol, 0.35, 0.25);
    }
    // High-mounted alpine gate banner
    mb.addBox(0, 3.05, 0, 8.3, 0.55, 0.08, banner, 0.2, 0.22);
    mb.addBox(0, 3.35, 0, 8.35, 0.10, 0.10, trim, 0.25, 0.35);
    return mb.toData();
  }

  function createMarkerMesh() {
    const mb = new MeshBuilder();
    const dark = [0.16, 0.18, 0.22];
    const tip  = [0.92, 0.36, 0.15];
    mb.addCylinder(0, -0.3, 1.7, 0, 0.045, 0.04, 6, dark, 0.2, 0);
    mb.addCylinder(0, 1.7, 2.35, 0, 0.042, 0.036, 6, tip, 0.25, 0.22);
    return mb.toData();
  }


  function createSideNetMesh() {
    const mb = new MeshBuilder();
    const pole   = [0.16, 0.18, 0.22];
    const netCol = [0.95, 0.36, 0.10];
    const band   = [0.98, 0.55, 0.16];
    // 10m long alpine B-net along -Z (from z=0 to z=-10)
    for (let i = 0; i <= 3; i++) {
      const z = -i * (10.0 / 3.0);
      mb.addCylinder(0, -0.4, 1.55, z, 0.04, 0.035, 5, pole, 0.25, 0);
    }
    // Horizontal tension bands
    for (const y of [0.22, 0.62, 1.02, 1.42]) {
      mb.addBox(0, y, -5.0, 0.04, 0.065, 10.0, y > 1.2 ? band : netCol, 0.2, 0.10);
    }
    // Vertical mesh bars to give crisp alpine safety-net look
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
    // Protective 3.6m curved/V-shaped safety net placed uphill of mid-piste trees
    const pts = [[-1.8, -0.35], [-0.9, 0.18], [0, 0.35], [0.9, 0.18], [1.8, -0.35]];
    for (let i = 0; i < pts.length; i++) {
      if (i % 2 === 0) mb.addCylinder(pts[i][0], -0.45, 1.50, pts[i][1], 0.045, 0.038, 5, pole, 0.25, 0);
      if (i < pts.length - 1) {
        const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        for (const y of [0.22, 0.62, 1.02, 1.38]) {
          const h = y > 1.2 ? 0.09 : 0.065;
          const col = y > 1.2 ? band : netCol;
          mb.addQuad([ax, y - h, az], [bx, y - h, bz], [bx, y + h, bz], [ax, y + h, az], col, 0.2, 0.12);
          mb.addQuad([bx, y - h, bz], [ax, y - h, az], [ax, y + h, az], [bx, y + h, bz], col, 0.2, 0.12);
        }
        // Mid vertical mesh strut per segment
        mb.addBox(mx, 0.80, mz, 0.05, 1.16, 0.05, netCol, 0.18, 0.08);
      }
    }
    return mb.toData();
  }


  function createRailMesh() {
    const mb = new MeshBuilder();
    const legCol  = [0.18, 0.21, 0.26];
    const railCol = [0.96, 0.72, 0.14]; // alpine yellow-gold steel box rail
    const edgeCol = [0.85, 0.90, 0.96]; // polished metal grind edge
    // 14m long snowpark grind rail along -Z (from z=0 to z=-14), height 0.78m
    for (const z of [-1.2, -5.0, -9.0, -12.8]) {
      mb.addBox(0, 0.28, z, 0.14, 1.05, 0.14, legCol, 0.35, 0);
      mb.addBox(0, -0.22, z, 0.58, 0.08, 0.26, legCol, 0.2, 0);
    }
    // Main flat box bar + shiny top coping
    mb.addBox(0, 0.76, -7.0, 0.34, 0.14, 14.0, railCol, 0.55, 0.08);
    mb.addBox(0, 0.84, -7.0, 0.38, 0.04, 14.05, edgeCol, 0.95, 0.12);
    // Entry & exit end caps
    mb.addBox(0, 0.72,  0.02, 0.34, 0.20, 0.08, legCol, 0.4, 0);
    mb.addBox(0, 0.72, -14.02, 0.34, 0.20, 0.08, legCol, 0.4, 0);
    return mb.toData();
  }


  function createRampMesh() {
    const mb = new MeshBuilder();
    const snowTop  = [0.94, 0.97, 1.00];
    const snowSide = [0.80, 0.87, 0.96];
    const lipMark  = [0.94, 0.36, 0.14];
    const L = 14.0, W = 3.8, WB = 5.6, H = 4.2, B = -5.5;
    const steps = 10;

    // Buried entry apron (z = +3.5 down at y = -0.85 rising smoothly to z = 0, y = 0) so front never pokes out!
    mb.addQuad([-W, -0.85, 3.5], [W, -0.85, 3.5], [W, 0, 0], [-W, 0, 0], snowTop, 0.16, 0);
    mb.addQuad([-WB, B, 0], [-WB, B, 3.5], [-W, -0.85, 3.5], [-W, 0, 0], snowSide, 0.12, 0);
    mb.addQuad([ WB, B, 3.5], [ WB, B, 0], [ W, 0, 0], [ W, -0.85, 3.5], snowSide, 0.12, 0);
    mb.addQuad([-WB, B, 3.5], [WB, B, 3.5], [W, -0.85, 3.5], [-W, -0.85, 3.5], snowSide, 0.12, 0);

    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const z0 = -t0 * L, z1 = -t1 * L;
      const y0 = Math.pow(t0, 1.7) * H;
      const y1 = Math.pow(t1, 1.7) * H;
      // Top riding deck (+Y outward)
      mb.addQuad([-W, y0, z0], [W, y0, z0], [W, y1, z1], [-W, y1, z1], snowTop, 0.18, 0);
      // Flared snow embankments buried deep (-5.5m) into the mountainside
      mb.addQuad([-WB, B, z1], [-WB, B, z0], [-W, y0, z0], [-W, y1, z1], snowSide, 0.12, 0);
      mb.addQuad([ WB, B, z0], [ WB, B, z1], [ W, y1, z1], [ W, y0, z0], snowSide, 0.12, 0);
      if (i >= steps - 3) {
        for (const side of [-1, 1]) {
          const xIn = side * (W - 0.24), xOut = side * (W + 0.03);
          const xa = Math.min(xIn, xOut), xb = Math.max(xIn, xOut);
          mb.addQuad([xa, y0 + 0.03, z0], [xb, y0 + 0.03, z0], [xb, y1 + 0.03, z1], [xa, y1 + 0.03, z1], lipMark, 0.25, 0.12);
        }
      }
    }
    // Back-face at lip (-Z outward) + bottom cap (-Y outward)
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

    // Deep stone base + wide wooden panoramic terrace extending in front (-Z)
    mb.addBox(0, -1.0, 0, 17.5, 4.4, 11.5, stone, 0.10, 0);
    mb.addBox(0, 1.25, -7.8, 17.5, 0.35, 4.4, woodDk, 0.12, 0);
    // Terrace wooden railing posts & handrail
    for (const rx of [-8.2, -5.5, -2.8, 2.8, 5.5, 8.2]) {
      mb.addBox(rx, 1.9, -9.8, 0.14, 1.1, 0.14, woodDk, 0.1, 0);
    }
    mb.addBox(-5.5, 2.38, -9.8, 5.6, 0.12, 0.16, wood, 0.1, 0);
    mb.addBox( 5.5, 2.38, -9.8, 5.6, 0.12, 0.16, wood, 0.1, 0);
    // Two terrace picnic tables + alpine umbrellas
    for (const tx of [-5.8, 5.8]) {
      mb.addBox(tx, 1.95, -7.8, 1.8, 0.10, 1.0, wood, 0.12, 0);
      mb.addCylinder(tx, 1.4, 3.6, -7.8, 0.05, 0.05, 6, steel, 0.3, 0);
      mb.addBox(tx, 3.65, -7.8, 2.4, 0.14, 2.4, accent, 0.2, 0.05);
    }

    // Main two-level timber & glass summit station lodge
    mb.addBox(0, 3.4, 0, 15.6, 4.2, 9.6, wood, 0.12, 0);
    // Panoramic warm glowing windows on all 4 sides
    for (const sx of [-5.2, -2.0, 2.0, 5.2]) {
      mb.addBox(sx, 3.4,  4.85, 2.3, 2.0, 0.12, win, 0.45, 1.0);
      mb.addBox(sx, 3.4, -4.85, 2.3, 2.0, 0.12, win, 0.45, 1.0);
    }
    for (const sz of [-2.2, 2.2]) {
      mb.addBox(-7.85, 3.4, sz, 0.12, 1.9, 2.6, win, 0.45, 1.0);
      mb.addBox( 7.85, 3.4, sz, 0.12, 1.9, 2.6, win, 0.45, 1.0);
    }
    // Red & white alpine station fascia band
    mb.addBox(0, 5.65, 0, 16.2, 0.65, 10.2, accent, 0.25, 0.16);
    mb.addBox(0, 5.65, -5.14, 6.4, 0.42, 0.08, snow, 0.2, 0.25);

    // Gondola arrival bay canopy + steel overhead beam + parked red gondola cabin!
    mb.addBox(0, 5.3, -6.9, 8.2, 0.36, 4.6, steel, 0.35, 0);
    mb.addCylinder(-3.8, 1.2, 5.2, -8.9, 0.20, 0.20, 6, steel, 0.35, 0);
    mb.addCylinder( 3.8, 1.2, 5.2, -8.9, 0.20, 0.20, 6, steel, 0.35, 0);
    // Red gondola cabin suspended under the canopy
    mb.addCylinder(0, 4.2, 5.2, -7.0, 0.07, 0.07, 6, steel, 0.4, 0);
    mb.addBox(0, 2.9, -7.0, 2.2, 2.1, 1.8, accent, 0.35, 0.08);
    mb.addBox(0, 3.15, -7.0, 2.26, 0.95, 1.55, glass, 0.85, 0.15);

    // Pitched snow-covered alpine roof + chimney
    const ex = 9.0, ey = 5.8, ry = 9.1, rz = 6.0;
    mb.addQuad([-ex, ey, rz], [0, ry, rz], [0, ry, -rz], [-ex, ey, -rz], steel, 0.15, 0);
    mb.addQuad([0, ry, rz], [ex, ey, rz], [ex, ey, -rz], [0, ry, -rz], steel, 0.15, 0);
    mb.addQuad([-ex - 0.1, ey + 0.36, rz + 0.1], [0, ry + 0.36, rz + 0.1], [0, ry + 0.36, -rz - 0.1], [-ex - 0.1, ey + 0.36, -rz - 0.1], snow, 0.22, 0);
    mb.addQuad([0, ry + 0.36, rz + 0.1], [ex + 0.1, ey + 0.36, rz + 0.1], [ex + 0.1, ey + 0.36, -rz - 0.1], [0, ry + 0.36, -rz - 0.1], snow, 0.22, 0);
    mb.addTriangle([-7.8, 5.8, 4.8], [7.8, 5.8, 4.8], [0, 8.9, 4.8], wood, 0.1, 0);
    mb.addTriangle([7.8, 5.8, -4.8], [-7.8, 5.8, -4.8], [0, 8.9, -4.8], wood, 0.1, 0);
    mb.addBox(-4.6, 8.2, 1.8, 1.1, 2.8, 1.1, stone, 0.1, 0);

    // Summit weather/radio antenna mast with glowing beacon
    mb.addCylinder(5.8, 6.8, 13.8, 0, 0.11, 0.05, 6, steel, 0.4, 0);
    mb.addBox(5.8, 11.4, 0, 1.6, 0.08, 0.08, steel, 0.4, 0);
    mb.addBox(5.8, 14.0, 0, 0.34, 0.34, 0.34, [1.0, 0.35, 0.15], 0.5, 1.0);
    return mb.toData();
  }


  function createLakeMesh() {
    // Berge enneigée + lit rocheux immergé + ponton en bois (la surface d'eau transparente est rendue par WATER_FS)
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
      // Submerged dark rocky lakebed under the transparent water (-1.6m)
      mb.addTriangle([0, -1.6, 0], [c1 * rx * 0.92, -0.35, s1 * rz * 0.92], [c0 * rx * 0.92, -0.35, s0 * rz * 0.92], bedCol, 0.1, 0);
      // Gentle snowy shoreline rim around the water edge
      const pIn0  = [c0 * rx * 0.92, -0.35, s0 * rz * 0.92];
      const pIn1  = [c1 * rx * 0.92, -0.35, s1 * rz * 0.92];
      const pRim0 = [c0 * rx * 1.12,  0.30, s0 * rz * 1.12];
      const pRim1 = [c1 * rx * 1.12,  0.30, s1 * rz * 1.12];
      const pSk0  = [c0 * rx * 1.32, -2.6,  s0 * rz * 1.32];
      const pSk1  = [c1 * rx * 1.32, -2.6,  s1 * rz * 1.32];
      mb.addQuad(pIn0, pIn1, pRim1, pRim0, snowBank, 0.16, 0);
      mb.addQuad(pRim0, pRim1, pSk1, pSk0, snowBank, 0.12, 0);
    }
    // Wooden viewing pier jutting out over the transparent water
    mb.addBox(rx * 0.78, 0.48, 0, 6.2, 0.16, 2.2, wood, 0.15, 0);
    for (const px of [rx * 0.58, rx * 0.78, rx * 0.96]) {
      mb.addCylinder(px, -1.5, 0.45, -0.9, 0.09, 0.08, 6, wood, 0.1, 0);
      mb.addCylinder(px, -1.5, 0.45,  0.9, 0.09, 0.08, 6, wood, 0.1, 0);
    }
    return mb.toData();
  }

  function createTunnelMesh() {
    // Segment de tunnel souterrain détaillé de 14.6 m : la VRAIE neige (avec tes traces!) passe au sol à l'intérieur !
    const mb = new MeshBuilder();
    const rockDark = [0.22, 0.24, 0.28];
    const rockMid  = [0.33, 0.35, 0.39];
    const snowTop  = [0.92, 0.96, 1.00];
    const vaultDk  = [0.09, 0.10, 0.13];
    const vaultRib = [0.18, 0.20, 0.24];
    const vaultLit = [0.28, 0.23, 0.17];
    const lampCol  = [1.00, 0.86, 0.48];
    const stripe   = [0.94, 0.36, 0.12];

    const L = 14.6;
    const rInX = 6.2, rInY = 6.4;
    const rOutX = 28.0, rOutY = 10.6; // Colline enneigée large et douce (plus de mur vertical!)
    const segs = 12;

    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI;
      const a1 = ((i + 1) / segs) * Math.PI;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const ix0 = -c0 * rInX, iy0 = s0 * rInY;
      const ix1 = -c1 * rInX, iy1 = s1 * rInY;
      // Profil de pente alpine douce (courbe en cloche qui se fond dans la neige au lieu d'un mur droit)
      const h0 = Math.pow(s0, 1.55);
      const h1 = Math.pow(s1, 1.55);
      const ox0 = -c0 * rOutX, oy0 = h0 * (rOutY + 2.8) - 2.8;
      const ox1 = -c1 * rOutX, oy1 = h1 * (rOutY + 2.8) - 2.8;

      // Voûte intérieure sombre en pierre/béton avec zone chaude éclairée sous la lampe
      const isUpper = (s0 + s1) * 0.5 > 0.58;
      mb.addQuad([ix1, iy1,  0.0], [ix0, iy0,  0.0], [ix0, iy0, -4.5], [ix1, iy1, -4.5], vaultDk, 0.08, 0.0);
      mb.addQuad([ix1, iy1, -4.5], [ix0, iy0, -4.5], [ix0, iy0, -10.1], [ix1, iy1, -10.1], isUpper ? vaultLit : vaultDk, 0.10, isUpper ? 0.28 : 0.04);
      mb.addQuad([ix1, iy1,-10.1], [ix0, iy0,-10.1], [ix0, iy0, -L], [ix1, iy1, -L], vaultDk, 0.08, 0.0);

      // Nervures architecturales en béton tous les 7 m
      for (const rz of [-2.2, -11.8]) {
        const rx0 = -c0 * (rInX - 0.24), ry0 = s0 * (rInY - 0.24);
        const rx1 = -c1 * (rInX - 0.24), ry1 = s1 * (rInY - 0.24);
        mb.addQuad([rx1, ry1, rz], [rx0, ry0, rz], [rx0, ry0, rz - 0.55], [rx1, ry1, rz - 0.55], vaultRib, 0.12, 0.02);
      }

      // Colline extérieure douce enneigée avec touches de roche sur les flancs (sans cloisons de bout qui dépassent!)
      const midH = (h0 + h1) * 0.5;
      const extCol = midH > 0.35 ? snowTop : (midH > 0.14 ? rockMid : rockDark);
      mb.addQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, -L], [ox0, oy0, -L], extCol, midH > 0.35 ? 0.18 : 0.08, 0);
    }

    // Bourrelets de neige en bas des parois intérieures + bandes réfléchissantes orange
    for (const side of [-1, 1]) {
      mb.addBox(side * (rInX - 0.35), 0.22, -L * 0.5, 0.74, 0.52, L, snowTop, 0.16, 0.06);
      mb.addBox(side * (rInX - 0.08), 1.25, -L * 0.5, 0.10, 0.14, L * 0.62, stripe, 0.3, 0.78);
    }

    // Boîtier de lampe au plafond + diffuseur chaud lumineux
    mb.addBox(0, rInY - 0.10, -L * 0.5, 2.3, 0.14, 1.0, vaultRib, 0.3, 0);
    mb.addBox(0, rInY - 0.22, -L * 0.5, 2.0, 0.16, 0.80, lampCol, 0.5, 1.0);
    return mb.toData();
  }

  function createTunnelPortalMesh() {
    // Entrée/sortie monumentale en pierre de taille (100% double-face solide, zéro bloc transparent d'un côté!)
    const mb = new MeshBuilder();
    const stoneLt  = [0.44, 0.46, 0.50];
    const stoneDk  = [0.27, 0.29, 0.34];
    const rockMid  = [0.32, 0.34, 0.38];
    const snowCap  = [0.93, 0.96, 1.00];
    const orange   = [0.94, 0.34, 0.10];
    const white    = [0.96, 0.97, 0.99];
    const lamp     = [1.00, 0.88, 0.52];

    const rInX = 6.1, rInY = 6.3, rArchX = 7.7, rArchY = 7.9;
    const rOutX = 28.0, rOutY = 10.6;
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI, a1 = ((i + 1) / segs) * Math.PI;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const col = (i % 2 === 0) ? stoneLt : stoneDk;
      const ix0 = -c0 * rInX, iy0 = s0 * rInY, ix1 = -c1 * rInX, iy1 = s1 * rInY;
      const ax0 = -c0 * rArchX, ay0 = s0 * rArchY, ax1 = -c1 * rArchX, ay1 = s1 * rArchY;
      // Face avant (+Z), face arrière (-Z), dessus et intrados de l'arche en pierre (fermé des 2 côtés!)
      mb.addQuad([ax1, ay1,  0.85], [ax0, ay0,  0.85], [ix0, iy0,  0.85], [ix1, iy1,  0.85], col, 0.16, 0);
      mb.addQuad([ax0, ay0, -0.55], [ax1, ay1, -0.55], [ix1, iy1, -0.55], [ix0, iy0, -0.55], stoneDk, 0.12, 0);
      mb.addQuad([ax0, ay0,  0.85], [ax1, ay1,  0.85], [ax1, ay1, -0.55], [ax0, ay0, -0.55], col, 0.14, 0);
      mb.addQuad([ix1, iy1,  0.85], [ix0, iy0,  0.85], [ix0, iy0, -0.55], [ix1, iy1, -0.55], stoneDk, 0.12, 0);

      // Talus rocheux/enneigé qui ferme proprement la colline autour du portique (double face, jamais troué!)
      const h0 = Math.pow(s0, 1.55), h1 = Math.pow(s1, 1.55);
      const ox0 = -c0 * rOutX, oy0 = h0 * (rOutY + 2.8) - 2.8;
      const ox1 = -c1 * rOutX, oy1 = h1 * (rOutY + 2.8) - 2.8;
      const midH = (h0 + h1) * 0.5;
      const slopeCol = midH > 0.42 ? snowCap : rockMid;
      // Pente douce qui descend vers l'avant (+Z = +5.5m) pour fondre la colline dans la montagne!
      mb.addQuad([ox1, oy1, -0.15], [ox0, oy0, -0.15], [ax0, ay0, 0.55], [ax1, ay1, 0.55], slopeCol, 0.12, 0);
      mb.addQuad([ox0, oy0, -0.15], [ox1, oy1, -0.15], [ax1, ay1, 0.55], [ax0, ay0, 0.55], rockMid, 0.10, 0);
    }
    // Linteau en pierre + corniche de neige + projecteur d'entrée
    mb.addBox(0, rArchY + 0.35, 0.25, 16.4, 1.15, 1.45, stoneLt, 0.15, 0);
    mb.addBox(0, rArchY + 1.05, 0.25, 16.8, 0.38, 1.65, snowCap, 0.22, 0);
    mb.addBox(0, rInY + 0.55, 0.92, 2.4, 0.45, 0.25, lamp, 0.5, 1.0);
    // Murs d'aile en pierre + chevrons orange/blanc haute visibilité
    for (const side of [-1, 1]) {
      mb.addBox(side * 8.8, 1.6, 0.35, 3.6, 8.8, 1.6, stoneDk, 0.14, 0);
      mb.addBox(side * 6.55, 2.2, 0.95, 0.65, 4.4, 0.18, orange, 0.28, 0.45);
      mb.addBox(side * 6.55, 3.0, 1.02, 0.68, 0.55, 0.08, white, 0.25, 0.35);
      mb.addBox(side * 6.55, 1.4, 1.02, 0.68, 0.55, 0.08, white, 0.25, 0.35);
    }
    return mb.toData();
  }

  function createGroomerMesh() {
    // Dameuse PistenBully 600 détaillée (chenilles + galets, cabine vitrée inclinée, rampe de phares, gyrophare, lame articulée, fraise)
    const mb = new MeshBuilder();
    const red    = [0.88, 0.15, 0.12];
    const redDk  = [0.62, 0.10, 0.09];
    const dark   = [0.12, 0.14, 0.17];
    const steel  = [0.54, 0.58, 0.64];
    const glass  = [0.14, 0.22, 0.32];
    const beacon = [1.00, 0.58, 0.06];
    const light  = [1.00, 0.96, 0.82];

    // Helper for horizontal cylinder wheel along X
    const addWheelX = (x0, x1, cy, cz, r, col) => {
      const segs = 8;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const y0 = cy + Math.cos(a0) * r, z0 = cz + Math.sin(a0) * r;
        const y1 = cy + Math.cos(a1) * r, z1 = cz + Math.sin(a1) * r;
        mb.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1], col, 0.3, 0);
        mb.addTriangle([x0, cy, cz], [x0, y1, z1], [x0, y0, z0], col, 0.25, 0);
        mb.addTriangle([x1, cy, cz], [x1, y0, z0], [x1, y1, z1], col, 0.25, 0);
      }
    };

    // 1. Wide twin caterpillar tracks + bogie wheels + metallic snow cleats
    for (const sx of [-1.42, 1.42]) {
      mb.addBox(sx, 0.44, 0.05, 0.96, 0.14, 3.85, dark, 0.2, 0);
      mb.addBox(sx, 0.86, 0.05, 0.96, 0.12, 3.65, dark, 0.2, 0);
      mb.addBox(sx, 0.62, 0.05, 0.26, 0.42, 3.40, steel, 0.35, 0);
      for (const wz of [-1.55, -0.75, 0.05, 0.85, 1.65]) {
        addWheelX(sx - 0.44, sx + 0.44, 0.48, wz, 0.34, wz === 1.65 ? redDk : dark);
      }
      // Track grouser bars (barrettes métalliques)
      for (let gz = -1.6; gz <= 1.7; gz += 0.42) {
        mb.addBox(sx, 0.94, gz, 1.02, 0.05, 0.08, steel, 0.45, 0);
      }
    }

    // 2. Sculpted chassis + tapered rear engine hood + exhaust stack
    mb.addBox(0, 1.08, 0.42, 1.92, 0.56, 3.55, red, 0.32, 0);
    mb.addBox(0, 1.48, 0.95, 1.68, 0.46, 2.15, redDk, 0.28, 0);
    mb.addBox(0, 1.52, 2.04, 1.42, 0.36, 0.06, dark, 0.2, 0); // grille arrière
    mb.addCylinder(0.72, 1.55, 2.65, 0.35, 0.06, 0.055, 6, steel, 0.55, 0); // échappement

    // 3. Sloped aerodynamic panoramic cab (angled front windshield, not a flat cube!)
    const cabB = 1.32, cabT = 2.52;
    mb.addBox(0, 1.88, -0.52, 2.05, 1.12, 1.32, red, 0.34, 0);
    // Sloped front nose + panoramic angled windshield quads
    mb.addQuad([-0.98, cabB, -1.68], [0.98, cabB, -1.68], [0.92, cabT - 0.08, -1.20], [-0.92, cabT - 0.08, -1.20], glass, 0.95, 0.08);
    mb.addQuad([-0.98, cabB, -1.18], [-0.98, cabB, -1.68], [-0.92, cabT - 0.08, -1.20], [-0.92, cabT - 0.08, -1.18], red, 0.3, 0);
    mb.addQuad([ 0.98, cabB, -1.68], [ 0.98, cabB, -1.18], [ 0.92, cabT - 0.08, -1.18], [ 0.92, cabT - 0.08, -1.20], red, 0.3, 0);
    // Side cab windows & wing mirrors
    mb.addBox(-1.04, 1.96, -0.62, 0.05, 0.72, 1.05, glass, 0.92, 0.06);
    mb.addBox( 1.04, 1.96, -0.62, 0.05, 0.72, 1.05, glass, 0.92, 0.06);
    mb.addBox(-1.26, 2.05, -1.10, 0.14, 0.32, 0.08, dark, 0.3, 0);
    mb.addBox( 1.26, 2.05, -1.10, 0.14, 0.32, 0.08, dark, 0.3, 0);
    // Roof rack + 4 bright work floodlights + twin amber beacons
    mb.addBox(0, 2.52, -0.62, 1.92, 0.10, 1.25, dark, 0.3, 0);
    for (const lx of [-0.72, -0.26, 0.26, 0.72]) {
      mb.addBox(lx, 2.64, -1.22, 0.22, 0.14, 0.12, light, 0.5, 1.0);
    }
    mb.addBox(-0.62, 2.74, -0.55, 0.24, 0.28, 0.24, beacon, 0.5, 1.0);
    mb.addBox( 0.62, 2.74, -0.55, 0.24, 0.28, 0.24, beacon, 0.5, 1.0);

    // 4. Articulated 3-section curved front snow-plow blade (lame avant + ailes inclinées + vérins)
    mb.addBox(0, 0.56, -2.55, 2.6, 1.02, 0.16, steel, 0.48, 0);
    mb.addBox(-1.68, 0.56, -2.35, 1.05, 1.02, 0.16, steel, 0.48, 0);
    mb.addBox( 1.68, 0.56, -2.35, 1.05, 1.02, 0.16, steel, 0.48, 0);
    mb.addBox(-0.48, 0.58, -2.02, 0.16, 0.18, 0.95, dark, 0.35, 0);
    mb.addBox( 0.48, 0.58, -2.02, 0.16, 0.18, 0.95, dark, 0.35, 0);

    // 5. Rear hydraulic corduroy tiller finisher (fraise arrière + volets rouges)
    mb.addBox(0, 0.50, 2.48, 0.85, 0.24, 0.75, dark, 0.3, 0);
    mb.addBox(0, 0.38, 2.95, 4.6, 0.42, 0.78, red, 0.3, 0);
    mb.addBox(0, 0.14, 3.32, 4.75, 0.18, 0.28, dark, 0.2, 0);
    return mb.toData();
  }

  return {
    createPineTreeMesh,
    createRockMesh,
    createChaletMesh,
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
    createLakeMesh,
    createTunnelMesh,
    createTunnelPortalMesh,
    createGroomerMesh
  };
})();
