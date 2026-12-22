import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Stage3LightScreenPos, Stage3VolumetricParams } from './stage3Params';
import { computeFrameJitterR2, getSharedBlueNoiseTexture } from './postFxUtils';

const FULLSCREEN_VERT = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// 1. Half-Resolution Volumetric Coastal Mist & Screen-Space God Rays Gather
//    Uses 64x64 Blue-Noise + R2 per-frame jitter (eliminates full-frame grid)
// ---------------------------------------------------------------------------
const VOLUMETRIC_GATHER_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDepth;
  uniform sampler2D tBlueNoise;
  uniform vec2 uFrameJitter;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform vec3 uCamPos;
  uniform vec3 uLightDir;
  uniform vec2 uLightScreenUv;
  uniform float uLightVisibility;
  uniform float uFogEnabled;
  uniform float uGodRaysEnabled;
  uniform float uFogDensity;
  uniform float uHeightFalloff;
  uniform float uBaseHeight;
  uniform float uMieStrength;
  uniform float uGodRayIntensity;
  uniform float uGodRaySteps;
  uniform float uGodRayDecay;
  uniform vec3 uFogColor;
  uniform vec3 uScatterColor;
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

  // Henyey-Greenstein Mie forward phase function (anisotropic aerosol scattering)
  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.08, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
  }

  void main() {
    float rawDepth = textureLod(tDepth, vUv, 0.0).r;
    bool isSky = rawDepth >= 0.9998;
    float clampedDepth = isSky ? 0.9995 : rawDepth;
    vec3 viewPos = viewPosFromDepth(vUv, clampedDepth);
    vec3 worldPos = (uCamWorld * vec4(viewPos, 1.0)).xyz;
    vec3 rayVec = worldPos - uCamPos;
    float rayLen = length(rayVec);
    vec3 rayDir = rayVec / max(0.0001, rayLen);
    float marchDist = isSky ? 1850.0 : min(rayLen, 1650.0);

    vec3 fogScatter = vec3(0.0);
    float fogAlpha = 0.0;

    // 1. Exponential Height-Based Coastal Volumetric Fog + Mie Forward Scattering
    if (uFogEnabled > 0.5 && uFogDensity > 0.00001) {
      float startY = max(0.0, uCamPos.y - uBaseHeight);
      float endY = max(0.0, (uCamPos.y + rayDir.y * marchDist) - uBaseHeight);
      // Analytic exponential height fog optical depth along ray
      float avgH = 0.5 * (startY + endY);
      float heightFactor = exp(-avgH * uHeightFalloff);
      // Gentle rolling coastal monsoon mist drift
      vec2 sampleXZ = uCamPos.xz + rayDir.xz * min(marchDist * 0.55, 520.0);
      float mistWave = 0.86 + 0.14 * sin(sampleXZ.x * 0.0038 + uTime * 0.35) * cos(sampleXZ.y * 0.0042 - uTime * 0.28);
      float opticalDepth = uFogDensity * marchDist * heightFactor * mistWave;
      // Gently attenuate fog over sky zenith so stars/sunset glow stay vivid
      if (isSky) {
        opticalDepth *= smoothstep(0.45, -0.02, rayDir.y);
      }
      fogAlpha = clamp(1.0 - exp(-opticalDepth), 0.0, 0.58);

      // Mie forward scatter glow toward sun/moon direction
      float cosTheta = dot(rayDir, normalize(uLightDir));
      float mie = hgPhase(cosTheta, 0.72) * uMieStrength;
      vec3 fogLit = uFogColor + uScatterColor * clamp(mie, 0.0, 1.15);
      fogScatter = fogLit * fogAlpha * 0.52;
    }

    // 2. Screen-Space Crepuscular God Rays (radial raymarch toward projected sun/moon)
    vec3 shaftScatter = vec3(0.0);
    if (uGodRaysEnabled > 0.5 && uGodRayIntensity > 0.004 && uLightVisibility > 0.01) {
      float steps = max(6.0, uGodRaySteps);
      vec2 deltaUv = (uLightScreenUv - vUv) * (0.86 / steps);
      vec4 bn = textureLod(tBlueNoise, (gl_FragCoord.xy + uFrameJitter * 64.0) / 64.0, 0.0);
      float jitter = bn.b;
      vec2 sampleUv = vUv + deltaUv * jitter;

      float illumination = 0.0;
      float weight = 1.0;
      float weightSum = 0.0;

      for (int i = 0; i < 24; i++) {
        if (float(i) >= steps) break;
        sampleUv += deltaUv;
        if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
          break;
        }
        float sd = textureLod(tDepth, sampleUv, 0.0).r;
        // Sky or very distant horizon pixels pass light through gaps between buildings & palm fronds
        float skyMask = smoothstep(0.9962, 0.9995, sd);
        illumination += skyMask * weight;
        weightSum += weight;
        weight *= uGodRayDecay;
      }

      float normIllum = illumination / max(1.0, weightSum);
      // Radial falloff around sun/moon disc so shafts bloom naturally across skyline
      float distToLight = length(vUv - uLightScreenUv);
      float radialAtten = exp(-distToLight * 1.45);
      float shaftStrength = normIllum * radialAtten * uGodRayIntensity * uLightVisibility;
      // Slightly soften rays directly on foreground opaque geometry so readability stays sharp
      float fgDamp = isSky ? 1.0 : 0.72;
      shaftScatter = uScatterColor * min(0.55, shaftStrength * fgDamp);
    }

    vec3 totalScatter = min(vec3(0.75), fogScatter + shaftScatter);
    if (!(totalScatter.x >= -64000.0 && totalScatter.x <= 64000.0) || !(totalScatter.y >= -64000.0 && totalScatter.y <= 64000.0) || !(totalScatter.z >= -64000.0 && totalScatter.z <= 64000.0)) totalScatter = vec3(0.0);
    if (!(fogAlpha >= -64000.0 && fogAlpha <= 64000.0)) fogAlpha = 0.0;
    fragColor = vec4(max(vec3(0.0), totalScatter), clamp(fogAlpha, 0.0, 0.58));
  }
`;

// ---------------------------------------------------------------------------
// 2. Depth-Aware 5-Tap Softening Pass (Removes Half-Res Noise Without Bleeding)
// ---------------------------------------------------------------------------
const VOLUMETRIC_SOFTEN_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tVol;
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
    vec4 center = textureLod(tVol, vUv, 0.0);
    if (isNonFinite4(center)) center = vec4(0.0);
    float dC = linearizeDepth(textureLod(tDepth, vUv, 0.0).r);
    float tol = max(18.0, dC * 0.16);

    vec4 accum = center * 0.34;
    float wSum = 0.34;

    vec2 offs[4];
    offs[0] = vec2(-uTexel.x, -uTexel.y);
    offs[1] = vec2( uTexel.x, -uTexel.y);
    offs[2] = vec2(-uTexel.x,  uTexel.y);
    offs[3] = vec2( uTexel.x,  uTexel.y);

    for (int i = 0; i < 4; i++) {
      vec2 suv = clamp(vUv + offs[i], vec2(0.002), vec2(0.998));
      vec4 s = textureLod(tVol, suv, 0.0);
      if (isNonFinite4(s)) continue;
      float dN = linearizeDepth(textureLod(tDepth, suv, 0.0).r);
      float diff = abs(dN - dC) / tol;
      float w = 0.165 * exp(-diff * diff * 1.25);
      accum += s * w;
      wSum += w;
    }

    vec4 res = accum / max(0.0001, wSum);
    fragColor = isNonFinite4(res) ? vec4(0.0) : res;
  }
`;

// ---------------------------------------------------------------------------
// 3. Full-Res Depth-Aware Bilateral Upsample + Soft-Knee Composite
// ---------------------------------------------------------------------------
const VOLUMETRIC_COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform sampler2D tVol;
  uniform sampler2D tDepth;
  uniform vec2 uVolTexel;
  uniform float uCameraNear;
  uniform float uCameraFar;
  in vec2 vUv;
  out vec4 fragColor;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uCameraNear * uCameraFar) / max(0.0001, (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear)));
  }

  bool isNonFinite3(vec3 v) {
    return !(v.x >= -64000.0 && v.x <= 64000.0) || !(v.y >= -64000.0 && v.y <= 64000.0) || !(v.z >= -64000.0 && v.z <= 64000.0);
  }
  bool isNonFinite4(vec4 v) {
    return isNonFinite3(v.xyz) || !(v.w >= -64000.0 && v.w <= 64000.0);
  }

  vec4 sampleVolBilateral(vec2 uv) {
    float dC = linearizeDepth(textureLod(tDepth, uv, 0.0).r);
    float tol = max(16.0, dC * 0.15);
    vec2 halfPx = uVolTexel * 0.5;

    vec2 offs[4];
    offs[0] = vec2(-halfPx.x, -halfPx.y);
    offs[1] = vec2( halfPx.x, -halfPx.y);
    offs[2] = vec2(-halfPx.x,  halfPx.y);
    offs[3] = vec2( halfPx.x,  halfPx.y);

    vec4 sum = vec4(0.0);
    float wSum = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 suv = clamp(uv + offs[i], vec2(0.001), vec2(0.999));
      vec4 s = textureLod(tVol, suv, 0.0);
      if (isNonFinite4(s)) continue;
      float dN = linearizeDepth(textureLod(tDepth, suv, 0.0).r);
      float diff = abs(dN - dC) / tol;
      float w = exp(-diff * diff * 1.35);
      sum += s * w;
      wSum += w;
    }
    return wSum > 0.0001 ? (sum / wSum) : textureLod(tVol, uv, 0.0);
  }

  void main() {
    vec4 scene = texture(tDiffuse, vUv);
    vec3 safeScene = isNonFinite3(scene.rgb) ? vec3(0.0) : scene.rgb;
    vec4 vol = sampleVolBilateral(vUv);
    if (isNonFinite4(vol)) vol = vec4(0.0);
    // Gentle atmospheric contrast extinction + highlight-safe scattering (never blows ground white)
    vec3 col = safeScene * (1.0 - clamp(vol.a, 0.0, 0.58) * 0.28);
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float highlightDamp = 1.0 / (1.0 + max(0.0, lum) * 0.55);
    col += max(vec3(0.0), vol.rgb) * highlightDamp;
    if (isNonFinite3(col)) col = safeScene;
    fragColor = vec4(clamp(col, vec3(0.0), vec3(24.0)), scene.a);
  }
`;

/**
 * Stage 3 Volumetric Atmosphere Post-Processing Pass:
 * Runs height-based coastal volumetric fog + screen-space crepuscular god rays at half resolution
 * with 64x64 Blue-Noise + R2 temporal jitter, depth-aware 5-tap soften, and 4-tap bilateral upsample.
 * Zero per-frame allocations.
 */
export class Stage3VolumetricPass extends Pass {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly getDepthTexture: () => THREE.DepthTexture | null;
  private readonly fsQuad: FullScreenQuad;

  private readonly gatherMat: THREE.ShaderMaterial;
  private readonly softenMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly blitMat: THREE.ShaderMaterial;

  private volTargetA: THREE.WebGLRenderTarget;
  private volTargetB: THREE.WebGLRenderTarget;
  private safeCompTarget: THREE.WebGLRenderTarget | null;

  private fullW: number;
  private fullH: number;
  private volScale = 0.5;
  private frameCounter = 0;
  private readonly jitterScratch = { x: 0, y: 0 };
  private readonly invProjScratch = new THREE.Matrix4();

  constructor(
    camera: THREE.PerspectiveCamera,
    getDepthTexture: () => THREE.DepthTexture | null,
    width: number,
    height: number
  ) {
    super();
    this.camera = camera;
    this.getDepthTexture = getDepthTexture;
    this.needsSwap = true;
    this.fullW = Math.max(64, Math.floor(width));
    this.fullH = Math.max(64, Math.floor(height));

    const blueNoiseTex = getSharedBlueNoiseTexture();

    const vw = Math.max(32, Math.floor(this.fullW * this.volScale));
    const vh = Math.max(32, Math.floor(this.fullH * this.volScale));
    this.volTargetA = this.createTarget(vw, vh);
    this.volTargetB = this.createTarget(vw, vh);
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

    this.gatherMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: VOLUMETRIC_GATHER_FRAG,
      uniforms: {
        tDepth: { value: null },
        tBlueNoise: { value: blueNoiseTex },
        uFrameJitter: { value: new THREE.Vector2(0, 0) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uLightDir: { value: new THREE.Vector3(0.4, 0.5, 0.6) },
        uLightScreenUv: { value: new THREE.Vector2(0.5, 0.7) },
        uLightVisibility: { value: 0 },
        uFogEnabled: { value: 0 },
        uGodRaysEnabled: { value: 0 },
        uFogDensity: { value: 0.0005 },
        uHeightFalloff: { value: 0.015 },
        uBaseHeight: { value: 6 },
        uMieStrength: { value: 0.55 },
        uGodRayIntensity: { value: 0 },
        uGodRaySteps: { value: 16 },
        uGodRayDecay: { value: 0.93 },
        uFogColor: { value: new THREE.Color(0x526b80) },
        uScatterColor: { value: new THREE.Color(0xffcfa0) },
        uTime: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.softenMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: VOLUMETRIC_SOFTEN_FRAG,
      uniforms: {
        tVol: { value: null },
        tDepth: { value: null },
        uTexel: { value: new THREE.Vector2(1 / vw, 1 / vh) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: VOLUMETRIC_COMPOSITE_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        tVol: { value: this.volTargetB.texture },
        tDepth: { value: null },
        uVolTexel: { value: new THREE.Vector2(1 / vw, 1 / vh) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.fsQuad = new FullScreenQuad(this.compositeMat);
  }

  private createTarget(w: number, h: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
  }

  public syncParams(
    params: Stage3VolumetricParams,
    lightScreen: Stage3LightScreenPos,
    lightDirX: number,
    lightDirY: number,
    lightDirZ: number,
    fogColorHex = 0x526b80,
    worldTime = 0
  ): void {
    const active = params.fogEnabled || params.godRaysEnabled;
    this.enabled = active;
    if (!active) return;

    if (params.resolutionScale > 0.1 && Math.abs(params.resolutionScale - this.volScale) > 0.02) {
      this.volScale = params.resolutionScale;
      this.resizeSubTargets();
    }

    const u = this.gatherMat.uniforms;
    u.uFogEnabled.value = params.fogEnabled ? 1 : 0;
    u.uGodRaysEnabled.value = params.godRaysEnabled ? 1 : 0;
    u.uFogDensity.value = params.fogDensity;
    u.uHeightFalloff.value = params.heightFalloff;
    u.uMieStrength.value = params.mieStrength;
    u.uGodRayIntensity.value = params.godRayIntensity;
    u.uGodRaySteps.value = params.godRaySteps;
    u.uGodRayDecay.value = params.godRayDecay;
    u.uLightDir.value.set(lightDirX, lightDirY, lightDirZ).normalize();
    u.uLightScreenUv.value.set(lightScreen.u, lightScreen.v);
    u.uLightVisibility.value = lightScreen.visibility;
    u.uFogColor.value.setHex(fogColorHex);
    u.uScatterColor.value.setRGB(params.scatterColorR, params.scatterColorG, params.scatterColorB);
    u.uTime.value = worldTime;
  }

  private resizeSubTargets(): void {
    const vw = Math.max(32, Math.floor(this.fullW * Math.max(0.25, this.volScale)));
    const vh = Math.max(32, Math.floor(this.fullH * Math.max(0.25, this.volScale)));
    this.volTargetA.setSize(vw, vh);
    this.volTargetB.setSize(vw, vh);
    this.softenMat.uniforms.uTexel.value.set(1 / vw, 1 / vh);
    this.compositeMat.uniforms.uVolTexel.value.set(1 / vw, 1 / vh);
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
    const depthTex = this.getDepthTexture() ?? readBuffer.depthTexture;
    if (!depthTex || !this.enabled) {
      this.needsSwap = false;
      return;
    }
    this.needsSwap = true;

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    this.frameCounter = (this.frameCounter + 1) | 0;
    computeFrameJitterR2(this.frameCounter, this.jitterScratch);

    this.invProjScratch.copy(this.camera.projectionMatrix).invert();

    // 1. Half-res volumetric fog + crepuscular rays gather
    const gu = this.gatherMat.uniforms;
    gu.tDepth.value = depthTex;
    gu.uFrameJitter.value.set(this.jitterScratch.x, this.jitterScratch.y);
    gu.uCameraNear.value = this.camera.near;
    gu.uCameraFar.value = this.camera.far;
    gu.uInvProj.value.copy(this.invProjScratch);
    gu.uCamWorld.value.copy(this.camera.matrixWorld);
    gu.uCamPos.value.copy(this.camera.position);

    this.fsQuad.material = this.gatherMat;
    renderer.setRenderTarget(this.volTargetA);
    this.fsQuad.render(renderer);

    // 2. Depth-aware 5-tap soften pass (eliminates half-res volumetric raymarch noise)
    this.softenMat.uniforms.tVol.value = this.volTargetA.texture;
    this.softenMat.uniforms.tDepth.value = depthTex;
    this.softenMat.uniforms.uCameraNear.value = this.camera.near;
    this.softenMat.uniforms.uCameraFar.value = this.camera.far;
    this.fsQuad.material = this.softenMat;
    renderer.setRenderTarget(this.volTargetB);
    this.fsQuad.render(renderer);

    // 3. Full-res depth-aware bilateral upsample & soft composite
    this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compositeMat.uniforms.tVol.value = this.volTargetB.texture;
    this.compositeMat.uniforms.tDepth.value = depthTex;
    this.compositeMat.uniforms.uCameraNear.value = this.camera.near;
    this.compositeMat.uniforms.uCameraFar.value = this.camera.far;
    this.fsQuad.material = this.compositeMat;
    if (!this.renderToScreen && writeBuffer.depthTexture && writeBuffer.depthTexture === depthTex) {
      // Avoid WebGL2 feedback loop: composite into depth-free intermediate target, then blit color only.
      if (!this.safeCompTarget) {
        this.safeCompTarget = this.createTarget(this.fullW, this.fullH);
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
    this.volTargetA.dispose();
    this.volTargetB.dispose();
    this.safeCompTarget?.dispose();
    this.gatherMat.dispose();
    this.softenMat.dispose();
    this.compositeMat.dispose();
    this.blitMat.dispose();
    this.fsQuad.dispose();
  }
}

export function createStage3VolumetricPass(
  camera: THREE.PerspectiveCamera,
  getDepthTexture: () => THREE.DepthTexture | null,
  width: number,
  height: number
): Stage3VolumetricPass {
  return new Stage3VolumetricPass(camera, getDepthTexture, width, height);
}
