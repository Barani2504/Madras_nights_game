import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

/**
 * Modern AAA Cinematic Post-Processing Stack (FXAA + Optical Grade + Subtle CA + Anti-Banding Grain)
 *
 * Runs cleanly inside Three.js EffectComposer on hardware GPUs and is skipped automatically
 * on Software WebGL (`isSoftwareGl`) or Low quality preset.
 */

export const ModernCinematicShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uAberration: { value: 0.00085 },
    uGrain: { value: 0.014 },
    uVignette: { value: 0.24 },
    uContrast: { value: 1.06 },
    uSaturation: { value: 1.08 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAberration;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uContrast;
    uniform float uSaturation;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist2 = dot(centered, centered);

      // Subtle radial optical chromatic aberration at frame periphery
      vec2 offset = centered * dist2 * uAberration * 3.0;
      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 col = vec3(r, g, b);

      // Clean modern filmic contrast & vibrance boost
      col = (col - 0.5) * uContrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Subtle cool-shadow / warm-highlight split tone for modern AAA atmospheric depth
      vec3 shadowTint = vec3(0.96, 0.99, 1.04);
      vec3 highlightTint = vec3(1.03, 1.00, 0.96);
      col *= mix(shadowTint, highlightTint, smoothstep(0.18, 0.82, luma));

      // Optical lens edge vignette
      float vig = 1.0 - dist2 * uVignette * 2.1;
      col *= clamp(vig, 0.65, 1.0);

      // Fine micro film grain (eliminates sky gradient banding)
      float noise = (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * uGrain;
      col += noise;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export interface ModernPostFxPasses {
  fxaaPass: ShaderPass;
  gradePass: ShaderPass;
  resize: (width: number, height: number, pixelRatio: number) => void;
  update: (worldTime: number, speedRatio: number, reducedFlashing: boolean) => void;
}

export function createModernPostFxPasses(
  width: number,
  height: number,
  pixelRatio: number
): ModernPostFxPasses {
  const fxaaPass = new ShaderPass(FXAAShader);
  const gradePass = new ShaderPass(ModernCinematicShader);

  const resize = (w: number, h: number, pr: number) => {
    const rw = Math.max(1, w * pr);
    const rh = Math.max(1, h * pr);
    fxaaPass.material.uniforms['resolution'].value.set(1 / rw, 1 / rh);
  };

  resize(width, height, pixelRatio);

  const update = (worldTime: number, speedRatio: number, reducedFlashing: boolean) => {
    gradePass.uniforms['uTime'].value = reducedFlashing ? 0 : worldTime;
    // Slight speed-coupled peripheral lens pull when tearing down Marina roads
    gradePass.uniforms['uAberration'].value = reducedFlashing
      ? 0.0003
      : 0.00075 + Math.max(0, Math.min(1, speedRatio)) * 0.0012;
  };

  return { fxaaPass, gradePass, resize, update };
}
