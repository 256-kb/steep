/* src/shaders.js — WebGL2 (#version 300 es) procedural alpine shaders */
const AlpineShaders = (() => {
  const SHADOW_HELPERS = `
    float sampleShadow(sampler2D shadowMap, vec4 lightSpacePos, vec3 normal, vec3 sunDir, float texelSize, int taps) {
      vec3 proj = lightSpacePos.xyz / lightSpacePos.w;
      proj = proj * 0.5 + 0.5;
      if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z > 0.999) {
        return 1.0;
      }
      float ndotl = max(dot(normal, sunDir), 0.0);
      float bias = max(0.0045 * (1.0 - ndotl), 0.0018);
      float refDepth = proj.z - bias;

      if (taps <= 1) {
        float d = texture(shadowMap, proj.xy).r;
        return refDepth <= d ? 1.0 : 0.0;
      }

      float shadow = 0.0;
      if (taps <= 4) {
        vec2 offsets[4] = vec2[4](
          vec2(-0.75, -0.75), vec2(0.75, -0.75),
          vec2(-0.75,  0.75), vec2(0.75,  0.75)
        );
        for (int i = 0; i < 4; i++) {
          float d = texture(shadowMap, proj.xy + offsets[i] * texelSize).r;
          shadow += (refDepth <= d) ? 1.0 : 0.0;
        }
        return shadow * 0.25;
      }

      for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
          float d = texture(shadowMap, proj.xy + vec2(float(x), float(y)) * texelSize).r;
          shadow += (refDepth <= d) ? 1.0 : 0.0;
        }
      }
      return shadow / 9.0;
    }

    vec3 applyFog(vec3 color, vec3 worldPos, vec3 camPos, vec3 fogColor, float fogDensity, float time) {
      vec3 diff = worldPos - camPos;
      float dist = length(diff);
      float heightFactor = exp(-max(worldPos.y - 25.0, 0.0) * 0.0022);
      float fogAmt = 1.0 - exp(-dist * fogDensity * (0.65 + 0.55 * heightFactor));
      return mix(color, fogColor, clamp(fogAmt, 0.0, 0.96));
    }
  `;

  // 1. SKY DOME + DISTANT ALPINE PEAKS + AURORA
  const SKY_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    uniform mat4 uInvViewProj;
    out vec3 vRayDir;
    void main() {
      vec4 farPos = uInvViewProj * vec4(aPos, 1.0, 1.0);
      vRayDir = farPos.xyz / farPos.w;
      gl_Position = vec4(aPos, 0.9999, 1.0);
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
    uniform float uBlizzardFactor;
    out vec4 fragColor;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float noise2D_sky(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
        mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    float mountainRidge(vec2 dirXZ, float freq, float seed) {
      vec2 p = dirXZ * freq + vec2(seed, seed * 0.7);
      float n = noise2D_sky(p) * 0.62
              + noise2D_sky(p * 2.25 + vec2(3.1, 1.7)) * 0.26
              + noise2D_sky(p * 5.10 + vec2(7.4, 2.9)) * 0.12;
      return n;
    }

    void main() {
      vec3 dir = normalize(vRayDir - uCamPos);
      float elev = clamp(dir.y, -0.25, 1.0);
      float horizonT = pow(1.0 - clamp(elev, 0.0, 1.0), 2.35);
      vec3 sky = mix(uZenithColor, uHorizonColor, horizonT);

      // Sun & Mie atmospheric glow
      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      float sunDisc = smoothstep(0.9992, 0.99975, sunDot) * (1.0 - uBlizzardFactor * 0.85);
      float sunHalo = pow(sunDot, 14.0) * 0.42 + pow(sunDot, 120.0) * 0.55;
      sky += uSunColor * (sunHalo * (1.0 - uNightFactor * 0.75) + sunDisc * 2.4);

      vec2 horizDir = normalize(dir.xz + vec2(1e-5, 0.0));

      // Stars & Aurora Borealis in Night mode
      if (uNightFactor > 0.05 && elev > 0.02) {
        vec2 starUv = dir.xz / (dir.y + 0.35) * 110.0;
        vec2 cell = floor(starUv);
        float rnd = hash12(cell);
        if (rnd > 0.986) {
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + rnd * 50.0);
          float d = length(fract(starUv) - 0.5);
          sky += vec3(0.85, 0.92, 1.0) * smoothstep(0.22, 0.02, d) * twinkle * uNightFactor * smoothstep(0.02, 0.2, elev);
        }

        // Seamless 360 aurora ribbons
        float wave = sin(horizDir.x * 3.0 + uTime * 0.22) * 0.08 + cos(horizDir.y * 5.2 - uTime * 0.14) * 0.05;
        float band = exp(-pow((elev - (0.32 + wave)) * 7.5, 2.0));
        float curtains = 0.55 + 0.45 * sin(horizDir.x * 16.0 + horizDir.y * 12.0 + uTime * 0.7 + noise2D_sky(horizDir * 5.0) * 4.0);
        vec3 auroraCol = mix(vec3(0.10, 0.88, 0.58), vec3(0.18, 0.72, 0.95), 0.5 + 0.5 * sin(horizDir.x * 2.0 + uTime * 0.15));
        sky += auroraCol * band * curtains * 0.62 * uNightFactor * (1.0 - uBlizzardFactor * 0.7);
      }

      // 2 seamless parallax rings of distant Mont-Blanc style silhouettes around horizon
      float ridgeFar = 0.03 + mountainRidge(horizDir, 3.6, 11.3) * 0.135;
      float ridgeNear = -0.02 + mountainRidge(horizDir, 6.2, 47.9) * 0.105;

      if (dir.y < ridgeFar) {
        float h = clamp((ridgeFar - dir.y) * 14.0, 0.0, 1.0);
        vec3 farMountain = mix(uHorizonColor * 0.88, uZenithColor * 0.62 + vec3(0.14, 0.18, 0.26) * (1.0 - uNightFactor), h * 0.55);
        sky = mix(sky, farMountain, 0.72 * (1.0 - uBlizzardFactor * 0.6));
      }
      if (dir.y < ridgeNear) {
        float h = clamp((ridgeNear - dir.y) * 18.0, 0.0, 1.0);
        vec3 nearMountain = mix(uHorizonColor * 0.75, vec3(0.22, 0.29, 0.39) * (1.0 - uNightFactor * 0.72), h * 0.65);
        sky = mix(sky, nearMountain, 0.85 * (1.0 - uBlizzardFactor * 0.5));
      }

      fragColor = vec4(sky, 1.0);
    }
  `.trimStart();

  // 2. TERRAIN SHADER (Procedural snow/rock/ice + glints + PCF shadows + headlamp)
  const TERRAIN_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec4 aData; // x: curvatureAO, y: pisteMask, z: glacierMask, w: extra
    uniform mat4 uViewProj;
    uniform mat4 uLightViewProj;
    out vec3 vWorldPos;
    out vec3 vNormal;
    out vec4 vData;
    out vec4 vLightPos;
    void main() {
      vWorldPos = aPos;
      vNormal = normalize(aNormal);
      vData = aData;
      vLightPos = uLightViewProj * vec4(aPos, 1.0);
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `.trimStart();

  const TERRAIN_FS = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vNormal;
    in vec4 vData;
    in vec4 vLightPos;

    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyAmbient;
    uniform vec3 uGroundAmbient;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uTime;
    uniform float uShadowTexel;
    uniform int uShadowTaps;
    uniform sampler2D uShadowMap;
    uniform float uHeadlampOn;
    uniform vec3 uHeadlampPos;
    uniform vec3 uHeadlampDir;

    out vec4 fragColor;

    ${SHADOW_HELPERS}

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(uSunDir);

      // High-frequency organic sastrugi wind ripples (zero axis-aligned grid artifacts)
      vec2 uv = vWorldPos.xz;
      float n1 = vnoise(uv * 0.22);
      float n2 = vnoise(vec2(uv.x * 1.15 + uv.y * 0.72, uv.y * 1.15 - uv.x * 0.72));
      float n3 = vnoise(vec2(uv.x * 2.7 - uv.y * 1.6, uv.y * 2.7 + uv.x * 1.6));
      float piste = vData.y;
      vec3 detailN = normalize(N + vec3((n1 - 0.5) * 0.20 + (n3 - 0.5) * 0.08, 0.0, (n2 - 0.5) * 0.20));

      // Slope granite vs snow blend (reveals alpine rock on steep valley walls & cliff drops)
      float steepness = 1.0 - N.y;
      float rockMask = smoothstep(0.11, 0.26, steepness + (n1 - 0.5) * 0.09);
      float strata = sin(vWorldPos.y * 1.45 + n1 * 4.2 + vWorldPos.x * 0.14) * 0.5 + 0.5;
      vec3 granite = mix(vec3(0.18, 0.21, 0.26), vec3(0.37, 0.40, 0.46), strata * 0.65 + n2 * 0.35);

      // Snow & glacier ice colors
      vec3 freshSnow = mix(vec3(0.89, 0.94, 0.99), vec3(0.99, 0.995, 1.0), n2 * 0.55 + 0.45);
      vec3 glacierIce = mix(vec3(0.44, 0.76, 0.93), vec3(0.75, 0.90, 0.98), n1);
      float glacierMix = clamp(vData.z * (0.45 + 0.55 * n1), 0.0, 0.88);
      vec3 snowSurface = mix(freshSnow, glacierIce, glacierMix);
      // Slight groom tint in snowpark piste
      snowSurface = mix(snowSurface, vec3(0.93, 0.97, 1.0), piste * 0.35);

      vec3 albedo = mix(snowSurface, granite, rockMask);

      // Lighting + PCF Shadow
      float shadow = sampleShadow(uShadowMap, vLightPos, N, L, uShadowTexel, uShadowTaps);
      float ndotl = max(dot(detailN, L), 0.0);

      // Subsurface alpine snow glow (wrap lighting + cool blue shadows)
      float wrap = max((dot(detailN, L) + 0.32) / 1.32, 0.0);
      vec3 hemiAmbient = mix(uGroundAmbient, uSkyAmbient, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
      float ao = clamp(vData.x, 0.45, 1.12);

      // Specular & subtle rotated pinpoint snow crystals (no square grid)
      vec3 H = normalize(L + V);
      float specPow = mix(36.0, 12.0, rockMask);
      float spec = pow(max(dot(detailN, H), 0.0), specPow) * mix(0.28, 0.06, rockMask);

      vec2 glintUv = vec2(uv.x * 9.7 + uv.y * 5.3, uv.y * 9.7 - uv.x * 5.3);
      vec2 glintCell = floor(glintUv);
      vec2 glintLocal = fract(glintUv) - 0.5;
      float glintRnd = hash21(glintCell);
      float glintDot = smoothstep(0.24, 0.05, length(glintLocal));
      float glint = step(0.978, glintRnd) * glintDot * pow(max(dot(detailN, H), 0.0), 22.0) * (1.0 - rockMask) * 0.95;

      vec3 direct = uSunColor * (mix(wrap, ndotl, 0.68) * albedo + vec3(spec + glint)) * shadow;
      vec3 ambient = hemiAmbient * albedo * ao;
      vec3 color = direct + ambient;

      // Dynamic headlamp cone at night
      if (uHeadlampOn > 0.5) {
        vec3 toFrag = vWorldPos - uHeadlampPos;
        float distH = length(toFrag);
        vec3 dirH = toFrag / max(distH, 0.001);
        float spotCos = dot(dirH, normalize(uHeadlampDir));
        float spot = smoothstep(0.76, 0.96, spotCos);
        float atten = 1.0 / (1.0 + 0.012 * distH + 0.0014 * distH * distH);
        float ndotH = max(dot(detailN, -dirH), 0.0);
        color += vec3(1.0, 0.93, 0.82) * albedo * spot * atten * ndotH * 2.8;
      }

      color = applyFog(color, vWorldPos, uCamPos, uFogColor, uFogDensity, uTime);
      fragColor = vec4(color, 1.0);
    }
  `.trimStart();

  // 3. INSTANCED PROPS SHADER (Trees, Rocks, Chalets, Pylons, Gates)
  const PROP_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec3 aColor;
    layout(location = 3) in vec2 aMat; // x: spec/rough, y: emissive
    layout(location = 4) in vec4 aInstPosScale; // xyz pos, w scale
    layout(location = 5) in vec4 aInstRotVar;   // x yaw, y tiltX, z tiltZ, w var

    uniform mat4 uViewProj;
    uniform mat4 uLightViewProj;

    out vec3 vWorldPos;
    out vec3 vNormal;
    out vec3 vColor;
    out vec2 vMat;
    out float vVar;
    out vec4 vLightPos;

    mat3 rotFromEuler(float yaw, float tx, float tz) {
      float cy = cos(yaw), sy = sin(yaw);
      float cx = cos(tx), sx = sin(tx);
      float cz = cos(tz), sz = sin(tz);
      mat3 ry = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
      mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
      mat3 rz = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
      return ry * rx * rz;
    }

    void main() {
      mat3 rot = rotFromEuler(aInstRotVar.x, aInstRotVar.y, aInstRotVar.z);
      vec3 worldPos = aInstPosScale.xyz + rot * (aPos * aInstPosScale.w);
      vWorldPos = worldPos;
      vNormal = normalize(rot * aNormal);
      vColor = aColor;
      vMat = aMat;
      vVar = aInstRotVar.w;
      vLightPos = uLightViewProj * vec4(worldPos, 1.0);
      gl_Position = uViewProj * vec4(worldPos, 1.0);
    }
  `.trimStart();

  const PROP_FS = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vNormal;
    in vec3 vColor;
    in vec2 vMat;
    in float vVar;
    in vec4 vLightPos;

    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyAmbient;
    uniform vec3 uGroundAmbient;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uTime;
    uniform float uShadowTexel;
    uniform int uShadowTaps;
    uniform sampler2D uShadowMap;
    uniform float uNightFactor;
    uniform float uHeadlampOn;
    uniform vec3 uHeadlampPos;
    uniform vec3 uHeadlampDir;

    out vec4 fragColor;

    ${SHADOW_HELPERS}

    void main() {
      vec3 N = normalize(vNormal);
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(uCamPos - vWorldPos);

      // Subtle variation per instance
      vec3 baseCol = vColor * mix(0.88, 1.12, vVar);
      float shadow = sampleShadow(uShadowMap, vLightPos, N, L, uShadowTexel, uShadowTaps);
      float ndotl = max(dot(N, L), 0.0);
      vec3 hemi = mix(uGroundAmbient, uSkyAmbient, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));

      vec3 H = normalize(L + V);
      float spec = pow(max(dot(N, H), 0.0), 28.0) * vMat.x * 0.45 * shadow;

      vec3 color = baseCol * (hemi + uSunColor * ndotl * shadow) + uSunColor * spec;

      // Emissive chalet windows & gate beacons
      if (vMat.y > 0.1) {
        float glowBoost = mix(0.7, 1.9, uNightFactor);
        color += vColor * vMat.y * glowBoost;
      }

      if (uHeadlampOn > 0.5) {
        vec3 toFrag = vWorldPos - uHeadlampPos;
        float distH = length(toFrag);
        vec3 dirH = toFrag / max(distH, 0.001);
        float spot = smoothstep(0.76, 0.96, dot(dirH, normalize(uHeadlampDir)));
        float atten = 1.0 / (1.0 + 0.014 * distH + 0.0016 * distH * distH);
        color += baseCol * spot * atten * max(dot(N, -dirH), 0.0) * 2.2;
      }

      color = applyFog(color, vWorldPos, uCamPos, uFogColor, uFogDensity, uTime);
      fragColor = vec4(color, 1.0);
    }
  `.trimStart();

  // 4. SHADOW PASS SHADERS (Terrain/Skier standard + Instanced Props)
  const SHADOW_STD_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    uniform mat4 uLightMVP;
    void main() {
      gl_Position = uLightMVP * vec4(aPos, 1.0);
    }
  `.trimStart();

  const SHADOW_PROP_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 4) in vec4 aInstPosScale;
    layout(location = 5) in vec4 aInstRotVar;
    uniform mat4 uLightViewProj;

    mat3 rotFromEuler(float yaw, float tx, float tz) {
      float cy = cos(yaw), sy = sin(yaw);
      float cx = cos(tx), sx = sin(tx);
      float cz = cos(tz), sz = sin(tz);
      mat3 ry = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
      mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
      mat3 rz = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0);
      return ry * rx * rz;
    }

    void main() {
      mat3 rot = rotFromEuler(aInstRotVar.x, aInstRotVar.y, aInstRotVar.z);
      vec3 worldPos = aInstPosScale.xyz + rot * (aPos * aInstPosScale.w);
      gl_Position = uLightViewProj * vec4(worldPos, 1.0);
    }
  `.trimStart();

  const SHADOW_FS = `#version 300 es
    precision highp float;
    void main() {}
  `.trimStart();

  // 5. ARTICULATED SKIER SHADER (PBR-lite + Fresnel + Goggle Sky Reflection)
  const SKIER_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    uniform mat4 uModel;
    uniform mat4 uViewProj;
    uniform mat4 uLightViewProj;
    out vec3 vWorldPos;
    out vec3 vNormal;
    out vec4 vLightPos;
    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNormal = normalize(mat3(uModel) * aNormal);
      vLightPos = uLightViewProj * wp;
      gl_Position = uViewProj * wp;
    }
  `.trimStart();

  const SKIER_FS = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vNormal;
    in vec4 vLightPos;

    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyAmbient;
    uniform vec3 uGroundAmbient;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uTime;
    uniform float uShadowTexel;
    uniform int uShadowTaps;
    uniform sampler2D uShadowMap;
    uniform vec3 uPartColor;
    uniform float uPartSpec; // 0..1
    uniform float uPartEmissive;

    out vec4 fragColor;

    ${SHADOW_HELPERS}

    void main() {
      vec3 N = normalize(vNormal);
      vec3 L = normalize(uSunDir);
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 H = normalize(L + V);

      float shadow = sampleShadow(uShadowMap, vLightPos, N, L, uShadowTexel, uShadowTaps);
      float ndotl = max(dot(N, L), 0.0);
      vec3 hemi = mix(uGroundAmbient, uSkyAmbient, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

      float shininess = mix(16.0, 96.0, uPartSpec);
      float spec = pow(max(dot(N, H), 0.0), shininess) * (0.2 + 0.85 * uPartSpec) * shadow;

      vec3 color = uPartColor * (hemi + uSunColor * ndotl * shadow) + uSunColor * spec;
      // Alpine rim light & goggle reflection
      color += mix(uSkyAmbient, uSunColor, 0.35) * fresnel * (0.22 + 0.65 * uPartSpec);
      color += uPartColor * uPartEmissive;

      color = applyFog(color, vWorldPos, uCamPos, uFogColor, uFogDensity, uTime);
      fragColor = vec4(color, 1.0);
    }
  `.trimStart();

  // 6. PERSISTENT SKI TRACKS SHADER
  const TRACK_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in float aAlpha;
    uniform mat4 uViewProj;
    out float vAlpha;
    out vec3 vWorldPos;
    void main() {
      vAlpha = aAlpha;
      vWorldPos = aPos;
      gl_Position = uViewProj * vec4(aPos + vec3(0.0, 0.035, 0.0), 1.0);
    }
  `.trimStart();

  const TRACK_FS = `#version 300 es
    precision highp float;
    in float vAlpha;
    in vec3 vWorldPos;
    uniform vec3 uCamPos;
    uniform vec3 uSkyAmbient;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    out vec4 fragColor;
    void main() {
      vec3 grooveCol = mix(vec3(0.45, 0.62, 0.80), uSkyAmbient * 0.85, 0.5);
      float dist = length(vWorldPos - uCamPos);
      float fogAmt = 1.0 - exp(-dist * uFogDensity);
      vec3 col = mix(grooveCol, uFogColor, clamp(fogAmt, 0.0, 0.95));
      fragColor = vec4(col, vAlpha * 0.68);
    }
  `.trimStart();

  // 7. INSTANCED POWDER / SNOWFLAKE PARTICLES SHADER
  const PARTICLE_VS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec4 aInstPosSize; // xyz pos, w size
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
      vec3 snowCol = clamp(uSkyAmbient * 0.65 + uSunColor * 0.55 + vec3(0.32), 0.25, 1.0);
      float dist = length(vWorldPos - uCamPos);
      float fogAmt = 1.0 - exp(-dist * uFogDensity);
      vec3 col = mix(snowCol, uFogColor, clamp(fogAmt, 0.0, 0.95));
      fragColor = vec4(col, vAlpha);
    }
  `.trimStart();

  function compileShader(gl, type, src, label) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compile error (${label}): ${log}`);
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
      throw new Error(`Program link error (${label}): ${log}`);
    }
    return prog;
  }

  function buildAllPrograms(gl) {
    return {
      sky: createProgram(gl, SKY_VS, SKY_FS, 'sky'),
      terrain: createProgram(gl, TERRAIN_VS, TERRAIN_FS, 'terrain'),
      prop: createProgram(gl, PROP_VS, PROP_FS, 'prop'),
      shadowStd: createProgram(gl, SHADOW_STD_VS, SHADOW_FS, 'shadowStd'),
      shadowProp: createProgram(gl, SHADOW_PROP_VS, SHADOW_FS, 'shadowProp'),
      skier: createProgram(gl, SKIER_VS, SKIER_FS, 'skier'),
      track: createProgram(gl, TRACK_VS, TRACK_FS, 'track'),
      particle: createProgram(gl, PARTICLE_VS, PARTICLE_FS, 'particle')
    };
  }

  return { buildAllPrograms };
})();
