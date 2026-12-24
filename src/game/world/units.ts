/**
 * src/game/world/units.ts — Canonical Phase 1 Scale Contract for Greater Chennai
 *
 * Single source of truth converting real SI metric dimensions (metres, m/s, km/h)
 * to Marina Nights macro world units (`1.35 wu/m`) and high-detail core units (`13.5 wu/m`).
 * Every physical constant explicitly records its `source` or is labelled `ESTIMATE`.
 */
import { WU_PER_METER } from './worldCoords';

export { WU_PER_METER };

/** Macro Greater Chennai world scale (1 m = 1.35 wu). */
export const MACRO_WU_PER_METER = 1.35;

/** High-detail coastal core scale (1 m = 13.5 wu, re-exported from worldCoords). */
export const CORE_WU_PER_METER = WU_PER_METER;

export interface SourcedDimension {
  readonly value: number;
  readonly unit: 'm' | 'm/s' | 'ratio';
  readonly source: string;
  readonly isEstimate: boolean;
}

function ref(
  value: number,
  unit: SourcedDimension['unit'],
  source: string,
  isEstimate = false
): SourcedDimension {
  return { value, unit, source, isEstimate };
}

/** Real-world Indian anthropometric and locomotion references (with explicit provenance). */
export const HUMAN_REFERENCES = {
  adultMaleHeightM: ref(
    1.65,
    'm',
    'ESTIMATE: NFHS-5 / ICMR-NIN approximate Indian adult male mean stature (~1.65 m)',
    true
  ),
  adultFemaleHeightM: ref(
    1.53,
    'm',
    'ESTIMATE: NFHS-5 approximate Indian adult female mean stature (~1.52-1.53 m)',
    true
  ),
  childHeightM: ref(
    1.2,
    'm',
    'ESTIMATE: School-age child stature reference (~7-8 years)',
    true
  ),
  eyeRatio: ref(
    0.93,
    'ratio',
    'ESTIMATE: Anthropometric eye-level fraction of standing height',
    true
  ),
  capsuleRadiusRatio: ref(
    0.19,
    'ratio',
    'ESTIMATE: Half-shoulder collision radius relative to standing height',
    true
  ),
  strideRatio: ref(
    0.43,
    'ratio',
    'ESTIMATE: Single-step stride length relative to standing height',
    true
  ),
  walkSpeedMps: ref(
    1.4,
    'm/s',
    'ESTIMATE: Typical urban pedestrian free-flow walking speed (IRC:103 range ~1.2-1.4 m/s)',
    true
  ),
  jogSpeedMps: ref(
    3.5,
    'm/s',
    'ESTIMATE: Light jog speed (~12.6 km/h)',
    true
  ),
  sprintSpeedMps: ref(
    5.0,
    'm/s',
    'ESTIMATE: Fast sprint speed (~18 km/h)',
    true
  ),
} as const;

/** Real-world Chennai / Indian urban street, building, and transit references. */
export const STREET_REFERENCES = {
  doorHeightM: ref(
    2.1,
    'm',
    'NBC 2016 / TNCDBR 2019 standard habitable doorway height',
    false
  ),
  residentialFloorM: ref(
    3.0,
    'm',
    'ESTIMATE: Typical Chennai residential floor-to-floor height (2.75 m clear + slab)',
    true
  ),
  shopGroundFloorM: ref(
    3.5,
    'm',
    'ESTIMATE: Typical Chennai ground-floor shophouse headroom with rolling shutter',
    true
  ),
  compoundWallMinM: ref(
    1.5,
    'm',
    'ESTIMATE: Typical Chennai residential plot boundary wall lower bound',
    true
  ),
  compoundWallMaxM: ref(
    1.8,
    'm',
    'ESTIMATE: Typical Chennai residential plot boundary wall upper bound',
    true
  ),
  kerbHeightM: ref(
    0.15,
    'm',
    'IRC:103-2012 / IRC:86-2018 standard urban footpath kerb height',
    false
  ),
  minFootpathWidthM: ref(
    1.8,
    'm',
    'IRC:103-2012 minimum clear pedestrian footpath width',
    false
  ),
  trafficLaneMinM: ref(
    3.0,
    'm',
    'IRC:86-2018 urban carriageway minimum lane width',
    false
  ),
  trafficLaneMaxM: ref(
    3.5,
    'm',
    'IRC:86-2018 urban carriageway standard arterial lane width',
    false
  ),
  suburbanPlatformHeightM: ref(
    0.84,
    'm',
    'ESTIMATE: Indian Railways BG high-level passenger platform nominal height (~0.76-0.84 m)',
    true
  ),
  metroPlatformHeightM: ref(
    1.05,
    'm',
    'ESTIMATE: Standard-gauge urban metro car-floor / platform height (~1.0-1.1 m)',
    true
  ),
} as const;

/** Nominal real-world vehicle heights used for cross-proportion sanity checks against humans. */
export const VEHICLE_HEIGHT_REFERENCES = {
  motorcycleM: ref(1.12, 'm', 'ESTIMATE: Typical 150-350 cc commuter/cruiser height to bars', true),
  autoRickshawM: ref(1.75, 'm', 'ESTIMATE: Typical 3-wheeler auto-rickshaw roof height', true),
  sedanM: ref(1.42, 'm', 'ESTIMATE: Typical mid-size sedan roof height', true),
  cityBusM: ref(3.15, 'm', 'ESTIMATE: Typical MTC single-deck city bus roof height', true),
} as const;

export function metersToWu(meters: number, wuPerMeter: number = MACRO_WU_PER_METER): number {
  return meters * wuPerMeter;
}

export function wuToMeters(wu: number, wuPerMeter: number = MACRO_WU_PER_METER): number {
  return wu / wuPerMeter;
}

export function kmhToMps(kmh: number): number {
  return kmh / 3.6;
}

export function mpsToWuPerSec(mps: number, wuPerMeter: number = MACRO_WU_PER_METER): number {
  return mps * wuPerMeter;
}

export function kmhToWuPerSec(kmh: number, wuPerMeter: number = MACRO_WU_PER_METER): number {
  return mpsToWuPerSec(kmhToMps(kmh), wuPerMeter);
}

export interface HumanMetrics {
  readonly heightM: number;
  readonly heightWu: number;
  readonly eyeHeightM: number;
  readonly eyeHeightWu: number;
  readonly capsuleRadiusM: number;
  readonly capsuleRadiusWu: number;
  readonly strideM: number;
  readonly strideWu: number;
  readonly walkSpeedWuPerSec: number;
  readonly jogSpeedWuPerSec: number;
  readonly sprintSpeedWuPerSec: number;
}

/** Computes consistent SI and world-unit metrics for a human silhouette of given height. */
export function createHumanMetrics(
  heightMeters: number = HUMAN_REFERENCES.adultMaleHeightM.value,
  wuPerMeter: number = MACRO_WU_PER_METER
): HumanMetrics {
  const heightM = Math.max(0.5, heightMeters);
  const eyeHeightM = heightM * HUMAN_REFERENCES.eyeRatio.value;
  const capsuleRadiusM = heightM * HUMAN_REFERENCES.capsuleRadiusRatio.value;
  const strideM = heightM * HUMAN_REFERENCES.strideRatio.value;
  return {
    heightM,
    heightWu: metersToWu(heightM, wuPerMeter),
    eyeHeightM,
    eyeHeightWu: metersToWu(eyeHeightM, wuPerMeter),
    capsuleRadiusM,
    capsuleRadiusWu: metersToWu(capsuleRadiusM, wuPerMeter),
    strideM,
    strideWu: metersToWu(strideM, wuPerMeter),
    walkSpeedWuPerSec: mpsToWuPerSec(HUMAN_REFERENCES.walkSpeedMps.value, wuPerMeter),
    jogSpeedWuPerSec: mpsToWuPerSec(HUMAN_REFERENCES.jogSpeedMps.value, wuPerMeter),
    sprintSpeedWuPerSec: mpsToWuPerSec(HUMAN_REFERENCES.sprintSpeedMps.value, wuPerMeter),
  };
}
