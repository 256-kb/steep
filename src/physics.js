/* src/physics.js — Steep-inspired freeride & freestyle ski physics, tricks, G-force, and Drop Zones */
const AlpinePhysics = (() => {
  const ZONES = [
    {
      id: 0,
      name: "Freeride Intégral — L'Aiguille",
      shortName: "FREERIDE INTÉGRAL",
      startZ: -35,
      finishZ: -4020,
      mode: 'score',
      medals: [6000, 12000, 20000]
    },
    {
      id: 1,
      name: "Snowpark d'Argentière",
      shortName: "SNOWPARK ARGENTIÈRE",
      startZ: -2010,
      finishZ: -3220,
      mode: 'score',
      medals: [4500, 9000, 14000]
    },
    {
      id: 2,
      name: "Descente Chrono — Slalom Géant",
      shortName: "DESCENTE CHRONO",
      startZ: -980,
      finishZ: -3930,
      mode: 'chrono',
      medals: [72, 60, 52] // Bronze, Silver, Gold in seconds (lower is better)
    },
    {
      id: 3,
      name: "Couloir de l'Extrême",
      shortName: "COULOIR EXTRÊME",
      startZ: -420,
      finishZ: -2080,
      mode: 'score',
      medals: [5500, 10500, 16000]
    }
  ];

  function createEngine(terrain, gatesList, buckets, callbacks) {
    const state = {
      zoneId: 0,
      x: 0,
      y: 0,
      z: -35,
      vx: 0,
      vy: 0,
      vz: 0,
      theta: 0, // 0 = downhill (-Z); +theta turns right (+X)
      speed: 0,
      speedKmh: 0,
      maxSpeedKmh: 0,
      grounded: true,
      groundNormal: [0, 1, 0],
      carveTilt: 0,
      carveAbs: 0,
      steer: 0,
      tuck: false,
      brake: 0,
      brakeYaw: 0,
      compression: 0,
      chargeJump: 0,
      wasCharging: false,

      // Airborne trick state
      airTime: 0,
      maxAirTime: 0,
      airSpin: 0,
      airFlip: 0,
      grabType: null,
      grabTime: 0,
      trickPoints: 0,
      trickLabel: '',
      comboMultiplier: 1.0,
      comboDecayTimer: 0,
      score: 0,
      bestTrickName: 'Aucun',
      bestTrickScore: 0,

      // Stability / G-Force
      stability: 100,
      gForceFlash: 0,
      crashed: false,
      crashReason: '',
      lostCombo: 0,
      crashSpeedKmh: 0,
      finished: false,
      runTime: 0,
      gatesPassed: 0,

      // Checkpoint respawn
      checkpoint: { x: 0, z: -35, theta: 0 },
      lastSafeDist: 0,
      nearMissCooldowns: new Map()
    };

    function resetRun(zoneId = state.zoneId) {
      state.zoneId = zoneId;
      const zone = ZONES[zoneId];
      const startZ = zone.startZ;
      const startX = AlpineTerrain.getCenterlineX(startZ);
      const nextX = AlpineTerrain.getCenterlineX(startZ - 25);
      const startTheta = Math.atan2(nextX - startX, -25);
      const s = AlpineTerrain.getTerrainSample(startX, startZ);

      state.x = startX;
      state.y = s.height;
      state.z = startZ;
      state.theta = startTheta;
      state.vx = Math.sin(startTheta) * 9.0;
      state.vy = -1.5;
      state.vz = -Math.cos(startTheta) * 9.0;
      state.speed = 9.0;
      state.speedKmh = 32;
      state.maxSpeedKmh = 32;
      state.grounded = true;
      state.groundNormal = [s.nx, s.ny, s.nz];
      state.carveTilt = 0;
      state.carveAbs = 0;
      state.steer = 0;
      state.tuck = false;
      state.brake = 0;
      state.brakeYaw = 0;
      state.compression = 0;
      state.chargeJump = 0;
      state.wasCharging = false;

      state.airTime = 0;
      state.maxAirTime = 0;
      state.airSpin = 0;
      state.airFlip = 0;
      state.grabType = null;
      state.grabTime = 0;
      state.trickPoints = 0;
      state.trickLabel = '';
      state.comboMultiplier = 1.0;
      state.comboDecayTimer = 0;
      state.score = 0;
      state.bestTrickName = 'Aucun';
      state.bestTrickScore = 0;

      state.stability = 100;
      state.gForceFlash = 0;
      state.crashed = false;
      state.crashReason = '';
      state.lostCombo = 0;
      state.crashSpeedKmh = 0;
      state.finished = false;
      state.runTime = 0;
      state.gatesPassed = 0;

      state.checkpoint = { x: startX, z: startZ, theta: startTheta };
      state.lastSafeDist = startZ;
      state.nearMissCooldowns.clear();

      for (const g of gatesList) g.passed = false;
    }

    function respawnAtMarker() {
      const cp = state.checkpoint;
      const s = AlpineTerrain.getTerrainSample(cp.x, cp.z);
      state.x = cp.x;
      state.y = s.height;
      state.z = cp.z;
      state.theta = cp.theta;
      state.vx = Math.sin(cp.theta) * 10;
      state.vy = -1.5;
      state.vz = -Math.cos(cp.theta) * 10;
      state.grounded = true;
      state.groundNormal = [s.nx, s.ny, s.nz];
      state.airTime = 0;
      state.airSpin = 0;
      state.airFlip = 0;
      state.grabType = null;
      state.trickPoints = 0;
      state.trickLabel = '';
      state.stability = 100;
      state.crashed = false;
    }

    function computeTrickSummary() {
      const spins = Math.round(Math.abs(state.airSpin) * AlpineMath.RAD2DEG / 180) * 180;
      const flips = Math.round(Math.abs(state.airFlip) / (Math.PI * 2));
      const parts = [];
      let pts = 0;

      if (flips > 0 && spins >= 360) {
        const corkName = `${flips > 1 ? 'DOUBLE ' : ''}CORK ${spins}`;
        parts.push(corkName);
        pts += flips * 950 + spins * 2.2;
      } else {
        if (flips > 0) {
          const dir = state.airFlip > 0 ? 'BACKFLIP' : 'FRONTFLIP';
          parts.push(flips > 1 ? `${flips}X ${dir}` : dir);
          pts += flips * 850;
        }
        if (spins >= 180) {
          parts.push(`${spins}°`);
          pts += spins * 1.9;
        }
      }

      if (state.grabTime > 0.14 && state.grabType) {
        const gLabel = state.grabType === 'mute' ? 'MUTE GRAB' : (state.grabType === 'method' ? 'METHOD GRAB' : 'TAIL GRAB');
        parts.push(gLabel);
        pts += Math.round(state.grabTime * 680);
      }

      if (state.airTime > 0.7 && parts.length === 0) {
        parts.push('BIG AIR');
        pts += Math.round(state.airTime * 340);
      }

      pts = Math.round(pts);
      state.trickPoints = pts;
      state.trickLabel = parts.join(' + ');
    }

    function triggerCrash(reason) {
      if (state.crashed || state.finished) return;
      state.crashed = true;
      state.crashReason = reason;
      state.lostCombo = state.trickPoints;
      state.crashSpeedKmh = Math.round(state.speedKmh);
      state.comboMultiplier = 1.0;
      state.trickPoints = 0;
      state.trickLabel = '';
      state.gForceFlash = 1.0;
      state.vx *= 0.25;
      state.vz *= 0.25;
      if (callbacks.onCrash) callbacks.onCrash(state);
    }

    function step(input, dt) {
      if (state.crashed || state.finished) {
        state.gForceFlash = Math.max(0, state.gForceFlash - dt * 2.2);
        return;
      }

      state.runTime += dt;
      state.gForceFlash = Math.max(0, state.gForceFlash - dt * 2.8);

      // Update combo multiplier decay while grounded
      if (state.grounded && state.comboDecayTimer > 0) {
        state.comboDecayTimer -= dt;
        if (state.comboDecayTimer <= 0) state.comboMultiplier = 1.0;
      }

      // 1. Sample terrain beneath skier
      const sample = AlpineTerrain.getTerrainSample(state.x, state.z);
      state.groundNormal[0] = sample.nx;
      state.groundNormal[1] = sample.ny;
      state.groundNormal[2] = sample.nz;

      const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0) + (input.axisX || 0);
      state.steer = AlpineMath.clamp(steerInput, -1, 1);
      state.tuck = !!(input.up && !input.down);
      state.brake = input.down ? 1.0 : 0.0;

      // Ollie jump charging & trigger
      if (state.grounded) {
        if (input.jump) {
          state.chargeJump = Math.min(1.0, state.chargeJump + dt * 3.2);
          state.wasCharging = true;
        } else if (state.wasCharging) {
          // Execute crisp Ollie launch
          const pop = 7.4 + state.chargeJump * 4.6;
          state.vy += pop;
          state.y += 0.22;
          state.grounded = false;
          state.chargeJump = 0;
          state.wasCharging = false;
          state.airTime = 0;
          state.airSpin = 0;
          state.airFlip = 0;
          state.grabTime = 0;
          if (callbacks.onJump) callbacks.onJump(state);
        }
      } else {
        state.chargeJump = 0;
        state.wasCharging = false;
      }

      // 2. Grounded Carving vs Airborne Physics
      const GRAVITY = 23.5;

      if (state.grounded) {
        // Steering rate adapts smoothly to speed & edge bite
        const speedNorm = AlpineMath.clamp(state.speed / 28, 0.25, 1.35);
        const turnRate = (1.65 - (state.tuck ? 0.45 : 0)) * (0.65 + 0.35 * speedNorm);
        state.theta += state.steer * turnRate * dt;
        state.theta = AlpineMath.clamp(state.theta, -1.42, 1.42); // Keep generally facing downhill

        state.carveTilt = AlpineMath.damp(state.carveTilt, state.steer * (0.45 + 0.55 * speedNorm), 11, dt);
        state.carveAbs = Math.abs(state.carveTilt);
        state.brakeYaw = AlpineMath.damp(state.brakeYaw, state.brake > 0.2 ? 0.95 : 0, 12, dt);

        // Gravity projected onto terrain tangent plane: g_tan = g - (g·N)N
        const gDotN = -GRAVITY * sample.ny;
        const gx = -gDotN * sample.nx;
        const gy = -GRAVITY - gDotN * sample.ny;
        const gz = -gDotN * sample.nz;

        state.vx += gx * dt;
        state.vy += gy * dt;
        state.vz += gz * dt;

        // Forward ski direction projected on slope
        const fx = Math.sin(state.theta);
        const fz = -Math.cos(state.theta);
        const fSlopeY = -(fx * sample.nx + fz * sample.nz) / Math.max(0.2, sample.ny);
        const fLen = Math.hypot(fx, fSlopeY, fz);
        const dfx = fx / fLen, dfy = fSlopeY / fLen, dfz = fz / fLen;

        // Decompose velocity into parallel (ski track) & lateral (skid)
        const vPar = state.vx * dfx + state.vy * dfy + state.vz * dfz;
        const latX = state.vx - dfx * vPar;
        const latY = state.vy - dfy * vPar;
        const latZ = state.vz - dfz * vPar;

        // Strong carving grip redirects lateral slip into forward momentum!
        const grip = state.brake > 0.2 ? 3.5 : (5.8 + (1.0 - sample.glacierMask) * 2.4);
        const keepLat = Math.exp(-grip * dt);
        const redirectedBoost = (1 - keepLat) * Math.hypot(latX, latZ) * (state.brake > 0.2 ? 0.05 : 0.48);

        let newPar = Math.max(2.0, vPar + redirectedBoost);
        // Tuck boost & snow friction + air drag
        const snowDrag = state.brake > 0.2
          ? 2.15
          : (0.014 + (1.0 - sample.pisteMask) * 0.012 + state.carveAbs * 0.025);
        const aeroDrag = state.tuck ? 0.0022 : 0.0052;
        newPar *= Math.exp(-snowDrag * dt);
        newPar -= aeroDrag * newPar * newPar * dt;
        if (state.tuck) newPar += 5.2 * dt; // Aero gravity efficiency
        newPar = AlpineMath.clamp(newPar, 2.0, 41.5); // Max ~149 km/h

        state.vx = dfx * newPar + latX * keepLat;
        state.vy = dfy * newPar + latY * keepLat;
        state.vz = dfz * newPar + latZ * keepLat;

        // Stability recovers slowly while riding cleanly
        state.stability = Math.min(100, state.stability + dt * 16);
        state.compression = AlpineMath.damp(state.compression, 0, 9, dt);
      } else {
        // Airborne dynamics
        state.vy -= GRAVITY * dt;
        state.vx *= Math.exp(-0.04 * dt);
        state.vz *= Math.exp(-0.04 * dt);
        state.airTime += dt;
        if (state.airTime > state.maxAirTime) state.maxAirTime = state.airTime;

        // Spin & Flip control in air
        const spinSpeed = 5.4;
        const flipSpeed = 5.0;
        const dSpin = state.steer * spinSpeed * dt;
        const flipInput = (input.down ? 1 : 0) - (input.up ? 1 : 0) + (input.axisY || 0);
        const dFlip = flipInput * flipSpeed * dt;

        state.airSpin += dSpin;
        state.airFlip += dFlip;

        // Grabs in air
        if (input.grabMute || input.grabMethod || input.grabTail) {
          state.grabType = input.grabMute ? 'mute' : (input.grabMethod ? 'method' : 'tail');
          state.grabTime += dt;
        } else {
          state.grabType = null;
        }

        computeTrickSummary();
      }

      // 3. Integrate Position
      const prevY = state.y;
      state.x += state.vx * dt;
      state.y += state.vy * dt;
      state.z += state.vz * dt;

      // Soft valley boundary guide so player stays inside playable basin
      const cxNow = AlpineTerrain.getCenterlineX(state.z);
      const offsetFromCenter = state.x - cxNow;
      if (Math.abs(offsetFromCenter) > 138) {
        const pushDir = offsetFromCenter > 0 ? -1 : 1;
        state.vx += pushDir * 24 * dt;
        state.theta = AlpineMath.damp(state.theta, pushDir * 0.35, 3.5, dt);
      }

      // 4. Terrain Contact / Takeoff / Landing Check
      const newSample = AlpineTerrain.getTerrainSample(state.x, state.z);
      const clearance = state.y - newSample.height;

      if (state.grounded) {
        // Natural launch if riding fast off a sharp convex lip (kicker or cliff drop!)
        const velDotN = state.vx * newSample.nx + state.vy * newSample.ny + state.vz * newSample.nz;
        if (clearance > 0.58 && (velDotN > 2.2 || state.vy > -1.0)) {
          state.grounded = false;
          state.airTime = 0;
          state.airSpin = 0;
          state.airFlip = 0;
          state.grabTime = 0;
          if (callbacks.onJump) callbacks.onJump(state);
        } else {
          // Snap smoothly to snow surface and project velocity along tangent
          state.y = newSample.height;
          if (velDotN < 0) {
            state.vx -= velDotN * newSample.nx;
            state.vy -= velDotN * newSample.ny;
            state.vz -= velDotN * newSample.nz;
          }
          // Save checkpoint every ~220m on gentle safe ground
          if (Math.abs(state.z - state.lastSafeDist) > 220 && newSample.ny > 0.85) {
            state.checkpoint = { x: state.x, z: state.z, theta: state.theta };
            state.lastSafeDist = state.z;
          }
        }
      } else {
        // Check landing!
        if (state.y <= newSample.height + 0.04 && state.vy < 4.0) {
          const impactRel = Math.max(0, -(state.vx * newSample.nx + state.vy * newSample.ny + state.vz * newSample.nz));
          state.y = newSample.height;
          state.grounded = true;

          // Validate trick alignment
          const flipErr = Math.abs(AlpineMath.wrapAngle(state.airFlip));
          const spinErr = Math.abs(AlpineMath.wrapAngle(state.airSpin));
          const badFlip = flipErr > 0.92; // >52 deg off vertical
          const badSpin = spinErr > 1.05; // >60 deg sideways

          // Realign heading by landed 180s/360s smoothly
          const completedSpins = Math.round(state.airSpin / (Math.PI * 2)) * Math.PI * 2;
          state.theta = AlpineMath.clamp(state.theta + AlpineMath.wrapAngle(state.airSpin - completedSpins) * 0.25, -1.42, 1.42);

          // Project velocity onto landing slope
          const vDotN = state.vx * newSample.nx + state.vy * newSample.ny + state.vz * newSample.nz;
          if (vDotN < 0) {
            state.vx -= vDotN * newSample.nx;
            state.vy -= vDotN * newSample.ny;
            state.vz -= vDotN * newSample.nz;
          }

          // Compute landing G-force damage (steep landing reduces impact dramatically just like real skiing!)
          const gDamage = Math.max(0, (impactRel - 9.5) * 6.8) + (badSpin ? 26 : 0);
          if (badFlip && state.airTime > 0.42) {
            triggerCrash("Réception sur la tête pendant un flip !");
          } else if (state.stability - gDamage <= 0) {
            triggerCrash("Impact violent (Force-G excessive à l'atterrissage).");
          } else {
            state.stability = Math.max(8, state.stability - gDamage);
            state.compression = AlpineMath.clamp(impactRel / 14, 0.25, 1.0);
            if (gDamage > 18) state.gForceFlash = Math.min(0.85, gDamage / 55);

            // Award trick points!
            if (state.trickPoints > 0) {
              const cleanBonus = gDamage < 8 ? 1.25 : 0.85;
              const awarded = Math.round(state.trickPoints * state.comboMultiplier * cleanBonus);
              state.score += awarded;
              if (awarded > state.bestTrickScore) {
                state.bestTrickScore = awarded;
                state.bestTrickName = state.trickLabel || 'Big Air';
              }
              state.comboMultiplier = Math.min(5.0, +(state.comboMultiplier + 0.5).toFixed(1));
              state.comboDecayTimer = 4.2;
              if (callbacks.onTrickLanded) {
                callbacks.onTrickLanded(state.trickLabel, awarded, gDamage < 8 ? 'PARFAIT !' : 'LOURD !');
              }
            }
            if (callbacks.onLand) callbacks.onLand(state, impactRel);
          }

          state.airTime = 0;
          state.airSpin = 0;
          state.airFlip = 0;
          state.grabType = null;
          state.trickPoints = 0;
          state.trickLabel = '';
        }
      }

      state.speed = Math.hypot(state.vx, state.vy, state.vz);
      state.speedKmh = state.speed * 3.6;
      if (state.speedKmh > state.maxSpeedKmh) state.maxSpeedKmh = state.speedKmh;

      // 5. Prop Collisions & Extreme Near-Miss Detection
      const bi = AlpineMath.clamp(Math.floor((AlpineTerrain.Z_START - state.z) / AlpineTerrain.STRIP_LEN), 0, AlpineTerrain.NUM_STRIPS - 1);
      for (let b = Math.max(0, bi - 1); b <= Math.min(AlpineTerrain.NUM_STRIPS - 1, bi + 1); b++) {
        const cols = buckets[b].colliders;
        for (let i = 0; i < cols.length; i++) {
          const c = cols[i];
          const dx = state.x - c.x;
          const dz = state.z - c.z;
          const distSq = dx * dx + dz * dz;
          const hitR = c.r + 0.42;
          if (distSq < hitR * hitR && state.y < c.y + c.h && state.y + 1.6 > c.y) {
            if (state.speedKmh > 26) {
              const label = c.type === 'trees' ? 'Collision avec un sapin enneigé !' :
                            c.type === 'chalets' ? 'Collision avec un chalet alpin !' :
                            c.type === 'pylons' ? 'Collision avec un pylône de télésiège !' :
                            'Collision contre un bloc de granit !';
              triggerCrash(label);
              return;
            } else {
              // Gentle push-out at low speed
              const d = Math.sqrt(distSq) || 0.1;
              state.x = c.x + (dx / d) * (hitR + 0.1);
              state.z = c.z + (dz / d) * (hitR + 0.1);
              state.vx *= 0.4;
              state.vz *= 0.4;
            }
          } else if (distSq < (c.r + 3.1) * (c.r + 3.1) && state.speedKmh > 55 && state.y < c.y + c.h + 1.2) {
            const key = `${b}_${i}`;
            const lastT = state.nearMissCooldowns.get(key) || -10;
            if (state.runTime - lastT > 4.0) {
              state.nearMissCooldowns.set(key, state.runTime);
              const bonus = Math.round(250 * state.comboMultiplier);
              state.score += bonus;
              state.comboDecayTimer = Math.max(state.comboDecayTimer, 3.0);
              if (callbacks.onNearMiss) callbacks.onNearMiss(bonus);
            }
          }
        }
      }

      // 6. Slalom Gates check (relevant in Chrono mode or bonus points in Freeride)
      for (let i = 0; i < gatesList.length; i++) {
        const g = gatesList[i];
        if (!g.passed && Math.abs(state.z - g.z) < 2.8 && Math.abs(state.x - g.x) < g.width) {
          g.passed = true;
          state.gatesPassed++;
          const gatePts = Math.round(450 * state.comboMultiplier);
          state.score += gatePts;
          if (callbacks.onGate) callbacks.onGate(state.gatesPassed, gatesList.length, gatePts);
        }
      }

      // 7. Finish Line check
      const zone = ZONES[state.zoneId];
      if (state.z <= zone.finishZ) {
        state.finished = true;
        if (callbacks.onFinish) callbacks.onFinish(state);
      }
    }

    function getSkierWorldBasis(outMat) {
      // Skier upright basis aligned with slope normal when grounded, or air rotations when airborne
      const sinT = Math.sin(state.theta);
      const cosT = Math.cos(state.theta);
      let fx = sinT, fy = 0, fz = -cosT;
      let rx = cosT, ry = 0, rz = sinT;
      let ux = 0, uy = 1, uz = 0;

      if (state.grounded) {
        ux = state.groundNormal[0];
        uy = state.groundNormal[1];
        uz = state.groundNormal[2];
        // Project forward onto ground plane
        const fDotU = fx * ux + fz * uz;
        fx -= fDotU * ux;
        fy -= fDotU * uy;
        fz -= fDotU * uz;
        const fl = Math.hypot(fx, fy, fz) || 1;
        fx /= fl; fy /= fl; fz /= fl;
        // Recompute right = forward x up
        rx = fy * uz - fz * uy;
        ry = fz * ux - fx * uz;
        rz = fx * uy - fy * ux;
        const rl = Math.hypot(rx, ry, rz) || 1;
        rx /= rl; ry /= rl; rz /= rl;
      }

      AlpineMath.mat4FromBasis(outMat, rx, ry, rz, ux, uy, uz, fx, fy, fz, state.x, state.y, state.z);
      if (!state.grounded) {
        if (state.airSpin !== 0) AlpineMath.mat4RotateY(outMat, outMat, -state.airSpin);
        if (state.airFlip !== 0) AlpineMath.mat4RotateX(outMat, outMat, state.airFlip);
      }
      return outMat;
    }

    return {
      state,
      resetRun,
      respawnAtMarker,
      step,
      getSkierWorldBasis
    };
  }

  return { ZONES, createEngine };
})();
