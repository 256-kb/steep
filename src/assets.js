/* src/assets.js — Dedicated 3D procedural/GLTF-compatible AAA alpine assets module with LOD support */
const AlpineAssets = (() => {
  const registry = new Map();

  function register(name, factory) {
    registry.set(name, factory);
  }

  function buildMarkerAAA() {
    const mb = new AlpineMeshes.MeshBuilder();
    const steel = [0.22, 0.25, 0.30];
    const poleCol = [0.16, 0.18, 0.22];
    const hiVis = [0.95, 0.36, 0.12];
    const blackBand = [0.11, 0.12, 0.14];
    const disc = [0.96, 0.98, 1.00];
    const rim = [0.88, 0.30, 0.10];

    // Buried steel ground sleeve & stepped collar
    mb.addCylinder(0, -1.60, 0.10, 0, 0.068, 0.056, 8, steel, 0.42, 0);
    // Fiberglass alpine piste pole with high-vis warning bands
    mb.addCylinder(0, 0.10, 1.45, 0, 0.044, 0.039, 8, poleCol, 0.24, 0);
    mb.addCylinder(0, 1.45, 1.75, 0, 0.042, 0.040, 8, blackBand, 0.26, 0);
    mb.addCylinder(0, 1.75, 2.42, 0, 0.041, 0.036, 8, hiVis, 0.30, 0.24);
    mb.addBox(0, 2.44, 0, 0.095, 0.05, 0.095, blackBand, 0.30, 0);
    // Clamp bracket + circular beveled numbered piste disc
    mb.addBox(0, 2.28, 0.01, 0.11, 0.10, 0.09, steel, 0.45, 0);
    mb.addBox(0, 2.28, 0, 0.30, 0.30, 0.055, rim, 0.32, 0.20);
    mb.addBox(0, 2.28, 0, 0.21, 0.21, 0.070, disc, 0.28, 0.16);
    // Angled directional trail chevron panel below disc
    mb.addBox(0.14, 1.98, 0, 0.26, 0.12, 0.04, blackBand, 0.28, 0);
    mb.addBox(0.16, 1.98, 0, 0.20, 0.06, 0.048, hiVis, 0.30, 0.20);
    return mb.toData();
  }

  function buildSideNetAAA() {
    const mb = new AlpineMeshes.MeshBuilder();
    const steel = [0.22, 0.25, 0.30];
    const poleCol = [0.15, 0.17, 0.21];
    const cap = [0.97, 0.86, 0.18];
    const netCol = [0.95, 0.35, 0.10];
    const topBand = [0.98, 0.84, 0.18];
    const apronCol = [0.82, 0.88, 0.96];

    // Buried snow apron base keeping the net grounded on slopes
    mb.addBox(0, -0.05, -5.0, 0.28, 0.36, 10.1, apronCol, 0.16, 0);

    // 4 inclined fiberglass FIS B-Net flex-posts with steel spikes & safety caps
    for (let i = 0; i <= 3; i++) {
      const z = -i * (10.0 / 3.0);
      mb.addCylinder(0, -1.65, 0.10, z, 0.055, 0.048, 8, steel, 0.45, 0);
      mb.addCylinder(0, 0.10, 1.56, z, 0.046, 0.036, 8, poleCol, 0.26, 0);
      mb.addBox(0, 1.60, z, 0.10, 0.09, 0.10, cap, 0.32, 0.18);
    }

    // Upper & lower steel tension cables + horizontal woven safety webbing
    mb.addBox(0, 1.46, -5.0, 0.030, 0.030, 10.0, steel, 0.55, 0);
    mb.addBox(0, 0.16, -5.0, 0.030, 0.030, 10.0, steel, 0.55, 0);
    for (const y of [0.22, 0.54, 0.86, 1.18, 1.42]) {
      const isTop = y > 1.3;
      mb.addBox(0, y, -5.0, 0.042, isTop ? 0.095 : 0.062, 10.0, isTop ? topBand : netCol, 0.22, isTop ? 0.16 : 0.10);
    }
    // Vertical + angled webbing mesh straps
    for (let i = 1; i < 16; i++) {
      const z = -i * (10.0 / 16.0);
      mb.addBox(0, 0.82, z, 0.032, 1.22, 0.045, netCol, 0.20, 0.08);
    }
    for (let i = 0; i < 6; i++) {
      const zA = -i * (10.0 / 6.0);
      const zB = -(i + 1) * (10.0 / 6.0);
      mb.addQuad([0.02, 0.24, zA], [0.02, 0.24, zA - 0.10], [0.02, 1.38, zB - 0.10], [0.02, 1.38, zB], netCol, 0.20, 0.08);
      mb.addQuad([0.02, 1.38, zB], [0.02, 1.38, zB - 0.10], [0.02, 0.24, zA - 0.10], [0.02, 0.24, zA], netCol, 0.20, 0.08);
    }
    return mb.toData();
  }

  function buildTreeNetAAA() {
    const mb = new AlpineMeshes.MeshBuilder();
    const steel = [0.22, 0.25, 0.30];
    const padCol = [0.92, 0.30, 0.09];
    const netCol = [0.96, 0.36, 0.10];
    const topBand = [0.98, 0.86, 0.20];
    const pts = [[-1.9, -0.38], [-0.95, 0.18], [0, 0.38], [0.95, 0.18], [1.9, -0.38]];

    for (let i = 0; i < pts.length; i++) {
      if (i % 2 === 0) {
        mb.addCylinder(pts[i][0], -0.60, 0.15, pts[i][1], 0.055, 0.048, 8, steel, 0.42, 0);
        mb.addCylinder(pts[i][0], 0.15, 1.54, pts[i][1], 0.095, 0.088, 8, padCol, 0.22, 0.08);
        mb.addBox(pts[i][0], 1.58, pts[i][1], 0.14, 0.07, 0.14, topBand, 0.30, 0.16);
      }
      if (i < pts.length - 1) {
        const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        for (const y of [0.24, 0.62, 1.00, 1.38]) {
          const h = y > 1.2 ? 0.095 : 0.068;
          const col = y > 1.2 ? topBand : netCol;
          mb.addQuad([ax, y - h, az], [bx, y - h, bz], [bx, y + h, bz], [ax, y + h, az], col, 0.22, 0.12);
          mb.addQuad([bx, y - h, bz], [ax, y - h, az], [ax, y + h, az], [bx, y + h, bz], col, 0.22, 0.12);
        }
        mb.addBox(mx, 0.80, mz, 0.055, 1.18, 0.055, netCol, 0.20, 0.08);
      }
    }
    return mb.toData();
  }

  function buildCheckpointAAA() {
    const mb = new AlpineMeshes.MeshBuilder();
    const poleCol = [0.92, 0.28, 0.14];
    const padCol  = [0.88, 0.22, 0.14];
    const white   = [0.96, 0.98, 1.00];
    const alu     = [0.70, 0.75, 0.82];
    const dark    = [0.16, 0.19, 0.24];
    const glowCol = [0.28, 0.90, 1.00];

    for (const sx of [-4.2, 4.2]) {
      const dir = sx < 0 ? -1 : 1;
      // Ground anchor + World-Cup cylindrical foam impact mattress wrapping pole base
      mb.addBox(sx, -1.0, 0, 0.64, 2.2, 0.64, dark, 0.22, 0);
      mb.addCylinder(sx, 0.05, 1.55, 0, 0.28, 0.25, 12, padCol, 0.24, 0.10);
      mb.addCylinder(sx, 1.55, 1.62, 0, 0.26, 0.22, 12, dark, 0.24, 0);
      // Braced aluminum upright + outer diagonal truss strut
      mb.addCylinder(sx, 1.55, 3.62, 0, 0.095, 0.082, 10, alu, 0.68, 0);
      mb.addBox(sx + dir * 0.22, 2.45, 0, 0.05, 1.65, 0.06, dark, 0.40, 0);
      // Optical timing photo-cell sensor box at knee height
      mb.addBox(sx - dir * 0.24, 0.95, 0, 0.18, 0.24, 0.20, dark, 0.42, 0);
      mb.addBox(sx - dir * 0.34, 0.95, 0, 0.04, 0.10, 0.10, glowCol, 0.60, 0.95);
      // Glowing beacon cap + competition wing banner
      mb.addBox(sx, 3.72, 0, 0.22, 0.20, 0.22, glowCol, 0.70, 1.05);
      mb.addBox(sx + dir * 0.48, 2.85, 0, 0.80, 0.46, 0.06, poleCol, 0.25, 0.22);
      mb.addBox(sx + dir * 0.56, 2.85, 0, 0.50, 0.20, 0.075, white, 0.25, 0.15);
    }
    // Overhead braced arch truss + tensioned banner + glowing timing LED bar
    mb.addBox(0, 3.10, 0, 8.36, 0.64, 0.11, white, 0.24, 0.22);
    mb.addBox(0, 3.46, 0, 8.48, 0.14, 0.16, poleCol, 0.30, 0.32);
    mb.addBox(0, 2.74, 0, 8.48, 0.11, 0.15, glowCol, 0.45, 0.75);
    mb.addBox(0, 3.10, 0.065, 2.20, 0.40, 0.04, dark, 0.30, 0);
    return mb.toData();
  }

  register('pine', (lod) => (lod === 'lod' ? AlpineMeshes.createPineTreeLodAAAMesh() : AlpineMeshes.createPineTreeAAAMesh()));
  register('rock', (lod) => (lod === 'lod' ? AlpineMeshes.createRockMesh(19) : AlpineMeshes.createRockAAAMesh(19)));
  register('chalet', (lod) => (lod === 'lod' ? AlpineMeshes.createChaletMesh() : AlpineMeshes.createChaletAAAMesh()));
  register('marker', () => buildMarkerAAA());
  register('sideNet', () => buildSideNetAAA());
  register('treeNet', () => buildTreeNetAAA());
  register('checkpoint', () => buildCheckpointAAA());

  function getPropMesh(name, lod = 'high') {
    const factory = registry.get(name);
    if (!factory) return null;
    return factory(lod);
  }

  function listAssets() {
    return Array.from(registry.keys());
  }

  return { register, getPropMesh, listAssets };
})();
