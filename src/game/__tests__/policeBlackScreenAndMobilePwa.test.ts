import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  extractVehicleGlbBindings,
  FIXED_LIVERY_VEHICLE_IDS,
  normalizeGlbMaterials,
} from '../render/modelRegistry';
import { resolveQualityPreset } from '../render/qualityPresets';

function readGlbJsonChunk(filePath: string): {
  materials?: Array<{
    name?: string;
    alphaMode?: string;
    pbrMetallicRoughness?: { roughnessFactor?: number };
  }>;
  accessors?: Array<{ type?: string; componentType?: number; count?: number; bufferView?: number; byteOffset?: number }>;
  bufferViews?: Array<{ buffer?: number; byteOffset?: number; byteLength?: number; byteStride?: number }>;
  meshes?: Array<{ primitives?: Array<{ attributes?: Record<string, number> }> }>;
  binChunk: Buffer;
} {
  const buf = fs.readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  expect(magic).toBe(0x46546c67); // glTF
  let offset = 12;
  let jsonObj: Record<string, unknown> = {};
  let binChunk = Buffer.alloc(0);
  while (offset + 8 <= buf.length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const chunkData = buf.subarray(offset + 8, offset + 8 + chunkLen);
    if (chunkType === 0x4e4f534a) {
      jsonObj = JSON.parse(chunkData.toString('utf8'));
    } else if (chunkType === 0x004e4942) {
      binChunk = chunkData;
    }
    offset += 8 + chunkLen;
  }
  return { ...(jsonObj as object), binChunk };
}

describe('Police Car Blender Polish, Anti-Black-Screen Guards, Mobile Performance & PWA', () => {
  it('routes mobile Auto quality preset to fast mobile profile without desktop SSAO/SSR/DoF/TAA', () => {
    const desktopHigh = resolveQualityPreset('auto', false, 8, undefined, false);
    expect(desktopHigh.id).toBe('high');

    const mobileAuto = resolveQualityPreset('auto', false, 8, undefined, true);
    expect(mobileAuto.shadowsEnabled).toBe(false);
    expect(mobileAuto.ssaoEnabled).toBe(false);
    expect(mobileAuto.ssrEnabled).toBe(false);
    expect(mobileAuto.volumetricFogEnabled).toBe(false);
    expect(mobileAuto.taaEnabled).toBe(false);
    expect(mobileAuto.dofEnabled).toBe(false);
    expect(mobileAuto.pixelRatioCap).toBeLessThanOrEqual(1.25);
    expect(mobileAuto.chunkLoadRadius).toBe(1);
    expect(mobileAuto.maxAmbientPedestrians).toBeLessThanOrEqual(32);
    expect(mobileAuto.maxAmbientTraffic).toBeLessThanOrEqual(20);
  });

  it('protects police cruiser & harley liveries, removes degenerate normals, and polishes car PBR', () => {
    expect(FIXED_LIVERY_VEHICLE_IDS.has('veh_police_cruiser')).toBe(true);
    expect(FIXED_LIVERY_VEHICLE_IDS.has('veh_police_harley')).toBe(true);

    const vehicleRoot = new THREE.Group();
    const suspensionTarget = new THREE.Group();
    vehicleRoot.add(suspensionTarget);

    const car = new THREE.Group();
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const nrm = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0]); // degenerate zero normals!
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));

    const bodyMat = new THREE.MeshStandardMaterial({
      name: 'police_car_paint',
      roughness: 0.0,
      metalness: 1.0,
      color: 0xffffff,
    });
    const interiorMat = new THREE.MeshStandardMaterial({
      name: 'interior',
      roughness: 0.0,
      transparent: true,
    });
    const sirenRedMat = new THREE.MeshStandardMaterial({
      name: 'siren_red',
      transparent: true,
      roughness: 0.0,
    });

    const body = new THREE.Mesh(geo, bodyMat);
    body.name = 'chassis_body';
    const interior = new THREE.Mesh(geo.clone(), interiorMat);
    interior.name = 'interior';
    const siren = new THREE.Mesh(geo.clone(), sirenRedMat);
    siren.name = 'siren_red';
    car.add(body, interior, siren);

    normalizeGlbMaterials(car, false);
    const bindings = extractVehicleGlbBindings(car, suspensionTarget, vehicleRoot);

    // Degenerate zero normals reconstructed to valid unit normals (never NaN in WebGL2)
    const fixedNrm = body.geometry.getAttribute('normal') as THREE.BufferAttribute;
    expect(Math.hypot(fixedNrm.getX(0), fixedNrm.getY(0), fixedNrm.getZ(0))).toBeGreaterThan(0.95);

    // Interior made matte & opaque, sirens crisp & opaque, clearcoat added on body paint
    expect(bindings.chassisMats[0].color.getHex()).toBe(0xffffff);
    expect(bindings.chassisMats[0].clearcoat).toBeGreaterThan(0.5);
    expect(interiorMat.transparent).toBe(false);
    expect(interiorMat.roughness).toBeGreaterThanOrEqual(0.5);
    expect(bindings.sirenRedMats[0]).toBeTruthy();
    expect(bindings.sirenRedMats[0].transparent).toBe(false);
    expect(bindings.sirenRedMats[0].roughness).toBeGreaterThanOrEqual(0.10);
  });

  it('guarantees zero degenerate normals and safe roughness >= 0.08 across police and custom GLBs', () => {
    const modelsRoot = path.resolve(__dirname, '../../../public/models/custom');
    const criticalGlbs = [
      'veh_police_cruiser_lod0.glb',
      'veh_police_cruiser_lod1.glb',
      'veh_police_harley_lod0.glb',
      'veh_police_harley_lod1.glb',
      'veh_city_car_1_lod0.glb',
      'veh_alfa_stradale_lod0.glb',
    ];

    for (const file of criticalGlbs) {
      const fullPath = path.join(modelsRoot, file);
      expect(fs.existsSync(fullPath)).toBe(true);
      const glb = readGlbJsonChunk(fullPath);

      for (const mat of glb.materials ?? []) {
        const rough = mat.pbrMetallicRoughness?.roughnessFactor;
        if (typeof rough === 'number') {
          expect(rough).toBeGreaterThanOrEqual(0.08);
        }
        const mname = (mat.name ?? '').toLowerCase();
        if (mname === 'interior' || mname === 'roof_light_bar' || mname === 'seat' || mname === 'frame') {
          expect(mat.alphaMode ?? 'OPAQUE').not.toBe('BLEND');
        }
      }

      // Check zero/NaN normals in every primitive
      for (const mesh of glb.meshes ?? []) {
        for (const prim of mesh.primitives ?? []) {
          const nIdx = prim.attributes?.NORMAL;
          if (typeof nIdx !== 'number') continue;
          const acc = glb.accessors?.[nIdx];
          if (!acc || acc.type !== 'VEC3' || acc.componentType !== 5126 || typeof acc.bufferView !== 'number') continue;
          const bv = glb.bufferViews?.[acc.bufferView];
          if (!bv) continue;
          const stride = bv.byteStride && bv.byteStride >= 12 ? bv.byteStride : 12;
          const baseOff = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
          const count = acc.count ?? 0;
          for (let i = 0; i < count; i++) {
            const p = baseOff + i * stride;
            const nx = glb.binChunk.readFloatLE(p);
            const ny = glb.binChunk.readFloatLE(p + 4);
            const nz = glb.binChunk.readFloatLE(p + 8);
            const len = Math.hypot(nx, ny, nz);
            expect(Number.isFinite(len)).toBe(true);
            expect(len).toBeGreaterThan(0.5);
          }
        }
      }
    }
  });

  it('includes WebGL2 NaN/Inf sanitization guards in all fullscreen post-processing shaders', () => {
    const renderDir = path.resolve(__dirname, '../render');
    const stage2Src = fs.readFileSync(path.join(renderDir, 'stage2PostFx.ts'), 'utf8');
    const stage3Src = fs.readFileSync(path.join(renderDir, 'stage3AtmospherePostFx.ts'), 'utf8');
    const stage5Src = fs.readFileSync(path.join(renderDir, 'stage5FilmicPostFx.ts'), 'utf8');
    const modernPostFxSrc = fs.readFileSync(path.join(renderDir, 'modernPostFx.ts'), 'utf8');
    const threeRendererSrc = fs.readFileSync(path.join(renderDir, 'threeRenderer.ts'), 'utf8');

    expect(stage2Src).toContain('isnan');
    expect(stage2Src).toContain('crossLen < 1e-6');
    expect(stage3Src).toContain('isnan');
    expect(stage5Src).toContain('isnan');
    expect(stage5Src).toContain('isinf');
    expect(threeRendererSrc).toContain('any(isnan(c.rgb)) || any(isinf(c.rgb))');
    expect(modernPostFxSrc).toContain('isnan');
  });

  it('includes valid PNG/ICO/SVG PWA icons for Desktop and Android installation', () => {
    const pub = path.resolve(__dirname, '../../../public');
    const checks: Array<{ file: string; sig: Buffer }> = [
      { file: 'pwa-192x192.png', sig: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
      { file: 'pwa-512x512.png', sig: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
      { file: 'pwa-maskable-512x512.png', sig: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
      { file: 'apple-touch-icon.png', sig: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
      { file: 'favicon.ico', sig: Buffer.from([0x00, 0x00, 0x01, 0x00]) },
    ];
    for (const c of checks) {
      const p = path.join(pub, c.file);
      expect(fs.existsSync(p)).toBe(true);
      const data = fs.readFileSync(p);
      expect(data.length).toBeGreaterThan(200);
      expect(data.subarray(0, 4).equals(c.sig)).toBe(true);
    }
    expect(fs.existsSync(path.join(pub, 'icon.svg'))).toBe(true);
  });
});
