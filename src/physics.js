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

    // Sink physical root into deformed snow trough (-state.snowSink * 0.38)
    const py = state.y - state.snowSink * 0.32;
    AlpineMath.mat4FromBasis(outMat, rx, ry, rz, ux, uy, uz, fx, fy, fz, state.x, py, state.z);
    if (!state.grounded) {
      if (state.airSpin !== 0) AlpineMath.mat4RotateY(outMat, outMat, -state.airSpin);
      if (state.airFlip !== 0) AlpineMath.mat4RotateX(outMat, outMat, state.airFlip);
    }
    return outMat;
  }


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

      // Airborne rotation
      airTime: 0,
      airSpin: 0,
      airFlip: 0,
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
            state.score += pts;
            if (callbacks.onTrick) callbacks.onTrick('Rail Slide', pts);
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
          state.airTime = 0; state.airSpin = 0; state.airFlip = 0;
          if (state.grindTime > 0.22) {
            const pts = Math.round(160 + state.grindTime * 260);
            state.score += pts;
            if (callbacks.onTrick) callbacks.onTrick('Rail Slide', pts);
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

        state.airSpin += state.steer * 5.2 * stats.airRot * dt;
        const flipIn = (input.down ? 1 : 0) - (input.up ? 1 : 0) + (input.axisY || 0);
        state.airFlip += flipIn * 4.8 * stats.airRot * dt;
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
              state.airTime = 0; state.airSpin = 0; state.airFlip = 0;
              if (callbacks.onRail) callbacks.onRail();
              break outerRail;
            }
          }
        }
      }

      // Murs & plafond solides des tunnels Black Hole (corridor + Libre, impossible de passer à travers dedans OU dehors!)
      const tun = AlpineTerrain.getTunnelInfo && AlpineTerrain.getTunnelInfo(state.x, state.z);
      if (tun && tun.active) {
        const absLat = Math.abs(tun.latOff);
        if (!state._inTunnel && absLat < 6.0) state._inTunnel = true;
        if (state._inTunnel) {
          const maxOff = 5.05; // Bord intérieur avant les bourrelets de neige et la paroi béton
          if (absLat > maxOff) {
            const sign = Math.sign(tun.latOff) || 1;
            const excess = absLat - maxOff;
            state.x -= tun.rightX * sign * excess;
            state.z -= tun.rightZ * sign * excess;
            // Supprimer la composante de vitesse qui rentre dans le mur + redresser le skieur le long du tunnel
            const vOut = (state.vx * tun.rightX + state.vz * tun.rightZ) * sign;
            if (vOut > 0) {
              state.vx -= tun.rightX * sign * (vOut * 1.15);
              state.vz -= tun.rightZ * sign * (vOut * 1.15);
            }
            const tunYaw = Math.atan2(tun.fwdX, -tun.fwdZ);
            state.theta = AlpineMath.wrapAngle(state.theta + AlpineMath.wrapAngle(tunYaw - state.theta) * Math.min(1, dt * 10));
          }
          const ceilY = AlpineTerrain.getBaseHeight(state.x, state.z, 0) + 5.15;
          if (state.y > ceilY) {
            state.y = ceilY;
            if (state.vy > 0) state.vy = -1.2;
          }
        } else if (absLat < 9.2) {
          // Empêche aussi de traverser les murs extérieurs en pierre depuis le hors-piste
          const sign = Math.sign(tun.latOff) || 1;
          const push = 9.2 - absLat;
          state.x += tun.rightX * sign * push;
          state.z += tun.rightZ * sign * push;
          const vIn = -(state.vx * tun.rightX + state.vz * tun.rightZ) * sign;
          if (vIn > 0) {
            state.vx += tun.rightX * sign * (vIn * 1.2);
            state.vz += tun.rightZ * sign * (vIn * 1.2);
          }
        }
      } else {
        state._inTunnel = false;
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
        } else if (state.airTime > 0.35) {
          const halfSpins = Math.floor((Math.abs(state.airSpin) + 0.75) / Math.PI);
          const flips = Math.floor((Math.abs(state.airFlip) + 0.9) / (Math.PI * 2));
          const parts = [];
          let pts = 0;
          if (halfSpins >= 1) {
            const deg = halfSpins * 180;
            pts += halfSpins === 1 ? 80 : halfSpins * 110;
            parts.push(`${deg}°` + (state.fakie && !wasFakie ? " Switch" : ""));
          }
          if (flips >= 1) {
            pts += flips * 350;
            parts.push((state.airFlip < 0 ? 'Backflip' : 'Frontflip') + (flips > 1 ? ` x${flips}` : ''));
          }
          if (state.airTime >= 1.15) {
            const airPts = Math.round(state.airTime * 90);
            pts += airPts;
            if (!parts.length) parts.push('Big Air');
          }
          if (pts > 0) {
            state.score += pts;
            if (callbacks.onTrick) callbacks.onTrick(parts.join(' + '), pts);
          }
        }

        state.airTime = 0;
        state.airSpin = 0;
        state.airFlip = 0;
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

  return { createEngine, basisFromState };
})();
