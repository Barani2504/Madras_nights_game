import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import type { Stage3LightScreenPos, Stage3VolumetricParams } from './stage3Params';

/**
 * stage3AtmospherePostFx.ts — Stage 3 Volumetric Coastal Fog & Sun/Moon Light Shafts
 *
 * Lazy-loaded ONLY on hardware GPUs when volumetricFog or godRays is enabled.
 * Low tier and Software-GL never download or instantiate this chunk.
 *
 * Feedback-Loop-Free 3-Subpass Pipeline (Zero Extra Scene Draws):
 *   3a. Half/Partial-Res Volumetric Gather (`volTargetA`, depthBuffer: false):
 *       Reads `sceneDepthTex` (captured directly after `RenderPass`), reconstructs world
 *       positions via `uInvViewProj`, integrates analytical height-based exponential coastal
 *       fog + Henyey-Greenstein Mie forward-scattering halo, and marches radial screen-space
 *       crepuscular shafts toward the projected sun/moon UV.
 *       Outputs `vec4(inscatterRGB, transmittance)`.
 *   3b. Lightweight 5-Tap Soften (`volTargetA -> volTargetB`, depthBuffer: false):
 *       Smooths radial god-ray stepping and dither noise at minimal cost (~0.08 ms).
 *   3c. Full-Res HDR Composite (`readBuffer + volTargetB -> writeBuffer`):
 *       Reads ONLY `readBuffer.texture` + `volTargetB.texture` (never touches `depthTexture`
 *       while writing to `writeBuffer` — 100% WebGL2 feedback-loop immune regardless of
 *       whether Stage 2 swapped buffers!). Runs right BEFORE `UnrealBloomPass` so sunlit
 *       crepuscular shafts bloom softly into the scene.
 */

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const VOLUMETRIC_GATHER_FRAG = /* glsl */ `
  uniform sampler2D tDepth;
  uniform mat4 uInvViewProj;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform vec3 uScatterColor;
  uniform vec4 uFogParams; // x: density, y: heightFalloff, z: heightBaseY, w: maxOpacity
  uniform vec4 uMieParams; // x: mieG, y: mieStrength, z: fogEnabled (0/1), w: godRaysEnabled (0/1)
  uniform vec4 uRayParams; // x: lightU, y: lightV, z: rayIntensity * visibility, w: rayDecay
  uniform int uRaySteps;

  varying vec2 vUv;

  const float MARINA_INV_4PI = 0.0795774715;

  float interleavedGradientNoise(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  float henyeyGreenstein(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(0.05, 1.0 + g2 - 2.0 * g * cosTheta);
    return (1.0 - g2) * MARINA_INV_4PI / (denom * sqrt(denom));
  }

  vec3 reconstructWorldPos(vec2 uv, float depth) {
    vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 worldH = uInvViewProj * clip;
    return worldH.xyz / max(1e-5, worldH.w);
  }

  void main() {
    float depth = texture2D(tDepth, vUv).r;
    bool isSky = depth >= 0.99982;

    // Reconstruct ray direction even for sky pixels (using far plane depth = 1.0)
    vec3 worldPos = reconstructWorldPos(vUv, isSky ? 1.0 : depth);
    vec3 camToFrag = worldPos - uCamPos;
    float rawDist = length(camToFrag);
    vec3 rayDir = camToFrag / max(1e-4, rawDist);

    float cosTheta = dot(rayDir, uSunDir);
    float miePhase = henyeyGreenstein(cosTheta, uMieParams.x);
    float mieFactor = clamp(miePhase * 0.55, 0.0, 2.2);

    vec3 inscatter = vec3(0.0);
    float transmittance = 1.0;

    // 1. Analytical Height-Based Exponential Volumetric Coastal Fog + Mie Halo
    if (uMieParams.z > 0.5) {
      float fogDensity = uFogParams.x;
      float heightFalloff = max(0.001, uFogParams.y);
      float heightBaseY = uFogParams.z;
      float maxOpacity = uFogParams.w;

      if (!isSky) {
        float effDist = min(rawDist, 2600.0);
        // Subtle near-camera clear zone so Kai & player car stay crisp and punchy
        float nearFade = smoothstep(32.0, 140.0, effDist);
        float h0 = max(0.0, uCamPos.y - heightBaseY);
        float bDy = clamp(heightFalloff * rayDir.y * effDist, -5.5, 11.0);
        float heightIntegral = abs(bDy) > 0.002
          ? (1.0 - exp(-bDy)) / bDy
          : 1.0 - 0.5 * bDy;
        float opticalDepth = fogDensity * effDist * exp(-heightFalloff * h0) * heightIntegral;
        float fogAmt = clamp(1.0 - exp(-max(0.0, opticalDepth)), 0.0, maxOpacity) * nearFade;

        vec3 fogTint = uFogColor + uScatterColor * (mieFactor * uMieParams.y * 0.72);
        inscatter += fogTint * fogAmt;
        transmittance = 1.0 - fogAmt;
      } else {
        // Gentle horizon humidity band + Mie halo on lower sky without washing out stars
        float horizonBand = exp(-max(0.0, rayDir.y) * 9.5);
        float skyFogAmt = horizonBand * min(0.32, maxOpacity * 0.48);
        vec3 skyTint = uFogColor + uScatterColor * (mieFactor * uMieParams.y * 0.85);
        inscatter += skyTint * skyFogAmt;
        transmittance = 1.0 - skyFogAmt * 0.5;
      }
    }

    // 2. Screen-Space Radial Crepuscular Sun/Moon Light Shafts (God Rays)
    float rayStrength = uRayParams.z;
    if (uMieParams.w > 0.5 && rayStrength > 0.002 && uRaySteps > 0) {
      vec2 lightUv = uRayParams.xy;
      vec2 toLight = lightUv - vUv;
      float radialDist = length(toLight);
      // Cap ray span so distant corners don't over-stretch artifacts
      float spanScale = min(1.0, 0.82 / max(0.001, radialDist));
      vec2 deltaUv = (toLight * spanScale) / float(uRaySteps);

      float jitter = interleavedGradientNoise(gl_FragCoord.xy);
      vec2 sampleUv = vUv + deltaUv * jitter;

      float decay = uRayParams.w;
      float illuminationDecay = 1.0;
      float rayAccum = 0.0;

      for (int i = 0; i < 24; i++) {
        if (i >= uRaySteps) break;
        sampleUv += deltaUv;
        if (sampleUv.x > 0.0 && sampleUv.x < 1.0 && sampleUv.y > 0.0 && sampleUv.y < 1.0) {
          float sd = texture2D(tDepth, sampleUv).r;
          // Only unoccluded sky gaps around buildings, LIC tower, palms & bridges transmit shafts
          float skyOpen = smoothstep(0.99945, 0.99992, sd);
          rayAccum += skyOpen * illuminationDecay;
        }
        illuminationDecay *= decay;
      }

      rayAccum /= max(1.0, float(uRaySteps));
      // Smooth angular glow falloff around sun/moon screen position
      float radialAtten = exp(-radialDist * 1.45);
      // Subtle extra weight on silhouette edges & sky openings
      float surfaceSoften = isSky ? 0.85 : 1.0;
      float shaft = rayAccum * radialAtten * rayStrength * surfaceSoften * 1.45;
      inscatter += uScatterColor * shaft;
    }

    gl_FragColor = vec4(inscatter, clamp(transmittance, 0.22, 1.0));
  }
`;

const VOLUMETRIC_SOFTEN_FRAG = /* glsl */ `
  uniform sampler2D tVol;
  uniform vec2 uTexel;
  varying vec2 vUv;

  void main() {
    vec4 c = texture2D(tVol, vUv) * 0.36;
    c += texture2D(tVol, vUv + vec2( uTexel.x,  uTexel.y)) * 0.16;
    c += texture2D(tVol, vUv + vec2(-uTexel.x,  uTexel.y)) * 0.16;
    c += texture2D(tVol, vUv + vec2( uTexel.x, -uTexel.y)) * 0.16;
    c += texture2D(tVol, vUv + vec2(-uTexel.x, -uTexel.y)) * 0.16;
    gl_FragColor = c;
  }
`;

const VOLUMETRIC_COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tVolumetric;
  varying vec2 vUv;

  void main() {
    vec4 sceneCol = texture2D(tDiffuse, vUv);
    vec4 vol = texture2D(tVolumetric, vUv);
    vec3 finalRgb = sceneCol.rgb * vol.a + vol.rgb;
    gl_FragColor = vec4(finalRgb, sceneCol.a);
  }
`;

export class Stage3VolumetricPass extends Pass {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly getSceneDepth: () => THREE.DepthTexture | null;

  private fullW: number;
  private fullH: number;
  private volScale = 0.55;

  private volTargetA: THREE.WebGLRenderTarget;
  private volTargetB: THREE.WebGLRenderTarget;

  private readonly gatherMat: THREE.ShaderMaterial;
  private readonly softenMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;

  private readonly gatherQuad: FullScreenQuad;
  private readonly softenQuad: FullScreenQuad;
  private readonly compositeQuad: FullScreenQuad;

  // Pre-allocated scratch matrix (zero per-frame allocations)
  private readonly invViewProj = new THREE.Matrix4();

  private active = false;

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

    const vw = Math.max(48, Math.floor(this.fullW * this.volScale));
    const vh = Math.max(36, Math.floor(this.fullH * this.volScale));

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.volTargetA = new THREE.WebGLRenderTarget(vw, vh, rtOpts);
    this.volTargetB = new THREE.WebGLRenderTarget(vw, vh, rtOpts);

    this.gatherMat = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: null },
        uInvViewProj: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5) },
        uFogColor: { value: new THREE.Vector3(0.14, 0.2, 0.3) },
        uScatterColor: { value: new THREE.Vector3(0.95, 0.72, 0.45) },
        uFogParams: { value: new THREE.Vector4(0.00045, 0.014, -2.0, 0.55) },
        uMieParams: { value: new THREE.Vector4(0.72, 0.35, 1.0, 1.0) },
        uRayParams: { value: new THREE.Vector4(0.5, 0.5, 0.0, 0.94) },
        uRaySteps: { value: 16 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: VOLUMETRIC_GATHER_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.softenMat = new THREE.ShaderMaterial({
      uniforms: {
        tVol: { value: null },
        uTexel: { value: new THREE.Vector2(1 / vw, 1 / vh) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: VOLUMETRIC_SOFTEN_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tVolumetric: { value: null },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: VOLUMETRIC_COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.gatherQuad = new FullScreenQuad(this.gatherMat);
    this.softenQuad = new FullScreenQuad(this.softenMat);
    this.compositeQuad = new FullScreenQuad(this.compositeMat);
  }

  public syncParams(
    vol: Stage3VolumetricParams,
    lightScreen: Stage3LightScreenPos,
    sunDirX: number,
    sunDirY: number,
    sunDirZ: number
  ): void {
    this.active = vol.fogEnabled || vol.godRaysEnabled;
    this.enabled = this.active;
    if (!this.active) return;

    const nextScale = vol.resolutionScale > 0 ? vol.resolutionScale : 0.45;
    if (Math.abs(nextScale - this.volScale) > 0.02) {
      this.volScale = nextScale;
      this.resizeTargets();
    }

    const u = this.gatherMat.uniforms;
    (u.uSunDir.value as THREE.Vector3).set(sunDirX, sunDirY, sunDirZ).normalize();
    (u.uFogColor.value as THREE.Vector3).set(vol.fogColorR, vol.fogColorG, vol.fogColorB);
    (u.uScatterColor.value as THREE.Vector3).set(
      vol.scatterColorR,
      vol.scatterColorG,
      vol.scatterColorB
    );
    (u.uFogParams.value as THREE.Vector4).set(
      vol.fogDensity,
      vol.heightFalloff,
      vol.heightBaseY,
      vol.fogMaxOpacity
    );
    (u.uMieParams.value as THREE.Vector4).set(
      vol.mieG,
      vol.mieStrength,
      vol.fogEnabled ? 1 : 0,
      vol.godRaysEnabled ? 1 : 0
    );
    (u.uRayParams.value as THREE.Vector4).set(
      lightScreen.u,
      lightScreen.v,
      vol.godRayIntensity * lightScreen.visibility,
      vol.godRayDecay
    );
    u.uRaySteps.value = vol.godRaySteps;
  }

  private resizeTargets(): void {
    const vw = Math.max(48, Math.floor(this.fullW * this.volScale));
    const vh = Math.max(36, Math.floor(this.fullH * this.volScale));
    this.volTargetA.setSize(vw, vh);
    this.volTargetB.setSize(vw, vh);
    (this.softenMat.uniforms.uTexel.value as THREE.Vector2).set(1 / vw, 1 / vh);
  }

  public override setSize(width: number, height: number): void {
    this.fullW = Math.max(64, Math.floor(width));
    this.fullH = Math.max(64, Math.floor(height));
    this.resizeTargets();
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    if (!this.active) return;

    // Resolve the exact DepthTexture written by RenderPass on this frame (never bound as output during gather!)
    const sceneDepthTex = this.getSceneDepth() ?? readBuffer.depthTexture;
    if (!sceneDepthTex) return;

    // invViewProj = camera.matrixWorld * camera.projectionMatrixInverse (zero heap allocations)
    this.invViewProj.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    (this.gatherMat.uniforms.uInvViewProj.value as THREE.Matrix4).copy(this.invViewProj);
    (this.gatherMat.uniforms.uCamPos.value as THREE.Vector3).copy(this.camera.position);
    this.gatherMat.uniforms.tDepth.value = sceneDepthTex;

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    // 3a. Gather volumetric height fog + crepuscular god rays into internal volTargetA (depthBuffer: false)
    renderer.setRenderTarget(this.volTargetA);
    this.gatherQuad.render(renderer);

    // 3b. Lightweight 5-tap soften pass (volTargetA -> volTargetB)
    this.softenMat.uniforms.tVol.value = this.volTargetA.texture;
    renderer.setRenderTarget(this.volTargetB);
    this.softenQuad.render(renderer);

    // 3c. Full-res HDR composite into writeBuffer (ONLY reads readBuffer.texture + volTargetB.texture — zero depth feedback!)
    this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compositeMat.uniforms.tVolumetric.value = this.volTargetB.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.compositeQuad.render(renderer);

    renderer.autoClear = prevAutoClear;
  }

  public override dispose(): void {
    this.volTargetA.dispose();
    this.volTargetB.dispose();
    this.gatherMat.dispose();
    this.softenMat.dispose();
    this.compositeMat.dispose();
    this.gatherQuad.dispose();
    this.softenQuad.dispose();
    this.compositeQuad.dispose();
  }
}

export function createStage3VolumetricPass(
  camera: THREE.PerspectiveCamera,
  getSceneDepth: () => THREE.DepthTexture | null,
  width: number,
  height: number
): Stage3VolumetricPass {
  return new Stage3VolumetricPass(camera, getSceneDepth, width, height);
}
