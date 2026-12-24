/**
 * src/game/debug/auditHook.ts — Read-only runtime audit hook for `?audit=1` (AUDIT-ONLY).
 * Exposes live telemetry & optional deterministic teleport helper exclusively when `?audit=1`
 * is present in the URL. Does not alter normal gameplay.
 */
import { chennaiLatLonToMacroWorld, worldToLatLon, CHENNAI_ORIGIN_METERS } from '../world/worldCoords';
import { getZoneAt } from '../world/chennaiRegions';
import { getGccZoneAtLatLon, loadGccZoneDataset } from '../world/gccZones';

export interface MarinaAuditSnapshot {
  period: string | null;
  screen: string;
  mode: string;
  isChennaiMacroMode: boolean | null;
  worldKind: 'core' | 'macro' | 'unknown';
  playerPos: { x: number; z: number } | null;
  playerLatLon: { lat: number; lon: number } | null;
  nearestRoadName: string | null;
  nearestDistrict: string | null;
  zoneId: number | null;
  zoneCode: string | null;
  gccZoneId: number | null;
  gccZoneName: string | null;
  gccWard: number | null;
  neighbourhood: string | null;
  isFringe: boolean | null;
  loadedLayers: string[];
  buildingCount: number | null;
  roadCount: number | null;
  vehicleCount: number | null;
  pedestrianCount: number | null;
  drawCalls: number | null;
  triangles: number | null;
  sceneChildren: number | null;
  rendererKind: string | null;
  isSoftwareGl: boolean | null;
  geoSources: string[];
}

type BoundRefs = {
  engine: Record<string, unknown> | null;
  renderer: Record<string, unknown> | null;
};

const refs: BoundRefs = { engine: null, renderer: null };

export function installAuditHook(): void {
  if (typeof window === 'undefined') return;
  void loadGccZoneDataset('./geo/gcc_zones_15.json');
  const w = window as unknown as Record<string, unknown>;

  w.__MARINA_AUDIT_BIND__ = (engine: unknown, renderer: unknown) => {
    refs.engine = (engine as Record<string, unknown>) ?? null;
    refs.renderer = (renderer as Record<string, unknown>) ?? null;
  };

  w.__MARINA_AUDIT_TELEPORT__ = (lat: number, lon: number, distWu = 28, overview = false): boolean => {
    const r = refs.renderer;
    if (!r || !Number.isFinite(lat) || !Number.isFinite(lon)) return false;
    const pos = chennaiLatLonToMacroWorld(lat, lon, 1.35);
    if (typeof r.teleportPlayableChennai === 'function') {
      (r.teleportPlayableChennai as (x: number, z: number, ov?: boolean) => void)(pos.x, pos.z, overview);
    }
    if (typeof r.setChennaiMacroFocus === 'function') {
      (r.setChennaiMacroFocus as (x: number, z: number, d?: number) => void)(pos.x, pos.z, distWu);
    }
    return true;
  };

  w.__MARINA_AUDIT_ACTION__ = (action: string, arg?: string): unknown => {
    const e = refs.engine;
    const r = refs.renderer;
    if (action === 'setPeriod' && (arg === '1987' || arg === '2026')) {
      (e?.setChennaiPeriod as ((p: string) => void) | undefined)?.(arg);
      return arg;
    }
    if (action === 'toggleVehicle') return (e?.toggleChennaiVehicle as (() => unknown) | undefined)?.() ?? null;
    if (action === 'summonHeli') return (e?.summonChennaiAircraft as ((k: string) => unknown) | undefined)?.('helicopter') ?? null;
    if (action === 'summonPlane') return (e?.summonChennaiAircraft as ((k: string) => unknown) | undefined)?.('aeroplane') ?? null;
    if (action === 'enterOverview') {
      (e?.setChennaiOverview as ((v: boolean) => void) | undefined)?.(true);
      return true;
    }
    if (action === 'exitOverview') {
      (e?.setChennaiOverview as ((v: boolean) => void) | undefined)?.(false);
      return true;
    }
    if (action === 'stepWalk') {
      (e?.stepPlayableChennai as ((dt: number, input: Record<string, number>) => void) | undefined)?.(0.8, {
        forward: 1,
        strafe: 0,
        turn: 0,
        sprint: 0,
      });
      return true;
    }
    if (action === 'driveStep') {
      (e?.stepPlayableChennai as ((dt: number, input: Record<string, number>) => void) | undefined)?.(1.0, {
        forward: 1,
        strafe: 0,
        turn: 0,
        sprint: 1,
      });
      return true;
    }
    if (action === 'zoom' && arg) {
      (r?.zoomChennaiMacro as ((f: number) => void) | undefined)?.(Number(arg) || 1);
      return true;
    }
    return null;
  };

  w.__MARINA_AUDIT__ = (): MarinaAuditSnapshot => {
    const geoSources =
      typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function'
        ? performance
            .getEntriesByType('resource')
            .map((e) => e.name)
            .filter((n) => n.includes('/geo/'))
        : [];
    const r = refs.renderer;
    const focus =
      typeof r?.getChennaiMacroFocus === 'function'
        ? (r.getChennaiMacroFocus as () => { x: number; z: number } | null)()
        : null;
    const px = focus ? focus.x : typeof refs.engine?.playerX === 'number' ? refs.engine.playerX : null;
    const pz = focus ? focus.z : typeof refs.engine?.playerZ === 'number' ? refs.engine.playerZ : null;
    const ll = px !== null && pz !== null ? worldToLatLon(px, pz, 1.35, CHENNAI_ORIGIN_METERS) : null;
    const zone = px !== null && pz !== null ? getZoneAt(px, pz, 1.35) : null;
    const gccZone = ll ? getGccZoneAtLatLon(ll.lat, ll.lon) : null;
    const info =
      typeof r?.getDebugStats === 'function'
        ? (r.getDebugStats as () => {
            drawCalls?: number;
            triangles?: number;
            geometries?: number;
            textures?: number;
            estimatedVramMb?: number;
            fps?: number;
            sceneChildren?: number;
          } | null)()
        : null;
    const macroRef = r?.chennaiMacro as { getTelemetry?: () => { buildingCount?: number; roadCount?: number } } | undefined;
    const telemetry = typeof macroRef?.getTelemetry === 'function' ? macroRef.getTelemetry() : null;

    return {
      period:
        typeof refs.engine?.getChennaiPeriod === 'function'
          ? String((refs.engine.getChennaiPeriod as () => unknown)())
          : null,
      screen: typeof refs.engine?.getMode === 'function' ? String((refs.engine.getMode as () => unknown)()) : 'unknown',
      mode: typeof refs.engine?.getMode === 'function' ? String((refs.engine.getMode as () => unknown)()) : 'unknown',
      isChennaiMacroMode: true,
      worldKind: 'macro',
      playerPos: px !== null && pz !== null ? { x: px, z: pz } : null,
      playerLatLon: ll ? { lat: ll.lat, lon: ll.lon } : null,
      nearestRoadName: null,
      nearestDistrict: zone?.name ?? null,
      zoneId: zone?.id ?? null,
      zoneCode: zone?.code ?? null,
      gccZoneId: gccZone?.id ?? null,
      gccZoneName: gccZone?.name ?? null,
      gccWard: gccZone?.ward ?? null,
      neighbourhood: gccZone?.neighbourhood ?? null,
      isFringe: gccZone?.isFringe ?? null,
      loadedLayers: geoSources.map((s) => s.split('/').pop() || s),
      buildingCount: typeof telemetry?.buildingCount === 'number' ? telemetry.buildingCount : null,
      roadCount: typeof telemetry?.roadCount === 'number' ? telemetry.roadCount : null,
      vehicleCount: null,
      pedestrianCount: null,
      drawCalls: typeof info?.drawCalls === 'number' ? info.drawCalls : null,
      triangles: typeof info?.triangles === 'number' ? info.triangles : null,
      sceneChildren: typeof info?.sceneChildren === 'number' ? info.sceneChildren : null,
      rendererKind: typeof r?.kind === 'string' ? r.kind : null,
      isSoftwareGl: typeof r?.isSoftwareGl === 'boolean' ? r.isSoftwareGl : null,
      geoSources,
    };
  };
}
