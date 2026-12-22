import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, Minus, Plus, RotateCcw } from 'lucide-react';
import {
  type ChennaiMapBounds,
  type ChennaiMapViewTransform,
  type RealChennaiMapData,
  CHENNAI_NEIGHBOURHOODS,
  RAIL_ROUTE_COLORS,
  RAIL_ROUTE_LABELS,
  drawRealChennaiVectorLayer,
  getFitViewTransform,
  getOrBakeFullChennaiBaseCanvas,
  loadRealChennaiMapData,
  macroToMapPx,
  mapPxToMacro,
} from '../game/render/chennaiMap2D';
import type { OsmRailRouteId } from '../game/world/chennaiGeoLoader';

export function clampChennaiPanCenter(
  cx: number,
  cz: number,
  bounds: ChennaiMapBounds,
  marginWu = 4_000
): { cx: number; cz: number } {
  return {
    cx: Math.max(bounds.minX - marginWu, Math.min(bounds.maxX + marginWu, cx)),
    cz: Math.max(bounds.minZ - marginWu, Math.min(bounds.maxZ + marginWu, cz)),
  };
}

export interface RealChennaiMapFocusRequest {
  x: number;
  z: number;
  zoom: number;
  seq: number;
}

interface RealChennaiMapProps {
  /** Player / camera focus position in macro world units. */
  playerMacroX: number;
  playerMacroZ: number;
  /** Optional custom waypoint in macro world units. */
  waypointMacro: { x: number; z: number } | null;
  /** Optional external pan/zoom request (e.g. clicking a station or neighbourhood in sidebar). */
  focusRequest?: RealChennaiMapFocusRequest | null;
  /** Whether active mission or custom waypoint styling is used. */
  hasMissionWaypoint?: boolean;
  /** Historical era ('1987' hides Metro/MRTS; '2026' renders Blue/Green + Phase 2 Metro). */
  gamePeriod?: '1987' | '2026';
  /** Called when the user clicks (not drags) on the real Chennai map. */
  onPickCoordinate: (macroX: number, macroZ: number) => void;
  /** Called once the compiled real Chennai geodata finishes loading. */
  onDataLoaded?: (data: RealChennaiMapData) => void;
}

const RAIL_ROUTES_ORDER: readonly OsmRailRouteId[] = [
  'beach_tambaram',
  'central_arakkonam',
  'mrts',
  'suburban',
];

function computeScaleBar(scalePxPerWu: number, wuPerMeter: number): { widthPx: number; label: string } {
  const candidatesMeters = [250, 500, 1_000, 2_000, 5_000, 10_000];
  for (const meters of candidatesMeters) {
    const px = meters * wuPerMeter * scalePxPerWu;
    if (px >= 48 && px <= 135) {
      return {
        widthPx: px,
        label: meters >= 1_000 ? `${meters / 1_000} km` : `${meters} m`,
      };
    }
  }
  const fallbackM = 5_000;
  return {
    widthPx: Math.max(40, Math.min(140, fallbackM * wuPerMeter * scalePxPerWu)),
    label: '5 km',
  };
}

export const RealChennaiMap: React.FC<RealChennaiMapProps> = ({
  playerMacroX,
  playerMacroZ,
  waypointMacro,
  focusRequest,
  hasMissionWaypoint = false,
  gamePeriod = '1987',
  onPickCoordinate,
  onDataLoaded,
}) => {
  const [showMetroLayer, setShowMetroLayer] = useState(true);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mapData, setMapData] = useState<RealChennaiMapData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  // Camera state: offset center + zoom multiplier over full-city fit
  const [camera, setCamera] = useState<{ cx: number; cz: number; zoom: number }>({
    cx: 0,
    cz: 0,
    zoom: 1,
  });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startCx: number;
    startCz: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, startCx: 0, startCz: 0 });

  const [size, setSize] = useState<{ w: number; h: number }>({ w: 620, h: 580 });

  useEffect(() => {
    let alive = true;
    loadRealChennaiMapData('./geo')
      .then((data) => {
        if (!alive) return;
        if (!data) {
          setLoadFailed(true);
          return;
        }
        setMapData(data);
        setCamera({
          cx: (data.bounds.minX + data.bounds.maxX) * 0.5,
          cz: (data.bounds.minZ + data.bounds.maxZ) * 0.5,
          zoom: 1.05,
        });
        onDataLoaded?.(data);
      })
      .catch(() => {
        if (alive) setLoadFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [onDataLoaded]);

  useEffect(() => {
    if (!focusRequest || !mapData) return;
    const clamped = clampChennaiPanCenter(focusRequest.x, focusRequest.z, mapData.bounds);
    setCamera({
      cx: clamped.cx,
      cz: clamped.cz,
      zoom: Math.max(1, Math.min(18, focusRequest.zoom)),
    });
  }, [focusRequest, mapData]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  const getCurrentView = useCallback(
    (data: RealChennaiMapData, w: number, h: number, cam: { cx: number; cz: number; zoom: number }): ChennaiMapViewTransform => {
      const fit = getFitViewTransform(data.bounds, w, h);
      return {
        centerX: cam.cx,
        centerZ: cam.cz,
        scale: fit.scale * cam.zoom,
        rotationRad: 0,
        canvasWidth: w,
        canvasHeight: h,
      };
    },
    []
  );

  // Paint the map canvas cleanly whenever camera, data, size, or pins change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !mapData) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { w, h } = size;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const view = getCurrentView(mapData, w, h, camera);

    // Use baked crisp offscreen base when zoomed out for instant 60fps panning,
    // and live culled vector layer when zoomed in for razor-sharp street & rail curves.
    const showMetro = gamePeriod === '2026' && showMetroLayer;
    const baked = !showMetro && camera.zoom <= 1.85 ? getOrBakeFullChennaiBaseCanvas(mapData) : null;
    if (baked) {
      ctx.fillStyle = '#051523';
      ctx.fillRect(0, 0, w, h);

      // Map baked canvas world extent into current view
      const topLeftWorld = mapPxToMacro(0, 0, baked.view);
      const botRightWorld = mapPxToMacro(baked.canvas.width, baked.canvas.height, baked.view);
      const tl = macroToMapPx(topLeftWorld.x, topLeftWorld.z, view);
      const br = macroToMapPx(botRightWorld.x, botRightWorld.z, view);
      ctx.drawImage(baked.canvas, tl.x, tl.y, br.x - tl.x, br.y - tl.y);

      // Draw crisp upright station dots, landmarks & place labels on top
      const dotR = 2.4;
      for (let i = 0; i < mapData.railStations.length; i++) {
        const st = mapData.railStations[i];
        const p = macroToMapPx(st.x, st.z, view);
        if (p.x < -8 || p.x > w + 8 || p.y < -8 || p.y > h + 8) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
        ctx.fillStyle = '#07111a';
        ctx.fill();
        ctx.strokeStyle = RAIL_ROUTE_COLORS[st.route] ?? '#38bdf8';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // Re-run only labels + landmark overlay via lightweight pass
      drawOverlayLabelsAndPins(ctx, mapData, view, w, h);
    } else {
      drawRealChennaiVectorLayer(ctx, mapData, view, {
        showLabels: true,
        showStationDots: true,
        showLandmarks: true,
        showBoundaryOutline: true,
        showLocalRoads: true,
        radarStyle: false,
        showMetro,
        showPhase2Metro: showMetro,
      });

      // Show station names when zoomed into a neighbourhood
      if (camera.zoom >= 3.2) {
        ctx.save();
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const used: Array<[number, number]> = [];
        for (let i = 0; i < mapData.railStations.length; i++) {
          const st = mapData.railStations[i];
          if (!st.name) continue;
          const p = macroToMapPx(st.x, st.z, view);
          if (p.x < 8 || p.x > w - 40 || p.y < 10 || p.y > h - 10) continue;
          let collides = false;
          for (let j = 0; j < used.length; j++) {
            if (Math.abs(used[j][0] - p.x) < 62 && Math.abs(used[j][1] - p.y) < 14) {
              collides = true;
              break;
            }
          }
          if (collides) continue;
          used.push([p.x, p.y]);
          const shortName = st.name.length > 22 ? `${st.name.slice(0, 20)}…` : st.name;
          ctx.fillStyle = 'rgba(4, 12, 20, 0.85)';
          ctx.fillText(shortName, p.x + 6.5, p.y + 0.5);
          ctx.fillStyle = RAIL_ROUTE_COLORS[st.route] ?? '#38bdf8';
          ctx.fillText(shortName, p.x + 6, p.y);
        }
        ctx.restore();
      }
    }

    // Active GPS / mission waypoint pin
    if (waypointMacro) {
      const wp = macroToMapPx(waypointMacro.x, waypointMacro.z, view);
      const color = hasMissionWaypoint ? '#00e5ff' : '#ffd166';
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = hasMissionWaypoint ? 'rgba(0, 229, 255, 0.22)' : 'rgba(255, 209, 102, 0.24)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#04101a';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // Player / active focus dot
    const pl = macroToMapPx(playerMacroX, playerMacroZ, view);
    ctx.beginPath();
    ctx.arc(pl.x, pl.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 46, 136, 0.25)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pl.x, pl.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ff2e88';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Scale bar & North indicator inside bottom-left / top-left
    const wuPerM = mapData.meta.worldScale.macroWuPerMeter || 1.35;
    const bar = computeScaleBar(view.scale, wuPerM);
    const bx = 14;
    const by = h - 18;
    ctx.fillStyle = 'rgba(5, 14, 24, 0.8)';
    ctx.fillRect(bx - 6, by - 16, bar.widthPx + 12, 24);
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, by - 3);
    ctx.lineTo(bx, by + 2);
    ctx.lineTo(bx + bar.widthPx, by + 2);
    ctx.lineTo(bx + bar.widthPx, by - 3);
    ctx.stroke();
    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#cfe4ee';
    ctx.textAlign = 'center';
    ctx.fillText(bar.label, bx + bar.widthPx * 0.5, by - 8);

    ctx.restore();
  }, [mapData, size, camera, playerMacroX, playerMacroZ, waypointMacro, hasMissionWaypoint, getCurrentView, gamePeriod, showMetroLayer]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startCx: cameraRef.current.cx,
      startCz: cameraRef.current.cz,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || !mapData) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
    }
    if (dragRef.current.moved) {
      const view = getCurrentView(mapData, size.w, size.h, cameraRef.current);
      const clamped = clampChennaiPanCenter(
        dragRef.current.startCx - dx / view.scale,
        dragRef.current.startCz - dy / view.scale,
        mapData.bounds
      );
      setCamera((prev) => ({
        ...prev,
        cx: clamped.cx,
        cz: clamped.cz,
      }));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasDrag = dragRef.current.moved;
    dragRef.current.active = false;
    dragRef.current.moved = false;
    if (!wasDrag && mapData && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const view = getCurrentView(mapData, size.w, size.h, cameraRef.current);
      const world = mapPxToMacro(px, py, view);
      onPickCoordinate(world.x, world.z);
    }
  };

  // Native { passive: false } wheel listener so zooming never triggers Chrome passive warnings or scrolls PauseModal
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !mapData) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY < 0 ? 1.25 : 0.8;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const curView = getCurrentView(mapData, size.w, size.h, cameraRef.current);
      const anchor = mapPxToMacro(px, py, curView);

      setCamera((prev) => {
        const nextZoom = Math.max(0.85, Math.min(18, prev.zoom * factor));
        const fit = getFitViewTransform(mapData.bounds, size.w, size.h);
        const nextScale = fit.scale * nextZoom;
        const clamped = clampChennaiPanCenter(
          anchor.x - (px - size.w * 0.5) / nextScale,
          anchor.z - (py - size.h * 0.5) / nextScale,
          mapData.bounds
        );
        return {
          zoom: nextZoom,
          cx: clamped.cx,
          cz: clamped.cz,
        };
      });
    };
    canvas.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', onNativeWheel);
    };
  }, [mapData, size.w, size.h, getCurrentView]);

  const resetView = () => {
    if (!mapData) return;
    setCamera({
      cx: (mapData.bounds.minX + mapData.bounds.maxX) * 0.5,
      cz: (mapData.bounds.minZ + mapData.bounds.maxZ) * 0.5,
      zoom: 1.05,
    });
  };

  const zoomBy = (factor: number) => {
    setCamera((prev) => ({
      ...prev,
      zoom: Math.max(0.85, Math.min(18, prev.zoom * factor)),
    }));
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={containerRef}
        className="relative w-full h-[500px] sm:h-[560px] border border-[#00e5ff]/35 bg-[#051523] overflow-hidden select-none overscroll-contain"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            dragRef.current.active = false;
          }}
          className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
        />

        {!mapData && !loadFailed && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#051523]/90 text-xs font-mono-num text-[#8aa4b5]">
            Loading Greater Chennai geodata…
          </div>
        )}

        {loadFailed && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#051523]/95 text-xs font-mono-num text-amber-300 px-4 text-center">
            Offline geodata unavailable — check public/geo/ layers.
          </div>
        )}

        {/* Top-left badge */}
        <div className="absolute top-3 left-3 pointer-events-none flex items-center gap-2 bg-[#04101a]/88 border border-[#00e5ff]/30 px-2.5 py-1 text-[10px] font-mono-num text-[#cfe4ee]">
          <Compass className="w-3.5 h-3.5 text-[#ffd166]" />
          <span>GREATER CHENNAI · {mapData ? `${Math.round(mapData.meta.boundary.areaKm2)} km²` : '444 km²'}</span>
          {mapData && !mapData.isOfflineFallback && (
            <span className="text-[#00e5ff]">
              · {mapData.roads.length.toLocaleString()} roads · {mapData.railStations.length} stations
            </span>
          )}
        </div>

        {/* Zoom Controls */}
        <div className="absolute top-3 right-3 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => zoomBy(1.4)}
            title="Zoom in"
            aria-label="Zoom in"
            className="w-8 h-8 flex items-center justify-center bg-[#071624]/92 hover:bg-[#102b44] border border-[#00e5ff]/35 text-[#eef6f8] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => zoomBy(1 / 1.4)}
            title="Zoom out"
            aria-label="Zoom out"
            className="w-8 h-8 flex items-center justify-center bg-[#071624]/92 hover:bg-[#102b44] border border-[#00e5ff]/35 text-[#eef6f8] cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={resetView}
            title="Fit full Chennai city"
            aria-label="Reset map view"
            className="w-8 h-8 flex items-center justify-center bg-[#071624]/92 hover:bg-[#102b44] border border-[#00e5ff]/35 text-[#00e5ff] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Legend inside bottom-right (includes Metro toggle & Phase 2 dashed in 2026 mode) */}
        <div className="absolute bottom-3 right-3 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 bg-[#04101a]/88 border border-white/10 px-2.5 py-1.5 text-[10px] font-mono-num text-[#b8cfd9] max-w-[75%]">
          {RAIL_ROUTES_ORDER.filter((r) => gamePeriod === '2026' || r !== 'mrts').map((r) => (
            <span key={r} className="inline-flex items-center gap-1 whitespace-nowrap pointer-events-none">
              <span
                className="inline-block w-3 h-[2px]"
                style={{ backgroundColor: RAIL_ROUTE_COLORS[r] }}
              />
              {RAIL_ROUTE_LABELS[r]}
            </span>
          ))}
          {gamePeriod === '2026' && (
            <>
              <button
                type="button"
                onClick={() => setShowMetroLayer((v) => !v)}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 border cursor-pointer whitespace-nowrap ${
                  showMetroLayer
                    ? 'border-[#3281c4] bg-[#3281c4]/25 text-sky-100'
                    : 'border-white/15 bg-white/5 text-slate-400'
                }`}
              >
                <span className="inline-block w-2.5 h-[2px] bg-[#3281c4]" />
                Metro {showMetroLayer ? 'ON' : 'OFF'}
              </button>
              {showMetroLayer && (
                <>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap pointer-events-none">
                    <span className="inline-block w-3 h-[2px] bg-[#16a34a]" />
                    Green
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap pointer-events-none">
                    <span className="inline-block w-3 h-[2px] border-t-2 border-dashed border-[#a855f7]" />
                    Ph2 UC
                  </span>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

function drawOverlayLabelsAndPins(
  ctx: CanvasRenderingContext2D,
  data: RealChennaiMapData,
  view: ChennaiMapViewTransform,
  w: number,
  h: number
): void {
  const labels: Array<{ text: string; wx: number; wz: number; isSea?: boolean }> = [];
  const usedCoords: Array<[number, number]> = [];

  for (const area of CHENNAI_NEIGHBOURHOODS) {
    labels.push({
      text: area.name.split(' & ')[0].toUpperCase(),
      wx: area.x,
      wz: area.z,
    });
  }
  for (const lm of Object.values(data.meta.landmarks)) {
    const shortName = lm.name.toUpperCase();
    if (!labels.some((l) => Math.hypot(l.wx - lm.x, l.wz - lm.z) < 1_600)) {
      labels.push({ text: shortName, wx: lm.x, wz: lm.z });
    }
  }
  // Place Bay of Bengal label east of the loaded city bounds shoreline
  labels.push({
    text: 'BAY OF BENGAL',
    wx: data.bounds.maxX - 1_100,
    wz: (data.bounds.minZ + data.bounds.maxZ) * 0.5,
    isSea: true,
  });

  ctx.save();
  ctx.font = '700 9.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < labels.length; i++) {
    const { text, wx, wz, isSea } = labels[i];
    const p = macroToMapPx(wx, wz, view);
    if (p.x < 16 || p.x > w - 16 || p.y < 14 || p.y > h - 14) continue;
    if (usedCoords.some(([ux, uy]) => Math.abs(ux - p.x) < 68 && Math.abs(uy - p.y) < 16)) {
      continue;
    }
    usedCoords.push([p.x, p.y]);
    ctx.fillStyle = 'rgba(4, 12, 20, 0.85)';
    ctx.fillText(text, p.x + 1, p.y + 1);
    ctx.fillStyle = isSea ? 'rgba(56, 189, 248, 0.78)' : 'rgba(220, 236, 244, 0.84)';
    ctx.fillText(text, p.x, p.y);
  }

  // Hero Landmark pins
  const lms = Object.values(data.meta.landmarks);
  for (let i = 0; i < lms.length; i++) {
    const lm = lms[i];
    const p = macroToMapPx(lm.x, lm.z, view);
    if (p.x < -12 || p.x > w + 12 || p.y < -12 || p.y > h + 12) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#07111a';
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd166';
    ctx.fill();
  }
  ctx.restore();
}
