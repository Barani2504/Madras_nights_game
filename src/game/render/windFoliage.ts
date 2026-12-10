import * as THREE from 'three';

/**
 * windFoliage.ts — Stage 3 GPU Vertex-Shader Monsoon Wind Sway for Coastal Palms
 *
 * Non-destructively chains onto `material.onBeforeCompile` (applied BEFORE
 * `CsmShadowRig.setupObjectMaterials` so cascaded shadow compilation preserves it).
 *
 * Features:
 *   - Uses `instanceMatrix[3].xz` as a deterministic per-tree phase offset so adjacent
 *     Marina Beach palms sway organically out of phase under passing monsoon gusts.
 *   - Height-squared elastic bending (`pow(y / 64, 1.85)`) applied identically to
 *     trunk, coconuts, and frond crown so the entire palm flexes as one unified tree.
 *   - Secondary high-frequency frond tip flutter (`isCrown = true`) for tropical realism.
 *   - Zero draw call overhead and zero per-frame JS allocations.
 */

export interface WindFoliageUniforms {
  uWindTime: { value: number };
  uWindStrength: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uWindFlutterFreq: { value: number };
  uWindFlutterAmp: { value: number };
}

export function createWindFoliageUniforms(): WindFoliageUniforms {
  return {
    uWindTime: { value: 0 },
    uWindStrength: { value: 0 },
    uWindDir: { value: new THREE.Vector2(-0.78, 0.62) },
    uWindFlutterFreq: { value: 3.4 },
    uWindFlutterAmp: { value: 0 },
  };
}

export function patchWindFoliageMaterial(
  material: THREE.Material,
  uniforms: WindFoliageUniforms,
  isCrown: boolean
): void {
  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey?.bind(material);

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return `${base}|marina_wind_${isCrown ? 'crown' : 'trunk'}`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile(shader, renderer);
    }

    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uWindFlutterFreq = uniforms.uWindFlutterFreq;
    shader.uniforms.uWindFlutterAmp = uniforms.uWindFlutterAmp;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         uniform float uWindStrength;
         uniform vec2 uWindDir;
         uniform float uWindFlutterFreq;
         uniform float uWindFlutterAmp;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         if (uWindStrength > 0.001) {
           vec2 windTreePos = vec2(0.0);
           #ifdef USE_INSTANCING
             windTreePos = instanceMatrix[3].xz;
           #endif
           float windPhase = dot(windTreePos, vec2(0.017, 0.023));
           float windH = clamp(transformed.y / 64.0, 0.0, 1.4);
           float windBend = windH * windH;
           float primarySway = sin(uWindTime * 1.55 + windPhase)
                             + 0.42 * sin(uWindTime * 2.85 + windPhase * 1.7 + 0.9);
           float gustOffset = (0.55 + 0.45 * primarySway) * uWindStrength * 4.2 * windBend;
           float crossSway = cos(uWindTime * 1.15 + windPhase * 1.3) * uWindStrength * 1.35 * windBend;
           vec2 windPerp = vec2(-uWindDir.y, uWindDir.x);
           transformed.xz += uWindDir * gustOffset + windPerp * crossSway;
           transformed.y -= abs(gustOffset) * 0.14 * windH;
           ${
             isCrown
               ? `float frondRad = length(transformed.xz);
                  float tipFactor = smoothstep(3.5, 22.0, frondRad);
                  float flutter = sin(uWindTime * uWindFlutterFreq + windPhase * 2.1 + frondRad * 0.35 + atan(transformed.z, transformed.x) * 3.0);
                  transformed.y += flutter * uWindFlutterAmp * 1.15 * tipFactor;
                  transformed.xz += uWindDir * (flutter * uWindFlutterAmp * 0.65 * tipFactor);`
               : ''
           }
         }`
      );
  };

  material.needsUpdate = true;
}
