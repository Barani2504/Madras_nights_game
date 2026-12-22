import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CHENNAI_FLYOVER_SPECS,
  CHENNAI_HERITAGE_STATIONS,
  buildChennaiCentralTerminal,
  buildChennaiEgmoreTerminal,
  buildEnhancedRiverBridgeParts,
  buildGeminiAnnaFlyover,
  buildKathiparaCloverleaf,
  buildKoyambeduParcloFlyover,
  buildMadhyaKailashLFlyover,
  buildNapierBridgeHero,
  buildUpgradedMetroStation,
  buildUpgradedStationKitParts,
  createChennaiInfraAnimationHandles,
} from '../render/chennaiFlyoversAndStations';

const idGeo = <T extends THREE.BufferGeometry>(g: T): T => g;
const idMat = <T extends THREE.Material>(m: T): T => m;
const idTex = <T extends THREE.Texture>(t: T): T => t;

describe('Chennai Flyovers, Bowstring Bridges & Animated Stations', () => {
  it('defines all 5 iconic Chennai flyovers/bridges with real WGS-84 coordinates and era gating', () => {
    expect(CHENNAI_FLYOVER_SPECS.map((s) => s.id)).toEqual([
      'kathipara_cloverleaf',
      'napier_bridge',
      'gemini_anna_flyover',
      'koyambedu_parclo',
      'madhya_kailash_flyover',
    ]);
    for (const spec of CHENNAI_FLYOVER_SPECS) {
      expect(spec.lat).toBeGreaterThan(12.95);
      expect(spec.lat).toBeLessThan(13.15);
      expect(spec.lon).toBeGreaterThan(80.15);
      expect(spec.lon).toBeLessThan(80.32);
    }
    const eraBoth = CHENNAI_FLYOVER_SPECS.filter((s) => s.era === 'both').map((s) => s.id);
    expect(eraBoth).toContain('napier_bridge');
    expect(eraBoth).toContain('gemini_anna_flyover');
  });

  it('builds valid multi-part geometry for every flyover/bridge and enhanced river bridge kit', () => {
    const anim = createChennaiInfraAnimationHandles();
    const groups = [
      buildKathiparaCloverleaf(idGeo, idMat, anim),
      buildNapierBridgeHero(idGeo, idMat, anim),
      buildGeminiAnnaFlyover(idGeo, idMat, anim),
      buildKoyambeduParcloFlyover(idGeo, idMat),
      buildMadhyaKailashLFlyover(idGeo, idMat),
    ];
    for (const g of groups) {
      expect(g.children.length).toBeGreaterThanOrEqual(5);
      const box = new THREE.Box3().setFromObject(g);
      expect(box.isEmpty()).toBe(false);
      expect(Number.isFinite(box.min.x) && Number.isFinite(box.max.y)).toBe(true);
    }

    const river = buildEnhancedRiverBridgeParts(idGeo, idMat);
    expect(river.deckGeo.getAttribute('position').count).toBeGreaterThan(24);
    expect(river.parapetGeo.getAttribute('position').count).toBeGreaterThan(24);
    expect(river.pierGeo.getAttribute('position').count).toBeGreaterThan(24);
  });

  it('builds heritage Central/Egmore terminals, suburban kit, and CMRL metro station with working animations', () => {
    expect(CHENNAI_HERITAGE_STATIONS.length).toBe(2);
    const anim = createChennaiInfraAnimationHandles();

    const central = buildChennaiCentralTerminal(idGeo, idMat, idTex, anim);
    const egmore = buildChennaiEgmoreTerminal(idGeo, idMat, idTex, anim);
    const metroHub = buildUpgradedMetroStation(idGeo, idMat, idTex, 0x0284c7, true, anim);
    const kit = buildUpgradedStationKitParts(idGeo, idMat, idTex, anim);

    expect(central.children.length).toBeGreaterThanOrEqual(8);
    expect(egmore.children.length).toBeGreaterThanOrEqual(6);
    expect(metroHub.children.length).toBeGreaterThanOrEqual(5);
    expect(kit.platformGeo.getAttribute('position').count).toBeGreaterThan(100);
    expect(anim.clockMinuteHands.length).toBe(4);
    expect(anim.clockHourHands.length).toBe(4);
    expect(anim.egmoreFacadeMats.length).toBeGreaterThanOrEqual(1);
    expect(anim.signalLampMats.length).toBeGreaterThanOrEqual(1);
    expect(anim.beaconMats.length).toBe(0);

    // Trigger Napier + Kathipara so beacon & arch glow handles are registered too
    buildKathiparaCloverleaf(idGeo, idMat, anim);
    buildNapierBridgeHero(idGeo, idMat, anim);
    expect(anim.napierArchGlowMats.length).toBe(2);
    expect(anim.beaconMats.length).toBe(1);

    const beforeMin = anim.clockMinuteHands[0].rotation.z;
    const beforeEgmoreHex = anim.egmoreFacadeMats[0].emissive.getHex();
    anim.update(12.5, 1.0);
    expect(anim.clockMinuteHands[0].rotation.z).not.toBe(beforeMin);
    expect(anim.egmoreFacadeMats[0].emissive.getHex()).not.toBe(beforeEgmoreHex);
    expect(anim.napierArchGlowMats[0].emissiveIntensity).toBeGreaterThan(0.5);
  });
});
