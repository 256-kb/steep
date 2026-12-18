/* src/physics.js — Fluid freeride ski physics with deformable powder snow sink, buoying, and gentle recovery */
const AlpinePhysics = (() => {
  function basisFromState(state, outMat) {
    const sinT = Math.sin(state.theta);
    const cosT = Math.cos(state.theta);
    let fx = sinT, fy = 0, fz = -cosT;
    let rx = cosT, ry = 0, rz = sinT;
    let ux = 0, uy = 1, uz = 0;

    if (state.grounded) {
      ux = state.groundNormal[0];
      uy = state.groundNormal[1];
      uz = state.groundNormal[2];
      const fDotU = fx * ux + fz * uz;
      fx -= fDotU * ux;
      fy -= fDotU * uy;
      fz -= fDotU * uz;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      rx = fy * uz - fz * uy;
      ry = fz * ux - fx * uz;
      rz = fx * uy - fy * ux;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;
    }

    // Keep skier resting visibly in the carved snow trough without clipping under terrain
    const py = state.y - state.snowSink * 0.08;
    AlpineMath.mat4FromBasis(outMat, rx, ry, rz, ux, uy, uz, fx, fy, fz, state.x, py, state.z);
    if (!state.grounded) {
      if (state.airSpin !== 0) AlpineMath.mat4RotateY(outMat, outMat, -state.airSpin);
      if (state.airFlip !== 0) AlpineMath.mat4RotateX(outMat, outMat, state.airFlip);
    }
    return outMat;
  }


  const TRICK_NAMES = [
    ['Method Grab', 'Mute Grab', 'Safety Grab', 'Japan Air'],
    ['Nose Grab', 'Rocket Air', 'Nuclear Grab', 'Nose Poke'],
    ['Tail Grab', 'Tailfish', 'Seatbelt Grab', 'Stalefish'],
    ['Indy Grab', 'Melon Grab', 'Roast Beef', 'Octograb'],
    ['Spread Eagle', 'Daffy', 'Cossack', 'Superman'],
    ['Big Shifty', 'Backscratcher', 'Helicopter Tweak', 'Victory Salute']
  ];

  function createEngine(callbacks) {
    const state = {
      x: 0,
      y: 600,
      z: -20,
      vx: 0,
      vy: 0,
      vz: 0,
      theta: 0, // 0 = downhill (-Z); +theta turns right (+X)
      speed: 0,
      speedKmh: 0,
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

      // Real powder snow physics
      powderDepth: 0.34,
      snowSink: 0.08,
      snowSinkVel: 0,

      // Airborne rotation & tricks (6 groups x 4 variants = 24 freestyle tricks)
      airTime: 0,
      airSpin: 0,
      airFlip: 0,
      grabType: 0,
      grabVariant: 0,
      grabAnimTime: 0,
      grabTime: 0,
      _grabHoldMin: 0,
      _lastGrabType: 0,
      _trickCycles: [0, 0, 0, 0, 0, 0],
      _grabs: [],
      comboCount: 0,
      comboTimer: 0,
      fakie: false,
      fakieAngle: 0,
      grinding: false,
      grindTime: 0,
      grindYaw: 0,
      grindCooldown: 0,

      // Gentle recovery tumble instead of blocking crash modal
      tumbling: 0,
      score: 0,
      runTime: 0
    };

    function awardTrick(label, basePts) {
      if (basePts <= 0) return;
      state.comboCount = (state.comboTimer > 0 ? state.comboCount : 0) + 1;
      state.comboTimer = 4.6;
      const mult = state.comboCount >= 2 ? Math.min(4.0, 1 + (state.comboCount - 1) * 0.45) : 1;
      const bonus = state.comboCount >= 2 ? Math.round(basePts * (mult - 1)) + state.comboCount * 100 : 0;
      const total = basePts + bonus;
      state.score += total;
      if (callbacks.onTrick) callbacks.onTrick(label, total, state.comboCount, bonus);
    }

    function reset(atStart = true) {
      const isOpen = AlpineTerrain.getMap && AlpineTerrain.getMap().openMountain;
      const startZ = isOpen ? -12 : (atStart ? -20 : state.z);
      const startX = isOpen ? 0 : AlpineTerrain.centerX(startZ);
      const nextX = isOpen ? 0 : AlpineTerrain.centerX(startZ - 20);
      const startTheta = isOpen ? 0 : Math.atan2(nextX - startX, -20);
      const s = AlpineTerrain.getSample(startX, startZ);
      const initSpd = isOpen ? 4.5 : 8.5;

      state.x = startX;
      state.y = s.height;
      state.z = startZ;
      state.theta = startTheta;
      state.vx = Math.sin(startTheta) * initSpd;
      state.vy = -0.5;
      state.vz = -Math.cos(startTheta) * initSpd;
      state.speed = initSpd;
      state.speedKmh = Math.round(initSpd * 3.6);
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
      state.powderDepth = s.powderDepth;
      state.snowSink = 0.09;
      state.snowSinkVel = 0;
      state.airTime = 0;
      state.airSpin = 0;
      state.airFlip = 0;
      state.grabType = 0;
      state.grabVariant = 0;
      state.grabAnimTime = 0;
      state.grabTime = 0;
      state._grabHoldMin = 0;
      state._lastGrabType = 0;
      state._grabs.length = 0;
      if (atStart) state._trickCycles = [0, 0, 0, 0, 0, 0];
      state.comboCount = 0;
      state.comboTimer = 0;
      state.fakie = false;
      state.fakieAngle = 0;
      state.grinding = false;
      state.grindTime = 0;
      state.grindYaw = 0;
      state.grindCooldown = 0;
      state.tumbling = 0;
      state._inTunnel = false;
      if (atStart) { state.runTime = 0; state.score = 0; }
    }

    function step(input, dt) {
      state.runTime += dt;

      if (state.tumbling > 0) {
        state.tumbling = Math.max(0, state.tumbling - dt);
        state.vx *= Math.exp(-3.2 * dt);
        state.vz *= Math.exp(-3.2 * dt);
        state.x += state.vx * dt;
        state.z += state.vz * dt;
        const s = AlpineTerrain.getSample(state.x, state.z);
        state.y = s.height;
        state.groundNormal = [s.nx, s.ny, s.nz];
        state.speed = Math.hypot(state.vx, state.vz);
        state.speedKmh = state.speed * 3.6;
        if (state.tumbling === 0) {
          if (AlpineTerrain.getMap && AlpineTerrain.getMap().openMountain) {
            state.theta = Math.atan2(s.nx, -s.nz);
          } else {
            const nx = AlpineTerrain.centerX(state.z - 20);
            state.theta = AlpineMath.clamp(Math.atan2(nx - state.x, -20), -1.0, 1.0);
          }
          state.vx = Math.sin(state.theta) * 7.5;
          state.vz = -Math.cos(state.theta) * 7.5;
          state.airSpin = 0;
          state.airFlip = 0;
          state.fakie = false;
          state.fakieAngle = 0;
        }
        return;
      }

      if (state.grindCooldown > 0) state.grindCooldown = Math.max(0, state.grindCooldown - dt);

      // Si le skieur est en train de slider sur un rail
      if (state.grinding && state._rail) {
        const rail = state._rail;
        state.grindTime += dt;
        const steerIn = (input.right ? 1 : 0) - (input.left ? 1 : 0) + (input.axisX || 0);
        state.steer = AlpineMath.clamp(steerIn, -1, 1);
        state.tuck = false; state.brake = 0;

        // Saut pour quitter le rail
        if (input.jump) {
          state.grinding = false;
          state._rail = null;
          state.grindCooldown = 0.35;
          const jumpMult = (typeof AlpineShop !== "undefined") ? AlpineShop.getStats().jumpMult : 1;
          state.vy = Math.max(state.vy, 0) + 8.6 * jumpMult;
          state.y += 0.25;
          state.grounded = false;
          state.airTime = 0;
          state.airSpin = 0;
          state.airFlip = 0;
          if (state.grindTime > 0.22) {
            const pts = Math.round(160 + state.grindTime * 260);
            awardTrick(state.grindTime > 0.8 ? 'Boardslide' : '50-50 Grind', pts);
          }
          state.grindTime = 0;
          if (callbacks.onJump) callbacks.onJump();
          return;
        }

        // Glisse fluide le long du rail (peu de friction)
        const spd = AlpineMath.clamp(Math.max(11.5, Math.hypot(state.vx, state.vz) + 2.2 * dt), 11.5, 42.0);
        const ux = rail.dx / rail.len, uy = rail.dy / rail.len, uz = rail.dz / rail.len;
        state.vx = ux * spd; state.vy = uy * spd; state.vz = uz * spd;
        state.x += state.vx * dt; state.y += state.vy * dt; state.z += state.vz * dt;
        const t = ((state.x - rail.x0) * rail.dx + (state.z - rail.z0) * rail.dz) / (rail.dx * rail.dx + rail.dz * rail.dz);
        state.speed = spd; state.speedKmh = spd * 3.6;
        state.snowSink = 0; state.carveTilt = state.steer * 0.28; state.carveAbs = Math.abs(state.carveTilt);
        state.theta = Math.atan2(ux, -uz);

        if (t >= 1.02 || t < -0.05) {
          // Fin du rail : petite impulsion propre
          state.grinding = false;
          state._rail = null;
          state.grindCooldown = 0.3;
          state.grounded = false;
          state.vy = Math.max(state.vy, 1.8);
          state.airTime = 0; state.airSpin = 0; state.airFlip = 0; state.grabType = 0; state.grabVariant = 0; state.grabAnimTime = 0; state.grabTime = 0; state._grabHoldMin = 0; state._lastGrabType = 0; state._grabs.length = 0;
          if (state.grindTime > 0.22) {
            const pts = Math.round(160 + state.grindTime * 260);
            awardTrick(state.grindTime > 0.8 ? 'Boardslide' : '50-50 Grind', pts);
          }
          state.grindTime = 0;
        } else {
          state.x = rail.x0 + rail.dx * t;
          state.y = rail.y0 + rail.dy * t;
          state.z = rail.z0 + rail.dz * t;
          state.grounded = true;
          state.groundNormal = [0, 1, 0];
        }
        return;
      }

      const sample = AlpineTerrain.getSample(state.x, state.z);
      state.groundNormal[0] = sample.nx;
      state.groundNormal[1] = sample.ny;
      state.groundNormal[2] = sample.nz;
      state.powderDepth = sample.powderDepth;

      const steerIn = (input.right ? 1 : 0) - (input.left ? 1 : 0) + (input.axisX || 0);
      state.steer = AlpineMath.clamp(steerIn, -1, 1);
      state.tuck = !!(input.up && !input.down);
      state.brake = input.down ? 1.0 : 0.0;

      // Ollie jump
      if (state.grounded) {
        if (input.jump) {
          state.chargeJump = Math.min(1.0, state.chargeJump + dt * 3.2);
          state.wasCharging = true;
        } else if (state.wasCharging) {
          const pop = (7.2 + state.chargeJump * 4.2) * ((typeof AlpineShop !== "undefined") ? AlpineShop.getStats().jumpMult : 1);
          state.vy += pop;
          state.y += 0.22;
          state.grounded = false;
          state.chargeJump = 0;
          state.wasCharging = false;
          state.airTime = 0;
          state.airSpin = 0;
          state.airFlip = 0;
          state.grabType = 0;
          state.grabVariant = 0;
          state.grabAnimTime = 0;
          state.grabTime = 0;
          state._grabHoldMin = 0;
          state._lastGrabType = 0;
          state._grabs.length = 0;
          if (callbacks.onJump) callbacks.onJump();
        }
      } else {
        state.chargeJump = 0;
        state.wasCharging = false;
      }

      const stats = (typeof AlpineShop !== "undefined") ? AlpineShop.getStats() : { speedMult: 1, tuckMult: 1, jumpMult: 1, airGrav: 1, airRot: 1, carveMult: 1, dragMult: 1 };
      const GRAVITY = 22.8;

      if (state.grounded) {
        const speedNorm = AlpineMath.clamp(state.speed / 28, 0.25, 1.35);
        const turnRate = (1.62 - (state.tuck ? 0.42 : 0)) * (0.65 + 0.35 * speedNorm) * stats.carveMult;
        const isOpen = AlpineTerrain.getMap && AlpineTerrain.getMap().openMountain;
        state.theta = isOpen ? AlpineMath.wrapAngle(state.theta + state.steer * turnRate * dt) : AlpineMath.clamp(state.theta + state.steer * turnRate * dt, -1.42, 1.42);
        state.carveTilt = AlpineMath.damp(state.carveTilt, state.steer * (0.45 + 0.55 * speedNorm), 11, dt);
        state.carveAbs = Math.abs(state.carveTilt);
        state.brakeYaw = AlpineMath.damp(state.brakeYaw, state.brake > 0.2 ? 0.92 : 0, 12, dt);

        // Gravity along slope tangent
        const gDotN = -GRAVITY * sample.ny;
        state.vx += (-gDotN * sample.nx) * dt;
        state.vy += (-GRAVITY - gDotN * sample.ny) * dt;
        state.vz += (-gDotN * sample.nz) * dt;

        const fx = Math.sin(state.theta);
        const fz = -Math.cos(state.theta);
        const fSlopeY = -(fx * sample.nx + fz * sample.nz) / Math.max(0.25, sample.ny);
        const fLen = Math.hypot(fx, fSlopeY, fz);
        const dfx = fx / fLen, dfy = fSlopeY / fLen, dfz = fz / fLen;

        const vPar = state.vx * dfx + state.vy * dfy + state.vz * dfz;
        const latX = state.vx - dfx * vPar;
        const latY = state.vy - dfy * vPar;
        const latZ = state.vz - dfz * vPar;

        // Powder snow gives silky lateral carve grip & realistic powder resistance
        const grip = state.brake > 0.2 ? 3.2 : (5.4 + state.powderDepth * 3.5);
        const keepLat = Math.exp(-grip * dt);
        const boost = (1.0 - keepLat) * Math.hypot(latX, latZ) * (state.brake > 0.2 ? 0.06 : 0.46);

        let newPar = Math.max(2.0, vPar + boost);
        const powderDrag = (0.015 + state.powderDepth * 0.055 + state.carveAbs * 0.025) * stats.dragMult + state.brake * 2.0;
        const aeroDrag = state.tuck ? 0.0022 : 0.0052;
        newPar *= Math.exp(-powderDrag * dt);
        newPar -= aeroDrag * newPar * newPar * dt;
        if (state.tuck) newPar += 5.4 * stats.tuckMult * dt;
        const maxSpd = ((AlpineTerrain.getMap && AlpineTerrain.getMap().maxSpeed) || 40.0) * stats.speedMult;
        newPar = AlpineMath.clamp(newPar, 2.0, maxSpd);

        state.vx = dfx * newPar + latX * keepLat;
        state.vy = dfy * newPar + latY * keepLat;
        state.vz = dfz * newPar + latZ * keepLat;

        // Powder Sink Spring-Damper:
        // Skis plane higher at high speed, sink deeper on low speed, hard carves, braking, and landings!
        const planeLift = AlpineMath.clamp((state.speedKmh - 20) / 95, 0, 1) * 0.35;
        const targetSink = state.powderDepth * (0.48 - planeLift + 0.34 * state.carveAbs + 0.42 * state.brake + 0.35 * state.compression);
        const springF = (targetSink - state.snowSink) * 52.0 - state.snowSinkVel * 11.0;
        state.snowSinkVel += springF * dt;
        state.snowSink = AlpineMath.clamp(state.snowSink + state.snowSinkVel * dt, 0.0, state.powderDepth * 1.15);
        state.compression = AlpineMath.damp(state.compression, 0, 8, dt);
        const tgtFakie = state.fakie ? Math.PI : 0;
        state.fakieAngle = AlpineMath.wrapAngle(state.fakieAngle + AlpineMath.wrapAngle(tgtFakie - state.fakieAngle) * (1 - Math.exp(-10 * dt)));
      } else {
        state.vy -= GRAVITY * stats.airGrav * dt;
        state.vx *= Math.exp(-0.04 * dt);
        state.vz *= Math.exp(-0.04 * dt);
        state.airTime += dt;
        state.snowSink = AlpineMath.damp(state.snowSink, 0, 10, dt);

        if (input.recover) {
          const recK = 1 - Math.exp(-18 * dt);
          const targetSpin = Math.round((state.airSpin - state.fakieAngle) / (Math.PI * 2)) * Math.PI * 2 + state.fakieAngle;
          state.airSpin -= AlpineMath.wrapAngle(state.airSpin - targetSpin) * recK;
          state.airFlip -= AlpineMath.wrapAngle(state.airFlip) * recK;
          state.carveTilt = AlpineMath.damp(state.carveTilt, 0, 18, dt);
          state.grabType = 0;
          state.grabAnimTime = 0;
          state._grabHoldMin = 0;
          state._lastGrabType = 0;
        } else {
          state.airSpin += state.steer * 5.2 * stats.airRot * dt;
          const flipIn = (input.down ? 1 : 0) - (input.up ? 1 : 0) + (input.axisY || 0);
          state.airFlip += flipIn * 4.8 * stats.airRot * dt;

          let reqType = 0;
          if (input.trickKey >= 1 && input.trickKey <= 6) {
            reqType = input.trickKey;
          } else if (input.grab) {
            if (input.up) reqType = 2;
            else if (input.down) reqType = 3;
            else if (input.left || input.right) reqType = 4;
            else reqType = 1;
          } else if (input.tweak) {
            reqType = 5;
          }

          if (reqType > 0) {
            if (reqType !== state._lastGrabType) {
              const v = state._trickCycles[reqType - 1] % 4;
              state._trickCycles[reqType - 1] = (v + 1) % 4;
              state.grabType = reqType;
              state.grabVariant = v;
              state.grabAnimTime = 0;
              state._grabHoldMin = 0.44;
              state._lastGrabType = reqType;
            } else {
              state._grabHoldMin = Math.max(state._grabHoldMin, 0.14);
            }
          } else if (state._grabHoldMin > 0 && state.grabType > 0) {
            state._grabHoldMin = Math.max(0, state._grabHoldMin - dt);
            if (state._grabHoldMin <= 0) {
              state.grabType = 0;
              state._lastGrabType = 0;
              state.grabAnimTime = 0;
            }
          } else {
            state.grabType = 0;
            state._lastGrabType = 0;
            state.grabAnimTime = 0;
          }

          if (state.grabType > 0) {
            state.grabAnimTime += dt;
            state.grabTime += dt;
            const gName = TRICK_NAMES[state.grabType - 1][state.grabVariant % 4];
            if (gName && state._grabs.indexOf(gName) === -1) state._grabs.push(gName);
          }
        }
      }

      if (state.grounded && state.comboTimer > 0) {
        state.comboTimer = Math.max(0, state.comboTimer - dt);
        if (state.comboTimer <= 0) state.comboCount = 0;
      }

      // Integrate position
      state.x += state.vx * dt;
      state.y += state.vy * dt;
      state.z += state.vz * dt;

      // Gentle valley boundary curve (disabled in Libre 360° open mountain!)
      if (!(AlpineTerrain.getMap && AlpineTerrain.getMap().openMountain)) {
      const cx = AlpineTerrain.centerX(state.z);
      const off = state.x - cx;
      if (Math.abs(off) > 125) {
        const push = off > 0 ? -1 : 1;
        state.vx += push * 22 * dt;
        state.theta = AlpineMath.damp(state.theta, push * 0.32, 3.2, dt);
      }

      }

      // Accrochage sur les rails du Snowpark (en saut ou à l'entrée du rail)
      if (!state.grinding && state.grindCooldown <= 0 && state.vy < 4.5 && AlpineTerrain.getMap().rails) {
        const rCells = AlpineTerrain.gatherCells(state.x, state.z, 26);
        outerRail:
        for (let c = 0; c < rCells.length; c++) {
          const segs = rCells[c].railSegs;
          if (!segs || !segs.length) continue;
          for (let i = 0; i < segs.length; i++) {
            const rl = segs[i];
            const denom = rl.dx * rl.dx + rl.dz * rl.dz;
            const t = ((state.x - rl.x0) * rl.dx + (state.z - rl.z0) * rl.dz) / denom;
            if (t < -0.03 || t > 0.96) continue;
            const px = rl.x0 + rl.dx * t;
            const py = rl.y0 + rl.dy * t;
            const pz = rl.z0 + rl.dz * t;
            const latDist = Math.hypot(state.x - px, state.z - pz);
            if (latDist < 1.15 && state.y >= py - 0.55 && state.y <= py + 0.95) {
              state.grinding = true;
              state._rail = rl;
              state.grindTime = 0;
              state.grindYaw = (state.steer >= 0 ? 1 : -1) * 1.38; // posture de slide à 80°
              state.x = px; state.y = py; state.z = pz;
              state.grounded = true;
              state.airTime = 0; state.airSpin = 0; state.airFlip = 0; state.grabType = 0; state.grabVariant = 0; state.grabAnimTime = 0; state.grabTime = 0; state._grabHoldMin = 0; state._lastGrabType = 0; state._grabs.length = 0;
              if (callbacks.onRail) callbacks.onRail();
              break outerRail;
            }
          }
        }
      }

      const ns = AlpineTerrain.getSample(state.x, state.z);
      const clearance = state.y - ns.height;

      if (state.grounded) {
        const velDotN = state.vx * ns.nx + state.vy * ns.ny + state.vz * ns.nz;
        if (clearance > 0.56 && (velDotN > 2.2 || state.vy > -1.0)) {
          state.grounded = false;
          state.airTime = 0;
          state.airSpin = 0;
          state.airFlip = 0;
          state.grabType = 0;
          state.grabVariant = 0;
          state.grabAnimTime = 0;
          state.grabTime = 0;
          state._grabHoldMin = 0;
          state._lastGrabType = 0;
          state._grabs.length = 0;
          if (callbacks.onJump) callbacks.onJump();
        } else {
          state.y = ns.height;
          if (velDotN < 0) {
            state.vx -= velDotN * ns.nx;
            state.vy -= velDotN * ns.ny;
            state.vz -= velDotN * ns.nz;
          }
        }
      } else if (state.y <= ns.height + 0.04 && state.vy < 4.0) {
        const impactRel = Math.max(0, -(state.vx * ns.nx + state.vy * ns.ny + state.vz * ns.nz));
        state.y = ns.height;
        state.grounded = true;

        const flipErr = Math.abs(AlpineMath.wrapAngle(state.airFlip));
        const nearestHalf = Math.round(state.airSpin / Math.PI) * Math.PI;
        const isOpenL = AlpineTerrain.getMap && AlpineTerrain.getMap().openMountain;
        state.theta = isOpenL ? AlpineMath.wrapAngle(state.theta + AlpineMath.wrapAngle(state.airSpin - nearestHalf) * 0.22) : AlpineMath.clamp(state.theta + AlpineMath.wrapAngle(state.airSpin - nearestHalf) * 0.22, -1.42, 1.42);
        const landedYaw = AlpineMath.wrapAngle(state.fakieAngle - state.airSpin);
        state.fakieAngle = landedYaw;
        const wasFakie = state.fakie;
        state.fakie = Math.abs(landedYaw) > Math.PI * 0.5;

        const vDotN = state.vx * ns.nx + state.vy * ns.ny + state.vz * ns.nz;
        if (vDotN < 0) {
          state.vx -= vDotN * ns.nx;
          state.vy -= vDotN * ns.ny;
          state.vz -= vDotN * ns.nz;
        }

        // Powder cushions the landing dynamically
        state.compression = AlpineMath.clamp(impactRel / 14, 0.25, 1.0);
        state.snowSink = Math.min(ns.powderDepth * 1.15, state.snowSink + impactRel * 0.018);
        if (callbacks.onLand) callbacks.onLand(impactRel);

        if (flipErr > 1.05 && state.airTime > 0.45) {
          state.tumbling = 1.05;
          state.comboCount = 0;
          state.comboTimer = 0;
        } else if (state.airTime > 0.32) {
          const halfSpins = Math.floor((Math.abs(state.airSpin) + 0.75) / Math.PI);
          const flips = Math.floor((Math.abs(state.airFlip) + 0.9) / (Math.PI * 2));
          const parts = [];
          let pts = 0;
          const deg = halfSpins * 180;
          if (flips >= 1 && halfSpins >= 2) {
            const styleName = state.airFlip < 0 ? (halfSpins % 2 === 1 ? 'Rodeo' : 'Cork') : 'Misty';
            pts += flips * 420 + halfSpins * 130;
            parts.push(`${styleName} ${deg}°` + (flips > 1 ? ` x${flips}` : ''));
          } else {
            if (halfSpins >= 1) {
              pts += halfSpins === 1 ? 90 : halfSpins * 120;
              parts.push(`${deg}°` + (state.fakie && !wasFakie ? ' Switch' : ''));
            }
            if (flips >= 1) {
              pts += flips * 360;
              parts.push((state.airFlip < 0 ? 'Backflip' : 'Frontflip') + (flips > 1 ? ` x${flips}` : ''));
            }
          }
          if (state.grabTime >= 0.16 && state._grabs.length > 0) {
            pts += state._grabs.length * 160 + Math.round(state.grabTime * 140);
            for (let g = 0; g < state._grabs.length; g++) parts.push(state._grabs[g]);
          }
          if (state.airTime >= 1.15) {
            pts += Math.round(state.airTime * 95);
            if (!parts.length) parts.push('Big Air');
          }
          if (pts > 0) awardTrick(parts.join(' + '), pts);
        }

        state.airTime = 0;
        state.airSpin = 0;
        state.airFlip = 0;
        state.grabType = 0;
        state.grabVariant = 0;
        state.grabAnimTime = 0;
        state.grabTime = 0;
        state._grabHoldMin = 0;
        state._lastGrabType = 0;
        state._grabs.length = 0;
      }

      state.speed = Math.hypot(state.vx, state.vy, state.vz);
      state.speedKmh = state.speed * 3.6;

      // Collisions with trees / boulders / chalets (soft recovery tumble)
      const nearbyCells = AlpineTerrain.gatherCells(state.x, state.z, 26);
      for (let c = 0; c < nearbyCells.length; c++) {
        const cols = nearbyCells[c].colliders;
        for (let i = 0; i < cols.length; i++) {
          const obj = cols[i];
          const dx = state.x - obj.x;
          const dz = state.z - obj.z;
          const distSq = dx * dx + dz * dz;
          const hitR = obj.r + 0.40;
          if (distSq < hitR * hitR && state.y < obj.y + obj.h && state.y + 1.5 > obj.y) {
            if (state.speedKmh > 28) {
              state.tumbling = 1.1;
              state.vx *= 0.35;
              state.vz *= 0.35;
              if (callbacks.onLand) callbacks.onLand(14);
              return;
            } else {
              const d = Math.sqrt(distSq) || 0.1;
              state.x = obj.x + (dx / d) * (hitR + 0.12);
              state.z = obj.z + (dz / d) * (hitR + 0.12);
              state.vx *= 0.45;
              state.vz *= 0.45;
            }
          }
        }
      }
    }

    function getSkierWorldBasis(outMat) { return basisFromState(state, outMat); }

    return {
      state,
      reset,
      step,
      getSkierWorldBasis
    };
  }

  return { createEngine, basisFromState, TRICK_NAMES };
})();
