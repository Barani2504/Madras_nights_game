import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  CHENNAI_SERVICE_POIS,
  ChennaiPlayableController,
} from '../world/chennaiPlayableController';
import {
  chennaiLatLonToMacroWorld,
  createFloatingOriginState,
  FLOATING_ORIGIN_REBASE_WU,
  rebaseFloatingOrigin,
  worldToRenderRel,
} from '../world/worldCoords';
import { ModelRegistry } from '../render/modelRegistry';
import {
  resolveCustomWeaponAssetId,
  resolveNpcGlbCandidates,
} from '../render/customAssetMapping';

function makeMinimalHumanoid(name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 1.75, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x334155 })
  );
  body.position.y = 0.875;
  g.add(body);
  return g;
}

describe('Greater Chennai Gameplay Parity, Humanoid GLBs & Floating-Origin Invariants', () => {
  it('defines 5 real Greater Chennai service POIs inside city bounds with valid radar blip kinds', () => {
    expect(CHENNAI_SERVICE_POIS.length).toBe(5);
    const kinds = new Set(CHENNAI_SERVICE_POIS.map((p) => p.kind));
    expect(kinds.has('safehouse')).toBe(true);
    expect(kinds.has('tea_stall')).toBe(true);
    expect(kinds.has('garage')).toBe(true);
    expect(kinds.has('arms')).toBe(true);

    for (const sp of CHENNAI_SERVICE_POIS) {
      const m = chennaiLatLonToMacroWorld(sp.lat, sp.lon);
      expect(Number.isFinite(m.x)).toBe(true);
      expect(Number.isFinite(m.z)).toBe(true);
      expect(Math.abs(m.x)).toBeLessThan(20_000);
      expect(Math.abs(m.z)).toBeLessThan(30_000);
      expect(['hideout', 'ally']).toContain(sp.radarKind);
    }
  });

  it('triggers real service actions (safehouse, tea stall, Pay-n-Spray, arms supply) only when in range', () => {
    const scene = new THREE.Scene();
    const ctrl = new ChennaiPlayableController(scene);

    // Far away -> returns null
    ctrl.x = -15_000;
    ctrl.z = -15_000;
    expect(ctrl.triggerNearbyService(28)).toBeNull();

    // Stand directly on each POI and verify exact returned service action
    for (const sp of CHENNAI_SERVICE_POIS) {
      const m = chennaiLatLonToMacroWorld(sp.lat, sp.lon);
      ctrl.x = m.x + 2;
      ctrl.z = m.z - 2;
      const res = ctrl.triggerNearbyService(28);
      expect(res, sp.id).not.toBeNull();
      expect(res!.kind).toBe(sp.kind);
      expect(res!.label).toBe(sp.label);
      if (sp.kind === 'garage') {
        // Without a seated vehicle, garage instructs driver to bring a vehicle in
        expect(res!.repairedVehicle).toBe(false);
      }
    }
  });

  it('toggles monsoon rain umbrellas on Chennai pedestrians cleanly with setRaining()', () => {
    const scene = new THREE.Scene();
    const ctrl = new ChennaiPlayableController(scene);
    const pedsGroup = ctrl.group.getObjectByName('chennai_walking_pedestrians')!;
    expect(pedsGroup.children.length).toBeGreaterThanOrEqual(20);

    // Initially umbrellas are hidden (last child of each pedestrian group)
    const countVisibleUmbrellas = () =>
      pedsGroup.children.filter((ped) => ped.children[ped.children.length - 1]?.visible).length;

    expect(countVisibleUmbrellas()).toBe(0);
    ctrl.setRaining(true);
    expect(countVisibleUmbrellas()).toBe(pedsGroup.children.length);
    ctrl.setRaining(false);
    expect(countVisibleUmbrellas()).toBe(0);
  });

  it('upgrades Kai, Chennai citizens, and patrol officers from registered humanoid GLBs', () => {
    const scene = new THREE.Scene();
    const ctrl = new ChennaiPlayableController(scene);
    const registry = new ModelRegistry();
    registry.registerLoadedAsset('char_kai', makeMinimalHumanoid('char_kai'), { category: 'character' });
    registry.registerLoadedAsset('char_madras_citizen', makeMinimalHumanoid('char_madras_citizen'), { category: 'character' });
    registry.registerLoadedAsset('char_citizen_b', makeMinimalHumanoid('char_citizen_b'), { category: 'character' });
    registry.registerLoadedAsset('char_police_fuse', makeMinimalHumanoid('char_police_fuse'), { category: 'character' });

    const fakeMacro = {
      floatingOrigin: createFloatingOriginState(),
      getSurfaceInfo: () => ({ y: 0, onRoad: true, roadName: 'Kamarajar Salai' }),
      findNearestRoadPoint: (x: number, z: number) => ({ x, z, y: 0, yaw: 0, roadName: 'Kamarajar Salai' }),
      getRoadSpawnSlots: () => [],
      resolveBuildingCollision: (x: number, z: number) => ({ x, z }),
      resolveTrafficCollision: (x: number, z: number) => ({ x, z }),
    };

    // Call attachWorld after initializedSpawn path by pre-calling once then triggering asset loads
    ctrl.attachWorld(fakeMacro as never, registry);
    ctrl.onAssetLoaded('char_kai');
    ctrl.onAssetLoaded('char_madras_citizen');
    ctrl.onAssetLoaded('char_citizen_b');
    ctrl.onAssetLoaded('char_police_fuse');

    const kai = ctrl.group.getObjectByName('chennai_playable_kai')!;
    // contactShadow + fallbackBody (hidden) + upgraded char_kai GLB
    expect(kai.children.length).toBeGreaterThanOrEqual(3);
    expect(kai.children[1].visible).toBe(false);

    const pedsGroup = ctrl.group.getObjectByName('chennai_walking_pedestrians')!;
    const upgradedPeds = pedsGroup.children.filter((p) => p.children.length >= 4).length;
    expect(upgradedPeds).toBe(pedsGroup.children.length);
  });

  it('floating-origin rebasing keeps WebGL2 coordinates bounded across 444 km² Greater Chennai', () => {
    const origin = createFloatingOriginState();
    expect(rebaseFloatingOrigin(origin, 2_000, -3_000)).toBe(false);

    expect(rebaseFloatingOrigin(origin, 14_500, -21_000)).toBe(true);
    expect(origin.rebaseCount).toBe(1);
    const rel = worldToRenderRel(origin, 14_500, -21_000);
    expect(Math.abs(rel.x)).toBeLessThanOrEqual(FLOATING_ORIGIN_REBASE_WU * 0.5);
    expect(Math.abs(rel.z)).toBeLessThanOrEqual(FLOATING_ORIGIN_REBASE_WU * 0.5);
    // Exact inverse roundtrip
    expect(rel.x + origin.offsetX).toBeCloseTo(14_500, 6);
    expect(rel.z + origin.offsetZ).toBeCloseTo(-21_000, 6);
  });

  it('assigns cohesive contemporary weapon & NPC GLBs without WWII/fantasy outliers', () => {
    expect(resolveNpcGlbCandidates('police')).toEqual(['char_police_fuse', 'char_tn_police']);
    expect(resolveNpcGlbCandidates('civilian_b')[0]).toBe('char_citizen_b');
    expect(resolveNpcGlbCandidates('ally')[0]).toBe('char_ally');
    expect(resolveNpcGlbCandidates('enemy_guard')[0]).toBe('char_enemy_gang');
    expect(resolveNpcGlbCandidates('boss_rathnavel')[0]).toBe('char_boss_maharaja');

    for (let s = 0; s < 32; s++) {
      for (const w of ['fists', 'pipe', 'pistol', 'smg', 'shotgun', 'molotov', 'grenade'] as const) {
        const asset = resolveCustomWeaponAssetId(w, 'kai', s);
        if (!asset) continue;
        expect(asset.startsWith('wpn_pack_')).toBe(true);
      }
    }
  });
});
