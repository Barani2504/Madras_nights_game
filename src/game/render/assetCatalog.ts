import type { CharacterSpriteVariant } from '../assets/palette';
import type { ModelCategory, ModelManifest } from './modelRegistry';
import type { MadrasVehicleArchetype } from './threeModels';

/**
 * assetCatalog.ts — Stage 2 Canonical 1987 Madras GLB Asset Contract & Drop-In Registry
 *
 * Single source of truth shared between:
 *  - Runtime `ModelRegistry` & `ThreeRenderer` (canonical ID resolution + async hot-swap)
 *  - `/public/models/manifest.json` (drop-in GLB manifest)
 *  - `tools/blender/build_assets.py` (headless Blender 4.x exporter)
 *
 * Guarantees 100% ID/URL parity across runtime, manifest, and Blender exporter while keeping
 * the game 100% offline-functional via deterministic procedural fallbacks when GLBs are absent.
 */

export interface AssetContractSpec {
  readonly id: string;
  readonly label: string;
  readonly category: ModelCategory;
  readonly lod0Url: string;
  readonly lod1Url: string;
  readonly lod2Url: string;
  readonly scale: number;
  readonly lodDistances: readonly [number, number, number];
  readonly targetTriangles: {
    readonly lod0: number;
    readonly lod1: number;
    readonly lod2: number;
  };
  /** Real-world metric bounding dimensions (metres, Y-up, +Z forward, ground-pivoted). */
  readonly dimensionsMeters: {
    readonly width: number;
    readonly height: number;
    readonly length: number;
  };
  /** Node name prefixes/tokens expected by ModelRegistry auto-binding. */
  readonly requiredNodes: readonly string[];
}

export interface ManifestValidationReport {
  readonly valid: boolean;
  readonly totalCatalogAssets: number;
  readonly matchedAssets: number;
  readonly availableAssets: number;
  readonly missingIds: string[];
  readonly urlMismatches: string[];
  readonly extraIds: string[];
}

export interface GlbNodeContractReport {
  readonly assetId: string;
  readonly valid: boolean;
  readonly matchedTokens: string[];
  readonly missingTokens: string[];
}

const CHAR_NODES = ['hips', 'head', 'hand_r'] as const;
const CAR_4W_NODES = ['body', 'glass', 'headlight', 'brakelight', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'] as const;
const AUTO_3W_NODES = ['body', 'headlight', 'brakelight', 'wheel_fl', 'wheel_rl', 'wheel_rr'] as const;
const BIKE_2W_NODES = ['body', 'headlight', 'brakelight', 'wheel_fl', 'wheel_rl'] as const;
const BOAT_NODES = ['body', 'glass'] as const;
const DOME_NODES = ['dome_drum', 'dome_cupola', 'dome_finial'] as const;

function makeContract(
  id: string,
  label: string,
  category: ModelCategory,
  lodDistances: [number, number, number],
  targetTriangles: { lod0: number; lod1: number; lod2: number },
  dimensionsMeters: { width: number; height: number; length: number },
  requiredNodes: readonly string[]
): AssetContractSpec {
  return {
    id,
    label,
    category,
    lod0Url: `/models/${id}_lod0.glb`,
    lod1Url: `/models/${id}_lod1.glb`,
    lod2Url: `/models/${id}_lod2.glb`,
    scale: 13.5,
    lodDistances,
    targetTriangles,
    dimensionsMeters,
    requiredNodes,
  };
}

/** Complete 16-asset canonical catalog for 1987 Madras Marina Nights. */
export const MADRAS_ASSET_CATALOG: readonly AssetContractSpec[] = [
  // --- 3 Characters ---
  makeContract(
    'char_kai',
    'Kai (Protagonist)',
    'character',
    [0, 320, 680],
    { lod0: 2500, lod1: 1200, lod2: 500 },
    { width: 0.56, height: 1.78, length: 0.38 },
    CHAR_NODES
  ),
  makeContract(
    'char_madras_citizen',
    '1987 Madras Citizen',
    'character',
    [0, 280, 620],
    { lod0: 2500, lod1: 1200, lod2: 500 },
    { width: 0.54, height: 1.72, length: 0.36 },
    CHAR_NODES
  ),
  makeContract(
    'char_tn_police',
    'Tamil Nadu Police Constable',
    'character',
    [0, 300, 650],
    { lod0: 2500, lod1: 1200, lod2: 500 },
    { width: 0.56, height: 1.78, length: 0.38 },
    CHAR_NODES
  ),

  // --- 12 Vehicles ---
  makeContract(
    'vehicle_ambassador',
    'Hindustan Ambassador Mark 4',
    'vehicle',
    [0, 380, 820],
    { lod0: 12000, lod1: 5000, lod2: 1800 },
    { width: 1.68, height: 1.6, length: 4.32 },
    CAR_4W_NODES
  ),
  makeContract(
    'vehicle_padmini',
    'Premier Padmini Taxi / Sedan',
    'vehicle',
    [0, 380, 820],
    { lod0: 12000, lod1: 5000, lod2: 1800 },
    { width: 1.48, height: 1.47, length: 3.94 },
    CAR_4W_NODES
  ),
  makeContract(
    'vehicle_maruti800',
    'Maruti 800 SS80 Hatchback',
    'vehicle',
    [0, 380, 820],
    { lod0: 11000, lod1: 4600, lod2: 1600 },
    { width: 1.41, height: 1.41, length: 3.33 },
    CAR_4W_NODES
  ),
  makeContract(
    'vehicle_bajaj_auto',
    'Bajaj RE Auto-Rickshaw',
    'vehicle',
    [0, 350, 760],
    { lod0: 10000, lod1: 4500, lod2: 1600 },
    { width: 1.3, height: 1.71, length: 2.63 },
    AUTO_3W_NODES
  ),
  makeContract(
    'vehicle_chetak_scooter',
    'Bajaj Chetak Scooter',
    'vehicle',
    [0, 320, 700],
    { lod0: 9000, lod1: 4000, lod2: 1500 },
    { width: 0.72, height: 1.12, length: 1.82 },
    BIKE_2W_NODES
  ),
  makeContract(
    'vehicle_enfield_bullet',
    'Royal Enfield Bullet 350',
    'vehicle',
    [0, 320, 700],
    { lod0: 9500, lod1: 4200, lod2: 1500 },
    { width: 0.78, height: 1.16, length: 2.12 },
    BIKE_2W_NODES
  ),
  makeContract(
    'vehicle_contessa',
    'Hindustan Contessa Classic',
    'vehicle',
    [0, 400, 860],
    { lod0: 12000, lod1: 5000, lod2: 1800 },
    { width: 1.7, height: 1.42, length: 4.55 },
    CAR_4W_NODES
  ),
  makeContract(
    'vehicle_police_jeep',
    'Mahindra CJ-500D TN Police Jeep',
    'vehicle',
    [0, 380, 820],
    { lod0: 12000, lod1: 5000, lod2: 1800 },
    { width: 1.66, height: 1.88, length: 3.85 },
    CAR_4W_NODES
  ),
  makeContract(
    'vehicle_mtc_bus',
    'Pallavan / MTC City Bus',
    'vehicle',
    [0, 460, 980],
    { lod0: 12000, lod1: 5000, lod2: 1800 },
    { width: 2.48, height: 3.12, length: 9.6 },
    CAR_4W_NODES
  ),
  makeContract(
    'vehicle_tata_lorry',
    'Tata 1210SE Coastal Lorry',
    'vehicle',
    [0, 440, 940],
    { lod0: 12000, lod1: 5000, lod2: 1800 },
    { width: 2.38, height: 2.95, length: 7.4 },
    CAR_4W_NODES
  ),
  makeContract(
    'vehicle_swat_van',
    'TN Armed Reserve Armoured Van',
    'vehicle',
    [0, 420, 900],
    { lod0: 12000, lod1: 5000, lod2: 1800 },
    { width: 2.18, height: 2.45, length: 5.8 },
    CAR_4W_NODES
  ),
  makeContract(
    'vehicle_speedboat',
    'Bay of Bengal Smuggler Speedboat',
    'vehicle',
    [0, 460, 980],
    { lod0: 10000, lod1: 4200, lod2: 1500 },
    { width: 2.1, height: 1.25, length: 5.9 },
    BOAT_NODES
  ),

  // --- 1 Modular Heritage Landmark Kit ---
  makeContract(
    'landmark_indo_saracenic_dome',
    'Indo-Saracenic Ribbed Dome Crown',
    'landmark',
    [0, 650, 1400],
    { lod0: 3600, lod1: 1600, lod2: 650 },
    { width: 6.0, height: 6.6, length: 6.0 },
    DOME_NODES
  ),
];

export const MADRAS_ASSET_BY_ID: Readonly<Record<string, AssetContractSpec>> = Object.fromEntries(
  MADRAS_ASSET_CATALOG.map((spec) => [spec.id, spec])
);

/** Backward-compatible aliases (e.g. Phase 11 legacy `_1987` IDs -> canonical manifest IDs). */
const ASSET_ID_ALIASES: Readonly<Record<string, string>> = {
  vehicle_ambassador_1987: 'vehicle_ambassador',
  vehicle_padmini_1987: 'vehicle_padmini',
  vehicle_maruti800_1987: 'vehicle_maruti800',
  vehicle_bajaj_auto_1987: 'vehicle_bajaj_auto',
  vehicle_chetak_scooter_1987: 'vehicle_chetak_scooter',
  vehicle_enfield_bullet_1987: 'vehicle_enfield_bullet',
  vehicle_contessa_1987: 'vehicle_contessa',
  vehicle_police_jeep_1987: 'vehicle_police_jeep',
  vehicle_mtc_bus_1987: 'vehicle_mtc_bus',
  vehicle_tata_lorry_1987: 'vehicle_tata_lorry',
  vehicle_swat_van_1987: 'vehicle_swat_van',
  vehicle_speedboat_1987: 'vehicle_speedboat',
};

/** Normalizes any legacy alias or canonical ID to its canonical manifest key. */
export function normalizeAssetId(rawId: string): string {
  return ASSET_ID_ALIASES[rawId] ?? rawId;
}

/** Maps any 1987 Madras vehicle archetype to its canonical `manifest.json` GLB asset ID. */
export function resolveVehicleAssetId(archetype: MadrasVehicleArchetype): string {
  switch (archetype) {
    case 'ambassador':
      return 'vehicle_ambassador';
    case 'padmini':
      return 'vehicle_padmini';
    case 'maruti800':
      return 'vehicle_maruti800';
    case 'auto_rickshaw':
      return 'vehicle_bajaj_auto';
    case 'chetak_scooter':
      return 'vehicle_chetak_scooter';
    case 'enfield_bullet':
      return 'vehicle_enfield_bullet';
    case 'contessa':
      return 'vehicle_contessa';
    case 'police_jeep':
      return 'vehicle_police_jeep';
    case 'mtc_bus':
      return 'vehicle_mtc_bus';
    case 'tata_lorry':
      return 'vehicle_tata_lorry';
    case 'swat_van':
      return 'vehicle_swat_van';
    case 'speedboat':
      return 'vehicle_speedboat';
  }
}

/** Maps any character sprite variant to its canonical `manifest.json` GLB asset ID. */
export function resolveCharacterAssetId(variant: CharacterSpriteVariant): string {
  if (variant.startsWith('kai')) return 'char_kai';
  if (variant === 'police') return 'char_tn_police';
  return 'char_madras_citizen';
}

/**
 * Validates `/public/models/manifest.json` against the canonical 16-asset catalog so runtime
 * lookup keys, manifest URLs, and Blender exports never drift out of sync.
 */
export function validateManifestAgainstCatalog(
  manifest: ModelManifest
): ManifestValidationReport {
  const missingIds: string[] = [];
  const urlMismatches: string[] = [];
  let matchedAssets = 0;
  let availableAssets = 0;

  for (let i = 0; i < MADRAS_ASSET_CATALOG.length; i++) {
    const spec = MADRAS_ASSET_CATALOG[i];
    const entry = manifest.assets[spec.id];
    if (!entry) {
      missingIds.push(spec.id);
      continue;
    }
    matchedAssets++;
    if (entry.available === true) availableAssets++;

    if (
      entry.url !== spec.lod0Url ||
      entry.lod1Url !== spec.lod1Url ||
      entry.lod2Url !== spec.lod2Url
    ) {
      urlMismatches.push(spec.id);
    }
  }

  const extraIds: string[] = [];
  for (const id of Object.keys(manifest.assets)) {
    if (!MADRAS_ASSET_BY_ID[id]) {
      extraIds.push(id);
    }
  }

  return {
    valid: missingIds.length === 0 && urlMismatches.length === 0,
    totalCatalogAssets: MADRAS_ASSET_CATALOG.length,
    matchedAssets,
    availableAssets,
    missingIds,
    urlMismatches,
    extraIds,
  };
}

/**
 * Checks whether a GLB's exported node names satisfy the canonical rig-binding contract
 * (wheels, lights, glass, skeleton bones, or dome sub-meshes).
 */
export function validateGlbNodeContract(
  assetId: string,
  nodeNames: readonly string[]
): GlbNodeContractReport {
  const canonicalId = normalizeAssetId(assetId);
  const spec = MADRAS_ASSET_BY_ID[canonicalId];
  if (!spec) {
    return {
      assetId: canonicalId,
      valid: false,
      matchedTokens: [],
      missingTokens: ['unknown_asset_id'],
    };
  }

  const lowered = nodeNames.map((n) => n.toLowerCase());
  const matchedTokens: string[] = [];
  const missingTokens: string[] = [];

  for (let i = 0; i < spec.requiredNodes.length; i++) {
    const token = spec.requiredNodes[i];
    const found = lowered.some((name) => name.includes(token));
    if (found) {
      matchedTokens.push(token);
    } else {
      missingTokens.push(token);
    }
  }

  return {
    assetId: canonicalId,
    valid: missingTokens.length === 0,
    matchedTokens,
    missingTokens,
  };
}

export interface ManifestContractAuditReport {
  readonly valid: boolean;
  readonly violations: string[];
  readonly checkedEntries: number;
}

const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

/**
 * Strict build/CI contract validator for `/public/models/manifest.json`:
 *  - Verifies 1 unit = 1 m (13.5 wu/m) and Y-up / +Z forward / ground-pivoted orientation.
 *  - Requires non-empty `license`, `author`, `sourceUrl`, `targetTriangles`, and `scale === 13.5`.
 *  - Requires a valid 64-character hex `sha256` checksum for any entry marked `available: true`.
 */
export function validateManifestLicenseAndContract(
  manifest: ModelManifest
): ManifestContractAuditReport {
  const violations: string[] = [];

  if (manifest.unitsPerMeter !== 13.5) {
    violations.push(`unitsPerMeter must be 13.5, got ${String(manifest.unitsPerMeter)}`);
  }
  const orient = (manifest.orientation ?? '').toLowerCase();
  if (!orient.includes('y-up') || !orient.includes('+z') || !orient.includes('ground')) {
    violations.push(`orientation must declare Y-up, +Z forward, ground-pivoted (got "${manifest.orientation ?? ''}")`);
  }

  const entries = Object.values(manifest.assets);
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e.license || e.license.trim().length < 2) {
      violations.push(`${e.id}: missing license metadata`);
    }
    if (!e.author || e.author.trim().length < 2) {
      violations.push(`${e.id}: missing author metadata`);
    }
    if (!e.sourceUrl || e.sourceUrl.trim().length < 4) {
      violations.push(`${e.id}: missing sourceUrl metadata`);
    }
    if (e.scale !== 13.5) {
      violations.push(`${e.id}: scale must be 13.5 (1 unit = 1 m), got ${String(e.scale)}`);
    }
    if (!e.targetTriangles || e.targetTriangles.lod0 <= 0) {
      violations.push(`${e.id}: missing targetTriangles budget`);
    }
    if (e.available === true) {
      if (!e.sha256 || !SHA256_HEX_RE.test(e.sha256)) {
        violations.push(`${e.id}: available:true requires valid 64-char hex sha256 checksum`);
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    checkedEntries: entries.length,
  };
}

