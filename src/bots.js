/* src/bots.js — Mode Course avec bots IA réalistes (nombre et difficulté réglables) */
const AlpineBots = (() => {
  const NAMES = ['Léo', 'Camille', 'Matteo', 'Chloé', 'Soren', 'Elena', 'Kilian', 'Mila', 'Lucas', 'Nora'];

  const DIFFS = [
    { id: 0, name: 'Facile',    speedScale: 0.78, accel: 1.00, tuckBias: 0.25, weave: 4.2, trickRate: 0.35, reward: 400 },
    { id: 1, name: 'Normal',    speedScale: 0.97, accel: 1.18, tuckBias: 0.58, weave: 2.6, trickRate: 0.65, reward: 900 },
    { id: 2, name: 'Difficile', speedScale: 1.15, accel: 1.38, tuckBias: 0.85, weave: 1.4, trickRate: 0.88, reward: 2000 },
    { id: 3, name: 'Pro',       speedScale: 1.30, accel: 1.62, tuckBias: 0.98, weave: 0.65, trickRate: 1.00, reward: 4000 }
  ];

  function createBotState() {
    return {
      x: 0, y: 600, z: -20,
      vx: 0, vy: 0, vz: 0,
      theta: 0, speed: 0, speedKmh: 0,
      grounded: true, groundNormal: [0, 1, 0],
      carveTilt: 0, carveAbs: 0, steer: 0,
      tuck: false, brake: 0, brakeYaw: 0,
      compression: 0, chargeJump: 0, wasCharging: false,
      powderDepth: 0.34, snowSink: 0.08, snowSinkVel: 0,
      airTime: 0, airSpin: 0, airFlip: 0,
      fakie: false, fakieAngle: 0,
      grinding: false, grindTime: 0, grindYaw: 0, grindCooldown: 0,
      tumbling: 0, score: 0, runTime: 0
    };
  }

  function createManager(gl, tagContainer) {
    const bots = [];

    function clear() {
      for (const b of bots) {
        if (b.tag) b.tag.remove();
      }
      bots.length = 0;
    }

    function spawn(count, diffIdx, startX, startZ) {
      clear();
      const n = AlpineMath.clamp(count | 0, 1, 10);
      const diff = DIFFS[AlpineMath.clamp(diffIdx | 0, 0, DIFFS.length - 1)];
      const isOpen = AlpineTerrain.getMap().openMountain;
      const chars = AlpineShop.CHAR_SKINS;
      const skis = AlpineShop.SKI_SKINS;

      for (let i = 0; i < n; i++) {
        // Tous les bots partent sur la même ligne de départ (ou légèrement derrière), jamais devant le joueur !
        const side = (i % 2 === 0 ? -1 : 1);
        const col = Math.floor(i / 2) + 1;
        const row = Math.floor(i / 4);
        const offX = side * (1.6 + Math.min(col, 3) * 1.45);
        const offZ = isOpen ? (-row * 1.6) : (row * 1.6);

        const bx = startX + offX;
        const bz = startZ + offZ;
        const s = AlpineTerrain.getSample(bx, bz);
        const st = createBotState();
        st.x = bx;
        st.y = s.height;
        st.z = bz;
        st.groundNormal = [s.nx, s.ny, s.nz];
        st.powderDepth = s.powderDepth;

        const ch = chars[(i + 1) % chars.length];
        const sk = skis[(i + 1) % skis.length];
        const lv = Math.min(20, diff.id * 5 + (i % 3));
        const model = AlpineSkier.buildHierarchy(gl);
        model.setAppearance(AlpineShop.getAppearance(ch.id, sk.id, lv));

        const tag = document.createElement('div');
        tag.className = 'nametag';
        tag.style.display = 'none';
        tag.textContent = NAMES[i % NAMES.length];
        tag.style.borderColor = ch.hex;
        tagContainer.appendChild(tag);

        // Écart réaliste au sein du peloton (les meilleurs bots sont au max de la difficulté)
        const spread = ((i / Math.max(1, n - 1)) - 0.35) * 0.10;
        const bot = {
          id: i,
          name: NAMES[i % NAMES.length],
          colHex: ch.hex,
          model,
          st,
          basis: AlpineMath.mat4Create(),
          trk: { L: null, R: null },
          tag,
          diff,
          speedMult: diff.speedScale + spread,
          lanePref: ((i % 5) - 2) * 2.6,
          phase: i * 1.37 + 0.4,
          branchSide: (i % 2 === 0 ? 1 : -1),
          jumpCd: 1.5 + (i % 4) * 0.7,
          spinRate: 0,
          flipRate: 0,
          finished: false,
          finishTime: 0,
          progress: 0
        };
        AlpinePhysics.basisFromState(st, bot.basis);
        model.updatePose(st, 0.016);
        model.updateWorldMatrices(bot.basis);
        bots.push(bot);
      }
    }

    function pickBotTrick(b) {
      b.spinRate = 0;
      b.flipRate = 0;
      if (Math.random() > b.diff.trickRate) return;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const r = Math.random();
      if (b.diff.id === 0) {
        // Facile : 360° tranquille
        b.spinRate = dir * 5.2;
      } else if (b.diff.id === 1) {
        // Normal : 360° ou Backflip
        if (r < 0.6) b.spinRate = dir * 6.4;
        else b.flipRate = 5.4;
      } else if (b.diff.id === 2) {
        // Difficile : 720°, Backflip ou Cork (spin + flip)
        if (r < 0.4) b.spinRate = dir * 8.6;
        else if (r < 0.7) b.flipRate = (Math.random() < 0.5 ? 6.4 : -6.2);
        else { b.spinRate = dir * 6.2; b.flipRate = 5.4; }
      } else {
        // Pro : 720°/1080°, Double Flip ou Rodeo/Misty stylé
        if (r < 0.35) b.spinRate = dir * 10.5;
        else if (r < 0.65) { b.spinRate = dir * 7.8; b.flipRate = 6.2; }
        else b.flipRate = (Math.random() < 0.5 ? 8.2 : -7.8);
      }
    }

    function getProgress(x, z, startZ, isOpen) {
      if (isOpen) return Math.max(0, Math.hypot(x, z) - Math.abs(startZ));
      return Math.max(0, startZ - z);
    }

    function update(dt, raceActive, raceTime, raceDist, startZ) {
      const map = AlpineTerrain.getMap();
      const isOpen = !!map.openMountain;
      const baseMax = map.maxSpeed || 40;
      const hw = AlpineTerrain.pisteHalfW();
      const GRAVITY = 22.8;

      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        const st = b.st;

        if (!raceActive) {
          // Attente au départ pendant le compte à rebours 3-2-1
          st.speed = 0; st.speedKmh = 0; st.vx = 0; st.vy = 0; st.vz = 0;
          st.tuck = true; st.carveTilt = 0; st.carveAbs = 0;
          st.airSpin = 0; st.airFlip = 0;
          const s = AlpineTerrain.getSample(st.x, st.z);
          st.y = s.height;
          st.groundNormal = [s.nx, s.ny, s.nz];
          st.theta = isOpen ? 0 : AlpineMath.clamp(Math.atan2(AlpineTerrain.centerX(st.z - 20) - st.x, -20), -0.8, 0.8);
          b.progress = 0;
          b.model.updatePose(st, dt);
          AlpinePhysics.basisFromState(st, b.basis);
          b.model.updateWorldMatrices(b.basis);
          continue;
        }

        st.runTime += dt;
        if (b.jumpCd > 0) b.jumpCd = Math.max(0, b.jumpCd - dt);

        // Calcul de la cible sur la piste (30m devant le bot)
        let targetX, targetZ;
        if (isOpen) {
          const r = Math.hypot(st.x, st.z);
          const rNext = r + 28;
          const aNext = Math.sin(rNext * 0.0045) * 0.14;
          const weave = Math.sin(r * 0.025 + b.phase) * b.diff.weave + b.lanePref * 0.65;
          targetX = Math.sin(aNext) * rNext + Math.cos(aNext) * weave;
          targetZ = -Math.cos(aNext) * rNext + Math.sin(aNext) * weave;
        } else {
          targetZ = st.z - 28;
          const sp = AlpineTerrain.pisteSplit(targetZ);
          const br = sp > 3 ? (b.branchSide * sp) : 0;
          const maxOff = Math.max(2.5, hw - 2.2);
          const weave = AlpineMath.clamp(Math.sin(st.z * 0.022 + b.phase) * b.diff.weave + b.lanePref * 0.55, -maxOff, maxOff);
          targetX = AlpineTerrain.centerX(targetZ) + br + weave;
        }

        const desiredTheta = Math.atan2(targetX - st.x, -(targetZ - st.z));
        const err = AlpineMath.wrapAngle(desiredTheta - st.theta);
        const steer = AlpineMath.clamp(err * 2.6, -1, 1);
        st.steer = steer;

        // Position schuss sur les portions droites selon la difficulté
        const wantTuck = !b.finished && Math.abs(err) < (0.16 + b.diff.tuckBias * 0.28) && st.grounded;
        st.tuck = wantTuck;
        st.brake = b.finished ? 0.65 : 0.0;

        const sample = AlpineTerrain.getSample(st.x, st.z);
        st.groundNormal[0] = sample.nx;
        st.groundNormal[1] = sample.ny;
        st.groundNormal[2] = sample.nz;
        st.powderDepth = sample.powderDepth;

        if (st.grounded) {
          const turnRate = (2.25 - (st.tuck ? 0.30 : 0));
          st.theta = isOpen
            ? AlpineMath.wrapAngle(st.theta + steer * turnRate * dt)
            : AlpineMath.clamp(st.theta + steer * turnRate * dt, -1.25, 1.25);
          st.carveTilt = AlpineMath.damp(st.carveTilt, steer * 0.72, 10, dt);
          st.carveAbs = Math.abs(st.carveTilt);

          // Accélération réaliste selon pente + niveau du bot
          const slopeBoost = Math.max(0.14, 1.0 - sample.ny) * 28.0;
          const targetSpd = b.finished ? 6.0 : (baseMax * b.speedMult * (st.tuck ? 1.06 : 0.95));
          const accel = (6.8 + slopeBoost) * b.diff.accel;
          if (st.speed < targetSpd) st.speed = Math.min(targetSpd, st.speed + accel * dt);
          else st.speed = AlpineMath.damp(st.speed, targetSpd, b.finished ? 2.2 : 1.4, dt);

          const fx = Math.sin(st.theta), fz = -Math.cos(st.theta);
          const fSlopeY = -(fx * sample.nx + fz * sample.nz) / Math.max(0.28, sample.ny);
          const fLen = Math.hypot(fx, fSlopeY, fz) || 1;
          st.vx = (fx / fLen) * st.speed;
          st.vy = (fSlopeY / fLen) * st.speed;
          st.vz = (fz / fLen) * st.speed;
          st.snowSink = AlpineMath.damp(st.snowSink, st.powderDepth * (0.35 + st.carveAbs * 0.3), 10, dt);

          // Saut volontaire (ollie) sur les bosses/tremplins ou pour lancer des figures en course !
          const onRamp = (sample.height - AlpineTerrain.getBaseHeight(st.x, st.z, 0)) > 0.35;
          if (!b.finished && b.jumpCd <= 0 && st.speed > 18 && (onRamp || Math.random() < dt * 0.22 * b.diff.trickRate)) {
            st.grounded = false;
            st.vy = Math.max(st.vy, 0) + (onRamp ? 9.8 : 7.8) + b.diff.id * 0.6;
            st.y += 0.25;
            st.airTime = 0;
            st.airSpin = 0;
            st.airFlip = 0;
            b.jumpCd = onRamp ? 1.8 : (4.2 + Math.random() * 3.5);
            pickBotTrick(b);
          }
        } else {
          st.vy -= GRAVITY * 0.92 * dt;
          st.airTime += dt;
          st.snowSink = AlpineMath.damp(st.snowSink, 0, 10, dt);
          // Rotation 3D réelle des figures en l'air (360, 720, Backflip, Cork, etc.) !
          st.airSpin += b.spinRate * dt;
          st.airFlip += b.flipRate * dt;
        }

        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.z += st.vz * dt;

        const ns = AlpineTerrain.getSample(st.x, st.z);
        const clearance = st.y - ns.height;
        if (st.grounded) {
          const velDotN = st.vx * ns.nx + st.vy * ns.ny + st.vz * ns.nz;
          if (clearance > 0.55 && velDotN > 2.0) {
            st.grounded = false;
            st.airTime = 0;
            st.airSpin = 0;
            st.airFlip = 0;
            pickBotTrick(b);
          } else {
            st.y = ns.height;
          }
        } else if (st.y <= ns.height + 0.05 && st.vy < 3.0) {
          st.y = ns.height;
          st.grounded = true;
          st.compression = 0.65;
          st.airSpin = 0;
          st.airFlip = 0;
          b.spinRate = 0;
          b.flipRate = 0;
        }
        st.compression = AlpineMath.damp(st.compression, 0, 8, dt);
        st.speedKmh = st.speed * 3.6;

        b.progress = getProgress(st.x, st.z, startZ, isOpen);
        if (!b.finished && b.progress >= raceDist) {
          b.finished = true;
          b.finishTime = raceTime;
        }

        b.model.updatePose(st, dt);
        AlpinePhysics.basisFromState(st, b.basis);
        b.model.updateWorldMatrices(b.basis);
      }
    }

    function renderShadow(gl, uLightMVP, lVpMat, refX = null, refZ = null) {
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        if (refX !== null && Math.hypot(b.st.x - refX, b.st.z - refZ) > 46) continue;
        b.model.renderShadow(gl, uLightMVP, lVpMat, true);
      }
    }

    function render(gl, uModel, uPartColor, uPartSpec, camPos = null) {
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        let lowLod = false;
        if (camPos) {
          const dist = Math.hypot(b.st.x - camPos[0], b.st.y - camPos[1], b.st.z - camPos[2]);
          if (dist > 250) continue;
          lowLod = dist > 48;
        }
        b.model.render(gl, uModel, uPartColor, uPartSpec, false, lowLod);
      }
    }

    function updateNametags(vpMat, camPos, tw, th, visible) {
      for (let i = 0; i < bots.length; i++) {
        const b = bots[i];
        let show = false;
        if (visible) {
          const wx = b.st.x, wy = b.st.y + 2.3, wz = b.st.z;
          const cx = vpMat[0] * wx + vpMat[4] * wy + vpMat[8] * wz + vpMat[12];
          const cy = vpMat[1] * wx + vpMat[5] * wy + vpMat[9] * wz + vpMat[13];
          const cw2 = vpMat[3] * wx + vpMat[7] * wy + vpMat[11] * wz + vpMat[15];
          const dist = Math.hypot(wx - camPos[0], wy - camPos[1], wz - camPos[2]);
          if (cw2 > 0.2 && dist < 240) {
            const px = (cx / cw2 * 0.5 + 0.5) * tw;
            const py = (1 - (cy / cw2 * 0.5 + 0.5)) * th;
            b.tag.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-100%)`;
            b.tag.style.opacity = String(Math.max(0.35, 1 - dist / 240));
            show = true;
          }
        }
        b.tag.style.display = show ? 'block' : 'none';
      }
    }

    return {
      DIFFS,
      bots,
      spawn,
      clear,
      update,
      render,
      renderShadow,
      updateNametags,
      getProgress
    };
  }

  return { DIFFS, createManager };
})();
