import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  extractVehicleGlbBindings,
  FIXED_LIVERY_VEHICLE_IDS,
  ModelRegistry,
  normalizeGlbMaterials,
} from '../render/modelRegistry';
import { ThreeModelFactory } from '../render/threeModels';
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
  }, 25000);

  it('includes WebGL2 NaN/Inf sanitization guards in all fullscreen post-processing shaders', () => {
    const renderDir = path.resolve(__dirname, '../render');
    const stage2Src = fs.readFileSync(path.join(renderDir, 'stage2PostFx.ts'), 'utf8');
    const stage3Src = fs.readFileSync(path.join(renderDir, 'stage3AtmospherePostFx.ts'), 'utf8');
    const stage5Src = fs.readFileSync(path.join(renderDir, 'stage5FilmicPostFx.ts'), 'utf8');
    const modernPostFxSrc = fs.readFileSync(path.join(renderDir, 'modernPostFx.ts'), 'utf8');
    const threeRendererSrc = fs.readFileSync(path.join(renderDir, 'threeRenderer.ts'), 'utf8');

    expect(stage2Src).toContain('isNonFinite');
    expect(stage2Src).toContain('crossLen < 1e-6');
    expect(stage3Src).toContain('isNonFinite');
    expect(stage5Src).toContain('isNonFinite');
    expect(threeRendererSrc).toContain('!(c.r >= -64000.0 && c.r <= 64000.0)');
    expect(modernPostFxSrc).toContain('!(col.r >= -64000.0 && col.r <= 64000.0)');
    // Ensure zero HLSL/ANGLE X3577-triggering isnan()/isinf() calls remain in shaders
    for (const src of [stage2Src, stage3Src, stage5Src, modernPostFxSrc, threeRendererSrc]) {
      expect(src).not.toMatch(/\b(isnan|isinf)\s*\(/);
    }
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

  it('hot-swaps police cruiser & Harley GLBs cleanly without stray procedural wheels, lightbars, floating drivers, or glowing visors', () => {
    const dummyTex = new THREE.CanvasTexture(
      Object.assign({ width: 1, height: 1 }) as unknown as HTMLCanvasElement
    );
    const factory = new ThreeModelFactory(dummyTex);
    const registry = new ModelRegistry();

    // 1. Build a mock veh_police_cruiser GLB with real siren_red/blue & 4 wheels in 1m units
    const cruiserGlb = new THREE.Group();
    const cruiserBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 1.33, 4.89),
      new THREE.MeshStandardMaterial({ name: 'body', color: 0x111824 })
    );
    cruiserBody.name = 'body_chassis';
    cruiserBody.position.y = 0.86;
    const sirenRed = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.16, 0.16),
      new THREE.MeshStandardMaterial({ name: 'roof_lights', color: 0xff2233 })
    );
    sirenRed.name = 'siren_red';
    sirenRed.position.set(0.26, 1.45, -0.17);
    const sirenBlue = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.16, 0.16),
      new THREE.MeshStandardMaterial({ name: 'roof_lights', color: 0x1e88ff })
    );
    sirenBlue.name = 'siren_blue';
    sirenBlue.position.set(-0.26, 1.45, -0.17);
    cruiserGlb.add(cruiserBody, sirenRed, sirenBlue);
    const wheelPositions: Array<[string, number, number]> = [
      ['wheel_FL', 0.72, 1.43],
      ['wheel_FR', -0.71, 1.43],
      ['wheel_RL', 0.72, -1.20],
      ['wheel_RR', -0.71, -1.20],
    ];
    for (const [name, wx, wz] of wheelPositions) {
      const w = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.62, 0.58),
        new THREE.MeshStandardMaterial({ name: 'wheel', color: 0x222222 })
      );
      w.name = name;
      w.position.set(wx, 0.315, wz);
      cruiserGlb.add(w);
    }
    cruiserGlb.scale.setScalar(13.5);
    registry.registerLoadedAsset('veh_police_cruiser', cruiserGlb, { category: 'vehicle' });

    const cruiserRig = factory.createVehicle('police_cruiser', true, 1);
    // Simulate a rotated, displaced, pitching vehicle mid-chase before GLB hot-swap completes!
    cruiserRig.group.position.set(420, 12, -310);
    cruiserRig.group.rotation.set(0.05, 1.27, -0.04);
    cruiserRig.bodyPivot.rotation.set(0.09, 0, -0.08);
    cruiserRig.bodyPivot.position.y = 2.4;

    expect(registry.applyCachedAssetToRig('veh_police_cruiser', cruiserRig)).toBe(true);

    // ZERO procedural wheel steerPivots survive on rig.group; exactly 4 GLB wheel pivots exist
    const cruiserWheelPivots = cruiserRig.group.children.filter((c) =>
      c.name.startsWith('glb_wheel_pivot_')
    );
    expect(cruiserWheelPivots.length).toBe(4);
    const strayGroupChildren = cruiserRig.group.children.filter(
      (c) =>
        c !== cruiserRig.bodyPivot &&
        c.name !== 'contact_shadow' &&
        c.name !== 'gameplay_ring' &&
        c.name !== 'boat_wake' &&
        !c.name.startsWith('glb_')
    );
    expect(strayGroupChildren.length).toBe(0);
    // All 4 GLB wheels sit symmetrically inside the car body width (~12.5 wu half-width)
    for (const wp of cruiserWheelPivots) {
      expect(Math.abs(wp.position.z)).toBeLessThan(12.0);
      expect(Math.abs(wp.position.z)).toBeGreaterThan(7.5);
    }
    expect(cruiserRig.bodyPivot.getObjectByName('siren_lightbar')).toBeUndefined();
    expect(cruiserRig.driverGroup.visible).toBe(false);
    expect(cruiserRig.headlightCones.length).toBe(2);
    expect(cruiserRig.sirenRedMat).toBeDefined();
    expect(cruiserRig.sirenBlueMat).toBeDefined();

    // 2. Build a mock veh_police_harley GLB with bundled windshield inside headlight_C & 2 wheels
    const harleyGlb = new THREE.Group();
    const harleyBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.82, 1.38, 2.32),
      new THREE.MeshStandardMaterial({ name: 'main_color', color: 0x1a2028 })
    );
    harleyBody.name = 'body_chassis';
    harleyBody.position.y = 0.70;
    const harleyBulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.09, 0.04),
      new THREE.MeshStandardMaterial({ name: 'white_glass', color: 0xffffff })
    );
    harleyBulb.name = 'headlight_C_1';
    harleyBulb.position.set(0.09, 0.87, 0.72);
    const harleyVisor = new THREE.Mesh(
      new THREE.BoxGeometry(0.41, 0.53, 0.30),
      new THREE.MeshStandardMaterial({ name: 'white_glass', color: 0xeeeeee })
    );
    harleyVisor.name = 'headlight_C_3';
    harleyVisor.position.set(0.06, 1.11, 0.52);
    const harleySiren = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.1),
      new THREE.MeshStandardMaterial({ name: 'red_glass', color: 0xff0000 })
    );
    harleySiren.name = 'siren_red';
    harleySiren.position.set(0.08, 1.04, -0.78);
    const hFrontWheel = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.58, 0.56),
      new THREE.MeshStandardMaterial({ name: 'tyre', color: 0x111111 })
    );
    hFrontWheel.name = 'wheel_FL';
    hFrontWheel.position.set(-0.055, 0.305, 0.862);
    const hRearWheel = new THREE.Mesh(
      new THREE.BoxGeometry(0.21, 0.54, 0.62),
      new THREE.MeshStandardMaterial({ name: 'tyre', color: 0x111111 })
    );
    hRearWheel.name = 'wheel_RL';
    hRearWheel.position.set(-0.09, 0.321, -0.703);
    harleyGlb.add(harleyBody, harleyBulb, harleyVisor, harleySiren, hFrontWheel, hRearWheel);
    harleyGlb.scale.setScalar(13.5);
    registry.registerLoadedAsset('veh_police_harley', harleyGlb, { category: 'vehicle' });

    const harleyRig = factory.createVehicle('police_cruiser', true, 2);
    harleyRig.group.position.set(-180, 4, 290);
    harleyRig.group.rotation.set(0, -0.85, 0);
    expect(registry.applyCachedAssetToRig('veh_police_harley', harleyRig)).toBe(true);

    // Strictly 2 motorcycle wheels (NO 4 leftover procedural car wheels!)
    const harleyWheelPivots = harleyRig.group.children.filter((c) =>
      c.name.startsWith('glb_wheel_pivot_')
    );
    expect(harleyWheelPivots.length).toBe(2);
    expect(harleyRig.wheels.length).toBe(2);
    expect(harleyRig.bodyPivot.getObjectByName('siren_lightbar')).toBeUndefined();
    expect(harleyRig.driverGroup.visible).toBe(false);
    // Single centered motorcycle headlight cone
    expect(harleyRig.headlightCones.length).toBe(1);
    expect(Math.abs(harleyRig.headlightCones[0].position.z)).toBeLessThan(1.5);
    // Bundled visor inside headlight_C becomes translucent glass, NOT blinding emissive lamp!
    const visorMesh = harleyRig.glbRoot?.getObjectByName('headlight_C_3') as THREE.Mesh;
    const bulbMesh = harleyRig.glbRoot?.getObjectByName('headlight_C_1') as THREE.Mesh;
    expect((visorMesh.material as THREE.MeshPhysicalMaterial).transparent).toBe(true);
    expect((bulbMesh.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(1.0);
    // Narrow uninflated motorcycle contact shadow compared to police cruiser even at -0.85 rad yaw
    const harleyShadow = harleyRig.group.getObjectByName('contact_shadow')!;
    const cruiserShadow = cruiserRig.group.getObjectByName('contact_shadow')!;
    expect(harleyShadow.scale.z).toBeLessThan(18);
    expect(harleyShadow.scale.z).toBeLessThan(cruiserShadow.scale.z * 0.6);

    registry.dispose();
    factory.dispose();
    dummyTex.dispose();
  });
});
