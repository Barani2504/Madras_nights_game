import type { RegionId } from '../world/regions';

/**
 * propertiesAndTurf.ts — Stage 4 Buyable Properties, Garages & Fictional Gang Turf
 *
 * All turf/faction names are strictly FICTIONAL. Real Chennai regions serve strictly as
 * geographic locations — never real communities or real informal settlements.
 */

export interface ChennaiProperty {
  readonly id: string;
  readonly name: string;
  readonly kind: 'safehouse' | 'shop' | 'auto_workshop' | 'garage';
  readonly regionId: RegionId;
  readonly lat: number;
  readonly lon: number;
  readonly priceInr: number;
  readonly dailyIncomeInr: number;
  readonly garageCapacity: number;
  readonly allowsSave: boolean;
}

export const CHENNAI_PROPERTIES: readonly ChennaiProperty[] = [
  { id: 'prop_marina_flat', name: 'Santhome Coastal Flat', kind: 'safehouse', regionId: 'marina_mylapore', lat: 13.0358, lon: 80.2772, priceInr: 2500, dailyIncomeInr: 0, garageCapacity: 1, allowsSave: true },
  { id: 'prop_mylapore_workshop', name: 'Mylapore Auto Workshop', kind: 'auto_workshop', regionId: 'marina_mylapore', lat: 13.0329, lon: 80.2684, priceInr: 6500, dailyIncomeInr: 450, garageCapacity: 2, allowsSave: false },
  { id: 'prop_tnagar_shop', name: 'Pondy Bazaar Tape Shop', kind: 'shop', regionId: 'central_commerce', lat: 13.0412, lon: 80.2368, priceInr: 9000, dailyIncomeInr: 720, garageCapacity: 0, allowsSave: false },
  { id: 'prop_egmore_garage', name: 'Egmore Double Garage', kind: 'garage', regionId: 'egmore_transit', lat: 13.0772, lon: 80.2608, priceInr: 12000, dailyIncomeInr: 300, garageCapacity: 4, allowsSave: true },
  { id: 'prop_parrys_godown', name: "Parry's Corner Depot", kind: 'shop', regionId: 'harbour_george_town', lat: 13.0904, lon: 80.2856, priceInr: 16000, dailyIncomeInr: 1250, garageCapacity: 2, allowsSave: true },
  { id: 'prop_annanagar_bungalow', name: '2nd Avenue Bungalow', kind: 'safehouse', regionId: 'anna_nagar_north', lat: 13.0858, lon: 80.2116, priceInr: 22000, dailyIncomeInr: 600, garageCapacity: 3, allowsSave: true },
  { id: 'prop_guindy_works', name: 'Guindy Custom Motors', kind: 'auto_workshop', regionId: 'guindy_south', lat: 13.0074, lon: 80.2224, priceInr: 28000, dailyIncomeInr: 1850, garageCapacity: 4, allowsSave: true },
  { id: 'prop_omr_hangar', name: 'Bypass Coastal Hangar', kind: 'garage', regionId: 'outer_corridor', lat: 12.9625, lon: 80.2448, priceInr: 40000, dailyIncomeInr: 2400, garageCapacity: 6, allowsSave: true },
];

export function purchaseProperty(
  ownedIds: readonly string[],
  cashInr: number,
  propertyId: string
): { ok: boolean; ownedIds: string[]; cashInr: number; reason?: string } {
  const prop = CHENNAI_PROPERTIES.find((p) => p.id === propertyId);
  if (!prop) return { ok: false, ownedIds: [...ownedIds], cashInr, reason: 'Unknown property' };
  if (ownedIds.includes(propertyId)) return { ok: false, ownedIds: [...ownedIds], cashInr, reason: 'Already owned' };
  if (cashInr < prop.priceInr) return { ok: false, ownedIds: [...ownedIds], cashInr, reason: `Need ₹${prop.priceInr}` };
  return { ok: true, ownedIds: [...ownedIds, propertyId], cashInr: cashInr - prop.priceInr };
}

export function computeDailyPropertyIncome(ownedIds: readonly string[]): number {
  let total = 0;
  for (const id of ownedIds) {
    const p = CHENNAI_PROPERTIES.find((x) => x.id === id);
    if (p) total += p.dailyIncomeInr;
  }
  return total;
}

export interface FictionalTurfZone {
  readonly id: string;
  readonly regionId: RegionId;
  readonly factionName: string; // strictly fictional
  readonly lat: number;
  readonly lon: number;
  readonly radiusMeters: number;
  readonly wavesToCapture: number;
  readonly passiveIncomeInr: number;
}

export const CHENNAI_FICTIONAL_TURF_ZONES: readonly FictionalTurfZone[] = [
  { id: 'turf_z2_coastal', regionId: 'marina_mylapore', factionName: 'Wavefront Syndicate', lat: 13.053, lon: 80.281, radiusMeters: 380, wavesToCapture: 3, passiveIncomeInr: 250 },
  { id: 'turf_z0_neon', regionId: 'central_commerce', factionName: 'Silk Lantern Circle', lat: 13.042, lon: 80.239, radiusMeters: 420, wavesToCapture: 3, passiveIncomeInr: 420 },
  { id: 'turf_z3_rail', regionId: 'egmore_transit', factionName: 'Signal Line Crew', lat: 13.079, lon: 80.264, radiusMeters: 360, wavesToCapture: 3, passiveIncomeInr: 500 },
  { id: 'turf_z1_quay', regionId: 'harbour_george_town', factionName: 'Anchor Iron Cartel', lat: 13.094, lon: 80.289, radiusMeters: 440, wavesToCapture: 4, passiveIncomeInr: 680 },
  { id: 'turf_z4_grid', regionId: 'anna_nagar_north', factionName: 'Clocktower Club', lat: 13.084, lon: 80.214, radiusMeters: 400, wavesToCapture: 3, passiveIncomeInr: 520 },
  { id: 'turf_z5_foundry', regionId: 'guindy_south', factionName: 'Foundry Ring', lat: 13.007, lon: 80.221, radiusMeters: 450, wavesToCapture: 4, passiveIncomeInr: 740 },
  { id: 'turf_z6_bypass', regionId: 'outer_corridor', factionName: 'Highway Syndicate', lat: 12.961, lon: 80.243, radiusMeters: 520, wavesToCapture: 4, passiveIncomeInr: 900 },
];

export function computeTurfDailyIncome(capturedTurfIds: readonly string[]): number {
  let sum = 0;
  for (const id of capturedTurfIds) {
    const z = CHENNAI_FICTIONAL_TURF_ZONES.find((t) => t.id === id);
    if (z) sum += z.passiveIncomeInr;
  }
  return sum;
}
