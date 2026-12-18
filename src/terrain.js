/* src/terrain.js — Infinite shared CPU/GPU mountain + multi-res follower mesh + cell-streamed props */
const AlpineTerrain = (() => {
  const GRID_N = 105; // 105x105 vertices (38% faster GPU, 0.28m crisp center zone for 3D snow deformation)
  const FINE_HALF = 24; // 24 steps * 0.28m = +/- 6.72m crisp ski zone
  const FINE_STEP = 0.28;
  const CELL_SIZE = 38;

  function centerX(z) {
    if (map && map.openMountain) return 0.0;
    const ph = (map && map.seedPhase) || 0.0;
    const fq = (map && map.curveFreq) || 1.0;
    const am = (map && map.curveAmp !== undefined) ? map.curveAmp : 1.0;
    const zs = z * fq + ph;
    return (Math.sin(zs * 0.0046) * 110.0 + Math.sin(zs * 0.0105 + 0.8) * 38.0 + Math.cos(zs * 0.0019) * 70.0) * am;
  }

  function pisteSplit(z) {
    const sm = (map && map.splitMult !== undefined) ? map.splitMult : 1.0;
    if (!map || map.openMountain || map.valleyHalf < 18.0 || sm <= 0.01) return 0.0;
    const ph = map.seedPhase || 0.0;
    const fq = map.curveFreq || 1.0;
    const t = AlpineMath.smoothstep(0.22, 0.72, Math.sin((z * fq + ph) * 0.0108 + 0.5));
    return t * 24.0 * sm;
  }

  function pisteHalfW() {
    if (!map || map.openMountain) return 15.0;
    return AlpineMath.clamp(map.valleyHalf * 0.30, 8.0, 16.0);
  }

  function distToCorridorPiste(x, z) {
    const cx = centerX(z);
    const sp = pisteSplit(z);
    return Math.min(Math.abs(x - (cx - sp)), Math.abs(x - (cx + sp)));
  }

  // Cartes : paramètres partagés CPU/GPU (uMapA/B/C/D/E dans le shader)
  const MAPS = [
    { id: 'libre', name: 'Libre', desc: 'Vraie montagne 360° & station au sommet',
      openMountain: true, slope: 0.34, valleyHalf: 999, valleyW: 50, valleyH: 0, macro: 0, roll: 0, micro: 0, ridge: 0,
      kick: 0, kickPeriod: 200, rampW: 7, rampSpread: 0, rampSkip: 0, rails: false,
      cliff: 0, cliffPeriod: 120, trees: 1.25, rocks: 0.9, chalets: 0.08, maxSpeed: 46, lift: true },
    { id: 'snowpark', name: 'Snowpark', desc: 'Ramps de neige variées & rails à slider',
      slope: 0.18, valleyHalf: 68, valleyW: 46, valleyH: 14, macro: 4.5, roll: 0.7, micro: 0.45, ridge: 24,
      kick: 5.8, kickPeriod: 85, rampW: 9.5, rampSpread: 17.5, rampSkip: 3.0, rails: true,
      cliff: 0, cliffPeriod: 120, trees: 0.95, rocks: 0.18, chalets: 0.05, maxSpeed: 40, lift: true },
    { id: 'easy', name: 'Easy', desc: 'Large piste douce & mini-ramps',
      slope: 0.15, valleyHalf: 72, valleyW: 48, valleyH: 13, macro: 7, roll: 0.9, micro: 0.65, ridge: 22,
      kick: 2.4, kickPeriod: 185, rampW: 7.5, rampSpread: 15.0, rampSkip: 0.0, rails: false,
      cliff: 0, cliffPeriod: 120, trees: 1.05, rocks: 0.2, chalets: 0.10, maxSpeed: 34, lift: true },
    { id: 'normal', name: 'Normal', desc: 'Vallée de poudreuse & mini-ramps',
      slope: 0.26, valleyHalf: 46, valleyW: 40, valleyH: 17, macro: 21, roll: 2.2, micro: 1.45, ridge: 40,
      kick: 2.8, kickPeriod: 195, rampW: 7.2, rampSpread: 13.0, rampSkip: 0.0, rails: false,
      cliff: 0, cliffPeriod: 120, trees: 1.25, rocks: 0.9, chalets: 0.10, maxSpeed: 40, lift: true },
    { id: 'hard', name: 'Hard', desc: 'Raide, forêt, rochers & kickers',
      slope: 0.54, valleyHalf: 24, valleyW: 26, valleyH: 26, macro: 32, roll: 3.6, micro: 1.55, ridge: 58,
      kick: 3.1, kickPeriod: 210, rampW: 6.2, rampSpread: 8.5, rampSkip: 0.0, rails: false,
      cliff: 2.2, cliffPeriod: 130, trees: 1.7, rocks: 1.9, chalets: 0.02, maxSpeed: 46, lift: true },
    { id: 'extreme', name: 'Extreme', desc: 'Couloir vertical, barres rocheuses',
      slope: 0.90, valleyHalf: 8, valleyW: 14, valleyH: 46, macro: 20, roll: 2.4, micro: 1.2, ridge: 92,
      kick: 3.0, kickPeriod: 230, rampW: 5.0, rampSpread: 3.5, rampSkip: 0.0, rails: false,
      cliff: 7.5, cliffPeriod: 95, trees: 0.35, rocks: 3.0, chalets: 0, maxSpeed: 54, lift: false }
  ];

  // 20 niveaux chronométrés uniques (4 paliers : Vallée, Alpage, Haute Montagne, Sommets Extrêmes)
  const LEVELS = [
    // I. Vallée
    { id: 'lvl01', num: 1,  tier: 'Vallée', name: 'Premier Virage',     tag: 'Piste large · Zénith',       theme: 0, dist: 950,  gold: 30, silver: 36, bronze: 45,
      slope: 0.17, valleyHalf: 68, valleyW: 48, valleyH: 13, macro: 6,  roll: 0.8, micro: 0.55, ridge: 22, kick: 2.2, kickPeriod: 210, rampW: 7.5, rampSpread: 12, rampSkip: 0, rails: false, cliff: 0, cliffPeriod: 140, trees: 1.0,  rocks: 0.15, chalets: 0.12, maxSpeed: 37, lift: true,  seedPhase: 120,  curveFreq: 0.80, curveAmp: 0.65, splitMult: 0.0 },
    { id: 'lvl02', num: 2,  tier: 'Vallée', name: 'Combe Dorée',        tag: 'Grandes courbes · Golden',   theme: 1, dist: 1100, gold: 32, silver: 38, bronze: 48,
      slope: 0.22, valleyHalf: 56, valleyW: 44, valleyH: 15, macro: 14, roll: 1.4, micro: 0.95, ridge: 30, kick: 2.6, kickPeriod: 190, rampW: 7.5, rampSpread: 14, rampSkip: 0, rails: false, cliff: 0, cliffPeriod: 140, trees: 1.15, rocks: 0.35, chalets: 0.12, maxSpeed: 40, lift: true,  seedPhase: 430,  curveFreq: 0.88, curveAmp: 1.25, splitMult: 0.9 },
    { id: 'lvl03', num: 3,  tier: 'Vallée', name: 'Slalom des Sapins',  tag: 'Virages S · Forêt dense',    theme: 0, dist: 1150, gold: 35, silver: 42, bronze: 52,
      slope: 0.24, valleyHalf: 28, valleyW: 32, valleyH: 18, macro: 16, roll: 1.8, micro: 1.10, ridge: 34, kick: 2.0, kickPeriod: 240, rampW: 6.5, rampSpread: 8,  rampSkip: 0, rails: false, cliff: 0, cliffPeriod: 140, trees: 1.95, rocks: 0.45, chalets: 0.05, maxSpeed: 40, lift: true,  seedPhase: 860,  curveFreq: 1.45, curveAmp: 1.05, splitMult: 0.0 },
    { id: 'lvl04', num: 4,  tier: 'Vallée', name: 'Kicker Valley',      tag: 'Snowpark fluide · Golden',   theme: 1, dist: 1200, gold: 35, silver: 42, bronze: 52,
      slope: 0.21, valleyHalf: 66, valleyW: 46, valleyH: 14, macro: 5,  roll: 0.7, micro: 0.45, ridge: 24, kick: 5.5, kickPeriod: 88,  rampW: 9.2, rampSpread: 16, rampSkip: 3, rails: true,  cliff: 0, cliffPeriod: 140, trees: 0.90, rocks: 0.15, chalets: 0.06, maxSpeed: 42, lift: true,  seedPhase: 1320, curveFreq: 0.75, curveAmp: 0.75, splitMult: 0.4 },
    { id: 'lvl05', num: 5,  tier: 'Vallée', name: 'Crépuscule Express', tag: 'Super-G rapide · Crépuscule',theme: 2, dist: 1350, gold: 31, silver: 37, bronze: 46,
      slope: 0.31, valleyHalf: 46, valleyW: 40, valleyH: 18, macro: 12, roll: 1.2, micro: 0.75, ridge: 36, kick: 2.8, kickPeriod: 220, rampW: 7.5, rampSpread: 10, rampSkip: 0, rails: false, cliff: 0, cliffPeriod: 140, trees: 0.95, rocks: 0.35, chalets: 0.08, maxSpeed: 48, lift: true,  seedPhase: 1790, curveFreq: 0.60, curveAmp: 0.24, splitMult: 0.0 },

    // II. Alpage
    { id: 'lvl06', num: 6,  tier: 'Alpage', name: 'Double Piste',       tag: 'Bifurcations · Zénith',      theme: 0, dist: 1300, gold: 34, silver: 41, bronze: 51,
      slope: 0.28, valleyHalf: 52, valleyW: 42, valleyH: 19, macro: 19, roll: 2.0, micro: 1.25, ridge: 42, kick: 3.2, kickPeriod: 180, rampW: 7.4, rampSpread: 13, rampSkip: 0, rails: false, cliff: 0, cliffPeriod: 140, trees: 1.35, rocks: 0.75, chalets: 0.08, maxSpeed: 44, lift: true,  seedPhase: 2240, curveFreq: 1.05, curveAmp: 0.90, splitMult: 1.55 },
    { id: 'lvl07', num: 7,  tier: 'Alpage', name: 'Rail City',          tag: 'Rails & kickers · Crépuscule',theme: 2, dist: 1250, gold: 35, silver: 42, bronze: 53,
      slope: 0.23, valleyHalf: 64, valleyW: 46, valleyH: 15, macro: 4,  roll: 0.6, micro: 0.40, ridge: 26, kick: 6.2, kickPeriod: 75,  rampW: 9.6, rampSpread: 14, rampSkip: 2, rails: true,  cliff: 0, cliffPeriod: 140, trees: 0.85, rocks: 0.15, chalets: 0.04, maxSpeed: 42, lift: true,  seedPhase: 2710, curveFreq: 0.82, curveAmp: 0.60, splitMult: 0.0 },
    { id: 'lvl08', num: 8,  tier: 'Alpage', name: 'Brouillard Blanc',   tag: 'Jour Blanc · Technique',     theme: 4, dist: 1200, gold: 34, silver: 41, bronze: 51,
      slope: 0.30, valleyHalf: 34, valleyW: 34, valleyH: 20, macro: 22, roll: 2.3, micro: 1.35, ridge: 44, kick: 2.5, kickPeriod: 205, rampW: 6.8, rampSpread: 9,  rampSkip: 0, rails: false, cliff: 0, cliffPeriod: 140, trees: 1.30, rocks: 0.85, chalets: 0.06, maxSpeed: 43, lift: true,  seedPhase: 3180, curveFreq: 1.25, curveAmp: 1.00, splitMult: 0.7 },
    { id: 'lvl09', num: 9,  tier: 'Alpage', name: 'Canyon de Granit',   tag: 'Falaises & rochers · Golden',theme: 1, dist: 1450, gold: 36, silver: 43, bronze: 54,
      slope: 0.39, valleyHalf: 22, valleyW: 24, valleyH: 34, macro: 24, roll: 2.6, micro: 1.40, ridge: 72, kick: 2.8, kickPeriod: 215, rampW: 6.2, rampSpread: 7,  rampSkip: 0, rails: false, cliff: 1.6, cliffPeriod: 140, trees: 0.70, rocks: 2.30, chalets: 0.02, maxSpeed: 46, lift: false, seedPhase: 3650, curveFreq: 1.12, curveAmp: 0.95, splitMult: 0.0 },
    { id: 'lvl10', num: 10, tier: 'Alpage', name: 'Nocturne Bleue',     tag: 'Lampe frontale · Minuit',    theme: 3, dist: 1400, gold: 36, silver: 43, bronze: 54,
      slope: 0.35, valleyHalf: 38, valleyW: 36, valleyH: 22, macro: 20, roll: 2.1, micro: 1.25, ridge: 46, kick: 3.4, kickPeriod: 175, rampW: 7.2, rampSpread: 11, rampSkip: 0, rails: false, cliff: 0, cliffPeriod: 140, trees: 1.45, rocks: 0.95, chalets: 0.10, maxSpeed: 45, lift: true,  seedPhase: 4120, curveFreq: 1.08, curveAmp: 1.05, splitMult: 0.8 },

    // III. Haute Montagne
    { id: 'lvl11', num: 11, tier: 'Haute Montagne', name: 'Mur de Poudreuse', tag: 'Pente raide · Neige profonde', theme: 0, dist: 1550, gold: 37, silver: 44, bronze: 55,
      slope: 0.50, valleyHalf: 32, valleyW: 30, valleyH: 26, macro: 34, roll: 3.8, micro: 1.60, ridge: 58, kick: 3.0, kickPeriod: 205, rampW: 6.5, rampSpread: 9,  rampSkip: 0, rails: false, cliff: 1.8, cliffPeriod: 145, trees: 1.15, rocks: 1.35, chalets: 0.03, maxSpeed: 48, lift: true,  seedPhase: 4590, curveFreq: 0.95, curveAmp: 1.15, splitMult: 1.0 },
    { id: 'lvl12', num: 12, tier: 'Haute Montagne', name: 'Forêt Interdite',  tag: 'Slalom serré · Crépuscule',    theme: 2, dist: 1450, gold: 38, silver: 46, bronze: 57,
      slope: 0.45, valleyHalf: 18, valleyW: 24, valleyH: 25, macro: 26, roll: 2.8, micro: 1.45, ridge: 52, kick: 2.2, kickPeriod: 240, rampW: 5.8, rampSpread: 5,  rampSkip: 0, rails: false, cliff: 1.4, cliffPeriod: 150, trees: 2.30, rocks: 1.30, chalets: 0.02, maxSpeed: 46, lift: false, seedPhase: 5060, curveFreq: 1.55, curveAmp: 0.95, splitMult: 0.0 },
    { id: 'lvl13', num: 13, tier: 'Haute Montagne', name: 'Big Air Arena',    tag: 'Méga-sauts & rails · Golden',  theme: 1, dist: 1600, gold: 38, silver: 45, bronze: 56,
      slope: 0.36, valleyHalf: 58, valleyW: 44, valleyH: 18, macro: 9,  roll: 1.1, micro: 0.65, ridge: 34, kick: 7.0, kickPeriod: 96,  rampW: 9.8, rampSpread: 16, rampSkip: 3, rails: true,  cliff: 0,   cliffPeriod: 140, trees: 0.85, rocks: 0.35, chalets: 0.04, maxSpeed: 49, lift: true,  seedPhase: 5530, curveFreq: 0.78, curveAmp: 0.65, splitMult: 0.5 },
    { id: 'lvl14', num: 14, tier: 'Haute Montagne', name: 'Blizzard Alpin',   tag: 'Raide · Jour Blanc',           theme: 4, dist: 1550, gold: 39, silver: 47, bronze: 58,
      slope: 0.54, valleyHalf: 24, valleyW: 26, valleyH: 28, macro: 30, roll: 3.4, micro: 1.55, ridge: 64, kick: 3.1, kickPeriod: 200, rampW: 6.2, rampSpread: 8,  rampSkip: 0, rails: false, cliff: 2.6, cliffPeriod: 125, trees: 1.40, rocks: 1.85, chalets: 0.02, maxSpeed: 48, lift: true,  seedPhase: 6010, curveFreq: 1.22, curveAmp: 1.05, splitMult: 0.8 },
    { id: 'lvl15', num: 15, tier: 'Haute Montagne', name: 'Nuit Noire',       tag: 'Couloir nocturne · Minuit',    theme: 3, dist: 1650, gold: 40, silver: 48, bronze: 60,
      slope: 0.60, valleyHalf: 19, valleyW: 22, valleyH: 32, macro: 28, roll: 3.1, micro: 1.45, ridge: 70, kick: 3.0, kickPeriod: 215, rampW: 5.8, rampSpread: 6,  rampSkip: 0, rails: false, cliff: 3.4, cliffPeriod: 120, trees: 1.15, rocks: 2.15, chalets: 0.02, maxSpeed: 50, lift: false, seedPhase: 6480, curveFreq: 1.18, curveAmp: 0.90, splitMult: 0.0 },

    // IV. Sommets Extrêmes
    { id: 'lvl16', num: 16, tier: 'Extrême', name: 'Face Nord',         tag: 'Vertigineux · Falaises',     theme: 0, dist: 1800, gold: 40, silver: 48, bronze: 60,
      slope: 0.76, valleyHalf: 15, valleyW: 18, valleyH: 40, macro: 25, roll: 2.8, micro: 1.35, ridge: 84, kick: 3.2, kickPeriod: 225, rampW: 5.4, rampSpread: 5,  rampSkip: 0, rails: false, cliff: 5.2, cliffPeriod: 110, trees: 0.65, rocks: 2.60, chalets: 0, maxSpeed: 53, lift: false, seedPhase: 6950, curveFreq: 1.10, curveAmp: 0.85, splitMult: 0.0 },
    { id: 'lvl17', num: 17, tier: 'Extrême', name: 'Aiguille d’Or',     tag: 'Vitesse folle · Golden',     theme: 1, dist: 1950, gold: 40, silver: 48, bronze: 60,
      slope: 0.74, valleyHalf: 18, valleyW: 20, valleyH: 38, macro: 22, roll: 2.4, micro: 1.25, ridge: 80, kick: 4.6, kickPeriod: 150, rampW: 6.4, rampSpread: 7,  rampSkip: 0, rails: false, cliff: 4.2, cliffPeriod: 125, trees: 0.55, rocks: 2.20, chalets: 0, maxSpeed: 55, lift: false, seedPhase: 7420, curveFreq: 0.85, curveAmp: 0.55, splitMult: 0.0 },
    { id: 'lvl18', num: 18, tier: 'Extrême', name: 'Couloir du Diable', tag: 'Ultra-étroit · Crépuscule',  theme: 2, dist: 1850, gold: 42, silver: 50, bronze: 63,
      slope: 0.86, valleyHalf: 10, valleyW: 15, valleyH: 45, macro: 21, roll: 2.5, micro: 1.25, ridge: 90, kick: 3.0, kickPeriod: 230, rampW: 5.0, rampSpread: 3.5,rampSkip: 0, rails: false, cliff: 6.6, cliffPeriod: 100, trees: 0.40, rocks: 2.90, chalets: 0, maxSpeed: 54, lift: false, seedPhase: 7890, curveFreq: 1.35, curveAmp: 0.82, splitMult: 0.0 },
    { id: 'lvl19', num: 19, tier: 'Extrême', name: 'Abysse de Minuit',  tag: 'Extrême nocturne · Minuit',  theme: 3, dist: 2000, gold: 43, silver: 52, bronze: 65,
      slope: 0.88, valleyHalf: 11, valleyW: 15, valleyH: 46, macro: 20, roll: 2.4, micro: 1.20, ridge: 92, kick: 3.4, kickPeriod: 210, rampW: 5.2, rampSpread: 4,  rampSkip: 0, rails: false, cliff: 7.0, cliffPeriod: 96,  trees: 0.35, rocks: 2.85, chalets: 0, maxSpeed: 55, lift: false, seedPhase: 8360, curveFreq: 1.22, curveAmp: 0.78, splitMult: 0.0 },
    { id: 'lvl20', num: 20, tier: 'Extrême', name: 'Sommet Vertige',    tag: 'Défi ultime · 2 400 m',      theme: 1, dist: 2400, gold: 49, silver: 59, bronze: 74,
      slope: 0.92, valleyHalf: 13, valleyW: 16, valleyH: 48, macro: 24, roll: 2.8, micro: 1.30, ridge: 96, kick: 5.5, kickPeriod: 135, rampW: 6.4, rampSpread: 5.5,rampSkip: 0, rails: false, cliff: 6.8, cliffPeriod: 102, trees: 0.45, rocks: 2.80, chalets: 0, maxSpeed: 56, lift: false, seedPhase: 8830, curveFreq: 1.15, curveAmp: 0.92, splitMult: 0.0 }
  ];

  let map = MAPS[3]; // Normal par défaut
  let mapIdx = 3;
  let activeLevelIdx = -1;
  function setMap(i) {
    activeLevelIdx = -1;
    mapIdx = ((i % MAPS.length) + MAPS.length) % MAPS.length;
    map = MAPS[mapIdx];
    cellCache.clear();
  }
  function setLevel(i) {
    activeLevelIdx = Math.max(0, Math.min(LEVELS.length - 1, i | 0));
    map = LEVELS[activeLevelIdx];
    cellCache.clear();
    return map;
  }
  function clearLevel() {
    if (activeLevelIdx >= 0) {
      activeLevelIdx = -1;
      map = MAPS[mapIdx];
      cellCache.clear();
    }
  }
  function getActiveLevel() { return activeLevelIdx >= 0 ? LEVELS[activeLevelIdx] : null; }
  function getActiveLevelIndex() { return activeLevelIdx; }
  function getMapIndex() { return activeLevelIdx >= 0 ? (100 + activeLevelIdx) : mapIdx; }
  function getMap() { return map; }
  function liftOffsetX() { return map.openMountain ? 19 : (pisteHalfW() + (map.valleyHalf >= 18 ? 30 : 12)); }

  function getPylon(k) {
    const z = k * 75;
    const x = centerX(z) + liftOffsetX();
    const y = getHeight(x, z, 0);
    const xPrev = centerX(z + 75) + liftOffsetX();
    const xNext = centerX(z - 75) + liftOffsetX();
    const yaw = Math.atan2(-(xNext - xPrev), 150);
    return { x, y, z, yaw };
  }

  function getSheave(pylon, side) {
    const sx = side * 3.1;
    return {
      x: pylon.x + sx * Math.cos(pylon.yaw),
      y: pylon.y + 11.0,
      z: pylon.z - sx * Math.sin(pylon.yaw)
    };
  }

  function getLiftPos(z, side = 0) {
    const k0 = Math.ceil(z / 75);
    const p0 = getPylon(k0);
    const p1 = getPylon(k0 - 1);
    const a = getSheave(p0, side);
    const b = getSheave(p1, side);
    const t = AlpineMath.clamp((k0 * 75 - z) / 75, 0, 1);
    const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      yaw
    };
  }

  function getCheckpointAt(k) {
    const z = -k * 120;
    const sp = pisteSplit(z);
    const branch = sp > 4.0 ? (k % 2 === 0 ? sp : -sp) : Math.sin(k * 2.15) * Math.min(8, pisteHalfW() * 0.45);
    const x = centerX(z) + branch;
    const s = getSample(x, z);
    const yaw = -Math.atan2(centerX(z - 15) - centerX(z + 15), 30);
    return { k, x, y: s.height, z, yaw };
  }



  function openPisteMask(x, z) {
    const r = Math.hypot(x, z);
    if (r < 24.0) return 0.0;
    const ang = Math.atan2(x, -z) - Math.sin(r * 0.0045) * 0.14;
    const d0 = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) * r;
    const d1 = Math.abs(Math.atan2(Math.sin(ang + 1.5708), Math.cos(ang + 1.5708))) * r;
    const d2 = Math.abs(Math.atan2(Math.sin(ang - 1.5708), Math.cos(ang - 1.5708))) * r;
    const d3 = Math.abs(Math.atan2(Math.sin(ang - Math.PI), Math.cos(ang - Math.PI))) * r;
    const dMin = Math.min(d0, d1, d2, d3);
    return (1.0 - AlpineMath.smoothstep(9.5, 16.5, dMin)) * AlpineMath.smoothstep(24.0, 52.0, r);
  }

  // Exact match to SHARED_NOISE_GLSL mountainHeight()
  function getBaseHeight(x, z, lodDist = 0) {
    if (map.openMountain) {
      const r = Math.hypot(x, z);
      const ang = Math.atan2(x, -z);
      const tSlope = AlpineMath.smoothstep(22.0, 68.0, r);
      const rc = Math.min(r, 950.0);
      const mainDrop = (-0.43 * r + 0.00013 * rc * rc) * tSlope;
      const curvedAng = ang - Math.sin(r * 0.0045) * 0.14;
      const ridgeWave = 0.5 - 0.5 * Math.cos(curvedAng * 4.0);
      const arete = Math.pow(ridgeWave, 1.8) * 46.0 * AlpineMath.smoothstep(45.0, 230.0, r);
      const rockCrest = (AlpineMath.ridged2D(x * 0.0065 + 1.7, z * 0.0065 - 2.3) - 0.35) * 19.0 * Math.pow(ridgeWave, 1.5) * AlpineMath.smoothstep(75.0, 260.0, r);
      const macro = AlpineMath.fbm2D(x * 0.0026, z * 0.0026) * 20.0 * tSlope;
      const detailAmp = 1.0 - AlpineMath.smoothstep(90.0, 240.0, lodDist);
      const micro = AlpineMath.fbm2D(x * 0.024, z * 0.024) * 1.05 * detailAmp * tSlope * (1.0 - openPisteMask(x, z) * 0.65);
      const farRing = AlpineMath.smoothstep(1250.0, 2450.0, r);
      const farPeaks = (
        AlpineMath.ridged2D(x * 0.00040 + 3.1, z * 0.00040 - 2.4) * 560.0
        + AlpineMath.ridged2D(x * 0.00095 - 1.8, z * 0.00095 + 4.2) * 195.0
        + AlpineMath.ridged2D(x * 0.0023 + 2.7, z * 0.0023 - 1.5) * 52.0
      ) * farRing;
      return 1120.0 + mainDrop + arete + rockCrest + macro + micro + farPeaks;
    }
    const baseY = 600.0 + z * map.slope;
    const dx = x - centerX(z);
    const absDx = Math.abs(dx);

    const sideBias = Math.sin(z * 0.0018) * 0.36;
    const asymMult = dx > 0.0 ? (1.0 + sideBias) : (1.0 - sideBias);
    const wallT = Math.max(0.0, absDx - map.valleyHalf);
    let valleyU = 0.0;
    if (wallT > 0.0) {
      const wNorm = wallT / map.valleyW;
      const valleyScale = Math.min(map.valleyH, 28.0);
      valleyU = (Math.pow(wNorm, 1.15) / (1.0 + 0.165 * Math.pow(wNorm, 1.05))) * valleyScale * 0.68 * asymMult;
    }

    const macro = AlpineMath.fbm2D(x * 0.006, z * 0.006) * map.macro;
    const rollers = Math.sin(z * 0.026 + x * 0.012) * map.roll * (1.0 - AlpineMath.smoothstep(map.valleyHalf - 3.0, map.valleyHalf + 62.0, absDx));
    const detailAmp = 1.0 - AlpineMath.smoothstep(120.0, 380.0, lodDist);
    const micro = AlpineMath.fbm2D(x * 0.028, z * 0.028) * map.micro * detailAmp;
    const ridge = (AlpineMath.ridged2D(x * 0.011 + 3.7, z * 0.011 - 1.9) - 0.35)
      * (map.ridge * 0.62)
      * AlpineMath.smoothstep(map.valleyHalf + 12.0, map.valleyHalf + 135.0, absDx);

    let midMassif = 0.0;
    if (absDx > map.valleyHalf + 70.0) {
      const midFade = AlpineMath.smoothstep(map.valleyHalf + 70.0, map.valleyHalf + 380.0, absDx);
      midMassif = (
        AlpineMath.ridged2D(x * 0.00135 - 1.7, z * 0.00135 + 2.3) * 165.0
        + AlpineMath.ridged2D(x * 0.0034 + 3.1, z * 0.0034 - 0.9) * 44.0
        + AlpineMath.fbm2D(x * 0.0022, z * 0.0022) * 28.0
      ) * midFade;
    }

    let cliff = 0.0;
    if (map.cliff > 0) {
      const cIdx = Math.floor(z / map.cliffPeriod);
      const cu = z - cIdx * map.cliffPeriod;
      cliff = (cIdx + AlpineMath.smoothstep(0.0, 16.0, cu)) * map.cliff;
    }

    const farMtn = AlpineMath.smoothstep(300.0, 1250.0, absDx);
    const farMassif = (
      AlpineMath.ridged2D(x * 0.00042 + 1.4, z * 0.00042 - 3.1) * 460.0
      + AlpineMath.ridged2D(x * 0.00105 - 2.2, z * 0.00105 + 2.7) * 155.0
      + AlpineMath.ridged2D(x * 0.0026 + 4.1, z * 0.0026 - 1.3) * 42.0
    ) * farMtn;
    return baseY + valleyU + macro + rollers + micro + ridge + midMassif + cliff + farMassif;
  }

  function getRampAt(slot) {
    if (map.kick <= 0 || slot >= 0) return null;
    const sAbs = Math.abs(slot);
    if (map.rampSkip >= 1.5 && (sAbs % map.rampSkip) < 0.5) return null;
    const z0 = slot * map.kickPeriod + 32.0;
    if (z0 > -45.0) return null;
    const lane = ((sAbs * 2 + Math.floor(sAbs * 0.5)) % 3) - 1;
    const sv = Math.sin(sAbs * 2.31) * 7.13;
    const hVar = 0.85 + 0.30 * (sv - Math.floor(sv));
    const hw = pisteHalfW();
    const usableHalf = Math.min(hw, map.valleyHalf);
    let scale = (map.kick / 4.2) * hVar;
    if (map.valleyHalf < 36.0) {
      const narrowT = AlpineMath.clamp((map.valleyHalf - 8.0) / 28.0, 0.0, 1.0);
      const maxWidthFrac = 0.30 + 0.16 * narrowT;
      const maxScale = Math.max(0.32, (usableHalf * 2.0 * maxWidthFrac) / 11.4);
      const varNorm = (hVar - 0.85) / 0.30;
      scale = Math.min(scale, maxScale * (0.88 + 0.12 * varNorm));
    }
    const L = 14.0 * scale;
    const sp0 = pisteSplit(z0);
    const safeHalf = Math.max(0.0, usableHalf - 5.7 * scale - 0.6);
    const maxSpread = Math.min(map.rampSpread * 0.70, hw * 0.42, safeHalf);
    const br0 = sp0 > 4.0 ? (lane >= 0 ? sp0 : -sp0) : lane * maxSpread;
    const x0 = centerX(z0) + br0;
    const lookZ = 38.0;
    const spNext = pisteSplit(z0 - lookZ);
    const brNext = spNext > 4.0 ? (lane >= 0 ? spNext : -spNext) : lane * maxSpread;
    const xDir = (centerX(z0 - lookZ) + brNext) - x0;
    const dLen = Math.hypot(xDir, lookZ) || lookZ;
    const ux = xDir / dLen, uz = -lookZ / dLen;
    const x1 = x0 + ux * L, z1 = z0 + uz * L;
    const y0 = getBaseHeight(x0, z0, 0);
    const y1 = getBaseHeight(x1, z1, 0);
    const dy = y1 - y0;
    const yaw = Math.atan2(-ux, -uz);
    const pitch = Math.atan2(dy, L);
    return { x0, y0, z0, y1, scale, L, W: 3.8 * scale, WB: 5.6 * scale, yaw, pitch, ux, uz, cosY: Math.cos(yaw), sinY: Math.sin(yaw) };
  }

  function evalRampSurface(x, z, rx0, ry0, rz0, ry1, scale, yaw, pitch) {
    const L = 14.0 * scale, W = 3.8 * scale, WB = 5.6 * scale, apron = 3.5 * scale;
    const wx = x - rx0, wz = z - rz0;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const lx = wx * cy - wz * sy;
    const lz = wx * sy + wz * cy;
    const absLx = Math.abs(lx);
    if (absLx > WB || lz > apron || lz < -L) return -1e9;
    let deckY;
    if (lz > 0) {
      // Entry apron smoothly rising from buried front
      const ta = 1.0 - lz / apron;
      deckY = ry0 - 0.85 * scale * (1.0 - ta);
    } else {
      const t = -lz / L;
      deckY = ry0 + (ry1 - ry0) * t + Math.pow(t, 1.7) * 4.2 * scale * Math.cos(pitch);
    }
    if (absLx <= W) return deckY;
    // Flared side embankment slopes down cleanly from W to WB
    const sideT = 1.0 - (absLx - W) / (WB - W);
    return ry0 - 2.0 * scale + (deckY - (ry0 - 2.0 * scale)) * sideT;
  }

  function getHeight(x, z, lodDist = 0) {
    let h = getBaseHeight(x, z, lodDist);
    if (map.openMountain) {
      const r = Math.hypot(x, z);
      if (r < 75) return h;
      const ri = Math.round(r / 132) * 6;
      if (ri < 4) return h;
      const rr = ri * 22;
      if (Math.abs(r - rr) > 18) return h;
      const ang = Math.atan2(x, -z);
      const pAngles = [0.0, -1.5708, 1.5708, Math.PI];
      for (let pi = 0; pi < 4; pi++) {
        const aC = pAngles[pi] + Math.sin(rr * 0.0045) * 0.14;
        if (Math.abs(Math.atan2(Math.sin(ang - aC), Math.cos(ang - aC))) * r > 7.5) continue;
        const rx0 = Math.sin(aC) * rr, rz0 = -Math.cos(aC) * rr;
        const aC2 = pAngles[pi] + Math.sin((rr + 11.0) * 0.0045) * 0.14;
        const rx1 = Math.sin(aC2) * (rr + 11.0), rz1 = -Math.cos(aC2) * (rr + 11.0);
        const ry0 = getBaseHeight(rx0, rz0, 0), ry1 = getBaseHeight(rx1, rz1, 0);
        const ddx = rx1 - rx0, ddy = ry1 - ry0, ddz = rz1 - rz0;
        const yaw = Math.atan2(-ddx, -ddz), pitch = Math.atan2(ddy, Math.hypot(ddx, ddz));
        const rh = evalRampSurface(x, z, rx0, ry0, rz0, ry1, 0.78, yaw, pitch);
        if (rh > h) h = rh;
      }
      return h;
    }
    if (map.kick <= 0 || z > -35.0) return h;
    const baseSlot = Math.floor(z / map.kickPeriod);
    for (let ds = -1; ds <= 1; ds++) {
      const r = getRampAt(baseSlot + ds);
      if (!r) continue;
      const rh = evalRampSurface(x, z, r.x0, r.y0, r.z0, r.y1, r.scale, r.yaw, r.pitch);
      if (rh > h) h = rh;
    }
    return h;
  }

  function uploadMapUniforms(gl, loc) {
    gl.uniform4f(loc.uMapA, map.slope, map.valleyHalf, map.valleyW, map.valleyH);
    gl.uniform4f(loc.uMapB, map.macro, map.roll, map.micro, map.ridge);
    gl.uniform4f(loc.uMapC, map.kick, map.kickPeriod, map.cliff, map.cliffPeriod);
    gl.uniform4f(loc.uMapD, map.rampW, map.rampSpread, map.rampSkip, map.openMountain ? 1.0 : 0.0);
    if (loc.uMapE) {
      gl.uniform4f(
        loc.uMapE,
        map.seedPhase || 0.0,
        map.curveFreq || 1.0,
        map.curveAmp !== undefined ? map.curveAmp : 1.0,
        map.splitMult !== undefined ? map.splitMult : 1.0
      );
    }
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
        const m = k - FINE_HALF; // 1..28
        step = FINE_STEP + 0.212 * m * m;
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


  // Distant Horizons 3D outer terrain ring (45x45 = 2,025 verts, 45% lighter on mobile/Chromebook, covers 1.43 km -> 8.55 km!)
  function createDistantGrid(gl) {
    const N = 45;
    const half = (N - 1) / 2; // 22
    const coords = new Float32Array(N);
    coords[half] = 0;
    let pos = 0;
    for (let k = 1; k <= half; k++) {
      const step = 76.0 + k * k * 1.42;
      pos += step;
      coords[half + k] = pos;
      coords[half - k] = -pos;
    }
    const verts = new Float32Array(N * N * 2);
    let vi = 0;
    for (let r = 0; r < N; r++) {
      const z = coords[r];
      for (let c = 0; c < N; c++) {
        verts[vi++] = coords[c];
        verts[vi++] = z;
      }
    }
    const indices = [];
    const innerHole = 1440.0; // begins cleanly outside near terrain (1652m) -> zero Z-fighting overlap!
    for (let r = 0; r < N - 1; r++) {
      for (let c = 0; c < N - 1; c++) {
        const cx = (coords[c] + coords[c + 1]) * 0.5;
        const cz = (coords[r] + coords[r + 1]) * 0.5;
        if (Math.abs(cx) < innerHole && Math.abs(cz) < innerHole) continue;
        const a = r * N + c, b = a + 1, d = a + N, e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }
    const idxArr = new Uint16Array(indices);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxArr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);
    return { vao, indexCount: idxArr.length };
  }

  // High-poly AAA Follower Grid (145x145 = 21,025 verts, ~2x Classic detail with fast vertex throughput)
  function createFollowerGridAAA(gl) {
    const N = 145;
    const halfIdx = (N - 1) / 2; // 72
    const fineHalf = 26;
    const coords = new Float32Array(N);
    coords[halfIdx] = 0;
    let pos = 0;
    for (let k = 1; k <= halfIdx; k++) {
      let step = FINE_STEP;
      if (k > fineHalf) {
        const m = k - fineHalf; // 1..46
        step = FINE_STEP + 0.0495 * m * m;
      }
      pos += step;
      coords[halfIdx + k] = pos;
      coords[halfIdx - k] = -pos;
    }
    const verts = new Float32Array(N * N * 2);
    let vi = 0;
    for (let r = 0; r < N; r++) {
      const z = coords[r];
      for (let c = 0; c < N; c++) {
        verts[vi++] = coords[c];
        verts[vi++] = z;
      }
    }
    const indices = new Uint16Array((N - 1) * (N - 1) * 6);
    let ii = 0;
    for (let r = 0; r < N - 1; r++) {
      for (let c = 0; c < N - 1; c++) {
        const a = r * N + c, b = a + 1, d = a + N, e = d + 1;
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

  // World-Locked AAA Distant Mountains (85x85 uniform 200m step -> ZERO mountain swimming, fast vertex cost)
  function createDistantGridAAA(gl) {
    const N = 85;
    const half = (N - 1) / 2; // 42
    const STEP = 200.0;
    const coords = new Float32Array(N);
    for (let k = 0; k < N; k++) coords[k] = (k - half) * STEP;
    const verts = new Float32Array(N * N * 2);
    let vi = 0;
    for (let r = 0; r < N; r++) {
      const z = coords[r];
      for (let c = 0; c < N; c++) {
        verts[vi++] = coords[c];
        verts[vi++] = z;
      }
    }
    const indices = [];
    const innerHole = 1400.0;
    for (let r = 0; r < N - 1; r++) {
      for (let c = 0; c < N - 1; c++) {
        const cx = (coords[c] + coords[c + 1]) * 0.5;
        const cz = (coords[r] + coords[r + 1]) * 0.5;
        if (Math.abs(cx) < innerHole && Math.abs(cz) < innerHole) continue;
        const a = r * N + c, b = a + 1, d = a + N, e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }
    const idxArr = new Uint16Array(indices);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxArr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);
    return { vao, indexCount: idxArr.length, step: STEP };
  }

  // World-Locked Nested Geometry Clipmaps (zero mountain swimming/wobbling at any speed!)
  function buildClipmapRing(gl, N, step, innerHole, cfg) {
    const half = (N - 1) / 2;
    const coords = new Float32Array(N);
    for (let k = 0; k < N; k++) coords[k] = (k - half) * step;

    const verts = [];
    for (let r = 0; r < N; r++) {
      const z = coords[r];
      for (let c = 0; c < N; c++) {
        const x = coords[c];
        const onInner = innerHole > 0 && Math.max(Math.abs(x), Math.abs(z)) <= innerHole + 0.01;
        verts.push(x, z, onInner ? -1.0 : 0.0);
      }
    }

    const indices = [];
    for (let r = 0; r < N - 1; r++) {
      for (let c = 0; c < N - 1; c++) {
        if (innerHole > 0) {
          const cx = (coords[c] + coords[c + 1]) * 0.5;
          const cz = (coords[r] + coords[r + 1]) * 0.5;
          if (Math.abs(cx) < innerHole && Math.abs(cz) < innerHole) continue;
        }
        const a = r * N + c, b = a + 1, d = a + N, e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    // Seal outer ring seam with double-sided downward vertical skirts (flag = -2.0)
    if (cfg.outerSkirt > 0) {
      const addSkirtEdge = (getIdx) => {
        const sIdx = [];
        for (let i = 0; i < N; i++) {
          const orig = getIdx(i);
          sIdx.push(verts.length / 3);
          verts.push(verts[orig * 3], verts[orig * 3 + 1], -2.0);
        }
        for (let i = 0; i < N - 1; i++) {
          const a = getIdx(i), b = getIdx(i + 1), sa = sIdx[i], sb = sIdx[i + 1];
          indices.push(a, b, sb, a, sb, sa);
          indices.push(b, a, sa, b, sa, sb);
        }
      };
      addSkirtEdge((i) => i);                     // top edge (r = 0)
      addSkirtEdge((i) => (N - 1) * N + i);       // bottom edge (r = N-1)
      addSkirtEdge((i) => i * N);                 // left edge (c = 0)
      addSkirtEdge((i) => i * N + (N - 1));       // right edge (c = N-1)
    }

    const vArr = new Float32Array(verts);
    const iArr = new Uint16Array(indices);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vArr, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iArr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
    return {
      vao,
      indexCount: iArr.length,
      vertCount: vArr.length / 3,
      step,
      innerHole,
      lod: cfg.lod,
      eps: cfg.eps,
      innerTuck: cfg.innerTuck,
      outerSkirt: cfg.outerSkirt,
      mtnShadow: cfg.mtnShadow,
      fadeMicro: cfg.fadeMicro,
      isDistant: !!cfg.isDistant
    };
  }

  function createClipmapRings(gl, isAAA) {
    return [
      // Ring 0: near deformable powder snow
      buildClipmapRing(gl, isAAA ? 65 : 49, 0.40, 0, {
        lod: 0.0, eps: 0.55, innerTuck: 0.0, outerSkirt: 1.2, mtnShadow: 1.0, fadeMicro: 0.0, isDistant: false
      }),
      // Ring 1: piste & near forest (fades micro smoothly into Ring 2)
      buildClipmapRing(gl, isAAA ? 65 : 49, 1.60, isAAA ? 9.6 : 6.4, {
        lod: 0.0, eps: 0.90, innerTuck: 0.30, outerSkirt: 3.2, mtnShadow: 1.0, fadeMicro: isAAA ? 46.0 : 34.0, isDistant: false
      }),
      // Ring 2: valley walls & cliffs (100% world-locked)
      buildClipmapRing(gl, isAAA ? 65 : 49, 9.60, isAAA ? 38.4 : 28.8, {
        lod: 999.0, eps: 4.5, innerTuck: 1.6, outerSkirt: 12.0, mtnShadow: 1.0, fadeMicro: 0.0, isDistant: false
      }),
      // Ring 3: main alpine massif & peaks (100% world-locked)
      buildClipmapRing(gl, isAAA ? 65 : 49, 48.0, isAAA ? 240.0 : 192.0, {
        lod: 999.0, eps: 14.0, innerTuck: 4.5, outerSkirt: 32.0, mtnShadow: 1.0, fadeMicro: 0.0, isDistant: false
      }),
      // Ring 4: distant horizons 1.2 km -> 7.7 km (100% world-locked)
      buildClipmapRing(gl, isAAA ? 81 : 57, 192.0, isAAA ? 1152.0 : 960.0, {
        lod: 999.0, eps: 32.0, innerTuck: 10.0, outerSkirt: 0.0, mtnShadow: isAAA ? 1.0 : 0.0, fadeMicro: 0.0, isDistant: true
      })
    ];
  }

  // Deterministic cell cache for trees, rocks, and chalets along the infinite descent
  const cellCache = new Map();

  function getCellData(cx, cz) {
    const key = `${cx}_${cz}`;
    if (cellCache.has(key)) return cellCache.get(key);

    // Keep cache bounded
    if (cellCache.size > 3600) {
      const firstKey = cellCache.keys().next().value;
      cellCache.delete(firstKey);
    }

    const seed = ((cx * 73856093) ^ (cz * 19349663) ^ 987654321) >>> 0;
    const rng = AlpineMath.mulberry32(seed);
    const trees = [];
    const rocks = [];
    const chalets = [];
    const stations = [];
    const lakes = [];
    const lakeWaters = [];
    const pylons = [];
    const cables = [];
    const checkpoints = [];
    const markers = [];
    const sideNets = [];
    const treeNets = [];
    const rails = [];
    const railSegs = [];
    const ramps = [];
    const colliders = [];

    const x0 = cx * CELL_SIZE;
    const z0 = cz * CELL_SIZE;


    // Mode Libre : Station de ski complète au sommet de la montagne (0, 0)
    if (map.openMountain) {
      const inCell = (px, pz) => px >= x0 && px < x0 + CELL_SIZE && pz >= z0 && pz < z0 + CELL_SIZE;
      // Gare d'arrivée télécabine / station principale au sommet
      if (inCell(0, 14)) {
        const sy = getBaseHeight(0, 14, 0);
        stations.push(0, sy - 0.2, 14, 1.0, 0, 0, 0, 0);
        colliders.push({ x: 0, y: sy, z: 14, r: 6.2, h: 8.5, type: 'chalet' });
      }
      // Village de 6 chalets & refuges d'altitude autour de la place du sommet
      const village = [
        [-20, 12,  0.45], [20, 12, -0.45],
        [-25, -4,  1.25], [25, -4, -1.25],
        [-16, 26,  0.15], [16, 26, -0.15]
      ];
      // 4 arches de départ de pistes autour du sommet (Sud, Est, Ouest, Nord)
      const starts = [
        [0, -40, 0], [40, 0, -1.5708], [-40, 0, 1.5708], [0, 40, Math.PI]
      ];
      for (const [ax, az, ayaw] of starts) {
        if (inCell(ax, az)) {
          const ay = getBaseHeight(ax, az, 0);
          checkpoints.push(ax, ay, az, 1.0, ayaw, 0, 0, 0);
        }
      }
      for (const [vx, vz, vyaw] of village) {
        if (inCell(vx, vz)) {
          const sy = getBaseHeight(vx, vz, 0);
          chalets.push(vx, sy - 0.35, vz, 1.1, vyaw, 0, 0, 0);
          colliders.push({ x: vx, y: sy, z: vz, r: 3.4, h: 5.2, type: 'chalet' });
        }
      }

      // Balisage (jalons + filets exactement tangents aux 4 pistes du mode Libre)
      const pAngles = [0.0, -1.5708, 1.5708, Math.PI];
      const pisteEdgePt = (baseA, rr, side) => {
        const a = baseA + Math.sin(rr * 0.0045) * 0.14;
        const dx = Math.sin(a), dz = -Math.cos(a);
        const rx = Math.cos(a), rz = Math.sin(a);
        return [dx * rr + rx * (side * 15.2), dz * rr + rz * (side * 15.2)];
      };
      const cellRMin = Math.max(46, Math.hypot(x0 + CELL_SIZE * 0.5, z0 + CELL_SIZE * 0.5) - CELL_SIZE);
      const cellRMax = Math.hypot(x0 + CELL_SIZE * 0.5, z0 + CELL_SIZE * 0.5) + CELL_SIZE;
      const rStep = 22;
      const rIdxMin = Math.max(2, Math.floor(cellRMin / rStep));
      const rIdxMax = Math.ceil(cellRMax / rStep);
      for (let ri = rIdxMin; ri <= rIdxMax; ri++) {
        const rr = ri * rStep;
        for (let pi = 0; pi < 4; pi++) {
          const baseA = pAngles[pi];
          // Petites ramps de neige sur les 4 pistes du mode Libre (tous les 132m)
          if (ri >= 4 && ri % 6 === 0) {
            const aC = baseA + Math.sin(rr * 0.0045) * 0.14;
            const rx0 = Math.sin(aC) * rr, rz0 = -Math.cos(aC) * rr;
            if (rx0 >= x0 && rx0 < x0 + CELL_SIZE && rz0 >= z0 && rz0 < z0 + CELL_SIZE) {
              const aC2 = baseA + Math.sin((rr + 11.0) * 0.0045) * 0.14;
              const rx1 = Math.sin(aC2) * (rr + 11.0), rz1 = -Math.cos(aC2) * (rr + 11.0);
              const ry0 = getBaseHeight(rx0, rz0, 0), ry1 = getBaseHeight(rx1, rz1, 0);
              const ddx = rx1 - rx0, ddy = ry1 - ry0, ddz = rz1 - rz0;
              ramps.push(rx0, ry0, rz0, 0.78, Math.atan2(-ddx, -ddz), Math.atan2(ddy, Math.hypot(ddx, ddz)), 0, 0);
            }
          }
          for (const side of [-1, 1]) {
            const [mx, mz] = pisteEdgePt(baseA, rr, side);
            if (mx >= x0 && mx < x0 + CELL_SIZE && mz >= z0 && mz < z0 + CELL_SIZE) {
              const mh = getBaseHeight(mx, mz, 0);
              markers.push(mx, mh, mz, 1.0, 0, 0, 0, 0);
              if (ri % 2 === 0) {
                const [mx2, mz2] = pisteEdgePt(baseA, rr + 10.0, side);
                const mh2 = getBaseHeight(mx2, mz2, 0);
                const dx = mx2 - mx, dy = mh2 - mh, dz = mz2 - mz;
                const horiz = Math.hypot(dx, dz);
                sideNets.push(mx, mh - 0.05, mz, Math.hypot(horiz, dy) / 10.0, Math.atan2(-dx, -dz), Math.atan2(dy, horiz), 0, 0);
              }
            }
          }
        }
      }
    }

    const clearZones = []; // Empêche les arbres/rochers d'apparaître dans les maisons, la station ou les pylônes
    if (map.openMountain) {
      clearZones.push([0, 14, 15.0], [-20, 12, 7.5], [20, 12, 7.5], [-25, -4, 7.5], [25, -4, 7.5], [-16, 26, 7.5], [16, 26, 7.5]);
    }
    const hwP = pisteHalfW();
    // Lacs alpins UNIQUEMENT sur des replats vraiment plats (zéro lac sur les pistes ou sur les pentes!)
    if (rng() < 0.22) {
      const lx = x0 + 0.5 * CELL_SIZE;
      const lz = z0 + 0.5 * CELL_SIZE;
      const okLake = map.openMountain
        ? (Math.hypot(lx, lz) > 220 && openPisteMask(lx, lz) < 0.001)
        : (distToCorridorPiste(lx, lz) > hwP + 32 && Math.abs(lx - centerX(lz)) < 130 && Math.abs(lz + 20) > 120 && Math.abs(lx - (centerX(lz) + liftOffsetX())) > 28);
      if (okLake) {
        const hC = getBaseHeight(lx, lz, 0);
        const h1 = getBaseHeight(lx + 14, lz, 0), h2 = getBaseHeight(lx - 14, lz, 0);
        const h3 = getBaseHeight(lx, lz + 14, 0), h4 = getBaseHeight(lx, lz - 14, 0);
        const maxDiff = Math.max(Math.abs(h1 - hC), Math.abs(h2 - hC), Math.abs(h3 - hC), Math.abs(h4 - hC));
        if (maxDiff < 2.2) {
          const lsc = 0.90 + rng() * 0.45;
          const wy = Math.min(hC, h1, h2, h3, h4) + 0.45;
          lakes.push(lx, wy, lz, lsc, 0, 0, 0, 0);
          lakeWaters.push(lx, wy + 0.05, lz, 18.0 * lsc);
          clearZones.push([lx, lz, 22.0 * lsc]);
        }
      }
    }

    // Chalets isolés placés AVANT les arbres, toujours loin des pistes, ramps et télésièges
    if (rng() < map.chalets) {
      const x = x0 + (0.25 + rng() * 0.5) * CELL_SIZE;
      const z = z0 + (0.25 + rng() * 0.5) * CELL_SIZE;
      const distCenter = Math.abs(x - centerX(z));
      const farFromPiste = map.openMountain
        ? (Math.hypot(x, z) > 120 && openPisteMask(x, z) < 0.01)
        : (distToCorridorPiste(x, z) > hwP + 12 && distCenter < 115 && Math.abs(z + 20) > 55 && Math.abs(x - (centerX(z) + liftOffsetX())) > 14);
      if (farFromPiste) {
        const s = getSample(x, z);
        if (s.ny > 0.88) {
          const scale = 1.0 + rng() * 0.25;
          const yaw = (x > centerX(z) ? -0.45 : 0.45) + (rng() - 0.5) * 0.3;
          chalets.push(x, s.height - 0.35, z, scale, yaw, 0, 0, rng());
          colliders.push({ x, y: s.height, z, r: 3.2 * scale, h: 5.0 * scale, type: 'chalet' });
          clearZones.push([x, z, 8.0 * scale]);
        }
      }
    }
    const hitsClearZone = (px, pz) => {
      for (let j = 0; j < clearZones.length; j++) {
        const cz = clearZones[j];
        const dx = px - cz[0], dz = pz - cz[1];
        if (dx * dx + dz * dz < cz[2] * cz[2]) return true;
      }
      return false;
    };

    const nearbyRamps = [];
    if (map.kick > 0) {
      const rMin = Math.floor((z0 - 85) / map.kickPeriod);
      const rMax = Math.floor((z0 + CELL_SIZE + 85) / map.kickPeriod);
      for (let slot = rMin; slot <= rMax; slot++) {
        const rr = getRampAt(slot);
        if (rr) nearbyRamps.push(rr);
      }
    }
    const hitsRampCorridor = (px, pz) => {
      for (let i = 0; i < nearbyRamps.length; i++) {
        const r = nearbyRamps[i];
        const dx = px - r.x0, dz = pz - r.z0;
        const along = dx * r.ux + dz * r.uz;
        if (along < -8 || along > 72) continue;
        const perp = Math.abs(dx * -r.uz + dz * r.ux);
        const clearW = Math.min(14.0, Math.max(8.5, r.WB + 5.5));
        if (perp < clearW) return true;
      }
      return false;
    };

    // Pine trees (natural glades along the valley flanks + sparse scattered conifers, strictly off cliffs)
    const baseNy = 1.0 / Math.hypot(1.0, map.openMountain ? 0.40 : map.slope);
    const minLocalNy = map.openMountain ? 0.86 : Math.max(0.72, Math.min(0.89, baseNy - 0.075));
    const minMacroNy = map.openMountain ? 0.85 : Math.max(0.70, Math.min(0.88, baseNy - 0.085));
    const treeTries = Math.round(14 * map.trees);
    for (let i = 0; i < treeTries; i++) {
      const x = x0 + rng() * CELL_SIZE;
      const z = z0 + rng() * CELL_SIZE;
      if (hitsClearZone(x, z) || hitsRampCorridor(x, z)) continue;
      const rSum = Math.hypot(x, z);
      const distCenter = map.openMountain ? 999 : Math.abs(x - centerX(z));
      let onSplitIsland = false;
      if (map.openMountain) {
        if (rSum < 50 || openPisteMask(x, z) > 0.06) continue;
        if (map.lift && z < 10 && Math.abs(x - liftOffsetX()) < 8.5) continue;
      } else {
        if (Math.abs(z + 20) < 34 && distCenter < 18) continue;
        if (distCenter > 180 || distCenter > map.valleyHalf + map.valleyW * 1.35) continue;
        if (map.cliff > 0) {
          const cRem = ((z % map.cliffPeriod) + map.cliffPeriod) % map.cliffPeriod;
          if (cRem < 20) continue;
        }
        if (map.lift && Math.abs(x - (centerX(z) + liftOffsetX())) < 7.5) continue;
        const dP = distToCorridorPiste(x, z);
        // ZÉRO arbre sur la route de neige de la piste ! Forêt dense tout autour et sur les îlots de bifurcation
        if (dP < hwP + 1.8) continue;
        onSplitIsland = pisteSplit(z) > 10 && distCenter < pisteSplit(z) - hwP * 0.5;
      }

      const s = getSample(x, z);
      if (s.ny < minLocalNy || Math.abs(s.nx) > 0.42) continue;

      const epsM = 4.5;
      const hMacro = getBaseHeight(x, z, 999);
      const mhx = getBaseHeight(x + epsM, z, 999) - getBaseHeight(x - epsM, z, 999);
      const mhz = getBaseHeight(x, z + epsM, 999) - getBaseHeight(x, z - epsM, 999);
      let mnx = -mhx / (2.0 * epsM), mny = 1.0, mnz = -mhz / (2.0 * epsM);
      const mInv = 1.0 / Math.hypot(mnx, mny, mnz);
      mnx *= mInv; mny *= mInv;
      if (mny < minMacroNy || Math.abs(mnx) > 0.42) continue;

      const h1 = getBaseHeight(x + 2.2, z, 999), h2 = getBaseHeight(x - 2.2, z, 999);
      const h3 = getBaseHeight(x, z + 2.2, 999), h4 = getBaseHeight(x, z - 2.2, 999);
      const minFootH = Math.min(s.height, hMacro, h1, h2, h3, h4);
      if (s.height - minFootH > 1.25 || Math.abs(s.height - hMacro) > 1.35) continue;

      const scale = 1.05 + rng() * 1.00;
      const treeY = minFootH - 0.55;
      trees.push(x, treeY, z, scale, rng() * Math.PI * 2, 0, 0, rng());
      colliders.push({ x, y: s.height, z, r: 0.65 * scale, h: 11.5 * scale, type: 'tree' });
      if (onSplitIsland && rng() < 0.28) {
        const nz = z + 2.3;
        const ns = getSample(x, nz);
        const nyaw = -Math.atan2(centerX(nz - 12) - centerX(nz + 12), 24);
        treeNets.push(x, ns.height - 0.08, nz, 1.0, nyaw, 0, 0, 0);
      }
    }

    // Anchored Granite Boulders
    for (let i = 0, nRocks = Math.round(2 * map.rocks); i < nRocks; i++) {
      const x = x0 + rng() * CELL_SIZE;
      const z = z0 + rng() * CELL_SIZE;
      if (hitsClearZone(x, z) || hitsRampCorridor(x, z)) continue;
      if (map.openMountain) {
        if (Math.hypot(x, z) < 50 || openPisteMask(x, z) > 0.15) continue;
      } else {
        if (Math.abs(z + 20) < 34 && Math.abs(x - centerX(z)) < 18) continue;
        const distCenter = Math.abs(x - centerX(z));
        if (distToCorridorPiste(x, z) < hwP + 2.0) continue;
        if (distCenter > 170) continue;
      }

      const s = getSample(x, z);
      if (s.ny < 0.68) continue;

      const scale = 0.8 + rng() * 1.9;
      const embed = (0.46 + (1.0 - s.ny) * 1.6) * scale;
      rocks.push(x, s.height - embed, z, scale, rng() * Math.PI * 2, 0, 0, rng());
      colliders.push({ x, y: s.height - embed, z, r: 1.0 * scale, h: 1.4 * scale, type: 'rock' });
    }




    // Pylônes et câbles du télésiège (tous les 75m, câbles exacts de poulie à poulie)
    if (map.lift) {
      const kMin = Math.floor(z0 / 75);
      const kMax = Math.floor((z0 + CELL_SIZE - 0.001) / 75);
      for (let k = kMin; k <= kMax; k++) {
        if (map.openMountain && k > 0) continue;
        const p0 = getPylon(k);
        if (p0.z < z0 || p0.z >= z0 + CELL_SIZE) continue;
        if (p0.x < x0 || p0.x >= x0 + CELL_SIZE) continue;
        const p1 = getPylon(k - 1);
        pylons.push(p0.x, p0.y, p0.z, 1.0, p0.yaw, 0, 0, 0);
        colliders.push({ x: p0.x, y: p0.y, z: p0.z, r: 0.75, h: 11.0, type: 'pylon' });
        for (const side of [-1, 1]) {
          const sa = getSheave(p0, side);
          const sb = getSheave(p1, side);
          const dx = sb.x - sa.x, dy = sb.y - sa.y, dz = sb.z - sa.z;
          const horiz = Math.hypot(dx, dz);
          const dist3D = Math.hypot(horiz, dy);
          const yaw = Math.atan2(-dx, -dz);
          const pitch = Math.atan2(dy, horiz);
          cables.push(sa.x, sa.y, sa.z, dist3D / 75.0, yaw, pitch, 0, 0);
        }
      }
    }

    // Checkpoints (tous les 120m en descente, pas en mode Libre)
    if (!map.openMountain) {
      const cpMin = Math.max(1, Math.ceil(-(z0 + CELL_SIZE) / 120));
      const cpMax = Math.floor(-z0 / 120);
      for (let k = cpMin; k <= cpMax; k++) {
        const cp = getCheckpointAt(k);
        if (cp.z >= z0 && cp.z < z0 + CELL_SIZE && cp.x >= x0 && cp.x < x0 + CELL_SIZE) {
          checkpoints.push(cp.x, cp.y, cp.z, 1.0, cp.yaw, 0, 0, k);
        }
      }
    }

    // Ramps de neige 3D fixes (zéro rebond visuel / aliasing!)
    if (map.kick > 0) {
      const sMin = Math.floor((z0 - 40) / map.kickPeriod);
      const sMax = Math.floor((z0 + CELL_SIZE) / map.kickPeriod);
      for (let slot = sMin; slot <= sMax; slot++) {
        const r = getRampAt(slot);
        if (!r) continue;
        if (r.z0 >= z0 && r.z0 < z0 + CELL_SIZE && r.x0 >= x0 && r.x0 < x0 + CELL_SIZE) {
          ramps.push(r.x0, r.y0, r.z0, r.scale, r.yaw, r.pitch, 0, 0);
        }
      }
    }

    // Rails de slide dans le Snowpark (placés à gauche / centre / droite, sans gêner les ramps)
    if (map.rails) {
      const rStep = 65;
      const rMin = Math.floor(z0 / rStep);
      const rMax = Math.floor((z0 + CELL_SIZE - 0.001) / rStep);
      for (let k = rMin; k <= rMax; k++) {
        const rz0 = k * rStep - 22;
        if (rz0 > -55 || rz0 < z0 || rz0 >= z0 + CELL_SIZE) continue;
        const kAbs = Math.abs(k);
        const rLane = ((kAbs + Math.floor(kAbs * 0.7) + 1) % 3) - 1; // -1, 0, +1
        const rsp0 = pisteSplit(rz0);
        const rOff0 = rsp0 > 4.0 ? (rLane >= 0 ? rsp0 : -rsp0) : rLane * 9.5;
        const rx0 = centerX(rz0) + rOff0;
        if (rx0 < x0 || rx0 >= x0 + CELL_SIZE) continue;
        const rz1 = rz0 - 14.0;
        const rsp1 = pisteSplit(rz1);
        const rOff1 = rsp1 > 4.0 ? (rLane >= 0 ? rsp1 : -rsp1) : rLane * 9.5;
        const rx1 = centerX(rz1) + rOff1;
        const h0 = getHeight(rx0, rz0, 0);
        const h1 = getHeight(rx1, rz1, 0);
        const dx = rx1 - rx0, dy = h1 - h0, dz = -14.0;
        const horiz = Math.hypot(dx, dz);
        const dist3D = Math.hypot(horiz, dy);
        const yaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(dy, horiz);
        rails.push(rx0, h0, rz0, dist3D / 14.0, yaw, pitch, 0, 0);
        railSegs.push({ x0: rx0, y0: h0 + 0.86, z0: rz0, x1: rx1, y1: h1 + 0.86, z1: rz1, dx, dy, dz, len: dist3D });
      }
    }

    // Filets de piste orange sur les deux côtés (uniquement sur les pistes balisées)
    if (!map.openMountain) {
      const netStep = 16;
      const nMin = Math.floor(z0 / netStep);
      const nMax = Math.floor((z0 + CELL_SIZE - 0.001) / netStep);
      for (let k = nMin; k <= nMax; k++) {
        const nz = k * netStep;
        if (nz < z0 || nz >= z0 + CELL_SIZE) continue;
        const edge0 = pisteSplit(nz) + hwP + 1.2;
        const nz1 = nz - 10.0;
        const edge1 = pisteSplit(nz1) + hwP + 1.2;
        for (const side of [-1, 1]) {
          const nx0 = centerX(nz) + side * edge0;
          if (nx0 < x0 || nx0 >= x0 + CELL_SIZE) continue;
          const nx1 = centerX(nz1) + side * edge1;
          const h0 = getBaseHeight(nx0, nz, 0);
          const h1 = getBaseHeight(nx1, nz1, 0);
          const dx = nx1 - nx0, dy = h1 - h0, dz = -10.0;
          const horiz = Math.hypot(dx, dz);
          const dist3D = Math.hypot(horiz, dy);
          sideNets.push(nx0, h0 - 0.05, nz, dist3D / 10.0, Math.atan2(-dx, -dz), Math.atan2(dy, horiz), 0, 0);
        }
      }

      // Jalons de piste le long des bords
      const mz = z0 + CELL_SIZE * 0.5;
      const edgeOff = pisteSplit(mz) + hwP + 0.4;
      for (const side of [-1, 1]) {
        const mx = centerX(mz) + side * edgeOff;
        if (mx >= x0 && mx < x0 + CELL_SIZE) {
          const ms = getBaseHeight(mx, mz, 0);
          markers.push(mx, ms, mz, 1.0, 0, 0, 0, 0);
        }
      }
    }

    const cell = {
      trees: new Float32Array(trees),
      rocks: new Float32Array(rocks),
      chalets: new Float32Array(chalets),
      stations: new Float32Array(stations),
      lakes: new Float32Array(lakes),
      lakeWaters: new Float32Array(lakeWaters),
      pylons: new Float32Array(pylons),
      cables: new Float32Array(cables),
      checkpoints: new Float32Array(checkpoints),
      markers: new Float32Array(markers),
      sideNets: new Float32Array(sideNets),
      treeNets: new Float32Array(treeNets),
      rails: new Float32Array(rails),
      railSegs,
      ramps: new Float32Array(ramps),
      colliders
    };
    cellCache.set(key, cell);
    return cell;
  }

  function gatherCells(centerXPos, centerZPos, radius, fwdX = 0, fwdZ = 0) {
    const cCx = Math.floor(centerXPos / CELL_SIZE);
    const cCz = Math.floor(centerZPos / CELL_SIZE);
    const minCx = Math.floor((centerXPos - radius) / CELL_SIZE);
    const maxCx = Math.floor((centerXPos + radius) / CELL_SIZE);
    const minCz = Math.floor((centerZPos - radius) / CELL_SIZE);
    const maxCz = Math.floor((centerZPos + radius) / CELL_SIZE);
    const hasFwd = (fwdX * fwdX + fwdZ * fwdZ) > 0.01;
    const radPad = radius + CELL_SIZE * 0.8;
    const radPadSq = radPad * radPad;
    const coords = [];
    for (let cz = minCz; cz <= maxCz; cz++) {
      const wz = (cz + 0.5) * CELL_SIZE - centerZPos;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const wx = (cx + 0.5) * CELL_SIZE - centerXPos;
        const dSq = wx * wx + wz * wz;
        if (dSq > radPadSq) continue;
        // Frustum culling large (> 85m) : garde tout dans un cône généreux de ~205° devant la caméra
        if (hasFwd && dSq > 7225) {
          const dist = Math.sqrt(dSq);
          if ((wx * fwdX + wz * fwdZ) < -0.22 * dist) continue;
        }
        coords.push([dSq, cx, cz]);
      }
    }
    // Toujours charger les cellules les plus PROCHES en premier (les arbres proches ne disparaissent plus jamais!)
    coords.sort((a, b) => a[0] - b[0]);
    const list = new Array(coords.length);
    for (let i = 0; i < coords.length; i++) {
      const cell = getCellData(coords[i][1], coords[i][2]);
      cell._distSq = coords[i][0];
      list[i] = cell;
    }
    return list;
  }

  return {
    FINE_STEP,
    CELL_SIZE,
    centerX,
    pisteSplit,
    pisteHalfW,
    getBaseHeight,
    getHeight,
    MAPS,
    LEVELS,
    setMap,
    setLevel,
    clearLevel,
    getActiveLevel,
    getActiveLevelIndex,
    getMapIndex,
    getMap,
    getLiftPos,
    getCheckpointAt,
    uploadMapUniforms,
    getSample,
    getAltitudeMeters,
    createFollowerGrid,
    createFollowerGridAAA,
    createDistantGrid,
    createDistantGridAAA,
    createClipmapRings,
    gatherCells
  };
})();
