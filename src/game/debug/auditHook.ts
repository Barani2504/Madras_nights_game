/**
 * src/game/debug/auditHook.ts — Read-only runtime audit hook for `?audit=1` (AUDIT-ONLY).
 * Does not mutate any engine, renderer, or game state.
 */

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
  loadedLayers: string[];
  buildingCount: number | null;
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
  const w = window as unknown as Record<string, unknown>;
  w.__MARINA_AUDIT_BIND__ = (engine: unknown, renderer: unknown) => {
    refs.engine = (engine as Record<string, unknown>) ?? null;
    refs.renderer = (renderer as Record<string, unknown>) ?? null;
  };
  w.__MARINA_AUDIT__ = (): MarinaAuditSnapshot => {
    const geoSources =
      typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function'
        ? performance
            .getEntriesByType('resource')
            .map((e) => e.name)
            .filter((n) => n.includes('/geo/'))
        : [];
    return {
      period:
        typeof refs.engine?.getChennaiPeriod === 'function'
          ? String((refs.engine.getChennaiPeriod as () => unknown)())
          : null,
      screen: typeof refs.engine?.getMode === 'function' ? String((refs.engine.getMode as () => unknown)()) : 'unknown',
      mode: typeof refs.engine?.getMode === 'function' ? String((refs.engine.getMode as () => unknown)()) : 'unknown',
      isChennaiMacroMode: true,
      worldKind: 'macro',
      playerPos: null,
      playerLatLon: null,
      nearestRoadName: null,
      nearestDistrict: null,
      loadedLayers: geoSources.map((s) => s.split('/').pop() || s),
      buildingCount: null,
      vehicleCount: null,
      pedestrianCount: null,
      drawCalls: null,
      triangles: null,
      sceneChildren: null,
      rendererKind: typeof refs.renderer?.kind === 'string' ? refs.renderer.kind : null,
      isSoftwareGl: typeof refs.renderer?.isSoftwareGl === 'boolean' ? refs.renderer.isSoftwareGl : null,
      geoSources,
    };
  };
}
