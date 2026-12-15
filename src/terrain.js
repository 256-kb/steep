/* src/terrain.js — Infinite shared CPU/GPU mountain + multi-res follower mesh + cell-streamed props */
const AlpineTerrain = (() => {
  const GRID_N = 133; // 133x133 vertices (46% faster GPU, 0.25m crisp center zone for 3D snow deformation)
  const FINE_HALF = 32; // 32 steps * 0.25m = +/- 8.0m crisp ski zone
  const FINE_STEP = 0.25;
  const CELL_SIZE = 38;

  function centerX(z) {
    if (map && map.openMountain) return 0.0;
    return Math.sin(z * 0.0046) * 110.0 + Math.sin(z * 0.0105 + 0.8) * 38.0 + Math.cos(z * 0.0019) * 70.0;
  }

  function pisteSplit(z) {
    if (!map || map.openMountain || map.valleyHalf < 18.0) return 0.0;
    const t = AlpineMath.smoothstep(0.22, 0.72, Math.sin(z * 0.0108 + 0.5));
    let tunKeep = 1.0;
    if (z < -140.0) {
      const tk = Math.floor((z - 180.0 + 95.0) / TUNNEL_STEP);
      if (tk < 0) {
        const zS = tk * TUNNEL_STEP + 180.0;
        const zE = zS - TUNNEL_LEN;
        const dTun = Math.max(z - zS, zE - z);
        tunKeep = AlpineMath.smoothstep(25.0, 95.0, dTun);
      }
    }
    return t * 24.0 * tunKeep;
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

  // Cartes : paramètres partagés CPU/GPU (uMapA/B/C dans le shader)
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
  let map = MAPS[3]; // Normal par défaut
  let mapIdx = 3;
  function setMap(i) {
    mapIdx = ((i % MAPS.length) + MAPS.length) % MAPS.length;
    map = MAPS[mapIdx];
    cellCache.clear();
  }
  function getMapIndex() { return mapIdx; }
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

  // Tunnels souterrains courbes ("Black Hole" de 112 m, 1 tous les ~1050 m) — pas trop fréquents !
  const TUNNEL_STEP = 1050;
  const TUNNEL_LEN  = 112; // 8 segments courbes de 14 m
  function getTunnelSpanForZ(z) {
    if (!map || map.openMountain || map.id === 'extreme' || z > -180) return null;
    const tk = Math.floor((z - 180 + 60) / TUNNEL_STEP);
    if (tk >= 0) return null;
    const zStart = tk * TUNNEL_STEP + 180;
    const zEnd = zStart - TUNNEL_LEN;
    if (z <= zStart + 220 && z >= zEnd - 80) {
      const cx = centerX(z);
      return { zStart, zEnd, cx, halfW: 5.8, active: z <= zStart && z >= zEnd, near: z <= zStart + 42 && z >= zEnd - 42 };
    }
    return null;
  }

  // Détection exacte de tunnel (corridor ET mode Libre) pour collisions murs/plafond & caméra
  function getTunnelInfo(x, z) {
    if (!map || map.id === 'extreme') return null;
    if (map.openMountain) {
      const r = Math.hypot(x, z);
      if (r < 276 || r > 368) return null;
      const pAng = Math.atan2(x, -z);
      for (const baseA of [0.0, -1.5708]) {
        const a0 = baseA + Math.sin(r * 0.0045) * 0.14;
        const dAng = Math.atan2(Math.sin(pAng - a0), Math.cos(pAng - a0));
        if (Math.abs(dAng) * r > 28) continue;
        const cx = Math.sin(a0) * r, cz = -Math.cos(a0) * r;
        const r2 = r + 6.0;
        const a2 = baseA + Math.sin(r2 * 0.0045) * 0.14;
        const fx = Math.sin(a2) * r2 - cx, fz = -Math.cos(a2) * r2 - cz;
        const fl = Math.hypot(fx, fz) || 1;
        const fwdX = fx / fl, fwdZ = fz / fl;
        const rightX = -fwdZ, rightZ = fwdX;
        const latOff = (x - cx) * rightX + (z - cz) * rightZ;
        return { active: r >= 279.5 && r <= 364.5, cx, cz, fwdX, fwdZ, rightX, rightZ, latOff, halfW: 5.8 };
      }
      return null;
    }
    const tun = getTunnelSpanForZ(z);
    if (!tun || !tun.active) return null;
    const cx = tun.cx;
    const cx2 = centerX(z - 6.0);
    const fx = cx2 - cx, fz = -6.0;
    const fl = Math.hypot(fx, fz) || 1;
    const fwdX = fx / fl, fwdZ = fz / fl;
    const rightX = -fwdZ, rightZ = fwdX;
    const latOff = (x - cx) * rightX;
    return { active: true, cx, cz: z, fwdX, fwdZ, rightX, rightZ, latOff, halfW: 5.8 };
  }

  // Génère les tranches exactes en coordonnées monde des tunnels visibles (corridor + Libre)
  function getVisibleTunnelSpecs(cx, cz, radius) {
    if (!map || map.id === 'extreme') return [];
    const out = [];
    if (map.openMountain) {
      const bases = [0.0, -1.5708];
      for (let bi = 0; bi < bases.length; bi++) {
        const baseA = bases[bi];
        const aMid = baseA + Math.sin(322 * 0.0045) * 0.14;
        const mx = Math.sin(aMid) * 322, mz = -Math.cos(aMid) * 322;
        if (Math.hypot(mx - cx, mz - cz) > radius + 120) continue;
        const slices = [];
        for (let si = 0; si <= 12; si++) {
          const rr = 280 + si * 7.0;
          const a = baseA + Math.sin(rr * 0.0045) * 0.14;
          const x = Math.sin(a) * rr, z = -Math.cos(a) * rr;
          const aPrev = baseA + Math.sin((rr - 3.5) * 0.0045) * 0.14;
          const aNext = baseA + Math.sin((rr + 3.5) * 0.0045) * 0.14;
          const fx = Math.sin(aNext) * (rr + 3.5) - Math.sin(aPrev) * (rr - 3.5);
          const fz = -Math.cos(aNext) * (rr + 3.5) + Math.cos(aPrev) * (rr - 3.5);
          const fl = Math.hypot(fx, fz) || 1;
          const fwdX = fx / fl, fwdZ = fz / fl;
          slices.push({ x, y: getBaseHeight(x, z, 0), z, fwdX, fwdZ, rightX: -fwdZ, rightZ: fwdX });
        }
        out.push({ id: `${mapIdx}_l_${bi}`, slices });
      }
      return out;
    }
    const tkMin = Math.floor((cz - radius - 140 - 180) / TUNNEL_STEP);
    const tkMax = Math.floor((cz + radius + 140 - 180) / TUNNEL_STEP);
    for (let tk = tkMin; tk <= tkMax; tk++) {
      if (tk >= 0) continue;
      const zStart = tk * TUNNEL_STEP + 180;
      if (zStart > -240) continue;
      const slices = [];
      for (let si = 0; si <= 16; si++) {
        const z = zStart - si * 7.0;
        const x = centerX(z);
        const fx = centerX(z - 3.5) - centerX(z + 3.5);
        const fz = -7.0;
        const fl = Math.hypot(fx, fz) || 1;
        const fwdX = fx / fl, fwdZ = fz / fl;
        slices.push({ x, y: getBaseHeight(x, z, 0), z, fwdX, fwdZ, rightX: -fwdZ, rightZ: fwdX });
      }
      out.push({ id: `${mapIdx}_c_${tk}`, slices });
    }
    return out;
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
      const arete = Math.pow(ridgeWave, 1.8) * 62.0 * AlpineMath.smoothstep(45.0, 230.0, r);
      const rockCrest = (AlpineMath.ridged2D(x * 0.0065 + 1.7, z * 0.0065 - 2.3) - 0.35) * 26.0 * Math.pow(ridgeWave, 1.5) * AlpineMath.smoothstep(75.0, 260.0, r);
      const macro = AlpineMath.fbm2D(x * 0.0026, z * 0.0026) * 20.0 * tSlope;
      const detailAmp = 1.0 - AlpineMath.smoothstep(90.0, 240.0, lodDist);
      const micro = AlpineMath.fbm2D(x * 0.024, z * 0.024) * 1.05 * detailAmp * tSlope * (1.0 - openPisteMask(x, z) * 0.65);
      const farRing = AlpineMath.smoothstep(1450.0, 2600.0, r);
      const farPeaks = (AlpineMath.ridged2D(x * 0.00055 + 3.1, z * 0.00055 - 2.4) * 920.0 + AlpineMath.ridged2D(x * 0.0012 - 1.8, z * 0.0012 + 4.2) * 320.0) * farRing;
      return 1120.0 + mainDrop + arete + rockCrest + macro + micro + farPeaks;
    }
    const baseY = 600.0 + z * map.slope;
    const dx = x - centerX(z);
    const absDx = Math.abs(dx);

    const sideBias = Math.sin(z * 0.0018) * 0.42;
    const asymMult = dx > 0.0 ? (1.0 + sideBias) : (1.0 - sideBias);
    const wallT = Math.max(0.0, absDx - map.valleyHalf);
    const valleyU = Math.pow(wallT / map.valleyW, 1.65) * map.valleyH * asymMult;

    const macro = AlpineMath.fbm2D(x * 0.006, z * 0.006) * map.macro;
    const rollers = Math.sin(z * 0.026 + x * 0.012) * map.roll * (1.0 - AlpineMath.smoothstep(map.valleyHalf - 3.0, map.valleyHalf + 62.0, absDx));
    const detailAmp = 1.0 - AlpineMath.smoothstep(120.0, 380.0, lodDist);
    const micro = AlpineMath.fbm2D(x * 0.028, z * 0.028) * map.micro * detailAmp;
    const ridge = (AlpineMath.ridged2D(x * 0.013 + 3.7, z * 0.013 - 1.9) - 0.35) * map.ridge * AlpineMath.smoothstep(map.valleyHalf + 7.0, map.valleyHalf + 107.0, absDx);

    let cliff = 0.0;
    if (map.cliff > 0) {
      const cIdx = Math.floor(z / map.cliffPeriod);
      const cu = z - cIdx * map.cliffPeriod;
      cliff = (cIdx + AlpineMath.smoothstep(0.0, 16.0, cu)) * map.cliff;
    }

    const farMtn = AlpineMath.smoothstep(380.0, 1150.0, absDx);
    const farMassif = (AlpineMath.ridged2D(x * 0.00068 + 1.4, z * 0.00068 - 3.1) * 740.0 + AlpineMath.ridged2D(x * 0.0016 - 2.2, z * 0.0016 + 2.7) * 240.0) * farMtn;
    return baseY + valleyU + macro + rollers + micro + ridge + cliff + farMassif;
  }

  function getRampAt(slot) {
    if (map.kick <= 0 || slot >= 0) return null;
    const sAbs = Math.abs(slot);
    if (map.rampSkip >= 1.5 && (sAbs % map.rampSkip) < 0.5) return null;
    const z0 = slot * map.kickPeriod + 32.0;
    if (z0 > -45.0) return null;
    // Large marge de sécurité (aucun coin de rampe ne peut dépasser près d'un tunnel!)
    const t0 = getTunnelSpanForZ(z0 + 12), t1 = getTunnelSpanForZ(z0 - 34);
    if ((t0 && t0.near) || (t1 && t1.near)) return null;
    const lane = ((sAbs * 2 + Math.floor(sAbs * 0.5)) % 3) - 1;
    const sv = Math.sin(sAbs * 2.31) * 7.13;
    const hVar = 0.85 + 0.30 * (sv - Math.floor(sv));
    const scale = (map.kick / 4.2) * hVar;
    const L = 14.0 * scale;
    const sp0 = pisteSplit(z0);
    const br0 = sp0 > 4.0 ? (lane >= 0 ? sp0 : -sp0) : lane * Math.min(map.rampSpread, pisteHalfW() * 0.55);
    const x0 = centerX(z0) + br0;
    const spNext = pisteSplit(z0 - 14.0);
    const brNext = spNext > 4.0 ? (lane >= 0 ? spNext : -spNext) : lane * Math.min(map.rampSpread, pisteHalfW() * 0.55);
    const xDir = (centerX(z0 - 14.0) + brNext) - x0;
    const dLen = Math.hypot(xDir, 14.0) || 14.0;
    const ux = xDir / dLen, uz = -14.0 / dLen;
    const x1 = x0 + ux * L, z1 = z0 + uz * L;
    const y0 = getBaseHeight(x0, z0, 0);
    const y1 = getBaseHeight(x1, z1, 0);
    const dy = y1 - y0;
    const yaw = Math.atan2(-ux, -uz);
    const pitch = Math.atan2(dy, L);
    return { x0, y0, z0, y1, scale, L, W: 3.8 * scale, WB: 5.6 * scale, yaw, pitch, cosY: Math.cos(yaw), sinY: Math.sin(yaw) };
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
        if ((pi === 0 || pi === 1) && rr >= 240 && rr <= 405) continue;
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
        const m = k - FINE_HALF; // 1..48
        step = FINE_STEP + 0.115 * m * m;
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


  // Distant Horizons 3D outer terrain ring (85x85 = 7,225 verts, covers 1.1 km -> 8.6 km in all 360°!)
  function createDistantGrid(gl) {
    const N = 85;
    const half = (N - 1) / 2; // 42
    const coords = new Float32Array(N);
    coords[half] = 0;
    let pos = 0;
    for (let k = 1; k <= half; k++) {
      // Smooth exponential expansion out to ~8,600 m (17.2 km diameter!)
      const step = 46.0 + k * k * 0.245;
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
    const innerHole = 1430.0; // exact seam outside near terrain (~1450m) -> zero mountains inside mountains!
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
    const tunnels = [];
    const tunnelPortals = [];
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
          const inLibreTun = (pi === 0 || pi === 1) && rr >= 240 && rr <= 405;
          if (inLibreTun) continue;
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

    // Zones dégagées autour des tunnels souterrains (les maillages continus sont générés par getVisibleTunnelSpecs)
    if (!map.openMountain && map.id !== 'extreme') {
      const tkMin = Math.floor((z0 - TUNNEL_LEN - 200) / TUNNEL_STEP);
      const tkMax = Math.floor((z0 + CELL_SIZE + 80) / TUNNEL_STEP);
      for (let tk = tkMin; tk <= tkMax; tk++) {
        if (tk >= 0) continue;
        const zStart = tk * TUNNEL_STEP + 180;
        if (zStart > -240) continue;
        for (let seg = 0; seg < 8; seg++) {
          const tz0 = zStart - seg * 14.0 - 7.0;
          if (tz0 < z0 - 45 || tz0 >= z0 + CELL_SIZE + 45) continue;
          clearZones.push([centerX(tz0), tz0, 42.0]);
        }
      }
    } else if (map.openMountain) {
      for (const baseA of [0.0, -1.5708]) {
        for (let seg = 0; seg < 6; seg++) {
          const rr = 287 + seg * 14.0;
          const a = baseA + Math.sin(rr * 0.0045) * 0.14;
          const tx = Math.sin(a) * rr, tz = -Math.cos(a) * rr;
          if (tx < x0 - 45 || tx >= x0 + CELL_SIZE + 45 || tz < z0 - 45 || tz >= z0 + CELL_SIZE + 45) continue;
          clearZones.push([tx, tz, 42.0]);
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

    // Pine trees (natural glades along the valley flanks + sparse scattered conifers)
    const treeTries = Math.round(14 * map.trees);
    for (let i = 0; i < treeTries; i++) {
      const x = x0 + rng() * CELL_SIZE;
      const z = z0 + rng() * CELL_SIZE;
      if (hitsClearZone(x, z)) continue;
      const rSum = Math.hypot(x, z);
      const distCenter = map.openMountain ? 999 : Math.abs(x - centerX(z));
      let onSplitIsland = false;
      if (map.openMountain) {
        if (rSum < 50 || openPisteMask(x, z) > 0.06) continue;
        if (map.lift && z < 10 && Math.abs(x - liftOffsetX()) < 8.5) continue;
      } else {
        if (Math.abs(z + 20) < 34 && distCenter < 18) continue;
        if (distCenter > 180) continue;
        if (map.lift && Math.abs(x - (centerX(z) + liftOffsetX())) < 7.5) continue;
        const dP = distToCorridorPiste(x, z);
        // ZÉRO arbre sur la route de neige de la piste ! Forêt dense tout autour et sur les îlots de bifurcation
        if (dP < hwP + 1.8) continue;
        const tnChk = getTunnelSpanForZ(z);
        if (tnChk && tnChk.near && Math.abs(x - tnChk.cx) < 26.0) continue;
        onSplitIsland = pisteSplit(z) > 10 && distCenter < pisteSplit(z) - hwP * 0.5;
      }

      const s = getSample(x, z);
      if (s.ny < (map.openMountain ? 0.66 : 0.74)) continue;

      const scale = 1.05 + rng() * 1.00;
      trees.push(x, s.height - 0.15, z, scale, rng() * Math.PI * 2, 0, 0, rng());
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
      if (hitsClearZone(x, z)) continue;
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
      const tc = getTunnelSpanForZ(cp.z); if (tc && tc.near) continue;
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
        const tr0 = getTunnelSpanForZ(rz0), tr1 = getTunnelSpanForZ(rz0 - 14); if (rz0 > -55 || (tr0 && tr0.near) || (tr1 && tr1.near)) continue;
        if (rz0 < z0 || rz0 >= z0 + CELL_SIZE) continue;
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
        const tnN = getTunnelSpanForZ(nz); if (nz < z0 || nz >= z0 + CELL_SIZE || (tnN && tnN.near)) continue;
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

      // Jalons de piste le long des bords (hors tunnels)
      const mz = z0 + CELL_SIZE * 0.5;
      const tnM = getTunnelSpanForZ(mz); if (!(tnM && tnM.near)) {
      const edgeOff = pisteSplit(mz) + hwP + 0.4;
      for (const side of [-1, 1]) {
        const mx = centerX(mz) + side * edgeOff;
        if (mx >= x0 && mx < x0 + CELL_SIZE) {
          const ms = getBaseHeight(mx, mz, 0);
          markers.push(mx, ms, mz, 1.0, 0, 0, 0, 0);
        }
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
      tunnels: new Float32Array(tunnels),
      tunnelPortals: new Float32Array(tunnelPortals),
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

  function gatherCells(centerXPos, centerZPos, radius) {
    const cCx = Math.floor(centerXPos / CELL_SIZE);
    const cCz = Math.floor(centerZPos / CELL_SIZE);
    const minCx = Math.floor((centerXPos - radius) / CELL_SIZE);
    const maxCx = Math.floor((centerXPos + radius) / CELL_SIZE);
    const minCz = Math.floor((centerZPos - radius) / CELL_SIZE);
    const maxCz = Math.floor((centerZPos + radius) / CELL_SIZE);
    const coords = [];
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const dx = cx - cCx, dz = cz - cCz;
        coords.push([dx * dx + dz * dz, cx, cz]);
      }
    }
    // Toujours charger les cellules les plus PROCHES en premier (les arbres proches ne disparaissent plus jamais!)
    coords.sort((a, b) => a[0] - b[0]);
    const list = new Array(coords.length);
    for (let i = 0; i < coords.length; i++) {
      list[i] = getCellData(coords[i][1], coords[i][2]);
    }
    return list;
  }

  return {
    FINE_STEP,
    CELL_SIZE,
    centerX,
    pisteSplit,
    pisteHalfW,
    getTunnelSpanForZ,
    getTunnelInfo,
    getVisibleTunnelSpecs,
    getBaseHeight,
    getHeight,
    MAPS,
    setMap,
    getMapIndex,
    getMap,
    getLiftPos,
    getCheckpointAt,
    uploadMapUniforms,
    getSample,
    getAltitudeMeters,
    createFollowerGrid,
    createDistantGrid,
    gatherCells
  };
})();
