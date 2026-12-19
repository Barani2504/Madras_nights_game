import * as THREE from 'three';

/**
 * csmShadows.ts — Stage 1 Lighting Foundation:
 * 3-Cascade Sun/Moon Shadow Maps with Stable Light-Space Texel Snapping,
 * Smooth Cascade Crossfade, Far-Edge Distance Fade, and High/Ultra Contact-Hardening
 * Soft Shadows (2-ring Vogel-disk PCSS approximation for WebGL2 sampler2DShadow).
 *
 * Design notes:
 * - Zero per-frame heap allocations (all frustum corners, matrices, and vectors pre-allocated).
 * - Non-destructive material patching: chains onto any existing `material.onBeforeCompile`
 *   (e.g., ocean Gerstner wave shaders) and preserves non-shadow directional lights (`rimLight`).
 * - Low & Software-GL disable all cascades cleanly (`enabled = false`, 0 shadow passes).
 */

export const CSM_CASCADE_COUNT = 3;
export const CSM_DEFAULT_MAX_FAR = 1150; // ~85 m at 13.5 wu/m
export const CSM_DEFAULT_LAMBDA = 0.68; // Practical log/uniform split balance
export const CSM_FADE_START_RATIO = 0.82; // Distance fade starts at 82% of maxFar

export interface CascadeSplitBounds {
  near: number;
  far: number;
}

export interface TexelSnapResult {
  x: number;
  y: number;
  texelSize: number;
}

/**
 * Computes practical logarithmic-uniform cascade split distances in view-space world units.
 * Pure, deterministic, allocation-free when `out` is provided.
 */
export function computeCascadeSplits(
  near: number,
  maxFar: number,
  cascades = CSM_CASCADE_COUNT,
  lambda = CSM_DEFAULT_LAMBDA,
  out?: number[]
): number[] {
  const safeNear = Math.max(0.5, near);
  const safeFar = Math.max(safeNear + 10, maxFar);
  const count = Math.max(1, Math.min(4, Math.floor(cascades)));
  const clampedLambda = Math.max(0, Math.min(1, lambda));
  const result = out ?? new Array<number>(count);
  result.length = count;

  const ratio = safeFar / safeNear;
  const range = safeFar - safeNear;

  for (let i = 0; i < count; i++) {
    const p = (i + 1) / count;
    const logSplit = safeNear * Math.pow(ratio, p);
    const uniSplit = safeNear + range * p;
    result[i] = i === count - 1 ? safeFar : logSplit * clampedLambda + uniSplit * (1 - clampedLambda);
  }
  return result;
}

/**
 * Snaps a cascade orthographic center in light-space to integer shadow-map texel increments
 * to eliminate shadow-edge crawling ("shadow swimming") during camera motion.
 */
export function snapCascadeCenterToTexelGrid(
  centerX: number,
  centerY: number,
  frustumWidth: number,
  mapSize: number,
  out: TexelSnapResult = { x: 0, y: 0, texelSize: 1 }
): TexelSnapResult {
  const safeMapSize = Math.max(1, mapSize);
  const texelSize = Math.max(1e-5, frustumWidth / safeMapSize);
  out.x = Math.floor(centerX / texelSize) * texelSize;
  out.y = Math.floor(centerY / texelSize) * texelSize;
  out.texelSize = texelSize;
  return out;
}

/**
 * Computes smooth [0..1] shadow visibility factor near the far cascade edge.
 * Returns 1.0 closer than `maxFar * fadeStartRatio`, smoothly ramping to 0.0 at `maxFar`.
 */
export function computeShadowFadeFactor(
  viewDepth: number,
  maxFar = CSM_DEFAULT_MAX_FAR,
  fadeStartRatio = CSM_FADE_START_RATIO
): number {
  const fadeStart = maxFar * Math.max(0.1, Math.min(0.99, fadeStartRatio));
  if (viewDepth <= fadeStart) return 1;
  if (viewDepth >= maxFar) return 0;
  const t = (viewDepth - fadeStart) / Math.max(1e-5, maxFar - fadeStart);
  // Smoothstep inverse: 1 - (3t^2 - 2t^3)
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Computes the 3 normalized cascade blend weights at a given view depth.
 * Guaranteed partition of unity: w0 + w1 + w2 === 1.0 everywhere.
 */
export function computeCascadeBlendWeights(
  viewDepth: number,
  split0: number,
  split1: number,
  out: [number, number, number] = [1, 0, 0]
): [number, number, number] {
  const b0 = split0 * 0.12;
  const b1 = split1 * 0.1;
  const smooth = (edge0: number, edge1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };
  const t0 = smooth(split0 - b0, split0 + b0, viewDepth);
  const t1 = smooth(split1 - b1, split1 + b1, viewDepth);
  out[0] = 1 - t0;
  out[1] = t0 * (1 - t1);
  out[2] = t1;
  return out;
}

// ---------------------------------------------------------------------------
// Global Three.js ShaderChunk Patch (applied once, guarded by #ifdef USE_MARINA_CSM)
// ---------------------------------------------------------------------------

let csmChunksPatched = false;

const MARINA_SOFT_SHADOW_GLSL = /* glsl */ `
#if defined( USE_MARINA_CSM ) && defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF )
float getMarinaContactSoftShadow(
  sampler2DShadow shadowMap,
  vec2 shadowMapSize,
  float shadowIntensity,
  float shadowBias,
  float shadowRadius,
  vec4 shadowCoord,
  vec2 noisePhase
) {
  shadowCoord.xyz /= shadowCoord.w;
  #ifdef USE_REVERSED_DEPTH_BUFFER
    shadowCoord.z -= shadowBias;
  #else
    shadowCoord.z += shadowBias;
  #endif
  bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
  if ( !inFrustum || shadowCoord.z > 1.0 ) return 1.0;

  vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
  float phi = interleavedGradientNoise( gl_FragCoord.xy + noisePhase * 64.0 ) * PI2;

  // Inner tight contact ring (4 taps): crisp contact shadows at feet, wheels & wall bases
  vec2 innerRadius = max( 0.75, shadowRadius * 0.55 ) * texelSize;
  float innerSum =
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 4, phi ) * innerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 4, phi ) * innerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 4, phi ) * innerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 4, phi ) * innerRadius, shadowCoord.z ) );
  float innerShadow = innerSum * 0.25;

  // Outer wide penumbra ring (8 taps, explicitly unrolled to avoid ANGLE/D3D11 X3595 gradient-in-loop warnings)
  vec2 outerRadius = max( 1.8, shadowRadius * 1.95 ) * texelSize;
  float outerPhi = phi + 0.37;
  float outerSum =
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 8, outerPhi ) * outerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 8, outerPhi ) * outerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 8, outerPhi ) * outerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 8, outerPhi ) * outerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 8, outerPhi ) * outerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 5, 8, outerPhi ) * outerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 6, 8, outerPhi ) * outerRadius, shadowCoord.z ) ) +
    texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 7, 8, outerPhi ) * outerRadius, shadowCoord.z ) );
  float outerShadow = outerSum * 0.125;

  // Contact-hardening blend: when inner contact is solidly occluded/clear and disagrees with
  // wide penumbra, bias toward tighter penumbra; otherwise blend smoothly for soft edges.
  float contactConfidence = smoothstep( 0.15, 0.85, abs( innerShadow - 0.5 ) * 2.0 );
  float hardened = mix( outerShadow, innerShadow * 0.65 + outerShadow * 0.35, contactConfidence * 0.55 );
  return mix( 1.0, hardened, shadowIntensity );
}
#endif
`;

const MARINA_CSM_PARS_GLSL = /* glsl */ `
#ifdef USE_MARINA_CSM
  uniform vec4 uMarinaCsmSplits; // (split0, split1, split2=maxFar, fadeStart)
  uniform vec4 uMarinaCsmParams; // (cameraNear, maxFar, csmEnabled, softShadowsEnabled)
  uniform vec2 uMarinaCsmNoisePhase; // Per-frame R2 temporal rotation phase
#endif
`;

const MARINA_CSM_DIR_LOOP_GLSL = /* glsl */ `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  DirectionalLight directionalLight;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  DirectionalLightShadow directionalLightShadow;
  #endif

  #if defined( USE_MARINA_CSM ) && defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS >= 3 )
  if ( uMarinaCsmParams.z > 0.5 ) {
    float csmViewDepth = vViewPosition.z;
    float csmS0 = uMarinaCsmSplits.x;
    float csmS1 = uMarinaCsmSplits.y;
    float csmS2 = uMarinaCsmSplits.z;
    float csmFadeStart = uMarinaCsmSplits.w;
    float csmB0 = csmS0 * 0.12;
    float csmB1 = csmS1 * 0.10;
    float csmT0 = smoothstep( csmS0 - csmB0, csmS0 + csmB0, csmViewDepth );
    float csmT1 = smoothstep( csmS1 - csmB1, csmS1 + csmB1, csmViewDepth );
    float csmFarFade = 1.0 - smoothstep( csmFadeStart, csmS2, csmViewDepth );
    bool csmUseSoft = uMarinaCsmParams.w > 0.5;
    float csmW = 0.0;
    float csmRawShadow = 1.0;

    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
      directionalLight = directionalLights[ i ];
      getDirectionalLightInfo( directionalLight, directLight );

      #if ( UNROLLED_LOOP_INDEX < 3 )
        csmW = ( UNROLLED_LOOP_INDEX == 0 )
          ? ( 1.0 - csmT0 )
          : ( ( UNROLLED_LOOP_INDEX == 1 ) ? ( csmT0 * ( 1.0 - csmT1 ) ) : csmT1 );

        if ( csmW > 0.001 ) {
          if ( directLight.visible && receiveShadow ) {
            directionalLightShadow = directionalLightShadows[ i ];
            csmRawShadow = 1.0;
            #if defined( SHADOWMAP_TYPE_PCF )
            if ( csmUseSoft ) {
              csmRawShadow = getMarinaContactSoftShadow(
                directionalShadowMap[ i ],
                directionalLightShadow.shadowMapSize,
                directionalLightShadow.shadowIntensity,
                directionalLightShadow.shadowBias,
                directionalLightShadow.shadowRadius,
                vDirectionalShadowCoord[ i ],
                uMarinaCsmNoisePhase
              );
            } else {
              csmRawShadow = getShadow(
                directionalShadowMap[ i ],
                directionalLightShadow.shadowMapSize,
                directionalLightShadow.shadowIntensity,
                directionalLightShadow.shadowBias,
                directionalLightShadow.shadowRadius,
                vDirectionalShadowCoord[ i ]
              );
            }
            #else
              csmRawShadow = getShadow(
                directionalShadowMap[ i ],
                directionalLightShadow.shadowMapSize,
                directionalLightShadow.shadowIntensity,
                directionalLightShadow.shadowBias,
                directionalLightShadow.shadowRadius,
                vDirectionalShadowCoord[ i ]
              );
            #endif
            #if ( UNROLLED_LOOP_INDEX == 2 )
              csmRawShadow = mix( 1.0, csmRawShadow, csmFarFade );
            #endif
            directLight.color *= csmRawShadow;
          }
          directLight.color *= csmW;
          RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
        }
      #else
        // Non-CSM directional lights (e.g. cool coastal rimLight) evaluate normally
        RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      #endif
    }
    #pragma unroll_loop_end
  } else {
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
      directionalLight = directionalLights[ i ];
      getDirectionalLightInfo( directionalLight, directLight );
      #if ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
      directionalLightShadow = directionalLightShadows[ i ];
      directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
      #endif
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
    #pragma unroll_loop_end
  }
  #else
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
      directionalLight = directionalLights[ i ];
      getDirectionalLightInfo( directionalLight, directLight );
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
      directionalLightShadow = directionalLightShadows[ i ];
      directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
      #endif
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
    #pragma unroll_loop_end
  #endif
#endif
`;

function ensureCsmShaderChunksPatched(): void {
  if (csmChunksPatched) return;
  csmChunksPatched = true;

  // 1. Add contact-hardening helper into shadowmap_pars_fragment
  if (!THREE.ShaderChunk.shadowmap_pars_fragment.includes('getMarinaContactSoftShadow')) {
    THREE.ShaderChunk.shadowmap_pars_fragment =
      THREE.ShaderChunk.shadowmap_pars_fragment + '\n' + MARINA_SOFT_SHADOW_GLSL;
  }

  // 2. Declare CSM uniforms in lights_pars_begin
  if (!THREE.ShaderChunk.lights_pars_begin.includes('uMarinaCsmSplits')) {
    THREE.ShaderChunk.lights_pars_begin =
      THREE.ShaderChunk.lights_pars_begin + '\n' + MARINA_CSM_PARS_GLSL;
  }

  // 3. Replace the default NUM_DIR_LIGHTS block in lights_fragment_begin with CSM-aware loop
  const lfb = THREE.ShaderChunk.lights_fragment_begin;
  const startMarker = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
  const endMarker = '#if ( NUM_RECT_AREA_LIGHTS > 0 )';
  const sIdx = lfb.indexOf(startMarker);
  const eIdx = lfb.indexOf(endMarker);
  if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
    THREE.ShaderChunk.lights_fragment_begin =
      lfb.slice(0, sIdx) + MARINA_CSM_DIR_LOOP_GLSL + '\n' + lfb.slice(eIdx);
  }
}

// ---------------------------------------------------------------------------
// Pre-allocated scratch math helpers (zero per-frame GC)
// ---------------------------------------------------------------------------
const _lightDir = new THREE.Vector3();
const _lightUp = new THREE.Vector3(0, 1, 0);
const _altUp = new THREE.Vector3(0, 0, 1);
const _origin = new THREE.Vector3(0, 0, 0);
const _lightMat = new THREE.Matrix4();
const _lightMatInv = new THREE.Matrix4();
const _camToLight = new THREE.Matrix4();
const _corner = new THREE.Vector3();
const _center = new THREE.Vector3();
const _snapOut: TexelSnapResult = { x: 0, y: 0, texelSize: 1 };

// NDC corners for near (-1) and far (+1) planes of a cascade slice
const _ndcCorners: ReadonlyArray<[number, number]> = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

export interface CsmConfig {
  maxFar: number;
  lambda: number;
  fadeStartRatio: number;
  lightMargin: number;
}

export class CsmShadowRig {
  public readonly lights: THREE.DirectionalLight[] = [];
  public readonly splits: number[] = [110, 380, CSM_DEFAULT_MAX_FAR];
  public readonly config: CsmConfig;

  private readonly sharedUniforms = {
    uMarinaCsmSplits: {
      value: new THREE.Vector4(
        110,
        380,
        CSM_DEFAULT_MAX_FAR,
        CSM_DEFAULT_MAX_FAR * CSM_FADE_START_RATIO
      ),
    },
    uMarinaCsmParams: {
      value: new THREE.Vector4(2.0, CSM_DEFAULT_MAX_FAR, 0, 0),
    },
    uMarinaCsmNoisePhase: {
      value: new THREE.Vector2(0, 0),
    },
  };

  private readonly patchedMaterials = new WeakSet<THREE.Material>();
  private enabled = false;
  private softShadows = false;
  private mapSize = 0;
  private noiseFrame = 0;

  constructor(scene: THREE.Scene, config: Partial<CsmConfig> = {}) {
    ensureCsmShaderChunksPatched();
    this.config = {
      maxFar: config.maxFar ?? CSM_DEFAULT_MAX_FAR,
      lambda: config.lambda ?? CSM_DEFAULT_LAMBDA,
      fadeStartRatio: config.fadeStartRatio ?? CSM_FADE_START_RATIO,
      lightMargin: config.lightMargin ?? 260,
    };

    // Create 3 cascade directional lights. Cascade 0 also serves as the single sun/moon light
    // when CSM is disabled (Low / Software-GL), so directional lighting never disappears.
    // Tuned for THREE.PCFShadowMap (bias ~ -0.0005, normalBias ~ 0.02 on near cascade).
    const biases = [-0.0005, -0.0007, -0.001];
    const normalBiases = [0.02, 0.04, 0.08];
    const radii = [1.8, 2.3, 2.8];

    for (let i = 0; i < CSM_CASCADE_COUNT; i++) {
      const light = new THREE.DirectionalLight(0xffe7c4, i === 0 ? 1.55 : 0);
      light.castShadow = false;
      light.shadow.mapSize.set(1024, 1024);
      light.shadow.camera.near = 10;
      light.shadow.camera.far = 1600;
      light.shadow.camera.left = -220;
      light.shadow.camera.right = 220;
      light.shadow.camera.top = 220;
      light.shadow.camera.bottom = -220;
      light.shadow.bias = biases[i];
      light.shadow.normalBias = normalBiases[i];
      light.shadow.radius = radii[i];
      scene.add(light);
      scene.add(light.target);
      this.lights.push(light);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getShadowLabel(): string {
    if (!this.enabled || this.mapSize <= 0) return 'OFF';
    return `3x${this.mapSize}${this.softShadows ? ' PCSS' : ' PCF'}`;
  }

  /**
   * Configures CSM state and per-cascade shadow resolution (`0` Low, `1024` Med, `2048` High, `4096` Ultra).
   */
  public configure(enabled: boolean, mapSize: number, softShadows: boolean): void {
    const active = enabled && mapSize > 0;
    this.enabled = active;
    this.softShadows = active && softShadows;
    this.mapSize = active ? mapSize : 0;

    this.sharedUniforms.uMarinaCsmParams.value.z = active ? 1 : 0;
    this.sharedUniforms.uMarinaCsmParams.value.w = this.softShadows ? 1 : 0;

    for (let i = 0; i < this.lights.length; i++) {
      const light = this.lights[i];
      light.castShadow = active;
      if (active && light.shadow.mapSize.width !== mapSize) {
        light.shadow.mapSize.set(mapSize, mapSize);
        if (light.shadow.map) {
          light.shadow.map.dispose();
          light.shadow.map = null;
        }
      }
      if (!active && i > 0) {
        light.intensity = 0;
      }
    }
  }

  /**
   * Non-destructively patches a material (or all materials inside an Object3D subtree)
   * to bind the shared CSM uniforms without clobbering existing `onBeforeCompile` hooks.
   */
  public setupObjectMaterials(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      if (Array.isArray(mesh.material)) {
        for (let i = 0; i < mesh.material.length; i++) {
          this.setupMaterial(mesh.material[i]);
        }
      } else {
        this.setupMaterial(mesh.material);
      }
    });
  }

  public setupMaterial(material: THREE.Material): void {
    if (!material || this.patchedMaterials.has(material)) return;
    // Only lit PBR / Lambert / Phong materials use directional light loops
    const isLit =
      (material as THREE.MeshStandardMaterial).isMeshStandardMaterial ||
      (material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial ||
      (material as THREE.MeshLambertMaterial).isMeshLambertMaterial ||
      (material as THREE.MeshPhongMaterial).isMeshPhongMaterial;
    if (!isLit) return;

    this.patchedMaterials.add(material);
    material.defines = material.defines || {};
    material.defines.USE_MARINA_CSM = 1;

    const prevCompile = material.onBeforeCompile;
    const shared = this.sharedUniforms;
    material.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) {
        prevCompile(shader, renderer);
      }
      shader.uniforms.uMarinaCsmSplits = shared.uMarinaCsmSplits;
      shader.uniforms.uMarinaCsmParams = shared.uMarinaCsmParams;
      shader.uniforms.uMarinaCsmNoisePhase = shared.uMarinaCsmNoisePhase;
    };
    material.needsUpdate = true;
  }

  /**
   * Updates sun/moon light color, intensity, and all 3 texel-snapped cascade orthographic bounds.
   * Zero per-frame heap allocations.
   */
  public update(
    camera: THREE.PerspectiveCamera,
    focusX: number,
    focusZ: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    colorHex: number,
    intensity: number
  ): void {
    // Light direction pointing FROM the sun TOWARD the scene
    _lightDir.set(-dirX, -Math.max(0.24, dirY), -dirZ).normalize();

    if (!this.enabled) {
      // Fallback single unshadowed directional light for Low / Software-GL
      const primary = this.lights[0];
      primary.color.setHex(colorHex);
      primary.intensity = intensity;
      const dist = 520;
      primary.position.set(
        focusX - _lightDir.x * dist,
        - _lightDir.y * dist,
        focusZ - _lightDir.z * dist
      );
      primary.target.position.set(focusX, 0, focusZ);
      primary.target.updateMatrixWorld();
      for (let i = 1; i < this.lights.length; i++) {
        this.lights[i].intensity = 0;
      }
      return;
    }

    const camNear = Math.max(0.5, camera.near);
    const maxFar = Math.min(camera.far, this.config.maxFar);
    computeCascadeSplits(camNear, maxFar, CSM_CASCADE_COUNT, this.config.lambda, this.splits);

    this.sharedUniforms.uMarinaCsmSplits.value.set(
      this.splits[0],
      this.splits[1],
      this.splits[2],
      maxFar * this.config.fadeStartRatio
    );
    this.sharedUniforms.uMarinaCsmParams.value.x = camNear;
    this.sharedUniforms.uMarinaCsmParams.value.y = maxFar;
    this.noiseFrame = (this.noiseFrame + 1) | 0;
    const n = (this.noiseFrame & 0x3fff) + 1;
    this.sharedUniforms.uMarinaCsmNoisePhase.value.set(
      (0.5 + 0.7548776662 * n) % 1,
      (0.5 + 0.5698402910 * n) % 1
    );

    // Build orthonormal light orientation basis (looking along _lightDir)
    const up = Math.abs(_lightDir.y) > 0.96 ? _altUp : _lightUp;
    _lightMat.lookAt(_origin, _lightDir, up);
    _lightMatInv.copy(_lightMat).invert();

    camera.updateMatrixWorld();
    _camToLight.multiplyMatrices(_lightMatInv, camera.matrixWorld);

    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const aspect = Math.max(0.5, camera.aspect);

    for (let i = 0; i < CSM_CASCADE_COUNT; i++) {
      const light = this.lights[i];
      light.color.setHex(colorHex);
      light.intensity = intensity;

      const sliceNear = i === 0 ? camNear : this.splits[i - 1] * 0.88;
      const sliceFar = this.splits[i] * (i < CSM_CASCADE_COUNT - 1 ? 1.12 : 1.0);

      const nearH = sliceNear * tanHalfFov;
      const nearW = nearH * aspect;
      const farH = sliceFar * tanHalfFov;
      const farW = farH * aspect;

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;

      // Transform the 8 view-space frustum corners into light-space
      for (let c = 0; c < 4; c++) {
        const [sx, sy] = _ndcCorners[c];

        // Near plane corner (camera looks down -Z in view space)
        _corner.set(sx * nearW, sy * nearH, -sliceNear).applyMatrix4(_camToLight);
        if (_corner.x < minX) minX = _corner.x;
        if (_corner.x > maxX) maxX = _corner.x;
        if (_corner.y < minY) minY = _corner.y;
        if (_corner.y > maxY) maxY = _corner.y;
        if (_corner.z < minZ) minZ = _corner.z;
        if (_corner.z > maxZ) maxZ = _corner.z;

        // Far plane corner
        _corner.set(sx * farW, sy * farH, -sliceFar).applyMatrix4(_camToLight);
        if (_corner.x < minX) minX = _corner.x;
        if (_corner.x > maxX) maxX = _corner.x;
        if (_corner.y < minY) minY = _corner.y;
        if (_corner.y > maxY) maxY = _corner.y;
        if (_corner.z < minZ) minZ = _corner.z;
        if (_corner.z > maxZ) maxZ = _corner.z;
      }

      // Compute stable bounding sphere radius so frustum width never fluctuates with camera yaw!
      const diagFar = Math.hypot(farW * 2, farH * 2);
      const diagFull = Math.hypot(farW + nearW, farH + nearH, sliceFar - sliceNear);
      const frustumWidth = Math.max(diagFar, diagFull);
      const halfWidth = frustumWidth * 0.5;

      // Snap center in light-space to shadow-map texel grid to eliminate shadow swimming
      const rawCx = (minX + maxX) * 0.5;
      const rawCy = (minY + maxY) * 0.5;
      snapCascadeCenterToTexelGrid(rawCx, rawCy, frustumWidth, this.mapSize, _snapOut);

      const lightZ = maxZ + this.config.lightMargin;
      _center.set(_snapOut.x, _snapOut.y, lightZ).applyMatrix4(_lightMat);

      const shadowCam = light.shadow.camera;
      shadowCam.left = -halfWidth;
      shadowCam.right = halfWidth;
      shadowCam.top = halfWidth;
      shadowCam.bottom = -halfWidth;
      shadowCam.near = 1;
      shadowCam.far = Math.max(400, lightZ - minZ + this.config.lightMargin * 1.4);
      shadowCam.updateProjectionMatrix();

      light.position.copy(_center);
      light.target.position.set(
        _center.x + _lightDir.x * 100,
        _center.y + _lightDir.y * 100,
        _center.z + _lightDir.z * 100
      );
      light.target.updateMatrixWorld();
    }
  }

  public dispose(scene: THREE.Scene): void {
    for (const light of this.lights) {
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
      scene.remove(light.target);
      scene.remove(light);
    }
    this.lights.length = 0;
  }
}
