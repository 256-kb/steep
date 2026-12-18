/* src/shaders.js — WebGL2 (#version 300 es) shaders with 3D toroidal snow deformation, shared CPU/GPU noise, and 5 themes */
const AlpineShaders = (() => {
  const SHARED_NOISE_GLSL = `
    float hashTex(ivec2 p) {
      return texelFetch(uNoiseTex, ivec2(p.x & 255, p.y & 255), 0).r;
    }

    float noise2D(vec2 p) {
      vec2 i = floor(p);
      vec2 f = p - i;
      vec2 u = f * f * (3.0 - 2.0 * f);
      ivec2 ip = ivec2(int(i.x), int(i.y));
      float a = hashTex(ip);
      float b = hashTex(ip + ivec2(1, 0));
      float c = hashTex(ip + ivec2(0, 1));
      float d = hashTex(ip + ivec2(1, 1));
      return (mix(mix(a, b, u.x), mix(c, d, u.x), u.y)) * 2.0 - 1.0;
    }

    float fbm2D(vec2 p) {
      float sum = 0.0;
      float amp = 0.5;
      float freq = 1.0;
      float norm = 0.0;
      for (int i = 0; i < 4; i++) {
        sum += amp * noise2D(p * freq);
        norm += amp;
        amp *= 0.5;
        freq *= 2.02;
      }
      return sum / norm;
    }

    float ridged2D(vec2 p) {
      float sum = 0.0;
      float amp = 0.5;
      float freq = 1.0;
      float norm = 0.0;
      for (int i = 0; i < 3; i++) {
        float n = 1.0 - abs(noise2D(p * freq));
        sum += amp * n * n;
        norm += amp;
        amp *= 0.5;
        freq *= 2.08;
      }
      return sum / norm;
    }

    uniform vec4 uMapA; // slope, valleyHalf, valleyWidth, valleyHeight
    uniform vec4 uMapB; // macroAmp, rollAmp, microAmp, ridgeAmp
    uniform vec4 uMapC; // kickerAmp, kickerPeriod, cliffAmp, cliffPeriod
    uniform vec4 uMapD; // rampWidth, rampSpread, rampSkipMod, openMountainFlag
    uniform vec4 uMapE; // seedPhase, curveFreq, curveAmp, splitMult

    float centerX(float z) {
      float zs = z * uMapE.y + uMapE.x;
      return (sin(zs * 0.0046) * 110.0 + sin(zs * 0.0105 + 0.8) * 38.0 + cos(zs * 0.0019) * 70.0) * uMapE.z;
    }

    float corridorSplit(float z) {
      if (uMapA.y < 18.0 || uMapE.w <= 0.01) return 0.0;
      float s = smoothstep(0.22, 0.72, sin((z * uMapE.y + uMapE.x) * 0.0108 + 0.5));
      return s * 24.0 * uMapE.w;
    }

    float corridorPisteMask(vec2 xz) {
      float cx = centerX(xz.y);
      float sp = corridorSplit(xz.y);
      float d = min(abs(xz.x - (cx - sp)), abs(xz.x - (cx + sp)));
      float hw = clamp(uMapA.y * 0.30, 8.0, 16.0);
      return 1.0 - smoothstep(hw * 0.56, hw * 0.90, d);
    }

    float openPisteMask(vec2 xz) {
      float r = length(xz);
      if (r < 24.0) return 0.0;
      float ang = atan(xz.x, -xz.y) - sin(r * 0.0045) * 0.14;
      // 4 pistes au cœur des 4 grands versants (Sud 0°, Est +90°, Ouest -90°, Nord 180°)
      float d0 = abs(atan(sin(ang), cos(ang))) * r;
      float d1 = abs(atan(sin(ang + 1.5708), cos(ang + 1.5708))) * r;
      float d2 = abs(atan(sin(ang - 1.5708), cos(ang - 1.5708))) * r;
      float d3 = abs(atan(sin(ang - 3.14159), cos(ang - 3.14159))) * r;
      float dMin = min(min(d0, d1), min(d2, d3));
      return (1.0 - smoothstep(8.0, 13.0, dMin)) * smoothstep(24.0, 52.0, r);
    }

    float corridorPisteLat(vec2 xz) {
      float cx = centerX(xz.y);
      float sp = corridorSplit(xz.y);
      float dL = xz.x - (cx - sp);
      float dR = xz.x - (cx + sp);
      return abs(dL) < abs(dR) ? dL : dR;
    }

    float openPisteLat(vec2 xz) {
      float r = length(xz);
      float ang = atan(xz.x, -xz.y) - sin(r * 0.0045) * 0.14;
      float a0 = atan(sin(ang), cos(ang)) * r;
      float a1 = atan(sin(ang + 1.5708), cos(ang + 1.5708)) * r;
      float a2 = atan(sin(ang - 1.5708), cos(ang - 1.5708)) * r;
      float a3 = atan(sin(ang - 3.14159), cos(ang - 3.14159)) * r;
      float best = a0;
      if (abs(a1) < abs(best)) best = a1;
      if (abs(a2) < abs(best)) best = a2;
      if (abs(a3) < abs(best)) best = a3;
      return best;
    }

    float mountainHeight(vec2 xz, float lodDist) {
      if (uMapD.w > 0.5) {
        // Vraie montagne alpine à 4 grands versants et 4 arêtes radiales depuis le sommet (0, 0)
        float r = length(xz);
        float ang = atan(xz.x, -xz.y);
        float tSlope = smoothstep(22.0, 68.0, r);
        float rc = min(r, 950.0);
        float mainDrop = (-0.43 * r + 0.00013 * rc * rc) * tSlope;
        float curvedAng = ang - sin(r * 0.0045) * 0.14;
        float ridgeWave = 0.5 - 0.5 * cos(curvedAng * 4.0);
        float arete = pow(max(ridgeWave, 0.0), 1.8) * 46.0 * smoothstep(45.0, 230.0, r);
        float rockCrest = 0.0;
        if (r > 75.0 && ridgeWave > 0.05) {
          rockCrest = (ridged2D(xz * 0.0065 + vec2(1.7, -2.3)) - 0.35) * 19.0 * pow(max(ridgeWave, 0.0), 1.5) * smoothstep(75.0, 260.0, r);
        }
        float macro = tSlope > 0.001 ? fbm2D(xz * 0.0026) * 20.0 * tSlope : 0.0;
        float micro = 0.0;
        if (lodDist < 240.0 && tSlope > 0.001) {
          float detailAmp = 1.0 - smoothstep(90.0, 240.0, lodDist);
          micro = fbm2D(xz * 0.024) * 1.05 * detailAmp * tSlope * (1.0 - openPisteMask(xz) * 0.65);
        }
        float farPeaks = 0.0;
        if (r > 1250.0) {
          float farRing = smoothstep(1250.0, 2450.0, r);
          farPeaks = (
            ridged2D(xz * 0.00040 + vec2(3.1, -2.4)) * 560.0
            + ridged2D(xz * 0.00095 + vec2(-1.8, 4.2)) * 195.0
            + ridged2D(xz * 0.0023 + vec2(2.7, -1.5)) * 52.0
          ) * farRing;
        }
        return 1120.0 + mainDrop + arete + rockCrest + macro + micro + farPeaks;
      }
      float baseY = 600.0 + xz.y * uMapA.x;
      float dx = xz.x - centerX(xz.y);
      float absDx = abs(dx);

      float sideBias = sin(xz.y * 0.0018) * 0.36;
      float asymMult = dx > 0.0 ? (1.0 + sideBias) : (1.0 - sideBias);
      float wallT = max(0.0, absDx - uMapA.y);
      float valleyU = 0.0;
      if (wallT > 0.0) {
        float wNorm = wallT / uMapA.z;
        float valleyScale = min(uMapA.w, 28.0);
        valleyU = (pow(wNorm, 1.15) / (1.0 + 0.165 * pow(wNorm, 1.05))) * valleyScale * 0.68 * asymMult;
      }

      float macro = uMapB.x > 0.0 ? fbm2D(xz * 0.006) * uMapB.x : 0.0;
      float rollers = absDx < uMapA.y + 62.0
        ? sin(xz.y * 0.026 + xz.x * 0.012) * uMapB.y * (1.0 - smoothstep(uMapA.y - 3.0, uMapA.y + 62.0, absDx))
        : 0.0;
      float micro = 0.0;
      if (lodDist < 340.0 && uMapB.z > 0.0) {
        float detailAmp = 1.0 - smoothstep(110.0, 340.0, lodDist);
        micro = fbm2D(xz * 0.028) * uMapB.z * detailAmp;
      }
      float ridge = 0.0;
      if (absDx > uMapA.y + 12.0 && uMapB.w > 0.0) {
        ridge = (ridged2D(xz * 0.011 + vec2(3.7, -1.9)) - 0.35) * (uMapB.w * 0.62) * smoothstep(uMapA.y + 12.0, uMapA.y + 135.0, absDx);
      }

      float midMassif = 0.0;
      if (absDx > uMapA.y + 70.0) {
        float midFade = smoothstep(uMapA.y + 70.0, uMapA.y + 380.0, absDx);
        midMassif = (
          ridged2D(xz * 0.00135 + vec2(-1.7, 2.3)) * 165.0
          + ridged2D(xz * 0.0034 + vec2(3.1, -0.9)) * 44.0
          + fbm2D(xz * 0.0022) * 28.0
        ) * midFade;
      }

      float cliff = 0.0;
      if (uMapC.z > 0.0) {
        float cIdx = floor(xz.y / uMapC.w);
        float cu = xz.y - cIdx * uMapC.w;
        cliff = (cIdx + smoothstep(0.0, 16.0, cu)) * uMapC.z;
      }

      float farMassif = 0.0;
      if (absDx > 300.0) {
        float farMtn = smoothstep(300.0, 1250.0, absDx);
        farMassif = (
          ridged2D(xz * 0.00042 + vec2(1.4, -3.1)) * 460.0
          + ridged2D(xz * 0.00105 + vec2(-2.2, 2.7)) * 155.0
          + ridged2D(xz * 0.0026 + vec2(4.1, -1.3)) * 42.0
        ) * farMtn;
      }
      return baseY + valleyU + macro + rollers + micro + ridge + midMassif + cliff + farMassif;
    }
  `;

  const SHADOW_HELPERS = `
    float sampleShadow(sampler2D shadowMap, vec4 lightSpacePos, vec3 normal, vec3 sunDir, float texelSize, int taps) {
      if (lightSpacePos.w <= 0.0001) return 1.0;
      vec3 proj = lightSpacePos.xyz / lightSpacePos.w;
      proj = proj * 0.5 + 0.5;
      if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z > 0.999) {
        return 1.0;
      }
      float ndotl = max(dot(normal, sunDir), 0.0);
      float bias = max(0.004 * (1.0 - ndotl), 0.0016);
      float refDepth = proj.z - bias;

      if (taps <= 1) {
        return refDepth <= texture(shadowMap, proj.xy).r ? 1.0 : 0.0;
      }
      float s = 0.0;
      vec2 offs[4] = vec2[4](
        vec2(-0.75, -0.75), vec2(0.75, -0.75),
        vec2(-0.75,  0.75), vec2(0.75,  0.75)
      );
      for (int i = 0; i < 4; i++) {
        s += (refDepth <= texture(shadowMap, proj.xy + offs[i] * texelSize).r) ? 1.0 : 0.0;
      }
      return s * 0.25;
    }

    vec3 applyFog(vec3 color, vec3 worldPos, vec3 camPos, vec3 fogColor, float fogDensity) {
      float dist = length(worldPos - camPos);
      float heightFactor = exp(-max(worldPos.y - 30.0, 0.0) * 0.0015);
      float fogAmt = 1.0 - exp(-dist * fogDensity * (0.7 + 0.45 * heightFactor));
      return mix(color, fogColor, clamp(fogAmt, 0.0, 0.97));
    }

    vec3 acesFilm(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    vec3 applyFogAAA(vec3 color, vec3 worldPos, vec3 camPos, vec3 fogColor, float fogDensity, vec3 sunDir, vec3 sunColor) {
      vec3 ray = worldPos - camPos;
      float dist = length(ray);
      vec3 dir = ray / max(dist, 0.001);
      float heightFactor = exp(-max(worldPos.y - 30.0, 0.0) * 0.0014);
      float fogAmt = 1.0 - exp(-dist * fogDensity * (0.66 + 0.44 * heightFactor));
      float sunAmt = max(dot(dir, normalize(sunDir)), 0.0);
      float mie = sunAmt * sunAmt * sunAmt * sunAmt;
      vec3 scatterFog = mix(fogColor, fogColor * 0.82 + sunColor * 0.34, mie * 0.65);
      return mix(color, scatterFog, clamp(fogAmt, 0.0, 0.97));
    }

    vec3 sampleEnvIBL(vec3 R, vec3 skyCol, vec3 groundCol, vec3 sunCol, vec3 sunDir, float rough) {
      float up = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 env = mix(groundCol * 0.85, skyCol * 1.15, smoothstep(0.25, 0.85, up));
      float horiz = exp(-abs(R.y) * 5.0);
      env = mix(env, mix(skyCol, vec3(0.92, 0.96, 1.0), 0.55), horiz * 0.6);
      float sDot = max(dot(R, sunDir), 0.0);
      float sunPow = mix(64.0, 6.0, rough);
      env += sunCol * pow(sDot, sunPow) * mix(0.65, 0.08, rough);
      return env;
    }
  `;

  // 1. TOROIDAL SNOW STAMP SHADER (Writes depression R and displaced powder berm G)
  const STAMP_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aCorner; // x: across ski [-1..1], y: along segment [0..1]
    uniform vec2 uP0;
    uniform vec2 uP1;
    uniform float uHalfWidth;
    uniform float uDepth;
    uniform float uBerm;
    uniform float uBermBias; // -1..1 shifts berm toward outer carving edge
    uniform vec2 uWrapShift; // tile shift in world meters
    const float TOROID_SPAN = 96.0;

    out vec2 vLocal;
    out float vDepth;
    out float vBerm;
    out float vBias;

    void main() {
      vec2 dir = uP1 - uP0;
      float len = max(length(dir), 0.001);
      vec2 fwd = dir / len;
      vec2 right = vec2(-fwd.y, fwd.x);

      vec2 pStart = uP0 - fwd * 0.14;
      vec2 pEnd   = uP1 + fwd * 0.14;
      vec2 wp = mix(pStart, pEnd, aCorner.y) + right * (aCorner.x * uHalfWidth) - uWrapShift;

      // Map [0..96] -> NDC [-1..1]
      vec2 uv = wp / TOROID_SPAN;
      gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
      vLocal = aCorner;
      vDepth = uDepth;
      vBerm = uBerm;
      vBias = uBermBias;
    }
  `.trimStart();

  const STAMP_FS = `#version 300 es
    precision highp float;
    in vec2 vLocal;
    in float vDepth;
    in float vBerm;
    in float vBias;
    out vec4 fragColor;

    void main() {
      float ax = abs(vLocal.x);
      // Taper ends softly along segment
      float endTaper = smoothstep(0.0, 0.16, vLocal.y) * smoothstep(1.0, 0.84, vLocal.y);
      // Center trough depression under ski base
      float trough = (1.0 - smoothstep(0.10, 0.48, ax)) * vDepth * endTaper;
      // Lateral pushed-out powder berms flanking the trough
      float bermBand = smoothstep(0.28, 0.56, ax) * (1.0 - smoothstep(0.56, 0.98, ax));
      float sideBoost = clamp(1.0 + sign(vLocal.x) * vBias * 0.55, 0.35, 1.65);
      float berm = bermBand * vBerm * sideBoost * endTaper;
      fragColor = vec4(clamp(trough, 0.0, 1.0), clamp(berm, 0.0, 1.0), 0.0, 1.0);
    }
  `.trimStart();

  // 2. SKY DOME + MINIMALIST ALPINE SILHOUETTES + AURORA
  const SKY_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    uniform mat4 uInvViewProj;
    out vec3 vRayDir;
    void main() {
      vec4 farPos = uInvViewProj * vec4(aPos, 1.0, 1.0);
      vRayDir = farPos.xyz / farPos.w;
      gl_Position = vec4(aPos, 1.0, 1.0);
    }
  `.trimStart();

  const SKY_FS = `#version 300 es
    precision highp float;
    in vec3 vRayDir;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uZenithColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uSunColor;
    uniform float uTime;
    uniform float uNightFactor;
    uniform float uWhiteoutFactor;
    uniform float uRealistic;
    out vec4 fragColor;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float noise2Sky(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
        mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    void main() {
      vec3 dir = normalize(vRayDir - uCamPos);
      float elev = clamp(dir.y, -0.25, 1.0);
      float horizonT = pow(max(1.0 - clamp(elev, 0.0, 1.0), 1e-5), 2.1);
      vec3 sky = mix(uZenithColor, uHorizonColor, horizonT);

      // Sun / Moon disc & gentle atmospheric scatter (fast squaring instead of pow)
      float sunDot = max(dot(dir, uSunDir), 0.0);
      float sunDisc = smoothstep(0.9990, 0.9997, sunDot) * (1.0 - uWhiteoutFactor * 0.9);
      float s2 = sunDot * sunDot;
      float s4 = s2 * s2;
      float s8 = s4 * s4;
      float s16 = s8 * s8;
      float s64 = s16 * s16 * s16 * s16;
      float sunHalo = (s8 * s2) * 0.38 + (s64 * s16 * s8) * 0.45;
      sky += uSunColor * (sunHalo * (1.0 - uNightFactor * 0.75) * (1.0 - uWhiteoutFactor * 0.7) + sunDisc * 2.1);

      vec2 horiz = normalize(dir.xz + vec2(1e-5, 0.0));

      // Stars & subtle emerald aurora in Minuit
      if (uNightFactor > 0.05 && elev > 0.02) {
        vec2 starUv = dir.xz / (dir.y + 0.35) * 115.0;
        vec2 cell = floor(starUv);
        float rnd = hash12(cell);
        if (rnd > 0.988) {
          float tw = 0.65 + 0.35 * sin(uTime * 2.1 + rnd * 40.0);
          float d = length(fract(starUv) - 0.5);
          sky += vec3(0.86, 0.92, 1.0) * smoothstep(0.20, 0.02, d) * tw * uNightFactor * smoothstep(0.02, 0.22, elev);
        }

        float wave = sin(horiz.x * 2.8 + uTime * 0.18) * 0.07 + cos(horiz.y * 4.5 - uTime * 0.12) * 0.05;
        float b = (elev - (0.31 + wave)) * 7.5;
        float band = exp(-b * b);
        float cur = 0.55 + 0.45 * sin(horiz.x * 14.0 + horiz.y * 10.0 + uTime * 0.5 + noise2Sky(horiz * 4.5) * 3.5);
        vec3 aur = mix(vec3(0.10, 0.84, 0.56), vec3(0.20, 0.68, 0.92), 0.5 + 0.5 * sin(horiz.x * 2.0 + uTime * 0.15));
        sky += aur * band * cur * 0.52 * uNightFactor * (1.0 - uWhiteoutFactor * 0.8);
      }

      // Soft sunlit alpine clouds high above the peaks (skipped at night & whiteout)
      if (elev > 0.03 && uWhiteoutFactor < 0.85 && uNightFactor < 0.85) {
        vec2 cUv = dir.xz / (elev + 0.18) * 1.15 + vec2(uTime * 0.004, -uTime * 0.002);
        float c1 = noise2Sky(cUv * 1.4);
        float c2 = noise2Sky(cUv * 3.1 + vec2(4.2, 1.9));
        if (uRealistic > 0.5) {
          float c3 = noise2Sky(cUv * 6.8 + vec2(-2.3, 5.1));
          float density = c1 * 0.56 + c2 * 0.30 + c3 * 0.14;
          float cloud = smoothstep(0.46, 0.80, density) * smoothstep(0.03, 0.15, elev) * (1.0 - smoothstep(0.42, 0.88, elev));
          float silver = pow(sunDot, 6.0) * 0.55;
          vec3 cloudDark = mix(uHorizonColor * 0.78, uZenithColor * 0.92, 0.35);
          vec3 cloudLit = uSunColor * (1.15 + silver) + vec3(0.22);
          vec3 cloudCol = mix(cloudDark, cloudLit, smoothstep(0.40, 0.82, c1 + sunDot * 0.25)) * (1.0 - uNightFactor * 0.75);
          sky = mix(sky, cloudCol, cloud * 0.64 * (1.0 - uWhiteoutFactor * 0.8));
        } else {
          float cloud = smoothstep(0.50, 0.82, c1 * 0.68 + c2 * 0.32) * smoothstep(0.03, 0.16, elev) * (1.0 - smoothstep(0.45, 0.85, elev));
          vec3 cloudCol = mix(uHorizonColor * 0.96, uSunColor * 0.98 + vec3(0.18), 0.45 + sunDot * 0.35) * (1.0 - uNightFactor * 0.72);
          sky = mix(sky, cloudCol, cloud * 0.48 * (1.0 - uWhiteoutFactor * 0.8));
        }
      }

      if (uRealistic > 0.5) {
        vec3 s = sky * 1.12;
        sky = clamp((s * (2.51 * s + 0.03)) / (s * (2.43 * s + 0.59) + 0.14), 0.0, 1.0);
      }

      // Pure atmospheric horizon (real 3D Distant Horizons mountains render over this out to 8.5 km!)
      fragColor = vec4(sky, 1.0);
    }
  `.trimStart();

  // 3. DEFORMABLE POWDER TERRAIN SHADER (Vertex 3D sinking + Fragment sub-texel trough lighting)
  const TERRAIN_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aLocalXZ; // xy = local world offset, z = skirt flag (0 normal, -1 inner tuck, -2 outer skirt)

    uniform vec2 uAnchorXZ;
    uniform vec3 uSkierPos;
    uniform mat4 uViewProj;
    uniform mat4 uLightViewProj;
    uniform vec3 uSunDir;
    uniform sampler2D uNoiseTex;
    uniform sampler2D uSnowDeformTex;
    uniform vec4 uRingParams; // x: ringLod, y: normalEps, z: innerTuck, w: outerSkirt
    uniform vec2 uRingMeta;   // x: useMtnShadow, y: fadeMicroOuter

    out vec3 vWorldPos;
    out vec3 vBaseNormal;
    uniform vec3 uCamPos;
    uniform vec2 uCamFwdXZ;
    out float vPowderMask;
    out float vPisteMask;
    out float vPisteLat;
    out float vMtnShadow;
    out float vRelHeight;
    out vec4 vLightPos;

    ${SHARED_NOISE_GLSL}

    void main() {
      vec2 xz = uAnchorXZ + aLocalXZ.xy;
      float hLod = uRingParams.x;
      if (uRingMeta.y > 1.0) {
        float ringBox = max(abs(aLocalXZ.x), abs(aLocalXZ.y));
        hLod = smoothstep(uRingMeta.y * 0.62, uRingMeta.y, ringBox) * 360.0;
      }
      float h = mountainHeight(xz, hLod);

      if (uMapD.w > 0.5) {
        float rRel = length(xz);
        float tSRel = smoothstep(22.0, 68.0, rRel);
        float rcRel = min(rRel, 950.0);
        float dropRel = (-0.43 * rRel + 0.00013 * rcRel * rcRel) * tSRel;
        vRelHeight = (h - (1120.0 + dropRel)) + smoothstep(460.0, 90.0, rRel) * 180.0;
      } else {
        float cliffRel = 0.0;
        if (uMapC.z > 0.0) {
          float cIdx = floor(xz.y / uMapC.w);
          float cu = xz.y - cIdx * uMapC.w;
          cliffRel = (cIdx + smoothstep(0.0, 16.0, cu)) * uMapC.z;
        }
        vRelHeight = h - (600.0 + xz.y * uMapA.x + cliffRel);
      }

      // Normales 100% verrouillées sur le monde (zéro dépendance caméra/vitesse sur les anneaux 2..4!)
      float eps = uRingParams.y;
      float hx = mountainHeight(xz + vec2(eps, 0.0), hLod) - h;
      float hz = mountainHeight(xz + vec2(0.0, eps), hLod) - h;
      vec3 baseN = normalize(vec3(-hx / eps, 1.0, -hz / eps));
      vPisteMask = uMapD.w > 0.5 ? openPisteMask(xz) : corridorPisteMask(xz);
      vPisteLat  = uMapD.w > 0.5 ? openPisteLat(xz)  : corridorPisteLat(xz);

      if (uRingMeta.x > 0.5) {
        vec3 sDir = normalize(uSunDir);
        vec2 sXZ = sDir.xz / max(length(sDir.xz), 0.001);
        float sSlope = max(sDir.y, 0.10) / max(length(sDir.xz), 0.15);
        float h1 = mountainHeight(xz + sXZ * 85.0, 999.0) - (h + 85.0 * sSlope);
        float sh = smoothstep(0.0, 18.0, h1);
        if (uRingParams.y > 10.0) {
          float h2 = mountainHeight(xz + sXZ * 260.0, 999.0) - (h + 260.0 * sSlope);
          sh = max(sh, smoothstep(0.0, 42.0, h2) * 0.85);
        }
        vMtnShadow = 1.0 - sh * 0.65;
      } else {
        vMtnShadow = 1.0;
      }

      // Déformation 3D uniquement sur les anneaux proches 0 et 1 (hors jupes de couture)
      float powderMask = 0.0;
      float yOffset = 0.0;
      if (uRingParams.x < 1.0 && aLocalXZ.z > -0.5) {
        float rockSteep = 1.0 - baseN.y;
        float snowSlope = smoothstep(0.28, 0.12, rockSteep);
        float edgeFade = 1.0 - smoothstep(34.0, 46.0, max(abs(xz.x - uSkierPos.x), abs(xz.y - uSkierPos.z)));
        powderMask = snowSlope * edgeFade;
        if (powderMask > 0.005) {
          vec2 defUv = fract(xz / 96.0);
          vec2 def = texture(uSnowDeformTex, defUv).rg;
          yOffset = (-def.r * 0.52 + def.g * 0.20 * (1.0 - def.r)) * powderMask;
        }
      }

      float skirtOffset = 0.0;
      if (aLocalXZ.z < -1.5) skirtOffset = -uRingParams.w;
      else if (aLocalXZ.z < -0.5) skirtOffset = -uRingParams.z;

      vec3 wp = vec3(xz.x, h + yOffset + skirtOffset, xz.y);

      vWorldPos = wp;
      vBaseNormal = baseN;
      vPowderMask = powderMask;
      vLightPos = uLightViewProj * vec4(wp, 1.0);
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `.trimStart();

  const TERRAIN_FS = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vBaseNormal;
    in float vPowderMask;
    in float vPisteMask;
    in float vPisteLat;
    in float vMtnShadow;
    in float vRelHeight;
    in vec4 vLightPos;

    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyAmbient;
    uniform vec3 uGroundAmbient;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uShadowTexel;
    uniform int uShadowTaps;
    uniform sampler2D uShadowMap;
    uniform sampler2D uSnowDeformTex;
    uniform sampler2D uDetailTex;
    uniform float uHeadlampOn;
    uniform vec3 uHeadlampPos;
    uniform vec3 uHeadlampDir;
    uniform float uRealistic;

    out vec4 fragColor;

    ${SHADOW_HELPERS}

    float hash21(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 34.5);
      return fract(p.x * p.y);
    }

    float snoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    float sampleDeformHeight(vec2 xz) {
      vec2 d = texture(uSnowDeformTex, fract(xz / 96.0)).rg;
      return (-d.r * 0.36 + d.g * 0.14 * (1.0 - d.r)) * vPowderMask;
    }

    void main() {
      vec3 N = normalize(vBaseNormal);
      vec3 toCam = uCamPos - vWorldPos;
      float distCam = length(toCam);
      vec3 V = toCam / max(distCam, 0.001);
      vec3 L = uSunDir;

      // Distance-faded micro-detail with fast early-outs (zero wasted noise on distant snow!)
      vec2 uv = vWorldPos.xz;
      float detailFade = 1.0 - smoothstep(28.0, 125.0, distCam);
      float n1 = 0.5, n2 = 0.5;
      if (detailFade > 0.02) {
        if (uRealistic > 0.5) {
          n1 = mix(0.5, texture(uDetailTex, uv * 0.024).b, detailFade);
          n2 = mix(0.5, texture(uDetailTex, uv * 0.095).r, detailFade);
        } else {
          n1 = mix(0.5, snoise(uv * 0.22), detailFade);
          n2 = mix(0.5, snoise(vec2(uv.x * 0.95 + uv.y * 0.55, uv.y * 0.95 - uv.x * 0.55)), detailFade);
        }
      }

      // Compute exact 3D slope of ski trough & lateral berms only inside near powder window
      float dCenter = 0.0;
      vec3 troughTilt = vec3(0.0);
      if (vPowderMask > 0.01) {
        float texStep = 0.12;
        dCenter = texture(uSnowDeformTex, fract(uv / 96.0)).r * vPowderMask;
        if (dCenter > 0.004) {
          float dL = sampleDeformHeight(uv - vec2(texStep, 0.0));
          float dR = sampleDeformHeight(uv + vec2(texStep, 0.0));
          float dD = sampleDeformHeight(uv - vec2(0.0, texStep));
          float dU = sampleDeformHeight(uv + vec2(0.0, texStep));
          troughTilt = vec3((dL - dR) / (2.0 * texStep), 0.0, (dD - dU) / (2.0 * texStep));
        }
      }

      // Stratified Alpine granite cliffs + summit snow caps + couloirs (skipped on flat piste pixels!)
      float steep = 1.0 - N.y;
      float macroYDeriv = fwidth(vWorldPos.y * 0.14);
      float rockMask = 0.0;
      float summitSnowCap = 0.0;
      vec3 rockCol = vec3(0.30, 0.32, 0.36);
      vec3 rockBump = vec3(0.0);
      if ((steep > 0.06 || vRelHeight > 55.0) && vPisteMask < 0.95) {
        float macroRock = uRealistic > 0.5
          ? texture(uDetailTex, uv * 0.0022 + vec2(0.13, -0.21)).r
          : snoise(uv * 0.014 + vec2(1.3, -2.1));
        float couloirPat = uRealistic > 0.5
          ? texture(uDetailTex, vec2(uv.x * 0.0068 + uv.y * 0.0042, vWorldPos.y * 0.0028)).g
          : texture(uDetailTex, uv * 0.0075).g;

        // Organic wavy snowline + snow caps blanketing mountain summits & upper crests
        float snowLineNoise = (macroRock - 0.5) * 68.0 + (couloirPat - 0.5) * 42.0;
        float summitAlt = smoothstep(90.0, 215.0, vRelHeight + snowLineNoise);
        float peakCrown = smoothstep(195.0, 355.0, vRelHeight + snowLineNoise * 0.65) * smoothstep(0.50, 0.16, steep);
        summitSnowCap = clamp(max(summitAlt * smoothstep(0.40, 0.09, steep), peakCrown * 0.95), 0.0, 1.0);

        if (steep > 0.065) {
          float rockDetFade = 1.0 - smoothstep(uRealistic > 0.5 ? 360.0 : 120.0, uRealistic > 0.5 ? 2800.0 : 850.0, distCam);
          // 2-scale anti-aliased geological strata (macro rock beds visible on far Alps + fine cliff layers nearby)
          float strataMacroPhase = vWorldPos.y * 0.14 + macroRock * 4.2;
          float strataMacroAA = clamp(1.0 - macroYDeriv * 0.40, 0.0, 1.0);
          float strataMacro = mix(0.5, sin(strataMacroPhase) * 0.5 + 0.5, strataMacroAA);
          float strataFineFade = uRealistic > 0.5 ? (1.0 - smoothstep(120.0, 560.0, distCam)) : 1.0;
          float strataFine = mix(0.5, sin(vWorldPos.y * 0.36 + macroRock * 5.0) * 0.5 + 0.5, strataFineFade);
          float strata = strataMacro * 0.52 + strataFine * 0.48;

          // Mid-mountain rock visibility boost so gentler 26-40 deg flanks still expose sculpted alpine rock below the snow cap
          float midRockBoost = smoothstep(26.0, 88.0, vRelHeight) * (1.0 - smoothstep(140.0, 250.0, vRelHeight)) * 0.044;
          rockMask = smoothstep(0.105, 0.235, steep + midRockBoost + (macroRock - 0.5) * 0.075 + (strata - 0.5) * 0.038) * (1.0 - vPisteMask * 0.96);

          // Snow caps on summits + snow-filled couloirs streaking down rock faces
          float couloirSnow = smoothstep(0.58, 0.82, couloirPat) * smoothstep(0.40, 0.12, steep) * smoothstep(25.0, 125.0, vRelHeight);
          rockMask *= (1.0 - summitSnowCap * 0.93) * (1.0 - couloirSnow * 0.78);

          if (rockMask > 0.01) {
            float crack, rockGrain;
            float closeRock = uRealistic > 0.5 ? (1.0 - smoothstep(35.0, 175.0, distCam)) : 0.0;
            if (uRealistic > 0.5) {
              vec3 tw = pow(abs(N), vec3(4.0));
              tw /= max(tw.x + tw.y + tw.z, 1e-4);
              vec2 mX = texture(uDetailTex, vWorldPos.yz * 0.012).rg;
              vec2 mY = texture(uDetailTex, vWorldPos.xz * 0.012).rg;
              vec2 mZ = texture(uDetailTex, vWorldPos.xy * 0.012).rg;
              vec2 dX = texture(uDetailTex, vWorldPos.yz * 0.068).rg;
              vec2 dY = texture(uDetailTex, vWorldPos.xz * 0.068).rg;
              vec2 dZ = texture(uDetailTex, vWorldPos.xy * 0.068).rg;
              vec2 tri = (mX * tw.x + mY * tw.y + mZ * tw.z) * 0.42
                       + (dX * tw.x + dY * tw.y + dZ * tw.z) * 0.58;
              if (closeRock > 0.02) {
                vec2 cX = texture(uDetailTex, vWorldPos.yz * 0.21 + vec2(0.17, -0.31)).rg;
                vec2 cY = texture(uDetailTex, vWorldPos.xz * 0.21 + vec2(0.17, -0.31)).rg;
                vec2 cZ = texture(uDetailTex, vWorldPos.xy * 0.21 + vec2(0.17, -0.31)).rg;
                vec2 cTri = cX * tw.x + cY * tw.y + cZ * tw.z;
                tri = mix(tri, tri * 0.55 + cTri * 0.45, closeRock);
              }
              rockGrain = tri.r;
              crack = abs(tri.g - 0.5) * 2.0;
            } else {
              crack = rockDetFade > 0.02 ? abs(snoise(vec2(uv.x * 0.18 + vWorldPos.y * 0.26, uv.y * 0.18 - vWorldPos.y * 0.21)) - 0.5) * 2.0 : 0.6;
              rockGrain = rockDetFade > 0.02 ? mix(0.5, snoise(vec2(uv.x * 0.65, vWorldPos.y * 0.85 + uv.y * 0.35)), rockDetFade) : 0.5;
            }
            float fissure = smoothstep(0.0, 0.24, crack);
            // Alpine rock palette: dark blue-grey slate, silver granite, warm ochre mineral bands
            rockCol = mix(vec3(0.17, 0.19, 0.25), vec3(0.42, 0.43, 0.46), strata * 0.52 + rockGrain * 0.48);
            rockCol = mix(rockCol, vec3(0.50, 0.43, 0.36), smoothstep(0.48, 0.86, macroRock) * 0.56);
            rockCol = mix(vec3(0.10, 0.11, 0.15), rockCol, mix(uRealistic > 0.5 ? 0.26 : 0.34, 1.0, fissure));
            // Lower-slope talus/scree apron transition near cliff feet
            float scree = smoothstep(82.0, 18.0, vRelHeight) * smoothstep(0.26, 0.105, steep);
            rockCol = mix(rockCol, vec3(0.37, 0.38, 0.41), scree * 0.42);
            // Snow resting on horizontal strata ledges (visible out to distant peaks)
            float ledgeSnow = smoothstep(0.68, 0.88, strata) * smoothstep(0.44, 0.12, steep) * (0.35 + 0.65 * rockDetFade) * smoothstep(12.0, 85.0, vRelHeight);
            rockCol = mix(rockCol, vec3(0.90, 0.94, 0.98), ledgeSnow * 0.62);
            // Alpine moss / pine-needle patches strictly on low valley flanks (never on high snowy summits!)
            if (steep < 0.34 && vRelHeight < 110.0) {
              float gn = uRealistic > 0.5
                ? texture(uDetailTex, uv * 0.0055 + vec2(0.31, -0.24)).r
                : snoise(uv * 0.038 + vec2(3.1, -2.4));
              float altFade = 1.0 - smoothstep(55.0, 110.0, vRelHeight);
              float greenPatch = smoothstep(0.52, 0.80, gn) * smoothstep(0.34, 0.12, steep) * altFade;
              rockCol = mix(rockCol, vec3(0.13, 0.24, 0.15), greenPatch * 0.55);
            }
            float bumpScale = uRealistic > 0.5 ? mix(0.44, 0.96, closeRock) : 0.42;
            rockBump = vec3((rockGrain - 0.5) * bumpScale, (strata - 0.5) * (bumpScale * 0.78), (crack - 0.5) * bumpScale) * rockMask * (0.30 + 0.70 * rockDetFade);
          }
        }
      }

      float groomed = smoothstep(0.38, 0.72, vPisteMask) * smoothstep(0.20, 0.05, steep);
      float offPiste = 1.0 - groomed;
      float pisteEdge = smoothstep(0.10, 0.46, vPisteMask) * (1.0 - smoothstep(0.46, 0.84, vPisteMask)) * smoothstep(0.20, 0.05, steep);

      // Piste damée : stries de dameuse (corduroy) anti-aliasées alignées sur l'axe + bandes 4.4 m
      float cordPhase = vPisteLat * 16.0;
      float cordAA = clamp(1.0 - fwidth(cordPhase) * 0.45, 0.0, 1.0);
      float cordDist = 1.0 - smoothstep(18.0, 72.0, distCam);
      float cordSin = sin(cordPhase);
      float cordWave = cordSin * (uRealistic > 0.5 ? 0.24 : 0.14) * cordAA * cordDist * groomed;
      float laneFade = 1.0 - smoothstep(45.0, 160.0, distCam);
      float laneId = floor(vPisteLat / 4.4);
      float laneAlt = mod(abs(laneId), 2.0);
      float laneSeam = 1.0 - smoothstep(0.0, 0.10, abs(fract(vPisteLat / 4.4) - 0.5) * 2.0);

      // Hors-piste / sous-bois : congères et sastrugi marqués (zéro damé !)
      float driftFade = 1.0 - smoothstep(55.0, 195.0, distCam);
      float driftFine = texture(uDetailTex, uv * vec2(0.085, 0.045)).b;
      float driftMacro = texture(uDetailTex, uv * 0.020).b;
      float driftVal = driftFine * 0.58 + driftMacro * 0.42;
      float sastrugiX = ((driftFine - 0.5) * (uRealistic > 0.5 ? 0.48 : 0.22) + (driftMacro - 0.5) * (uRealistic > 0.5 ? 0.28 : 0.14)) * offPiste * driftFade;
      float sastrugiZ = ((driftFine - 0.5) * (uRealistic > 0.5 ? 0.38 : 0.18) + (driftMacro - 0.5) * (uRealistic > 0.5 ? 0.24 : 0.12)) * offPiste * driftFade;

      vec2 mtnReliefXZ = vec2(0.0);
      float mtnZone = smoothstep(18.0, 95.0, vRelHeight) * (1.0 - vPisteMask);
      if (mtnZone > 0.01) {
        if (uRealistic > 0.5) {
          vec2 cragMacro = texture(uDetailTex, uv * 0.0038 + vec2(0.11, -0.07)).rg - 0.5;
          vec2 cragMid = texture(uDetailTex, uv * 0.015 + vec2(-0.23, 0.19)).rg - 0.5;
          float cragMidFade = 1.0 - smoothstep(260.0, 2400.0, distCam);
          float reliefStr = mix(0.28, 0.44, rockMask);
          mtnReliefXZ = (cragMacro * reliefStr + cragMid * (0.20 * cragMidFade)) * mtnZone;
        } else {
          mtnReliefXZ = (texture(uDetailTex, uv * 0.0055).rg - 0.5) * 0.24 * mtnZone;
        }
      }
      float edgeBump = pisteEdge * (n1 - 0.5) * 0.18 * detailFade;
      vec3 snowDetailN = normalize(
        N + troughTilt * 0.85
        + vec3(cordWave + sastrugiX + (n1 - 0.5) * 0.06 * detailFade + mtnReliefXZ.x + edgeBump, 0.0, sastrugiZ + (n2 - 0.5) * 0.06 * detailFade + mtnReliefXZ.y)
        + rockBump
      );

      vec3 offPisteCol = mix(vec3(0.75, 0.84, 0.95), vec3(0.95, 0.975, 1.0), driftVal);
      vec3 groomedCol = vec3(0.985, 0.992, 1.0) * (1.0 + cordSin * 0.045 * cordAA * cordDist + mix(-0.024, 0.020, laneAlt) * laneFade - laneSeam * 0.025 * laneFade);
      vec3 powderCol = mix(offPisteCol, groomedCol, groomed);
      powderCol = mix(powderCol, vec3(0.84, 0.90, 0.97), pisteEdge * 0.32);
      if (dCenter > 0.004) {
        vec3 compressedTint = mix(vec3(0.72, 0.83, 0.96), uSkyAmbient * 1.15 + vec3(0.32), 0.35);
        powderCol = mix(powderCol, compressedTint, clamp(dCenter * 0.85, 0.0, 0.75));
      }

      if (summitSnowCap > 0.01) {
        float peakWind = texture(uDetailTex, uv * 0.0065 + vec2(0.19, -0.13)).b;
        vec3 summitCol = mix(vec3(0.87, 0.925, 0.99), vec3(0.995, 0.998, 1.0), 0.35 + 0.65 * peakWind);
        powderCol = mix(powderCol, summitCol, summitSnowCap * 0.72);
      }

      vec3 albedo = mix(powderCol, rockCol, rockMask);

      // Lighting + PCF Shadow + Subsurface Wrap
      float shadow = (uShadowTaps > 0 ? sampleShadow(uShadowMap, vLightPos, N, L, uShadowTexel, uShadowTaps) : 1.0) * vMtnShadow;
      float ndotl = max(dot(snowDetailN, L), 0.0);
      float wrap = max((dot(snowDetailN, L) + 0.34) / 1.34, 0.0);
      vec3 hemi = mix(uGroundAmbient, uSkyAmbient, clamp(snowDetailN.y * 0.5 + 0.5, 0.0, 1.0));
      float troughAO = 1.0 - clamp(dCenter * 0.24, 0.0, 0.26);

      vec3 H = normalize(L + V + vec3(0.0, 1e-5, 0.0));
      float ndh = max(dot(snowDetailN, H), 0.0);
      float ndh2 = ndh * ndh; float ndh4 = ndh2 * ndh2; float ndh8 = ndh4 * ndh4; float ndh16 = ndh8 * ndh8;
      float rough = mix(mix(0.92, 0.20, groomed), 0.72, rockMask);
      float spec = (ndh16 * ndh16 * ndh4) * mix(mix(0.10, 0.52, groomed), 0.08, rockMask) * shadow;
      float glint = 0.0;
      if (distCam < 30.0 && rockMask < 0.8 && shadow > 0.1) {
        float glintFade = (1.0 - smoothstep(8.0, 30.0, distCam)) * (1.0 - rockMask) * shadow;
        float g = uRealistic > 0.5
          ? texture(uDetailTex, uv * 0.35 + V.xz * 0.14).b
          : snoise(uv * 5.2 + V.xz * 2.0);
        float g2 = g * g; float g4 = g2 * g2;
        float grazing = uRealistic > 0.5 ? (0.45 + 0.85 * (1.0 - max(dot(snowDetailN, V), 0.0))) : 1.0;
        glint = (g4 * g4 * g2) * (uRealistic > 0.5 ? 1.35 : 0.72) * mix(1.25, 0.55, groomed) * grazing * glintFade;
      }
      vec3 color = uSunColor * (mix(wrap, ndotl, 0.72) * albedo + vec3(spec + glint)) * shadow + hemi * albedo * troughAO * 0.92;
      if (uRealistic > 0.5) {
        // Subsurface snow scattering + cool shadow bounce + subtle PBR IBL grazing sheen
        float sss = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0) * (1.0 - rockMask) * (0.35 + 0.65 * shadow);
        color += mix(uSkyAmbient, uSunColor, 0.45) * sss * 0.24;
        float f0 = clamp(1.0 - max(dot(snowDetailN, V), 0.0), 0.0, 1.0);
        vec3 R = reflect(-V, snowDetailN);
        vec3 ibl = sampleEnvIBL(R, uSkyAmbient, uGroundAmbient, uSunColor, L, rough);
        color += ibl * (f0 * f0 * f0) * mix(0.22, 0.08, rockMask) * (0.35 + 0.65 * shadow);
      }

      if (uHeadlampOn > 0.01 && distCam < 72.0) {
        vec3 toFrag = vWorldPos - uHeadlampPos;
        float distH = length(toFrag);
        vec3 dirH = toFrag / max(distH, 0.001);
        float spot = smoothstep(0.75, 0.96, dot(dirH, uHeadlampDir));
        float atten = 1.0 / (1.0 + 0.011 * distH + 0.0013 * distH * distH);
        float ndotH = max(dot(snowDetailN, -dirH), 0.0);
        color += vec3(1.0, 0.94, 0.84) * albedo * spot * atten * ndotH * 2.9 * uHeadlampOn;
      }

      if (uRealistic > 0.5) {
        color = applyFogAAA(color, vWorldPos, uCamPos, uFogColor, uFogDensity, uSunDir, uSunColor);
        color = acesFilm(color * 1.10);
      } else {
        color = applyFog(color, vWorldPos, uCamPos, uFogColor, uFogDensity);
      }
      fragColor = vec4(color, 1.0);
    }
  `.trimStart();

  // 4. INSTANCED PROPS SHADER (Spruce trees, boulders, chalets)
  const PROP_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec3 aColor;
    layout(location = 3) in vec2 aMat; // x: spec, y: emissive
    layout(location = 4) in vec4 aInstPosScale;
    layout(location = 5) in vec4 aInstRotVar;

    uniform mat4 uViewProj;
    uniform mat4 uLightViewProj;

    out vec3 vWorldPos;
    out vec3 vLocalPos;
    out vec3 vNormal;
    out vec3 vColor;
    out vec2 vMat;
    out float vVar;
    out float vSnowDens;
    out vec4 vLightPos;

    mat3 rotY(float a) {
      float c = cos(a), s = sin(a);
      return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
    }
    mat3 rotX(float a) {
      float c = cos(a), s = sin(a);
      return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
    }
    mat3 rotZ(float a) {
      float c = cos(a), s = sin(a);
      return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
    }

    void main() {
      mat3 r = rotY(aInstRotVar.x) * rotX(aInstRotVar.y) * rotZ(aInstRotVar.z);
      float seed = aInstRotVar.w;
      vec3 localPos = aPos * aInstPosScale.w;
      vec3 norm = aNormal;
      float snowDens = 0.0;
      if (aMat.y < -1.0) {
        float baseSc = 0.90 + 0.26 * seed;
        float wVar = 0.96 + 0.18 * fract(seed * 3.71);
        float hVar = 0.92 + 0.20 * fract(seed * 7.13 + 0.19);
        vec3 treeScale = vec3(baseSc * wVar, baseSc * hVar, baseSc * wVar);
        float tiltX = (fract(seed * 13.37 + aInstRotVar.x * 0.31) - 0.5) * 0.11;
        float tiltZ = (fract(seed * 29.71 - aInstRotVar.x * 0.23) - 0.5) * 0.11;
        r = r * rotX(tiltX) * rotZ(tiltZ);
        localPos *= treeScale;
        norm = norm / treeScale;
        snowDens = fract(seed * 17.83 + 0.37);
      }
      vec3 wp = aInstPosScale.xyz + r * localPos;
      vWorldPos = wp;
      vLocalPos = aPos;
      vNormal = normalize(r * norm);
      vColor = aColor;
      vMat = aMat;
      vVar = seed;
      vSnowDens = snowDens;
      vLightPos = uLightViewProj * vec4(wp, 1.0);
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `.trimStart();

  const PROP_FS = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vLocalPos;
    in vec3 vNormal;
    in vec3 vColor;
    in vec2 vMat;
    in float vVar;
    in float vSnowDens;
    in vec4 vLightPos;

    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyAmbient;
    uniform vec3 uGroundAmbient;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uShadowTexel;
    uniform int uShadowTaps;
    uniform sampler2D uShadowMap;
    uniform float uNightFactor;
    uniform float uHeadlampOn;
    uniform vec3 uHeadlampPos;
    uniform vec3 uHeadlampDir;
    uniform float uRealistic;
    uniform sampler2D uDetailTex;

    out vec4 fragColor;

    ${SHADOW_HELPERS}

    float pHash(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 34.5);
      return fract(p.x * p.y);
    }

    float pNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x),
                 mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x), u.y);
    }

    void main() {
      vec3 N = normalize(vNormal);
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 baseCol = vColor * mix(0.90, 1.10, vVar);
      float specAmt = vMat.x;

      // Sculpted AAA alpine spruce trunk (vMat.y in (-1.5, -1.05)) & bough skirts (vMat.y <= -1.5)
      if (vMat.y < -1.0) {
        if (uRealistic < 0.5) discard;
        if (vMat.y > -1.5) {
          float bark = texture(uDetailTex, vec2(atan(vLocalPos.z, vLocalPos.x) * 1.5, vLocalPos.y * 0.18)).r;
          float canopyAO = mix(0.50, 1.0, smoothstep(3.8, 1.4, vLocalPos.y));
          baseCol = vColor * mix(0.74, 1.18, bark) * canopyAO;
          specAmt = 0.06;
        } else {
          float boughU = vMat.x;
          bool isNearPine = vMat.y > -2.25;
          if (isNearPine && boughU > 0.78) {
            float ang = atan(vLocalPos.z, vLocalPos.x);
            float frond = sin(ang * 24.0 + vLocalPos.y * 1.8) * 0.5 + 0.5;
            float fineNeedle = texture(uDetailTex, vec2(ang * 2.2, boughU * 1.8 + vLocalPos.y * 0.12)).a;
            float edgeField = (1.0 - boughU) * 2.25 + frond * 0.24 + fineNeedle * 0.20;
            float fw = max(fwidth(edgeField), 0.015);
            float alpha = smoothstep(0.42 - fw * 0.5, 0.42 + fw * 0.5, edgeField);
            if (alpha < 0.5) discard;
          }

          float isTopFace = gl_FrontFacing ? 1.0 : 0.0;
          if (!gl_FrontFacing) {
            N = normalize(vec3(N.x * 0.60, -abs(N.y) - 0.44, N.z * 0.60));
          }

          float boughTex = texture(uDetailTex, vWorldPos.xz * 0.12 + vec2(vLocalPos.y * 0.07, 0.0)).r;
          float innerAO = mix(0.46, 1.06, smoothstep(0.06, 0.80, boughU)) * mix(0.52, 1.0, isTopFace);
          vec3 needleTint = mix(vec3(0.84, 0.96, 0.90), vec3(1.06, 1.02, 0.93), vVar);
          baseCol = vColor * needleTint * innerAO * mix(0.86, 1.14, boughTex);

          float upDot = dot(N, vec3(0.0, 1.0, 0.0));
          float clump = texture(uDetailTex, vWorldPos.xz * 0.06 + vec2(vLocalPos.y * 0.035, vSnowDens)).r;
          float crownBoost = mix(0.72, 1.12, smoothstep(2.2, 9.8, vLocalPos.y));
          float snowThresh = mix(0.84, 0.48, vSnowDens);
          float snowMask = isTopFace
            * smoothstep(snowThresh, snowThresh + 0.18, upDot * crownBoost + (clump - 0.5) * 0.22)
            * smoothstep(0.14, 0.44, boughU)
            * (1.0 - smoothstep(0.84, 0.99, boughU) * 0.65);
          float snowCover = smoothstep(0.22, 0.68, snowMask);
          baseCol = mix(baseCol, vec3(0.95, 0.975, 1.00), snowCover * 0.94);
          specAmt = mix(0.07, 0.34, snowCover);
        }
      }

      // Texture procédurale 3D roche/pierre/béton (triplanar mipmappée en AAA, classique sinon)
      float distCam = length(uCamPos - vWorldPos);
      float detFade = 1.0 - smoothstep(45.0, 260.0, distCam);
      float cMax = max(baseCol.r, max(baseCol.g, baseCol.b));
      float cMin = min(baseCol.r, min(baseCol.g, baseCol.b));
      float isStone = smoothstep(0.14, 0.04, cMax - cMin) * smoothstep(0.84, 0.62, cMax) * smoothstep(0.04, 0.14, cMax) * (1.0 - step(0.15, abs(vMat.y)));
      if (isStone > 0.02 && detFade > 0.01) {
        float nA, nB;
        if (uRealistic > 0.5) {
          vec3 tw = pow(abs(N), vec3(4.0));
          tw /= max(tw.x + tw.y + tw.z, 1e-4);
          vec2 tA = texture(uDetailTex, vWorldPos.yz * 0.045).rg * tw.x
                  + texture(uDetailTex, vWorldPos.xz * 0.045).rg * tw.y
                  + texture(uDetailTex, vWorldPos.xy * 0.045).rg * tw.z;
          vec2 tB = texture(uDetailTex, vWorldPos.yz * 0.17 + vec2(0.37, -0.23)).rg * tw.x
                  + texture(uDetailTex, vWorldPos.xz * 0.17 + vec2(0.37, -0.23)).rg * tw.y
                  + texture(uDetailTex, vWorldPos.xy * 0.17 + vec2(0.37, -0.23)).rg * tw.z;
          nA = tA.x * 0.65 + tB.x * 0.35;
          nB = tB.y;
        } else {
          vec2 pXY = vec2(vWorldPos.x + vWorldPos.z * 0.7, vWorldPos.y);
          nA = pNoise(pXY * 0.65);
          nB = pNoise(pXY * 2.15 + vec2(4.1, -2.7));
        }
        float strata = sin(vWorldPos.y * 1.45 + nA * 3.8) * 0.5 + 0.5;
        float crack = smoothstep(0.0, 0.24, abs(nB - 0.5) * 2.0);
        float shade = mix(0.68, 1.22, strata * 0.48 + nA * 0.30 + nB * 0.22) * mix(0.62, 1.0, crack);
        baseCol *= mix(1.0, shade, isStone * detFade);
        // Légère poussière de neige sur les faces supérieures des rochers
        float topSnow = smoothstep(0.64, 0.86, N.y) * smoothstep(0.35, 0.72, nA) * isStone * detFade;
        baseCol = mix(baseCol, vec3(0.90, 0.94, 0.99), topSnow * 0.55);
        N = normalize(N + vec3((nB - 0.5) * 0.42, (strata - 0.5) * 0.30, (nA - 0.5) * 0.42) * isStone * detFade);
        specAmt = mix(specAmt, mix(0.08, 0.34, topSnow), isStone * detFade);
      }

      if (uRealistic > 0.5 && detFade > 0.02 && vMat.y >= 0.0) {
        // Pine needle micro-variation & bark ridges on foliage/trunks
        float isFoliage = smoothstep(0.02, 0.08, vColor.g - vColor.r) * (1.0 - step(0.15, vMat.y));
        if (isFoliage > 0.02) {
          float fn = texture(uDetailTex, vWorldPos.xz * 0.14 + vec2(vWorldPos.y * 0.08, 0.0)).a;
          baseCol *= mix(1.0, mix(0.76, 1.24, fn), isFoliage * detFade);
          N = normalize(N + vec3((fn - 0.5) * 0.22, 0.0, (fn - 0.5) * 0.22) * isFoliage * detFade);
        } else if (vColor.r > vColor.g && vColor.g < 0.24 && vMat.y < 0.1) {
          float bark = texture(uDetailTex, vec2((vWorldPos.x + vWorldPos.z) * 0.35, vWorldPos.y * 0.08)).r;
          baseCol *= mix(0.72, 1.18, bark) * detFade + (1.0 - detFade);
        }
      }

      vec3 H = normalize(L + V + vec3(0.0, 1e-5, 0.0));
      float shadow = uShadowTaps > 0 ? sampleShadow(uShadowMap, vLightPos, N, L, uShadowTexel, uShadowTaps) : 1.0;
      float ndotl = max(dot(N, L), 0.0);
      vec3 hemi = mix(uGroundAmbient, uSkyAmbient, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
      float spec = pow(max(dot(N, H), 1e-5), uRealistic > 0.5 ? mix(24.0, 64.0, specAmt) : 24.0) * specAmt * (uRealistic > 0.5 ? 0.52 : 0.35) * shadow;

      vec3 color = baseCol * (hemi + uSunColor * ndotl * shadow) + uSunColor * spec;
      if (uRealistic > 0.5 && specAmt > 0.22) {
        float f0 = clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0);
        vec3 ibl = sampleEnvIBL(reflect(-V, N), uSkyAmbient, uGroundAmbient, uSunColor, L, 1.0 - specAmt);
        color += ibl * (f0 * f0 * f0) * specAmt * 0.45;
      }
      if (vMat.y > 0.1) {
        color += vColor * vMat.y * mix(0.35, 1.85, uNightFactor);
      }
      if (uHeadlampOn > 0.01) {
        vec3 toFrag = vWorldPos - uHeadlampPos;
        float distH = length(toFrag);
        vec3 dirH = toFrag / max(distH, 0.001);
        float spot = smoothstep(0.75, 0.96, dot(dirH, normalize(uHeadlampDir)));
        float atten = 1.0 / (1.0 + 0.013 * distH + 0.0015 * distH * distH);
        color += baseCol * spot * atten * max(dot(N, -dirH), 0.0) * 2.1 * uHeadlampOn;
      }

      if (uRealistic > 0.5) {
        color = applyFogAAA(color, vWorldPos, uCamPos, uFogColor, uFogDensity, uSunDir, uSunColor);
        color = acesFilm(color * 1.10);
      } else {
        color = applyFog(color, vWorldPos, uCamPos, uFogColor, uFogDensity);
      }
      fragColor = vec4(color, 1.0);
    }
  `.trimStart();

  // 5. SHADOW PASS SHADERS
  const SHADOW_STD_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    uniform mat4 uLightMVP;
    void main() {
      gl_Position = uLightMVP * vec4(aPos, 1.0);
    }
  `.trimStart();

  const SHADOW_TERRAIN_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aLocalXZ;
    uniform vec2 uAnchorXZ;
    uniform vec3 uSkierPos;
    uniform mat4 uLightViewProj;
    uniform sampler2D uNoiseTex;
    ${SHARED_NOISE_GLSL}
    void main() {
      vec2 xz = uAnchorXZ + aLocalXZ;
      float lodDist = length(xz - uSkierPos.xz);
      float h = mountainHeight(xz, lodDist);
      gl_Position = uLightViewProj * vec4(xz.x, h, xz.y, 1.0);
    }
  `.trimStart();

  const SHADOW_PROP_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 4) in vec4 aInstPosScale;
    layout(location = 5) in vec4 aInstRotVar;
    uniform mat4 uLightViewProj;
    mat3 rotY(float a) {
      float c = cos(a), s = sin(a);
      return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
    }
    mat3 rotX(float a) {
      float c = cos(a), s = sin(a);
      return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
    }
    void main() {
      vec3 wp = aInstPosScale.xyz + (rotY(aInstRotVar.x) * rotX(aInstRotVar.y)) * (aPos * aInstPosScale.w);
      gl_Position = uLightViewProj * vec4(wp, 1.0);
    }
  `.trimStart();

  const SHADOW_FS = `#version 300 es
    precision highp float;
    void main() {}
  `.trimStart();

  // 6. SKIER SHADER
  const SKIER_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec3 aTint;
    uniform mat4 uModel;
    uniform mat4 uViewProj;
    uniform mat4 uLightViewProj;
    out vec3 vWorldPos;
    out vec3 vLocalPos;
    out vec3 vNormal;
    out vec4 vLightPos;
    out vec3 vTint;
    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vLocalPos = aPos;
      vNormal = normalize(mat3(uModel) * aNormal);
      vLightPos = uLightViewProj * wp;
      vTint = aTint;
      gl_Position = uViewProj * wp;
    }
  `.trimStart();

  const SKIER_FS = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vLocalPos;
    in vec3 vNormal;
    in vec4 vLightPos;
    in vec3 vTint;

    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyAmbient;
    uniform vec3 uGroundAmbient;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uShadowTexel;
    uniform int uShadowTaps;
    uniform sampler2D uShadowMap;
    uniform sampler2D uDetailTex;
    uniform vec3 uPartColor;
    uniform float uPartSpec;
    uniform float uRealistic;

    out vec4 fragColor;

    ${SHADOW_HELPERS}

    void main() {
      vec3 N = normalize(vNormal);
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 H = normalize(L + V + vec3(0.0, 1e-5, 0.0));

      float shadow = uShadowTaps > 0 ? sampleShadow(uShadowMap, vLightPos, N, L, uShadowTexel, uShadowTaps) : 1.0;
      float ndotl = max(dot(N, L), 0.0);
      vec3 hemi = mix(uGroundAmbient, uSkyAmbient, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
      float f0 = clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0);
      float fresnel = f0 * f0 * f0;
      float spec = pow(max(dot(N, H), 1e-5), mix(18.0, 96.0, uPartSpec)) * (0.15 + 0.8 * uPartSpec) * shadow;

      vec3 baseCol = uPartColor * vTint;
      vec3 color;
      if (uRealistic > 0.5) {
        if (uPartSpec < 0.30) {
          // Technical ripstop ski fabric: micro-weave relief, soft diffuse wrap & Charlie grazing rim sheen
          float weave = texture(uDetailTex, vLocalPos.xy * 7.5 + vLocalPos.zy * 4.5).r;
          vec3 fabricN = normalize(N + vec3((weave - 0.5) * 0.14, (weave - 0.5) * 0.10, (weave - 0.5) * 0.14));
          float fWrap = max((dot(fabricN, L) + 0.28) / 1.28, 0.0);
          float creviceAO = mix(0.84, 1.04, clamp(vTint.r * 0.33 + vTint.g * 0.34 + vTint.b * 0.33, 0.0, 1.0));
          float fSpec = pow(max(dot(fabricN, H), 1e-5), 14.0) * (0.06 + 0.18 * uPartSpec) * shadow;
          vec3 fabricCol = baseCol * mix(0.92, 1.08, weave) * creviceAO;
          float sheen = pow(f0, 2.2) * (0.28 + 0.35 * max(dot(fabricN, L), 0.0));
          color = fabricCol * (hemi + uSunColor * mix(fWrap, max(dot(fabricN, L), 0.0), 0.55) * shadow)
                + uSunColor * fSpec
                + mix(fabricCol * 1.4, uSkyAmbient + vec3(0.25), 0.45) * sheen * 0.55;
        } else if (uPartSpec < 0.85) {
          // Glossy helmet / shell boots / lacquered skis & poles
          float clearcoat = pow(max(dot(N, H), 1e-5), 140.0) * (0.28 + 0.72 * uPartSpec) * shadow;
          vec3 ibl = sampleEnvIBL(reflect(-V, N), uSkyAmbient, uGroundAmbient, uSunColor, L, 1.0 - uPartSpec);
          color = baseCol * (hemi + uSunColor * ndotl * shadow) + uSunColor * (spec * 0.85 + clearcoat * 0.62);
          color += ibl * (0.05 + 0.45 * fresnel) * (0.22 + 0.78 * uPartSpec);
        } else {
          // Mirrored panoramic ski goggles / chrome hardware with iridescent gold-cyan Fresnel tint
          vec3 ibl = sampleEnvIBL(reflect(-V, N), uSkyAmbient, uGroundAmbient, uSunColor, L, 0.06);
          vec3 irid = mix(vec3(0.18, 0.86, 1.00), vec3(1.00, 0.72, 0.24), clamp(f0 * 1.35, 0.0, 1.0));
          float mSpec = pow(max(dot(N, H), 1e-5), 180.0) * 1.35 * shadow;
          color = baseCol * (hemi * 0.45 + uSunColor * ndotl * shadow * 0.35)
                + ibl * mix(baseCol * 0.8 + 0.25, irid, 0.55) * (0.38 + 0.62 * fresnel)
                + uSunColor * mSpec;
        }
        color = applyFogAAA(color, vWorldPos, uCamPos, uFogColor, uFogDensity, uSunDir, uSunColor);
        color = acesFilm(color * 1.10);
      } else {
        color = baseCol * (hemi + uSunColor * ndotl * shadow) + uSunColor * spec;
        color += mix(uSkyAmbient, uSunColor, 0.35) * fresnel * (0.18 + 0.55 * uPartSpec);
        color = applyFog(color, vWorldPos, uCamPos, uFogColor, uFogDensity);
      }
      fragColor = vec4(color, 1.0);
    }
  `.trimStart();

  // 7. POWDER SPRAY & SNOWFLAKES PARTICLE SHADER
  const PARTICLE_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec4 aInstPosSize;
    layout(location = 2) in float aInstAlpha;
    uniform mat4 uViewProj;
    out float vAlpha;
    out vec3 vWorldPos;
    void main() {
      vec3 wp = aInstPosSize.xyz + aPos * aInstPosSize.w;
      vWorldPos = wp;
      vAlpha = aInstAlpha;
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `.trimStart();

  const PARTICLE_FS = `#version 300 es
    precision highp float;
    in float vAlpha;
    in vec3 vWorldPos;
    uniform vec3 uCamPos;
    uniform vec3 uSunColor;
    uniform vec3 uSkyAmbient;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    out vec4 fragColor;
    void main() {
      vec3 snowCol = clamp(uSkyAmbient * 0.6 + uSunColor * 0.55 + vec3(0.38), 0.3, 1.0);
      float dist = length(vWorldPos - uCamPos);
      float fogAmt = 1.0 - exp(-dist * uFogDensity);
      vec3 col = mix(snowCol, uFogColor, clamp(fogAmt, 0.0, 0.95));
      fragColor = vec4(col, vAlpha);
    }
  `.trimStart();


  // 8. TRANSPARENT REFLECTIVE ALPINE LAKE WATER SHADER
  const WATER_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aLocalXZ; // unit disc [-1..1]
    layout(location = 1) in vec4 aInstPosScale; // x, y, z, radius
    uniform mat4 uViewProj;
    out vec3 vWorldPos;
    out float vRadial;
    void main() {
      vRadial = length(aLocalXZ);
      vec3 wp = vec3(aInstPosScale.x + aLocalXZ.x * aInstPosScale.w, aInstPosScale.y, aInstPosScale.z + aLocalXZ.y * aInstPosScale.w * 0.76);
      vWorldPos = wp;
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `.trimStart();

  const WATER_FS = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in float vRadial;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uZenithColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uTime;
    uniform float uRealistic;
    out vec4 fragColor;

    vec3 applyFog(vec3 color, vec3 wp, vec3 camPos, vec3 fogCol, float dens) {
      float d = length(wp - camPos);
      float f = 1.0 - exp(-pow(max(d * dens, 1e-5), 1.35));
      return mix(color, fogCol, clamp(f, 0.0, 0.96));
    }

    void main() {
      if (vRadial > 1.0) discard;
      vec2 uv = vWorldPos.xz;
      // Gentle wind ripples on the alpine lake
      float r1 = sin(uv.x * 1.6 + uTime * 1.7 + uv.y * 0.9) * 0.032;
      float r2 = cos(uv.y * 2.1 - uTime * 1.4 - uv.x * 1.1) * 0.026;
      if (uRealistic > 0.5) {
        r1 += sin(uv.x * 4.3 - uTime * 2.3 + uv.y * 2.7) * 0.018;
        r2 += cos(uv.y * 4.9 + uTime * 2.0 - uv.x * 3.1) * 0.016;
      }
      vec3 N = normalize(vec3(r1, 1.0, r2));
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec3 R = reflect(-V, N);

      // Fresnel sky reflection + crisp sun sparkle on ripples
      float f0 = clamp(1.0 - dot(N, V), 0.0, 1.0);
      float fresnel = pow(max(f0, 1e-5), 3.2);
      vec3 skyRefl = mix(uHorizonColor, uZenithColor, clamp(R.y * 1.6, 0.0, 1.0));
      float sunGlint = pow(max(dot(R, L), 1e-5), uRealistic > 0.5 ? 160.0 : 96.0) * (uRealistic > 0.5 ? 2.6 : 1.8);

      // Translucent emerald-turquoise water body (clearer at shallow shore, deeper in center)
      float depth = smoothstep(1.0, 0.25, vRadial);
      vec3 waterCol = mix(vec3(0.22, 0.56, 0.54), vec3(0.05, 0.26, 0.30), depth);
      vec3 col = mix(waterCol, skyRefl, clamp(0.22 + fresnel * 0.72, 0.0, 0.94)) + uSunColor * sunGlint;
      col = applyFog(col, vWorldPos, uCamPos, uFogColor, uFogDensity);
      if (uRealistic > 0.5) {
        vec3 c = col * 1.10;
        col = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
      }

      // Transparent shallow shoreline fading cleanly into the snow/bed
      float alpha = smoothstep(1.0, 0.78, vRadial) * mix(0.50, 0.86, clamp(depth * 0.65 + fresnel * 0.5, 0.0, 1.0));
      fragColor = vec4(col, alpha);
    }
  `.trimStart();

  function compileShader(gl, type, src, label) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compile (${label}): ${log}`);
    }
    return shader;
  }

  function createProgram(gl, vsSrc, fsSrc, label) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label}-VS`);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}-FS`);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`Program link (${label}): ${log}`);
    }
    return prog;
  }

  // 9. ZERO-LATENCY x2 FRAME GENERATION (Depth-aware camera reprojection)
  const REPROJ_VS = `#version 300 es
    precision highp float;
    out vec2 vUv;
    void main() {
      vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
      vUv = p * 0.5 + 0.5;
      gl_Position = vec4(p, 0.0, 1.0);
    }
  `.trimStart();

  const REPROJ_FS = `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uColorTex;
    uniform sampler2D uDepthTex;
    uniform mat4 uReprojMat;
    uniform int uDoReproj;
    out vec4 fragColor;
    void main() {
      if (uDoReproj == 0) {
        fragColor = texture(uColorTex, vUv);
        gl_FragDepth = texture(uDepthTex, vUv).r;
        return;
      }
      float d0 = texture(uDepthTex, vUv).r;
      vec4 prev0 = uReprojMat * vec4(vUv * 2.0 - 1.0, d0 * 2.0 - 1.0, 1.0);
      vec2 pUv0 = clamp((prev0.xy / max(prev0.w, 1e-5)) * 0.5 + 0.5, vec2(0.001), vec2(0.999));

      float d1 = texture(uDepthTex, pUv0).r;
      vec4 prev1 = uReprojMat * vec4(vUv * 2.0 - 1.0, d1 * 2.0 - 1.0, 1.0);
      vec2 pUv = clamp((prev1.xy / max(prev1.w, 1e-5)) * 0.5 + 0.5, vec2(0.001), vec2(0.999));

      fragColor = texture(uColorTex, pUv);
      gl_FragDepth = d1;
    }
  `.trimStart();

  // 10. LIGHTWEIGHT AAA POST-PROCESSING (Bloom on snow highlights, subtle vignette, high-speed radial blur)
  const POST_FS = `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uColorTex;
    uniform vec2 uTexelSize;
    uniform float uSpeedBlur;
    out vec4 fragColor;
    void main() {
      vec3 base = texture(uColorTex, vUv).rgb;
      vec2 toCenter = vUv - 0.5;
      float r2 = dot(toCenter, toCenter);

      // Subtle radial speed blur at high schuss speed (stronger near screen edges)
      if (uSpeedBlur > 0.01) {
        vec2 dir = toCenter * uSpeedBlur * 0.018 * smoothstep(0.04, 0.35, r2);
        vec3 mb = base;
        mb += texture(uColorTex, clamp(vUv - dir, vec2(0.001), vec2(0.999))).rgb;
        mb += texture(uColorTex, clamp(vUv - dir * 2.0, vec2(0.001), vec2(0.999))).rgb;
        mb += texture(uColorTex, clamp(vUv - dir * 3.0, vec2(0.001), vec2(0.999))).rgb;
        base = mb * 0.25;
      }

      // Discreet 5-tap bloom on bright snow/sun highlights
      vec2 off = uTexelSize * 3.5;
      vec3 b0 = texture(uColorTex, clamp(vUv + vec2( off.x,  off.y), vec2(0.001), vec2(0.999))).rgb;
      vec3 b1 = texture(uColorTex, clamp(vUv + vec2(-off.x,  off.y), vec2(0.001), vec2(0.999))).rgb;
      vec3 b2 = texture(uColorTex, clamp(vUv + vec2( off.x, -off.y), vec2(0.001), vec2(0.999))).rgb;
      vec3 b3 = texture(uColorTex, clamp(vUv + vec2(-off.x, -off.y), vec2(0.001), vec2(0.999))).rgb;
      vec3 bloom = (
        max(base - 0.78, 0.0) +
        max(b0 - 0.78, 0.0) + max(b1 - 0.78, 0.0) +
        max(b2 - 0.78, 0.0) + max(b3 - 0.78, 0.0)
      ) * 0.20;
      vec3 col = base + bloom * 0.32;

      // Very light vignette
      float vig = 1.0 - r2 * 0.22;
      fragColor = vec4(col * vig, 1.0);
    }
  `.trimStart();

  function buildAllPrograms(gl) {
    return {
      stamp: createProgram(gl, STAMP_VS, STAMP_FS, 'stamp'),
      sky: createProgram(gl, SKY_VS, SKY_FS, 'sky'),
      terrain: createProgram(gl, TERRAIN_VS, TERRAIN_FS, 'terrain'),
      prop: createProgram(gl, PROP_VS, PROP_FS, 'prop'),
      shadowStd: createProgram(gl, SHADOW_STD_VS, SHADOW_FS, 'shadowStd'),
      shadowTerrain: createProgram(gl, SHADOW_TERRAIN_VS, SHADOW_FS, 'shadowTerrain'),
      shadowProp: createProgram(gl, SHADOW_PROP_VS, SHADOW_FS, 'shadowProp'),
      skier: createProgram(gl, SKIER_VS, SKIER_FS, 'skier'),
      particle: createProgram(gl, PARTICLE_VS, PARTICLE_FS, 'particle'),
      water: createProgram(gl, WATER_VS, WATER_FS, 'water'),
      reproj: createProgram(gl, REPROJ_VS, REPROJ_FS, 'reproj'),
      post: createProgram(gl, REPROJ_VS, POST_FS, 'post')
    };
  }

  return { buildAllPrograms };
})();
