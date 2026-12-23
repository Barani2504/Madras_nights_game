import {
  CHENNAI_REGIONS,
  HOME_REGION_ID,
  REGION_BY_ID,
  type ChennaiRegionSpec,
  type RegionId,
  getRegionAtWorld,
} from './regions';
import { chennaiLatLonToMacroWorld } from './worldCoords';

/**
 * regionUnlocks.ts — Progressive Region Unlocks & Soft Bridge/Crossing Barriers
 *
 * Implements GTA: San Andreas-style progressive region lockdowns using authentic Chennai
 * soft barriers (closed Cooum/Adyar/Buckingham Canal bridges, police checkpoints, and
 * level-crossing gates) with bilingual English/Tamil "turned back" notices instead of
 * invisible walls. Includes a clean cheat/debug override (`unlockAllRegionsCheat`).
 */

export type SoftBarrierKind = 'police_checkpoint' | 'bridge_closure' | 'level_crossing';

export interface RegionSoftBarrier {
  readonly id: string;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly kind: SoftBarrierKind;
  readonly unlocksRegion: RegionId;
  readonly lat: number;
  readonly lon: number;
  readonly radiusMeters: number;
  readonly noticeEn: string;
  readonly noticeTa: string;
  readonly source: string;
  readonly confidence: 'high' | 'medium' | 'low';
}

export const CHENNAI_SOFT_BARRIERS: readonly RegionSoftBarrier[] = [
  {
    id: 'barrier_napier_bridge',
    nameEn: 'Napier Bridge (Cooum River)',
    nameTa: 'நேப்பியர் பாலம் (கூவம்)',
    kind: 'bridge_closure',
    unlocksRegion: 'harbour_george_town',
    lat: 13.0695,
    lon: 80.2832,
    radiusMeters: 95,
    noticeEn: "Napier Bridge closed — Harbour security lockdown. Turned back.",
    noticeTa: 'நேப்பியர் பாலம் மூடப்பட்டுள்ளது — துறைமுக பாதுகாப்பு.',
    source: 'Cooum River crossing WGS-84 (OSM ODbL)',
    confidence: 'high',
  },
  {
    id: 'barrier_chintadripet_cooum',
    nameEn: 'Chintadripet Cooum Crossing',
    nameTa: 'சிந்தாதிரிப்பேட்டை கூவம் பாலம்',
    kind: 'police_checkpoint',
    unlocksRegion: 'egmore_transit',
    lat: 13.0712,
    lon: 80.2688,
    radiusMeters: 85,
    noticeEn: 'Police checkpoint ahead — Egmore Transit Core restricted.',
    noticeTa: 'காவல் சோதனைச் சாவடி — எழும்பூர் பகுதி கட்டுப்பாட்டில் உள்ளது.',
    source: 'Cooum River crossing WGS-84 (OSM ODbL)',
    confidence: 'medium',
  },
  {
    id: 'barrier_gemini_anna_salai',
    nameEn: 'Anna Salai Entry Checkpoint',
    nameTa: 'அண்ணா சாலை சோதனைச் சாவடி',
    kind: 'police_checkpoint',
    unlocksRegion: 'central_commerce',
    lat: 13.0528,
    lon: 80.2588,
    radiusMeters: 90,
    noticeEn: 'Roadblock ahead — Complete Chapter 1 to enter T. Nagar & Anna Salai.',
    noticeTa: 'சாலைத் தடை — தி. நகர் நுழைய அத்தியாயம் 1ஐ முடிக்கவும்.',
    source: 'Anna Salai / Royapettah junction (OSM ODbL)',
    confidence: 'medium',
  },
  {
    id: 'barrier_thiru_vi_ka_adyar',
    nameEn: 'Thiru-Vi-Ka Bridge (Adyar River)',
    nameTa: 'திரு-வி-க பாலம் (அடையாறு)',
    kind: 'bridge_closure',
    unlocksRegion: 'guindy_south',
    lat: 13.0145,
    lon: 80.2598,
    radiusMeters: 100,
    noticeEn: 'Adyar Bridge closed for inspection — Guindy & South Chennai locked.',
    noticeTa: 'அடையாறு பாலம் மூடப்பட்டுள்ளது — கிண்டி வழித்தடம் தடை.',
    source: 'Adyar River crossing WGS-84 (OSM ODbL)',
    confidence: 'high',
  },
  {
    id: 'barrier_perambur_level_crossing',
    nameEn: 'Perambur Rail Level Crossing',
    nameTa: 'பெரம்பூர் ரயில்வே கேட்',
    kind: 'level_crossing',
    unlocksRegion: 'anna_nagar_north',
    lat: 13.1072,
    lon: 80.2442,
    radiusMeters: 80,
    noticeEn: 'Level crossing gates locked — Anna Nagar & Perambur not yet unlocked.',
    noticeTa: 'ரயில்வே கேட் பூட்டப்பட்டுள்ளது — அண்ணா நகர் பூட்டப்பட்டுள்ளது.',
    source: 'Perambur rail corridor approx WGS-84',
    confidence: 'low',
  },
  {
    id: 'barrier_buckingham_omr',
    nameEn: 'Buckingham Canal / OMR Approach',
    nameTa: 'பக்கிங்ஹாம் கால்வாய் / ஓஎம்ஆர் வழி',
    kind: 'bridge_closure',
    unlocksRegion: 'outer_corridor',
    lat: 12.9892,
    lon: 80.2498,
    radiusMeters: 105,
    noticeEn: 'Buckingham Canal bridge closed — Outer Corridor & OMR locked.',
    noticeTa: 'கால்வாய் பாலம் மூடப்பட்டுள்ளது — ஓஎம்ஆர் வெளிவட்டம் பூட்டப்பட்டுள்ளது.',
    source: 'Buckingham Canal / Madhya Kailash approx WGS-84',
    confidence: 'medium',
  },
];

export function createInitialUnlockedRegions(): RegionId[] {
  return CHENNAI_REGIONS.filter((r) => !r.startLocked).map((r) => r.id);
}

export function isRegionUnlocked(
  regionId: RegionId,
  unlockedRegions: readonly RegionId[],
  cheatUnlockAll = false
): boolean {
  if (cheatUnlockAll) return true;
  if (regionId === HOME_REGION_ID) return true;
  return unlockedRegions.includes(regionId);
}

export function unlockRegionsForCompletedChapters(
  currentUnlocked: readonly RegionId[],
  completedChapterIds: readonly string[]
): RegionId[] {
  const set = new Set<RegionId>([HOME_REGION_ID, ...currentUnlocked]);
  for (const reg of CHENNAI_REGIONS) {
    if (!reg.startLocked || (reg.unlockChapterId && completedChapterIds.includes(reg.unlockChapterId))) {
      set.add(reg.id);
    }
  }
  return Array.from(set);
}

export interface RegionAccessEvaluation {
  readonly allowed: boolean;
  readonly region: ChennaiRegionSpec;
  readonly barrier: RegionSoftBarrier | null;
  readonly toastMessage: string | null;
}

/**
 * Evaluates whether a world coordinate `(x, z)` is currently accessible or softly turned
 * back by a police checkpoint / bridge closure / level crossing barrier.
 */
export function evaluateRegionAccess(
  x: number,
  z: number,
  unlockedRegions: readonly RegionId[],
  cheatUnlockAll = false,
  wuPerM = 1.35
): RegionAccessEvaluation {
  const region = getRegionAtWorld(x, z, wuPerM);
  if (isRegionUnlocked(region.id, unlockedRegions, cheatUnlockAll)) {
    // Check whether player is approaching a still-locked bridge barrier from unlocked side
    for (const b of CHENNAI_SOFT_BARRIERS) {
      if (isRegionUnlocked(b.unlocksRegion, unlockedRegions, cheatUnlockAll)) continue;
      const bp = chennaiLatLonToMacroWorld(b.lat, b.lon, wuPerM);
      if (Math.hypot(x - bp.x, z - bp.z) <= b.radiusMeters * wuPerM) {
        return {
          allowed: false,
          region: REGION_BY_ID[b.unlocksRegion],
          barrier: b,
          toastMessage: `${b.noticeEn} · ${b.noticeTa}`,
        };
      }
    }
    return { allowed: true, region, barrier: null, toastMessage: null };
  }

  const matchingBarrier = CHENNAI_SOFT_BARRIERS.find((b) => b.unlocksRegion === region.id) ?? null;
  const fallbackMsg = `${region.nameEn} (${region.nameTa}) is locked — ${region.unlockLabel}. Turned back.`;
  return {
    allowed: false,
    region,
    barrier: matchingBarrier,
    toastMessage: matchingBarrier ? `${matchingBarrier.noticeEn} · ${matchingBarrier.noticeTa}` : fallbackMsg,
  };
}
