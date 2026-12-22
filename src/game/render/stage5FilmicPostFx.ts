import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import {
  buildMadras3DLutData,
  STAGE5_LUT_SIZE,
  type MadrasLutMood,
  type Stage5FilmicParams,
} from './stage5Params';

/**
 * stage5FilmicPostFx.ts — Stage 5 Filmic Camera & Cinematic Post-Processing Pass
 *
 * Lazy-loaded ONLY on hardware GPUs when TAA, Motion Blur, Depth-of-Field, or 3D Color LUT
 * is enabled (Med / High / Ultra). Low tier and Software-GL never download or instantiate this chunk.
 *
 * Runs AFTER OutputPass + FXAA and right BEFORE ModernCinematicShader (final film grain & vignette).
 *
 * Feedback-Loop-Free 3-Subpass LDR Pipeline (Zero Extra Scene Draws):
 *   5a. Optics Pass (`readBuffer + sceneDepthTex -> workTarget`, depthBuffer: false):
 *       Camera-velocity + speed-coupled Motion Blur (world-reconstructed via `uInvViewProj` /
 *       `uPrevViewProj`) and Depth-Aware Vogel-Disk Depth-of-Field Bokeh.
 *   5b. Neighborhood-Clamped Temporal Resolve (`workTarget + historyPrev + sceneDepthTex -> historyNext`):
 *       Reprojects prior-frame history, clamps inside 3x3 local color neighborhood to eliminate
 *       ghosting, automatically decays blend during fast turns, and cleanly resets on camera cuts.
 *   5c. 1987 Madras 3D Color Grading LUT + Anamorphic Lens Streaks (`source -> writeBuffer`):
 *       Reads ONLY color + 3 procedural 256x16 DataTexture LUT strips (never touches `depthTexture`
 *       while writing to `writeBuffer` — 100% WebGL2 feedback-loop immune).
 */

const FULLSCREEN_VERT = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const OPTICS_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform mat4 uInvViewProj;
  uniform mat4 uPrevViewProj;
  uniform vec2 uTexel;
  uniform vec2 uCameraClips;    // x: near, y: far
  uniform vec4 uMotionParams;   // x: mbStrength, y: radialStrength, z: mbActive (0/1), w: hasHistory (0/1)
  uniform vec4 uDofParams;      // x: focusDist, y: focusRange, z: maxBlurPx, w: dofActive (0/1)
  uniform int uMbSamples;
  uniform int uDofSamples;

  in vec2 vUv;
  out vec4 fragColor;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    float near = uCameraClips.x;
    float far = uCameraClips.y;
    return (2.0 * near * far) / max(1e-4, far + near - z * (far - near));
  }

  vec2 computeMotionVelocity(vec2 uv, float depth) {
    // Reconstruct world position -> project through previous camera matrix
    vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 worldH = uInvViewProj * clip;
    vec3 worldPos = worldH.xyz / max(1e-5, worldH.w);
    vec4 prevClip = uPrevViewProj * vec4(worldPos, 1.0);
    vec2 prevUv = (prevClip.xy / max(1e-5, prevClip.w)) * 0.5 + 0.5;
    return uv - prevUv;
  }

  void main() {
    vec4 baseSample = textureLod(tDiffuse, vUv, 0.0);
    vec3 col = baseSample.rgb;

    bool mbOn = uMotionParams.z > 0.5 && uMbSamples > 0;
    bool dofOn = uDofParams.w > 0.5 && uDofSamples > 0;

    if (!mbOn && !dofOn) {
      fragColor = baseSample;
      return;
    }

    float rawDepth = textureLod(tDepth, vUv, 0.0).r;
    bool isSky = rawDepth >= 0.99982;
    float linDepth = isSky ? uCameraClips.y : linearizeDepth(rawDepth);

    // 1. Speed-Gated Motion Blur with Central Character/Aim Protection
    if (mbOn && (uMotionParams.x > 0.005 || uMotionParams.y > 0.005)) {
      vec2 fromCenter = vUv - vec2(0.5);
      float radialDist = length(fromCenter);
      // Keep Kai and central gameplay area razor-sharp even during high-speed driving
      float centerGuard = smoothstep(0.12, 0.40, radialDist);

      vec2 vel = vec2(0.0);
      if (uMotionParams.w > 0.5 && !isSky && uMotionParams.x > 0.005) {
        vel = computeMotionVelocity(vUv, rawDepth) * (uMotionParams.x * 0.32 * centerGuard);
      }
      // Subtle peripheral radial pull during high-speed chases
      float edgeMask = smoothstep(0.22, 0.70, radialDist);
      vel += fromCenter * (uMotionParams.y * 0.036 * edgeMask);

      // Clamp maximum blur length so road & UI readability stay crisp
      float velLen = length(vel);
      float maxLen = 0.015;
      if (velLen > maxLen) {
        vel *= maxLen / velLen;
        velLen = maxLen;
      }

      if (velLen > 0.0032) {
        vec3 accum = col;
        float wSum = 1.0;
        float invN = 1.0 / float(uMbSamples);
        for (int i = 1; i <= 9; i++) {
          if (i >= uMbSamples) break;
          float t = (float(i) * invN - 0.5) * 1.5;
          vec2 suv = clamp(vUv + vel * t, vec2(0.002), vec2(0.998));
          float sDepth = textureLod(tDepth, suv, 0.0).r;
          float sLin = sDepth >= 0.99982 ? uCameraClips.y : linearizeDepth(sDepth);
          // Prevent distant sky/background blur from bleeding over sharp foreground subject
          float depthWeight = smoothstep(-55.0, 22.0, sLin - linDepth + 32.0);
          float w = (1.0 - abs(t) * 0.5) * max(0.25, depthWeight);
          accum += textureLod(tDiffuse, suv, 0.0).rgb * w;
          wSum += w;
        }
        col = accum / wSum;
      }
    }

    // 2. Depth-Aware Vogel-Disk Depth-of-Field Bokeh
    if (dofOn && uDofParams.z > 0.05) {
      float focusDist = uDofParams.x;
      float focusRange = max(25.0, uDofParams.y);
      float distDelta = abs(linDepth - focusDist);
      // Keep foreground slightly crisper than far horizon
      float signedScale = linDepth < focusDist ? 0.65 : 1.0;
      float coc = smoothstep(focusRange * 0.35, focusRange * 1.85, distDelta * signedScale);
      float radiusPx = coc * uDofParams.z;

      if (radiusPx > 0.28) {
        vec3 dofAccum = col;
        float dofW = 1.0;
        const float GOLDEN_ANGLE = 2.39996323;
        float invSamples = 1.0 / float(uDofSamples);

        for (int i = 0; i < 8; i++) {
          if (i >= uDofSamples) break;
          float r = sqrt((float(i) + 0.5) * invSamples);
          float theta = float(i) * GOLDEN_ANGLE;
          vec2 offset = vec2(cos(theta), sin(theta)) * (r * radiusPx) * uTexel;
          vec2 suv = clamp(vUv + offset, vec2(0.002), vec2(0.998));
          float sDepth = textureLod(tDepth, suv, 0.0).r;
          float sLin = sDepth >= 0.99982 ? uCameraClips.y : linearizeDepth(sDepth);
          float sCoc = smoothstep(
            focusRange * 0.35,
            focusRange * 1.85,
            abs(sLin - focusDist) * (sLin < focusDist ? 0.65 : 1.0)
          );
          // Allow background-to-background bokeh while blocking sharp focus objects from bleeding out
          float w = (sLin >= linDepth - 14.0) ? 1.0 : sCoc;
          w = max(0.08, w);
          dofAccum += textureLod(tDiffuse, suv, 0.0).rgb * w;
          dofW += w;
        }
        col = mix(col, dofAccum / dofW, clamp(coc * 0.92, 0.0, 0.92));
      }
    }

    if (!(col.x >= -64000.0 && col.x <= 64000.0) || !(col.y >= -64000.0 && col.y <= 64000.0) || !(col.z >= -64000.0 && col.z <= 64000.0)) col = baseSample.rgb;
    if (!(col.x >= -64000.0 && col.x <= 64000.0) || !(col.y >= -64000.0 && col.y <= 64000.0) || !(col.z >= -64000.0 && col.z <= 64000.0)) col = vec3(0.0);
    fragColor = vec4(clamp(col, 0.0, 1.0), baseSample.a);
  }
`;

const TAA_RESOLVE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tCurrent;
  uniform sampler2D tHistory;
  uniform sampler2D tDepth;
  uniform mat4 uInvViewProj;
  uniform mat4 uPrevViewProj;
  uniform vec2 uTexel;
  uniform vec2 uTaaParams; // x: baseBlend [0..0.18], y: reset (1 = copy current cleanly)

  in vec2 vUv;
  out vec4 fragColor;

  bool isNonFinite2(vec2 v) {
    return !(v.x >= -64000.0 && v.x <= 64000.0) || !(v.y >= -64000.0 && v.y <= 64000.0);
  }
  bool isNonFinite3(vec3 v) {
    return !(v.x >= -64000.0 && v.x <= 64000.0) || !(v.y >= -64000.0 && v.y <= 64000.0) || !(v.z >= -64000.0 && v.z <= 64000.0);
  }

  void main() {
    vec4 currSample = texture(tCurrent, vUv);
    vec3 curr = isNonFinite3(currSample.rgb) ? vec3(0.0) : clamp(currSample.rgb, 0.0, 1.0);

    if (uTaaParams.y > 0.5 || uTaaParams.x <= 0.001) {
      fragColor = vec4(curr, currSample.a);
      return;
    }

    float depth = texture(tDepth, vUv).r;
    vec2 prevUv = vUv;
    if (depth < 0.99985) {
      vec4 clip = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec4 worldH = uInvViewProj * clip;
      vec3 worldPos = worldH.xyz / max(1e-5, worldH.w);
      vec4 prevClip = uPrevViewProj * vec4(worldPos, 1.0);
      prevUv = (prevClip.xy / max(1e-5, prevClip.w)) * 0.5 + 0.5;
    }

    // Reject off-screen or non-finite reprojected UVs cleanly
    if (isNonFinite2(prevUv) || prevUv.x <= 0.002 || prevUv.x >= 0.998 || prevUv.y <= 0.002 || prevUv.y >= 0.998) {
      fragColor = vec4(curr, currSample.a);
      return;
    }

    // 3x3 neighborhood variance clipping (mu +/- 0.85 * sigma) eliminates moving-object ghosting
    vec3 cTL = texture(tCurrent, vUv + vec2(-uTexel.x,  uTexel.y)).rgb;
    vec3 cTC = texture(tCurrent, vUv + vec2(     0.0,   uTexel.y)).rgb;
    vec3 cTR = texture(tCurrent, vUv + vec2( uTexel.x,  uTexel.y)).rgb;
    vec3 cML = texture(tCurrent, vUv + vec2(-uTexel.x,       0.0)).rgb;
    vec3 cMR = texture(tCurrent, vUv + vec2( uTexel.x,       0.0)).rgb;
    vec3 cBL = texture(tCurrent, vUv + vec2(-uTexel.x, -uTexel.y)).rgb;
    vec3 cBC = texture(tCurrent, vUv + vec2(     0.0,  -uTexel.y)).rgb;
    vec3 cBR = texture(tCurrent, vUv + vec2( uTexel.x, -uTexel.y)).rgb;

    vec3 m1 = curr + cTL + cTC + cTR + cML + cMR + cBL + cBC + cBR;
    vec3 m2 = curr*curr + cTL*cTL + cTC*cTC + cTR*cTR + cML*cML + cMR*cMR + cBL*cBL + cBC*cBC + cBR*cBR;
    vec3 mu = m1 * (1.0 / 9.0);
    vec3 sigma = sqrt(max(vec3(0.0), m2 * (1.0 / 9.0) - mu * mu));
    vec3 minC = mu - sigma * 0.85;
    vec3 maxC = mu + sigma * 0.85;

    // Depth discontinuity check: reject history along silhouette edges of Kai, NPCs, and vehicles
    float dL = texture(tDepth, vUv + vec2(-uTexel.x, 0.0)).r;
    float dR = texture(tDepth, vUv + vec2( uTexel.x, 0.0)).r;
    float dU = texture(tDepth, vUv + vec2(0.0,  uTexel.y)).r;
    float dD = texture(tDepth, vUv + vec2(0.0, -uTexel.y)).r;
    float depthEdge = max(max(abs(depth - dL), abs(depth - dR)), max(abs(depth - dU), abs(depth - dD)));
    float edgeAtten = 1.0 - smoothstep(0.0006, 0.0028, depthEdge);

    // Reject temporal history immediately during camera/character motion so moving frames stay 100% sharp
    float motionPx = length((vUv - prevUv) / max(vec2(1e-5), uTexel));
    float motionAtten = 1.0 - smoothstep(0.20, 1.60, motionPx);
    float histWeight = clamp(1.0 - uTaaParams.x, 0.70, 0.92) * motionAtten * edgeAtten * 0.38;

    vec3 hist = texture(tHistory, prevUv).rgb;
    if (isNonFinite3(hist)) hist = curr;
    vec3 clampedHist = clamp(hist, minC, maxC);
    vec3 resolved = mix(curr, clampedHist, histWeight);

    // Subtle 5-tap contrast-adaptive sharpening when history is active to cancel bilinear softness
    if (histWeight > 0.02) {
      vec3 blurCross = (cTC + cBC + cML + cMR) * 0.25;
      vec3 sharp = resolved + (resolved - blurCross) * (0.18 * histWeight);
      resolved = clamp(sharp, minC, maxC);
    }

    if (isNonFinite3(resolved)) resolved = curr;
    fragColor = vec4(clamp(resolved, 0.0, 1.0), currSample.a);
  }
`;

const LUT_ANAMORPHIC_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform sampler2D tLutNight;
  uniform sampler2D tLutGolden;
  uniform sampler2D tLutDay;
  uniform vec2 uTexel;
  uniform vec3 uLutWeights; // x: night, y: golden, z: day
  uniform vec3 uLutParams;  // x: lutStrength, y: anamorphicStrength, z: lutEnabled (0/1)

  in vec2 vUv;
  out vec4 fragColor;

  vec3 sampleLut2D(sampler2D lut, vec3 col) {
    float size = 16.0;
    vec3 c = clamp(col, 0.0, 1.0);
    float blueSlice = c.b * (size - 1.0);
    float slice0 = floor(blueSlice);
    float slice1 = min(size - 1.0, slice0 + 1.0);
    float fracB = blueSlice - slice0;
    float u0 = (slice0 * size + 0.5 + c.r * (size - 1.0)) / (size * size);
    float u1 = (slice1 * size + 0.5 + c.r * (size - 1.0)) / (size * size);
    float v = (0.5 + c.g * (size - 1.0)) / size;
    vec3 s0 = texture(lut, vec2(u0, v)).rgb;
    vec3 s1 = texture(lut, vec2(u1, v)).rgb;
    return mix(s0, s1, fracB);
  }

  vec3 brightPass(vec3 c) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float mask = smoothstep(0.86, 1.0, l);
    return c * mask;
  }

  void main() {
    vec4 base = texture(tDiffuse, vUv);
    vec3 col = base.rgb;

    if (uLutParams.z > 0.5) {
      // 1. Subtle 7-tap Horizontal Anamorphic Cinema Lens Streaks with highlight roll-off
      float ana = uLutParams.y;
      if (ana > 0.004) {
        vec3 streak = vec3(0.0);
        float stepX = uTexel.x * 5.0;
        streak += brightPass(texture(tDiffuse, vec2(clamp(vUv.x - stepX * 3.0, 0.002, 0.998), vUv.y)).rgb) * 0.12;
        streak += brightPass(texture(tDiffuse, vec2(clamp(vUv.x - stepX * 2.0, 0.002, 0.998), vUv.y)).rgb) * 0.20;
        streak += brightPass(texture(tDiffuse, vec2(clamp(vUv.x - stepX * 1.0, 0.002, 0.998), vUv.y)).rgb) * 0.28;
        streak += brightPass(texture(tDiffuse, vec2(clamp(vUv.x + stepX * 1.0, 0.002, 0.998), vUv.y)).rgb) * 0.28;
        streak += brightPass(texture(tDiffuse, vec2(clamp(vUv.x + stepX * 2.0, 0.002, 0.998), vUv.y)).rgb) * 0.20;
        streak += brightPass(texture(tDiffuse, vec2(clamp(vUv.x + stepX * 3.0, 0.002, 0.998), vUv.y)).rgb) * 0.12;
        // Cool-amber anamorphic glass tint with soft shoulder roll-off (preserves lamp color saturation)
        vec3 flareTint = mix(vec3(0.78, 0.90, 1.08), vec3(1.08, 0.94, 0.78), uLutWeights.y);
        vec3 softShoulder = vec3(1.0) - clamp(col, 0.0, 1.0) * 0.72;
        col += streak * flareTint * (ana * 0.34) * softShoulder;
      }

      // 2. Blended 1987 Madras 3D Filmic Color Grading LUT
      float lutStrength = uLutParams.x;
      if (lutStrength > 0.005) {
        vec3 graded = vec3(0.0);
        if (uLutWeights.x > 0.002) {
          graded += sampleLut2D(tLutNight, col) * uLutWeights.x;
        }
        if (uLutWeights.y > 0.002) {
          graded += sampleLut2D(tLutGolden, col) * uLutWeights.y;
        }
        if (uLutWeights.z > 0.002) {
          graded += sampleLut2D(tLutDay, col) * uLutWeights.z;
        }
        col = mix(col, graded, lutStrength);
      }
    }

    if (!(col.x >= -64000.0 && col.x <= 64000.0) || !(col.y >= -64000.0 && col.y <= 64000.0) || !(col.z >= -64000.0 && col.z <= 64000.0)) col = vec3(0.0);
    fragColor = vec4(clamp(col, 0.0, 1.0), base.a);
  }
`;

function createMadrasLutTexture(mood: MadrasLutMood): THREE.DataTexture {
  const size = STAGE5_LUT_SIZE;
  const data = buildMadras3DLutData(mood, size);
  const tex = new THREE.DataTexture(data, size * size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class Stage5FilmicCameraPass extends Pass {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly getSceneDepth: () => THREE.DepthTexture | null;

  private fullW: number;
  private fullH: number;

  private workTarget: THREE.WebGLRenderTarget;
  private historyPrev: THREE.WebGLRenderTarget;
  private historyNext: THREE.WebGLRenderTarget;

  private readonly lutNight: THREE.DataTexture;
  private readonly lutGolden: THREE.DataTexture;
  private readonly lutDay: THREE.DataTexture;

  private readonly opticsMat: THREE.ShaderMaterial;
  private readonly taaMat: THREE.ShaderMaterial;
  private readonly gradeLutMat: THREE.ShaderMaterial;

  private readonly opticsQuad: FullScreenQuad;
  private readonly taaQuad: FullScreenQuad;
  private readonly gradeLutQuad: FullScreenQuad;

  // Pre-allocated scratch matrices & vectors (zero per-frame allocations)
  private readonly currViewProj = new THREE.Matrix4();
  private readonly invViewProj = new THREE.Matrix4();
  private readonly prevViewProj = new THREE.Matrix4();
  private readonly prevCamPos = new THREE.Vector3();

  private hasHistory = false;
  private active = false;
  private taaEnabled = false;
  private mbOrDofEnabled = false;

  constructor(
    camera: THREE.PerspectiveCamera,
    getSceneDepth: () => THREE.DepthTexture | null,
    width: number,
    height: number
  ) {
    super();
    this.camera = camera;
    this.getSceneDepth = getSceneDepth;
    this.fullW = Math.max(64, Math.floor(width));
    this.fullH = Math.max(64, Math.floor(height));
    this.needsSwap = true;

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.workTarget = new THREE.WebGLRenderTarget(this.fullW, this.fullH, rtOpts);
    this.historyPrev = new THREE.WebGLRenderTarget(this.fullW, this.fullH, rtOpts);
    this.historyNext = new THREE.WebGLRenderTarget(this.fullW, this.fullH, rtOpts);

    this.lutNight = createMadrasLutTexture('madras_night');
    this.lutGolden = createMadrasLutTexture('golden_coast');
    this.lutDay = createMadrasLutTexture('tropical_day');

    const texel = new THREE.Vector2(1 / this.fullW, 1 / this.fullH);

    this.opticsMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        uInvViewProj: { value: new THREE.Matrix4() },
        uPrevViewProj: { value: new THREE.Matrix4() },
        uTexel: { value: texel.clone() },
        uCameraClips: { value: new THREE.Vector2(camera.near, camera.far) },
        uMotionParams: { value: new THREE.Vector4(0, 0, 0, 0) },
        uDofParams: { value: new THREE.Vector4(140, 260, 0, 0) },
        uMbSamples: { value: 0 },
        uDofSamples: { value: 0 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: OPTICS_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.taaMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        tCurrent: { value: null },
        tHistory: { value: null },
        tDepth: { value: null },
        uInvViewProj: { value: new THREE.Matrix4() },
        uPrevViewProj: { value: new THREE.Matrix4() },
        uTexel: { value: texel.clone() },
        uTaaParams: { value: new THREE.Vector2(0.12, 1.0) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: TAA_RESOLVE_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.gradeLutMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        tDiffuse: { value: null },
        tLutNight: { value: this.lutNight },
        tLutGolden: { value: this.lutGolden },
        tLutDay: { value: this.lutDay },
        uTexel: { value: texel.clone() },
        uLutWeights: { value: new THREE.Vector3(1, 0, 0) },
        uLutParams: { value: new THREE.Vector3(0.72, 0.22, 1.0) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: LUT_ANAMORPHIC_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.opticsQuad = new FullScreenQuad(this.opticsMat);
    this.taaQuad = new FullScreenQuad(this.taaMat);
    this.gradeLutQuad = new FullScreenQuad(this.gradeLutMat);
  }

  public syncParams(params: Stage5FilmicParams): void {
    this.taaEnabled = params.taaEnabled;
    this.mbOrDofEnabled = params.motionBlurEnabled || params.dofEnabled;
    this.active = this.taaEnabled || this.mbOrDofEnabled || params.colorLutEnabled;
    this.enabled = this.active;
    if (!this.active) {
      this.hasHistory = false;
      return;
    }

    const optU = this.opticsMat.uniforms;
    optU.uCameraClips.value.set(this.camera.near, this.camera.far);
    optU.uMotionParams.value.set(
      params.motionBlurStrength,
      params.radialBlurStrength,
      params.motionBlurEnabled ? 1.0 : 0.0,
      this.hasHistory ? 1.0 : 0.0
    );
    optU.uDofParams.value.set(
      params.dofFocusDist,
      params.dofFocusRange,
      params.dofMaxBlurPx,
      params.dofEnabled ? 1.0 : 0.0
    );
    optU.uMbSamples.value = params.motionBlurSamples;
    optU.uDofSamples.value = params.dofSamples;

    this.taaMat.uniforms.uTaaParams.value.set(params.taaBlend, this.hasHistory ? 0.0 : 1.0);

    const lutU = this.gradeLutMat.uniforms;
    lutU.uLutWeights.value.set(params.lutNightWeight, params.lutGoldenWeight, params.lutDayWeight);
    lutU.uLutParams.value.set(
      params.lutStrength,
      params.anamorphicStrength,
      params.colorLutEnabled ? 1.0 : 0.0
    );
  }

  public override setSize(width: number, height: number): void {
    const w = Math.max(64, Math.floor(width));
    const h = Math.max(64, Math.floor(height));
    if (w === this.fullW && h === this.fullH) return;
    this.fullW = w;
    this.fullH = h;
    this.workTarget.setSize(w, h);
    this.historyPrev.setSize(w, h);
    this.historyNext.setSize(w, h);
    const invW = 1 / w;
    const invH = 1 / h;
    this.opticsMat.uniforms.uTexel.value.set(invW, invH);
    this.taaMat.uniforms.uTexel.value.set(invW, invH);
    this.gradeLutMat.uniforms.uTexel.value.set(invW, invH);
    this.hasHistory = false;
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    if (!this.active) return;

    const sceneDepth = this.getSceneDepth();

    // Update current view-projection & inverse (zero heap allocations)
    this.camera.updateMatrixWorld();
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    this.currViewProj.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    this.invViewProj.copy(this.currViewProj).invert();

    // Detect camera cuts / teleports / mode switches (> 85 wu jump) and reset temporal history cleanly
    const camJumpSq = this.camera.position.distanceToSquared(this.prevCamPos);
    const historyValid = this.hasHistory && camJumpSq < 85 * 85;
    if (!historyValid) {
      this.prevViewProj.copy(this.currViewProj);
    }

    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    let colorTexForGrade: THREE.Texture = readBuffer.texture;

    // Sub-pass 5a: Motion-Clean Temporal Resolve BEFORE Optics so motion blur/DoF never pollute TAA history
    if (this.taaEnabled && sceneDepth) {
      const taaU = this.taaMat.uniforms;
      taaU.tCurrent.value = colorTexForGrade;
      taaU.tHistory.value = this.historyPrev.texture;
      taaU.tDepth.value = sceneDepth;
      taaU.uInvViewProj.value.copy(this.invViewProj);
      taaU.uPrevViewProj.value.copy(this.prevViewProj);
      taaU.uTaaParams.value.y = historyValid ? 0.0 : 1.0;

      renderer.setRenderTarget(this.historyNext);
      this.taaQuad.render(renderer);

      // Ping-pong history buffers
      const tmp = this.historyPrev;
      this.historyPrev = this.historyNext;
      this.historyNext = tmp;
      colorTexForGrade = this.historyPrev.texture;
    }

    // Sub-pass 5b: Speed-Gated Motion Blur + Depth-of-Field -> workTarget (depthBuffer: false -> zero feedback loop)
    if (this.mbOrDofEnabled && sceneDepth) {
      const optU = this.opticsMat.uniforms;
      optU.tDiffuse.value = colorTexForGrade;
      optU.tDepth.value = sceneDepth;
      optU.uInvViewProj.value.copy(this.invViewProj);
      optU.uPrevViewProj.value.copy(this.prevViewProj);
      optU.uMotionParams.value.w = historyValid ? 1.0 : 0.0;

      renderer.setRenderTarget(this.workTarget);
      this.opticsQuad.render(renderer);
      colorTexForGrade = this.workTarget.texture;
    }

    // Sub-pass 5c: 1987 Madras 3D Color Grading LUT + Anamorphic Lens Streaks -> writeBuffer
    // Reads ONLY color + procedural LUT textures (NEVER touches depthTexture while writing writeBuffer!)
    const lutU = this.gradeLutMat.uniforms;
    lutU.tDiffuse.value = colorTexForGrade;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
    }
    this.gradeLutQuad.render(renderer);

    renderer.autoClear = oldAutoClear;

    // Record current frame camera transform for next frame's velocity & TAA reprojection
    this.prevViewProj.copy(this.currViewProj);
    this.prevCamPos.copy(this.camera.position);
    this.hasHistory = true;
  }

  public override dispose(): void {
    this.workTarget.dispose();
    this.historyPrev.dispose();
    this.historyNext.dispose();
    this.lutNight.dispose();
    this.lutGolden.dispose();
    this.lutDay.dispose();
    this.opticsMat.dispose();
    this.taaMat.dispose();
    this.gradeLutMat.dispose();
    this.opticsQuad.dispose();
    this.taaQuad.dispose();
    this.gradeLutQuad.dispose();
  }
}

export function createStage5FilmicPass(
  camera: THREE.PerspectiveCamera,
  getSceneDepth: () => THREE.DepthTexture | null,
  width: number,
  height: number
): Stage5FilmicCameraPass {
  return new Stage5FilmicCameraPass(camera, getSceneDepth, width, height);
}
