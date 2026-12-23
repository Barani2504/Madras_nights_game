import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_CAST,
  CAMPAIGN_CHAPTERS,
  CAMPAIGN_CONTENT_NOTICE,
  CHENNAI_CAMPAIGN_1987,
  type CampaignObjectiveType,
  getCampaignMissionsByChapter,
  getCutsceneLandmarksForMission,
} from '../missions/chennaiCampaign1987';
import { LANDMARK_BY_ID } from '../world/landmarks';
import { isLandmarkAllowedInPeriod } from '../world/periodGating';
import { decodeRoadsLayer, parseMng1Binary } from '../world/chennaiGeoLoader';
import { chennaiLatLonToMacroWorld } from '../world/worldCoords';

const GEO_DIR = path.resolve(process.cwd(), 'public/geo');

function loadRealRoads() {
  const raw = fs.readFileSync(path.join(GEO_DIR, 'roads.bin'));
  return decodeRoadsLayer(parseMng1Binary(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
}

describe('Stage 3 — 36-Mission Fictional 1987 Chennai Campaign & Road Reachability', () => {
  it('defines 36 missions across 6 chapters, 12 fictional cast members, and all 7 new objective types', () => {
    expect(CHENNAI_CAMPAIGN_1987.length).toBe(36);
    expect(CAMPAIGN_CHAPTERS.length).toBe(6);
    expect(CAMPAIGN_CAST.length).toBe(12);
    expect(CAMPAIGN_CONTENT_NOTICE).toContain('fictional');

    const castIds = new Set(CAMPAIGN_CAST.map((c) => c.id));
    const usedObjTypes = new Set<CampaignObjectiveType>();
    for (const m of CHENNAI_CAMPAIGN_1987) {
      expect(castIds.has(m.giverId)).toBe(true);
      expect(m.checkpoints.length).toBeGreaterThanOrEqual(2);
      expect(m.failReasons.length).toBeGreaterThanOrEqual(1);
      expect(m.goldCriteria.length).toBeGreaterThan(5);
      expect(m.dialogueI18nKey.startsWith('mission.')).toBe(true);
      for (const obj of m.objectives) usedObjTypes.add(obj.type);
    }

    for (const requiredNew of [
      'TAIL_VEHICLE',
      'CHASE_ON_TRAIN',
      'SABOTAGE',
      'SMUGGLE_BY_BOAT',
      'PHOTO_SURVEILLANCE',
      'BLEND_IN_CROWD',
      'FLY_TO',
    ] as const) {
      expect(usedObjTypes.has(requiredNew), `missing new objective type ${requiredNew}`).toBe(true);
    }

    // Every chapter has at least 1 driving, 1 on_foot, 1 stealth_social, and 1 set_piece mission
    for (const ch of [1, 2, 3, 4, 5, 6] as const) {
      const list = getCampaignMissionsByChapter(ch);
      expect(list.length).toBe(6);
      const styles = new Set(list.map((m) => m.style));
      expect(styles.has('driving'), `chapter ${ch} missing driving`).toBe(true);
      expect(styles.has('on_foot'), `chapter ${ch} missing on_foot`).toBe(true);
      expect(styles.has('stealth_social'), `chapter ${ch} missing stealth_social`).toBe(true);
      expect(styles.has('set_piece'), `chapter ${ch} missing set_piece`).toBe(true);
      expect(list[5].unlocksRegionId).toBeDefined();
    }
  });

  it('anchors every mission & cutscene target to a valid 1987-available landmark reachable on real roads.bin', () => {
    const wu = 1.35;
    const roads = loadRealRoads();
    const minDistToRoadM = (lat: number, lon: number): number => {
      const p = chennaiLatLonToMacroWorld(lat, lon, wu);
      let bestSq = Infinity;
      for (let ri = 0; ri < roads.length; ri++) {
        const rd = roads[ri];
        for (let i = 0; i < rd.pointCount - 1; i++) {
          const ax = rd.points[i * 2];
          const az = rd.points[i * 2 + 1];
          const bx = rd.points[(i + 1) * 2];
          const bz = rd.points[(i + 1) * 2 + 1];
          const dx = bx - ax;
          const dz = bz - az;
          const lenSq = dx * dx + dz * dz;
          const t = lenSq > 0.001 ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / lenSq)) : 0;
          const dSq = (p.x - (ax + dx * t)) ** 2 + (p.z - (az + dz * t)) ** 2;
          if (dSq < bestSq) bestSq = dSq;
        }
      }
      return Math.sqrt(bestSq) / wu;
    };

    const checkedIds = new Set<string>();
    for (const m of CHENNAI_CAMPAIGN_1987) {
      const refs = [m.startLandmarkId, m.endLandmarkId, ...m.cutsceneTargets, ...m.objectives.map((o) => o.landmarkId)];
      for (const id of refs) {
        const lm = LANDMARK_BY_ID[id];
        expect(lm, `mission ${m.id} references unknown landmark ${id}`).toBeDefined();
        expect(isLandmarkAllowedInPeriod(lm, '1987'), `mission ${m.id} uses post-1987 landmark ${id}`).toBe(true);
        checkedIds.add(id);
      }
      expect(getCutsceneLandmarksForMission(m).length).toBe(m.cutsceneTargets.length);
    }

    for (const id of checkedIds) {
      const lm = LANDMARK_BY_ID[id];
      const distM = minDistToRoadM(lm.lat, lm.lon);
      // Runway center sits ~924 m off GST Road; all street landmarks must be within 900 m
      const maxAllowedM = lm.type === 'airport' ? 1200 : 900;
      expect(distM, `landmark ${id} too far from OSM road graph (${distM.toFixed(1)} m)`).toBeLessThan(maxAllowedM);
    }
  });
});
