import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { computeFrameJitterR2, getSharedBlueNoiseTexture } from './postFxUtils';

/**
 * Modern Filmic Color Grading + Subtle Edge Vignette + Blue-Noise Film Grain + Velocity Chromatic Fringe.
 * Runs AFTER AgX OutputPass in sRGB display space at virtually zero GPU cost.
 */
const ModernFilmicGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBlueNoise: { value: null as THREE.Texture | null },
    uFrameJitter: { value: new THREE.Vector2(0, 0) },
    uTime: { value: 0 },
    uSpeedRatio: { value: 0 },
    uVignette: { value: 0.24 },
    uGrain: { value: 0.016 },
    uContrast: { value: 1.04 },
    uSaturation: { value: 1.06 },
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
    uniform sampler2D tBlueNoise;
    uniform vec2 uFrameJitter;
    uniform float uTime;
    uniform float uSpeedRatio;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uContrast;
    uniform float uSaturation;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float dist2 = dot(centered, centered);

      // Subtle high-speed radial chromatic dispersion at screen corners during chases
      float ca = uSpeedRatio * 0.0020 * smoothstep(0.08, 0.45, dist2);
      vec3 col;
      if (ca > 0.0001) {
        vec2 dir = centered * ca;
        col.r = texture2D(tDiffuse, vUv + dir).r;
        col.g = texture2D(tDiffuse, vUv).g;
        col.b = texture2D(tDiffuse, vUv - dir).b;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Gentle 1987 coastal filmic contrast & split-tone (cool coastal shadows, warm amber highlights)
      col = (col - 0.5) * uContrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col += mix(vec3(-0.006, 0.002, 0.012), vec3(0.014, 0.006, -0.006), smoothstep(0.18, 0.85, luma));

      // Subtle cinematic vignette
      float vig = 1.0 - smoothstep(0.20, 0.78, dist2) * uVignette;
      col *= vig;

      // High-frequency 64x64 Blue-Noise film grain (zero screen-aligned grid or frozen pattern)
      float bn = texture2D(tBlueNoise, (gl_FragCoord.xy + uFrameJitter * 64.0) / 64.0).a;
      float grain = (bn - 0.5) * uGrain;
      col += vec3(grain);

      // Warning-free IEEE-754 non-finite guard (avoids D3D11/ANGLE X3577 warnings)
      if (!(col.r >= -64000.0 && col.r <= 64000.0) || !(col.g >= -64000.0 && col.g <= 64000.0) || !(col.b >= -64000.0 && col.b <= 64000.0)) col = vec3(0.0);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export interface ModernPostFxPasses {
  fxaaPass: ShaderPass;
  gradePass: ShaderPass;
  resize: (width: number, height: number, pixelRatio: number) => void;
  update: (worldTime: number, speedRatio: number, reducedFlashing: boolean) => void;
  dispose: () => void;
}

export type ModernPostFxChain = ModernPostFxPasses;

export function createModernPostFxPasses(
  width: number,
  height: number,
  pixelRatio: number
): ModernPostFxPasses {
  const fxaaPass = new ShaderPass(FXAAShader);
  const gradePass = new ShaderPass(ModernFilmicGradeShader);
  gradePass.uniforms.tBlueNoise.value = getSharedBlueNoiseTexture();
  let frameCounter = 0;
  const jitter = { x: 0, y: 0 };

  const resize = (w: number, h: number, pr: number) => {
    const rw = Math.max(1, Math.floor(w * pr));
    const rh = Math.max(1, Math.floor(h * pr));
    if (fxaaPass.material.uniforms.resolution) {
      fxaaPass.material.uniforms.resolution.value.set(1 / rw, 1 / rh);
    }
  };
  resize(width, height, pixelRatio);

  const update = (worldTime: number, speedRatio: number, reducedFlashing: boolean) => {
    frameCounter = (frameCounter + 1) | 0;
    computeFrameJitterR2(reducedFlashing ? 1 : frameCounter, jitter);
    gradePass.uniforms.uFrameJitter.value.set(jitter.x, jitter.y);
    gradePass.uniforms.uTime.value = reducedFlashing ? 0 : worldTime;
    gradePass.uniforms.uSpeedRatio.value = reducedFlashing ? 0 : Math.min(1, Math.max(0, speedRatio));
    gradePass.uniforms.uGrain.value = reducedFlashing ? 0.0 : 0.016;
  };

  const dispose = () => {
    fxaaPass.dispose();
    gradePass.dispose();
  };

  return { fxaaPass, gradePass, resize, update, dispose };
}
