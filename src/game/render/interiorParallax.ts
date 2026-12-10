import * as THREE from 'three';

/**
 * interiorParallax.ts — Stage 4 3D Window Interior Parallax & Wet Road Micro-Detail
 *
 * Non-destructively chains onto `material.onBeforeCompile` (applied BEFORE
 * `CsmShadowRig.setupObjectMaterials` so cascaded shadows stay 100% intact).
 *
 * 1. `patchFacadeInteriorParallax`:
 *    Replaces flat 2D glowing facade rectangles with true perspective-shifted 3D virtual
 *    rooms (ceiling fluorescent tube bar, back wall poster/shelf silhouette, side walls,
 *    and dark Madras oxide floor) aligned pixel-for-pixel with the 4x4 facade window grid,
 *    plus exterior glass Fresnel reflections and street-level monsoon plaster grime.
 *    Zero extra geometry, zero extra draw calls, zero extra textures.
 *
 * 2. `patchRoadMicroDetail`:
 *    Adds procedural wet asphalt puddle smoothness islands & animated monsoon raindrop
 *    micro-ripples to `roadMatH` / `roadMatV` so wet streets shimmer realistically under
 *    streetlamps and car headlights.
 */

export interface Stage4SurfaceUniforms {
  /** x: parallaxStrength (0..1), y: roomDepth, z: roomGlow, w: glassReflect */
  uParParams: { value: THREE.Vector4 };
  /** Street-level monsoon wall damp/grime darkening [0..0.45]. */
  uParGrime: { value: number };
  /** x: rainRippleStrength (0..1), y: puddleContrast (0..1), z: worldTime */
  uMicroRoad: { value: THREE.Vector3 };
}

export function createStage4SurfaceUniforms(): Stage4SurfaceUniforms {
  return {
    uParParams: { value: new THREE.Vector4(0, 1.15, 0.4, 0.3) },
    uParGrime: { value: 0 },
    uMicroRoad: { value: new THREE.Vector3(0, 0, 0) },
  };
}

export function patchFacadeInteriorParallax(
  material: THREE.MeshStandardMaterial,
  uniforms: Stage4SurfaceUniforms
): void {
  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey?.bind(material);

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return `${base}|marina_interior_parallax_v1`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile(shader, renderer);
    }

    shader.uniforms.uParParams = uniforms.uParParams;
    shader.uniforms.uParGrime = uniforms.uParGrime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vParWorldPos;
         varying vec3 vParWorldNormal;
         varying vec2 vParUv;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vParWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vParWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
         vParUv = uv;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec4 uParParams;
         uniform float uParGrime;
         varying vec3 vParWorldPos;
         varying vec3 vParWorldNormal;
         varying vec2 vParUv;

         float marinaRoomHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         if (uParGrime > 0.001) {
           // Monsoon dampness & street splash weathering along lower building facade
           float wallGrime = (1.0 - smoothstep(21.0, 38.0, vParWorldPos.y)) * uParGrime;
           float streakNoise = 0.72 + 0.28 * sin(vParWorldPos.x * 0.22 + vParWorldPos.z * 0.19);
           diffuseColor.rgb *= (1.0 - wallGrime * streakNoise);
         }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         if (uParParams.x > 0.01 && abs(vParWorldNormal.y) < 0.5) {
           // Align with the 4x4 window grid painted in createRealisticFacadePbr
           vec2 gridUv = vParUv * 4.0;
           vec2 cellUv = fract(gridUv);
           vec2 cellId = floor(gridUv) + floor(vParWorldPos.xz * 0.012);

           // Window opening bounds inside each 128x128 cell (matches wx=22..106, wy=28..108 flipped Y)
           vec2 paneMin = vec2(0.175, 0.16);
           vec2 paneMax = vec2(0.825, 0.775);
           vec2 paneUv = (cellUv - paneMin) / (paneMax - paneMin);
           bool inPane = paneUv.x > 0.01 && paneUv.x < 0.99 && paneUv.y > 0.01 && paneUv.y < 0.99;

           // Preserve window cross mullions cleanly
           bool isMullion = abs(paneUv.x - 0.5) < 0.032 || abs(paneUv.y - 0.48) < 0.038;

           if (inPane && !isMullion) {
             vec3 nW = normalize(vParWorldNormal);
             vec3 tW = abs(nW.x) > 0.5 ? vec3(0.0, 0.0, -sign(nW.x)) : vec3(sign(nW.z), 0.0, 0.0);
             vec3 bW = vec3(0.0, 1.0, 0.0);

             vec3 viewToCam = normalize(cameraPosition - vParWorldPos);
             vec3 viewIntoRoom = -viewToCam;
             vec3 rd = vec3(
               dot(viewIntoRoom, tW),
               dot(viewIntoRoom, bW),
               min(-0.08, dot(viewIntoRoom, nW))
             );
             vec3 ro = vec3(paneUv * 2.0 - 1.0, 0.0);
             float roomDepth = max(0.65, uParParams.y);

             // Ray-box intersection against left/right walls, floor/ceiling, and back wall
             vec3 invRd = 1.0 / (sign(rd) * max(abs(rd), vec3(0.0005)));
             float tx = ((rd.x >= 0.0 ? 1.0 : -1.0) - ro.x) * invRd.x;
             float ty = ((rd.y >= 0.0 ? 1.0 : -1.0) - ro.y) * invRd.y;
             float tz = (-roomDepth - ro.z) * invRd.z;
             float tHit = min(min(tx, ty), tz);
             vec3 hitP = ro + rd * tHit;

             // Depth AO darkening deeper inside the room
             float depthRatio = clamp(-hitP.z / roomDepth, 0.0, 1.0);
             float roomSeed = marinaRoomHash(cellId);
             float warmMix = step(0.32, roomSeed);

             // 1987 Madras interior palette: warm tungsten bulb vs. cool fluorescent tube light
             vec3 lightTint = mix(vec3(0.62, 0.88, 1.0), vec3(1.0, 0.76, 0.44), warmMix);
             vec3 wallTint = mix(vec3(0.46, 0.54, 0.58), vec3(0.62, 0.52, 0.42), warmMix);
             vec3 roomCol = wallTint;

             if (tz <= tx && tz <= ty) {
               // Back wall: vertical lamp-wash gradient + framed wall poster / cupboard silhouette
               float wallWash = 0.58 + 0.42 * smoothstep(-0.85, 0.85, hitP.y);
               float shelfMask = step(abs(hitP.x - (roomSeed - 0.5) * 0.7), 0.32)
                               * step(-0.35, hitP.y) * step(hitP.y, 0.35);
               roomCol = wallTint * wallWash * mix(1.0, 0.52, shelfMask);
             } else if (ty <= tx) {
               if (hitP.y > 0.0) {
                 // Ceiling with glowing center tube-light fixture
                 float tubeBar = smoothstep(0.34, 0.06, abs(hitP.x))
                               * smoothstep(0.48, 0.1, abs(depthRatio - 0.48));
                 roomCol = mix(wallTint * 0.82, lightTint * 2.1, tubeBar);
               } else {
                 // Dark Madras oxide / mosaic floor
                 roomCol = wallTint * 0.28 * (1.15 - depthRatio * 0.45);
               }
             } else {
               // Left / right side walls give unmistakable 3D perspective parallax while driving
               float sideGrad = 0.48 + 0.42 * (1.0 - depthRatio) + 0.18 * hitP.y;
               roomCol = wallTint * sideGrad * 0.82;
             }

             // Respect whether this window is lit in the emissive map
             float baseLit = dot(totalEmissiveRadiance, vec3(0.299, 0.587, 0.114));
             float isLitRoom = smoothstep(0.04, 0.22, baseLit);

             // Lit rooms project warm 3D interior radiance; unlit rooms show subtle deep interior shade
             vec3 litInterior = roomCol * lightTint * (0.65 + uParParams.z * 0.95);
             vec3 darkInterior = roomCol * vec3(0.08, 0.12, 0.17);
             vec3 interiorFinal = mix(darkInterior, litInterior, isLitRoom);

             // Exterior window glass Fresnel sheen catching Madras coastal sky / neon
             float fresnel = pow(1.0 - max(0.0, dot(viewToCam, nW)), 3.0) * uParParams.w;
             vec3 glassSpec = vec3(0.34, 0.48, 0.62) * fresnel;

             totalEmissiveRadiance = mix(
               totalEmissiveRadiance,
               interiorFinal + glassSpec,
               uParParams.x * 0.92
             );
             diffuseColor.rgb = mix(diffuseColor.rgb, interiorFinal * 0.45 + glassSpec, uParParams.x * 0.72);
           }
         }`
      );
  };

  material.needsUpdate = true;
}

export function patchRoadMicroDetail(
  material: THREE.MeshPhysicalMaterial,
  uniforms: Stage4SurfaceUniforms
): void {
  const prevCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey?.bind(material);

  material.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return `${base}|marina_road_micro_v1`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile(shader, renderer);
    }

    shader.uniforms.uMicroRoad = uniforms.uMicroRoad;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vMicroRoadPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vMicroRoadPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uMicroRoad;
         varying vec3 vMicroRoadPos;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         if (uMicroRoad.y > 0.01) {
           // World-space macro/micro puddle islands so puddles break up tiling seamlessly
           float p1 = sin(vMicroRoadPos.x * 0.029 + sin(vMicroRoadPos.z * 0.023) * 1.4);
           float p2 = cos(vMicroRoadPos.z * 0.037 - cos(vMicroRoadPos.x * 0.019) * 1.3);
           float puddle = smoothstep(0.22, 0.78, (p1 * p2) * 0.5 + 0.5);
           roughnessFactor = mix(roughnessFactor, 0.06, puddle * uMicroRoad.y * 0.85);
         }`
      )
      .replace(
        '#include <dithering_fragment>',
        `if (uMicroRoad.x > 0.01) {
           // Subtle animated concentric raindrop micro-glint inside wet road puddles
           vec2 rpCell = floor(vMicroRoadPos.xz * 0.14);
           vec2 rpLocal = fract(vMicroRoadPos.xz * 0.14) - 0.5;
           float rpSeed = fract(sin(dot(rpCell, vec2(41.7, 289.3))) * 43758.5453);
           float rpCycle = fract(uMicroRoad.z * 1.35 + rpSeed);
           float rpDist = length(rpLocal);
           float rpRing = smoothstep(0.06, 0.0, abs(rpDist - rpCycle * 0.44)) * (1.0 - rpCycle);
           gl_FragColor.rgb += vec3(0.24, 0.32, 0.40) * rpRing * uMicroRoad.x * 0.28;
         }
         #include <dithering_fragment>`
      );
  };

  material.needsUpdate = true;
}
