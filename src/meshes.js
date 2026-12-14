/* src/meshes.js — Detailed procedural 3D meshes with normals, colors, and material tags */
const AlpineMeshes = (() => {
  class MeshBuilder {
    constructor() {
      this.verts = []; // stride 11: pos(3), norm(3), col(3), mat(2: spec, emissive)
      this.indices = [];
    }

    addTriangle(p0, p1, p2, c0, c1, c2, spec = 0.1, emissive = 0.0) {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      const base = this.verts.length / 11;
      const pts = [p0, p1, p2];
      const cols = [c0, c1 || c0, c2 || c0];
      for (let i = 0; i < 3; i++) {
        this.verts.push(
          pts[i][0], pts[i][1], pts[i][2],
          nx, ny, nz,
          cols[i][0], cols[i][1], cols[i][2],
          spec, emissive
        );
      }
      this.indices.push(base, base + 1, base + 2);
    }

    addQuad(p0, p1, p2, p3, col, spec = 0.1, emissive = 0.0) {
      this.addTriangle(p0, p1, p2, col, col, col, spec, emissive);
      this.addTriangle(p0, p2, p3, col, col, col, spec, emissive);
    }

    addBox(cx, cy, cz, sx, sy, sz, col, spec = 0.1, emissive = 0.0, topCol = null) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const v = [
        [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
        [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
        [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
        [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz]
      ];
      this.addQuad(v[0], v[1], v[2], v[3], col, spec, emissive); // front
      this.addQuad(v[5], v[4], v[7], v[6], col, spec, emissive); // back
      this.addQuad(v[4], v[0], v[3], v[7], col, spec, emissive); // left
      this.addQuad(v[1], v[5], v[6], v[2], col, spec, emissive); // right
      this.addQuad(v[3], v[2], v[6], v[7], topCol || col, spec, emissive); // top
      this.addQuad(v[4], v[5], v[1], v[0], col, spec, emissive); // bottom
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

  // Detailed 5-tier Alpine Spruce with scalloped drooping branches + snow caps
  function createPineTreeMesh() {
    const mb = new MeshBuilder();
    const trunkDark = [0.24, 0.16, 0.11];
    const pineDeep = [0.08, 0.21, 0.14];
    const pineMid = [0.12, 0.29, 0.18];
    const snowTop = [0.92, 0.96, 1.0];
    const snowEdge = [0.76, 0.86, 0.95];

    // Flared trunk
    mb.addCylinder(0, -0.35, 1.85, 0, 0.28, 0.13, 7, trunkDark, 0.05, 0);

    const tiers = [
      { yBase: 1.05, yTip: 3.15, rOuter: 1.75, segs: 12, droop: 0.34, snowScale: 0.94 },
      { yBase: 2.15, yTip: 4.15, rOuter: 1.48, segs: 11, droop: 0.29, snowScale: 0.95 },
      { yBase: 3.25, yTip: 5.10, rOuter: 1.18, segs: 10, droop: 0.24, snowScale: 0.96 },
      { yBase: 4.25, yTip: 5.95, rOuter: 0.88, segs: 9,  droop: 0.18, snowScale: 0.97 },
      { yBase: 5.15, yTip: 6.85, rOuter: 0.56, segs: 8,  droop: 0.12, snowScale: 0.98 }
    ];

    for (let t = 0; t < tiers.length; t++) {
      const tr = tiers[t];
      const tip = [0, tr.yTip, 0];
      const underCenter = [0, tr.yBase + 0.12, 0];
      const ring = [];
      const snowRing = [];

      for (let i = 0; i < tr.segs; i++) {
        const a = (i / tr.segs) * Math.PI * 2 + t * 0.31;
        const scallop = (i % 2 === 0) ? 1.08 : 0.78;
        const r = tr.rOuter * scallop;
        const droop = tr.droop * scallop;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        ring.push([x, tr.yBase - droop, z]);
        snowRing.push([x * tr.snowScale, tr.yBase - droop + 0.085, z * tr.snowScale]);
      }

      for (let i = 0; i < tr.segs; i++) {
        const j = (i + 1) % tr.segs;
        // Pine underside & outer foliage
        mb.addTriangle(ring[i], ring[j], underCenter, pineDeep, pineDeep, pineDeep, 0.05, 0);
        mb.addTriangle(ring[j], ring[i], tip, pineMid, pineMid, pineDeep, 0.08, 0);

        // Thick sculpted snow mantle resting atop each branch
        const snowTip = [0, tr.yTip + 0.08, 0];
        mb.addTriangle(snowRing[j], snowRing[i], snowTip, snowEdge, snowEdge, snowTop, 0.25, 0);
      }
    }

    return mb.toData();
  }

  // Faceted granite cliff boulder with snow-dusted upper faces
  function createRockMesh(seed = 17) {
    const t = (1 + Math.sqrt(5)) / 2;
    const baseVerts = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ];
    const baseFaces = [
      [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
      [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
      [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
      [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]
    ];

    // Subdivide once into 80 crisp granite facets
    const midCache = new Map();
    const verts = baseVerts.map(v => {
      const l = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / l, v[1] / l, v[2] / l];
    });
    function getMid(a, b) {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (midCache.has(key)) return midCache.get(key);
      const va = verts[a], vb = verts[b];
      let x = (va[0] + vb[0]) * 0.5;
      let y = (va[1] + vb[1]) * 0.5;
      let z = (va[2] + vb[2]) * 0.5;
      const l = Math.hypot(x, y, z) || 1;
      const idx = verts.length;
      verts.push([x / l, y / l, z / l]);
      midCache.set(key, idx);
      return idx;
    }

    const faces = [];
    for (const [a, b, c] of baseFaces) {
      const ab = getMid(a, b);
      const bc = getMid(b, c);
      const ca = getMid(c, a);
      faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }

    // Apply angular geological deformation
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      const ridge = AlpineMath.noise2D(v[0] * 2.1 + seed, v[2] * 2.1 - seed) * 0.28;
      const angular = Math.abs(AlpineMath.noise2D(v[1] * 2.7 + v[0], v[2] * 2.3)) * 0.24;
      const sx = 1.28 + ridge;
      const sy = 0.85 + angular;
      const sz = 1.15 - ridge * 0.6;
      v[0] *= sx;
      v[1] = v[1] * sy + 0.15;
      v[2] *= sz;
      if (v[1] < -0.45) v[1] = -0.45;
    }

    const mb = new MeshBuilder();
    const rockDark = [0.24, 0.27, 0.32];
    const rockLight = [0.43, 0.46, 0.51];
    const snowCol = [0.92, 0.96, 1.0];

    for (const [ia, ib, ic] of faces) {
      const p0 = verts[ia], p1 = verts[ib], p2 = verts[ic];
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      let ny = uz * vx - ux * vz;
      const len = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx) || 1;
      ny /= len;

      const cBase = (p0[1] > 0.1) ? rockLight : rockDark;
      const snowMix = AlpineMath.smoothstep(0.42, 0.72, ny);
      const col = [
        AlpineMath.lerp(cBase[0], snowCol[0], snowMix),
        AlpineMath.lerp(cBase[1], snowCol[1], snowMix),
        AlpineMath.lerp(cBase[2], snowCol[2], snowMix)
      ];
      mb.addTriangle(p0, p1, p2, col, col, col, snowMix * 0.25 + 0.08, 0);
    }

    return mb.toData();
  }

  // Detailed Savoyard Alpine Chalet (stone base, timber walls, snow roof, warm windows, chimney)
  function createChaletMesh() {
    const mb = new MeshBuilder();
    const stone = [0.40, 0.42, 0.46];
    const timber = [0.42, 0.25, 0.14];
    const timberDark = [0.27, 0.15, 0.09];
    const snowRoof = [0.94, 0.97, 1.0];
    const windowGlow = [1.0, 0.74, 0.34];

    // Stone basement
    mb.addBox(0, 0.65, 0, 5.2, 1.6, 6.4, stone, 0.08, 0);
    // Main timber floor
    mb.addBox(0, 2.45, 0, 4.9, 2.0, 6.0, timber, 0.1, 0);
    // Front balcony deck + railing
    mb.addBox(0, 1.55, 3.35, 4.7, 0.16, 1.1, timberDark, 0.08, 0);
    mb.addBox(0, 2.15, 3.85, 4.7, 0.12, 0.12, timberDark, 0.08, 0);
    for (let x = -2.1; x <= 2.11; x += 0.7) {
      mb.addBox(x, 1.85, 3.85, 0.1, 0.55, 0.1, timberDark, 0.08, 0);
    }

    // Warm emissive windows (front, back, sides)
    mb.addBox(-1.2, 2.5, 3.03, 0.9, 0.85, 0.08, windowGlow, 0.5, 1.0);
    mb.addBox( 1.2, 2.5, 3.03, 0.9, 0.85, 0.08, windowGlow, 0.5, 1.0);
    mb.addBox(0, 3.9, 3.03, 0.85, 0.75, 0.08, windowGlow, 0.5, 1.0);
    mb.addBox(-1.2, 2.5, -3.03, 0.9, 0.85, 0.08, windowGlow, 0.5, 0.9);
    mb.addBox( 1.2, 2.5, -3.03, 0.9, 0.85, 0.08, windowGlow, 0.5, 0.9);
    mb.addBox(-2.48, 2.5, -1.2, 0.08, 0.85, 0.95, windowGlow, 0.5, 0.9);
    mb.addBox(-2.48, 2.5,  1.2, 0.08, 0.85, 0.95, windowGlow, 0.5, 0.9);
    mb.addBox( 2.48, 2.5, -1.2, 0.08, 0.85, 0.95, windowGlow, 0.5, 0.9);
    mb.addBox( 2.48, 2.5,  1.2, 0.08, 0.85, 0.95, windowGlow, 0.5, 0.9);

    // Gable front & back triangles
    const fl = [-2.45, 3.45, 3.0], fr = [2.45, 3.45, 3.0], ft = [0, 5.2, 3.0];
    const bl = [-2.45, 3.45, -3.0], br = [2.45, 3.45, -3.0], bt = [0, 5.2, -3.0];
    mb.addTriangle(fl, fr, ft, timber, timber, timber, 0.08, 0);
    mb.addTriangle(br, bl, bt, timber, timber, timber, 0.08, 0);

    // Overhanging wooden roof + thick snow blanket
    const eaveX = 3.25, eaveY = 3.15, ridgeY = 5.45, roofZ = 3.75;
    // Left roof slope (wood underside)
    mb.addQuad([-eaveX, eaveY, roofZ], [0, ridgeY, roofZ], [0, ridgeY, -roofZ], [-eaveX, eaveY, -roofZ], timberDark, 0.1, 0);
    // Right roof slope (wood underside)
    mb.addQuad([0, ridgeY, roofZ], [eaveX, eaveY, roofZ], [eaveX, eaveY, -roofZ], [0, ridgeY, -roofZ], timberDark, 0.1, 0);
    // Snow layer on roof
    const sy = 0.28;
    mb.addQuad([-eaveX - 0.06, eaveY + sy, roofZ + 0.06], [0, ridgeY + sy, roofZ + 0.06], [0, ridgeY + sy, -roofZ - 0.06], [-eaveX - 0.06, eaveY + sy, -roofZ - 0.06], snowRoof, 0.22, 0);
    mb.addQuad([0, ridgeY + sy, roofZ + 0.06], [eaveX + 0.06, eaveY + sy, roofZ + 0.06], [eaveX + 0.06, eaveY + sy, -roofZ - 0.06], [0, ridgeY + sy, -roofZ - 0.06], snowRoof, 0.22, 0);

    // Chimney
    mb.addBox(-1.3, 4.9, -1.3, 0.72, 1.9, 0.72, stone, 0.08, 0, snowRoof);

    return mb.toData();
  }

  // Ski lift pylon + crossbeam + suspended double chairlift seat
  function createPylonMesh() {
    const mb = new MeshBuilder();
    const steel = [0.36, 0.41, 0.47];
    const steelDark = [0.18, 0.22, 0.27];
    const orangeAccent = [0.96, 0.36, 0.12];

    // Concrete footing
    mb.addBox(0, 0.2, 0, 1.4, 1.0, 1.4, [0.55, 0.58, 0.62], 0.05, 0);
    // Tapered steel tower
    mb.addCylinder(0, 0.7, 11.2, 0, 0.45, 0.26, 8, steel, 0.45, 0);
    // Top crossbeam
    mb.addBox(0, 11.1, 0, 7.6, 0.45, 0.45, steelDark, 0.5, 0);
    // Sheave wheel assemblies
    mb.addBox(-3.4, 11.35, 0, 0.5, 0.55, 2.4, orangeAccent, 0.35, 0);
    mb.addBox( 3.4, 11.35, 0, 0.5, 0.55, 2.4, orangeAccent, 0.35, 0);
    // Cable segment spanning +/-18m along Z
    mb.addBox(-3.4, 11.65, 0, 0.07, 0.07, 36.0, steelDark, 0.6, 0);
    mb.addBox( 3.4, 11.65, 0, 0.07, 0.07, 36.0, steelDark, 0.6, 0);
    // Suspended chairlift seat on left cable
    mb.addBox(-3.4, 9.7, 0, 0.09, 3.6, 0.09, steelDark, 0.4, 0);
    mb.addBox(-3.4, 7.9, 0.1, 1.9, 0.14, 0.72, orangeAccent, 0.3, 0);
    mb.addBox(-3.4, 8.45, -0.22, 1.9, 0.95, 0.14, steelDark, 0.2, 0);

    return mb.toData();
  }

  // Course Slalom / Checkpoint Arch Gate
  function createGateMesh() {
    const mb = new MeshBuilder();
    const poleCol = [0.96, 0.36, 0.12];
    const bannerCol = [0.12, 0.72, 0.96];
    const beaconCol = [1.0, 0.42, 0.12];

    // Left & right high-vis poles
    mb.addCylinder(-4.5, -0.2, 4.6, 0, 0.15, 0.12, 8, poleCol, 0.35, 0.25);
    mb.addCylinder( 4.5, -0.2, 4.6, 0, 0.15, 0.12, 8, poleCol, 0.35, 0.25);
    // Arch cross banner
    mb.addBox(0, 4.35, 0, 9.2, 0.65, 0.22, bannerCol, 0.3, 0.45);
    // Glowing top beacons
    mb.addBox(-4.5, 4.85, 0, 0.42, 0.42, 0.42, beaconCol, 0.5, 0.95);
    mb.addBox( 4.5, 4.85, 0, 0.42, 0.42, 0.42, beaconCol, 0.5, 0.95);
    return mb.toData();
  }

  // Snowpark Kicker / Jump Marker Flag
  function createFlagMarkerMesh() {
    const mb = new MeshBuilder();
    mb.addCylinder(0, -0.2, 2.6, 0, 0.06, 0.05, 6, [0.15, 0.18, 0.22], 0.3, 0);
    mb.addBox(0.32, 2.2, 0, 0.64, 0.48, 0.04, [1.0, 0.36, 0.12], 0.2, 0.45);
    return mb.toData();
  }

  // Low-poly diamond/octahedron snow puff for instanced particles
  function createParticleMesh() {
    const verts = [];
    const indices = [];
    const pts = [
      [0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]
    ];
    const tris = [
      [0,1,2],[0,2,3],[0,3,4],[0,4,1],
      [5,2,1],[5,3,2],[5,4,3],[5,1,4]
    ];
    for (const p of pts) verts.push(p[0], p[1], p[2]);
    for (const t of tris) indices.push(t[0], t[1], t[2]);
    return {
      vertices: new Float32Array(verts),
      indices: new Uint16Array(indices),
      indexCount: indices.length
    };
  }

  return {
    createPineTreeMesh,
    createRockMesh,
    createChaletMesh,
    createPylonMesh,
    createGateMesh,
    createFlagMarkerMesh,
    createParticleMesh
  };
})();
