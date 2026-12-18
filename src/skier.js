/* src/skier.js — Detailed articulated freeride skier with rich 3D skins, skis, bindings, boots & expressive animations */
const AlpineSkier = (() => {
  // Stride 9: x, y, z, nx, ny, nz, tr, tg, tb (per-vertex tint for rich multi-tone 3D skins)
  const W = [1, 1, 1];

  // ===== 6-KEYFRAME CATMULL-ROM MULTI-VARIANT ANIMATION ENGINE (56 CLIPS) =====
  // 28 channels: pelvis pos/rot, torso, head, legs, skis, arms, forearms, poles
  const CH_NAMES = [
    'py', 'rx', 'ry', 'rz',
    'tx', 'ty', 'tz',
    'hx', 'hy',
    'ltx', 'lty', 'ltz',
    'rtx', 'rty', 'rtz',
    'lsx', 'rsx',
    'lskp', 'rskp', 'lsky', 'rsky',
    'lax', 'laz', 'rax', 'raz',
    'lf', 'rf', 'pol'
  ];
  const ANIM_CH = CH_NAMES.length;
  const CH = {};
  for (let i = 0; i < ANIM_CH; i++) CH[CH_NAMES[i]] = i;

  function compileClip(kfs) {
    const n = kfs.length;
    const buf = new Float32Array(n * ANIM_CH);
    for (let k = 0; k < n; k++) {
      const kf = kfs[k];
      const base = k * ANIM_CH;
      for (let c = 0; c < ANIM_CH; c++) {
        const v = kf[CH_NAMES[c]];
        buf[base + c] = v !== undefined ? v : 0;
      }
    }
    return buf;
  }

  // Evaluate 6-keyframe clip at normalized phase t in [0..1] using Catmull-Rom cubic interpolation
  function evalClip(clip, t, out, scale = 1.0, mirror = 1) {
    const nFrames = (clip.length / ANIM_CH) | 0;
    const u = AlpineMath.clamp(t, 0, 1) * (nFrames - 1);
    const i1 = Math.min(nFrames - 2, Math.max(0, Math.floor(u)));
    const f = u - i1;
    const f2 = f * f;
    const f3 = f2 * f;
    const i0 = Math.max(0, i1 - 1);
    const i2 = Math.min(nFrames - 1, i1 + 1);
    const i3 = Math.min(nFrames - 1, i1 + 2);
    const b0 = i0 * ANIM_CH, b1 = i1 * ANIM_CH, b2 = i2 * ANIM_CH, b3 = i3 * ANIM_CH;

    for (let c = 0; c < ANIM_CH; c++) {
      const p0 = clip[b0 + c], p1 = clip[b1 + c], p2 = clip[b2 + c], p3 = clip[b3 + c];
      const val = 0.5 * (
        (2.0 * p1) +
        (-p0 + p2) * f +
        (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2 +
        (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * f3
      );
      out[c] = val * scale;
    }

    if (mirror < 0) {
      const sw = (a, b) => { const tmp = out[a]; out[a] = out[b]; out[b] = tmp; };
      out[CH.ry] = -out[CH.ry];
      out[CH.rz] = -out[CH.rz];
      out[CH.ty] = -out[CH.ty];
      out[CH.tz] = -out[CH.tz];
      out[CH.hy] = -out[CH.hy];
      sw(CH.ltx, CH.rtx);
      sw(CH.lty, CH.rty); out[CH.lty] = -out[CH.lty]; out[CH.rty] = -out[CH.rty];
      sw(CH.ltz, CH.rtz); out[CH.ltz] = -out[CH.ltz]; out[CH.rtz] = -out[CH.rtz];
      sw(CH.lsx, CH.rsx);
      sw(CH.lskp, CH.rskp);
      sw(CH.lsky, CH.rsky); out[CH.lsky] = -out[CH.lsky]; out[CH.rsky] = -out[CH.rsky];
      sw(CH.lax, CH.rax);
      sw(CH.laz, CH.raz); out[CH.laz] = -out[CH.laz]; out[CH.raz] = -out[CH.raz];
      sw(CH.lf, CH.rf);
    }
    return out;
  }

  // Helper to ensure every clip has exactly 6 expressive phases (anticipation -> push -> apex -> hold -> tweak -> recovery)
  const JUMP_CLIPS = [
    // 0: Classic Pop & Tuck
    compileClip([
      { py: -0.05, tx: -0.18, ltx: 0.30, rtx: 0.30, lsx: -0.45, rsx: -0.45, lax: -0.25, rax: -0.25, laz: -0.12, raz: 0.12, lf: 0.3, rf: 0.3, pol: 0.1 },
      { py:  0.08, tx:  0.08, ltx: -0.18, rtx: -0.18, lsx: 0.10, rsx: 0.10, lax: 0.72, rax: 0.72, laz: -0.28, raz: 0.28, lf: 0.2, rf: 0.2, pol: -0.2 },
      { py:  0.06, tx: -0.20, ltx: 0.62, rtx: 0.56, lsx: -0.95, rsx: -0.88, lax: 0.42, rax: 0.35, laz: -0.62, raz: 0.58, lf: 0.5, rf: 0.4, pol: 0.2 },
      { py:  0.02, tx: -0.26, ltx: 0.72, rtx: 0.68, lsx: -1.12, rsx: -1.04, lax: 0.55, rax: 0.48, laz: -0.78, raz: 0.72, lf: 0.6, rf: 0.5, pol: 0.3 },
      { py:  0.01, tx: -0.14, ltx: 0.42, rtx: 0.44, lsx: -0.68, rsx: -0.70, lax: 0.32, rax: 0.32, laz: -0.55, raz: 0.55, lf: 0.3, rf: 0.3, pol: 0.1 },
      { py:  0.00, tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.32, rsx: -0.32, lax: 0.12, rax: 0.12, laz: -0.25, raz: 0.25, lf: 0.1, rf: 0.1, pol: 0.0 }
    ]),
    // 1: Scissor Kick Pop
    compileClip([
      { py: -0.06, tx: -0.22, ltx: 0.36, rtx: 0.28, lsx: -0.52, rsx: -0.44, lax: -0.30, rax: -0.20, laz: -0.20, raz: 0.20, lf: 0.3, rf: 0.3 },
      { py:  0.09, tx:  0.05, ltx: -0.14, rtx: 0.18, lsx: 0.06, rsx: -0.35, lax: 0.85, rax: -0.15, laz: -0.42, raz: 0.48, lf: 0.2, rf: 0.1 },
      { py:  0.06, tx: -0.12, ltx: 0.74, rtx: -0.18, lsx: -0.92, rsx: -0.25, lax: 0.32, rax: 0.78, laz: -0.78, raz: 0.52, lf: 0.5, rf: 0.2, lskp: 0.18, rskp: -0.16 },
      { py:  0.04, tx: -0.14, ltx: -0.16, rtx: 0.72, lsx: -0.26, rsx: -0.95, lax: 0.74, rax: 0.28, laz: -0.52, raz: 0.76, lf: 0.2, rf: 0.5, lskp: -0.16, rskp: 0.18 },
      { py:  0.02, tx: -0.16, ltx: 0.44, rtx: 0.42, lsx: -0.68, rsx: -0.64, lax: 0.34, rax: 0.30, laz: -0.62, raz: 0.62, lf: 0.3, rf: 0.3 },
      { py:  0.00, tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.08, rax: 0.08, laz: -0.22, raz: 0.22, lf: 0.1, rf: 0.1 }
    ]),
    // 2: Mid-Air Shifty Whip
    compileClip([
      { py: -0.04, tx: -0.16, ty: -0.18, ltx: 0.26, rtx: 0.26, lsx: -0.44, rsx: -0.44, lax: -0.18, rax: -0.18, laz: -0.18, raz: 0.18 },
      { py:  0.08, ry:  0.22, tx:  0.02, ty: -0.34, ltx: 0.12, rtx: 0.10, lsx: -0.24, rsx: -0.20, lax: 0.65, rax: 0.42, laz: -0.55, raz: 0.68 },
      { py:  0.06, ry:  0.48, rz: -0.16, tx: -0.18, ty: -0.58, ltx: 0.58, rtx: 0.50, lsx: -0.92, rsx: -0.78, lax: 0.25, rax: 0.68, laz: -0.88, raz: 0.62, lskp: 0.12, rskp: 0.12 },
      { py:  0.04, ry:  0.54, rz: -0.18, tx: -0.22, ty: -0.62, ltx: 0.66, rtx: 0.58, lsx: -1.04, rsx: -0.92, lax: 0.20, rax: 0.62, laz: -0.94, raz: 0.66 },
      { py:  0.01, ry:  0.14, tx: -0.10, ty: -0.18, ltx: 0.34, rtx: 0.34, lsx: -0.56, rsx: -0.56, lax: 0.18, rax: 0.22, laz: -0.48, raz: 0.48 },
      { py:  0.00, ry:  0.00, tx: -0.02, ty:  0.00, ltx: 0.12, rtx: 0.12, lsx: -0.22, rsx: -0.22, lax: 0.05, rax: 0.05, laz: -0.18, raz: 0.18 }
    ]),
    // 3: Heel-Tuck Swagger
    compileClip([
      { py: -0.05, tx: -0.24, ltx: 0.34, rtx: 0.34, lsx: -0.56, rsx: -0.56, lax: -0.22, rax: -0.22 },
      { py:  0.07, rz:  0.14, tx:  0.06, ltx: 0.04, rtx: 0.22, lsx: -0.30, rsx: -0.55, lax: 0.58, rax: 0.40, laz: -0.48, raz: 0.72 },
      { py:  0.06, rz:  0.22, tx: -0.10, ty: 0.24, ltx: 0.22, rtx: 0.34, lsx: -1.32, rsx: -1.24, lax: -0.15, rax: 0.34, laz: -1.10, raz: 0.88, lskp: -0.22, rskp: -0.18 },
      { py:  0.04, rz:  0.18, tx: -0.14, ty: 0.18, ltx: 0.28, rtx: 0.36, lsx: -1.40, rsx: -1.30, lax: -0.20, rax: 0.38, laz: -1.18, raz: 0.94 },
      { py:  0.01, rz:  0.06, tx: -0.12, ltx: 0.32, rtx: 0.32, lsx: -0.56, rsx: -0.56, lax: 0.16, rax: 0.20, laz: -0.46, raz: 0.46 },
      { py:  0.00, rz:  0.00, tx: -0.04, ltx: 0.14, rtx: 0.14, lsx: -0.24, rsx: -0.24, lax: 0.06, rax: 0.06, laz: -0.20, raz: 0.20 }
    ])
  ];

  const LAND_CLIPS = [
    // 0: Deep Powder Absorb
    compileClip([
      { py: -0.04, tx: -0.12, ltx: 0.18, rtx: 0.18, lsx: -0.32, rsx: -0.32, lax: 0.28, rax: 0.28, laz: -0.42, raz: 0.42 },
      { py: -0.14, tx: -0.36, ltx: 0.72, rtx: 0.72, lsx: -1.18, rsx: -1.18, lax: 0.65, rax: 0.65, laz: -0.68, raz: 0.68, lf: 0.55, rf: 0.55 },
      { py: -0.11, tx: -0.28, ltx: 0.58, rtx: 0.58, lsx: -0.96, rsx: -0.96, lax: 0.52, rax: 0.52, laz: -0.58, raz: 0.58, lf: 0.42, rf: 0.42 },
      { py: -0.06, tx: -0.18, ltx: 0.34, rtx: 0.34, lsx: -0.58, rsx: -0.58, lax: 0.30, rax: 0.30, laz: -0.36, raz: 0.36, lf: 0.25, rf: 0.25 },
      { py: -0.02, tx: -0.08, ltx: 0.14, rtx: 0.14, lsx: -0.24, rsx: -0.24, lax: 0.12, rax: 0.12, laz: -0.16, raz: 0.16, lf: 0.10, rf: 0.10 },
      { py:  0.00 }
    ]),
    // 1: Stomp & Victory Pump
    compileClip([
      { py: -0.05, tx: -0.18, ltx: 0.28, rtx: 0.28, lsx: -0.46, rsx: -0.46, lax: 0.12, rax: 0.12, laz: -0.45, raz: 0.45 },
      { py: -0.13, tx: -0.32, ltx: 0.64, rtx: 0.64, lsx: -1.06, rsx: -1.06, lax: 0.35, rax: 0.35, laz: -0.82, raz: 0.82, lf: 0.45, rf: 0.45 },
      { py:  0.02, tx:  0.06, ltx: 0.14, rtx: 0.14, lsx: -0.26, rsx: -0.26, lax: -0.35, rax: -0.35, laz: -1.35, raz: 1.35, lf: 0.12, rf: 0.12 },
      { py:  0.03, tx:  0.08, ltx: 0.08, rtx: 0.08, lsx: -0.16, rsx: -0.16, lax: -0.42, rax: -0.42, laz: -1.48, raz: 1.48, lf: 0.22, rf: 0.22 },
      { py: -0.02, tx: -0.06, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.05, rax: 0.05, laz: -0.52, raz: 0.52, lf: 0.15, rf: 0.15 },
      { py:  0.00 }
    ]),
    // 2: Carve-Out Save
    compileClip([
      { py: -0.04, rz:  0.14, tx: -0.14, ty: -0.18, ltx: 0.24, rtx: 0.28, lsx: -0.42, rsx: -0.46, lax: 0.40, rax: 0.10, laz: -0.68, raz: 0.42 },
      { py: -0.12, rz:  0.22, tx: -0.28, ty: -0.28, ltx: 0.54, rtx: 0.62, lsx: -0.92, rsx: -1.04, lax: 0.52, rax: -0.12, laz: -0.92, raz: 0.58 },
      { py: -0.08, rz: -0.10, tx: -0.18, ty:  0.16, ltx: 0.36, rtx: 0.32, lsx: -0.64, rsx: -0.58, lax: 0.16, rax: 0.42, laz: -0.44, raz: 0.72 },
      { py: -0.04, rz: -0.06, tx: -0.10, ty:  0.10, ltx: 0.22, rtx: 0.20, lsx: -0.40, rsx: -0.36, lax: 0.12, rax: 0.24, laz: -0.28, raz: 0.42 },
      { py: -0.01, rz: -0.02, tx: -0.04, ty:  0.04, ltx: 0.08, rtx: 0.08, lsx: -0.16, rsx: -0.16, lax: 0.04, rax: 0.08, laz: -0.12, raz: 0.18 },
      { py:  0.00 }
    ]),
    // 3: Telemark Recovery
    compileClip([
      { py: -0.05, tx: -0.16, ltx: 0.34, rtx: 0.06, lsx: -0.52, rsx: -0.26, lax: 0.24, rax: -0.16, laz: -0.55, raz: 0.48 },
      { py: -0.14, tx: -0.24, ltx: 0.82, rtx: -0.22, lsx: -1.16, rsx: -0.68, lax: 0.56, rax: -0.32, laz: -0.82, raz: 0.62, lf: 0.4, rf: 0.25 },
      { py: -0.10, tx: -0.16, ltx: 0.58, rtx: -0.08, lsx: -0.88, rsx: -0.48, lax: 0.40, rax: -0.18, laz: -0.64, raz: 0.48 },
      { py: -0.05, tx: -0.10, ltx: 0.30, rtx: 0.08, lsx: -0.48, rsx: -0.28, lax: 0.20, rax: 0.04, laz: -0.34, raz: 0.28 },
      { py: -0.02, tx: -0.04, ltx: 0.12, rtx: 0.08, lsx: -0.22, rsx: -0.18, lax: 0.08, rax: 0.04, laz: -0.14, raz: 0.14 },
      { py:  0.00 }
    ])
  ];

  // Carve clips authored for RIGHT carve (mirrored automatically when carving LEFT!)
  const CARVE_CLIPS = [
    // 0: Race Slalom Pole-Plant
    compileClip([
      { rz: -0.10, tx: -0.08, ty: -0.12, ltx: 0.08, rtx: 0.12, lsx: -0.14, rsx: -0.20, lax: 0.10, rax: 0.35, laz: -0.15, raz: 0.28, pol: -0.22 },
      { rz: -0.24, tx: -0.14, ty: -0.22, ltx: 0.18, rtx: 0.26, lsx: -0.30, rsx: -0.42, lax: -0.10, rax: 0.62, laz: -0.24, raz: 0.38, lf: 0.20, rf: 0.35, pol: -0.40 },
      { rz: -0.28, tx: -0.16, ty: -0.26, ltx: 0.24, rtx: 0.34, lsx: -0.40, rsx: -0.54, lax: -0.16, rax: 0.42, laz: -0.32, raz: 0.46, lf: 0.25, rf: 0.22, pol: -0.35 },
      { rz: -0.22, tx: -0.12, ty: -0.18, ltx: 0.18, rtx: 0.26, lsx: -0.30, rsx: -0.42, lax: 0.04, rax: 0.20, laz: -0.24, raz: 0.36, lf: 0.14, rf: 0.15, pol: -0.20 },
      { rz: -0.14, tx: -0.08, ty: -0.10, ltx: 0.10, rtx: 0.16, lsx: -0.18, rsx: -0.26, lax: 0.12, rax: 0.08, laz: -0.18, raz: 0.22, pol: -0.10 },
      { rz: -0.08, tx: -0.06, ty: -0.06, ltx: 0.06, rtx: 0.08, lsx: -0.10, rsx: -0.14, lax: 0.08, rax: 0.08, laz: -0.12, raz: 0.16 }
    ]),
    // 1: Freeride Low Hand-Drag
    compileClip([
      { rz: -0.14, tx: -0.12, ty: -0.08, ltx: 0.16, rtx: 0.20, lsx: -0.28, rsx: -0.34, lax: 0.08, rax: 0.18, laz: -0.26, raz: 0.48 },
      { rz: -0.30, tx: -0.22, ty: -0.16, ltx: 0.34, rtx: 0.44, lsx: -0.58, rsx: -0.74, lax: -0.12, rax: 0.38, laz: -0.42, raz: 0.88, lf: 0.10, rf: -0.25 },
      { rz: -0.36, tx: -0.26, ty: -0.20, ltx: 0.42, rtx: 0.54, lsx: -0.70, rsx: -0.88, lax: -0.22, rax: 0.50, laz: -0.52, raz: 1.08, lf: 0.05, rf: -0.35 },
      { rz: -0.32, tx: -0.22, ty: -0.18, ltx: 0.36, rtx: 0.46, lsx: -0.60, rsx: -0.76, lax: -0.14, rax: 0.34, laz: -0.44, raz: 0.84, rf: -0.20 },
      { rz: -0.20, tx: -0.14, ty: -0.10, ltx: 0.20, rtx: 0.26, lsx: -0.36, rsx: -0.44, lax: 0.00, rax: 0.16, laz: -0.28, raz: 0.52 },
      { rz: -0.10, tx: -0.08, ty: -0.04, ltx: 0.10, rtx: 0.12, lsx: -0.18, rsx: -0.20, lax: 0.06, rax: 0.10, laz: -0.16, raz: 0.26 }
    ]),
    // 2: Dolphin Powder Bounce
    compileClip([
      { py: -0.03, rz: -0.12, tx: -0.14, ltx: 0.24, rtx: 0.24, lsx: -0.42, rsx: -0.42, lax: 0.18, rax: 0.18, laz: -0.22, raz: 0.22 },
      { py:  0.03, rz: -0.20, tx: -0.04, ltx: 0.04, rtx: 0.06, lsx: -0.10, rsx: -0.14, lax: -0.08, rax: 0.08, laz: -0.48, raz: 0.52 },
      { py: -0.06, rz: -0.26, tx: -0.24, ltx: 0.44, rtx: 0.46, lsx: -0.72, rsx: -0.76, lax: 0.32, rax: 0.38, laz: -0.58, raz: 0.62, lf: 0.35, rf: 0.35 },
      { py:  0.04, rz: -0.22, tx: -0.06, ltx: 0.08, rtx: 0.10, lsx: -0.16, rsx: -0.18, lax: -0.12, rax: 0.04, laz: -0.52, raz: 0.56 },
      { py: -0.05, rz: -0.16, tx: -0.20, ltx: 0.36, rtx: 0.36, lsx: -0.60, rsx: -0.60, lax: 0.26, rax: 0.28, laz: -0.42, raz: 0.46, lf: 0.25, rf: 0.25 },
      { py:  0.00, rz: -0.10, tx: -0.10, ltx: 0.18, rtx: 0.18, lsx: -0.32, rsx: -0.32, lax: 0.12, rax: 0.12, laz: -0.20, raz: 0.24 }
    ]),
    // 3: Aggressive Counter-Whip
    compileClip([
      { rz: -0.12, tx: -0.10, ty: -0.22, ltx: 0.14, rtx: 0.18, lsx: -0.26, rsx: -0.30, lax: 0.24, rax: -0.12, laz: -0.32, raz: 0.26 },
      { rz: -0.26, tx: -0.16, ty: -0.42, tz: 0.20, ltx: 0.28, rtx: 0.36, lsx: -0.46, rsx: -0.60, lax: 0.44, rax: -0.26, laz: -0.48, raz: 0.54, lskp: -0.04, rskp: 0.04 },
      { rz: -0.30, tx: -0.18, ty: -0.48, tz: 0.26, ltx: 0.32, rtx: 0.42, lsx: -0.54, rsx: -0.68, lax: 0.52, rax: -0.34, laz: -0.56, raz: 0.64 },
      { rz: -0.22, tx: -0.14, ty: -0.34, tz: 0.18, ltx: 0.24, rtx: 0.30, lsx: -0.42, rsx: -0.50, lax: 0.36, rax: -0.20, laz: -0.42, raz: 0.48 },
      { rz: -0.14, tx: -0.08, ty: -0.18, tz: 0.08, ltx: 0.14, rtx: 0.18, lsx: -0.24, rsx: -0.30, lax: 0.18, rax: -0.08, laz: -0.26, raz: 0.28 },
      { rz: -0.08, tx: -0.06, ty: -0.08, tz: 0.02, ltx: 0.08, rtx: 0.10, lsx: -0.14, rsx: -0.16, lax: 0.08, rax: 0.02, laz: -0.14, raz: 0.18 }
    ])
  ];

  const TUCK_CLIPS = [
    // 0: Olympic Downhill Egg
    compileClip([
      { tx: -0.20, ltx: 0.32, rtx: 0.32, lsx: -0.56, rsx: -0.56, lax: 0.42, rax: 0.42, laz: 0.14, raz: -0.14, lf: 0.32, rf: 0.32, pol: -1.10 },
      { tx: -0.32, ltx: 0.44, rtx: 0.44, lsx: -0.78, rsx: -0.78, lax: 0.56, rax: 0.56, laz: 0.18, raz: -0.18, lf: 0.42, rf: 0.42, pol: -1.25 },
      { tx: -0.30, ltx: 0.42, rtx: 0.42, lsx: -0.74, rsx: -0.74, lax: 0.52, rax: 0.52, laz: 0.16, raz: -0.16, lf: 0.38, rf: 0.38, pol: -1.22 },
      { tx: -0.34, ltx: 0.46, rtx: 0.46, lsx: -0.82, rsx: -0.82, lax: 0.58, rax: 0.58, laz: 0.18, raz: -0.18, lf: 0.44, rf: 0.44, pol: -1.28 },
      { tx: -0.28, ltx: 0.40, rtx: 0.40, lsx: -0.72, rsx: -0.72, lax: 0.50, rax: 0.50, laz: 0.16, raz: -0.16, lf: 0.36, rf: 0.36, pol: -1.20 },
      { tx: -0.20, ltx: 0.32, rtx: 0.32, lsx: -0.56, rsx: -0.56, lax: 0.42, rax: 0.42, laz: 0.14, raz: -0.14, lf: 0.32, rf: 0.32, pol: -1.10 }
    ]),
    // 1: Speed-Wave Pump
    compileClip([
      { py: -0.02, tx: -0.24, ltx: 0.34, rtx: 0.34, lsx: -0.60, rsx: -0.60, lax: 0.46, rax: 0.46, laz: 0.12, raz: -0.12, pol: -1.15 },
      { py:  0.04, tx: -0.12, ltx: 0.14, rtx: 0.14, lsx: -0.26, rsx: -0.26, lax: 0.28, rax: 0.28, laz: 0.08, raz: -0.08, pol: -0.95 },
      { py: -0.04, tx: -0.36, ltx: 0.54, rtx: 0.54, lsx: -0.94, rsx: -0.94, lax: 0.62, rax: 0.62, laz: 0.20, raz: -0.20, lf: 0.48, rf: 0.48, pol: -1.32 },
      { py:  0.03, tx: -0.16, ltx: 0.20, rtx: 0.20, lsx: -0.36, rsx: -0.36, lax: 0.32, rax: 0.32, laz: 0.10, raz: -0.10, pol: -1.02 },
      { py: -0.03, tx: -0.32, ltx: 0.48, rtx: 0.48, lsx: -0.84, rsx: -0.84, lax: 0.56, rax: 0.56, laz: 0.18, raz: -0.18, lf: 0.42, rf: 0.42, pol: -1.26 },
      { py: -0.02, tx: -0.24, ltx: 0.34, rtx: 0.34, lsx: -0.60, rsx: -0.60, lax: 0.46, rax: 0.46, laz: 0.12, raz: -0.12, pol: -1.15 }
    ]),
    // 2: Visor-Check Aero
    compileClip([
      { tx: -0.26, ltx: 0.38, rtx: 0.38, lsx: -0.68, rsx: -0.68, lax: 0.50, rax: 0.50, laz: 0.14, raz: -0.14, pol: -1.18 },
      { tx: -0.30, hy:  0.14, ltx: 0.42, rtx: 0.42, lsx: -0.74, rsx: -0.74, lax: 1.02, rax: 0.54, laz: 0.26, raz: -0.16, lf: 1.05, rf: 0.38, pol: -0.92 },
      { tx: -0.28, hy: -0.10, ltx: 0.40, rtx: 0.40, lsx: -0.70, rsx: -0.70, lax: 0.96, rax: 0.52, laz: 0.18, raz: -0.14, lf: 0.95, rf: 0.36, pol: -0.96 },
      { tx: -0.32, hy:  0.00, ltx: 0.46, rtx: 0.46, lsx: -0.82, rsx: -0.82, lax: 0.58, rax: 0.58, laz: 0.18, raz: -0.18, lf: 0.46, rf: 0.46, pol: -1.25 },
      { tx: -0.28, ltx: 0.40, rtx: 0.40, lsx: -0.72, rsx: -0.72, lax: 0.54, rax: 0.54, laz: 0.16, raz: -0.16, lf: 0.40, rf: 0.40, pol: -1.20 },
      { tx: -0.26, ltx: 0.38, rtx: 0.38, lsx: -0.68, rsx: -0.68, lax: 0.50, rax: 0.50, laz: 0.14, raz: -0.14, pol: -1.18 }
    ]),
    // 3: Power-Glider Crouch
    compileClip([
      { tx: -0.22, ty: -0.06, ltx: 0.36, rtx: 0.32, lsx: -0.62, rsx: -0.56, lax: 0.44, rax: 0.38, laz: -0.12, raz: 0.16, pol: -1.08 },
      { rz: -0.08, tx: -0.30, ty: -0.10, ltx: 0.44, rtx: 0.40, lsx: -0.76, rsx: -0.70, lax: 0.52, rax: 0.46, laz: -0.18, raz: 0.22, pol: -1.22 },
      { rz:  0.08, tx: -0.28, ty:  0.10, ltx: 0.40, rtx: 0.44, lsx: -0.70, rsx: -0.76, lax: 0.46, rax: 0.52, laz: -0.22, raz: 0.18, pol: -1.22 },
      { rz: -0.06, tx: -0.32, ty: -0.08, ltx: 0.46, rtx: 0.42, lsx: -0.80, rsx: -0.74, lax: 0.54, rax: 0.48, laz: -0.16, raz: 0.20, pol: -1.26 },
      { rz:  0.05, tx: -0.26, ty:  0.06, ltx: 0.38, rtx: 0.40, lsx: -0.68, rsx: -0.70, lax: 0.44, rax: 0.48, laz: -0.14, raz: 0.16, pol: -1.16 },
      { tx: -0.22, ty: -0.06, ltx: 0.36, rtx: 0.32, lsx: -0.62, rsx: -0.56, lax: 0.44, rax: 0.38, laz: -0.12, raz: 0.16, pol: -1.08 }
    ])
  ];

  const BRAKE_CLIPS = [
    // 0: Classic Hockey Stop
    compileClip([
      { tx:  0.08, ltx: 0.26, rtx: 0.26, lsx: -0.44, rsx: -0.44, lax: -0.10, rax: 0.10, laz: -0.48, raz: 0.48 },
      { rz:  0.14, tx: 0.18, ty: -0.26, ltx: 0.46, rtx: 0.42, lsx: -0.78, rsx: -0.70, lax: 0.28, rax: -0.18, laz: -0.84, raz: 0.68, lf: 0.3, rf: 0.2 },
      { rz:  0.20, tx: 0.22, ty: -0.34, ltx: 0.56, rtx: 0.52, lsx: -0.94, rsx: -0.86, lax: 0.36, rax: -0.26, laz: -0.96, raz: 0.78, lf: 0.35, rf: 0.25 },
      { rz:  0.16, tx: 0.16, ty: -0.28, ltx: 0.48, rtx: 0.46, lsx: -0.82, rsx: -0.78, lax: 0.24, rax: -0.18, laz: -0.82, raz: 0.68 },
      { rz:  0.12, tx: 0.12, ty: -0.20, ltx: 0.38, rtx: 0.38, lsx: -0.66, rsx: -0.66, lax: 0.16, rax: -0.10, laz: -0.68, raz: 0.58 },
      { rz:  0.08, tx: 0.08, ty: -0.16, ltx: 0.32, rtx: 0.32, lsx: -0.56, rsx: -0.56, lax: 0.10, rax: 0.00, laz: -0.56, raz: 0.50 }
    ]),
    // 1: Low Hand-Spray Slash
    compileClip([
      { tx: 0.06, ltx: 0.32, rtx: 0.32, lsx: -0.54, rsx: -0.54, lax: 0.20, rax: -0.10, laz: -0.58, raz: 0.58 },
      { py: -0.06, rz: 0.24, tx: -0.08, ty: -0.38, ltx: 0.68, rtx: 0.58, lsx: -1.14, rsx: -0.98, lax: 0.62, rax: -0.28, laz: -1.04, raz: 0.86, lf: -0.20, rf: 0.20 },
      { py: -0.08, rz: 0.28, tx: -0.12, ty: -0.44, ltx: 0.76, rtx: 0.64, lsx: -1.26, rsx: -1.08, lax: 0.74, rax: -0.36, laz: -1.16, raz: 0.94, lf: -0.28, rf: 0.24 },
      { py: -0.05, rz: 0.22, tx: -0.04, ty: -0.34, ltx: 0.62, rtx: 0.54, lsx: -1.04, rsx: -0.92, lax: 0.54, rax: -0.22, laz: -0.92, raz: 0.76 },
      { py: -0.02, rz: 0.14, tx:  0.04, ty: -0.24, ltx: 0.44, rtx: 0.40, lsx: -0.74, rsx: -0.68, lax: 0.30, rax: -0.08, laz: -0.66, raz: 0.56 },
      { py:  0.00, rz: 0.08, tx:  0.08, ty: -0.16, ltx: 0.32, rtx: 0.32, lsx: -0.56, rsx: -0.56, lax: 0.14, rax: 0.04, laz: -0.48, raz: 0.44 }
    ]),
    // 2: Double-Pole Power Dig
    compileClip([
      { tx: 0.12, ltx: 0.30, rtx: 0.30, lsx: -0.52, rsx: -0.52, lax: 0.44, rax: 0.44, laz: -0.34, raz: 0.34, pol: 0.35 },
      { tx: 0.22, ltx: 0.52, rtx: 0.52, lsx: -0.88, rsx: -0.88, lax: 0.68, rax: 0.68, laz: -0.42, raz: 0.42, lf: 0.48, rf: 0.48, pol: 0.55 },
      { tx: 0.18, ltx: 0.46, rtx: 0.46, lsx: -0.78, rsx: -0.78, lax: 0.36, rax: 0.36, laz: -0.38, raz: 0.38, lf: 0.28, rf: 0.28, pol: 0.42 },
      { tx: 0.24, ltx: 0.56, rtx: 0.56, lsx: -0.94, rsx: -0.94, lax: 0.64, rax: 0.64, laz: -0.46, raz: 0.46, lf: 0.46, rf: 0.46, pol: 0.52 },
      { tx: 0.16, ltx: 0.40, rtx: 0.40, lsx: -0.68, rsx: -0.68, lax: 0.38, rax: 0.38, laz: -0.34, raz: 0.34, pol: 0.30 },
      { tx: 0.12, ltx: 0.32, rtx: 0.32, lsx: -0.56, rsx: -0.56, lax: 0.26, rax: 0.26, laz: -0.30, raz: 0.30, pol: 0.18 }
    ]),
    // 3: Tail-Wash Whip
    compileClip([
      { rz: -0.10, ty: 0.14, tx: 0.10, ltx: 0.28, rtx: 0.30, lsx: -0.48, rsx: -0.52, lax: -0.14, rax: 0.22, laz: -0.58, raz: 0.58 },
      { rz:  0.18, ty: -0.30, tx: 0.16, ltx: 0.48, rtx: 0.44, lsx: -0.82, rsx: -0.76, lax: 0.34, rax: -0.22, laz: -0.88, raz: 0.72 },
      { rz: -0.18, ty: 0.30, tx: 0.16, ltx: 0.44, rtx: 0.48, lsx: -0.76, rsx: -0.82, lax: -0.22, rax: 0.34, laz: -0.72, raz: 0.88 },
      { rz:  0.14, ty: -0.24, tx: 0.14, ltx: 0.42, rtx: 0.38, lsx: -0.72, rsx: -0.66, lax: 0.26, rax: -0.14, laz: -0.76, raz: 0.66 },
      { rz: -0.12, ty: 0.18, tx: 0.12, ltx: 0.36, rtx: 0.38, lsx: -0.62, rsx: -0.66, lax: -0.12, rax: 0.22, laz: -0.62, raz: 0.72 },
      { rz:  0.04, ty: -0.06, tx: 0.08, ltx: 0.30, rtx: 0.30, lsx: -0.52, rsx: -0.52, lax: 0.08, rax: 0.08, laz: -0.48, raz: 0.48 }
    ])
  ];

  const GRIND_CLIPS = [
    // 0: 50-50 Tightrope Flow
    compileClip([
      { rz:  0.06, tx: -0.08, ltx: 0.18, rtx: 0.18, lsx: -0.32, rsx: -0.32, lax: 0.08, rax: 0.08, laz: -1.10, raz: 1.10, lf: -0.4, rf: -0.4 },
      { rz: -0.12, tx: -0.04, ltx: 0.24, rtx: 0.24, lsx: -0.42, rsx: -0.42, lax: 0.18, rax: -0.08, laz: -1.28, raz: 1.02, lf: -0.5, rf: -0.3 },
      { rz:  0.14, tx: -0.12, ltx: 0.26, rtx: 0.26, lsx: -0.46, rsx: -0.46, lax: -0.10, rax: 0.22, laz: -1.04, raz: 1.32, lf: -0.3, rf: -0.5 },
      { rz: -0.08, tx: -0.06, ltx: 0.20, rtx: 0.20, lsx: -0.36, rsx: -0.36, lax: 0.14, rax: -0.04, laz: -1.22, raz: 1.16, lf: -0.4, rf: -0.4 },
      { rz:  0.10, tx: -0.10, ltx: 0.22, rtx: 0.22, lsx: -0.40, rsx: -0.40, lax: -0.04, rax: 0.16, laz: -1.12, raz: 1.24, lf: -0.4, rf: -0.4 },
      { rz:  0.06, tx: -0.08, ltx: 0.18, rtx: 0.18, lsx: -0.32, rsx: -0.32, lax: 0.08, rax: 0.08, laz: -1.10, raz: 1.10, lf: -0.4, rf: -0.4 }
    ]),
    // 1: Pretzel Counter-Twist
    compileClip([
      { ry:  0.12, tx: -0.10, ty: -0.28, ltx: 0.22, rtx: 0.22, lsx: -0.38, rsx: -0.38, lax: 0.34, rax: -0.22, laz: -0.92, raz: 1.04 },
      { ry:  0.22, tx: -0.14, ty: -0.46, ltx: 0.28, rtx: 0.28, lsx: -0.48, rsx: -0.48, lax: 0.48, rax: -0.34, laz: -1.12, raz: 1.18 },
      { ry: -0.18, tx: -0.12, ty:  0.38, ltx: 0.26, rtx: 0.26, lsx: -0.46, rsx: -0.46, lax: -0.28, rax: 0.44, laz: -1.14, raz: 1.02 },
      { ry: -0.24, tx: -0.14, ty:  0.48, ltx: 0.28, rtx: 0.28, lsx: -0.48, rsx: -0.48, lax: -0.36, rax: 0.50, laz: -1.20, raz: 1.12 },
      { ry:  0.08, tx: -0.10, ty: -0.18, ltx: 0.24, rtx: 0.24, lsx: -0.42, rsx: -0.42, lax: 0.22, rax: -0.12, laz: -0.98, raz: 1.06 },
      { ry:  0.12, tx: -0.10, ty: -0.28, ltx: 0.22, rtx: 0.22, lsx: -0.38, rsx: -0.38, lax: 0.34, rax: -0.22, laz: -0.92, raz: 1.04 }
    ]),
    // 2: Low Nose-Press Slide
    compileClip([
      { py: -0.04, rx: -0.14, tx: -0.22, ltx: 0.42, rtx: 0.26, lsx: -0.74, rsx: -0.46, lax: 0.48, rax: -0.14, laz: -0.82, raz: 0.94 },
      { py: -0.06, rx: -0.20, tx: -0.30, ltx: 0.54, rtx: 0.34, lsx: -0.94, rsx: -0.60, lax: 0.62, rax: -0.24, laz: -0.96, raz: 1.08, lf: 0.25, rf: -0.25 },
      { py: -0.05, rx: -0.16, rz: -0.08, tx: -0.26, ltx: 0.48, rtx: 0.30, lsx: -0.84, rsx: -0.52, lax: 0.54, rax: -0.18, laz: -0.88, raz: 1.02 },
      { py: -0.07, rx: -0.22, rz:  0.06, tx: -0.32, ltx: 0.56, rtx: 0.36, lsx: -0.96, rsx: -0.62, lax: 0.66, rax: -0.26, laz: -1.00, raz: 1.14 },
      { py: -0.05, rx: -0.18, tx: -0.26, ltx: 0.46, rtx: 0.28, lsx: -0.80, rsx: -0.50, lax: 0.52, rax: -0.16, laz: -0.86, raz: 0.98 },
      { py: -0.04, rx: -0.14, tx: -0.22, ltx: 0.42, rtx: 0.26, lsx: -0.74, rsx: -0.46, lax: 0.48, rax: -0.14, laz: -0.82, raz: 0.94 }
    ]),
    // 3: Laid-Back Surf Grind
    compileClip([
      { rx: 0.14, tx: 0.18, ty: 0.16, ltx: 0.12, rtx: 0.30, lsx: -0.28, rsx: -0.54, lax: -0.32, rax: 0.36, laz: -1.16, raz: 0.88 },
      { rx: 0.22, rz: -0.10, tx: 0.26, ty: 0.24, ltx: 0.16, rtx: 0.38, lsx: -0.36, rsx: -0.68, lax: -0.46, rax: 0.48, laz: -1.28, raz: 0.96 },
      { rx: 0.18, rz:  0.08, tx: 0.22, ty: 0.18, ltx: 0.14, rtx: 0.34, lsx: -0.32, rsx: -0.62, lax: -0.38, rax: 0.40, laz: -1.22, raz: 0.92 },
      { rx: 0.24, rz: -0.12, tx: 0.28, ty: 0.28, ltx: 0.18, rtx: 0.40, lsx: -0.40, rsx: -0.72, lax: -0.52, rax: 0.54, laz: -1.34, raz: 1.00 },
      { rx: 0.16, tx: 0.20, ty: 0.18, ltx: 0.14, rtx: 0.32, lsx: -0.30, rsx: -0.58, lax: -0.36, rax: 0.40, laz: -1.18, raz: 0.90 },
      { rx: 0.14, tx: 0.18, ty: 0.16, ltx: 0.12, rtx: 0.30, lsx: -0.28, rsx: -0.54, lax: -0.32, rax: 0.36, laz: -1.16, raz: 0.88 }
    ])
  ];

  const IDLE_CLIPS = [
    // 0: Alpine Panorama Scan
    compileClip([
      { py: 0.00, tx: -0.02, hy:  0.00, ltx: 0.02, rtx: 0.02, lsx: -0.04, rsx: -0.04 },
      { py: 0.01, tx:  0.02, ty: -0.10, hy: -0.38, hx: 0.06, ltx: 0.04, rtx: 0.00, lsx: -0.06, rsx: -0.02, lax: 0.06, rax: -0.04 },
      { py: 0.00, tx:  0.00, ty: -0.06, hy: -0.28, hx: 0.04, ltx: 0.02, rtx: 0.02, lsx: -0.04, rsx: -0.04 },
      { py: 0.01, tx:  0.02, ty:  0.12, hy:  0.42, hx: 0.08, ltx: 0.00, rtx: 0.04, lsx: -0.02, rsx: -0.06, lax: -0.04, rax: 0.06 },
      { py: 0.00, tx: -0.01, ty:  0.04, hy:  0.18, hx: 0.02, ltx: 0.02, rtx: 0.02, lsx: -0.04, rsx: -0.04 },
      { py: 0.00, tx: -0.02, hy:  0.00, ltx: 0.02, rtx: 0.02, lsx: -0.04, rsx: -0.04 }
    ]),
    // 1: Warm-Up Bounce & Pole Click
    compileClip([
      { py:  0.00, ltx: 0.06, rtx: 0.06, lsx: -0.10, rsx: -0.10, lax: 0.14, rax: 0.14, laz: -0.10, raz: 0.10 },
      { py: -0.04, tx: -0.10, ltx: 0.24, rtx: 0.24, lsx: -0.40, rsx: -0.40, lax: 0.34, rax: 0.34, laz:  0.08, raz: -0.08, lf: 0.42, rf: 0.42, pol: 0.20 },
      { py:  0.02, tx:  0.02, ltx: 0.04, rtx: 0.04, lsx: -0.08, rsx: -0.08, lax: 0.26, rax: 0.26, laz: -0.16, raz:  0.16, lf: 0.28, rf: 0.28, pol: 0.10 },
      { py: -0.04, tx: -0.10, ltx: 0.24, rtx: 0.24, lsx: -0.40, rsx: -0.40, lax: 0.34, rax: 0.34, laz:  0.08, raz: -0.08, lf: 0.42, rf: 0.42, pol: 0.20 },
      { py:  0.01, tx:  0.00, ltx: 0.08, rtx: 0.08, lsx: -0.14, rsx: -0.14, lax: 0.16, rax: 0.16, laz: -0.08, raz:  0.08 },
      { py:  0.00, ltx: 0.06, rtx: 0.06, lsx: -0.10, rsx: -0.10, lax: 0.14, rax: 0.14, laz: -0.10, raz: 0.10 }
    ]),
    // 2: Goggle Tap & Torso Stretch
    compileClip([
      { rz:  0.00, tx:  0.00, hy:  0.00, lax: 0.00, rax: 0.00, laz: 0.00, raz: 0.00 },
      { rz:  0.04, tx: -0.04, ty: -0.14, hy:  0.12, lax: 0.12, rax: 0.92, laz: -0.12, raz: -0.10, lf: 0.10, rf: 1.02 },
      { rz:  0.04, tx: -0.06, ty: -0.10, hy:  0.06, lax: 0.10, rax: 1.02, laz: -0.10, raz: -0.16, lf: 0.08, rf: 1.12 },
      { rz: -0.08, tx:  0.06, ty:  0.18, hy: -0.14, lax: 0.16, rax: 0.18, laz: -0.32, raz:  0.34, lf: 0.14, rf: 0.16 },
      { rz:  0.06, tx:  0.04, ty: -0.14, hy:  0.10, lax: 0.10, rax: 0.12, laz: -0.24, raz:  0.24 },
      { rz:  0.00, tx:  0.00, hy:  0.00, lax: 0.00, rax: 0.00, laz: 0.00, raz: 0.00 }
    ]),
    // 3: Binding Stomp & Swagger
    compileClip([
      { py:  0.00, ltx: 0.00, rtx: 0.00, lsx: 0.00, rsx: 0.00 },
      { py:  0.02, rz: -0.06, ltx: 0.28, rtx: 0.02, lsx: -0.44, rsx: -0.04, lax: -0.08, rax: 0.12, laz: -0.22, raz: 0.22 },
      { py: -0.03, rz:  0.02, ltx: 0.06, rtx: 0.04, lsx: -0.12, rsx: -0.08, lax: 0.06, rax: 0.04 },
      { py:  0.02, rz:  0.06, ltx: 0.02, rtx: 0.28, lsx: -0.04, rsx: -0.44, lax: 0.12, rax: -0.08, laz: -0.22, raz: 0.22 },
      { py: -0.02, rz: -0.02, ltx: 0.08, rtx: 0.08, lsx: -0.14, rsx: -0.14, lax: 0.04, rax: 0.04 },
      { py:  0.00, ltx: 0.00, rtx: 0.00, lsx: 0.00, rsx: 0.00 }
    ])
  ];

  const TUMBLE_CLIPS = [
    // 0: Forward Tomahawk Roll
    compileClip([
      { rx: 0.45, rz: 0.18, tx: -0.35, ltx: 0.55, rtx: 0.30, lsx: -0.90, rsx: -0.50, lax: 1.0, rax: 0.6, laz: -0.8, raz: 0.9 },
      { rx: 1.35, rz: 0.34, tx: -0.48, ltx: 0.80, rtx: 0.62, lsx: -1.30, rsx: -1.10, lax: 0.4, rax: 1.2, laz: -1.3, raz: 0.4 },
      { rx: 1.95, rz: -0.22, tx: -0.24, ltx: 0.32, rtx: 0.78, lsx: -0.55, rsx: -1.32, lax: -0.6, rax: 0.3, laz: -1.5, raz: 1.2 },
      { rx: 1.45, rz: -0.45, tx: 0.22, ltx: 0.18, rtx: 0.42, lsx: -0.32, rsx: -0.78, lax: -0.9, rax: -0.4, laz: -1.2, raz: 1.4 },
      { rx: 0.68, rz:  0.22, tx: -0.18, ltx: 0.44, rtx: 0.36, lsx: -0.74, rsx: -0.62, lax: 0.3, rax: 0.5, laz: -0.7, raz: 0.8 },
      { rx: 0.12, rz:  0.04, tx: -0.06, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.1, rax: 0.1, laz: -0.3, raz: 0.3 }
    ]),
    // 1: Sideways Washout
    compileClip([
      { rx: 0.20, rz: 0.75, tx: -0.10, ty: 0.42, ltx: 0.28, rtx: 0.68, lsx: -0.48, rsx: -1.10, lax: -0.4, rax: 0.9, laz: -1.3, raz: 0.5 },
      { rx: 0.58, rz: 1.22, tx:  0.25, ty: 0.68, ltx: 0.54, rtx: 0.18, lsx: -0.96, rsx: -0.32, lax: 0.6, rax: -0.5, laz: -0.9, raz: 1.3 },
      { rx: 0.35, rz: 1.48, tx: -0.28, ty: -0.34, ltx: 0.16, rtx: 0.62, lsx: -0.30, rsx: -1.04, lax: -0.8, rax: 0.7, laz: -1.4, raz: 1.1 },
      { rx: -0.18, rz: 1.05, tx: 0.16, ty: -0.52, ltx: 0.48, rtx: 0.38, lsx: -0.82, rsx: -0.66, lax: 0.5, rax: -0.3, laz: -1.0, raz: 1.2 },
      { rx: 0.24, rz: 0.52, tx: -0.12, ty: 0.18, ltx: 0.32, rtx: 0.36, lsx: -0.54, rsx: -0.60, lax: 0.2, rax: 0.2, laz: -0.6, raz: 0.6 },
      { rx: 0.08, rz: 0.14, tx: -0.04, ltx: 0.14, rtx: 0.14, lsx: -0.24, rsx: -0.24, lax: 0.1, rax: 0.1, laz: -0.2, raz: 0.2 }
    ]),
    // 2: Backseat Flip-Back
    compileClip([
      { rx: -0.45, rz: -0.20, tx: 0.38, ltx: 0.68, rtx: 0.54, lsx: -0.80, rsx: -0.62, lax: -0.7, rax: -0.4, laz: -1.2, raz: 1.3 },
      { rx: -1.18, rz: -0.32, tx: 0.52, ltx: 0.96, rtx: 0.84, lsx: -1.18, rsx: -1.04, lax: -0.9, rax: -0.8, laz: -1.5, raz: 1.5 },
      { rx: -1.45, rz:  0.24, tx: 0.30, ltx: 0.60, rtx: 0.90, lsx: -0.92, rsx: -1.28, lax: 0.2, rax: -0.5, laz: -1.1, raz: 1.2 },
      { rx: -0.92, rz:  0.38, tx: -0.14, ltx: 0.44, rtx: 0.38, lsx: -0.74, rsx: -0.64, lax: 0.6, rax: 0.4, laz: -0.8, raz: 0.9 },
      { rx: -0.38, rz:  0.14, tx: -0.18, ltx: 0.32, rtx: 0.32, lsx: -0.54, rsx: -0.54, lax: 0.3, rax: 0.3, laz: -0.5, raz: 0.5 },
      { rx: -0.06, rz:  0.02, tx: -0.04, ltx: 0.14, rtx: 0.14, lsx: -0.24, rsx: -0.24, lax: 0.1, rax: 0.1, laz: -0.2, raz: 0.2 }
    ]),
    // 3: Helicopter Spin Wipeout
    compileClip([
      { rx: 0.32, ry: 0.55, rz: 0.42, tx: -0.24, ltx: 0.45, rtx: 0.22, lsx: -0.78, rsx: -0.36, lax: 0.8, rax: -0.6, laz: -1.3, raz: 1.2 },
      { rx: 0.56, ry: 1.35, rz: -0.46, tx: 0.18, ltx: 0.28, rtx: 0.68, lsx: -0.46, rsx: -1.16, lax: -0.7, rax: 0.9, laz: -1.4, raz: 1.3 },
      { rx: 0.72, ry: 2.10, rz: 0.58, tx: -0.30, ltx: 0.66, rtx: 0.38, lsx: -1.12, rsx: -0.64, lax: 0.9, rax: -0.7, laz: -1.5, raz: 1.4 },
      { rx: 0.48, ry: 1.40, rz: -0.38, tx: 0.12, ltx: 0.36, rtx: 0.52, lsx: -0.60, rsx: -0.88, lax: -0.4, rax: 0.6, laz: -1.1, raz: 1.0 },
      { rx: 0.24, ry: 0.55, rz:  0.18, tx: -0.10, ltx: 0.26, rtx: 0.26, lsx: -0.44, rsx: -0.44, lax: 0.2, rax: 0.2, laz: -0.6, raz: 0.6 },
      { rx: 0.06, ry: 0.10, rz:  0.04, tx: -0.02, ltx: 0.12, rtx: 0.12, lsx: -0.20, rsx: -0.20, lax: 0.1, rax: 0.1, laz: -0.2, raz: 0.2 }
    ])
  ];

  // 6 Trick Groups x 4 Distinct 6-Keyframe Freestyle Air Animations = 24 Named Tricks!
  // Matches TRICK_NAMES in src/physics.js 1-to-1
  const TRICK_CLIPS = [
    // Group 1 (Digit1 / Shift neutral): Method, Mute, Safety, Japan Air
    [
      compileClip([ // 0: Method Grab
        { rx: -0.10, ry: 0.16, rz: 0.22, tx: -0.18, ty: 0.18, ltx: 0.42, rtx: 0.38, lsx: -0.72, rsx: -0.64, lax: 0.55, rax: -0.12, laz: -0.38, raz: 0.92, lf: 0.4, rf: 0.2 },
        { rx: -0.14, ry: 0.30, rz: 0.46, tx: -0.24, ty: 0.28, ltx: 0.72, rtx: 0.68, lsx: -1.32, rsx: -1.24, lax: 1.12, rax: -0.34, laz: -0.22, raz: 1.34, lf: 0.72, rf: 0.18, lskp: 0.12, rskp: 0.10 },
        { rx: -0.16, ry: 0.34, rz: 0.52, tx: -0.28, ty: 0.34, ltx: 0.78, rtx: 0.72, lsx: -1.44, rsx: -1.36, lax: 1.18, rax: -0.40, laz: -0.18, raz: 1.44, lf: 0.78, rf: 0.15, lskp: 0.18, rskp: 0.14, lsky: -0.18, rsky: 0.18 },
        { rx: -0.12, ry: 0.32, rz: 0.48, tx: -0.24, ty: 0.30, ltx: 0.76, rtx: 0.70, lsx: -1.40, rsx: -1.32, lax: 1.14, rax: -0.36, laz: -0.22, raz: 1.38, lf: 0.74, rf: 0.16, lskp: 0.16, rskp: 0.12 },
        { rx: -0.06, ry: 0.18, rz: 0.26, tx: -0.14, ty: 0.16, ltx: 0.48, rtx: 0.46, lsx: -0.84, rsx: -0.80, lax: 0.62, rax: -0.12, laz: -0.36, raz: 0.94, lf: 0.42, rf: 0.20 },
        { rx:  0.00, ry: 0.00, rz: 0.00, tx: -0.06, ty: 0.00, ltx: 0.20, rtx: 0.20, lsx: -0.34, rsx: -0.34, lax: 0.15, rax: 0.15, laz: -0.26, raz: 0.26, lf: 0.2, rf: 0.2 }
      ]),
      compileClip([ // 1: Mute Grab (cross-arm grab with crossed skis)
        { tx: -0.22, ltx: 0.50, rtx: 0.50, lsx: -0.84, rsx: -0.84, lax: 0.48, rax: 0.48, laz: -0.32, raz: 0.32, lf: 0.5, rf: 0.5 },
        { rx: -0.08, rz: -0.18, tx: -0.34, ty: -0.28, ltx: 0.88, rtx: 0.76, lsx: -1.42, rsx: -1.24, lax: 1.24, rax: 0.12, laz: 0.28, raz: 1.16, lf: 0.85, rf: 0.22, lsky: -0.34, rsky: 0.34 },
        { rx: -0.10, rz: -0.22, tx: -0.38, ty: -0.34, ltx: 0.94, rtx: 0.82, lsx: -1.52, rsx: -1.32, lax: 1.32, rax: 0.06, laz: 0.36, raz: 1.26, lf: 0.92, rf: 0.18, lsky: -0.44, rsky: 0.44, lskp: 0.14, rskp: -0.10 },
        { rx: -0.08, rz: -0.18, tx: -0.34, ty: -0.26, ltx: 0.86, rtx: 0.78, lsx: -1.42, rsx: -1.26, lax: 1.26, rax: 0.10, laz: 0.30, raz: 1.18, lf: 0.86, rf: 0.20, lsky: -0.36, rsky: 0.36 },
        { rx: -0.04, rz: -0.08, tx: -0.18, ty: -0.10, ltx: 0.48, rtx: 0.46, lsx: -0.82, rsx: -0.78, lax: 0.62, rax: 0.12, laz: -0.12, raz: 0.62, lf: 0.44, rf: 0.22 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 2: Safety Grab (compact centered tuck grab)
        { tx: -0.24, ltx: 0.56, rtx: 0.56, lsx: -0.96, rsx: -0.96, lax: 0.55, rax: 0.55, laz: -0.24, raz: 0.24, lf: 0.55, rf: 0.55 },
        { py: 0.04, tx: -0.42, ltx: 0.96, rtx: 0.84, lsx: -1.56, rsx: -1.36, lax: 1.20, rax: 0.42, laz: -0.10, raz: 0.88, lf: 0.92, rf: 0.40 },
        { py: 0.06, rz: -0.14, tx: -0.46, ty: 0.14, ltx: 1.04, rtx: 0.90, lsx: -1.66, rsx: -1.46, lax: 1.28, rax: 0.36, laz: -0.06, raz: 1.02, lf: 0.98, rf: 0.36, lskp: 0.08, rskp: 0.04 },
        { py: 0.04, rz: -0.10, tx: -0.42, ty: 0.10, ltx: 0.98, rtx: 0.86, lsx: -1.58, rsx: -1.40, lax: 1.22, rax: 0.40, laz: -0.08, raz: 0.96, lf: 0.92, rf: 0.38 },
        { py: 0.02, tx: -0.22, ltx: 0.52, rtx: 0.48, lsx: -0.88, rsx: -0.82, lax: 0.58, rax: 0.28, laz: -0.22, raz: 0.52, lf: 0.48, rf: 0.32 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 3: Japan Air (deep dramatic side bend + knees tucked behind)
        { rz: 0.22, tx: -0.12, ltx: 0.32, rtx: 0.38, lsx: -0.84, rsx: -0.92, lax: 0.35, rax: 0.18, laz: -0.68, raz: 0.62 },
        { rx: 0.14, ry: -0.24, rz: 0.58, tx: -0.10, ty: 0.36, ltx: 0.26, rtx: 0.34, lsx: -1.62, rsx: -1.54, lax: -0.22, rax: 1.18, laz: -1.42, raz: -0.24, lf: 0.22, rf: 0.88, lskp: -0.26, rskp: -0.22 },
        { rx: 0.18, ry: -0.30, rz: 0.66, tx: -0.14, ty: 0.44, ltx: 0.22, rtx: 0.30, lsx: -1.72, rsx: -1.64, lax: -0.32, rax: 1.24, laz: -1.52, raz: -0.30, lf: 0.18, rf: 0.94, lskp: -0.32, rskp: -0.28, lsky: 0.22, rsky: -0.22 },
        { rx: 0.14, ry: -0.24, rz: 0.58, tx: -0.10, ty: 0.36, ltx: 0.26, rtx: 0.34, lsx: -1.64, rsx: -1.56, lax: -0.24, rax: 1.18, laz: -1.42, raz: -0.24, lf: 0.20, rf: 0.88 },
        { rx: 0.06, ry: -0.10, rz: 0.28, tx: -0.06, ty: 0.16, ltx: 0.28, rtx: 0.30, lsx: -0.82, rsx: -0.78, lax: 0.04, rax: 0.52, laz: -0.68, raz: 0.28, lf: 0.16, rf: 0.42 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ])
    ],
    // Group 2 (Digit2 / Shift+Up): Nose Grab, Rocket Air, Nuclear Grab, Nose Poke
    [
      compileClip([ // 0: Nose Grab
        { rx: -0.14, tx: -0.28, ltx: 0.58, rtx: 0.52, lsx: -0.86, rsx: -0.80, lax: 0.82, rax: 0.64, laz: -0.26, raz: 0.26, lf: 0.4, rf: 0.4 },
        { rx: -0.28, tx: -0.46, ltx: 1.04, rtx: 0.86, lsx: -1.32, rsx: -1.18, lax: 1.48, rax: 1.02, laz: -0.18, raz: 0.38, lf: 0.35, rf: 0.52, lskp: 0.28, rskp: 0.22 },
        { rx: -0.32, tx: -0.52, ltx: 1.12, rtx: 0.92, lsx: -1.38, rsx: -1.24, lax: 1.56, rax: 1.10, laz: -0.14, raz: 0.42, lf: 0.28, rf: 0.56, lskp: 0.34, rskp: 0.26 },
        { rx: -0.26, tx: -0.46, ltx: 1.06, rtx: 0.88, lsx: -1.34, rsx: -1.20, lax: 1.50, rax: 1.04, laz: -0.16, raz: 0.38, lf: 0.32, rf: 0.52, lskp: 0.30, rskp: 0.24 },
        { rx: -0.12, tx: -0.24, ltx: 0.54, rtx: 0.48, lsx: -0.84, rsx: -0.78, lax: 0.72, rax: 0.48, laz: -0.22, raz: 0.32, lf: 0.28, rf: 0.32 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 1: Rocket Air (both skis straight up forward, both hands grabbing tips!)
        { rx: -0.20, tx: -0.32, ltx: 0.72, rtx: 0.72, lsx: -0.72, rsx: -0.72, lax: 1.05, rax: 1.05, laz: -0.14, raz: 0.14, lf: 0.2, rf: 0.2 },
        { rx: -0.42, tx: -0.58, ltx: 1.32, rtx: 1.32, lsx: -0.92, rsx: -0.92, lax: 1.62, rax: 1.62, laz: -0.08, raz: 0.08, lf: 0.18, rf: 0.18, lskp: 0.42, rskp: 0.42 },
        { rx: -0.48, tx: -0.64, ltx: 1.42, rtx: 1.42, lsx: -0.86, rsx: -0.86, lax: 1.68, rax: 1.68, laz: -0.06, raz: 0.06, lf: 0.12, rf: 0.12, lskp: 0.48, rskp: 0.48 },
        { rx: -0.44, tx: -0.60, ltx: 1.36, rtx: 1.36, lsx: -0.90, rsx: -0.90, lax: 1.64, rax: 1.64, laz: -0.08, raz: 0.08, lf: 0.16, rf: 0.16, lskp: 0.44, rskp: 0.44 },
        { rx: -0.20, tx: -0.30, ltx: 0.68, rtx: 0.68, lsx: -0.68, rsx: -0.68, lax: 0.86, rax: 0.86, laz: -0.18, raz: 0.18 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 2: Nuclear Grab (crossed twist forward nose grab)
        { ry: -0.22, rx: -0.14, tx: -0.26, ty: 0.28, ltx: 0.62, rtx: 0.56, lsx: -0.96, rsx: -0.88, lax: 0.88, rax: -0.18, laz: 0.14, raz: 0.72 },
        { ry: -0.34, rx: -0.26, rz: -0.20, tx: -0.46, ty: 0.46, ltx: 1.08, rtx: 0.94, lsx: -1.36, rsx: -1.24, lax: 1.48, rax: -0.42, laz: 0.28, raz: 1.18, lf: 0.45, rf: 0.22, lskp: 0.28, rskp: 0.20 },
        { ry: -0.38, rx: -0.30, rz: -0.24, tx: -0.52, ty: 0.52, ltx: 1.16, rtx: 1.00, lsx: -1.44, rsx: -1.30, lax: 1.56, rax: -0.48, laz: 0.34, raz: 1.28, lf: 0.50, rf: 0.18, lskp: 0.34, rskp: 0.24 },
        { ry: -0.34, rx: -0.26, rz: -0.20, tx: -0.46, ty: 0.46, ltx: 1.10, rtx: 0.96, lsx: -1.38, rsx: -1.26, lax: 1.50, rax: -0.42, laz: 0.30, raz: 1.20, lf: 0.46, rf: 0.22 },
        { ry: -0.16, rx: -0.12, rz: -0.08, tx: -0.22, ty: 0.20, ltx: 0.56, rtx: 0.52, lsx: -0.88, rsx: -0.82, lax: 0.74, rax: -0.12, laz: 0.08, raz: 0.58 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 3: Nose Poke (right leg extended straight out forward, left tucked)
        { rx: -0.14, tx: -0.26, ltx: 0.68, rtx: 0.24, lsx: -1.10, rsx: -0.36, lax: 0.86, rax: 0.22, laz: -0.26, raz: 0.68 },
        { rx: -0.28, rz: 0.14, tx: -0.44, ty: -0.20, ltx: 1.18, rtx: 0.14, lsx: -1.56, rsx: -0.18, lax: 1.44, rax: -0.34, laz: -0.18, raz: 1.26, lf: 0.52, rf: 0.20, lskp: 0.34, rskp: -0.18 },
        { rx: -0.34, rz: 0.18, tx: -0.48, ty: -0.24, ltx: 1.26, rtx: 0.08, lsx: -1.62, rsx: -0.12, lax: 1.52, rax: -0.40, laz: -0.16, raz: 1.36, lf: 0.58, rf: 0.16, lskp: 0.40, rskp: -0.24 },
        { rx: -0.28, rz: 0.14, tx: -0.44, ty: -0.20, ltx: 1.20, rtx: 0.14, lsx: -1.56, rsx: -0.18, lax: 1.46, rax: -0.34, laz: -0.18, raz: 1.26 },
        { rx: -0.12, rz: 0.06, tx: -0.22, ty: -0.08, ltx: 0.58, rtx: 0.22, lsx: -0.92, rsx: -0.38, lax: 0.68, rax: -0.04, laz: -0.22, raz: 0.62 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ])
    ],
    // Group 3 (Digit3 / Shift+Down): Tail Grab, Tailfish, Seatbelt, Stalefish
    [
      compileClip([ // 0: Tail Grab
        { rx: 0.16, tx: 0.16, ltx: 0.24, rtx: 0.26, lsx: -0.92, rsx: -0.98, lax: -0.22, rax: 0.48, laz: -0.64, raz: 0.48 },
        { rx: 0.30, rz: -0.14, tx: 0.30, ty: 0.18, ltx: 0.20, rtx: 0.34, lsx: -1.48, rsx: -1.62, lax: -0.58, rax: 1.08, laz: -1.04, raz: 0.18, lf: 0.32, rf: 0.72, lskp: -0.32, rskp: -0.28 },
        { rx: 0.34, rz: -0.18, tx: 0.34, ty: 0.22, ltx: 0.18, rtx: 0.38, lsx: -1.56, rsx: -1.72, lax: -0.66, rax: 1.18, laz: -1.16, raz: 0.14, lf: 0.38, rf: 0.78, lskp: -0.38, rskp: -0.34 },
        { rx: 0.28, rz: -0.14, tx: 0.28, ty: 0.18, ltx: 0.22, rtx: 0.34, lsx: -1.48, rsx: -1.64, lax: -0.60, rax: 1.08, laz: -1.04, raz: 0.18, lf: 0.34, rf: 0.72 },
        { rx: 0.12, rz: -0.06, tx: 0.10, ty: 0.08, ltx: 0.26, rtx: 0.28, lsx: -0.82, rsx: -0.88, lax: -0.24, rax: 0.52, laz: -0.54, raz: 0.24 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 1: Tailfish (double back kick + hand behind reaching tail)
        { rx: 0.22, tx: 0.22, ltx: 0.08, rtx: 0.12, lsx: -1.08, rsx: -1.12, lax: -0.34, rax: -0.22, laz: -0.88, raz: 0.88 },
        { rx: 0.40, rz: 0.22, tx: 0.38, ty: -0.32, ltx: -0.18, rtx: -0.08, lsx: -1.78, rsx: -1.70, lax: -0.78, rax: -0.42, laz: -0.42, raz: 1.38, lf: 0.62, rf: 0.20, lskp: -0.42, rskp: -0.36 },
        { rx: 0.46, rz: 0.26, tx: 0.42, ty: -0.38, ltx: -0.24, rtx: -0.12, lsx: -1.86, rsx: -1.78, lax: -0.88, rax: -0.48, laz: -0.38, raz: 1.48, lf: 0.68, rf: 0.16, lskp: -0.48, rskp: -0.42 },
        { rx: 0.40, rz: 0.22, tx: 0.38, ty: -0.32, ltx: -0.18, rtx: -0.08, lsx: -1.78, rsx: -1.72, lax: -0.78, rax: -0.42, laz: -0.42, raz: 1.38 },
        { rx: 0.18, rz: 0.08, tx: 0.14, ty: -0.12, ltx: 0.12, rtx: 0.14, lsx: -0.88, rsx: -0.88, lax: -0.28, rax: -0.12, laz: -0.58, raz: 0.72 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 2: Seatbelt Grab (one arm diagonally across chest to back tail)
        { rx: 0.10, ry: -0.20, tx: -0.12, ty: 0.34, ltx: 0.42, rtx: 0.38, lsx: -0.96, rsx: -0.92, lax: 0.92, rax: -0.32, laz: 0.28, raz: 0.92 },
        { rx: 0.18, ry: -0.34, rz: 0.24, tx: -0.20, ty: 0.54, ltx: 0.52, rtx: 0.44, lsx: -1.52, rsx: -1.42, lax: 1.42, rax: -0.58, laz: 0.46, raz: 1.36, lf: 0.84, rf: 0.22, lskp: -0.26, rskp: -0.20 },
        { rx: 0.22, ry: -0.38, rz: 0.28, tx: -0.24, ty: 0.62, ltx: 0.56, rtx: 0.48, lsx: -1.62, rsx: -1.50, lax: 1.50, rax: -0.66, laz: 0.52, raz: 1.44, lf: 0.92, rf: 0.18, lskp: -0.32, rskp: -0.26 },
        { rx: 0.18, ry: -0.32, rz: 0.24, tx: -0.20, ty: 0.54, ltx: 0.52, rtx: 0.44, lsx: -1.52, rsx: -1.42, lax: 1.42, rax: -0.58, laz: 0.46, raz: 1.36 },
        { rx: 0.08, ry: -0.14, rz: 0.10, tx: -0.10, ty: 0.24, ltx: 0.34, rtx: 0.32, lsx: -0.82, rsx: -0.78, lax: 0.68, rax: -0.22, laz: 0.14, raz: 0.68 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 3: Stalefish (trailing hand reaches behind knee to outer edge)
        { rx: 0.14, rz: -0.18, tx: -0.16, ty: -0.22, ltx: 0.44, rtx: 0.48, lsx: -1.04, rsx: -1.16, lax: 0.22, rax: -0.18, laz: -0.92, raz: 0.52 },
        { rx: 0.24, rz: -0.38, tx: -0.26, ty: -0.44, ltx: 0.58, rtx: 0.66, lsx: -1.48, rsx: -1.66, lax: 0.14, rax: -0.62, laz: -1.36, raz: 0.24, lf: 0.18, rf: 0.86, lskp: -0.24, rskp: -0.28 },
        { rx: 0.28, rz: -0.44, tx: -0.30, ty: -0.52, ltx: 0.62, rtx: 0.72, lsx: -1.56, rsx: -1.76, lax: 0.08, rax: -0.72, laz: -1.46, raz: 0.18, lf: 0.14, rf: 0.94, lskp: -0.30, rskp: -0.34 },
        { rx: 0.24, rz: -0.38, tx: -0.26, ty: -0.44, ltx: 0.58, rtx: 0.66, lsx: -1.48, rsx: -1.66, lax: 0.14, rax: -0.62, laz: -1.36, raz: 0.24 },
        { rx: 0.10, rz: -0.16, tx: -0.12, ty: -0.20, ltx: 0.36, rtx: 0.40, lsx: -0.84, rsx: -0.92, lax: 0.12, rax: -0.24, laz: -0.72, raz: 0.28 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ])
    ],
    // Group 4 (Digit4 / Shift+Side): Indy, Melon, Roast Beef, Octograb
    [
      compileClip([ // 0: Indy Grab
        { rx: -0.08, rz: -0.12, tx: -0.22, ltx: 0.54, rtx: 0.48, lsx: -0.92, rsx: -0.84, lax: -0.18, rax: 0.68, laz: -0.88, raz: 0.38 },
        { rx: -0.14, rz: -0.28, tx: -0.36, ty: -0.18, ltx: 0.88, rtx: 0.78, lsx: -1.46, rsx: -1.32, lax: -0.38, rax: 1.24, laz: -1.34, raz: 0.14, lf: 0.22, rf: 0.78, lsky: -0.28, rsky: 0.28 },
        { rx: -0.18, rz: -0.34, tx: -0.40, ty: -0.22, ltx: 0.96, rtx: 0.84, lsx: -1.56, rsx: -1.40, lax: -0.44, rax: 1.32, laz: -1.44, raz: 0.10, lf: 0.18, rf: 0.84, lsky: -0.34, rsky: 0.34 },
        { rx: -0.14, rz: -0.28, tx: -0.36, ty: -0.18, ltx: 0.88, rtx: 0.78, lsx: -1.46, rsx: -1.32, lax: -0.38, rax: 1.24, laz: -1.34, raz: 0.14 },
        { rx: -0.06, rz: -0.12, tx: -0.18, ty: -0.08, ltx: 0.48, rtx: 0.44, lsx: -0.82, rsx: -0.76, lax: -0.12, rax: 0.64, laz: -0.76, raz: 0.22 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 1: Melon Grab (stylish heel-edge grab leaning opposite)
        { rx: -0.06, rz: 0.20, tx: -0.20, ty: 0.14, ltx: 0.56, rtx: 0.48, lsx: -0.96, rsx: -0.82, lax: 0.62, rax: -0.18, laz: -0.42, raz: 0.88 },
        { rx: -0.12, rz: 0.44, tx: -0.32, ty: 0.26, ltx: 0.92, rtx: 0.76, lsx: -1.52, rsx: -1.28, lax: 1.18, rax: -0.38, laz: -0.18, raz: 1.38, lf: 0.76, rf: 0.18, lskp: 0.20, rskp: 0.10 },
        { rx: -0.16, rz: 0.50, tx: -0.36, ty: 0.30, ltx: 0.98, rtx: 0.82, lsx: -1.62, rsx: -1.36, lax: 1.24, rax: -0.44, laz: -0.14, raz: 1.48, lf: 0.82, rf: 0.14, lskp: 0.26, rskp: 0.14 },
        { rx: -0.12, rz: 0.44, tx: -0.32, ty: 0.26, ltx: 0.92, rtx: 0.76, lsx: -1.52, rsx: -1.28, lax: 1.18, rax: -0.38, laz: -0.18, raz: 1.38 },
        { rx: -0.06, rz: 0.20, tx: -0.16, ty: 0.12, ltx: 0.48, rtx: 0.42, lsx: -0.82, rsx: -0.74, lax: 0.58, rax: -0.12, laz: -0.34, raz: 0.76 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 2: Roast Beef (hand dives between legs!)
        { rx: -0.18, tx: -0.34, ltx: 0.62, rtx: 0.62, ltz: -0.16, rtz: 0.16, lsx: -1.04, rsx: -1.04, lax: 0.72, rax: 0.18, laz: -0.20, raz: 0.86 },
        { rx: -0.32, tx: -0.56, ty: -0.14, ltx: 1.06, rtx: 0.98, ltz: -0.24, rtz: 0.24, lsx: -1.54, rsx: -1.44, lax: 1.54, rax: -0.32, laz: 0.08, raz: 1.28, lf: 0.88, rf: 0.20, lskp: 0.22, rskp: 0.18 },
        { rx: -0.36, tx: -0.62, ty: -0.18, ltx: 1.14, rtx: 1.04, ltz: -0.26, rtz: 0.26, lsx: -1.62, rsx: -1.52, lax: 1.62, rax: -0.38, laz: 0.10, raz: 1.38, lf: 0.96, rf: 0.16, lskp: 0.26, rskp: 0.22 },
        { rx: -0.30, tx: -0.54, ty: -0.14, ltx: 1.06, rtx: 0.98, ltz: -0.22, rtz: 0.22, lsx: -1.52, rsx: -1.44, lax: 1.52, rax: -0.30, laz: 0.08, raz: 1.26 },
        { rx: -0.14, tx: -0.26, ltx: 0.56, rtx: 0.54, ltz: -0.10, rtz: 0.10, lsx: -0.90, rsx: -0.88, lax: 0.72, rax: -0.02, laz: -0.14, raz: 0.64 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 3: Octograb (both hands wrapping shins/skis in compact ball)
        { rx: -0.14, tx: -0.30, ltx: 0.64, rtx: 0.64, lsx: -1.06, rsx: -1.06, lax: 0.82, rax: 0.82, laz: -0.16, raz: 0.16, lf: 0.6, rf: 0.6 },
        { rx: -0.26, tx: -0.54, ltx: 1.12, rtx: 1.12, lsx: -1.68, rsx: -1.68, lax: 1.38, rax: 1.38, laz: 0.12, raz: -0.12, lf: 1.02, rf: 1.02, lsky: -0.32, rsky: 0.32 },
        { rx: -0.30, tx: -0.58, ltx: 1.20, rtx: 1.20, lsx: -1.78, rsx: -1.78, lax: 1.46, rax: 1.46, laz: 0.16, raz: -0.16, lf: 1.10, rf: 1.10, lsky: -0.40, rsky: 0.40 },
        { rx: -0.26, tx: -0.54, ltx: 1.14, rtx: 1.14, lsx: -1.70, rsx: -1.70, lax: 1.38, rax: 1.38, laz: 0.12, raz: -0.12, lf: 1.02, rf: 1.02, lsky: -0.34, rsky: 0.34 },
        { rx: -0.12, tx: -0.26, ltx: 0.56, rtx: 0.56, lsx: -0.94, rsx: -0.94, lax: 0.68, rax: 0.68, laz: -0.14, raz: 0.14, lf: 0.52, rf: 0.52 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ])
    ],
    // Group 5 (Digit5 / F): Spread Eagle, Daffy, Cossack, Superman
    [
      compileClip([ // 0: Spread Eagle (starburst!)
        { rx: 0.06, tx: 0.08, ltx: 0.12, rtx: 0.12, ltz: -0.22, rtz: 0.22, lsx: -0.18, rsx: -0.18, lax: -0.10, rax: -0.10, laz: -0.88, raz: 0.88 },
        { rx: 0.14, tx: 0.18, ltx: 0.02, rtx: 0.02, ltz: -0.62, rtz: 0.62, lsx: -0.06, rsx: -0.06, lax: -0.36, rax: -0.36, laz: -1.62, raz: 1.62, lf: 0.06, rf: 0.06, pol: -0.35 },
        { rx: 0.18, tx: 0.24, ltx: -0.04, rtx: -0.04, ltz: -0.72, rtz: 0.72, lsx: -0.02, rsx: -0.02, lax: -0.44, rax: -0.44, laz: -1.78, raz: 1.78, lf: 0.02, rf: 0.02, pol: -0.28 },
        { rx: 0.14, tx: 0.20, ltx: 0.00, rtx: 0.00, ltz: -0.64, rtz: 0.64, lsx: -0.06, rsx: -0.06, lax: -0.36, rax: -0.36, laz: -1.64, raz: 1.64 },
        { rx: 0.06, tx: 0.08, ltx: 0.10, rtx: 0.10, ltz: -0.28, rtz: 0.28, lsx: -0.18, rsx: -0.18, lax: -0.12, rax: -0.12, laz: -0.88, raz: 0.88 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 1: Daffy (front/back giant split!)
        { rx: 0.06, tx: -0.04, ltx: 0.42, rtx: -0.28, lsx: -0.18, rsx: -0.20, lax: 0.44, rax: -0.42, laz: -0.48, raz: 0.48 },
        { rx: 0.12, tx:  0.04, ltx: 1.02, rtx: -0.78, lsx: -0.12, rsx: -0.18, lax: 0.96, rax: -0.92, laz: -0.68, raz: 0.68, lf: 0.10, rf: 0.12, lskp: 0.36, rskp: -0.42 },
        { rx: 0.16, tx:  0.08, ltx: 1.16, rtx: -0.92, lsx: -0.08, rsx: -0.16, lax: 1.08, rax: -1.04, laz: -0.74, raz: 0.74, lf: 0.08, rf: 0.10, lskp: 0.42, rskp: -0.48 },
        { rx: 0.12, tx:  0.04, ltx: 1.02, rtx: -0.78, lsx: -0.12, rsx: -0.18, lax: 0.96, rax: -0.92, laz: -0.68, raz: 0.68 },
        { rx: 0.06, tx: -0.02, ltx: 0.48, rtx: -0.32, lsx: -0.20, rsx: -0.20, lax: 0.44, rax: -0.38, laz: -0.44, raz: 0.44 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 2: Cossack (V-pike straight legs high forward + arms touching toes!)
        { rx: -0.16, tx: -0.28, ltx: 0.66, rtx: 0.66, ltz: -0.22, rtz: 0.22, lsx: -0.18, rsx: -0.18, lax: 0.78, rax: 0.78, laz: -0.32, raz: 0.32 },
        { rx: -0.32, tx: -0.58, ltx: 1.24, rtx: 1.24, ltz: -0.54, rtz: 0.54, lsx: -0.06, rsx: -0.06, lax: 1.38, rax: 1.38, laz: -0.56, raz: 0.56, lf: 0.10, rf: 0.10, lskp: 0.28, rskp: 0.28 },
        { rx: -0.36, tx: -0.64, ltx: 1.36, rtx: 1.36, ltz: -0.64, rtz: 0.64, lsx: -0.04, rsx: -0.04, lax: 1.48, rax: 1.48, laz: -0.64, raz: 0.64, lf: 0.08, rf: 0.08, lskp: 0.32, rskp: 0.32 },
        { rx: -0.32, tx: -0.58, ltx: 1.24, rtx: 1.24, ltz: -0.54, rtz: 0.54, lsx: -0.06, rsx: -0.06, lax: 1.38, rax: 1.38, laz: -0.56, raz: 0.56 },
        { rx: -0.14, tx: -0.26, ltx: 0.58, rtx: 0.58, ltz: -0.24, rtz: 0.24, lsx: -0.18, rsx: -0.18, lax: 0.68, rax: 0.68, laz: -0.32, raz: 0.32 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 3: Superman (full horizontal dive, arms superman forward, legs straight back!)
        { rx: -0.32, tx: -0.18, ltx: -0.16, rtx: -0.16, lsx: -0.18, rsx: -0.18, lax: 1.24, rax: 1.24, laz: -0.18, raz: 0.18, lf: 0.06, rf: 0.06 },
        { rx: -0.78, tx: -0.24, ltx: -0.44, rtx: -0.44, lsx: -0.08, rsx: -0.08, lax: 2.38, rax: 2.38, laz: -0.08, raz: 0.08, lf: 0.04, rf: 0.04, lskp: -0.36, rskp: -0.36, pol: -1.4 },
        { rx: -0.88, tx: -0.28, ltx: -0.52, rtx: -0.52, lsx: -0.04, rsx: -0.04, lax: 2.52, rax: 2.52, laz: -0.06, raz: 0.06, lf: 0.02, rf: 0.02, lskp: -0.42, rskp: -0.42, pol: -1.5 },
        { rx: -0.78, tx: -0.24, ltx: -0.44, rtx: -0.44, lsx: -0.08, rsx: -0.08, lax: 2.38, rax: 2.38, laz: -0.08, raz: 0.08, lf: 0.04, rf: 0.04 },
        { rx: -0.34, tx: -0.16, ltx: -0.12, rtx: -0.12, lsx: -0.20, rsx: -0.20, lax: 1.12, rax: 1.12, laz: -0.18, raz: 0.18 },
        { tx: -0.06, ltx: 0.18, rtx: 0.18, lsx: -0.30, rsx: -0.30, lax: 0.12, rax: 0.12, laz: -0.24, raz: 0.24 }
      ])
    ],
    // Group 6 (Digit6): Big Shifty, Backscratcher, Helicopter Tweak, Victory Salute
    [
      compileClip([ // 0: Big Shifty (massive mid-air counter-twist left then right!)
        { ry: 0.34, tx: -0.12, ty: -0.44, ltx: 0.36, rtx: 0.34, lsx: -0.62, rsx: -0.58, lax: 0.56, rax: -0.22, laz: -0.82, raz: 0.72 },
        { ry: 0.78, rz: -0.22, tx: -0.18, ty: -0.92, ltx: 0.48, rtx: 0.44, lsx: -0.82, rsx: -0.76, lax: 0.84, rax: -0.42, laz: -1.12, raz: 0.94, lskp: 0.14, rskp: 0.14 },
        { ry: -0.68, rz: 0.20, tx: -0.18, ty: 0.82, ltx: 0.44, rtx: 0.48, lsx: -0.76, rsx: -0.82, lax: -0.38, rax: 0.80, laz: -0.92, raz: 1.10, lskp: 0.12, rskp: 0.12 },
        { ry: -0.82, rz: 0.24, tx: -0.20, ty: 0.96, ltx: 0.46, rtx: 0.50, lsx: -0.80, rsx: -0.86, lax: -0.46, rax: 0.86, laz: -0.98, raz: 1.18 },
        { ry: -0.28, rz: 0.08, tx: -0.10, ty: 0.32, ltx: 0.32, rtx: 0.32, lsx: -0.54, rsx: -0.54, lax: -0.10, rax: 0.32, laz: -0.48, raz: 0.56 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 1: Backscratcher (dramatic arched back, heels touch spine!)
        { rx: 0.22, tx: 0.28, ltx: -0.08, rtx: -0.08, lsx: -1.18, rsx: -1.18, lax: -0.34, rax: -0.34, laz: -0.88, raz: 0.88 },
        { rx: 0.48, tx: 0.54, ltx: -0.32, rtx: -0.32, lsx: -1.88, rsx: -1.88, lax: -0.78, rax: -0.78, laz: -1.42, raz: 1.42, lf: 0.22, rf: 0.22, lskp: -0.36, rskp: -0.36 },
        { rx: 0.56, tx: 0.62, ltx: -0.38, rtx: -0.38, lsx: -1.98, rsx: -1.98, lax: -0.92, rax: -0.92, laz: -1.56, raz: 1.56, lf: 0.18, rf: 0.18, lskp: -0.44, rskp: -0.44 },
        { rx: 0.48, tx: 0.54, ltx: -0.32, rtx: -0.32, lsx: -1.88, rsx: -1.88, lax: -0.78, rax: -0.78, laz: -1.42, raz: 1.42 },
        { rx: 0.20, tx: 0.24, ltx: -0.04, rtx: -0.04, lsx: -0.98, rsx: -0.98, lax: -0.28, rax: -0.28, laz: -0.72, raz: 0.72 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 2: Helicopter Tweak (wide arms whipping + alternating crossed skis)
        { ry: 0.24, rz: 0.14, tx: -0.08, ty: 0.22, ltx: 0.42, rtx: 0.26, lsx: -0.72, rsx: -0.44, lax: -0.18, rax: 0.18, laz: -1.42, raz: 1.42 },
        { ry: 0.52, rz: -0.22, tx: -0.14, ty: -0.38, ltx: 0.34, rtx: 0.62, lsx: -0.58, rsx: -1.04, lax: 0.42, rax: -0.42, laz: -1.56, raz: 1.56, lsky: -0.36, rsky: 0.36 },
        { ry: -0.48, rz: 0.24, tx: -0.14, ty: 0.44, ltx: 0.64, rtx: 0.32, lsx: -1.08, rsx: -0.56, lax: -0.44, rax: 0.44, laz: -1.62, raz: 1.62, lsky: 0.32, rsky: -0.32 },
        { ry: 0.44, rz: -0.18, tx: -0.12, ty: -0.34, ltx: 0.36, rtx: 0.58, lsx: -0.62, rsx: -0.98, lax: 0.34, rax: -0.34, laz: -1.50, raz: 1.50, lsky: -0.30, rsky: 0.30 },
        { ry: -0.16, rz: 0.08, tx: -0.06, ty: 0.14, ltx: 0.28, rtx: 0.28, lsx: -0.48, rsx: -0.48, lax: 0.10, rax: 0.10, laz: -0.82, raz: 0.82 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ]),
      compileClip([ // 3: Victory Salute (one fist skyward, knees kicked stylishly!)
        { rx: 0.06, rz: -0.10, tx: 0.10, ty: -0.12, ltx: 0.24, rtx: 0.34, lsx: -0.48, rsx: -0.78, lax: 0.22, rax: -0.20, laz: -0.64, raz: 1.48 },
        { rx: 0.14, rz: -0.20, tx: 0.18, ty: -0.22, ltx: 0.18, rtx: 0.44, lsx: -0.42, rsx: -1.24, lax: -0.18, rax: -0.46, laz: -0.92, raz: 2.38, lf: 0.45, rf: 0.18, lskp: 0.14, rskp: -0.22 },
        { rx: 0.16, rz: -0.24, tx: 0.22, ty: -0.26, ltx: 0.16, rtx: 0.48, lsx: -0.38, rsx: -1.36, lax: -0.24, rax: -0.52, laz: -1.04, raz: 2.54, lf: 0.52, rf: 0.12, lskp: 0.18, rskp: -0.28 },
        { rx: 0.14, rz: -0.20, tx: 0.18, ty: -0.22, ltx: 0.20, rtx: 0.44, lsx: -0.44, rsx: -1.22, lax: -0.16, rax: -0.44, laz: -0.88, raz: 2.34 },
        { rx: 0.06, rz: -0.08, tx: 0.08, ty: -0.10, ltx: 0.22, rtx: 0.28, lsx: -0.42, rsx: -0.56, lax: 0.06, rax: -0.10, laz: -0.48, raz: 1.12 },
        { tx: -0.04, ltx: 0.16, rtx: 0.16, lsx: -0.28, rsx: -0.28, lax: 0.10, rax: 0.10, laz: -0.24, raz: 0.24 }
      ])
    ]
  ];

  const ANIM_CATALOG = {
    jump: JUMP_CLIPS,
    land: LAND_CLIPS,
    carve: CARVE_CLIPS,
    tuck: TUCK_CLIPS,
    brake: BRAKE_CLIPS,
    grind: GRIND_CLIPS,
    idle: IDLE_CLIPS,
    tumble: TUMBLE_CLIPS,
    tricks: TRICK_CLIPS
  };

  function pushV(verts, x, y, z, nx, ny, nz, t = W) {
    verts.push(x, y, z, nx, ny, nz, t[0], t[1], t[2]);
  }

  function tintMesh(m, r, g, b) {
    const out = new Float32Array(m.vertices);
    for (let i = 0; i < out.length; i += 9) {
      out[i + 6] *= r; out[i + 7] *= g; out[i + 8] *= b;
    }
    return { vertices: out, indices: m.indices };
  }

  function makeLimbMesh(rxB, rzB, rxT, rzT, yB, yT, segs = 14, t = W) {
    const verts = [], indices = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      pushV(verts, ca * rxB, yB, sa * rzB, ca, -0.14, sa, t);
      pushV(verts, ca * rxT, yT, sa * rzT, ca,  0.14, sa, t);
    }
    for (let i = 0; i < segs; i++) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }
    const botCenter = verts.length / 9;
    pushV(verts, 0, yB - 0.018, 0, 0, -1, 0, t);
    const botStart = verts.length / 9;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pushV(verts, Math.cos(a) * rxB, yB, Math.sin(a) * rzB, 0, -1, 0, t);
    }
    for (let i = 0; i < segs; i++) indices.push(botCenter, botStart + i, botStart + i + 1);

    const topCenter = verts.length / 9;
    pushV(verts, 0, yT + 0.018, 0, 0, 1, 0, t);
    const topStart = verts.length / 9;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pushV(verts, Math.cos(a) * rxT, yT, Math.sin(a) * rzT, 0, 1, 0, t);
    }
    for (let i = 0; i < segs; i++) indices.push(topCenter, topStart + i + 1, topStart + i);
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function makeDomeMesh(rx, ry, rz, oy = 0, rings = 10, slices = 16, t = W) {
    const verts = [], indices = [];
    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let s = 0; s <= slices; s++) {
        const theta = (s / slices) * Math.PI * 2;
        const nx = sp * Math.cos(theta), ny = cp, nz = sp * Math.sin(theta);
        pushV(verts, nx * rx, ny * ry + oy, nz * rz, nx, ny, nz, t);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < slices; s++) {
        const a = r * (slices + 1) + s, b = a + slices + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function makeCapsule(rx, rz, y0, y1, segs = 14, t = W) {
    const domeR = Math.min(rx, rz) * 0.85;
    return mergeMeshes([
      makeLimbMesh(rx, rz, rx, rz, y0, y1, segs, t),
      makeDomeMesh(rx, domeR, rz, y1, 5, segs, t),
      makeDomeMesh(rx, domeR, rz, y0, 5, segs, t)
    ]);
  }

  function makeTorus(R, r, segsR = 18, segsr = 8, t = W) {
    const verts = [], indices = [];
    for (let i = 0; i <= segsR; i++) {
      const u = (i / segsR) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j <= segsr; j++) {
        const v = (j / segsr) * Math.PI * 2;
        const cv = Math.cos(v), sv = Math.sin(v);
        const x = (R + r * cv) * cu, z = (R + r * cv) * su, y = r * sv;
        pushV(verts, x, y, z, cv * cu, sv, cv * su, t);
      }
    }
    for (let i = 0; i < segsR; i++) {
      for (let j = 0; j < segsr; j++) {
        const a = i * (segsr + 1) + j, b = a + segsr + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function makeCone(rx, rz, y0, y1, segs = 12, t = W) {
    return makeLimbMesh(rx, rz, 0.004, 0.004, y0, y1, segs, t);
  }

  // Smooth chamfered/beveled box (eliminates harsh cubic edges)
  function makeBevelBox(cx, cy, cz, sx, sy, sz, bev = 0.012, t = W) {
    const b = Math.min(bev, sx * 0.35, sy * 0.35, sz * 0.35);
    if (b <= 0.001) return makeBoxMesh(cx, cy, cz, sx, sy, sz, t);
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const ix = hx - b, iy = hy - b, iz = hz - b;
    const verts = [], indices = [];
    const quad = (p0, p1, p2, p3, nx, ny, nz) => {
      const k = verts.length / 9;
      pushV(verts, p0[0]+cx, p0[1]+cy, p0[2]+cz, nx, ny, nz, t);
      pushV(verts, p1[0]+cx, p1[1]+cy, p1[2]+cz, nx, ny, nz, t);
      pushV(verts, p2[0]+cx, p2[1]+cy, p2[2]+cz, nx, ny, nz, t);
      pushV(verts, p3[0]+cx, p3[1]+cy, p3[2]+cz, nx, ny, nz, t);
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    // 6 main faces
    quad([-ix,-iy, hz],[ ix,-iy, hz],[ ix, iy, hz],[-ix, iy, hz], 0, 0, 1);
    quad([ ix,-iy,-hz],[-ix,-iy,-hz],[-ix, iy,-hz],[ ix, iy,-hz], 0, 0,-1);
    quad([-hx,-iy,-iz],[-hx,-iy, iz],[-hx, iy, iz],[-hx, iy,-iz],-1, 0, 0);
    quad([ hx,-iy, iz],[ hx,-iy,-iz],[ hx, iy,-iz],[ hx, iy, iz], 1, 0, 0);
    quad([-ix, hy, iz],[ ix, hy, iz],[ ix, hy,-iz],[-ix, hy,-iz], 0, 1, 0);
    quad([-ix,-hy,-iz],[ ix,-hy,-iz],[ ix,-hy, iz],[-ix,-hy, iz], 0,-1, 0);
    // 12 bevel edges
    const inv2 = 0.7071;
    quad([-ix, iy, hz],[ ix, iy, hz],[ ix, hy, iz],[-ix, hy, iz], 0, inv2, inv2);
    quad([ ix, iy,-hz],[-ix, iy,-hz],[-ix, hy,-iz],[ ix, hy,-iz], 0, inv2,-inv2);
    quad([-hx, iy,-iz],[-hx, iy, iz],[-ix, hy, iz],[-ix, hy,-iz],-inv2, inv2, 0);
    quad([ hx, iy, iz],[ hx, iy,-iz],[ ix, hy,-iz],[ ix, hy, iz], inv2, inv2, 0);
    quad([ ix,-iy, hz],[-ix,-iy, hz],[-ix,-hy, iz],[ ix,-hy, iz], 0,-inv2, inv2);
    quad([-ix,-iy,-hz],[ ix,-iy,-hz],[ ix,-hy,-iz],[-ix,-hy,-iz], 0,-inv2,-inv2);
    quad([-hx,-iy, iz],[-hx,-iy,-iz],[-ix,-hy,-iz],[-ix,-hy, iz],-inv2,-inv2, 0);
    quad([ hx,-iy,-iz],[ hx,-iy, iz],[ ix,-hy, iz],[ ix,-hy,-iz], inv2,-inv2, 0);
    quad([ hx,-iy, iz],[ hx, iy, iz],[ ix, iy, hz],[ ix,-iy, hz], inv2, 0, inv2);
    quad([-ix,-iy, hz],[-ix, iy, hz],[-hx, iy, iz],[-hx,-iy, iz],-inv2, 0, inv2);
    quad([ ix,-iy,-hz],[ ix, iy,-hz],[ hx, iy,-iz],[ hx,-iy,-iz], inv2, 0,-inv2);
    quad([-hx,-iy,-iz],[-hx, iy,-iz],[-ix, iy,-hz],[-ix,-iy,-hz],-inv2, 0,-inv2);
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function makeBoxMesh(cx, cy, cz, sx, sy, sz, t = W) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const faces = [
      { n: [0, 0, 1],  pts: [[-hx,-hy, hz],[ hx,-hy, hz],[ hx, hy, hz],[-hx, hy, hz]] },
      { n: [0, 0,-1],  pts: [[ hx,-hy,-hz],[-hx,-hy,-hz],[-hx, hy,-hz],[ hx, hy,-hz]] },
      { n: [-1, 0, 0], pts: [[-hx,-hy,-hz],[-hx,-hy, hz],[-hx, hy, hz],[-hx, hy,-hz]] },
      { n: [ 1, 0, 0], pts: [[ hx,-hy, hz],[ hx,-hy,-hz],[ hx, hy,-hz],[ hx, hy, hz]] },
      { n: [0, 1, 0],  pts: [[-hx, hy, hz],[ hx, hy, hz],[ hx, hy,-hz],[-hx, hy,-hz]] },
      { n: [0,-1, 0],  pts: [[-hx,-hy,-hz],[ hx,-hy,-hz],[ hx,-hy, hz],[-hx,-hy, hz]] }
    ];
    const verts = [], indices = [];
    for (const f of faces) {
      const b = verts.length / 9;
      for (const p of f.pts) pushV(verts, p[0] + cx, p[1] + cy, p[2] + cz, f.n[0], f.n[1], f.n[2], t);
      indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function mergeMeshes(list) {
    let vLen = 0, iLen = 0;
    for (const m of list) { vLen += m.vertices.length; iLen += m.indices.length; }
    const verts = new Float32Array(vLen);
    const indices = new Uint16Array(iLen);
    let vo = 0, io = 0, vBase = 0;
    for (const m of list) {
      verts.set(m.vertices, vo);
      for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i] + vBase;
      vo += m.vertices.length;
      io += m.indices.length;
      vBase += m.vertices.length / 9;
    }
    return { vertices: verts, indices };
  }

  function translateMesh(m, dx, dy, dz) {
    const out = new Float32Array(m.vertices);
    for (let i = 0; i < out.length; i += 9) {
      out[i] += dx; out[i + 1] += dy; out[i + 2] += dz;
    }
    return { vertices: out, indices: m.indices };
  }

  function rotMeshZ(m, a) {
    const c = Math.cos(a), sn = Math.sin(a), out = new Float32Array(m.vertices);
    for (let i = 0; i < out.length; i += 9) {
      const x = out[i], y = out[i + 1], nx = out[i + 3], ny = out[i + 4];
      out[i] = x * c - y * sn; out[i + 1] = x * sn + y * c;
      out[i + 3] = nx * c - ny * sn; out[i + 4] = nx * sn + ny * c;
    }
    return { vertices: out, indices: m.indices };
  }

  function rotMeshX(m, a) {
    const c = Math.cos(a), sn = Math.sin(a), out = new Float32Array(m.vertices);
    for (let i = 0; i < out.length; i += 9) {
      const y = out[i + 1], z = out[i + 2], ny = out[i + 4], nz = out[i + 5];
      out[i + 1] = y * c - z * sn; out[i + 2] = y * sn + z * c;
      out[i + 4] = ny * c - nz * sn; out[i + 5] = ny * sn + nz * c;
    }
    return { vertices: out, indices: m.indices };
  }

  function rotMeshY(m, a) {
    const c = Math.cos(a), sn = Math.sin(a), out = new Float32Array(m.vertices);
    for (let i = 0; i < out.length; i += 9) {
      const x = out[i], z = out[i + 2], nx = out[i + 3], nz = out[i + 5];
      out[i] = x * c + z * sn; out[i + 2] = -x * sn + z * c;
      out[i + 3] = nx * c + nz * sn; out[i + 5] = -nx * sn + nz * c;
    }
    return { vertices: out, indices: m.indices };
  }

  // Smoothly subdivided beveled plank with metallic steel edges & beveled top-sheet
  function makeSculptedPlank(segs, th = 0.022) {
    // Subdivide profile for smooth rocker curves
    const pts = [];
    for (let i = 0; i < segs.length - 1; i++) {
      const a = segs[i], b = segs[i + 1];
      const sub = 2;
      for (let k = 0; k < sub; k++) {
        const u = k / sub;
        pts.push({ z: a.z + (b.z - a.z) * u, y: a.y + (b.y - a.y) * u, w: a.w + (b.w - a.w) * u });
      }
    }
    pts.push(segs[segs.length - 1]);

    const verts = [], indices = [];
    const topT = [1.0, 1.0, 1.0];
    const bevelT = [0.88, 0.90, 0.93];
    const edgeT = [1.18, 1.22, 1.28]; // metallic steel edge pop
    const baseT = [0.22, 0.24, 0.28]; // P-tex sintered base
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const awi = a.w * 0.72, bwi = b.w * 0.72;
      const ayb = a.y - th * 0.35, byb = b.y - th * 0.35;
      const ay0 = a.y - th, by0 = b.y - th;
      const dz = b.z - a.z, dy = b.y - a.y;
      const len = Math.hypot(dz, dy) || 1;
      const ny = -dz / len, nz = dy / len;
      const nFlipY = ny < 0 ? -ny : ny, nFlipZ = ny < 0 ? -nz : nz;

      const addQ = (p0, p1, p2, p3, nx, ny2, nz2, tc) => {
        const k = verts.length / 9;
        pushV(verts, p0[0], p0[1], p0[2], nx, ny2, nz2, tc);
        pushV(verts, p1[0], p1[1], p1[2], nx, ny2, nz2, tc);
        pushV(verts, p2[0], p2[1], p2[2], nx, ny2, nz2, tc);
        pushV(verts, p3[0], p3[1], p3[2], nx, ny2, nz2, tc);
        indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
      };
      // Crowned top deck
      addQ([-awi, a.y, a.z], [awi, a.y, a.z], [bwi, b.y, b.z], [-bwi, b.y, b.z], 0, nFlipY, nFlipZ, topT);
      // Left & right beveled top rails
      addQ([-a.w, ayb, a.z], [-awi, a.y, a.z], [-bwi, b.y, b.z], [-b.w, byb, b.z], -0.5, 0.86, 0, bevelT);
      addQ([awi, a.y, a.z], [a.w, ayb, a.z], [b.w, byb, b.z], [bwi, b.y, b.z], 0.5, 0.86, 0, bevelT);
      // Metallic steel sidewalls
      addQ([-b.w, by0, b.z], [-a.w, ay0, a.z], [-a.w, ayb, a.z], [-b.w, byb, b.z], -1, 0, 0, edgeT);
      addQ([a.w, ay0, a.z], [b.w, by0, b.z], [b.w, byb, b.z], [a.w, ayb, a.z], 1, 0, 0, edgeT);
      // Sintered dark base
      addQ([-b.w, by0, b.z], [b.w, by0, b.z], [a.w, ay0, a.z], [-a.w, ay0, a.z], 0, -1, 0, baseT);
    }
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  function makeSkiMesh(shape = 'classic') {
    const profiles = {
      classic: [
        { z:  0.96, y: 0.085, w: 0.044 }, { z:  0.80, y: 0.032, w: 0.062 }, { z:  0.54, y: 0.020, w: 0.065 },
        { z:  0.00, y: 0.018, w: 0.056 }, { z: -0.58, y: 0.020, w: 0.068 }, { z: -0.84, y: 0.046, w: 0.066 },
        { z: -1.06, y: 0.125, w: 0.046 }
      ],
      fat: [
        { z:  1.04, y: 0.145, w: 0.068 }, { z:  0.84, y: 0.052, w: 0.094 }, { z:  0.52, y: 0.024, w: 0.096 },
        { z:  0.00, y: 0.020, w: 0.086 }, { z: -0.56, y: 0.024, w: 0.098 }, { z: -0.86, y: 0.065, w: 0.094 },
        { z: -1.10, y: 0.175, w: 0.066 }
      ],
      race: [
        { z:  0.98, y: 0.042, w: 0.042 }, { z:  0.76, y: 0.022, w: 0.052 }, { z:  0.42, y: 0.020, w: 0.050 },
        { z:  0.00, y: 0.020, w: 0.045 }, { z: -0.54, y: 0.020, w: 0.056 }, { z: -0.92, y: 0.042, w: 0.052 },
        { z: -1.18, y: 0.105, w: 0.028 }
      ],
      park: [
        { z:  1.02, y: 0.140, w: 0.052 }, { z:  0.80, y: 0.042, w: 0.072 }, { z:  0.44, y: 0.020, w: 0.066 },
        { z:  0.00, y: 0.018, w: 0.062 }, { z: -0.44, y: 0.020, w: 0.066 }, { z: -0.80, y: 0.042, w: 0.072 },
        { z: -1.02, y: 0.140, w: 0.052 }
      ],
      exped: [
        { z:  0.98, y: 0.095, w: 0.048 }, { z:  0.76, y: 0.030, w: 0.070 }, { z:  0.44, y: 0.020, w: 0.072 },
        { z:  0.00, y: 0.018, w: 0.065 }, { z: -0.56, y: 0.022, w: 0.076 }, { z: -0.88, y: 0.058, w: 0.074 },
        { z: -1.12, y: 0.148, w: 0.042 }
      ],
      carve_pro: [
        { z:  1.00, y: 0.045, w: 0.046 }, { z:  0.78, y: 0.022, w: 0.058 }, { z:  0.42, y: 0.020, w: 0.052 },
        { z:  0.00, y: 0.019, w: 0.044 }, { z: -0.52, y: 0.020, w: 0.060 }, { z: -0.92, y: 0.046, w: 0.056 },
        { z: -1.20, y: 0.115, w: 0.026 }
      ],
      winged: [
        { z:  1.00, y: 0.100, w: 0.052 }, { z:  0.76, y: 0.028, w: 0.075 }, { z:  0.40, y: 0.022, w: 0.070 },
        { z:  0.00, y: 0.020, w: 0.062 }, { z: -0.58, y: 0.022, w: 0.082 }, { z: -0.90, y: 0.062, w: 0.072 },
        { z: -1.14, y: 0.160, w: 0.036 }
      ],
      plasma: [
        { z:  1.06, y: 0.130, w: 0.048 }, { z:  0.80, y: 0.036, w: 0.078 }, { z:  0.40, y: 0.022, w: 0.072 },
        { z:  0.00, y: 0.020, w: 0.066 }, { z: -0.60, y: 0.022, w: 0.084 }, { z: -0.92, y: 0.068, w: 0.070 },
        { z: -1.20, y: 0.180, w: 0.032 }
      ],
      celestial: [
        { z:  1.10, y: 0.145, w: 0.052 }, { z:  0.82, y: 0.038, w: 0.082 }, { z:  0.42, y: 0.022, w: 0.074 },
        { z:  0.00, y: 0.020, w: 0.068 }, { z: -0.60, y: 0.022, w: 0.088 }, { z: -0.94, y: 0.072, w: 0.076 },
        { z: -1.24, y: 0.195, w: 0.036 }
      ]
    };
    return makeSculptedPlank(profiles[shape] || profiles.classic, shape === 'fat' ? 0.026 : 0.022);
  }

  function makeSkiAccentMesh(shape) {
    const dark = [0.48, 0.50, 0.54], metal = [1.22, 1.25, 1.30];
    const baseBinding = [
      makeBevelBox(0, 0.027, 0.0, 0.084, 0.015, 0.44, 0.005, dark),
      makeBevelBox(0, 0.043, -0.17, 0.072, 0.032, 0.095, 0.009, W),
      makeBevelBox(0, 0.048, -0.21, 0.052, 0.018, 0.035, 0.006, metal),
      makeBevelBox(0, 0.050,  0.17, 0.070, 0.046, 0.115, 0.010, W),
      makeBevelBox(0, 0.064,  0.22, 0.048, 0.020, 0.050, 0.006, metal),
      makeCapsule(0.006, 0.006, -0.06, 0.06, 6, metal),
      translateMesh(rotMeshX(makeCapsule(0.005, 0.005, -0.06, 0.06, 6, metal), Math.PI * 0.5), -0.046, 0.033, 0.12),
      translateMesh(rotMeshX(makeCapsule(0.005, 0.005, -0.06, 0.06, 6, metal), Math.PI * 0.5),  0.046, 0.033, 0.12)
    ];
    if (shape === 'fat') {
      return mergeMeshes([
        ...baseBinding,
        makeBevelBox(0, 0.029, 0.0, 0.145, 0.012, 0.46, 0.004, dark),
        makeBevelBox(0, 0.028, -0.70, 0.145, 0.008, 0.22, 0.004, W),
        makeBevelBox(0, 0.028,  0.68, 0.140, 0.008, 0.20, 0.004, W)
      ]);
    }
    if (shape === 'race' || shape === 'carve_pro') {
      return mergeMeshes([
        ...baseBinding,
        makeBevelBox(0, 0.032, 0.02, 0.068, 0.022, 0.66, 0.006, dark),
        makeBevelBox(0, 0.025, -0.45, 0.032, 0.008, 0.92, 0.003, W),
        makeBevelBox(0, 0.026, -0.92, 0.068, 0.009, 0.22, 0.004, metal)
      ]);
    }
    if (shape === 'park') {
      return mergeMeshes([
        ...baseBinding,
        makeBevelBox(0, 0.025, -0.62, 0.102, 0.008, 0.22, 0.004, W),
        makeBevelBox(0, 0.025,  0.62, 0.102, 0.008, 0.22, 0.004, W),
        makeBevelBox(0, 0.025,  0.0,  0.095, 0.007, 0.18, 0.003, W)
      ]);
    }
    if (shape === 'exped') {
      return mergeMeshes([
        ...baseBinding,
        makeBevelBox(0, 0.025, -0.58, 0.112, 0.009, 0.34, 0.004, W),
        makeBevelBox(0, 0.025,  0.66, 0.108, 0.009, 0.20, 0.004, metal),
        makeBevelBox(0, 0.028, -0.92, 0.088, 0.010, 0.16, 0.004, metal)
      ]);
    }
    if (shape === 'winged') {
      return mergeMeshes([
        ...baseBinding,
        makeBevelBox(0, 0.032, 0, 0.096, 0.018, 0.52, 0.005, W),
        rotMeshZ(makeBevelBox(-0.088, 0.056, 0.50, 0.014, 0.095, 0.44, 0.005, W), 0.48),
        rotMeshZ(makeBevelBox( 0.088, 0.056, 0.50, 0.014, 0.095, 0.44, 0.005, W), -0.48),
        rotMeshZ(makeBevelBox(-0.068, 0.042, -0.66, 0.012, 0.062, 0.28, 0.004, metal), 0.35),
        rotMeshZ(makeBevelBox( 0.068, 0.042, -0.66, 0.012, 0.062, 0.28, 0.004, metal), -0.35)
      ]);
    }
    if (shape === 'plasma') {
      const glow = [1.4, 1.4, 1.4];
      return mergeMeshes([
        ...baseBinding,
        makeBevelBox(-0.072, 0.034, -0.05, 0.016, 0.020, 1.56, 0.005, glow),
        makeBevelBox( 0.072, 0.034, -0.05, 0.016, 0.020, 1.56, 0.005, glow),
        makeBevelBox(0, 0.042, 0.62, 0.115, 0.042, 0.26, 0.010, W),
        makeBevelBox(0, 0.038, -0.78, 0.095, 0.022, 0.24, 0.006, glow)
      ]);
    }
    if (shape === 'celestial') {
      const glow = [1.55, 1.55, 1.55];
      return mergeMeshes([
        ...baseBinding,
        makeBevelBox(-0.078, 0.038, -0.04, 0.016, 0.022, 1.66, 0.005, glow),
        makeBevelBox( 0.078, 0.038, -0.04, 0.016, 0.022, 1.66, 0.005, glow),
        rotMeshZ(makeBevelBox(-0.098, 0.068, 0.56, 0.014, 0.11, 0.46, 0.005, glow), 0.52),
        rotMeshZ(makeBevelBox( 0.098, 0.068, 0.56, 0.014, 0.11, 0.46, 0.005, glow), -0.52),
        makeDomeMesh(0.038, 0.024, 0.075, 0.046, 6, 8, glow),
        makeBevelBox(0, 0.044, -0.82, 0.105, 0.024, 0.28, 0.006, glow)
      ]);
    }
    return mergeMeshes([
      ...baseBinding,
      makeBevelBox(0, 0.025, -0.68, 0.094, 0.008, 0.22, 0.004, W)
    ]);
  }

  function makeBoardMesh(shape = 'twin') {
    const profiles = {
      twin: [
        { z:  0.84, y: 0.115, w: 0.115 }, { z:  0.68, y: 0.036, w: 0.155 }, { z:  0.42, y: 0.020, w: 0.148 },
        { z:  0.00, y: 0.018, w: 0.132 }, { z: -0.42, y: 0.020, w: 0.148 }, { z: -0.68, y: 0.036, w: 0.155 },
        { z: -0.84, y: 0.115, w: 0.115 }
      ],
      park: [
        { z:  0.82, y: 0.128, w: 0.124 }, { z:  0.64, y: 0.040, w: 0.158 }, { z:  0.38, y: 0.020, w: 0.146 },
        { z:  0.00, y: 0.018, w: 0.134 }, { z: -0.38, y: 0.020, w: 0.146 }, { z: -0.64, y: 0.040, w: 0.158 },
        { z: -0.82, y: 0.128, w: 0.124 }
      ],
      swallow: [
        { z:  0.80, y: 0.085, w: 0.125 }, { z:  0.62, y: 0.030, w: 0.158 }, { z:  0.34, y: 0.020, w: 0.154 },
        { z:  0.00, y: 0.018, w: 0.146 }, { z: -0.44, y: 0.022, w: 0.168 }, { z: -0.74, y: 0.056, w: 0.174 },
        { z: -0.94, y: 0.155, w: 0.118 }
      ],
      pow_fish: [
        { z:  0.76, y: 0.080, w: 0.118 }, { z:  0.56, y: 0.028, w: 0.162 }, { z:  0.28, y: 0.020, w: 0.166 },
        { z:  0.00, y: 0.018, w: 0.158 }, { z: -0.42, y: 0.024, w: 0.184 }, { z: -0.74, y: 0.068, w: 0.178 },
        { z: -0.96, y: 0.168, w: 0.102 }
      ],
      carve: [
        { z:  0.86, y: 0.045, w: 0.126 }, { z:  0.66, y: 0.022, w: 0.136 }, { z:  0.36, y: 0.020, w: 0.128 },
        { z:  0.00, y: 0.018, w: 0.116 }, { z: -0.42, y: 0.020, w: 0.132 }, { z: -0.74, y: 0.038, w: 0.136 },
        { z: -0.94, y: 0.105, w: 0.086 }
      ],
      alpine_pro: [
        { z:  0.88, y: 0.042, w: 0.112 }, { z:  0.66, y: 0.022, w: 0.128 }, { z:  0.36, y: 0.020, w: 0.120 },
        { z:  0.00, y: 0.018, w: 0.106 }, { z: -0.44, y: 0.020, w: 0.126 }, { z: -0.76, y: 0.042, w: 0.128 },
        { z: -0.98, y: 0.118, w: 0.072 }
      ],
      winged: [
        { z:  0.86, y: 0.110, w: 0.118 }, { z:  0.66, y: 0.034, w: 0.162 }, { z:  0.36, y: 0.020, w: 0.150 },
        { z:  0.00, y: 0.018, w: 0.136 }, { z: -0.40, y: 0.020, w: 0.156 }, { z: -0.72, y: 0.048, w: 0.160 },
        { z: -0.92, y: 0.140, w: 0.104 }
      ],
      plasma: [
        { z:  0.88, y: 0.125, w: 0.110 }, { z:  0.66, y: 0.038, w: 0.160 }, { z:  0.36, y: 0.020, w: 0.148 },
        { z:  0.00, y: 0.018, w: 0.136 }, { z: -0.42, y: 0.020, w: 0.154 }, { z: -0.74, y: 0.052, w: 0.158 },
        { z: -0.94, y: 0.150, w: 0.095 }
      ],
      celestial: [
        { z:  0.90, y: 0.140, w: 0.114 }, { z:  0.68, y: 0.040, w: 0.166 }, { z:  0.36, y: 0.020, w: 0.152 },
        { z:  0.00, y: 0.018, w: 0.140 }, { z: -0.42, y: 0.020, w: 0.158 }, { z: -0.74, y: 0.056, w: 0.164 },
        { z: -0.96, y: 0.165, w: 0.098 }
      ]
    };
    return makeSculptedPlank(profiles[shape] || profiles.twin, 0.022);
  }

  function makeBoardAccentMesh(shape) {
    const metal = [1.22, 1.25, 1.30], pad = [0.45, 0.48, 0.52];
    const mkBind = (z) => [
      makeBevelBox(0, 0.030, z, 0.245, 0.018, 0.135, 0.006, pad),
      makeBevelBox(-0.108, 0.102, z, 0.024, 0.145, 0.112, 0.008, W),
      makeBevelBox(-0.114, 0.160, z, 0.022, 0.022, 0.090, 0.006, metal),
      makeBevelBox(0.012, 0.084, z - 0.018, 0.175, 0.026, 0.052, 0.008, W),
      makeBevelBox(0.050, 0.062, z + 0.038, 0.125, 0.018, 0.032, 0.005, pad)
    ];
    const bindings = [...mkBind(-0.25), ...mkBind(0.25)];
    if (shape === 'swallow') {
      return mergeMeshes([
        ...bindings,
        makeBevelBox(0, 0.032, -0.58, 0.23, 0.010, 0.22, 0.004, W),
        makeBevelBox(-0.086, 0.042, 0.72, 0.056, 0.020, 0.22, 0.006, W),
        makeBevelBox( 0.086, 0.042, 0.72, 0.056, 0.020, 0.22, 0.006, W)
      ]);
    }
    if (shape === 'pow_fish') {
      return mergeMeshes([
        ...bindings,
        makeBevelBox(0, 0.028, -0.02, 0.012, 0.010, 1.56, 0.003, metal),
        makeBevelBox(0, 0.030, -0.64, 0.24, 0.012, 0.24, 0.005, W),
        makeBevelBox(0, 0.030,  0.62, 0.20, 0.012, 0.18, 0.005, W)
      ]);
    }
    if (shape === 'carve' || shape === 'alpine_pro') {
      return mergeMeshes([
        ...bindings,
        makeBevelBox(0, 0.027, -0.05, 0.062, 0.012, 1.44, 0.004, W),
        makeBevelBox(-0.116, 0.026, -0.05, 0.012, 0.010, 1.32, 0.003, metal),
        makeBevelBox( 0.116, 0.026, -0.05, 0.012, 0.010, 1.32, 0.003, metal)
      ]);
    }
    if (shape === 'park') {
      return mergeMeshes([
        ...bindings,
        makeBevelBox(0, 0.026, -0.56, 0.22, 0.009, 0.18, 0.004, W),
        makeBevelBox(0, 0.026,  0.56, 0.22, 0.009, 0.18, 0.004, W),
        makeBevelBox(0, 0.026,  0.00, 0.18, 0.008, 0.16, 0.003, W)
      ]);
    }
    if (shape === 'winged') {
      return mergeMeshes([
        ...bindings,
        rotMeshZ(makeBevelBox(-0.165, 0.055, 0.44, 0.016, 0.102, 0.42, 0.005, W), 0.48),
        rotMeshZ(makeBevelBox( 0.165, 0.055, 0.44, 0.016, 0.102, 0.42, 0.005, W), -0.48),
        makeBevelBox(0, 0.030, -0.58, 0.18, 0.014, 0.22, 0.005, W)
      ]);
    }
    if (shape === 'plasma') {
      const glow = [1.4, 1.4, 1.4];
      return mergeMeshes([
        ...bindings,
        makeBevelBox(-0.142, 0.032, -0.02, 0.018, 0.020, 1.38, 0.005, glow),
        makeBevelBox( 0.142, 0.032, -0.02, 0.018, 0.020, 1.38, 0.005, glow),
        makeBevelBox(0, 0.038, -0.64, 0.16, 0.024, 0.20, 0.006, glow),
        makeBevelBox(0, 0.038,  0.60, 0.16, 0.024, 0.20, 0.006, glow)
      ]);
    }
    if (shape === 'celestial') {
      const glow = [1.55, 1.55, 1.55];
      return mergeMeshes([
        ...bindings,
        makeBevelBox(-0.148, 0.035, -0.02, 0.018, 0.022, 1.44, 0.005, glow),
        makeBevelBox( 0.148, 0.035, -0.02, 0.018, 0.022, 1.44, 0.005, glow),
        rotMeshZ(makeBevelBox(-0.172, 0.062, 0.46, 0.016, 0.115, 0.44, 0.005, glow), 0.50),
        rotMeshZ(makeBevelBox( 0.172, 0.062, 0.46, 0.016, 0.115, 0.44, 0.005, glow), -0.50),
        makeDomeMesh(0.055, 0.026, 0.09, 0.042, 6, 8, glow),
        makeBevelBox(0, 0.042, -0.68, 0.175, 0.024, 0.22, 0.006, glow),
        makeBevelBox(0, 0.042,  0.64, 0.175, 0.024, 0.22, 0.006, glow)
      ]);
    }
    return mergeMeshes([
      ...bindings,
      makeBevelBox(0, 0.026, -0.56, 0.21, 0.009, 0.16, 0.004, W),
      makeBevelBox(0, 0.026,  0.56, 0.21, 0.009, 0.16, 0.004, W)
    ]);
  }

  function makePoleMesh() {
    const dark = [0.22, 0.24, 0.28], strap = [0.16, 0.18, 0.22];
    return mergeMeshes([
      makeLimbMesh(0.010, 0.010, 0.012, 0.012, -1.04, 0.06, 8, W),
      makeCapsule(0.021, 0.023, -0.04, 0.11, 10, dark),
      makeTorus(0.028, 0.005, 10, 6, strap),
      makeLimbMesh(0.054, 0.054, 0.046, 0.046, -0.94, -0.92, 12, dark),
      makeCone(0.010, 0.010, -1.06, -1.02, 8, [1.2, 1.2, 1.2])
    ]);
  }

  function makeLoft(rings, segs = 22) {
    const verts = [], indices = [];
    const nRings = rings.length;
    for (let r = 0; r < nRings; r++) {
      const cur = rings[r];
      const prev = rings[Math.max(0, r - 1)];
      const next = rings[Math.min(nRings - 1, r + 1)];
      const dy = next.y - prev.y || 0.01;
      const dr = ((next.rx + next.rz) - (prev.rx + prev.rz)) * 0.5;
      const ny = -dr / (Math.hypot(dy, dr) || 1);
      const t = cur.t || W;
      const ox = cur.ox || 0, oz = cur.oz || 0;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const rzUse = sa < 0 ? (cur.frontZ !== undefined ? cur.frontZ : cur.rz) : (cur.backZ !== undefined ? cur.backZ : cur.rz);
        const chest = (cur.chestSplit && sa < -0.10) ? (Math.sin(Math.abs(ca) * Math.PI) * cur.chestSplit * (-sa)) : 0;
        const x = ca * cur.rx + ox;
        const z = sa * rzUse - chest + oz;
        const len = Math.hypot(ca, ny, sa) || 1;
        pushV(verts, x, cur.y, z, ca / len, ny / len, sa / len, t);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < nRings - 1; r++) {
      for (let i = 0; i < segs; i++) {
        const a = r * stride + i, b = a + stride;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const bot = rings[0];
    const bc = verts.length / 9;
    pushV(verts, bot.ox || 0, bot.y, bot.oz || 0, 0, -1, 0, bot.t || W);
    for (let i = 0; i < segs; i++) indices.push(bc, i, i + 1);
    const top = rings[nRings - 1];
    const tc = verts.length / 9;
    const tBase = (nRings - 1) * stride;
    pushV(verts, top.ox || 0, top.y, top.oz || 0, 0, 1, 0, top.t || W);
    for (let i = 0; i < segs; i++) indices.push(tc, tBase + i + 1, tBase + i);
    return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
  }

  // Panoramic curved wraparound ski goggle lens facing -Z + sculpted matte frame rim & vent channels
  function makeCurvedGoggleLens(rad, arcHalf, hHalf, yCenter, zOff, segs = 16, lensTint = W) {
    const verts = [], indices = [];
    const frameT = [0.16, 0.17, 0.20];
    const ventT = [0.32, 0.34, 0.38];
    // Curved spherical-cylindrical lens shell (outward normal faces -Z)
    for (let r = 0; r <= 2; r++) {
      const vf = (r / 2) * 2 - 1; // -1 bottom, 0 center, +1 top
      const y = yCenter + vf * hHalf;
      const radCurve = rad * (1.0 - vf * vf * 0.08);
      for (let i = 0; i <= segs; i++) {
        const uf = (i / segs) * 2 - 1;
        const a = uf * arcHalf;
        const sa = Math.sin(a), ca = Math.cos(a);
        const x = sa * radCurve;
        const z = zOff - ca * radCurve;
        const nLen = Math.hypot(sa, vf * 0.22, -ca) || 1;
        pushV(verts, x, y, z, sa / nLen, (vf * 0.22) / nLen, -ca / nLen, lensTint);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < segs; i++) {
        const botI = r * stride + i, botJ = botI + 1;
        const topI = botI + stride, topJ = topI + 1;
        indices.push(botI, topI, topJ, botI, topJ, botJ);
      }
    }
    const parts = [{ vertices: new Float32Array(verts), indices: new Uint16Array(indices) }];
    // Matte sculpted top/bottom vent frame bars wrapping around the lens arc
    for (const sgn of [-1, 1]) {
      const fVerts = [], fIdx = [];
      const y0 = yCenter + sgn * (hHalf + 0.002);
      const y1 = yCenter + sgn * (hHalf + 0.015);
      for (let i = 0; i <= segs; i++) {
        const a = ((i / segs) * 2 - 1) * (arcHalf + 0.05);
        const sa = Math.sin(a), ca = Math.cos(a);
        const rOut = rad * 1.015, rIn = rad * 0.88;
        pushV(fVerts, sa * rOut, y0, zOff - ca * rOut, sa, sgn * 0.4, -ca, frameT);
        pushV(fVerts, sa * rOut, y1, zOff - ca * rOut, sa, sgn * 0.6, -ca, ventT);
        pushV(fVerts, sa * rIn,  y1, zOff - ca * rIn,  0, sgn, 0, frameT);
      }
      for (let i = 0; i < segs; i++) {
        const b = i * 3, c = b + 3;
        if (sgn > 0) {
          fIdx.push(b, b + 1, c + 1, b, c + 1, c);
          fIdx.push(b + 1, b + 2, c + 2, b + 1, c + 2, c + 1);
        } else {
          fIdx.push(b + 1, b, c, b + 1, c, c + 1);
          fIdx.push(b + 2, b + 1, c + 1, b + 2, c + 1, c + 2);
        }
      }
      parts.push({ vertices: new Float32Array(fVerts), indices: new Uint16Array(fIdx) });
    }
    return mergeMeshes(parts);
  }

  function makeLowerPantMesh() {
    const gaiter = [0.76, 0.78, 0.82];
    const cordura = [0.22, 0.24, 0.28];
    const seam = [0.88, 0.90, 0.94];
    return mergeMeshes([
      makeLoft([
        { y: -0.29, rx: 0.112, rz: 0.120, frontZ: 0.128, t: gaiter }, // flared snow gaiter cuff over boot
        { y: -0.22, rx: 0.100, rz: 0.108, t: seam },
        { y: -0.14, rx: 0.108, rz: 0.114, backZ: 0.120 }, // relaxed calf drape
        { y: -0.04, rx: 0.102, rz: 0.108 },
        { y:  0.04, rx: 0.104, rz: 0.108 }
      ], 22),
      makeBevelBox(-0.088, -0.20, 0.0, 0.022, 0.16, 0.095, 0.008, cordura), // inner Cordura scuff guard
      makeBevelBox( 0.088, -0.20, 0.0, 0.022, 0.16, 0.095, 0.008, cordura)
    ]);
  }

  function makeBootMesh() {
    const dark = [0.22, 0.24, 0.28], buckle = [1.22, 1.24, 1.28], strap = [0.18, 0.20, 0.24];
    return mergeMeshes([
      // Forward-leaning sculpted freeride boot cuff + power-strap
      translateMesh(rotMeshX(makeLoft([
        { y: -0.06, rx: 0.060, rz: 0.072 },
        { y:  0.00, rx: 0.062, rz: 0.076, backZ: 0.082 },
        { y:  0.05, rx: 0.066, rz: 0.080 }
      ], 16), -0.18), 0, -0.015, -0.010),
      makeBevelBox(0, 0.030, -0.022, 0.132, 0.030, 0.152, 0.008, strap), // top Velcro power strap
      // Sculpted shell + contoured toe box + DIN toe/heel binding lugs
      makeLoft([
        { y: -0.118, rx: 0.060, rz: 0.124, oz: -0.056 },
        { y: -0.084, rx: 0.062, rz: 0.126, frontZ: 0.136, oz: -0.058 },
        { y: -0.052, rx: 0.054, rz: 0.104, oz: -0.044 }
      ], 16),
      makeBevelBox(0, -0.128, -0.058, 0.120, 0.022, 0.258, 0.006, dark), // lugged Vibram sole
      makeBevelBox(0, -0.112, -0.186, 0.072, 0.026, 0.036, 0.005, dark), // DIN toe lug
      makeBevelBox(0, -0.112,  0.068, 0.078, 0.028, 0.036, 0.005, dark), // DIN heel lug
      // 4 angled metallic micro-buckles
      rotMeshX(makeBevelBox(0, -0.002, -0.076, 0.104, 0.016, 0.024, 0.004, buckle), 0.12),
      rotMeshX(makeBevelBox(0, -0.034, -0.080, 0.106, 0.016, 0.024, 0.004, buckle), 0.12),
      rotMeshX(makeBevelBox(0, -0.066, -0.102, 0.102, 0.016, 0.024, 0.004, buckle), 0.22),
      rotMeshX(makeBevelBox(0, -0.084, -0.140, 0.092, 0.016, 0.022, 0.004, buckle), 0.22)
    ]);
  }

  function makeGloveMesh() {
    const palm = [0.78, 0.80, 0.84], armor = [0.28, 0.30, 0.35], cuff = [0.32, 0.34, 0.38];
    return mergeMeshes([
      makeBevelBox(0,  0.018,  0.002, 0.086, 0.044, 0.096, 0.016, cuff),   // gauntlet cuff
      makeBevelBox(0, -0.028, -0.006, 0.080, 0.072, 0.090, 0.020, W),      // padded back
      makeBevelBox(0, -0.010, -0.038, 0.076, 0.022, 0.026, 0.008, armor),  // knuckle armor ridge
      makeBevelBox(0, -0.048, -0.024, 0.068, 0.048, 0.046, 0.014, palm),   // curved palm & fingers
      makeBevelBox(0, -0.074, -0.026, 0.062, 0.028, 0.036, 0.010, palm),   // curled fingertips
      makeBevelBox(0.040, -0.024, -0.026, 0.028, 0.048, 0.034, 0.010, palm) // articulated thumb
    ]);
  }

  function createNode(name, mesh, color, spec) {
    return {
      name, mesh, color, spec,
      vao: null, indexCount: 0, hidden: false, goProHide: false,
      localPos: [0, 0, 0],
      localRot: [0, 0, 0],
      worldMatrix: AlpineMath.mat4Create(),
      children: []
    };
  }

  function buildHierarchy(gl) {
    const jacketCol  = [0.84, 0.34, 0.22];
    const trimCol    = [0.16, 0.20, 0.26];
    const pantsCol   = [0.14, 0.17, 0.22];
    const packCol    = [0.22, 0.25, 0.30];
    const helmetCol  = [0.92, 0.94, 0.97];
    const goggleCol  = [0.16, 0.24, 0.32];
    const gloveCol   = [0.15, 0.16, 0.19];
    const bootCol    = [0.84, 0.87, 0.92];
    const skiCol     = [0.88, 0.34, 0.20];
    const poleCol    = [0.76, 0.80, 0.85];
    const lampCol    = [0.95, 0.96, 0.98];

    const beltMetal = [1.22, 1.24, 1.28], darkTrim = [0.22, 0.24, 0.28], panelShade = [0.84, 0.86, 0.90];
    // 1. Pelvis/hips: 22-seg sculpted snow-pants waist with belt loops, snow-skirt hem, rear pockets & buckle
    const root     = createNode('pelvis',    mergeMeshes([
      makeLoft([
        { y: -0.095, rx: 0.198, rz: 0.142, backZ: 0.152 },
        { y: -0.010, rx: 0.208, rz: 0.146, backZ: 0.158, oz: 0.004 },
        { y:  0.068, rx: 0.198, rz: 0.136, t: panelShade }, // stitched waist band
        { y:  0.105, rx: 0.186, rz: 0.130 }
      ], 22),
      makeTorus(0.156, 0.018, 22, 8, darkTrim),
      makeBevelBox(0, 0.072, -0.136, 0.066, 0.040, 0.022, 0.006, beltMetal), // matte tactical buckle
      makeBevelBox(-0.105, -0.015, 0.145, 0.092, 0.098, 0.020, 0.008, panelShade), // rear pocket L
      makeBevelBox( 0.105, -0.015, 0.145, 0.092, 0.098, 0.020, 0.008, panelShade), // rear pocket R
      makeBevelBox(-0.150, 0.072, -0.04, 0.018, 0.050, 0.024, 0.004, darkTrim), // belt loops
      makeBevelBox( 0.150, 0.072, -0.04, 0.018, 0.050, 0.024, 0.004, darkTrim)
    ]), pantsCol, 0.14);

    // 2. Torso: 24-seg athletic V-taper hardshell/puffer jacket with quilted baffles, shoulder yokes, zips & folded hood
    const torso    = createNode('torso',     mergeMeshes([
      makeLoft([
        { y: -0.060, rx: 0.204, rz: 0.140, frontZ: 0.142, backZ: 0.146 }, // jacket hem over pants
        { y:  0.025, rx: 0.184, rz: 0.126, frontZ: 0.130, backZ: 0.134, t: panelShade }, // waist baffle
        { y:  0.095, rx: 0.194, rz: 0.134, frontZ: 0.140, backZ: 0.136 }, // lower puffer rib
        { y:  0.175, rx: 0.190, rz: 0.130, frontZ: 0.136, backZ: 0.132, t: panelShade }, // mid seam
        { y:  0.260, rx: 0.214, rz: 0.138, frontZ: 0.148, backZ: 0.140, chestSplit: 0.016 }, // lower chest baffle
        { y:  0.345, rx: 0.232, rz: 0.144, frontZ: 0.154, backZ: 0.144, chestSplit: 0.020 }, // broad lats/pecs
        { y:  0.425, rx: 0.222, rz: 0.134, frontZ: 0.136, backZ: 0.136, t: panelShade }, // upper chest yoke
        { y:  0.482, rx: 0.182, rz: 0.114, t: darkTrim }, // shoulder trapezius
        { y:  0.515, rx: 0.114, rz: 0.096 }  // neck base
      ], 24),
      makeDomeMesh(0.096, 0.094, 0.094, 0.415, 8, 12, panelShade), // center neck/upper fill
      translateMesh(makeDomeMesh(0.092, 0.090, 0.090, 0.0, 8, 12, panelShade), -0.206, 0.415, 0.0), // deltoid cap L
      translateMesh(makeDomeMesh(0.092, 0.090, 0.090, 0.0, 8, 12, panelShade),  0.206, 0.415, 0.0), // deltoid cap R
      makeBevelBox(-0.150, 0.432, -0.005, 0.132, 0.056, 0.175, 0.018, darkTrim), // contrast shoulder yoke L
      makeBevelBox( 0.150, 0.432, -0.005, 0.132, 0.056, 0.175, 0.018, darkTrim), // contrast shoulder yoke R
      makeBevelBox(0, 0.240, -0.148, 0.036, 0.485, 0.018, 0.005, darkTrim), // storm-flap main zipper
      makeBevelBox(-0.112, 0.305, -0.142, 0.072, 0.020, 0.014, 0.004, beltMetal), // chest zip L
      makeBevelBox( 0.112, 0.305, -0.142, 0.072, 0.020, 0.014, 0.004, beltMetal), // chest zip R
      makeBevelBox(-0.130, 0.125, -0.132, 0.078, 0.018, 0.014, 0.004, darkTrim),  // hand pocket zip L
      makeBevelBox( 0.130, 0.125, -0.132, 0.078, 0.018, 0.014, 0.004, darkTrim),  // hand pocket zip R
      translateMesh(makeDomeMesh(0.142, 0.068, 0.088, 0.455, 8, 14, darkTrim), 0, 0, 0.105) // folded storm hood behind upper back
    ]), jacketCol, 0.18);

    // 3. Collar: tall fleece-lined storm collar with chin guard & reflective zipper pull
    const collar   = createNode('collar',    mergeMeshes([
      makeLoft([
        { y: 0.435, rx: 0.168, rz: 0.118, frontZ: 0.126 },
        { y: 0.505, rx: 0.142, rz: 0.110, frontZ: 0.118, t: panelShade },
        { y: 0.548, rx: 0.134, rz: 0.106, frontZ: 0.116 }
      ], 20),
      makeBevelBox(0, 0.492, -0.116, 0.044, 0.076, 0.022, 0.006, darkTrim),   // chin-guard tab
      makeBevelBox(0, 0.440, -0.124, 0.016, 0.048, 0.012, 0.004, beltMetal),  // reflective zip pull
      makeBevelBox(-0.168, 0.255, -0.055, 0.022, 0.16, 0.022, 0.005, darkTrim), // pit vent zip L
      makeBevelBox( 0.168, 0.255, -0.055, 0.022, 0.16, 0.022, 0.005, darkTrim)  // pit vent zip R
    ]), trimCol, 0.22);

    // 4. Backpack: curved ergonomic freeride avalanche pack hugging the spine (localPos.z = +0.10)
    const backpack = createNode('backpack',  mergeMeshes([
      makeLoft([
        { y: 0.095, rx: 0.122, rz: 0.068, backZ: 0.092, oz: 0.058 },
        { y: 0.215, rx: 0.138, rz: 0.072, backZ: 0.108, oz: 0.062 },
        { y: 0.355, rx: 0.132, rz: 0.068, backZ: 0.098, oz: 0.056, t: panelShade },
        { y: 0.455, rx: 0.102, rz: 0.048, backZ: 0.072, oz: 0.036 }
      ], 18),
      makeBevelBox(0, 0.355, 0.135, 0.205, 0.145, 0.036, 0.014, darkTrim),  // shovel/probe zip pocket
      makeBevelBox(0, 0.205, 0.142, 0.215, 0.115, 0.032, 0.012, panelShade),// lower gear compartment
      rotMeshZ(makeBevelBox(0, 0.295, 0.156, 0.026, 0.28, 0.016, 0.005, darkTrim), 0.42), // diagonal ski-carry loop
      makeBevelBox(-0.118, 0.285, -0.095, 0.048, 0.36, 0.205, 0.014, darkTrim), // padded shoulder strap L
      makeBevelBox( 0.118, 0.285, -0.095, 0.048, 0.36, 0.205, 0.014, darkTrim), // padded shoulder strap R
      makeBevelBox(0, 0.310, -0.215, 0.235, 0.022, 0.022, 0.005, darkTrim),     // sternum strap
      makeBevelBox(0, 0.310, -0.225, 0.038, 0.026, 0.018, 0.004, beltMetal),    // sternum buckle
      makeBevelBox(-0.155, 0.095, -0.045, 0.076, 0.066, 0.145, 0.018, darkTrim), // hip stabilizer wing L
      makeBevelBox( 0.155, 0.095, -0.045, 0.076, 0.066, 0.145, 0.018, darkTrim)  // hip stabilizer wing R
    ]), packCol, 0.18);

    // 5. Head: 24-seg aerodynamic freeride ski helmet with peak visor, ear pads, chin strap, rear clip & crown vents
    const head     = createNode('head',      mergeMeshes([
      makeLoft([
        { y: 0.088, rx: 0.130, rz: 0.140, backZ: 0.152, oz: 0.008 },
        { y: 0.160, rx: 0.142, rz: 0.150, backZ: 0.160, oz: 0.004 },
        { y: 0.232, rx: 0.130, rz: 0.138, backZ: 0.146 },
        { y: 0.284, rx: 0.076, rz: 0.082 }
      ], 24),
      makeBevelBox(-0.136, 0.102, 0.014, 0.032, 0.096, 0.080, 0.014, darkTrim), // sculpted ear pad L
      makeBevelBox( 0.136, 0.102, 0.014, 0.032, 0.096, 0.080, 0.014, darkTrim), // sculpted ear pad R
      makeBevelBox(-0.118, 0.042, -0.025, 0.014, 0.095, 0.024, 0.004, darkTrim),// chin strap webbing L
      makeBevelBox( 0.118, 0.042, -0.025, 0.014, 0.095, 0.024, 0.004, darkTrim),// chin strap webbing R
      rotMeshX(makeBevelBox(0, 0.188, -0.132, 0.182, 0.016, 0.068, 0.006, panelShade), 0.14), // curved peak visor
      makeBevelBox(0, 0.136, 0.158, 0.044, 0.054, 0.024, 0.006, darkTrim),      // rear goggle strap clip
      makeBevelBox(-0.048, 0.270, -0.010, 0.022, 0.012, 0.105, 0.004, darkTrim),// recessed vent slots
      makeBevelBox( 0.000, 0.276, -0.010, 0.022, 0.012, 0.112, 0.004, darkTrim),
      makeBevelBox( 0.048, 0.270, -0.010, 0.022, 0.012, 0.105, 0.004, darkTrim)
    ]), helmetCol, 0.62);

    // 6. Face: sculpted jaw/cheek/nose + dark technical fleece neck-gaiter / balaclava
    const face     = createNode('face',      mergeMeshes([
      makeLoft([
        { y: -0.030, rx: 0.072, rz: 0.074, t: darkTrim }, // fleece neck base
        { y:  0.035, rx: 0.096, rz: 0.106, frontZ: 0.114, oz: -0.008, t: darkTrim }, // balaclava over chin
        { y:  0.092, rx: 0.106, rz: 0.116, frontZ: 0.122, oz: -0.008, t: darkTrim }, // balaclava over mouth/nose
        { y:  0.128, rx: 0.104, rz: 0.112, oz: -0.006 }, // cheekbones
        { y:  0.172, rx: 0.102, rz: 0.108 }
      ], 20),
      makeDomeMesh(0.016, 0.018, 0.020, 0.108, 6, 8, darkTrim) // nose bridge contour under goggles
    ]), [0.84, 0.68, 0.56], 0.14);

    // 7. Goggles: curved panoramic wraparound mirrored visor + elastic woven helmet strap
    const goggles  = createNode('goggles',   mergeMeshes([
      makeCurvedGoggleLens(0.144, 0.72, 0.042, 0.136, 0.088, 16, [1.08, 1.08, 1.12]),
      translateMesh(makeTorus(0.142, 0.016, 22, 8, darkTrim), 0, 0.136, 0.114)
    ]), goggleCol, 0.96);

    const headlamp = createNode('headlamp',  mergeMeshes([
      makeBevelBox(0, 0.214, -0.146, 0.068, 0.036, 0.034, 0.010, darkTrim),
      makeDomeMesh(0.018, 0.018, 0.012, 0.214, 8, 10, [1.4, 1.4, 1.4])
    ]), lampCol, 0.92);

    // 8. Arms & forearms: 20-seg sculpted sleeves with rounded deltoid caps, elbow pads, wrist gauntlets & pass pocket
    const mkArm = () => mergeMeshes([
      makeLoft([
        { y: -0.265, rx: 0.066, rz: 0.068, backZ: 0.072 },
        { y: -0.145, rx: 0.076, rz: 0.078, t: panelShade },
        { y: -0.020, rx: 0.088, rz: 0.090 },
        { y:  0.040, rx: 0.072, rz: 0.074 }
      ], 20),
      makeDomeMesh(0.084, 0.076, 0.084, 0.008, 8, 14, panelShade) // rounded deltoid cap sealing shoulder joint
    ]);
    const mkFore = (isLeft) => {
      const parts = [
        makeLoft([
          { y: -0.205, rx: 0.058, rz: 0.060 },
          { y: -0.140, rx: 0.064, rz: 0.066, t: panelShade }, // crease fold
          { y: -0.050, rx: 0.068, rz: 0.070 },
          { y:  0.025, rx: 0.066, rz: 0.068 }
        ], 20),
        makeBevelBox(0, -0.012, 0.058, 0.074, 0.078, 0.028, 0.012, darkTrim), // articulated elbow reinforcement pad
        makeBevelBox(0, -0.188, 0, 0.118, 0.032, 0.122, 0.008, darkTrim)     // Velcro storm wrist gauntlet
      ];
      if (isLeft) parts.push(makeBevelBox(-0.064, -0.118, -0.006, 0.018, 0.056, 0.044, 0.005, darkTrim)); // lift-pass pocket
      return mergeMeshes(parts);
    };
    const lUpperArm = createNode('lUpperArm', mkArm(), jacketCol, 0.18);
    const lForearm  = createNode('lForearm',  mkFore(true), jacketCol, 0.18);
    const lGlove    = createNode('lGlove',    makeGloveMesh(), gloveCol, 0.26);
    const lPole     = createNode('lPole',     makePoleMesh(), poleCol, 0.82);

    const rUpperArm = createNode('rUpperArm', mkArm(), jacketCol, 0.18);
    const rForearm  = createNode('rForearm',  mkFore(false), jacketCol, 0.18);
    const rGlove    = createNode('rGlove',    makeGloveMesh(), gloveCol, 0.26);
    const rPole     = createNode('rPole',     makePoleMesh(), poleCol, 0.82);

    // 9. Legs: 22-seg baggy freeride ski pants with sculpted quad drape, zippered cargo pockets & articulated knee pleats
    const mkThigh = (side) => mergeMeshes([
      makeLoft([
        { y: -0.390, rx: 0.102, rz: 0.108, frontZ: 0.116 },
        { y: -0.250, rx: 0.116, rz: 0.122, frontZ: 0.128, t: panelShade },
        { y: -0.110, rx: 0.126, rz: 0.130, frontZ: 0.136 },
        { y:  0.040, rx: 0.120, rz: 0.122 }
      ], 22),
      makeBevelBox(side * 0.112, -0.175, 0.005, 0.040, 0.145, 0.112, 0.014, panelShade), // cargo pocket
      makeBevelBox(side * 0.130, -0.115, 0.005, 0.014, 0.022, 0.092, 0.004, darkTrim),   // pocket flap zip
      makeBevelBox(0, -0.352, -0.096, 0.122, 0.092, 0.036, 0.014, panelShade),           // articulated knee gusset
      makeBevelBox(0, -0.320, -0.110, 0.098, 0.016, 0.016, 0.004, darkTrim),             // upper knee pleat
      makeBevelBox(0, -0.382, -0.108, 0.098, 0.016, 0.016, 0.004, darkTrim)              // lower knee pleat
    ]);
    const lThigh = createNode('lThigh', mkThigh(-1), pantsCol, 0.14);
    const lShin  = createNode('lShin',  makeLowerPantMesh(), pantsCol, 0.14);
    const lBoot  = createNode('lBoot',  makeBootMesh(), bootCol, 0.56);
    const lSki   = createNode('lSki',   makeSkiMesh(), skiCol, 0.65);

    const rThigh = createNode('rThigh', mkThigh(1), pantsCol, 0.14);
    const rShin  = createNode('rShin',  makeLowerPantMesh(), pantsCol, 0.14);
    const rBoot  = createNode('rBoot',  makeBootMesh(), bootCol, 0.56);
    const rSki   = createNode('rSki',   makeSkiMesh(), skiCol, 0.65);

    root.children.push(torso, lThigh, rThigh);
    torso.localPos = [0, 0.09, 0];
    torso.children.push(collar, backpack, head, lUpperArm, rUpperArm);

    backpack.localPos = [0, 0, 0.10];
    head.localPos = [0, 0.53, -0.01];
    goggles.localPos = [0, 0, -0.105];
    head.children.push(face, goggles, headlamp);

    lUpperArm.localPos = [-0.23, 0.44, 0];
    lUpperArm.children.push(lForearm);
    lForearm.localPos = [0, -0.25, 0];
    lForearm.children.push(lGlove);
    lGlove.localPos = [0, -0.21, 0];
    lGlove.children.push(lPole);
    lPole.localPos = [0, -0.03, -0.03];

    rUpperArm.localPos = [0.23, 0.44, 0];
    rUpperArm.children.push(rForearm);
    rForearm.localPos = [0, -0.25, 0];
    rForearm.children.push(rGlove);
    rGlove.localPos = [0, -0.21, 0];
    rGlove.children.push(rPole);
    rPole.localPos = [0, -0.03, -0.03];

    lThigh.localPos = [-0.135, -0.04, 0];
    lThigh.children.push(lShin);
    lShin.localPos = [0, -0.38, 0];
    lShin.children.push(lBoot);
    lBoot.localPos = [0, -0.27, 0];
    lBoot.children.push(lSki);
    lSki.localPos = [0, -0.164, -0.059];
    lSki.localRot = [0, 0, 0];

    rThigh.localPos = [0.135, -0.04, 0];
    rThigh.children.push(rShin);
    rShin.localPos = [0, -0.38, 0];
    rShin.children.push(rBoot);
    rBoot.localPos = [0, -0.27, 0];
    rBoot.children.push(rSki);
    rSki.localPos = [0, -0.164, -0.059];
    rSki.localRot = [0, 0, 0];

    const lSkiAcc = createNode('lSkiAcc', makeSkiAccentMesh('classic'), trimCol, 0.78);
    const rSkiAcc = createNode('rSkiAcc', makeSkiAccentMesh('classic'), trimCol, 0.78);
    lSki.children.push(lSkiAcc);
    rSki.children.push(rSkiAcc);

    const board = createNode('board', makeBoardMesh('twin'), [0.16, 0.21, 0.28], 0.70);
    const boardAcc = createNode('boardAcc', makeBoardAccentMesh('twin'), [0.90, 0.36, 0.20], 0.80);
    board.hidden = true;
    boardAcc.hidden = true;
    board.children.push(boardAcc);
    root.children.push(board);

    // ===== 11 SCULPTED 3D CHARACTER ARCHETYPES =====
    const goldT = [1.0, 0.82, 0.28], silverT = [0.85, 0.88, 0.94], woodT = [0.55, 0.34, 0.18], furT = [0.88, 0.86, 0.82];
    const crimsonT = [0.85, 0.16, 0.22], cyanGlow = [0.25, 1.35, 1.45], flameGlow = [1.4, 0.75, 0.2];

    // 1. Explorateur (knitted beanie cuff + pom-pom + expedition pack with sleeping roll & ice-axe)
    const accPom = createNode('accPom', mergeMeshes([
      makeDomeMesh(0.058, 0.058, 0.058, 0.295, 8, 12, W),
      translateMesh(makeTorus(0.136, 0.028, 18, 8, [0.90, 0.92, 0.95]), 0, 0.175, 0)
    ]), [0.94, 0.96, 0.99], 0.14);
    const accRoll = createNode('accRoll', mergeMeshes([
      makeBevelBox(0, 0.27, 0.18, 0.33, 0.38, 0.17, 0.04, W),
      translateMesh(rotMeshZ(makeCapsule(0.075, 0.075, -0.21, 0.21, 12, [0.32, 0.56, 0.44]), Math.PI * 0.5), 0, 0.49, 0.19),
      rotMeshZ(makeCapsule(0.014, 0.012, -0.32, 0.32, 8, silverT), 0.48),
      translateMesh(rotMeshZ(makeBevelBox(0, 0.30, 0.29, 0.19, 0.028, 0.024, 0.006, silverT), 0.48), -0.14, 0.23, 0)
    ]), [0.78, 0.56, 0.26], 0.22);
    accRoll.localPos = [0, 0.02, 0.02];

    // 2. Pilote (aero dorsal helmet fin + chin guard + twin-turbine jetpack with glowing rings & swept wings)
    const accPilotHead = createNode('accPilotHead', mergeMeshes([
      makeBevelBox(0, 0.235, 0.02, 0.028, 0.105, 0.23, 0.010, W),
      makeBevelBox(0, 0.068, -0.125, 0.175, 0.052, 0.065, 0.016, darkTrim)
    ]), [0.95, 0.50, 0.14], 0.78);
    const accPilotPack = createNode('accPilotPack', mergeMeshes([
      makeBevelBox(0, 0.28, 0.165, 0.27, 0.35, 0.12, 0.03, W),
      translateMesh(makeLimbMesh(0.050, 0.050, 0.062, 0.062, 0.02, 0.22, 12, silverT), -0.095, 0.04, 0.20),
      translateMesh(makeLimbMesh(0.050, 0.050, 0.062, 0.062, 0.02, 0.22, 12, silverT),  0.095, 0.04, 0.20),
      translateMesh(makeTorus(0.045, 0.010, 14, 6, flameGlow), -0.095, 0.03, 0.20),
      translateMesh(makeTorus(0.045, 0.010, 14, 6, flameGlow),  0.095, 0.03, 0.20),
      rotMeshZ(makeBevelBox(-0.25, 0.31, 0.19, 0.28, 0.026, 0.22, 0.008, W), 0.32),
      rotMeshZ(makeBevelBox( 0.25, 0.31, 0.19, 0.28, 0.026, 0.22, 0.008, W), -0.32)
    ]), [0.20, 0.23, 0.28], 0.72);

    // 3. Ronin Samouraï (curved kabuto + crescent horns + menpo mask + layered sode pauldrons + twin katanas)
    const accKabuto = createNode('accKabuto', mergeMeshes([
      makeBevelBox(0, 0.11, 0.04, 0.34, 0.038, 0.31, 0.012, darkTrim),
      makeBevelBox(0, 0.05, 0.14, 0.28, 0.085, 0.042, 0.012, darkTrim),
      translateMesh(rotMeshZ(makeCone(0.024, 0.018, 0, 0.23, 10, goldT), 0.54), -0.08, 0.19, -0.11),
      translateMesh(rotMeshZ(makeCone(0.024, 0.018, 0, 0.23, 10, goldT), -0.54),  0.08, 0.19, -0.11),
      makeDomeMesh(0.034, 0.034, 0.022, 0.20, 8, 12, goldT),
      makeBevelBox(0, 0.06, -0.135, 0.14, 0.055, 0.04, 0.014, crimsonT) // menpo mask
    ]), [0.94, 0.76, 0.24], 0.92);
    const accKatanas = createNode('accKatanas', mergeMeshes([
      rotMeshZ(makeCapsule(0.016, 0.012, -0.46, 0.52, 8, darkTrim), 0.58),
      rotMeshZ(makeCapsule(0.016, 0.012, -0.46, 0.52, 8, darkTrim), -0.58),
      translateMesh(rotMeshZ(makeLimbMesh(0.042, 0.032, 0.042, 0.032, -0.01, 0.01, 10, goldT), 0.58), -0.22, 0.50, 0.18),
      translateMesh(rotMeshZ(makeLimbMesh(0.042, 0.032, 0.042, 0.032, -0.01, 0.01, 10, goldT), -0.58),  0.22, 0.50, 0.21),
      makeBevelBox(-0.27, 0.42, 0, 0.14, 0.11, 0.22, 0.022, W),
      makeBevelBox( 0.27, 0.42, 0, 0.14, 0.11, 0.22, 0.022, W),
      makeBevelBox(-0.28, 0.34, 0, 0.13, 0.055, 0.20, 0.014, goldT),
      makeBevelBox( 0.28, 0.34, 0, 0.13, 0.055, 0.20, 0.014, goldT)
    ]), [0.16, 0.17, 0.20], 0.80);

    // 4. Cosmonaute (EVA bubble helmet + neck ring + gold visor + PLSS pack with twin O2 tanks & chest module)
    const accAstroHead = createNode('accAstroHead', mergeMeshes([
      makeDomeMesh(0.168, 0.168, 0.168, 0.14, 10, 16, W),
      translateMesh(makeTorus(0.148, 0.022, 18, 8, silverT), 0, 0.025, 0)
    ]), [0.95, 0.97, 1.0], 0.80);
    const accAstroVisor = createNode('accAstroVisor', makeDomeMesh(0.138, 0.098, 0.088, 0.145, 10, 14, [1.05, 0.95, 0.75]), [0.96, 0.74, 0.20], 1.0);
    accAstroVisor.localPos = [0, 0, -0.105];
    const accAstroPack = createNode('accAstroPack', mergeMeshes([
      makeBevelBox(0, 0.28, 0.19, 0.36, 0.46, 0.20, 0.04, W),
      translateMesh(makeCapsule(0.060, 0.060, 0.10, 0.44, 12, silverT), -0.11, 0, 0.29),
      translateMesh(makeCapsule(0.060, 0.060, 0.10, 0.44, 12, silverT),  0.11, 0, 0.29),
      makeCapsule(0.010, 0.010, 0.48, 0.78, 8, silverT),
      makeBevelBox(0, 0.30, -0.155, 0.20, 0.14, 0.065, 0.018, W),
      makeDomeMesh(0.018, 0.018, 0.012, 0.32, 6, 8, cyanGlow)
    ]), [0.92, 0.94, 0.98], 0.62);

    // 5. Roi des Sommets (8-point sculpted golden crown with ruby/sapphire gems + ermine pauldrons + flowing cape)
    const crownParts = [translateMesh(makeTorus(0.135, 0.022, 18, 8, W), 0, 0.24, 0)];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rx = Math.cos(a) * 0.132, rz = Math.sin(a) * 0.132;
      const h = (i % 2 === 0) ? 0.12 : 0.08;
      crownParts.push(translateMesh(makeCone(0.022, 0.022, 0, h, 8, W), rx, 0.25, rz));
      crownParts.push(makeDomeMesh(0.016, 0.016, 0.016, 0.245, 6, 8, i % 2 === 0 ? [1.2, 0.2, 0.3] : [0.2, 0.7, 1.3]));
    }
    const accCrown = createNode('accCrown', mergeMeshes(crownParts), [0.96, 0.78, 0.22], 0.98);
    const accCape = createNode('accCape', mergeMeshes([
      makeBevelBox(-0.25, 0.0, -0.12, 0.15, 0.095, 0.22, 0.026, goldT),
      makeBevelBox( 0.25, 0.0, -0.12, 0.15, 0.095, 0.22, 0.026, goldT),
      makeBevelBox(0, 0.02, 0.06, 0.40, 0.08, 0.12, 0.025, furT)
    ]), [0.68, 0.10, 0.16], 0.28);
    accCape.localPos = [0, 0.45, 0.13];

    // 6. Park / Freestyler (oversized beanie/hood + over-ear headphones + neck scarf)
    const accParkHead = createNode('accParkHead', mergeMeshes([
      makeDomeMesh(0.152, 0.155, 0.155, 0.145, 10, 14, W),
      translateMesh(makeTorus(0.148, 0.016, 16, 8, darkTrim), 0, 0.15, 0.01),
      makeCapsule(0.045, 0.045, 0.09, 0.16, 10, darkTrim), // earcup base
      translateMesh(makeDomeMesh(0.028, 0.046, 0.046, 0.13, 8, 10, crimsonT), -0.148, 0, 0),
      translateMesh(makeDomeMesh(0.028, 0.046, 0.046, 0.13, 8, 10, crimsonT),  0.148, 0, 0)
    ]), [0.18, 0.20, 0.24], 0.35);
    const accParkPack = createNode('accParkPack', mergeMeshes([
      makeDomeMesh(0.16, 0.11, 0.12, 0.42, 8, 12, W), // baggy hood fold on back
      translateMesh(makeTorus(0.165, 0.042, 16, 8, crimsonT), 0, 0.49, 0) // neck gaiter
    ]), [0.16, 0.18, 0.22], 0.16);

    // 7. Racing (full-face aero chin guard + dorsal aero speed hump + racing chest stripes)
    const accRaceHead = createNode('accRaceHead', mergeMeshes([
      makeBevelBox(0, 0.072, -0.125, 0.185, 0.068, 0.085, 0.022, W),
      makeBevelBox(0, 0.15,  0.115, 0.14, 0.10, 0.14, 0.032, W), // rear aero tail
      makeBevelBox(0, 0.26,  0.00, 0.045, 0.025, 0.22, 0.010, [1.2, 1.2, 1.2])
    ]), [0.95, 0.96, 0.98], 0.85);
    const accRacePack = createNode('accRacePack', mergeMeshes([
      makeDomeMesh(0.12, 0.22, 0.085, 0.34, 8, 12, W), // aero spine protector
      makeBevelBox(-0.07, 0.26, -0.126, 0.032, 0.42, 0.016, 0.005, [1.2, 1.2, 1.2]),
      makeBevelBox( 0.07, 0.26, -0.126, 0.032, 0.42, 0.016, 0.005, [1.2, 1.2, 1.2])
    ]), [0.14, 0.16, 0.20], 0.72);

    // 8. Cyber Runner (armored LED visor + neon spine rig + shoulder nodes)
    const accCyberHead = createNode('accCyberHead', mergeMeshes([
      makeBevelBox(0, 0.135, -0.135, 0.23, 0.048, 0.055, 0.014, cyanGlow),
      makeBevelBox(0, 0.24,  -0.02, 0.18, 0.032, 0.24, 0.012, darkTrim)
    ]), [0.18, 0.92, 0.98], 0.98);
    const accCyberPack = createNode('accCyberPack', mergeMeshes([
      makeBevelBox(0, 0.26, 0.14, 0.12, 0.40, 0.075, 0.020, darkTrim),
      makeCapsule(0.018, 0.018, 0.08, 0.44, 8, cyanGlow),
      makeBevelBox(-0.23, 0.44, 0, 0.09, 0.05, 0.16, 0.016, cyanGlow),
      makeBevelBox( 0.23, 0.44, 0, 0.09, 0.05, 0.16, 0.016, cyanGlow)
    ]), [0.18, 0.92, 0.98], 0.95);

    // 9. Viking (fur-lined shoulder mantle + curved horned Norse helmet + round bossed shield on back)
    const accVikingHead = createNode('accVikingHead', mergeMeshes([
      translateMesh(makeTorus(0.142, 0.018, 18, 8, silverT), 0, 0.14, 0),
      translateMesh(rotMeshZ(makeCone(0.030, 0.028, 0, 0.19, 10, furT), 0.72), -0.12, 0.19, 0),
      translateMesh(rotMeshZ(makeCone(0.030, 0.028, 0, 0.19, 10, furT), -0.72),  0.12, 0.19, 0),
      makeBevelBox(0, 0.12, -0.138, 0.034, 0.075, 0.024, 0.008, silverT) // nasal guard
    ]), [0.74, 0.78, 0.84], 0.65);
    const accVikingPack = createNode('accVikingPack', mergeMeshes([
      makeBevelBox(0, 0.44, 0.02, 0.50, 0.11, 0.24, 0.038, furT), // fur mantle
      translateMesh(rotMeshX(makeLimbMesh(0.24, 0.24, 0.24, 0.24, -0.016, 0.016, 18, woodT), Math.PI * 0.5), 0, 0.26, 0.17), // round shield
      translateMesh(rotMeshX(makeTorus(0.23, 0.018, 18, 8, silverT), Math.PI * 0.5), 0, 0.26, 0.17), // iron rim
      makeDomeMesh(0.065, 0.065, 0.045, 0.26, 8, 12, silverT) // shield boss
    ]), [0.68, 0.52, 0.36], 0.42);

    // 10. Shinobi Ninja (wrapped hood & mask + flowing scarf + single back katana)
    const accNinjaHead = createNode('accNinjaHead', mergeMeshes([
      makeBevelBox(0, 0.07, -0.128, 0.18, 0.08, 0.065, 0.025, darkTrim), // face mask
      translateMesh(makeTorus(0.140, 0.016, 18, 8, crimsonT), 0, 0.20, 0) // headband
    ]), [0.14, 0.15, 0.18], 0.24);
    const accNinjaPack = createNode('accNinjaPack', mergeMeshes([
      translateMesh(makeTorus(0.160, 0.036, 16, 8, crimsonT), 0, 0.48, 0), // scarf collar
      rotMeshZ(makeCapsule(0.016, 0.012, -0.44, 0.52, 8, darkTrim), 0.52), // single katana
      translateMesh(rotMeshZ(makeLimbMesh(0.040, 0.030, 0.040, 0.030, -0.01, 0.01, 10, goldT), 0.52), -0.20, 0.48, 0.17)
    ]), [0.14, 0.15, 0.18], 0.45);

    // 11. Celestial / Secret (floating halo + prism visor + 6 sculpted energy wing-blades)
    const accCelestialHead = createNode('accCelestialHead', mergeMeshes([
      translateMesh(makeTorus(0.175, 0.016, 22, 10, [1.4, 1.4, 1.4]), 0, 0.34, 0), // floating halo
      makeBevelBox(0, 0.132, -0.135, 0.23, 0.048, 0.055, 0.014, cyanGlow),
      translateMesh(rotMeshZ(makeCone(0.022, 0.018, 0, 0.13, 8, goldT), 0.45), -0.135, 0.18, -0.02),
      translateMesh(rotMeshZ(makeCone(0.022, 0.018, 0, 0.13, 8, goldT), -0.45), 0.135, 0.18, -0.02)
    ]), [0.22, 0.92, 0.98], 0.98);
    const wingParts = [
      makeDomeMesh(0.065, 0.095, 0.055, 0.34, 8, 12, [1.4, 1.4, 1.4]),
      makeBevelBox(0, 0.32, 0.15, 0.16, 0.34, 0.06, 0.018, goldT)
    ];
    for (let s = -1; s <= 1; s += 2) {
      wingParts.push(translateMesh(rotMeshZ(makeBevelBox(0, 0, 0, 0.045, 0.56, 0.028, 0.010, [1.4, 1.4, 1.4]), s * 0.72), s * 0.30, 0.46, 0.18));
      wingParts.push(translateMesh(rotMeshZ(makeBevelBox(0, 0, 0, 0.040, 0.46, 0.024, 0.008, goldT), s * 1.02), s * 0.36, 0.35, 0.19));
      wingParts.push(translateMesh(rotMeshZ(makeBevelBox(0, 0, 0, 0.034, 0.36, 0.022, 0.008, [1.4, 1.4, 1.4]), s * 1.30), s * 0.32, 0.24, 0.20));
    }
    const accCelestialPack = createNode('accCelestialPack', mergeMeshes(wingParts), [0.22, 0.92, 0.98], 0.98);

    // Dynamic Cloth Physics Helper (double-sided subdivided grid, spring-chain + wave + inertia)
    function makeClothNode(name, rows, cols, wTop, wBot, len, color, spec, hemTint = W) {
      const nVerts = rows * cols * 2;
      const verts = new Float32Array(nVerts * 9);
      const indices = [];
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
          indices.push(a, d, b, b, d, e);
          const f = rows * cols;
          indices.push(f + a, f + b, f + d, f + b, f + e, f + d);
        }
      }
      const node = createNode(name, { vertices: verts, indices: new Uint16Array(indices) }, color, spec);
      node.dynamic = true;
      node.cloth = {
        rows, cols, wTop, wBot, len, segLen: len / (rows - 1), hemTint,
        rx: new Float32Array(rows), ry: new Float32Array(rows), rz: new Float32Array(rows),
        vx: new Float32Array(rows), vy: new Float32Array(rows), vz: new Float32Array(rows)
      };
      for (let r = 0; r < rows; r++) {
        node.cloth.ry[r] = -r * node.cloth.segLen;
        node.cloth.rz[r] = r * 0.015;
      }
      stepClothNode(node, 0.016, 0, 0.4, 0, 0, 0.2);
      return node;
    }

    function stepClothNode(node, dt, t, windZ, windY, swayX, flutter) {
      const cl = node.cloth;
      if (!cl) return;
      const h = Math.min(0.033, Math.max(0.004, dt || 0.016));
      const { rows, cols, wTop, wBot, segLen, hemTint, rx, ry, rz, vx, vy, vz } = cl;
      rx[0] = 0; ry[0] = 0; rz[0] = 0;
      const damp = Math.exp(-5.8 * h);
      for (let r = 1; r < rows; r++) {
        const u = r / (rows - 1);
        const wave = Math.sin(t * (7.5 + windZ * 0.9) - r * 0.92) * flutter * u;
        const ax = swayX * u + Math.cos(t * 5.2 - r * 0.7) * flutter * 0.55 * u;
        const ay = -9.8 + windY * u + Math.abs(wave) * 1.4;
        const az = windZ * (0.65 + 0.65 * u) + wave * 1.35;
        vx[r] = (vx[r] + ax * h) * damp;
        vy[r] = (vy[r] + ay * h) * damp;
        vz[r] = (vz[r] + az * h) * damp;
        rx[r] += vx[r] * h;
        ry[r] += vy[r] * h;
        rz[r] += vz[r] * h;
      }
      // Distance & back-collision constraints
      for (let iter = 0; iter < 3; iter++) {
        for (let r = 1; r < rows; r++) {
          const dx = rx[r] - rx[r - 1], dy = ry[r] - ry[r - 1], dz = rz[r] - rz[r - 1];
          const d = Math.hypot(dx, dy, dz) || 0.001;
          const diff = (d - segLen) / d;
          rx[r] -= dx * diff;
          ry[r] -= dy * diff;
          rz[r] -= dz * diff;
          if (rz[r] < 0.015) rz[r] = 0.015;
        }
      }
      // Rebuild vertex positions, smooth normals, and hem tint
      const verts = node.mesh.vertices;
      const halfPts = rows * cols;
      for (let r = 0; r < rows; r++) {
        const u = r / (rows - 1);
        const hw = (wTop + (wBot - wTop) * u) * 0.5;
        const rPrev = Math.max(0, r - 1), rNext = Math.min(rows - 1, r + 1);
        const ty = ry[rNext] - ry[rPrev], tz = rz[rNext] - rz[rPrev];
        const tLen = Math.hypot(ty, tz) || 1;
        const ny = tz / tLen, nz = -ty / tLen;
        const tc = r >= rows - 2 ? hemTint : W;
        const curl = Math.sin(t * 6.5 - r * 0.85) * 0.018 * flutter * u;
        for (let c = 0; c < cols; c++) {
          const cu = (c / (cols - 1)) * 2 - 1; // -1..1
          const x = rx[r] + cu * hw;
          const y = ry[r];
          const z = rz[r] + Math.abs(cu) * 0.025 + cu * curl;
          const idxF = (r * cols + c) * 9;
          const idxB = (halfPts + r * cols + c) * 9;
          verts[idxF] = x; verts[idxF + 1] = y; verts[idxF + 2] = z;
          verts[idxF + 3] = 0; verts[idxF + 4] = ny; verts[idxF + 5] = nz;
          verts[idxF + 6] = tc[0]; verts[idxF + 7] = tc[1]; verts[idxF + 8] = tc[2];
          verts[idxB] = x; verts[idxB + 1] = y; verts[idxB + 2] = z;
          verts[idxB + 3] = 0; verts[idxB + 4] = -ny; verts[idxB + 5] = -nz;
          verts[idxB + 6] = tc[0]; verts[idxB + 7] = tc[1]; verts[idxB + 8] = tc[2];
        }
      }
      if (node.vbo && node.gl) {
        node.gl.bindBuffer(node.gl.ARRAY_BUFFER, node.vbo);
        node.gl.bufferSubData(node.gl.ARRAY_BUFFER, 0, verts);
      }
    }

    const accCapeCloth = makeClothNode('accCapeCloth', 8, 7, 0.38, 0.56, 0.86, [0.68, 0.10, 0.16], 0.28, goldT);
    accCapeCloth.localPos = [0, 0.44, 0.14];

    const accNinjaScarf = makeClothNode('accNinjaScarf', 7, 4, 0.068, 0.092, 0.58, [0.85, 0.16, 0.22], 0.24, [0.95, 0.28, 0.32]);
    accNinjaScarf.localPos = [0.06, 0.47, 0.14];

    const accVikingCloak = makeClothNode('accVikingCloak', 7, 6, 0.34, 0.44, 0.64, [0.24, 0.19, 0.16], 0.20, furT);
    accVikingCloak.localPos = [0, 0.43, 0.13];

    for (const n of [accPom, accPilotHead, accKabuto, accAstroHead, accAstroVisor, accCrown, accParkHead, accRaceHead, accCyberHead, accVikingHead, accNinjaHead, accCelestialHead]) {
      n.hidden = true; n.goProHide = true; head.children.push(n);
    }
    for (const n of [accRoll, accPilotPack, accKatanas, accAstroPack, accCape, accCapeCloth, accParkPack, accRacePack, accCyberPack, accVikingPack, accVikingCloak, accNinjaPack, accNinjaScarf, accCelestialPack]) {
      n.hidden = true; n.goProHide = true; torso.children.push(n);
    }
    for (const n of [head, face, goggles, headlamp, torso, collar, backpack]) n.goProHide = true;
    for (const n of [headlamp, collar, lGlove, rGlove, lPole, rPole, lSkiAcc, rSkiAcc, boardAcc, face, goggles]) n.lodSkip = true;

    const allNodes = [];
    function upload(node) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, node.mesh.vertices, node.dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, node.mesh.indices, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24);
      gl.bindVertexArray(null);
      node.vao = vao;
      if (node.dynamic) { node.vbo = vbo; node.gl = gl; }
      node.indexCount = node.mesh.indices.length;
      allNodes.push(node);
      for (const ch of node.children) upload(ch);
    }
    upload(root);

    function uploadMesh(mesh) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      pglCheck: {
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24);
      }
      gl.bindVertexArray(null);
      return { vao, indexCount: mesh.indices.length };
    }

    const skiMeshes = {};
    const skiAccMeshes = {};
    for (const sh of ['classic', 'fat', 'race', 'park', 'exped', 'carve_pro', 'winged', 'plasma', 'celestial']) {
      skiMeshes[sh] = uploadMesh(makeSkiMesh(sh));
      skiAccMeshes[sh] = uploadMesh(makeSkiAccentMesh(sh));
    }
    const boardMeshes = {};
    const boardAccMeshes = {};
    for (const sh of ['twin', 'park', 'swallow', 'pow_fish', 'carve', 'alpine_pro', 'winged', 'plasma', 'celestial']) {
      boardMeshes[sh] = uploadMesh(makeBoardMesh(sh));
      boardAccMeshes[sh] = uploadMesh(makeBoardAccentMesh(sh));
    }

    const tempMat = AlpineMath.mat4Create();
    const baseMat = AlpineMath.mat4Create();
    const poseBuf = new Float32Array(ANIM_CH);
    const tmpBuf = new Float32Array(ANIM_CH);
    const anim = {
      knee: 0.36, lean: -0.22, twist: 0, edge: 0, tumble: 0,
      airStyle: 0, grindBlend: 0, capeFlap: 0, idleTime: 0,
      grabBlend: 0,
      pyOff: 0,
      rootRx: 0, rootRy: 0, rootRz: 0,
      torsoRx: -0.22, torsoRy: 0, torsoRz: 0,
      headRx: 0.14, headRy: 0,
      lTx: 0.28, lTy: 0, lTz: 0,
      rTx: 0.28, rTy: 0, rTz: 0,
      lSx: -0.50, rSx: -0.50,
      lSkp: 0, rSkp: 0, lSky: 0, rSky: 0,
      lArmX: 0.30, rArmX: 0.30, lArmZ: -0.34, rArmZ: 0.34, lFore: 0.84, rFore: 0.84, pole: -1.05,
      // Transition & multi-variant cycling state (0..3 per category)
      wasGrounded: true, wasTuck: false, wasBrake: false, wasGrinding: false, wasTumbling: false,
      prevCarveDir: 0,
      jumpVar: 0, landVar: 0, carveVar: 0, tuckVar: 0, brakeVar: 0, grindVar: 0, idleVar: 0, tumbleVar: 0,
      jumpTimer: 0, landTimer: 0, carveTimer: 0, tuckTimer: 0, brakeTimer: 0, grindTimer: 0, idleClipTimer: 0, tumbleTimer: 0
    };
    let skiVisualScale = 1.0;
    let isBoard = false;

    function addBufScaled(dst, src, w) {
      for (let i = 0; i < ANIM_CH; i++) dst[i] += src[i] * w;
    }

    function computeBoardAnkleFK(tx, sx, sSpread) {
      // Exact match to walk(): Ry(0)*Rx(tx)*Rz(-s) -> T(0,-0.38,0) -> Rx(sx)*Rz(+s) -> T(0,-0.27,0)
      const cs = Math.cos(sSpread), ss = Math.sin(sSpread);
      const cx = Math.cos(sx), sxS = Math.sin(sx);
      const ct = Math.cos(tx), st = Math.sin(tx);
      const p2x = 0.27 * ss;
      const p2y = -0.27 * cs * cx;
      const p2z = -0.27 * cs * sxS;
      const r2x = p2x * cs + p2y * ss;
      const r2y = -p2x * ss + p2y * cs;
      const ly = -0.38 * cs + r2y;
      const lx = -0.38 * ss + r2x;
      return [
        lx,
        -0.04 + ly * ct - p2z * st,
        ly * st + p2z * ct
      ];
    }

    function alignBootToBoardEuler(tx, sx, sSpread, duckYaw) {
      // Exact inverse of Ry(0)*Rx(tx)*Rz(-s)*Rx(sx)*Rz(+s) composed with desired board-space duckYaw
      // In math.js col-major: col0=(c, -s, 0), col1=(s, c, 0) for Rz; col1=(0, c, s), col2=(0, -s, c) for Rx
      const rotZ = (m, a) => {
        const c = Math.cos(a), s = Math.sin(a);
        const a0 = m[0], a1 = m[1], a2 = m[2], b0 = m[3], b1 = m[4], b2 = m[5];
        m[0] = a0*c + b0*s; m[1] = a1*c + b1*s; m[2] = a2*c + b2*s;
        m[3] = b0*c - a0*s; m[4] = b1*c - a1*s; m[5] = b2*c - a2*s;
      };
      const rotX = (m, a) => {
        const c = Math.cos(a), s = Math.sin(a);
        const b0 = m[3], b1 = m[4], b2 = m[5], c0 = m[6], c1 = m[7], c2 = m[8];
        m[3] = b0*c + c0*s; m[4] = b1*c + c1*s; m[5] = b2*c + c2*s;
        m[6] = c0*c - b0*s; m[7] = c1*c - b1*s; m[8] = c2*c - b2*s;
      };
      const m = [1,0,0, 0,1,0, 0,0,1];
      rotX(m, tx); rotZ(m, -sSpread); rotX(m, sx); rotZ(m, sSpread);
      // Desired boot orientation in root space: Ry(duckYaw) (col0=(cy,0,-sy), col1=(0,1,0), col2=(sy,0,cy))
      const cy = Math.cos(duckYaw), sy = Math.sin(duckYaw);
      // R = M_shin^T * Ry(duckYaw)
      const r00 = m[0]*cy - m[2]*sy, r10 = m[3]*cy - m[5]*sy, r20 = m[6]*cy - m[8]*sy;
      const r11 = m[4];
      const r02 = m[0]*sy + m[2]*cy, r12 = m[3]*sy + m[5]*cy, r22 = m[6]*sy + m[8]*cy;
      return [
        Math.asin(AlpineMath.clamp(-r12, -1, 1)),
        Math.atan2(r02, r22),
        Math.atan2(r10, r11)
      ];
    }

    function updatePose(state, dt) {
      anim.idleTime += dt;
      const spd = state.speedKmh || 0;
      const isIdle = state.grounded && spd < 2.2 && !state.tuck && !state.grinding && !(state.chargeJump > 0) && !(state.brake > 0.2);
      const isBrake = state.grounded && state.brake > 0.2 && !state.grinding;
      const isTuck = state.grounded && !!state.tuck && !isBrake && !state.grinding;
      const isCarve = state.grounded && !isIdle && !isBrake && !isTuck && !state.grinding && Math.abs(state.carveTilt || 0) > 0.16;
      const carveDir = (state.carveTilt || 0) > 0.16 ? 1 : ((state.carveTilt || 0) < -0.16 ? -1 : 0);
      const isTumble = state.tumbling > 0;
      const breath = Math.sin(anim.idleTime * 2.3) * 0.028;

      // Advance 0->1->2->3->0 variant index on every new action trigger
      if (state.grounded && !anim.wasGrounded && !isTumble) {
        anim.landVar = (anim.landVar + 1) & 3;
        anim.landTimer = 0.001;
      }
      if (!state.grounded && anim.wasGrounded) {
        anim.jumpVar = (anim.jumpVar + 1) & 3;
        anim.jumpTimer = 0.001;
      }
      if (isTuck && !anim.wasTuck) { anim.tuckVar = (anim.tuckVar + 1) & 3; anim.tuckTimer = 0; }
      if (isBrake && !anim.wasBrake) { anim.brakeVar = (anim.brakeVar + 1) & 3; anim.brakeTimer = 0; }
      if (state.grinding && !anim.wasGrinding) { anim.grindVar = (anim.grindVar + 1) & 3; anim.grindTimer = 0; }
      if (isTumble && !anim.wasTumbling) { anim.tumbleVar = (anim.tumbleVar + 1) & 3; anim.tumbleTimer = 0; }
      if (carveDir !== 0 && carveDir !== anim.prevCarveDir) {
        anim.carveVar = (anim.carveVar + 1) & 3;
        anim.carveTimer = 0;
      }

      anim.wasGrounded = !!state.grounded;
      anim.wasTuck = isTuck;
      anim.wasBrake = isBrake;
      anim.wasGrinding = !!state.grinding;
      anim.wasTumbling = isTumble;
      anim.prevCarveDir = carveDir;

      const airSpin = !state.grounded && (Math.abs(state.airYawVel || 0) > 1.0 || Math.abs(state.airPitchVel || 0) > 1.0 || (state.airTime || 0) > 0.32);
      const targetAirStyle = !state.grounded ? (airSpin ? 1.0 : Math.min(0.65, (state.airTime || 0) * 1.1)) : 0;
      const targetGrind = state.grinding ? 1.0 : 0.0;

      const targetKnee = state.grinding
        ? 0.62
        : state.grounded
          ? (state.tuck ? 0.78 : (state.chargeJump > 0 ? 0.74 + state.chargeJump * 0.28 : (isBoard ? 0.42 : 0.32) + state.compression * 0.46 + state.snowSink * 0.6 + (isIdle ? breath * 0.6 : 0)))
          : (0.48 + targetAirStyle * 0.32);

      const targetLean = state.grinding
        ? -0.20
        : state.grounded
          ? (state.tuck ? (isBoard ? -0.44 : -0.62) : (state.chargeJump > 0 ? -0.44 - state.chargeJump * 0.16 : (state.brake > 0.2 ? 0.12 : -0.18 - state.carveAbs * 0.12)))
          : (-0.18 - targetAirStyle * 0.14);

      anim.knee       = AlpineMath.damp(anim.knee, targetKnee, 14, dt);
      anim.lean       = AlpineMath.damp(anim.lean, targetLean, 12, dt);
      anim.twist      = AlpineMath.damp(anim.twist, -state.steer * 0.22 + (state.fakie ? 0.24 : 0), 12, dt);
      anim.edge       = AlpineMath.damp(anim.edge, state.carveTilt || 0, 14, dt);
      anim.tumble     = AlpineMath.damp(anim.tumble, isTumble ? 1.0 : 0, 10, dt);
      anim.airStyle   = AlpineMath.damp(anim.airStyle, targetAirStyle, 9, dt);
      anim.grindBlend = AlpineMath.damp(anim.grindBlend, targetGrind, 14, dt);

      const gt = (!state.grounded && state.grabType >= 1 && state.grabType <= 6) ? state.grabType : 0;
      const gv = gt > 0 ? ((state.grabVariant || 0) & 3) : 0;
      anim.grabBlend = AlpineMath.damp(anim.grabBlend || 0, gt > 0 ? 1 : 0, 14, dt);

      // Build additive 6-keyframe clip overlay into poseBuf (zero GC)
      poseBuf.fill(0);
      let activeAirClip = false;

      if (isTumble) {
        anim.tumbleTimer += dt;
        evalClip(TUMBLE_CLIPS[anim.tumbleVar], Math.min(1, anim.tumbleTimer / 1.05), poseBuf, 1.0, 1);
      } else if (state.grinding) {
        anim.grindTimer += dt;
        const tG = (anim.grindTimer * 0.85) % 1.0;
        evalClip(GRIND_CLIPS[anim.grindVar], tG, poseBuf, 1.0, 1);
      } else if (!state.grounded) {
        anim.jumpTimer += dt;
        if (gt > 0) {
          activeAirClip = true;
          const tRaw = state.grabAnimTime || 0;
          const phase = tRaw < 0.38
            ? (tRaw / 0.38) * 0.48
            : 0.48 + Math.sin((tRaw - 0.38) * 5.2) * 0.12 + Math.min(0.10, (tRaw - 0.38) * 0.12);
          evalClip(TRICK_CLIPS[gt - 1][gv], AlpineMath.clamp(phase, 0, 0.82), poseBuf, 1.0, 1);
        } else {
          const jPhase = Math.min(1, anim.jumpTimer / 0.92);
          evalClip(JUMP_CLIPS[anim.jumpVar], jPhase, poseBuf, 1.0, 1);
        }
      } else {
        if (isIdle) {
          anim.idleClipTimer += dt;
          if (anim.idleClipTimer >= 3.4) {
            anim.idleClipTimer -= 3.4;
            anim.idleVar = (anim.idleVar + 1) & 3;
          }
          evalClip(IDLE_CLIPS[anim.idleVar], anim.idleClipTimer / 3.4, poseBuf, 1.0, 1);
        } else if (isTuck) {
          anim.tuckTimer += dt;
          evalClip(TUCK_CLIPS[anim.tuckVar], (anim.tuckTimer * 0.55) % 1.0, poseBuf, 1.0, 1);
        } else if (isBrake) {
          anim.brakeTimer += dt;
          evalClip(BRAKE_CLIPS[anim.brakeVar], Math.min(1, anim.brakeTimer / 0.85), poseBuf, 1.0, 1);
        } else if (isCarve) {
          anim.carveTimer += dt;
          const cMirror = carveDir < 0 ? -1 : 1;
          const cScale = AlpineMath.clamp(Math.abs(state.carveTilt || 0) * 1.15, 0.25, 1.05);
          evalClip(CARVE_CLIPS[anim.carveVar], Math.min(1, anim.carveTimer / 1.15), poseBuf, cScale, cMirror);
        }
        // Blend 6-keyframe landing recovery smoothly on top right after touchdown
        if (anim.landTimer > 0) {
          anim.landTimer += dt;
          const lPhase = anim.landTimer / 0.58;
          if (lPhase >= 1.0) {
            anim.landTimer = 0;
          } else {
            evalClip(LAND_CLIPS[anim.landVar], lPhase, tmpBuf, 1.0, 1);
            addBufScaled(poseBuf, tmpBuf, 1.0 - lPhase * 0.35);
          }
        }
      }

      const fAng = (state.fakieAngle || 0) + (state.grinding ? (state.grindYaw || 1.38) : 0);
      const fCos = Math.cos(fAng);
      const idleLook = isIdle ? Math.sin(anim.idleTime * 0.72) * 0.16 : 0;

      if (isBoard) {
        // Regular stance: left foot forward, toes (-Z) aligned to board +X toe straps, heels (+Z) nestled in -X highbacks!
        const stanceYaw = -Math.PI * 0.5;
        const boardYaw = fAng + (state.brake > 0.2 ? state.brakeYaw : 0);

        // Average leg flexion so both boots ALWAYS remain squarely planted inside the two fixed board bindings
        const avgClipTx = (poseBuf[CH.ltx] + poseBuf[CH.rtx]) * 0.5;
        const avgClipSx = (poseBuf[CH.lsx] + poseBuf[CH.rsx]) * 0.5;
        const baseThigh = activeAirClip ? avgClipTx : (anim.knee * 0.76 + avgClipTx * 0.65);
        const baseShin  = activeAirClip ? avgClipSx : (-anim.knee * 1.44 + avgClipSx * 0.65);
        const tLTx = AlpineMath.clamp(baseThigh, -0.35, 1.25);
        let tLSx = AlpineMath.clamp(baseShin, -1.42, 0.08);
        // Keep combined hip+knee flexion inside [-1.30, +1.30] so boot Euler stays upright with zero gimbal flip
        if (tLTx + tLSx < -1.30) tLSx = -1.30 - tLTx;
        if (tLTx + tLSx >  1.30) tLSx =  1.30 - tLTx;

        // Edge carve rolls around root X axis (board longitudinal axis when stanceYaw = -PI/2)
        const tRootRx = isTumble ? poseBuf[CH.rx] : (state.grounded ? AlpineMath.clamp(-anim.edge * 0.42 * fCos + poseBuf[CH.rz] * 0.18 + poseBuf[CH.rx] * 0.32, -0.45, 0.45) : (-anim.edge * 0.52 * fCos + poseBuf[CH.rz] * 0.24 + poseBuf[CH.rx] * 0.38));
        const tRootRy = boardYaw + stanceYaw + poseBuf[CH.ry] * 0.45;
        const tRootRz = isTumble ? poseBuf[CH.rz] : (state.grounded ? AlpineMath.clamp(poseBuf[CH.rx] * 0.18 - poseBuf[CH.rz] * 0.14, -0.25, 0.25) : (poseBuf[CH.rx] * 0.22 - poseBuf[CH.rz] * 0.18));

        const tTorsoRx = anim.lean * 0.55 + anim.edge * 0.28 * fCos + poseBuf[CH.tx] * 0.75;
        const tTorsoRy = 0.32 + anim.twist * 0.68 + poseBuf[CH.ty] * 0.75;
        const tTorsoRz = poseBuf[CH.tz] * 0.55;
        const tHeadRx  = -anim.lean * 0.35 + poseBuf[CH.hx] * 0.65;
        const tHeadRy  = 1.24 + (state.fakie ? -2.35 : 0) + idleLook + poseBuf[CH.hy] * 0.6;

        let tLArmX = 0.14 + poseBuf[CH.lax], tRArmX = 0.14 + poseBuf[CH.rax];
        let tLArmZ = -0.78 + poseBuf[CH.laz], tRArmZ = 0.72 + poseBuf[CH.raz];
        let tLFore = 0.32 + poseBuf[CH.lf], tRFore = 0.32 + poseBuf[CH.rf];
        if (!state.grounded && !activeAirClip) {
          tLArmX += 0.42; tRArmX += 0.05; tLArmZ -= 0.18; tRArmZ += 0.32;
        } else if (isIdle) {
          tLArmZ = -0.58 + poseBuf[CH.laz] * 0.8; tRArmZ = 0.54 + poseBuf[CH.raz] * 0.8;
        }

        anim.rootRx = AlpineMath.damp(anim.rootRx, tRootRx, 14, dt);
        anim.rootRz = AlpineMath.damp(anim.rootRz, tRootRz, 14, dt);
        anim.torsoRx = AlpineMath.damp(anim.torsoRx, tTorsoRx, 12, dt);
        anim.torsoRy = AlpineMath.damp(anim.torsoRy, tTorsoRy, 12, dt);
        anim.torsoRz = AlpineMath.damp(anim.torsoRz, tTorsoRz, 12, dt);
        anim.headRx = AlpineMath.damp(anim.headRx, tHeadRx, 12, dt);
        anim.headRy = AlpineMath.damp(anim.headRy, tHeadRy, 12, dt);
        anim.lTx = AlpineMath.damp(anim.lTx, tLTx, 14, dt);
        anim.rTx = anim.lTx;
        anim.lSx = AlpineMath.damp(anim.lSx, tLSx, 14, dt);
        anim.rSx = anim.lSx;
        anim.lArmX = AlpineMath.damp(anim.lArmX, tLArmX, 12, dt);
        anim.rArmX = AlpineMath.damp(anim.rArmX, tRArmX, 12, dt);
        anim.lArmZ = AlpineMath.damp(anim.lArmZ, tLArmZ, 12, dt);
        anim.rArmZ = AlpineMath.damp(anim.rArmZ, tRArmZ, 12, dt);
        anim.lFore = AlpineMath.damp(anim.lFore, tLFore, 12, dt);
        anim.rFore = AlpineMath.damp(anim.rFore, tRFore, 12, dt);
        anim.pyOff = AlpineMath.damp(anim.pyOff, poseBuf[CH.py], 12, dt);

        // Adaptive sSpread keeps ankle X centered squarely at +/-0.25 m bindings even in deep knee bends!
        const sSpread = AlpineMath.clamp(0.305 + 0.095 * (1.0 - Math.cos(anim.lSx)), 0.305, 0.41);
        lThigh.localRot = [anim.lTx, 0, -sSpread];
        rThigh.localRot = [anim.rTx, 0,  sSpread];
        lShin.localRot  = [anim.lSx, 0,  sSpread];
        rShin.localRot  = [anim.rSx, 0, -sSpread];

        // Exact 3x3 inverse locks both boot soles 100% flat on board with natural +/-7 deg duck stance
        lBoot.localRot = alignBootToBoardEuler(anim.lTx, anim.lSx,  sSpread,  0.12);
        rBoot.localRot = alignBootToBoardEuler(anim.rTx, anim.rSx, -sSpread, -0.12);

        const ank = computeBoardAnkleFK(anim.lTx, anim.lSx, sSpread);
        const boardLocalY = ank[1] - 0.162;
        const boardLocalZ = ank[2] - 0.058;
        const crx = Math.cos(anim.rootRx), srx = Math.sin(anim.rootRx);
        const crz = Math.cos(anim.rootRz), srz = Math.sin(anim.rootRz);
        const bHeight = -(boardLocalY * crx * crz - boardLocalZ * srx);
        const groundPelvisY = bHeight - state.snowSink * 0.14;
        const pelvisY = (state.grounded ? groundPelvisY : 0.84 + anim.pyOff) - (isTumble ? 0.38 : 0) + (isIdle ? breath * 0.25 : 0);
        root.localPos = [0, pelvisY, 0];
        root.localRot = [anim.rootRx, tRootRy, anim.rootRz];

        board.localPos = [0, boardLocalY, boardLocalZ];
        board.localRot = [0, -stanceYaw, 0];

        torso.localRot = [anim.torsoRx, anim.torsoRy, anim.torsoRz];
        head.localRot  = [anim.headRx, anim.headRy, 0];
        lUpperArm.localRot = [anim.lArmX, 0.10, anim.lArmZ];
        rUpperArm.localRot = [anim.rArmX, -0.10, anim.rArmZ];
        lForearm.localRot  = [anim.lFore, 0, 0];
        rForearm.localRot  = [anim.rFore, 0, 0];
      } else {
        // Skis: rigid boot-to-ski lock (lSki/rSki stay [0,0,0] forever; all compensation on lBoot/rBoot!)
        const baseThigh = activeAirClip ? 0 : anim.knee * 0.82;
        const baseShin  = activeAirClip ? 0 : -anim.knee * 1.48;
        const tLTx = AlpineMath.clamp(baseThigh + poseBuf[CH.ltx] * (activeAirClip ? 1.0 : 0.72), -1.05, 1.55);
        const tRTx = AlpineMath.clamp(baseThigh + poseBuf[CH.rtx] * (activeAirClip ? 1.0 : 0.72), -1.05, 1.55);
        const tLTy = (!state.grounded ? poseBuf[CH.lty] : 0);
        const tRTy = (!state.grounded ? poseBuf[CH.rty] : 0);
        const tLTz = (!state.grounded ? poseBuf[CH.ltz] : 0);
        const tRTz = (!state.grounded ? poseBuf[CH.rtz] : 0);
        const tLSx = AlpineMath.clamp(baseShin + poseBuf[CH.lsx] * (activeAirClip ? 1.0 : 0.72), -2.05, 0.12);
        const tRSx = AlpineMath.clamp(baseShin + poseBuf[CH.rsx] * (activeAirClip ? 1.0 : 0.72), -2.05, 0.12);

        const tLSkp = poseBuf[CH.lskp] * (state.grounded ? 0.15 : 1.0);
        const tRSkp = poseBuf[CH.rskp] * (state.grounded ? 0.15 : 1.0);
        const tLSky = (state.brake > 0.2 ? 0.14 : 0) + (!state.grounded ? poseBuf[CH.lsky] : 0);
        const tRSky = (state.brake > 0.2 ? -0.14 : 0) + (!state.grounded ? poseBuf[CH.rsky] : 0);

        const tRootRx = poseBuf[CH.rx];
        const tRootRy = fAng + (state.brake > 0.2 ? state.brakeYaw : 0) + poseBuf[CH.ry];
        const tRootRz = isTumble ? poseBuf[CH.rz] : (state.grounded ? AlpineMath.clamp(-anim.edge * 0.34 * fCos + poseBuf[CH.rz] * 0.36, -0.36, 0.36) : (-anim.edge * 0.68 * fCos + poseBuf[CH.rz]));

        const tTorsoRx = (activeAirClip ? 0 : anim.lean) + (isIdle ? breath * 0.45 : 0) + poseBuf[CH.tx];
        const tTorsoRy = anim.twist + poseBuf[CH.ty];
        const tTorsoRz = anim.edge * 0.22 + poseBuf[CH.tz];
        const tHeadRx  = -tTorsoRx * 0.62 + poseBuf[CH.hx];
        const tHeadRy  = -tTorsoRy * 0.42 + (state.fakie ? 0.56 : 0) + idleLook + poseBuf[CH.hy];

        let tLArmX = 0.28, tRArmX = 0.28, tLArmZ = -0.32, tRArmZ = 0.32, tLFore = 0.78, tRFore = 0.78, tPole = -1.05;
        if (state.tuck && state.grounded) {
          tLArmX = 0.52; tRArmX = 0.52; tLArmZ = -0.18; tRArmZ = 0.18; tLFore = 0.96; tRFore = 0.96; tPole = -1.45;
        } else if (state.grinding) {
          tLArmX = 0.10; tRArmX = 0.10; tLArmZ = -0.10; tRArmZ = 0.10; tLFore = 0.62; tRFore = 0.62; tPole = -0.65;
        } else if (activeAirClip) {
          tLArmX = 0.0; tRArmX = 0.0; tLArmZ = 0.0; tRArmZ = 0.0; tLFore = 0.16; tRFore = 0.16; tPole = -0.82;
        } else if (!state.grounded) {
          tLArmX = 0.24; tRArmX = 0.24; tLArmZ = -0.22; tRArmZ = 0.22; tLFore = 0.46; tRFore = 0.46; tPole = -0.86;
        } else if (state.chargeJump > 0) {
          tLArmX = -0.25 - state.chargeJump * 0.32; tRArmX = -0.25 - state.chargeJump * 0.32;
          tLArmZ = -0.45; tRArmZ = 0.45; tLFore = 0.62; tRFore = 0.62;
        } else {
          const sway = Math.sin((state.runTime || anim.idleTime) * (isIdle ? 1.8 : 4.2)) * (isIdle ? 0.02 : 0.055);
          tLArmX += sway - state.steer * 0.08;
          tRArmX -= sway - state.steer * 0.08;
          tLArmZ -= state.carveAbs * 0.16;
          tRArmZ += state.carveAbs * 0.16;
        }
        tLArmX += poseBuf[CH.lax]; tRArmX += poseBuf[CH.rax];
        tLArmZ += poseBuf[CH.laz]; tRArmZ += poseBuf[CH.raz];
        tLFore += poseBuf[CH.lf];  tRFore += poseBuf[CH.rf];
        tPole  += poseBuf[CH.pol];

        anim.rootRx = AlpineMath.damp(anim.rootRx, tRootRx, 14, dt);
        anim.rootRz = AlpineMath.damp(anim.rootRz, tRootRz, 14, dt);
        anim.torsoRx = AlpineMath.damp(anim.torsoRx, tTorsoRx, 12, dt);
        anim.torsoRy = AlpineMath.damp(anim.torsoRy, tTorsoRy, 12, dt);
        anim.torsoRz = AlpineMath.damp(anim.torsoRz, tTorsoRz, 12, dt);
        anim.headRx = AlpineMath.damp(anim.headRx, tHeadRx, 12, dt);
        anim.headRy = AlpineMath.damp(anim.headRy, tHeadRy, 12, dt);
        anim.lTx = AlpineMath.damp(anim.lTx, tLTx, 14, dt);
        anim.rTx = AlpineMath.damp(anim.rTx, tRTx, 14, dt);
        anim.lTy = AlpineMath.damp(anim.lTy, tLTy, 14, dt);
        anim.rTy = AlpineMath.damp(anim.rTy, tRTy, 14, dt);
        anim.lTz = AlpineMath.damp(anim.lTz, tLTz, 14, dt);
        anim.rTz = AlpineMath.damp(anim.rTz, tRTz, 14, dt);
        anim.lSx = AlpineMath.damp(anim.lSx, tLSx, 14, dt);
        anim.rSx = AlpineMath.damp(anim.rSx, tRSx, 14, dt);
        anim.lSkp = AlpineMath.damp(anim.lSkp, tLSkp, 14, dt);
        anim.rSkp = AlpineMath.damp(anim.rSkp, tRSkp, 14, dt);
        anim.lSky = AlpineMath.damp(anim.lSky, tLSky, 14, dt);
        anim.rSky = AlpineMath.damp(anim.rSky, tRSky, 14, dt);
        anim.lArmX = AlpineMath.damp(anim.lArmX, tLArmX, 12, dt);
        anim.rArmX = AlpineMath.damp(anim.rArmX, tRArmX, 12, dt);
        anim.lArmZ = AlpineMath.damp(anim.lArmZ, tLArmZ, 12, dt);
        anim.rArmZ = AlpineMath.damp(anim.rArmZ, tRArmZ, 12, dt);
        anim.lFore = AlpineMath.damp(anim.lFore, tLFore, 12, dt);
        anim.rFore = AlpineMath.damp(anim.rFore, tRFore, 12, dt);
        anim.pole  = AlpineMath.damp(anim.pole,  tPole,  12, dt);
        anim.pyOff = AlpineMath.damp(anim.pyOff, poseBuf[CH.py], 12, dt);

        lThigh.localRot = [anim.lTx, anim.lTy, anim.lTz];
        rThigh.localRot = [anim.rTx, anim.rTy, anim.rTz];
        lShin.localRot  = [anim.lSx, 0, 0];
        rShin.localRot  = [anim.rSx, 0, 0];

        lBoot.localRot = [-(anim.lTx + anim.lSx) + anim.lSkp, anim.lSky - anim.lTy * 0.85, -anim.lTz];
        rBoot.localRot = [-(anim.rTx + anim.rSx) + anim.rSkp, anim.rSky - anim.rTy * 0.85, -anim.rTz];
        lSki.localRot  = [0, 0, 0];
        rSki.localRot  = [0, 0, 0];

        // Exact dynamic grounded leg reach including carved rootRz/rootRx so lower ski sits flush on snow!
        const lReach = 0.04 + 0.38 * Math.cos(anim.lTx) * Math.cos(anim.lTz) + 0.27 * Math.cos(anim.lTx + anim.lSx) + 0.164;
        const rReach = 0.04 + 0.38 * Math.cos(anim.rTx) * Math.cos(anim.rTz) + 0.27 * Math.cos(anim.rTx + anim.rSx) + 0.164;
        const lY = lReach * Math.cos(anim.rootRz) + 0.135 * Math.sin(anim.rootRz);
        const rY = rReach * Math.cos(anim.rootRz) - 0.135 * Math.sin(anim.rootRz);
        const groundPelvisY = Math.max(lY, rY) * Math.cos(anim.rootRx) - state.snowSink * 0.14;
        const pelvisY = (state.grounded ? groundPelvisY : 0.85 + anim.pyOff) - (isTumble ? 0.38 : 0) + (isIdle ? breath * 0.25 : 0);
        root.localPos = [0, pelvisY, 0];
        root.localRot = [anim.rootRx, tRootRy, anim.rootRz];

        torso.localRot = [anim.torsoRx, anim.torsoRy, anim.torsoRz];
        head.localRot  = [anim.headRx, anim.headRy, -anim.edge * 0.08];
        lUpperArm.localRot = [anim.lArmX, 0.16, anim.lArmZ];
        rUpperArm.localRot = [anim.rArmX, -0.16, anim.rArmZ];
        lForearm.localRot  = [anim.lFore, 0, 0];
        rForearm.localRot  = [anim.rFore, 0, 0];
        lPole.localRot     = [anim.pole, 0, 0];
        rPole.localRot     = [anim.pole, 0, 0];
      }

      if (!accCapeCloth.hidden || !accNinjaScarf.hidden || !accVikingCloak.hidden) {
        const windZ = AlpineMath.clamp(spd / 14, 0.25, 9.5) + (!state.grounded ? 1.8 : 0);
        const windY = !state.grounded ? AlpineMath.clamp(-(state.vy || 0) * 0.35, -1.5, 5.0) : 0.0;
        const swayX = -anim.edge * 2.2 - (state.steer || 0) * 1.4 - (state.airYawVel || 0) * 0.35;
        const flutter = 0.25 + AlpineMath.clamp(spd / 55, 0, 1.35) + (!state.grounded ? 0.5 : 0);
        if (!accCapeCloth.hidden) stepClothNode(accCapeCloth, dt, anim.idleTime, windZ, windY, swayX, flutter);
        if (!accNinjaScarf.hidden) stepClothNode(accNinjaScarf, dt, anim.idleTime, windZ * 1.15, windY + 0.4, swayX * 1.25, flutter * 1.2);
        if (!accVikingCloak.hidden) stepClothNode(accVikingCloak, dt, anim.idleTime, windZ * 0.85, windY * 0.8, swayX * 0.85, flutter * 0.8);
      }
    }

    function updateWorldMatrices(worldBasisMat) {
      AlpineMath.mat4Copy(baseMat, worldBasisMat);
      function walk(node, parent) {
        AlpineMath.mat4Identity(tempMat);
        AlpineMath.mat4Translate(tempMat, tempMat, node.localPos[0], node.localPos[1], node.localPos[2]);
        if (node.localRot[1]) AlpineMath.mat4RotateY(tempMat, tempMat, node.localRot[1]);
        if (node.localRot[0]) AlpineMath.mat4RotateX(tempMat, tempMat, node.localRot[0]);
        if (node.localRot[2]) AlpineMath.mat4RotateZ(tempMat, tempMat, node.localRot[2]);
        if ((node === lSki || node === rSki || node === board) && skiVisualScale !== 1.0) {
          tempMat[0] *= skiVisualScale; tempMat[5] *= skiVisualScale; tempMat[10] *= skiVisualScale;
        }
        AlpineMath.mat4Multiply(node.worldMatrix, parent, tempMat);
        for (const ch of node.children) walk(ch, node.worldMatrix);
      }
      walk(root, baseMat);
    }

    function render(gl, uModelLoc, uColorLoc, uSpecLoc, skipHeadForGoPro = false, lowLod = false) {
      for (let i = 0; i < allNodes.length; i++) {
        const n = allNodes[i];
        if (n.hidden) continue;
        if (skipHeadForGoPro && n.goProHide) continue;
        if (lowLod && n.lodSkip) continue;
        gl.uniformMatrix4fv(uModelLoc, false, n.worldMatrix);
        gl.uniform3fv(uColorLoc, n.color);
        gl.uniform1f(uSpecLoc, n.spec);
        gl.bindVertexArray(n.vao);
        gl.drawElements(gl.TRIANGLES, n.indexCount, gl.UNSIGNED_SHORT, 0);
      }
      gl.bindVertexArray(null);
    }

    function renderShadow(gl, uLightMVPLoc, lightViewProjMat, lowLod = false) {
      for (let i = 0; i < allNodes.length; i++) {
        const n = allNodes[i];
        if (n.hidden) continue;
        if (lowLod && n.lodSkip) continue;
        AlpineMath.mat4Multiply(tempMat, lightViewProjMat, n.worldMatrix);
        gl.uniformMatrix4fv(uLightMVPLoc, false, tempMat);
        gl.bindVertexArray(n.vao);
        gl.drawElements(gl.TRIANGLES, n.indexCount, gl.UNSIGNED_SHORT, 0);
      }
      gl.bindVertexArray(null);
    }

    function setAppearance(app) {
      if (!app) return;
      const c = app.char, sk = app.ski, bd = app.board, lv = app.level || 0;
      isBoard = app.gear === 'board';

      const allAcc = [
        accPom, accRoll, accPilotHead, accPilotPack, accKabuto, accKatanas,
        accAstroHead, accAstroVisor, accAstroPack, accCrown, accCape, accCapeCloth,
        accParkHead, accParkPack, accRaceHead, accRacePack,
        accCyberHead, accCyberPack, accVikingHead, accVikingPack, accVikingCloak,
        accNinjaHead, accNinjaPack, accNinjaScarf, accCelestialHead, accCelestialPack
      ];
      for (const n of allAcc) n.hidden = true;
      backpack.hidden = false;
      face.hidden = false;
      goggles.hidden = false;
      headlamp.hidden = false;

      // Toggle skis + poles vs snowboard
      lSki.hidden = isBoard; rSki.hidden = isBoard;
      lSkiAcc.hidden = isBoard; rSkiAcc.hidden = isBoard;
      lPole.hidden = isBoard; rPole.hidden = isBoard;
      board.hidden = !isBoard; boardAcc.hidden = !isBoard;

      if (c) {
        torso.color = c.jacket; lUpperArm.color = c.jacket; rUpperArm.color = c.jacket;
        lForearm.color = c.jacket; rForearm.color = c.jacket;
        root.color = c.pants; lThigh.color = c.pants; rThigh.color = c.pants;
        lShin.color = c.pants; rShin.color = c.pants;
        head.color = c.helmet;
        goggles.color = lv >= 14 ? [0.95, 0.78, 0.26] : c.goggles;

        const m = c.model || 'classic';
        if (m === 'park') { accParkHead.hidden = false; accParkPack.hidden = false; backpack.hidden = true; }
        else if (m === 'racing') { accRaceHead.hidden = false; accRacePack.hidden = false; backpack.hidden = true; }
        else if (m === 'sherpa') { accPom.hidden = false; accRoll.hidden = false; backpack.hidden = true; }
        else if (m === 'pilote') { accPilotHead.hidden = false; accPilotPack.hidden = false; backpack.hidden = true; }
        else if (m === 'cyber') { accCyberHead.hidden = false; accCyberPack.hidden = false; backpack.hidden = true; goggles.hidden = true; }
        else if (m === 'samourai') { accKabuto.hidden = false; accKatanas.hidden = false; backpack.hidden = true; }
        else if (m === 'astronaut') { accAstroHead.hidden = false; accAstroVisor.hidden = false; accAstroPack.hidden = false; backpack.hidden = true; face.hidden = true; goggles.hidden = true; headlamp.hidden = true; }
        else if (m === 'viking') { accVikingHead.hidden = false; accVikingPack.hidden = false; accVikingCloak.hidden = false; backpack.hidden = true; }
        else if (m === 'ninja') { accNinjaHead.hidden = false; accNinjaPack.hidden = false; accNinjaScarf.hidden = false; backpack.hidden = true; }
        else if (m === 'king') { accCrown.hidden = false; accCape.hidden = false; accCapeCloth.hidden = false; accCapeCloth.color = [0.68, 0.10, 0.16]; backpack.hidden = true; }
        else if (m === 'celestial') {
          accCelestialHead.hidden = false; accCelestialPack.hidden = false; accCapeCloth.hidden = false;
          accCelestialHead.color = c.goggles; accCelestialPack.color = c.goggles; accCapeCloth.color = c.jacket;
          backpack.hidden = true; goggles.hidden = true;
        }
      }
      if (sk) {
        const sh = sk.shape || 'classic';
        const sm = skiMeshes[sh] || skiMeshes.classic;
        const am = skiAccMeshes[sh] || skiAccMeshes.classic;
        lSki.vao = sm.vao; lSki.indexCount = sm.indexCount;
        rSki.vao = sm.vao; rSki.indexCount = sm.indexCount;
        lSkiAcc.vao = am.vao; lSkiAcc.indexCount = am.indexCount;
        rSkiAcc.vao = am.vao; rSkiAcc.indexCount = am.indexCount;
        lSki.color = sk.color; rSki.color = sk.color;
        lSkiAcc.color = sk.accent || trimCol; rSkiAcc.color = sk.accent || trimCol;
        const sp = Math.min(1.0, (sk.spec || 0.65) + lv * 0.015);
        lSki.spec = sp; rSki.spec = sp;
      }
      if (bd) {
        const sh = bd.shape || 'twin';
        const bm = boardMeshes[sh] || boardMeshes.twin;
        const bam = boardAccMeshes[sh] || boardAccMeshes.twin;
        board.vao = bm.vao; board.indexCount = bm.indexCount;
        boardAcc.vao = bam.vao; boardAcc.indexCount = bam.indexCount;
        board.color = bd.color;
        boardAcc.color = bd.accent || trimCol;
        board.spec = Math.min(1.0, (bd.spec || 0.70) + lv * 0.015);
      }
      const pCol = lv >= 10 ? [0.94, 0.78, 0.28] : (lv >= 4 ? [0.90, 0.94, 0.99] : poleCol);
      lPole.color = pCol; rPole.color = pCol;
      skiVisualScale = 1.0 + Math.min(20, lv) * 0.008;
    }

    function setTint(jacket, ski) {
      torso.color = jacket; lUpperArm.color = jacket; rUpperArm.color = jacket;
      lForearm.color = jacket; rForearm.color = jacket;
      lSki.color = ski; rSki.color = ski;
      board.color = ski;
    }

    function getSkiContactWorld(isLeft) {
      if (isBoard) {
        const m = board.worldMatrix;
        const ox = isLeft ? -0.09 : 0.09;
        return [m[12] + m[0] * ox, m[13] + m[1] * ox, m[14] + m[2] * ox];
      }
      const m = (isLeft ? lSki : rSki).worldMatrix;
      return [m[12], m[13], m[14]];
    }

    function getHeadlampWorld(outPos, outDir) {
      const m = head.worldMatrix;
      outPos[0] = m[12] + m[4] * 0.20 - m[8] * 0.14;
      outPos[1] = m[13] + m[5] * 0.20 - m[9] * 0.14;
      outPos[2] = m[14] + m[6] * 0.20 - m[10] * 0.14;
      const dx = -m[8] * 0.97 - m[4] * 0.24;
      const dy = -m[9] * 0.97 - m[5] * 0.24;
      const dz = -m[10] * 0.97 - m[6] * 0.24;
      const inv = 1 / (Math.hypot(dx, dy, dz) || 1);
      outDir[0] = dx * inv;
      outDir[1] = dy * inv;
      outDir[2] = dz * inv;
    }

    function setGearVisible(vis) {
      if (!vis) {
        lSki.hidden = true; rSki.hidden = true;
        lSkiAcc.hidden = true; rSkiAcc.hidden = true;
        lPole.hidden = true; rPole.hidden = true;
        board.hidden = true; boardAcc.hidden = true;
      }
    }

    function setShowcasePose(t = 0) {
      const phase = ((t || 0) * 0.28) % 1.0;
      evalClip(IDLE_CLIPS[0], phase, poseBuf, 1.0, 1);
      const lTx = 0.22 + poseBuf[CH.ltx] * 0.5;
      const rTx = 0.18 + poseBuf[CH.rtx] * 0.5;
      const lSx = -0.32 + poseBuf[CH.lsx] * 0.5;
      const rSx = -0.26 + poseBuf[CH.rsx] * 0.5;
      const lReach = 0.04 + 0.38 * Math.cos(lTx) + 0.27 * Math.cos(lTx + lSx) + 0.164;
      const rReach = 0.04 + 0.38 * Math.cos(rTx) + 0.27 * Math.cos(rTx + rSx) + 0.164;
      root.localPos = [0, Math.min(lReach, rReach), 0];
      root.localRot = [0, 0, -0.04 + poseBuf[CH.rz] * 0.4];
      lThigh.localRot = [lTx, 0, 0];
      rThigh.localRot = [rTx, 0, 0];
      lShin.localRot  = [lSx, 0, 0];
      rShin.localRot  = [rSx, 0, 0];
      lBoot.localRot  = [-(lTx + lSx), 0, 0];
      rBoot.localRot  = [-(rTx + rSx), 0, 0];
      lSki.localRot   = [0, 0, 0];
      rSki.localRot   = [0, 0, 0];
      torso.localRot  = [-0.08 + poseBuf[CH.tx], 0.04 + poseBuf[CH.ty], 0.03 + poseBuf[CH.tz]];
      head.localRot   = [0.06 + poseBuf[CH.hx], -0.04 + poseBuf[CH.hy], 0];
      lUpperArm.localRot = [0.18 + poseBuf[CH.lax], 0.08, -0.26 + poseBuf[CH.laz]];
      rUpperArm.localRot = [0.14 + poseBuf[CH.rax], -0.08, 0.26 + poseBuf[CH.raz]];
      lForearm.localRot  = [0.42 + poseBuf[CH.lf], 0, 0];
      rForearm.localRot  = [0.38 + poseBuf[CH.rf], 0, 0];
      if (!accCapeCloth.hidden) stepClothNode(accCapeCloth, 1 / 60, t, 3.6, 0.2, 0.12, 0.55);
      if (!accNinjaScarf.hidden) stepClothNode(accNinjaScarf, 1 / 60, t, 4.2, 0.3, 0.18, 0.65);
      if (!accVikingCloak.hidden) stepClothNode(accVikingCloak, 1 / 60, t, 3.2, 0.15, 0.10, 0.45);
    }

    return {
      updatePose,
      updateWorldMatrices,
      render,
      renderShadow,
      setTint,
      setAppearance,
      setGearVisible,
      setShowcasePose,
      getSkiContactWorld,
      getHeadlampWorld,
      isSnowboard: () => isBoard
    };
  }

  function createSkinPreviewer() {
    const COLS = 6, ROWS = 5, TW = 180, TH = 132;
    const ATLAS_W = COLS * TW, ATLAS_H = ROWS * TH;
    const cvs = document.createElement('canvas');
    cvs.width = ATLAS_W;
    cvs.height = ATLAS_H;

    let pgl = null;
    try {
      pgl = cvs.getContext('webgl2', {
        alpha: true,
        antialias: true,
        depth: true,
        premultipliedAlpha: true
      });
    } catch (_) {}

    if (!pgl) {
      return {
        available: false,
        renderCanvases() {},
        getSnapshotUrl() { return ''; }
      };
    }

    const PREVIEW_VS = `#version 300 es
      precision highp float;
      layout(location = 0) in vec3 aPos;
      layout(location = 1) in vec3 aNormal;
      layout(location = 2) in vec3 aTint;
      uniform mat4 uModel;
      uniform mat4 uViewProj;
      out vec3 vWorldPos;
      out vec3 vNormal;
      out vec3 vTint;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(uModel) * aNormal);
        vTint = aTint;
        gl_Position = uViewProj * wp;
      }
    `.trimStart();

    const PREVIEW_FS = `#version 300 es
      precision highp float;
      in vec3 vWorldPos;
      in vec3 vNormal;
      in vec3 vTint;
      uniform vec3 uCamPos;
      uniform vec3 uPartColor;
      uniform float uPartSpec;
      out vec4 fragColor;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 L1 = normalize(vec3(0.55, 0.72, 0.58));
        vec3 L2 = normalize(vec3(-0.65, 0.28, -0.45));
        vec3 H1 = normalize(L1 + V + vec3(0.0, 1e-5, 0.0));
        float keyDiff = max(dot(N, L1), 0.0);
        float fillDiff = max(dot(N, L2), 0.0);
        vec3 hemi = mix(vec3(0.24, 0.30, 0.42), vec3(0.76, 0.84, 0.96), clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
        float f0 = clamp(1.0 - dot(N, V), 0.0, 1.0);
        float fresnel = f0 * f0 * f0;
        float spec = pow(max(dot(N, H1), 1e-5), mix(18.0, 96.0, uPartSpec)) * (0.20 + 0.85 * uPartSpec);
        vec3 baseCol = uPartColor * vTint;
        vec3 col = baseCol * (hemi * 0.75 + vec3(1.0, 0.97, 0.92) * keyDiff * 0.88 + vec3(0.48, 0.68, 0.95) * fillDiff * 0.38);
        col += vec3(1.0, 0.98, 0.94) * spec + vec3(0.72, 0.84, 1.0) * fresnel * (0.20 + 0.45 * uPartSpec);
        fragColor = vec4(col, 1.0);
      }
    `.trimStart();

    function compile(type, src) {
      const sh = pgl.createShader(type);
      pgl.shaderSource(sh, src);
      pgl.compileShader(sh);
      if (!pgl.getShaderParameter(sh, pgl.COMPILE_STATUS)) {
        pgl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    const vs = compile(pgl.VERTEX_SHADER, PREVIEW_VS);
    const fs = compile(pgl.FRAGMENT_SHADER, PREVIEW_FS);
    const prog = (vs && fs) ? pgl.createProgram() : null;
    if (prog) {
      pgl.attachShader(prog, vs);
      pgl.attachShader(prog, fs);
      pgl.linkProgram(prog);
      pgl.deleteShader(vs);
      pgl.deleteShader(fs);
    }
    if (!prog || !pgl.getProgramParameter(prog, pgl.LINK_STATUS)) {
      if (prog) pgl.deleteProgram(prog);
      return {
        available: false,
        renderCanvases() {},
        getSnapshotUrl() { return ''; }
      };
    }

    const uModel = pgl.getUniformLocation(prog, 'uModel');
    const uViewProj = pgl.getUniformLocation(prog, 'uViewProj');
    const uCamPos = pgl.getUniformLocation(prog, 'uCamPos');
    const uPartColor = pgl.getUniformLocation(prog, 'uPartColor');
    const uPartSpec = pgl.getUniformLocation(prog, 'uPartSpec');

    function upMesh(mesh) {
      const vao = pgl.createVertexArray();
      pgl.bindVertexArray(vao);
      const vbo = pgl.createBuffer();
      pgl.bindBuffer(pgl.ARRAY_BUFFER, vbo);
      pgl.bufferData(pgl.ARRAY_BUFFER, mesh.vertices, pgl.STATIC_DRAW);
      const ibo = pgl.createBuffer();
      pgl.bindBuffer(pgl.ELEMENT_ARRAY_BUFFER, ibo);
      pgl.bufferData(pgl.ELEMENT_ARRAY_BUFFER, mesh.indices, pgl.STATIC_DRAW);
      pgl.enableVertexAttribArray(0);
      pgl.vertexAttribPointer(0, 3, pgl.FLOAT, false, 36, 0);
      pgl.enableVertexAttribArray(1);
      pgl.vertexAttribPointer(1, 3, pgl.FLOAT, false, 36, 12);
      pgl.enableVertexAttribArray(2);
      pgl.vertexAttribPointer(2, 3, pgl.FLOAT, false, 36, 24);
      pgl.bindVertexArray(null);
      return { vao, indexCount: mesh.indices.length };
    }

    const skiMeshes = {}, skiAccMeshes = {};
    for (const sh of ['classic', 'fat', 'race', 'park', 'exped', 'carve_pro', 'winged', 'plasma', 'celestial']) {
      skiMeshes[sh] = upMesh(makeSkiMesh(sh));
      skiAccMeshes[sh] = upMesh(makeSkiAccentMesh(sh));
    }
    const boardMeshes = {}, boardAccMeshes = {};
    for (const sh of ['twin', 'park', 'swallow', 'pow_fish', 'carve', 'alpine_pro', 'winged', 'plasma', 'celestial']) {
      boardMeshes[sh] = upMesh(makeBoardMesh(sh));
      boardAccMeshes[sh] = upMesh(makeBoardAccentMesh(sh));
    }
    const charModel = buildHierarchy(pgl);

    const proj = AlpineMath.mat4Create();
    const view = AlpineMath.mat4Create();
    const vp = AlpineMath.mat4Create();
    const modMat = AlpineMath.mat4Create();
    const defAcc = [0.16, 0.20, 0.26];
    let lost = false;
    cvs.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    cvs.addEventListener('webglcontextrestored', () => { lost = false; });

    const snapCache = new Map();
    const snapCvs = document.createElement('canvas');
    snapCvs.width = TW;
    snapCvs.height = TH;
    const snapCtx = snapCvs.getContext('2d');

    function drawItemInTile(col, row, item, spinAngle, timeSec) {
      if (!item) return;
      const vx = col * TW;
      const vy = ATLAS_H - (row + 1) * TH;
      pgl.viewport(vx, vy, TW, TH);
      pgl.scissor(vx, vy, TW, TH);

      const fov = 38 * AlpineMath.DEG2RAD;
      const aspect = TW / TH;
      AlpineMath.mat4Perspective(proj, fov, aspect, 0.1, 20.0);

      if (item.kind === 'ski') {
        pgl.uniform3f(uCamPos, 0, 0.28, 2.95);
        AlpineMath.mat4LookAt(view, 0, 0.28, 2.95, 0, 0.02, 0, 0, 1, 0);
        AlpineMath.mat4Multiply(vp, proj, view);
        pgl.uniformMatrix4fv(uViewProj, false, vp);

        const sh = item.shape || 'classic';
        const sm = skiMeshes[sh] || skiMeshes.classic;
        const am = skiAccMeshes[sh] || skiAccMeshes.classic;
        const acc = item.accent || defAcc;
        const sp = item.spec || 0.70;

        for (let s = -1; s <= 1; s += 2) {
          AlpineMath.mat4Identity(modMat);
          AlpineMath.mat4RotateY(modMat, modMat, spinAngle);
          AlpineMath.mat4RotateZ(modMat, modMat, 0.22);
          AlpineMath.mat4RotateX(modMat, modMat, Math.PI * 0.25);
          AlpineMath.mat4Translate(modMat, modMat, s * 0.14, -0.02, 0.07);
          pgl.uniformMatrix4fv(uModel, false, modMat);

          pgl.uniform3fv(uPartColor, item.color);
          pgl.uniform1f(uPartSpec, sp);
          pgl.bindVertexArray(sm.vao);
          pgl.drawElements(pgl.TRIANGLES, sm.indexCount, pgl.UNSIGNED_SHORT, 0);

          pgl.uniform3fv(uPartColor, acc);
          pgl.uniform1f(uPartSpec, 0.82);
          pgl.bindVertexArray(am.vao);
          pgl.drawElements(pgl.TRIANGLES, am.indexCount, pgl.UNSIGNED_SHORT, 0);
        }
        pgl.bindVertexArray(null);
      } else if (item.kind === 'board') {
        pgl.uniform3f(uCamPos, 0, 0.24, 2.42);
        AlpineMath.mat4LookAt(view, 0, 0.24, 2.42, 0, 0.02, 0, 0, 1, 0);
        AlpineMath.mat4Multiply(vp, proj, view);
        pgl.uniformMatrix4fv(uViewProj, false, vp);

        const sh = item.shape || 'twin';
        const bm = boardMeshes[sh] || boardMeshes.twin;
        const bam = boardAccMeshes[sh] || boardAccMeshes.twin;
        AlpineMath.mat4Identity(modMat);
        AlpineMath.mat4RotateY(modMat, modMat, spinAngle);
        AlpineMath.mat4RotateZ(modMat, modMat, 0.24);
        AlpineMath.mat4RotateX(modMat, modMat, Math.PI * 0.25);
        AlpineMath.mat4Translate(modMat, modMat, 0, -0.03, 0.03);
        pgl.uniformMatrix4fv(uModel, false, modMat);

        pgl.uniform3fv(uPartColor, item.color);
        pgl.uniform1f(uPartSpec, item.spec || 0.72);
        pgl.bindVertexArray(bm.vao);
        pgl.drawElements(pgl.TRIANGLES, bm.indexCount, pgl.UNSIGNED_SHORT, 0);

        pgl.uniform3fv(uPartColor, item.accent || defAcc);
        pgl.uniform1f(uPartSpec, 0.82);
        pgl.bindVertexArray(bam.vao);
        pgl.drawElements(pgl.TRIANGLES, bam.indexCount, pgl.UNSIGNED_SHORT, 0);
        pgl.bindVertexArray(null);
      } else if (item.kind === 'char') {
        pgl.uniform3f(uCamPos, 0, 1.10, 3.05);
        AlpineMath.mat4LookAt(view, 0, 1.10, 3.05, 0, 0.89, 0, 0, 1, 0);
        AlpineMath.mat4Multiply(vp, proj, view);
        pgl.uniformMatrix4fv(uViewProj, false, vp);

        charModel.setAppearance({ char: item, ski: null, board: null, gear: 'ski', level: 0 });
        charModel.setGearVisible(false);
        charModel.setShowcasePose(timeSec);
        AlpineMath.mat4Identity(modMat);
        AlpineMath.mat4RotateY(modMat, modMat, spinAngle);
        charModel.updateWorldMatrices(modMat);
        charModel.render(pgl, uModel, uPartColor, uPartSpec, false);
      }
    }

    function beginBatch() {
      pgl.disable(pgl.SCISSOR_TEST);
      pgl.viewport(0, 0, ATLAS_W, ATLAS_H);
      pgl.clearColor(0, 0, 0, 0);
      pgl.clear(pgl.COLOR_BUFFER_BIT | pgl.DEPTH_BUFFER_BIT);
      pgl.enable(pgl.DEPTH_TEST);
      pgl.enable(pgl.CULL_FACE);
      pgl.cullFace(pgl.BACK);
      pgl.enable(pgl.SCISSOR_TEST);
      pgl.useProgram(prog);
    }

    function renderCanvases(entries, timeSec = 0) {
      if (lost || !entries || !entries.length) return;
      const cap = COLS * ROWS;
      for (let base = 0; base < entries.length; base += cap) {
        const count = Math.min(cap, entries.length - base);
        beginBatch();
        for (let i = 0; i < count; i++) {
          const e = entries[base + i];
          drawItemInTile(i % COLS, (i / COLS) | 0, e.item, timeSec * 1.35 + (e.phase || 0), timeSec);
        }
        pgl.disable(pgl.SCISSOR_TEST);
        pgl.flush();
        for (let i = 0; i < count; i++) {
          const e = entries[base + i];
          const tc = e.canvas;
          if (!tc) continue;
          const ctx = e.ctx || tc.getContext('2d');
          if (!ctx) continue;
          e.ctx = ctx;
          const col = i % COLS;
          const row = (i / COLS) | 0;
          ctx.clearRect(0, 0, tc.width, tc.height);
          ctx.drawImage(cvs, col * TW, row * TH, TW, TH, 0, 0, tc.width, tc.height);
        }
      }
    }

    function getSnapshotUrl(item) {
      if (lost || !item || !snapCtx) return '';
      const key = `${item.kind}:${item.id}`;
      const cached = snapCache.get(key);
      if (cached) return cached;
      beginBatch();
      drawItemInTile(0, 0, item, 0.68, 0.5);
      pgl.disable(pgl.SCISSOR_TEST);
      pgl.flush();
      snapCtx.clearRect(0, 0, TW, TH);
      snapCtx.drawImage(cvs, 0, 0, TW, TH, 0, 0, TW, TH);
      const url = snapCvs.toDataURL('image/png');
      snapCache.set(key, url);
      return url;
    }

    return {
      available: true,
      renderCanvases,
      getSnapshotUrl
    };
  }

  return { buildHierarchy, createSkinPreviewer, ANIM_CATALOG };
})();
