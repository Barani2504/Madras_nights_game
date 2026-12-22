import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Stage2AoParams, Stage2SsrParams } from './stage2Params';
import { computeFrameJitterR2, getSharedBlueNoiseTexture } from './postFxUtils';

const FULLSCREEN_VERT = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// 1. Horizon-Based GTAO Fragment Shader (Blue-Noise + R2 Frame Jitter)
// ---------------------------------------------------------------------------
const GTAO_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDepth;
  uniform sampler2D tBlueNoise;
  uniform vec2 uResolution;
  uniform vec2 uFrameJitter;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform mat4 uInvProj;
  uniform float uRadius;
  uniform float uIntensity;
  uniform float uBias;
  uniform float uDirections;
  uniform float uSteps;
  uniform float uFadeStart;
  uniform float uFadeEnd;
  in vec2 vUv;
  out vec4 fragColor;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uCameraNear * uCameraFar) / max(0.0001, (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear)));
  }

  vec3 viewPosFromDepth(vec2 uv, float depth) {
    vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 vp = uInvProj * ndc;
    return vp.xyz / max(0.0001, vp.w);
  }

  vec3 reconstructNormal(vec2 uv, vec3 centerPos, vec2 texel) {
    float dR = textureLod(tDepth, uv + vec2(texel.x, 0.0), 0.0).r;
    float dL = textureLod(tDepth, uv - vec2(texel.x, 0.0), 0.0).r;
    float dU = textureLod(tDepth, uv + vec2(0.0, texel.y), 0.0).r;
    float dD = textureLod(tDepth, uv - vec2(0.0, texel.y), 0.0).r;
    vec3 pR = viewPosFromDepth(uv + vec2(texel.x, 0.0), dR);
    vec3 pL = viewPosFromDepth(uv - vec2(texel.x, 0.0), dL);
    vec3 pU = viewPosFromDepth(uv + vec2(0.0, texel.y), dU);
    vec3 pD = viewPosFromDepth(uv - vec2(0.0, texel.y), dD);
    vec3 dX = abs(pR.z - centerPos.z) < abs(pL.z - centerPos.z) ? (pR - centerPos) : (centerPos - pL);
    vec3 dY = abs(pU.z - centerPos.z) < abs(pD.z - centerPos.z) ? (pU - centerPos) : (centerPos - pD);
    vec3 n = cross(dX, dY);
    float len = length(n);
    return len > 0.00001 ? n / len : vec3(0.0, 0.0, 1.0);
  }

  void main() {
    float depth = textureLod(tDepth, vUv, 0.0).r;
    if (depth >= 0.99985) {
      fragColor = vec4(1.0, 1.0, 0.0, 1.0);
      return;
    }

    float viewDepth = linearizeDepth(depth);
    float distFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, viewDepth);
    if (distFade <= 0.005 || uIntensity <= 0.005) {
      fragColor = vec4(1.0, clamp(viewDepth / 2000.0, 0.0, 1.0), 0.0, 1.0);
      return;
    }

    vec2 texel = 1.0 / max(vec2(1.0), uResolution);
    vec3 viewPos = viewPosFromDepth(vUv, depth);
    vec3 normal = reconstructNormal(vUv, viewPos, texel);
    vec3 viewDir = normalize(-viewPos);

    // Project world-space AO radius to screen UV footprint
    float screenRadius = clamp((uRadius / max(10.0, viewDepth)) * 0.42, 0.004, 0.055);
    vec2 aspect = vec2(uResolution.y / max(1.0, uResolution.x), 1.0);

    // 64x64 RGBA Blue-Noise + golden-ratio R2 temporal rotation (eliminates screen-locked grid)
    vec4 bn = textureLod(tBlueNoise, (gl_FragCoord.xy + uFrameJitter * 64.0) / 64.0, 0.0);
    float baseAngle = bn.r * 3.14159265;
    float stepJitter = bn.g;

    float occSum = 0.0;
    float dirCount = max(1.0, uDirections);
    float stepCount = max(1.0, uSteps);

    for (int d = 0; d < 4; d++) {
      if (float(d) >= dirCount) break;
      float angle = baseAngle + (float(d) / dirCount) * 3.14159265;
      vec2 dirUv = vec2(cos(angle), sin(angle)) * aspect * screenRadius;

      float maxSinPos = 0.0;
      float maxSinNeg = 0.0;

      for (int s = 0; s < 5; s++) {
        if (float(s) >= stepCount) break;
        float frac = (float(s) + 0.35 + stepJitter * 0.55) / stepCount;

        // Positive horizon march
        vec2 uvPos = vUv + dirUv * frac;
        if (uvPos.x > 0.0 && uvPos.x < 1.0 && uvPos.y > 0.0 && uvPos.y < 1.0) {
          float sd = textureLod(tDepth, uvPos, 0.0).r;
          if (sd < 0.99985) {
            vec3 sp = viewPosFromDepth(uvPos, sd);
            vec3 diff = sp - viewPos;
            float dist = length(diff);
            if (dist > 0.25 && dist < uRadius * 1.9) {
              float falloff = 1.0 - smoothstep(uRadius * 0.55, uRadius * 1.85, dist);
              float elev = max(0.0, dot(normal, diff / dist) - uBias);
              maxSinPos = max(maxSinPos, elev * falloff);
            }
          }
        }

        // Negative horizon march
        vec2 uvNeg = vUv - dirUv * frac;
        if (uvNeg.x > 0.0 && uvNeg.x < 1.0 && uvNeg.y > 0.0 && uvNeg.y < 1.0) {
          float sd = textureLod(tDepth, uvNeg, 0.0).r;
          if (sd < 0.99985) {
            vec3 sp = viewPosFromDepth(uvNeg, sd);
            vec3 diff = sp - viewPos;
            float dist = length(diff);
            if (dist > 0.25 && dist < uRadius * 1.9) {
              float falloff = 1.0 - smoothstep(uRadius * 0.55, uRadius * 1.85, dist);
              float elev = max(0.0, dot(normal, diff / dist) - uBias);
              maxSinNeg = max(maxSinNeg, elev * falloff);
            }
          }
        }
      }

      // Ground-truth ambient occlusion visibility integral approximation per slice
      float sliceOcc = 0.5 * (maxSinPos + maxSinNeg);
      // Slight boost at grazing view angles (tight architectural corners)
      float ndv = clamp(dot(normal, viewDir), 0.15, 1.0);
      occSum += sliceOcc * mix(1.12, 0.96, ndv);
    }

    float rawOcc = clamp((occSum / dirCount) * uIntensity * distFade, 0.0, 0.72);
    float ao = 1.0 - rawOcc;
    fragColor = vec4(ao, clamp(viewDepth / 2000.0, 0.0, 1.0), 0.0, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// 2. Depth-Aware Bilateral Separable Blur Shader (GTAO Denoise)
// ---------------------------------------------------------------------------
const BILATERAL_BLUR_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tAo;
  uniform vec2 uDirection;
  in vec2 vUv;
  out vec4 fragColor;

  void main() {
    vec2 center = textureLod(tAo, vUv, 0.0).rg;
    float centerAo = center.r;
    float centerDepth = center.g;
    if (centerDepth >= 0.995) {
      fragColor = vec4(1.0, centerDepth, 0.0, 1.0);
      return;
    }

    float sum = centerAo * 0.26;
    float weightSum = 0.26;

    // 7-tap depth-preserving bilateral kernel (wider smooth eliminates blue-noise variance)
    float offsets[3];
    offsets[0] = 1.0;
    offsets[1] = 2.0;
    offsets[2] = 3.25;
    float weights[3];
    weights[0] = 0.20;
    weights[1] = 0.11;
    weights[2] = 0.06;

    float depthTol = max(0.0022, centerDepth * 0.045);

    for (int i = 0; i < 3; i++) {
      vec2 off = uDirection * offsets[i];

      vec2 sA = textureLod(tAo, vUv + off, 0.0).rg;
      float dDiffA = abs(sA.g - centerDepth) / depthTol;
      float wA = weights[i] * exp(-dDiffA * dDiffA * 1.45);
      sum += sA.r * wA;
      weightSum += wA;

      vec2 sB = textureLod(tAo, vUv - off, 0.0).rg;
      float dDiffB = abs(sB.g - centerDepth) / depthTol;
      float wB = weights[i] * exp(-dDiffB * dDiffB * 1.45);
      sum += sB.r * wB;
      weightSum += wB;
    }

    fragColor = vec4(sum / max(0.0001, weightSum), centerDepth, 0.0, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// 3. Wet-Road Screen-Space Reflections Shader (Blue-Noise + Soft HDR Cap)
// ---------------------------------------------------------------------------
const WET_SSR_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform sampler2D tBlueNoise;
  uniform vec2 uFrameJitter;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform mat4 uInvProj;
  uniform mat4 uProj;
  uniform mat4 uCamWorld;
  uniform float uStrength;
  uniform float uSteps;
  uniform float uMaxDist;
  uniform float uThickness;
  uniform float uPuddleThreshold;
  uniform float uRainRippleAmp;
  uniform float uTime;
  in vec2 vUv;
  out vec4 fragColor;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uCameraNear * uCameraFar) / max(0.0001, (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear)));
  }

  vec3 viewPosFromDepth(vec2 uv, float depth) {
    vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 vp = uInvProj * ndc;
    return vp.xyz / max(0.0001, vp.w);
  }

  // Deterministic tile-free puddle & rainwater sheet field in world XZ
  float puddleField(vec2 p) {
    float n1 = sin(p.x * 0.0085 + 0.7) * cos(p.y * 0.0092 - 0.4);
    float n2 = sin((p.x * 0.72 + p.y * 0.69) * 0.021 + 1.3) * 0.55;
    float n3 = cos((p.x * 0.61 - p.y * 0.79) * 0.044 - 0.9) * 0.25;
    return clamp(0.5 + (n1 + n2 + n3) * 0.32, 0.0, 1.0);
  }

  vec3 softCapHdr(vec3 c) {
    // Soft-knee highlight compression so reflected emissives & bright sky never wash wet tarmac white
    return c / (vec3(1.0) + c * 0.72);
  }

  void main() {
    if (uStrength <= 0.01) {
      fragColor = vec4(0.0);
      return;
    }

    float depth = textureLod(tDepth, vUv, 0.0).r;
    if (depth >= 0.99985) {
      fragColor = vec4(0.0);
      return;
    }

    vec3 viewPos = viewPosFromDepth(vUv, depth);
    float viewDist = -viewPos.z;
    if (viewDist > 1250.0) {
      fragColor = vec4(0.0);
      return;
    }

    // Reconstruct world position to identify wet horizontal roads / plazas (near ground plane)
    vec3 worldPos = (uCamWorld * vec4(viewPos, 1.0)).xyz;
    // Only apply road SSR on horizontal ground-level surfaces (avoid elevated walls/cars/sky)
    if (worldPos.y < -3.0 || worldPos.y > 46.0) {
      fragColor = vec4(0.0);
      return;
    }

    // Reconstruct view-space normal via screen-space derivatives (guarded against zero cross product)
    vec3 dPdx = dFdx(viewPos);
    vec3 dPdy = dFdy(viewPos);
    vec3 crossN = cross(dPdx, dPdy);
    float crossLen = length(crossN);
    if (crossLen < 1e-6) {
      fragColor = vec4(0.0);
      return;
    }
    vec3 viewNormal = crossN / crossLen;
    vec3 worldRaw = (uCamWorld * vec4(viewNormal, 0.0)).xyz;
    float worldLen = length(worldRaw);
    if (worldLen < 1e-6) {
      fragColor = vec4(0.0);
      return;
    }
    vec3 worldNormal = worldRaw / worldLen;

    // Strictly restrict SSR to upward-facing road/puddle planes (normal.y > 0.84)
    float upMask = smoothstep(0.84, 0.96, worldNormal.y);
    if (upMask <= 0.01) {
      fragColor = vec4(0.0);
      return;
    }

    // Puddle coverage mask modulated by weather wetness
    float pField = puddleField(worldPos.xz);
    float puddleMask = smoothstep(uPuddleThreshold - 0.14, uPuddleThreshold + 0.14, pField);
    float surfaceMask = upMask * mix(0.24, 1.0, puddleMask);
    if (surfaceMask <= 0.02) {
      fragColor = vec4(0.0);
      return;
    }

    // Raindrop capillary ripple perturbation on wet monsoon puddles
    vec3 rippleWorldN = worldNormal;
    if (uRainRippleAmp > 0.001) {
      float rx = sin(worldPos.x * 0.24 + uTime * 7.2) * cos(worldPos.z * 0.21 - uTime * 5.8);
      float rz = cos(worldPos.x * 0.19 - uTime * 6.4) * sin(worldPos.z * 0.26 + uTime * 8.1);
      rippleWorldN = normalize(vec3(rx * uRainRippleAmp, 1.0, rz * uRainRippleAmp));
    }

    // Transform perturbed normal back to view space via transpose of camera rotation (mat3)
    mat3 worldToViewRot = mat3(
      uCamWorld[0].x, uCamWorld[1].x, uCamWorld[2].x,
      uCamWorld[0].y, uCamWorld[1].y, uCamWorld[2].y,
      uCamWorld[0].z, uCamWorld[1].z, uCamWorld[2].z
    );
    vec3 nViewRaw = worldToViewRot * rippleWorldN;
    float nViewLen = length(nViewRaw);
    vec3 nView = nViewLen > 1e-6 ? (nViewRaw / nViewLen) : vec3(0.0, 1.0, 0.0);
    float vPosLen = length(viewPos);
    if (vPosLen < 1e-5) {
      fragColor = vec4(0.0);
      return;
    }
    vec3 vDir = viewPos / vPosLen;
    vec3 reflDir = reflect(vDir, nView);

    // Reject rays pointing back toward camera
    if (reflDir.z >= -0.02) {
      fragColor = vec4(0.0);
      return;
    }

    // Schlick Fresnel grazing reflectance (tamed so daytime shallow views do not turn milk-white)
    float ndv = clamp(dot(-vDir, nView), 0.0, 1.0);
    float fresnel = 0.05 + 0.78 * pow(max(1e-4, 1.0 - ndv), 3.6);

    float stepCount = max(4.0, uSteps);
    vec4 bn = textureLod(tBlueNoise, (gl_FragCoord.xy + uFrameJitter * 64.0) / 64.0, 0.0);
    float jitter = bn.b;
    float baseStep = uMaxDist / stepCount;

    vec3 hitColor = vec3(0.0);
    float hitConfidence = 0.0;
    vec3 prevRayPos = viewPos;

    for (int i = 0; i < 24; i++) {
      if (float(i) >= stepCount) break;
      float t = (float(i) + 0.35 + jitter * 0.65) * baseStep;
      // Progressive stride expansion covers both nearby cars and tall neon skyscrapers
      float marchDist = t * (0.65 + 0.85 * (float(i) / stepCount));
      vec3 rayPos = viewPos + reflDir * marchDist;
      if (rayPos.z >= -uCameraNear) break;

      vec4 clip = uProj * vec4(rayPos, 1.0);
      vec2 rayUv = (clip.xy / max(0.0001, clip.w)) * 0.5 + 0.5;
      if (rayUv.x < 0.01 || rayUv.x > 0.99 || rayUv.y < 0.01 || rayUv.y > 0.99) {
        break;
      }

      float sceneDepth = textureLod(tDepth, rayUv, 0.0).r;
      if (sceneDepth < 0.9998) {
        float sceneLinearZ = linearizeDepth(sceneDepth);
        float rayLinearZ = -rayPos.z;
        float dz = rayLinearZ - sceneLinearZ;
        float adaptiveThick = uThickness + marchDist * 0.09;

        if (dz > 0.6 && dz < adaptiveThick) {
          // 2-step binary refinement between prevRayPos and rayPos for crisp building/car reflections
          vec3 lo = prevRayPos;
          vec3 hi = rayPos;
          vec2 bestUv = rayUv;
          for (int b = 0; b < 2; b++) {
            vec3 mid = 0.5 * (lo + hi);
            vec4 mClip = uProj * vec4(mid, 1.0);
            vec2 mUv = (mClip.xy / max(0.0001, mClip.w)) * 0.5 + 0.5;
            float mDepth = linearizeDepth(textureLod(tDepth, clamp(mUv, vec2(0.002), vec2(0.998)), 0.0).r);
            if (-mid.z > mDepth) {
              hi = mid;
              bestUv = mUv;
            } else {
              lo = mid;
            }
          }

          // Smooth screen-edge fade so reflections never clip harshly at viewport border
          vec2 edge = min(bestUv, 1.0 - bestUv);
          float edgeFade = smoothstep(0.0, 0.14, min(edge.x, edge.y));
          float marchFade = 1.0 - smoothstep(0.68, 1.0, float(i) / stepCount);
          hitColor = softCapHdr(textureLod(tColor, clamp(bestUv, vec2(0.002), vec2(0.998)), 0.0).rgb);
          hitConfidence = edgeFade * marchFade;
          break;
        }
      }
      prevRayPos = rayPos;
    }

    bool hcBad = !(hitColor.r >= -64000.0 && hitColor.r <= 64000.0) || !(hitColor.g >= -64000.0 && hitColor.g <= 64000.0) || !(hitColor.b >= -64000.0 && hitColor.b <= 64000.0);
    if (hitConfidence <= 0.01 || hcBad) {
      fragColor = vec4(0.0);
      return;
    }

    // Distance fade + dark-asphalt-preserving reflection alpha cap
    float distFade = 1.0 - smoothstep(640.0, 1180.0, viewDist);
    float alpha = clamp(hitConfidence * fresnel * surfaceMask * uStrength * distFade, 0.0, 0.56);
    fragColor = vec4(clamp(hitColor, vec3(0.0), vec3(16.0)), alpha);
  }
`;

// ---------------------------------------------------------------------------
// 4. Depth-Aware 5-Tap Wet SSR Denoise Shader (Eliminates Half-Res SSR Stipple)
// ---------------------------------------------------------------------------
const SSR_BLUR_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tSsr;
  uniform sampler2D tDepth;
  uniform vec2 uTexel;
  uniform float uCameraNear;
  uniform float uCameraFar;
  in vec2 vUv;
  out vec4 fragColor;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uCameraNear * uCameraFar) / max(0.0001, (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear)));
  }

  bool isNonFinite4(vec4 v) {
    return !(v.x >= -64000.0 && v.x <= 64000.0) || !(v.y >= -64000.0 && v.y <= 64000.0) || !(v.z >= -64000.0 && v.z <= 64000.0) || !(v.w >= -64000.0 && v.w <= 64000.0);
  }

  void main() {
    vec4 center = textureLod(tSsr, vUv, 0.0);
    if (isNonFinite4(center)) center = vec4(0.0);
    float dC = linearizeDepth(textureLod(tDepth, vUv, 0.0).r);
    float tol = max(3.5, dC * 0.07);

    vec4 accum = center * 0.34;
    float wSum = 0.34;

    vec2 offs[4];
    offs[0] = vec2(uTexel.x, 0.0);
    offs[1] = vec2(-uTexel.x, 0.0);
    offs[2] = vec2(0.0, uTexel.y);
    offs[3] = vec2(0.0, -uTexel.y);

    for (int i = 0; i < 4; i++) {
      vec2 uvN = clamp(vUv + offs[i], vec2(0.002), vec2(0.998));
      vec4 s = textureLod(tSsr, uvN, 0.0);
      if (isNonFinite4(s)) continue;
      float dN = linearizeDepth(textureLod(tDepth, uvN, 0.0).r);
      float diff = abs(dN - dC) / tol;
      float w = 0.165 * exp(-diff * diff * 1.6);
      accum += s * w;
      wSum += w;
    }

    vec4 res = accum / max(0.0001, wSum);
    fragColor = isNonFinite4(res) ? vec4(0.0) : res;
  }
`;

// ---------------------------------------------------------------------------
// 5. Stage 2 Depth-Aware Bilateral Upsample + Composite Shader
// ---------------------------------------------------------------------------
const COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform sampler2D tAo;
  uniform sampler2D tSsr;
  uniform vec2 uAoTexel;
  uniform vec2 uSsrTexel;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform float uAoEnabled;
  uniform float uSsrEnabled;
  in vec2 vUv;
  out vec4 fragColor;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uCameraNear * uCameraFar) / max(0.0001, (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear)));
  }

  float sampleAoBilateral(vec2 uv, float centerDepthNorm) {
    // 4-tap depth-aware bilateral upsample from half/three-quarter-res AO buffer (R=ao, G=depthNorm)
    vec2 halfPx = uAoTexel * 0.5;
    vec2 offsets[4];
    offsets[0] = vec2(-halfPx.x, -halfPx.y);
    offsets[1] = vec2( halfPx.x, -halfPx.y);
    offsets[2] = vec2(-halfPx.x,  halfPx.y);
    offsets[3] = vec2( halfPx.x,  halfPx.y);

    float tol = max(0.0028, centerDepthNorm * 0.055);
    float aoSum = 0.0;
    float wSum = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 suv = clamp(uv + offsets[i], vec2(0.001), vec2(0.999));
      vec2 s = textureLod(tAo, suv, 0.0).rg;
      float diff = abs(s.g - centerDepthNorm) / tol;
      float w = exp(-diff * diff * 1.5);
      aoSum += s.r * w;
      wSum += w;
    }
    return wSum > 0.0001 ? (aoSum / wSum) : textureLod(tAo, uv, 0.0).r;
  }

  vec4 sampleSsrBilateral(vec2 uv, float centerLinearD) {
    vec2 halfPx = uSsrTexel * 0.5;
    vec2 offsets[4];
    offsets[0] = vec2(-halfPx.x, -halfPx.y);
    offsets[1] = vec2( halfPx.x, -halfPx.y);
    offsets[2] = vec2(-halfPx.x,  halfPx.y);
    offsets[3] = vec2( halfPx.x,  halfPx.y);

    float tol = max(3.5, centerLinearD * 0.065);
    vec4 ssrSum = vec4(0.0);
    float wSum = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 suv = clamp(uv + offsets[i], vec2(0.001), vec2(0.999));
      vec4 s = textureLod(tSsr, suv, 0.0);
      float sd = linearizeDepth(textureLod(tDepth, suv, 0.0).r);
      float diff = abs(sd - centerLinearD) / tol;
      float w = exp(-diff * diff * 1.6);
      ssrSum += s * w;
      wSum += w;
    }
    return wSum > 0.0001 ? (ssrSum / wSum) : textureLod(tSsr, uv, 0.0);
  }

  bool isNonFinite1(float x) {
    return !(x >= -64000.0 && x <= 64000.0);
  }
  bool isNonFinite3(vec3 v) {
    return isNonFinite1(v.x) || isNonFinite1(v.y) || isNonFinite1(v.z);
  }
  bool isNonFinite4(vec4 v) {
    return isNonFinite3(v.xyz) || isNonFinite1(v.w);
  }

  void main() {
    vec4 scene = texture(tDiffuse, vUv);
    vec3 col = isNonFinite3(scene.rgb) ? vec3(0.0) : scene.rgb;
    float rawDepth = textureLod(tDepth, vUv, 0.0).r;
    float linearD = rawDepth < 0.99985 ? linearizeDepth(rawDepth) : 2000.0;

    if (uAoEnabled > 0.5 && rawDepth < 0.99985) {
      float ao = sampleAoBilateral(vUv, clamp(linearD / 2000.0, 0.0, 1.0));
      if (!isNonFinite1(ao)) {
        ao = clamp(ao, 0.25, 1.0);
        // Colored indirect shadow preservation (subtle cool indigo bounce inside AO crevices)
        vec3 aoTint = mix(vec3(0.84, 0.89, 0.98) * ao, vec3(1.0), ao);
        col *= aoTint;
      }
    }

    if (uSsrEnabled > 0.5 && rawDepth < 0.99985) {
      vec4 ssr = sampleSsrBilateral(vUv, linearD);
      if (!isNonFinite4(ssr)) {
        float a = clamp(ssr.a, 0.0, 0.54);
        // Preserve dark charcoal wet asphalt while showing crisp colored neon/sky reflections
        col = mix(col, col * 0.50 + ssr.rgb * 0.72, a);
      }
    }

    if (isNonFinite3(col)) col = vec3(0.0);
    fragColor = vec4(clamp(col, vec3(0.0), vec3(24.0)), scene.a);
  }
`;

/**
 * Stage 2 Screen-Space Realism Pass:
 * Combines half/three-quarter-res Horizon GTAO (blue-noise + R2 jitter + 7-tap bilateral blur + 4-tap bilateral upsample)
 * and Wet-Road Screen-Space Reflections (blue-noise + soft HDR cap + 5-tap depth blur + 4-tap bilateral upsample)
 * using the hardware DepthTexture attached to EffectComposer's render target. Zero per-frame heap allocations.
 */
export class Stage2ScreenSpacePass extends Pass {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly getDepthTexture?: () => THREE.DepthTexture | null;
  private readonly fsQuad: FullScreenQuad;

  private readonly gtaoMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly ssrMat: THREE.ShaderMaterial;
  private readonly ssrBlurMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly blitMat: THREE.ShaderMaterial;

  private aoTargetA: THREE.WebGLRenderTarget;
  private aoTargetB: THREE.WebGLRenderTarget;
  private ssrTargetA: THREE.WebGLRenderTarget;
  private ssrTargetB: THREE.WebGLRenderTarget;
  private safeCompTarget: THREE.WebGLRenderTarget | null;

  private fullW: number;
  private fullH: number;
  private aoScale = 0.5;
  private ssrScale = 0.5;
  private aoEnabled = false;
  private ssrEnabled = false;
  private frameCounter = 0;
  private readonly jitterScratch = { x: 0, y: 0 };

  private readonly invProjScratch = new THREE.Matrix4();

  constructor(
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    getDepthTexture?: () => THREE.DepthTexture | null
  ) {
    super();
    this.camera = camera;
    this.getDepthTexture = getDepthTexture;
    this.needsSwap = true;
    this.fullW = Math.max(64, Math.floor(width));
    this.fullH = Math.max(64, Math.floor(height));

    const blueNoiseTex = getSharedBlueNoiseTexture();

    this.aoTargetA = this.createTarget(Math.max(32, Math.floor(this.fullW * 0.5)), Math.max(32, Math.floor(this.fullH * 0.5)), false);
    this.aoTargetB = this.createTarget(Math.max(32, Math.floor(this.fullW * 0.5)), Math.max(32, Math.floor(this.fullH * 0.5)), false);
    this.ssrTargetA = this.createTarget(Math.max(32, Math.floor(this.fullW * 0.5)), Math.max(32, Math.floor(this.fullH * 0.5)), true);
    this.ssrTargetB = this.createTarget(Math.max(32, Math.floor(this.fullW * 0.5)), Math.max(32, Math.floor(this.fullH * 0.5)), true);
    this.safeCompTarget = null;
    this.blitMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: `
        precision highp float;
        uniform sampler2D tDiffuse;
        in vec2 vUv;
        out vec4 fragColor;
        void main() {
          fragColor = texture(tDiffuse, vUv);
        }
      `,
      uniforms: { tDiffuse: { value: null } },
      depthTest: false,
      depthWrite: false,
    });

    this.gtaoMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: GTAO_FRAG,
      uniforms: {
        tDepth: { value: null },
        tBlueNoise: { value: blueNoiseTex },
        uResolution: { value: new THREE.Vector2(this.aoTargetA.width, this.aoTargetA.height) },
        uFrameJitter: { value: new THREE.Vector2(0, 0) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
        uInvProj: { value: new THREE.Matrix4() },
        uRadius: { value: 28 },
        uIntensity: { value: 1.0 },
        uBias: { value: 0.14 },
        uDirections: { value: 3 },
        uSteps: { value: 4 },
        uFadeStart: { value: 420 },
        uFadeEnd: { value: 1200 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BILATERAL_BLUR_FRAG,
      uniforms: {
        tAo: { value: null },
        uDirection: { value: new THREE.Vector2(1 / this.aoTargetA.width, 0) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.ssrMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: WET_SSR_FRAG,
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        tBlueNoise: { value: blueNoiseTex },
        uFrameJitter: { value: new THREE.Vector2(0, 0) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
        uInvProj: { value: new THREE.Matrix4() },
        uProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uStrength: { value: 0.45 },
        uSteps: { value: 16 },
        uMaxDist: { value: 420 },
        uThickness: { value: 18 },
        uPuddleThreshold: { value: 0.36 },
        uRainRippleAmp: { value: 0.025 },
        uTime: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.ssrBlurMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: SSR_BLUR_FRAG,
      uniforms: {
        tSsr: { value: null },
        tDepth: { value: null },
        uTexel: { value: new THREE.Vector2(1 / this.ssrTargetA.width, 1 / this.ssrTargetA.height) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tAo: { value: this.aoTargetA.texture },
        tSsr: { value: this.ssrTargetB.texture },
        uAoTexel: { value: new THREE.Vector2(1 / this.aoTargetA.width, 1 / this.aoTargetA.height) },
        uSsrTexel: { value: new THREE.Vector2(1 / this.ssrTargetA.width, 1 / this.ssrTargetA.height) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
        uAoEnabled: { value: 0 },
        uSsrEnabled: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.fsQuad = new FullScreenQuad(this.compositeMat);
  }

  private createTarget(w: number, h: number, halfFloat: boolean): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type: halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
  }

  public syncParams(ao: Stage2AoParams, ssr: Stage2SsrParams, worldTime: number): void {
    this.aoEnabled = ao.enabled;
    this.ssrEnabled = ssr.enabled;
    this.enabled = ao.enabled || ssr.enabled;

    if (ao.enabled) {
      if (Math.abs(ao.resolutionScale - this.aoScale) > 0.02) {
        this.aoScale = ao.resolutionScale;
        this.resizeSubTargets();
      }
      this.gtaoMat.uniforms.uRadius.value = ao.radius;
      this.gtaoMat.uniforms.uIntensity.value = ao.intensity;
      this.gtaoMat.uniforms.uDirections.value = ao.directions;
      this.gtaoMat.uniforms.uSteps.value = ao.steps;
      this.gtaoMat.uniforms.uFadeStart.value = ao.fadeStart;
      this.gtaoMat.uniforms.uFadeEnd.value = ao.fadeEnd;
    }

    if (ssr.enabled) {
      if (Math.abs(ssr.resolutionScale - this.ssrScale) > 0.02) {
        this.ssrScale = ssr.resolutionScale;
        this.resizeSubTargets();
      }
      this.ssrMat.uniforms.uStrength.value = ssr.strength;
      this.ssrMat.uniforms.uSteps.value = ssr.steps;
      this.ssrMat.uniforms.uMaxDist.value = ssr.maxDistance;
      this.ssrMat.uniforms.uThickness.value = ssr.thickness;
      this.ssrMat.uniforms.uPuddleThreshold.value = ssr.puddleThreshold;
      this.ssrMat.uniforms.uRainRippleAmp.value = ssr.rainRippleAmp;
      this.ssrMat.uniforms.uTime.value = worldTime;
    }

    this.compositeMat.uniforms.uAoEnabled.value = ao.enabled ? 1 : 0;
    this.compositeMat.uniforms.uSsrEnabled.value = ssr.enabled ? 1 : 0;
  }

  private resizeSubTargets(): void {
    const aoW = Math.max(32, Math.floor(this.fullW * Math.max(0.25, this.aoScale)));
    const aoH = Math.max(32, Math.floor(this.fullH * Math.max(0.25, this.aoScale)));
    this.aoTargetA.setSize(aoW, aoH);
    this.aoTargetB.setSize(aoW, aoH);
    this.gtaoMat.uniforms.uResolution.value.set(aoW, aoH);
    this.compositeMat.uniforms.uAoTexel.value.set(1 / aoW, 1 / aoH);

    const ssrW = Math.max(32, Math.floor(this.fullW * Math.max(0.25, this.ssrScale)));
    const ssrH = Math.max(32, Math.floor(this.fullH * Math.max(0.25, this.ssrScale)));
    this.ssrTargetA.setSize(ssrW, ssrH);
    this.ssrTargetB.setSize(ssrW, ssrH);
    this.ssrBlurMat.uniforms.uTexel.value.set(1 / ssrW, 1 / ssrH);
    this.compositeMat.uniforms.uSsrTexel.value.set(1 / ssrW, 1 / ssrH);
    if (this.safeCompTarget) {
      this.safeCompTarget.setSize(this.fullW, this.fullH);
    }
  }

  public override setSize(width: number, height: number): void {
    const w = Math.max(64, Math.floor(width));
    const h = Math.max(64, Math.floor(height));
    if (w === this.fullW && h === this.fullH) return;
    this.fullW = w;
    this.fullH = h;
    this.resizeSubTargets();
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    const depthTex = this.getDepthTexture?.() ?? readBuffer.depthTexture;
    if (!depthTex || (!this.aoEnabled && !this.ssrEnabled)) {
      this.needsSwap = false;
      return;
    }
    this.needsSwap = true;

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    // Advance per-frame R2 blue-noise temporal offset
    this.frameCounter = (this.frameCounter + 1) | 0;
    computeFrameJitterR2(this.frameCounter, this.jitterScratch);

    this.invProjScratch.copy(this.camera.projectionMatrix).invert();

    // 1. GTAO + Separable 7-tap Depth-Aware Bilateral Blur
    if (this.aoEnabled) {
      this.gtaoMat.uniforms.tDepth.value = depthTex;
      this.gtaoMat.uniforms.uFrameJitter.value.set(this.jitterScratch.x, this.jitterScratch.y);
      this.gtaoMat.uniforms.uCameraNear.value = this.camera.near;
      this.gtaoMat.uniforms.uCameraFar.value = this.camera.far;
      this.gtaoMat.uniforms.uInvProj.value.copy(this.invProjScratch);

      this.fsQuad.material = this.gtaoMat;
      renderer.setRenderTarget(this.aoTargetA);
      this.fsQuad.render(renderer);

      // Horizontal bilateral blur: aoTargetA -> aoTargetB
      this.blurMat.uniforms.tAo.value = this.aoTargetA.texture;
      this.blurMat.uniforms.uDirection.value.set(1 / this.aoTargetA.width, 0);
      this.fsQuad.material = this.blurMat;
      renderer.setRenderTarget(this.aoTargetB);
      this.fsQuad.render(renderer);

      // Vertical bilateral blur: aoTargetB -> aoTargetA
      this.blurMat.uniforms.tAo.value = this.aoTargetB.texture;
      this.blurMat.uniforms.uDirection.value.set(0, 1 / this.aoTargetA.height);
      renderer.setRenderTarget(this.aoTargetA);
      this.fsQuad.render(renderer);
    }

    // 2. Wet-Road Screen-Space Reflections + 5-Tap Depth-Aware Denoise
    if (this.ssrEnabled) {
      this.ssrMat.uniforms.tColor.value = readBuffer.texture;
      this.ssrMat.uniforms.tDepth.value = depthTex;
      this.ssrMat.uniforms.uFrameJitter.value.set(this.jitterScratch.x, this.jitterScratch.y);
      this.ssrMat.uniforms.uCameraNear.value = this.camera.near;
      this.ssrMat.uniforms.uCameraFar.value = this.camera.far;
      this.ssrMat.uniforms.uInvProj.value.copy(this.invProjScratch);
      this.ssrMat.uniforms.uProj.value.copy(this.camera.projectionMatrix);
      this.ssrMat.uniforms.uCamWorld.value.copy(this.camera.matrixWorld);

      this.fsQuad.material = this.ssrMat;
      renderer.setRenderTarget(this.ssrTargetA);
      this.fsQuad.render(renderer);

      // Depth-aware 5-tap blur: ssrTargetA -> ssrTargetB (eliminates half-res raymarch grid)
      this.ssrBlurMat.uniforms.tSsr.value = this.ssrTargetA.texture;
      this.ssrBlurMat.uniforms.tDepth.value = depthTex;
      this.ssrBlurMat.uniforms.uCameraNear.value = this.camera.near;
      this.ssrBlurMat.uniforms.uCameraFar.value = this.camera.far;
      this.fsQuad.material = this.ssrBlurMat;
      renderer.setRenderTarget(this.ssrTargetB);
      this.fsQuad.render(renderer);
    }

    // 3. Full-Res Depth-Aware Bilateral Upsample + Composite into writeBuffer
    this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compositeMat.uniforms.tDepth.value = depthTex;
    this.compositeMat.uniforms.tAo.value = this.aoTargetA.texture;
    this.compositeMat.uniforms.tSsr.value = this.ssrTargetB.texture;
    this.compositeMat.uniforms.uCameraNear.value = this.camera.near;
    this.compositeMat.uniforms.uCameraFar.value = this.camera.far;

    this.fsQuad.material = this.compositeMat;
    if (!this.renderToScreen && writeBuffer.depthTexture && writeBuffer.depthTexture === depthTex) {
      // Avoid WebGL2 feedback loop: composite into depth-free intermediate target, then blit color only.
      if (!this.safeCompTarget) {
        this.safeCompTarget = this.createTarget(this.fullW, this.fullH, true);
      } else if (
        this.safeCompTarget.width !== writeBuffer.width ||
        this.safeCompTarget.height !== writeBuffer.height
      ) {
        this.safeCompTarget.setSize(writeBuffer.width, writeBuffer.height);
      }
      renderer.setRenderTarget(this.safeCompTarget);
      this.fsQuad.render(renderer);

      this.blitMat.uniforms.tDiffuse.value = this.safeCompTarget.texture;
      this.fsQuad.material = this.blitMat;
      renderer.setRenderTarget(writeBuffer);
      this.fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.fsQuad.render(renderer);
    }

    renderer.autoClear = prevAutoClear;
  }

  public override dispose(): void {
    this.aoTargetA.dispose();
    this.aoTargetB.dispose();
    this.ssrTargetA.dispose();
    this.ssrTargetB.dispose();
    this.safeCompTarget?.dispose();
    this.gtaoMat.dispose();
    this.blurMat.dispose();
    this.ssrMat.dispose();
    this.ssrBlurMat.dispose();
    this.compositeMat.dispose();
    this.blitMat.dispose();
    this.fsQuad.dispose();
  }
}

export function createStage2ScreenSpacePass(
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  getDepthTexture?: () => THREE.DepthTexture | null
): Stage2ScreenSpacePass {
  return new Stage2ScreenSpacePass(camera, width, height, getDepthTexture);
}
