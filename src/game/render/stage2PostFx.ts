import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import type { Stage2AoParams, Stage2SsrParams } from './stage2Params';

/**
 * stage2PostFx.ts — Stage 2 Screen-Space Realism (Lazy-Loaded GPU Module):
 *
 * Executes in a single EffectComposer Pass immediately after `RenderPass` and BEFORE `UnrealBloomPass`,
 * reading `readBuffer.depthTexture` directly with ZERO extra scene geometry passes:
 *   1. Partial-res Horizon GTAO (depth-based with 4-tap edge-aware normal reconstruction)
 *   2. Separable 5-tap Bilateral Depth-Aware Blur (H + V, eliminates noise without edge halos)
 *   3. Partial-res Wet-Road & Monsoon Puddle Screen-Space Reflections (SSR) with rain-ripple shimmer
 *   4. Full-res HDR Composite into `writeBuffer` (preserves HDR emissives; feeds reflected neon into Bloom!)
 *
 * Dynamically imported ONLY on hardware GPUs when AO or SSR is active — Low & Software-GL never load it.
 */

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const GTAO_FRAG = /* glsl */ `
  uniform sampler2D tDepth;
  uniform mat4 uProjInv;
  uniform vec2 uDepthTexel;
  uniform float uProjScaleY;
  uniform float uAoRadius;
  uniform int uAoDirs;
  uniform int uAoSteps;
  uniform float uFadeStart;
  uniform float uFadeEnd;

  varying vec2 vUv;

  const float MARINA_PI = 3.14159265359;

  float interleavedGradientNoise(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  vec3 reconstructViewPos(vec2 uv, float depth) {
    vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 viewH = uProjInv * clip;
    return viewH.xyz / max(1e-5, viewH.w);
  }

  void main() {
    float dC = texture2D(tDepth, vUv).r;
    if (dC >= 0.99985) {
      gl_FragColor = vec4(1.0, 5000.0, 0.0, 1.0);
      return;
    }

    vec3 pC = reconstructViewPos(vUv, dC);
    float viewDepth = -pC.z;
    if (viewDepth >= uFadeEnd) {
      gl_FragColor = vec4(1.0, viewDepth, 0.0, 1.0);
      return;
    }

    // 4-tap edge-preserving geometric normal reconstruction (eliminates silhouette dark halos)
    float dL = texture2D(tDepth, vUv - vec2(uDepthTexel.x, 0.0)).r;
    float dR = texture2D(tDepth, vUv + vec2(uDepthTexel.x, 0.0)).r;
    float dD = texture2D(tDepth, vUv - vec2(0.0, uDepthTexel.y)).r;
    float dU = texture2D(tDepth, vUv + vec2(0.0, uDepthTexel.y)).r;

    vec3 pL = reconstructViewPos(vUv - vec2(uDepthTexel.x, 0.0), dL);
    vec3 pR = reconstructViewPos(vUv + vec2(uDepthTexel.x, 0.0), dR);
    vec3 pD = reconstructViewPos(vUv - vec2(0.0, uDepthTexel.y), dD);
    vec3 pU = reconstructViewPos(vUv + vec2(0.0, uDepthTexel.y), dU);

    vec3 dx = abs(pR.z - pC.z) < abs(pC.z - pL.z) ? (pR - pC) : (pC - pL);
    vec3 dy = abs(pU.z - pC.z) < abs(pC.z - pD.z) ? (pU - pC) : (pC - pD);
    vec3 viewNormal = normalize(cross(dx, dy));

    float noise = interleavedGradientNoise(gl_FragCoord.xy);
    float screenRadiusPx = clamp((uAoRadius * uProjScaleY) / max(6.0, viewDepth), 2.5, 42.0);
    vec2 radiusUv = screenRadiusPx * uDepthTexel;
    float invRadiusSq = 1.0 / max(1.0, uAoRadius * uAoRadius);

    float occSum = 0.0;
    float dirCount = max(1.0, float(uAoDirs));
    float stepCount = max(1.0, float(uAoSteps));

    for (int d = 0; d < 4; d++) {
      if (d >= uAoDirs) break;
      float angle = (float(d) + noise) * (MARINA_PI / dirCount);
      vec2 dir = vec2(cos(angle), sin(angle));
      float maxHPos = 0.0;
      float maxHNeg = 0.0;

      for (int s = 1; s <= 5; s++) {
        if (s > uAoSteps) break;
        float frac = (float(s) - 0.35 + noise * 0.35) / stepCount;
        vec2 off = dir * radiusUv * frac;

        // Positive horizon direction
        vec2 uvP = vUv + off;
        if (uvP.x > 0.0 && uvP.x < 1.0 && uvP.y > 0.0 && uvP.y < 1.0) {
          float dS = texture2D(tDepth, uvP).r;
          if (dS < 0.99985) {
            vec3 diff = reconstructViewPos(uvP, dS) - pC;
            float dist2 = dot(diff, diff);
            float atten = clamp(1.0 - dist2 * invRadiusSq, 0.0, 1.0);
            float h = dot(diff * inversesqrt(max(1e-5, dist2)), viewNormal) - 0.14;
            maxHPos = max(maxHPos, clamp(h, 0.0, 1.0) * atten);
          }
        }

        // Negative horizon direction
        vec2 uvN = vUv - off;
        if (uvN.x > 0.0 && uvN.x < 1.0 && uvN.y > 0.0 && uvN.y < 1.0) {
          float dS = texture2D(tDepth, uvN).r;
          if (dS < 0.99985) {
            vec3 diff = reconstructViewPos(uvN, dS) - pC;
            float dist2 = dot(diff, diff);
            float atten = clamp(1.0 - dist2 * invRadiusSq, 0.0, 1.0);
            float h = dot(diff * inversesqrt(max(1e-5, dist2)), viewNormal) - 0.14;
            maxHNeg = max(maxHNeg, clamp(h, 0.0, 1.0) * atten);
          }
        }
      }
      occSum += 0.5 * (maxHPos + maxHNeg);
    }

    float rawAo = clamp(1.0 - (occSum / dirCount) * 1.18, 0.12, 1.0);
    float distFade = smoothstep(uFadeStart, uFadeEnd, viewDepth);
    float finalAo = mix(rawAo, 1.0, distFade);

    gl_FragColor = vec4(finalAo, viewDepth, 0.0, 1.0);
  }
`;

const BILATERAL_BLUR_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uStep;
  uniform float uDepthSharpness;

  varying vec2 vUv;

  void main() {
    vec2 center = texture2D(tInput, vUv).rg;
    float aoSum = center.r * 0.28;
    float wSum = 0.28;

    float weights[4];
    weights[0] = 0.22;
    weights[1] = 0.22;
    weights[2] = 0.14;
    weights[3] = 0.14;

    float offsets[4];
    offsets[0] = -1.0;
    offsets[1] = 1.0;
    offsets[2] = -2.25;
    offsets[3] = 2.25;

    for (int i = 0; i < 4; i++) {
      vec2 sampleVal = texture2D(tInput, vUv + uStep * offsets[i]).rg;
      float dz = abs(center.g - sampleVal.g);
      float w = weights[i] * exp(-dz * uDepthSharpness);
      aoSum += sampleVal.r * w;
      wSum += w;
    }

    gl_FragColor = vec4(aoSum / max(1e-4, wSum), center.g, 0.0, 1.0);
  }
`;

const WET_SSR_FRAG = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform mat4 uProj;
  uniform mat4 uProjInv;
  uniform mat4 uCamWorld;
  uniform vec2 uDepthTexel;
  uniform float uWetness;
  uniform float uPuddleThreshold;
  uniform float uRainRippleAmp;
  uniform float uTime;
  uniform float uMaxDist;
  uniform float uThickness;
  uniform int uSteps;

  varying vec2 vUv;

  float interleavedGradientNoise(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  vec3 reconstructViewPos(vec2 uv, float depth) {
    vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 viewH = uProjInv * clip;
    return viewH.xyz / max(1e-5, viewH.w);
  }

  // Matches evaluatePuddleMask() in stage2Params.ts
  float evaluatePuddleMask(vec2 xz, float wetness, float threshold) {
    if (wetness <= 0.02) return 0.0;
    float n1 = sin(xz.x * 0.021 + 0.7) * cos(xz.y * 0.019 - 0.4);
    float n2 = sin((xz.x * 0.037 - xz.y * 0.031) + 1.9) * 0.5;
    float n3 = cos((xz.x * 0.013 + xz.y * 0.043) - 1.1) * 0.35;
    float field = 0.5 + (n1 + n2 + n3) * 0.27;
    float puddle = smoothstep(threshold, threshold + 0.18, field);
    float film = max(0.0, wetness - 0.35) * 0.55;
    return min(1.0, max(puddle * wetness, film));
  }

  void main() {
    float dC = texture2D(tDepth, vUv).r;
    if (dC >= 0.99985) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec3 viewPos = reconstructViewPos(vUv, dC);
    float viewDepth = -viewPos.z;
    if (viewDepth > 1350.0) {
      gl_FragColor = vec4(0.0);
      return;
    }

    // Reconstruct world position and early-out for buildings, vehicles & elevated geometry
    vec3 worldPos = (uCamWorld * vec4(viewPos, 1.0)).xyz;
    if (worldPos.y < -5.8 || worldPos.y > 2.4) {
      gl_FragColor = vec4(0.0);
      return;
    }

    // Edge-safe geometric normal
    float dL = texture2D(tDepth, vUv - vec2(uDepthTexel.x, 0.0)).r;
    float dR = texture2D(tDepth, vUv + vec2(uDepthTexel.x, 0.0)).r;
    float dD = texture2D(tDepth, vUv - vec2(0.0, uDepthTexel.y)).r;
    float dU = texture2D(tDepth, vUv + vec2(0.0, uDepthTexel.y)).r;

    vec3 pL = reconstructViewPos(vUv - vec2(uDepthTexel.x, 0.0), dL);
    vec3 pR = reconstructViewPos(vUv + vec2(uDepthTexel.x, 0.0), dR);
    vec3 pD = reconstructViewPos(vUv - vec2(0.0, uDepthTexel.y), dD);
    vec3 pU = reconstructViewPos(vUv + vec2(0.0, uDepthTexel.y), dU);

    vec3 dx = abs(pR.z - viewPos.z) < abs(viewPos.z - pL.z) ? (pR - viewPos) : (viewPos - pL);
    vec3 dy = abs(pU.z - viewPos.z) < abs(viewPos.z - pD.z) ? (pU - viewPos) : (viewPos - pD);
    vec3 viewNormal = normalize(cross(dx, dy));
    vec3 worldNormal = normalize(mat3(uCamWorld) * viewNormal);

    // Strictly restrict reflections to horizontal road/sidewalk/water planes
    if (worldNormal.y < 0.84) {
      gl_FragColor = vec4(0.0);
      return;
    }

    bool isOcean = worldPos.y < -1.5;
    float puddle = isOcean ? 0.92 : evaluatePuddleMask(worldPos.xz, uWetness, uPuddleThreshold);
    if (puddle <= 0.02) {
      gl_FragColor = vec4(0.0);
      return;
    }

    // Subtle monsoon raindrop ripple normal perturbation on wet puddles & ocean
    vec3 perturbedViewN = viewNormal;
    if (uRainRippleAmp > 0.0005 || isOcean) {
      float amp = isOcean ? max(0.016, uRainRippleAmp) : uRainRippleAmp * puddle;
      float r1 = sin(worldPos.x * 0.28 + uTime * 5.2) * cos(worldPos.z * 0.26 - uTime * 4.7);
      float r2 = cos((worldPos.x * 0.19 - worldPos.z * 0.24) + uTime * 3.8);
      perturbedViewN = normalize(viewNormal + vec3(r1 * amp, 0.0, r2 * amp));
    }

    vec3 viewDir = normalize(-viewPos);
    vec3 reflDir = normalize(reflect(-viewDir, perturbedViewN));
    // Fade rays reflecting back behind the camera
    float backFade = smoothstep(0.15, -0.15, reflDir.z);
    if (backFade <= 0.01) {
      gl_FragColor = vec4(0.0);
      return;
    }

    // Screen-space raymarch from viewPos along reflDir
    float stepCount = max(6.0, float(uSteps));
    float jitter = interleavedGradientNoise(gl_FragCoord.xy + fract(uTime) * 23.0);
    float stepLen = uMaxDist / stepCount;

    bool hit = false;
    vec2 hitUv = vec2(0.0);
    float prevT = 0.0;
    float currT = stepLen * (0.45 + jitter * 0.65);

    for (int i = 0; i < 24; i++) {
      if (i >= uSteps) break;
      vec3 rayPos = viewPos + reflDir * currT;
      if (rayPos.z >= -1.5) break;

      vec4 proj = uProj * vec4(rayPos, 1.0);
      vec2 sampleUv = (proj.xy / max(1e-5, proj.w)) * 0.5 + 0.5;
      if (sampleUv.x <= 0.0 || sampleUv.x >= 1.0 || sampleUv.y <= 0.0 || sampleUv.y >= 1.0) {
        break;
      }

      float sampledDepth = texture2D(tDepth, sampleUv).r;
      if (sampledDepth < 0.99985) {
        vec3 sampledViewPos = reconstructViewPos(sampleUv, sampledDepth);
        float rayDepth = -rayPos.z;
        float sceneDepth = -sampledViewPos.z;
        float delta = rayDepth - sceneDepth;

        if (delta > 0.35 && delta < uThickness + currT * 0.08) {
          // 3 binary refinement iterations for crisp building & neon-sign reflections
          hitUv = sampleUv;
          float lo = prevT;
          float hi = currT;
          for (int b = 0; b < 3; b++) {
            float mid = 0.5 * (lo + hi);
            vec3 midPos = viewPos + reflDir * mid;
            vec4 midProj = uProj * vec4(midPos, 1.0);
            vec2 midUv = (midProj.xy / max(1e-5, midProj.w)) * 0.5 + 0.5;
            if (midUv.x > 0.0 && midUv.x < 1.0 && midUv.y > 0.0 && midUv.y < 1.0) {
              float midD = texture2D(tDepth, midUv).r;
              float midSceneZ = -reconstructViewPos(midUv, midD).z;
              if (-midPos.z > midSceneZ) {
                hi = mid;
                hitUv = midUv;
              } else {
                lo = mid;
              }
            }
          }
          hit = true;
          break;
        }
      }

      prevT = currT;
      currT += stepLen * (1.0 + float(i) * 0.04);
    }

    if (!hit) {
      gl_FragColor = vec4(0.0);
      return;
    }

    // Smooth screen-edge vignette so reflections never clip harshly at viewport boundaries
    vec2 edge = smoothstep(vec2(0.0), vec2(0.11), hitUv) * smoothstep(vec2(1.0), vec2(0.89), hitUv);
    float edgeFade = edge.x * edge.y;
    float distFade = 1.0 - smoothstep(0.65, 1.0, currT / uMaxDist);
    float ndotv = clamp(dot(viewDir, perturbedViewN), 0.0, 1.0);
    float fresnel = 0.08 + 0.92 * pow(1.0 - ndotv, 3.2);

    vec3 reflCol = min(vec3(5.5), texture2D(tColor, hitUv).rgb);
    float conf = clamp(edgeFade * distFade * backFade * fresnel * puddle, 0.0, 1.0);
    gl_FragColor = vec4(reflCol, conf);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tAo;
  uniform sampler2D tSsr;
  uniform float uAoEnabled;
  uniform float uAoIntensity;
  uniform float uSsrEnabled;
  uniform float uSsrStrength;

  varying vec2 vUv;

  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    vec3 col = base.rgb;

    // 1. Apply Ground-Truth Horizon AO (preserving bright HDR emissives like neon & headlights)
    if (uAoEnabled > 0.5) {
      float ao = texture2D(tAo, vUv).r;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float emissiveKeep = smoothstep(0.95, 2.2, luma);
      col *= mix(1.0, ao, uAoIntensity * (1.0 - emissiveKeep));
    }

    // 2. Composite Wet-Road & Puddle Screen-Space Reflections (pre-bloom -> reflected neon blooms!)
    if (uSsrEnabled > 0.5) {
      vec4 ssr = texture2D(tSsr, vUv);
      float alpha = clamp(ssr.a * uSsrStrength, 0.0, 0.86);
      // Preserve dark wet asphalt base while layering crisp specular & neon reflections
      vec3 reflTarget = max(col * 0.62, ssr.rgb);
      col = mix(col, reflTarget, alpha);
    }

    gl_FragColor = vec4(col, base.a);
  }
`;

export class Stage2ScreenSpacePass extends Pass {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly fsQuad: FullScreenQuad;

  private readonly aoTargetA: THREE.WebGLRenderTarget;
  private readonly aoTargetB: THREE.WebGLRenderTarget;
  private readonly ssrTarget: THREE.WebGLRenderTarget;

  private readonly gtaoMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly ssrMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;

  private fullW = 1280;
  private fullH = 720;
  private aoScale = 0.5;
  private ssrScale = 0.5;
  private aoActive = false;
  private ssrActive = false;

  constructor(camera: THREE.PerspectiveCamera, width: number, height: number) {
    super();
    this.camera = camera;
    this.needsSwap = true;
    this.fullW = Math.max(64, Math.floor(width));
    this.fullH = Math.max(64, Math.floor(height));

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.aoTargetA = new THREE.WebGLRenderTarget(
      Math.max(32, Math.floor(this.fullW * 0.5)),
      Math.max(32, Math.floor(this.fullH * 0.5)),
      rtOpts
    );
    this.aoTargetB = this.aoTargetA.clone();
    this.ssrTarget = this.aoTargetA.clone();

    this.gtaoMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: GTAO_FRAG,
      uniforms: {
        tDepth: { value: null },
        uProjInv: { value: new THREE.Matrix4() },
        uDepthTexel: { value: new THREE.Vector2(1 / this.fullW, 1 / this.fullH) },
        uProjScaleY: { value: 360 },
        uAoRadius: { value: 16.5 },
        uAoDirs: { value: 3 },
        uAoSteps: { value: 4 },
        uFadeStart: { value: 1150 },
        uFadeEnd: { value: 1750 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BILATERAL_BLUR_FRAG,
      uniforms: {
        tInput: { value: null },
        uStep: { value: new THREE.Vector2(1 / 320, 0) },
        uDepthSharpness: { value: 0.18 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.ssrMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: WET_SSR_FRAG,
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        uProj: { value: new THREE.Matrix4() },
        uProjInv: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uDepthTexel: { value: new THREE.Vector2(1 / this.fullW, 1 / this.fullH) },
        uWetness: { value: 0.5 },
        uPuddleThreshold: { value: 0.42 },
        uRainRippleAmp: { value: 0.008 },
        uTime: { value: 0 },
        uMaxDist: { value: 420 },
        uThickness: { value: 14.0 },
        uSteps: { value: 16 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        tAo: { value: this.aoTargetA.texture },
        tSsr: { value: this.ssrTarget.texture },
        uAoEnabled: { value: 0 },
        uAoIntensity: { value: 0.78 },
        uSsrEnabled: { value: 0 },
        uSsrStrength: { value: 0.6 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.fsQuad = new FullScreenQuad(this.compositeMat);
  }

  public syncParams(ao: Stage2AoParams, ssr: Stage2SsrParams, worldTime: number): void {
    this.aoActive = ao.enabled;
    this.ssrActive = ssr.enabled;
    this.enabled = ao.enabled || ssr.enabled;

    if (ao.enabled) {
      if (Math.abs(ao.resolutionScale - this.aoScale) > 0.01) {
        this.aoScale = ao.resolutionScale;
        this.resizeInternalTargets();
      }
      this.gtaoMat.uniforms.uAoRadius.value = ao.radius;
      this.gtaoMat.uniforms.uAoDirs.value = ao.directions;
      this.gtaoMat.uniforms.uAoSteps.value = ao.steps;
      this.gtaoMat.uniforms.uFadeStart.value = ao.fadeStart;
      this.gtaoMat.uniforms.uFadeEnd.value = ao.fadeEnd;
      this.blurMat.uniforms.uDepthSharpness.value = ao.depthSharpness;
      this.compositeMat.uniforms.uAoIntensity.value = ao.intensity;
    }

    if (ssr.enabled) {
      if (Math.abs(ssr.resolutionScale - this.ssrScale) > 0.01) {
        this.ssrScale = ssr.resolutionScale;
        this.resizeInternalTargets();
      }
      this.ssrMat.uniforms.uWetness.value = ssr.wetness;
      this.ssrMat.uniforms.uPuddleThreshold.value = ssr.puddleThreshold;
      this.ssrMat.uniforms.uRainRippleAmp.value = ssr.rainRippleAmp;
      this.ssrMat.uniforms.uTime.value = worldTime;
      this.ssrMat.uniforms.uMaxDist.value = ssr.maxDistance;
      this.ssrMat.uniforms.uThickness.value = ssr.thickness;
      this.ssrMat.uniforms.uSteps.value = ssr.steps;
      this.compositeMat.uniforms.uSsrStrength.value = ssr.strength;
    }

    this.compositeMat.uniforms.uAoEnabled.value = ao.enabled ? 1 : 0;
    this.compositeMat.uniforms.uSsrEnabled.value = ssr.enabled ? 1 : 0;
  }

  public override setSize(width: number, height: number): void {
    this.fullW = Math.max(64, Math.floor(width));
    this.fullH = Math.max(64, Math.floor(height));
    this.resizeInternalTargets();
  }

  private resizeInternalTargets(): void {
    const aoW = Math.max(32, Math.floor(this.fullW * Math.max(0.35, this.aoScale)));
    const aoH = Math.max(32, Math.floor(this.fullH * Math.max(0.35, this.aoScale)));
    if (this.aoTargetA.width !== aoW || this.aoTargetA.height !== aoH) {
      this.aoTargetA.setSize(aoW, aoH);
      this.aoTargetB.setSize(aoW, aoH);
    }

    const ssrW = Math.max(32, Math.floor(this.fullW * Math.max(0.35, this.ssrScale)));
    const ssrH = Math.max(32, Math.floor(this.fullH * Math.max(0.35, this.ssrScale)));
    if (this.ssrTarget.width !== ssrW || this.ssrTarget.height !== ssrH) {
      this.ssrTarget.setSize(ssrW, ssrH);
    }
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    const depthTex = readBuffer.depthTexture;
    if (!depthTex || (!this.aoActive && !this.ssrActive)) {
      // Safe passthrough if depth texture is unavailable on an exotic WebGL driver
      this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
      this.compositeMat.uniforms.uAoEnabled.value = 0;
      this.compositeMat.uniforms.uSsrEnabled.value = 0;
      this.fsQuad.material = this.compositeMat;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.fsQuad.render(renderer);
      return;
    }

    const invW = 1 / Math.max(1, readBuffer.width);
    const invH = 1 / Math.max(1, readBuffer.height);

    // 1. Horizon GTAO + Separable Bilateral Depth-Aware Blur
    if (this.aoActive) {
      const gtaoU = this.gtaoMat.uniforms;
      gtaoU.tDepth.value = depthTex;
      (gtaoU.uProjInv.value as THREE.Matrix4).copy(this.camera.projectionMatrixInverse);
      (gtaoU.uDepthTexel.value as THREE.Vector2).set(invW, invH);
      gtaoU.uProjScaleY.value =
        this.camera.projectionMatrix.elements[5] * 0.5 * readBuffer.height;

      this.fsQuad.material = this.gtaoMat;
      renderer.setRenderTarget(this.aoTargetA);
      this.fsQuad.render(renderer);

      // Horizontal bilateral blur: aoTargetA -> aoTargetB
      const blurU = this.blurMat.uniforms;
      blurU.tInput.value = this.aoTargetA.texture;
      (blurU.uStep.value as THREE.Vector2).set(1 / Math.max(1, this.aoTargetA.width), 0);
      this.fsQuad.material = this.blurMat;
      renderer.setRenderTarget(this.aoTargetB);
      this.fsQuad.render(renderer);

      // Vertical bilateral blur: aoTargetB -> aoTargetA
      blurU.tInput.value = this.aoTargetB.texture;
      (blurU.uStep.value as THREE.Vector2).set(0, 1 / Math.max(1, this.aoTargetA.height));
      renderer.setRenderTarget(this.aoTargetA);
      this.fsQuad.render(renderer);
    }

    // 2. Wet-Road & Monsoon Puddle Screen-Space Reflections
    if (this.ssrActive) {
      const ssrU = this.ssrMat.uniforms;
      ssrU.tColor.value = readBuffer.texture;
      ssrU.tDepth.value = depthTex;
      (ssrU.uProj.value as THREE.Matrix4).copy(this.camera.projectionMatrix);
      (ssrU.uProjInv.value as THREE.Matrix4).copy(this.camera.projectionMatrixInverse);
      (ssrU.uCamWorld.value as THREE.Matrix4).copy(this.camera.matrixWorld);
      (ssrU.uDepthTexel.value as THREE.Vector2).set(invW, invH);

      this.fsQuad.material = this.ssrMat;
      renderer.setRenderTarget(this.ssrTarget);
      this.fsQuad.render(renderer);
    }

    // 3. Full-Res HDR Composite into writeBuffer (ready for UnrealBloomPass -> OutputPass -> FXAA)
    this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.fsQuad.material = this.compositeMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  public override dispose(): void {
    this.aoTargetA.dispose();
    this.aoTargetB.dispose();
    this.ssrTarget.dispose();
    this.gtaoMat.dispose();
    this.blurMat.dispose();
    this.ssrMat.dispose();
    this.compositeMat.dispose();
    this.fsQuad.dispose();
  }
}

export function createStage2ScreenSpacePass(
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): Stage2ScreenSpacePass {
  return new Stage2ScreenSpacePass(camera, width, height);
}
