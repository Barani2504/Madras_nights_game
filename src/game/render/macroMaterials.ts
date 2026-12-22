import * as THREE from 'three';

/**
 * macroMaterials.ts — Reusable PBR Material Palette for Realistic Macro Chennai
 *
 * Centralizes physically plausible `MeshPhysicalMaterial` definitions across the
 * Greater Chennai macro city so draw calls, reflections, and wet-monsoon clearcoat
 * responses stay consistent without duplicating materials per building or road.
 */

export interface MacroMaterialPalette {
  asphalt_wet: THREE.MeshPhysicalMaterial;
  asphalt_dry: THREE.MeshPhysicalMaterial;
  concrete_road: THREE.MeshPhysicalMaterial;
  paving_stones: THREE.MeshPhysicalMaterial;
  unpaved_dirt: THREE.MeshPhysicalMaterial;
  storm_drain_concrete: THREE.MeshPhysicalMaterial;
  concrete_sidewalk: THREE.MeshPhysicalMaterial;
  curb_granite: THREE.MeshPhysicalMaterial;
  sand_beach: THREE.MeshPhysicalMaterial;
  grass_inland: THREE.MeshPhysicalMaterial;
  soil_riverbank: THREE.MeshPhysicalMaterial;
  water_ocean: THREE.MeshPhysicalMaterial;
  water_river: THREE.MeshPhysicalMaterial;
  water_lake: THREE.MeshPhysicalMaterial;
  metal_corrugated: THREE.MeshPhysicalMaterial;
  plaster_cream: THREE.MeshPhysicalMaterial;
  plaster_terracotta: THREE.MeshPhysicalMaterial;
  plaster_mint: THREE.MeshPhysicalMaterial;
  plaster_ochre: THREE.MeshPhysicalMaterial;
  plaster_white: THREE.MeshPhysicalMaterial;
  glass_office: THREE.MeshPhysicalMaterial;
  sandstone_temple: THREE.MeshPhysicalMaterial;
  wood_teak: THREE.MeshPhysicalMaterial;
  terracotta_roof: THREE.MeshPhysicalMaterial;
  thatch_slum: THREE.MeshPhysicalMaterial;
  tarpaulin_blue: THREE.MeshPhysicalMaterial;
  signboard_metal: THREE.MeshPhysicalMaterial;
  neon_pink: THREE.MeshPhysicalMaterial;
  neon_cyan: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

export function createMacroMaterialPalette(): MacroMaterialPalette {
  const all: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => {
    all.push(m);
    return m;
  };

  const asphalt_wet = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x262a31,
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.55,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.85,
      side: THREE.DoubleSide,
    })
  );

  const asphalt_dry = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x323740,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.4,
      side: THREE.DoubleSide,
    })
  );

  const concrete_road = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x8b9094,
      roughness: 0.88,
      metalness: 0.03,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const paving_stones = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x9c8f7d,
      roughness: 0.86,
      metalness: 0.04,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const unpaved_dirt = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x6f553c,
      roughness: 0.96,
      metalness: 0.01,
      clearcoat: 0.14, // subtle rainwater puddles
      clearcoatRoughness: 0.32,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const storm_drain_concrete = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x3f4347,
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );

  const concrete_sidewalk = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x9aa09a,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );

  const curb_granite = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x6f7477,
      roughness: 0.78,
      metalness: 0.05,
    })
  );

  const sand_beach = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xcab082,
      roughness: 0.96,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );

  const grass_inland = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x36643d,
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );

  const soil_riverbank = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x5c4f41,
      roughness: 0.96,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );

  const water_ocean = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b4c68,
      roughness: 0.14,
      metalness: 0.22,
      clearcoat: 0.8,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.25,
    })
  );

  const water_river = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x265963,
      roughness: 0.18,
      metalness: 0.18,
      clearcoat: 0.7,
      clearcoatRoughness: 0.12,
    })
  );

  const water_lake = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x196882,
      roughness: 0.16,
      metalness: 0.2,
      clearcoat: 0.75,
      clearcoatRoughness: 0.1,
    })
  );

  const metal_corrugated = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x6f777d,
      roughness: 0.56,
      metalness: 0.68,
    })
  );

  const plaster_cream = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9ccb8,
      roughness: 0.88,
      metalness: 0.02,
    })
  );

  const plaster_terracotta = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xc27756,
      roughness: 0.86,
      metalness: 0.02,
    })
  );

  const plaster_mint = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xb2c8c1,
      roughness: 0.88,
      metalness: 0.02,
    })
  );

  const plaster_ochre = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xd4a965,
      roughness: 0.87,
      metalness: 0.02,
    })
  );

  const plaster_white = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xe3e5e1,
      roughness: 0.86,
      metalness: 0.02,
    })
  );

  const glass_office = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x476c8a,
      roughness: 0.14,
      metalness: 0.42,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.35,
    })
  );

  const sandstone_temple = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xd4b287,
      roughness: 0.82,
      metalness: 0.04,
    })
  );

  const wood_teak = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x5c3c24,
      roughness: 0.72,
      metalness: 0.04,
    })
  );

  const terracotta_roof = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xa44f38,
      roughness: 0.84,
      metalness: 0.02,
    })
  );

  const thatch_slum = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x8b7455,
      roughness: 0.98,
      metalness: 0.0,
    })
  );

  const tarpaulin_blue = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x206fb8,
      roughness: 0.48,
      metalness: 0.06,
      clearcoat: 0.35,
    })
  );

  const signboard_metal = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b4856,
      roughness: 0.46,
      metalness: 0.55,
    })
  );

  const neon_pink = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xff4da6,
      emissive: 0xff2f92,
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  const neon_cyan = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x38e8ff,
      emissive: 0x0ec6e0,
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  return {
    asphalt_wet,
    asphalt_dry,
    concrete_road,
    paving_stones,
    unpaved_dirt,
    storm_drain_concrete,
    concrete_sidewalk,
    curb_granite,
    sand_beach,
    grass_inland,
    soil_riverbank,
    water_ocean,
    water_river,
    water_lake,
    metal_corrugated,
    plaster_cream,
    plaster_terracotta,
    plaster_mint,
    plaster_ochre,
    plaster_white,
    glass_office,
    sandstone_temple,
    wood_teak,
    terracotta_roof,
    thatch_slum,
    tarpaulin_blue,
    signboard_metal,
    neon_pink,
    neon_cyan,
    dispose: () => {
      for (let i = 0; i < all.length; i++) {
        all[i].dispose();
      }
      all.length = 0;
    },
  };
}
