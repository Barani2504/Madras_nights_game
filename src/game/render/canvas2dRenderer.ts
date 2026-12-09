import {
  LoadedAtlas,
  angleToCardinal,
  resolveCharacterFrame,
  resolveVehicleFrame,
} from '../assets';
import {
  NpcEntity,
  RenderWorldState,
  VehicleEntity,
  lerp,
  lerpAngle,
} from '../simTypes';
import { BuildingRect, DistrictId } from '../types';
import {
  BAY_EAST_X,
  BUILDINGS,
  DISTRICT_SPLIT_X,
  DISTRICT_SPLIT_Y,
  FILM_REELS,
  LANDMARKS,
  LAUNDRY_LINES,
  PALM_TREES,
  ROADS,
  SEA_START_Y,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';
import {
  BuildingGeometry,
  CHARACTER_HEIGHT,
  DEFAULT_DEPTH_CONFIG,
  Depth25Config,
  FLAT_DEPTH_CONFIG,
  SunLight,
  WINDOW_GROUP_COOL,
  WINDOW_GROUP_DARK,
  WINDOW_GROUP_WARM,
  computeBuildingGeometry,
  ellipsePoly,
  entitySlices,
  forEachWindow,
  liftOffset,
  mixRgb,
  projectPoint,
  rectInView,
  rgbToCss,
  scaleRgb,
  shadowOffset,
  sunFromClock,
  vehicleBodyHeight,
  wallBaseColor,
  wallPoint,
  wallSubQuad,
} from './depth25d';
import { renderEnvironmentAmbient, renderLightingLayer } from './lighting';
import { Renderer, ViewportSize } from './renderer';

export class Canvas2DRenderer implements Renderer {
  public readonly kind = 'canvas2d' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly atlas: LoadedAtlas | null;
  private readonly patterns = new Map<string, CanvasPattern | null>();
  private viewW = 1280;
  private viewH = 720;

  // ── 2.5D depth state (recomputed every frame) ──
  private depthOn = true;
  private depthCfg: Depth25Config = DEFAULT_DEPTH_CONFIG;
  private sun: SunLight = sunFromClock(12);
  private night = 0.5;
  /** Camera ground point used by the perspective projection (screen centre + tilt). */
  private pcx = 0;
  private pcy = 0;
  private readonly geoCache: Array<{ b: BuildingRect; g: BuildingGeometry }> = [];
  private darkSource: HTMLCanvasElement | null = null;
  private readonly scratchPoly: number[] = [];

  constructor(canvas: HTMLCanvasElement, atlas?: LoadedAtlas) {
    this.canvas = canvas;
    this.atlas = atlas ?? null;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize Canvas 2D context');
    }
    this.ctx = context;
    this.ctx.imageSmoothingEnabled = false;
    if (this.atlas) {
      this.prebakeTilePatterns();
    }
  }

  private prebakeTilePatterns(): void {
    if (!this.atlas) return;
    const tileKeys = [
      'tile_water_0',
      'tile_water_1',
      'tile_road_h',
      'tile_road_v',
      'tile_road_plain',
      'tile_ground_harbour_row',
      'tile_ground_old_town',
      'tile_ground_film_street',
      'tile_ground_marina_hills',
      'tile_roof_harbour_row',
      'tile_roof_old_town',
      'tile_roof_film_street',
      'tile_roof_marina_hills',
      'tile_seawall',
    ];
    for (const key of tileKeys) {
      const entry = this.atlas.descriptor.frames[key];
      if (!entry) continue;
      const tileCanvas = document.createElement('canvas');
      tileCanvas.width = entry.frame.w;
      tileCanvas.height = entry.frame.h;
      const tctx = tileCanvas.getContext('2d');
      if (!tctx) continue;
      tctx.imageSmoothingEnabled = false;
      tctx.drawImage(
        this.atlas.source,
        entry.frame.x,
        entry.frame.y,
        entry.frame.w,
        entry.frame.h,
        0,
        0,
        entry.frame.w,
        entry.frame.h
      );
      this.patterns.set(key, this.ctx.createPattern(tileCanvas, 'repeat'));
    }
  }

  private drawSprite(
    ctx: CanvasRenderingContext2D,
    frameName: string,
    cx: number,
    cy: number,
    scaleX = 1,
    scaleY = 1,
    rotation = 0,
    dark = false
  ): boolean {
    if (!this.atlas) return false;
    const entry = this.atlas.descriptor.frames[frameName];
    if (!entry) return false;
    const { x, y, w, h } = entry.frame;
    ctx.save();
    ctx.translate(cx, cy);
    if (rotation !== 0) ctx.rotate(rotation);
    if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
    ctx.imageSmoothingEnabled = false;
    const src = dark ? this.getDarkSource() : this.atlas.source;
    ctx.drawImage(src, x, y, w, h, -w / 2, -h / 2, w, h);
    ctx.restore();
    return true;
  }

  /** Lazily bakes a shadowed copy of the atlas used for the lower "body" slices of stacked sprites. */
  private getDarkSource(): CanvasImageSource {
    if (!this.atlas) throw new Error('atlas missing');
    if (this.darkSource) return this.darkSource;
    const src = this.atlas.source;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const cctx = c.getContext('2d');
    if (!cctx) {
      this.darkSource = c;
      return c;
    }
    cctx.imageSmoothingEnabled = false;
    cctx.drawImage(src, 0, 0);
    cctx.globalCompositeOperation = 'source-atop';
    cctx.fillStyle = 'rgba(8, 14, 28, 0.56)';
    cctx.fillRect(0, 0, c.width, c.height);
    this.darkSource = c;
    return c;
  }

  public resize(width: number, height: number, dpr: number): void {
    this.viewW = Math.max(320, Math.floor(width));
    this.viewH = Math.max(240, Math.floor(height));
    this.canvas.width = Math.floor(this.viewW * dpr);
    this.canvas.height = Math.floor(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  public getViewportSize(): ViewportSize {
    return { width: this.viewW, height: this.viewH };
  }

  public dispose(): void {
    this.patterns.clear();
  }

  public render(state: RenderWorldState, alpha: number): void {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;
    const t = Math.max(0, Math.min(1, alpha));

    ctx.fillStyle = '#040a11';
    ctx.fillRect(0, 0, w, h);

    // Deterministic sinusoidal camera shake jitter (zero Math.random)
    const camX = lerp(state.cam.prevX, state.cam.x, t);
    const camY = lerp(state.cam.prevY, state.cam.y, t);
    const shakeAmt = state.settings.screenShake === false ? 0 : state.cam.shake;
    const shakeX = shakeAmt > 0 ? Math.sin(state.worldTime * 97.3) * shakeAmt : 0;
    const shakeY = shakeAmt > 0 ? Math.cos(state.worldTime * 83.7) * shakeAmt : 0;

    const camLeft = camX - w / 2 + shakeX;
    const camTop = camY - h / 2 + shakeY;

    // 2.5D: perspective camera hovering above the screen centre (tilted slightly north)
    this.depthOn = state.settings.depth25d !== false;
    this.depthCfg = this.depthOn ? DEFAULT_DEPTH_CONFIG : FLAT_DEPTH_CONFIG;
    this.sun = sunFromClock(state.environment.clockHours, state.environment.weather);
    this.night = state.environment.nightLightStrength;
    this.pcx = camLeft + w / 2;
    this.pcy = camTop + h / 2 + this.depthCfg.tiltY;

    ctx.save();
    ctx.translate(-camLeft, -camTop);

    // 1. Marina Bay Water Tiles & Seawall
    this.renderBayAndCoast(ctx, state.worldTime);

    // 2. District Ground Tiles (32x32 pixel-art pavements)
    this.renderDistrictGrounds(ctx);

    // 3. Wet Asphalt Roads (32x32 road tiles + wet sheen)
    this.renderRoads(ctx, state.environment.wetness, camLeft, camTop, w, h);

    // 4. Puddle Ripples & Skid Marks
    this.renderPuddleRipples(ctx, state, camLeft, camTop, w, h);
    ctx.lineWidth = 3;
    for (const s of state.skids) {
      ctx.strokeStyle = `rgba(4, 10, 17, ${s.alpha})`;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }

    // 5. Stunt Ramps, Shop Entrances, Police Spike Strips & Hidden Film Reels
    this.renderStuntRampsAndReels(ctx, state);
    this.renderShopEntrances(ctx, state, camLeft, camTop, w, h);
    this.renderSpikeStrips(ctx, state, camLeft, camTop, w, h);

    // 6. Active Objective Beacon
    this.renderObjectiveMarker(ctx, state);

    // 6b. 2.5D ground pass: cast shadows, wall faces with windows, wall decals & contact shadows
    this.renderBuildingBase(ctx, camLeft, camTop, w, h);
    this.renderPropShadows(ctx, state, camLeft, camTop, w, h);
    this.renderEntityShadows(ctx, state, t, camLeft, camTop, w, h);

    // 7. Downed Bodies (death animation sprites)
    for (const body of state.downedBodies) {
      if (
        body.x < camLeft - 48 ||
        body.x > camLeft + w + 48 ||
        body.y < camTop - 48 ||
        body.y > camTop + h + 48
      ) {
        continue;
      }
      ctx.globalAlpha = Math.min(1, body.life / 1.5);
      this.drawSprite(ctx, `char_${body.variant}_death_0`, body.x, body.y, 1.15, 1.15);
    }
    ctx.globalAlpha = 1;

    // 8. Interpolated Pre-Rotated 16-Angle Vehicles
    for (const v of state.vehicles) {
      const vx = lerp(v.prevX, v.x, t);
      const vy = lerp(v.prevY, v.y, t);
      if (
        vx < camLeft - 120 ||
        vx > camLeft + w + 120 ||
        vy < camTop - 120 ||
        vy > camTop + h + 120
      ) {
        continue;
      }
      this.renderVehicle(ctx, v, vx, vy, lerpAngle(v.prevAngle, v.angle, t));
    }

    // 9. Interpolated Animated NPCs & Player (when on foot)
    for (const npc of state.npcs) {
      const nx = lerp(npc.prevX, npc.x, t);
      const ny = lerp(npc.prevY, npc.y, t);
      if (nx < camLeft - 60 || nx > camLeft + w + 60 || ny < camTop - 60 || ny > camTop + h + 60) {
        continue;
      }
      this.renderNpc(ctx, npc, nx, ny, lerpAngle(npc.prevAngle, npc.angle, t));
    }

    if (state.mode !== 'TITLE_DEMO' && state.player.vehicleId === null) {
      this.renderPlayer(ctx, state, t);
    }

    // 10. Molotov Fire Zones, Thrown Projectiles, Interpolated Bullets & Sprite Particles
    if (state.fireZones) {
      for (const fz of state.fireZones) {
        const lifeRatio = Math.max(0, Math.min(1, fz.life / fz.maxLife));
        const flicker = 0.88 + Math.sin(state.worldTime * 19 + fz.x) * 0.12;
        ctx.save();
        ctx.globalAlpha = 0.42 * lifeRatio * flicker;
        ctx.fillStyle = '#ff6b35';
        ctx.beginPath();
        ctx.arc(fz.x, fz.y, fz.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.65 * lifeRatio * flicker;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(fz.x, fz.y, fz.radius * 0.56, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.thrownProjectiles) {
      for (const pr of state.thrownProjectiles) {
        const py = pr.y - pr.z * 0.55;
        ctx.save();
        ctx.fillStyle = 'rgba(4, 10, 17, 0.45)';
        ctx.beginPath();
        ctx.ellipse(pr.x, pr.y + 4, 6, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        if (pr.kind === 'molotov') {
          ctx.fillStyle = '#ff9e3d';
          ctx.beginPath();
          ctx.arc(pr.x, py, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffd166';
          ctx.beginPath();
          ctx.arc(pr.x + 2, py - 4, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(pr.x, py, 5, 0, Math.PI * 2);
          ctx.fill();
          if (Math.sin(state.worldTime * 22) > 0) {
            ctx.fillStyle = '#ff3b5c';
            ctx.beginPath();
            ctx.arc(pr.x, py, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    for (const b of state.bullets) {
      const bx = lerp(b.prevX, b.x, t);
      const by = lerp(b.prevY, b.y, t);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - b.vx * 0.025, by - b.vy * 0.025);
      ctx.stroke();
    }
    this.renderParticles(ctx, state);

    // 11. Rooftops (perspective-scaled), rooftop props & hanging neon signs — drawn over entities
    for (const entry of this.geoCache) {
      this.renderBuildingRoof(ctx, entry.b, entry.g);
    }

    // 12. Laundry Lines, Coastal Palm Trees & Marina Lighthouse
    this.renderCityDetails(ctx, state.worldTime);

    // 13. Dynamic Lighting Layer (streetlamps, neon bloom, wet reflections, headlights, sirens, muzzle flashes, lighthouse beam)
    renderLightingLayer(ctx, state, t, camLeft, camTop, w, h);

    // 14. Player Waypoint Arrow
    if (state.mode === 'PLAYING') {
      this.renderWaypointArrow(ctx, state, t);
    }

    ctx.restore();

    // 15. Continuous Day/Night & Weather Ambient Tint
    renderEnvironmentAmbient(ctx, state.environment, w, h);

    // 16. Screen-space Monsoon Rain
    this.renderRain(ctx, state);

    // 17. Aim Reticle
    if (
      state.mode === 'PLAYING' &&
      state.player.vehicleId === null &&
      (state.mouseScreenX > 0 || state.mouseScreenY > 0)
    ) {
      this.renderReticle(ctx, state.mouseScreenX, state.mouseScreenY);
    }
  }

  private renderBayAndCoast(ctx: CanvasRenderingContext2D, worldTime: number): void {
    const waterKey = Math.floor(worldTime * 2) % 2 === 0 ? 'tile_water_0' : 'tile_water_1';
    const waterPat = this.patterns.get(waterKey);
    ctx.fillStyle = waterPat ?? '#092230';
    ctx.fillRect(0, SEA_START_Y - 12, WORLD_WIDTH, WORLD_HEIGHT - SEA_START_Y + 200);
    ctx.fillRect(BAY_EAST_X, 0, WORLD_WIDTH - BAY_EAST_X + 200, WORLD_HEIGHT);

    const seawallPat = this.patterns.get('tile_seawall');
    ctx.fillStyle = seawallPat ?? '#253947';
    ctx.fillRect(120, SEA_START_Y - 16, BAY_EAST_X - 120, 22);
  }

  private renderDistrictGrounds(ctx: CanvasRenderingContext2D): void {
    const drawZone = (district: DistrictId, x: number, y: number, w: number, h: number) => {
      const pat = this.patterns.get(`tile_ground_${district}`);
      ctx.fillStyle = pat ?? '#0e1924';
      ctx.fillRect(x, y, w, h);
    };
    // Old Town (NW), Film Street (NE), Harbour Row (SW), Marina Hills (SE)
    drawZone('old_town', 120, 140, DISTRICT_SPLIT_X - 120, DISTRICT_SPLIT_Y - 140);
    drawZone('film_street', DISTRICT_SPLIT_X, 140, BAY_EAST_X - DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y - 140);
    drawZone('harbour_row', 120, DISTRICT_SPLIT_Y, DISTRICT_SPLIT_X - 120, SEA_START_Y - DISTRICT_SPLIT_Y);
    drawZone('marina_hills', DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y, BAY_EAST_X - DISTRICT_SPLIT_X, SEA_START_Y - DISTRICT_SPLIT_Y);
  }

  private renderRoads(
    ctx: CanvasRenderingContext2D,
    wetness: number,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    const patH = this.patterns.get('tile_road_h');
    const patV = this.patterns.get('tile_road_v');

    for (const r of ROADS) {
      if (
        r.x + r.w < camLeft - 40 ||
        r.x > camLeft + w + 40 ||
        r.y + r.h < camTop - 40 ||
        r.y > camTop + h + 40
      ) {
        continue;
      }
      // Raised sidewalk curb border
      ctx.fillStyle = '#253848';
      ctx.fillRect(r.x - 10, r.y - 10, r.w + 20, r.h + 20);
      ctx.fillStyle = (r.orientation === 'h' ? patH : patV) ?? '#101822';
      ctx.fillRect(r.x, r.y, r.w, r.h);

      // Wet-road specular sheen modulated by monsoon wetness
      if (wetness > 0.1) {
        ctx.fillStyle = `rgba(0, 229, 255, ${(0.045 * wetness).toFixed(3)})`;
        ctx.fillRect(r.x + 8, r.y + 8, r.w - 16, r.h - 16);
      }
    }
  }

  private renderPuddleRipples(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (const rp of state.puddleRipples) {
      if (rp.x < camLeft - 32 || rp.x > camLeft + w + 32 || rp.y < camTop - 32 || rp.y > camTop + h + 32) {
        continue;
      }
      const prog = 1 - rp.life / rp.maxLife;
      const scale = 0.25 + prog * 1.1;
      ctx.globalAlpha = (1 - prog) * 0.65 * state.environment.wetness;
      if (!this.drawSprite(ctx, 'fx_puddle_ripple', rp.x, rp.y, scale, scale)) {
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 12 * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  private renderStuntRampsAndReels(ctx: CanvasRenderingContext2D, state: RenderWorldState): void {
    for (const ramp of STUNT_RAMPS) {
      const done = state.save.completedJumps.includes(ramp.id);
      const frame = done ? 'prop_ramp_done' : 'prop_ramp_todo';
      if (!this.drawSprite(ctx, frame, ramp.x, ramp.y, ramp.length / 64, ramp.width / 44, ramp.angle)) {
        ctx.save();
        ctx.translate(ramp.x, ramp.y);
        ctx.rotate(ramp.angle);
        ctx.fillStyle = done ? '#1a3a45' : '#2c2218';
        ctx.fillRect(-ramp.length / 2, -ramp.width / 2, ramp.length, ramp.width);
        ctx.restore();
      }
    }

    for (const reel of FILM_REELS) {
      if (state.save.collectedReels.includes(reel.id)) continue;
      const pulse = 1 + Math.sin(state.worldTime * 5 + reel.x) * 0.14;
      if (!this.drawSprite(ctx, 'prop_film_reel', reel.x, reel.y, pulse, pulse)) {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(reel.x, reel.y, 9 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private renderShopEntrances(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (const shop of state.shops) {
      if (shop.x < camLeft - 90 || shop.x > camLeft + w + 90 || shop.y < camTop - 90 || shop.y > camTop + h + 90) {
        continue;
      }
      const pulse = 0.72 + Math.sin(state.worldTime * 3.4 + shop.x * 0.02) * 0.24;
      ctx.save();
      ctx.translate(shop.x, shop.y);
      ctx.fillStyle = shop.accent;
      ctx.globalAlpha = 0.16 * pulse;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = shop.accent;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = shop.accent;
      ctx.font = '700 8px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(shop.kind.toUpperCase(), 0, -28);
      ctx.restore();
    }
  }

  private renderSpikeStrips(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (const strip of state.spikeStrips) {
      if (
        strip.x < camLeft - 120 ||
        strip.x > camLeft + w + 120 ||
        strip.y < camTop - 120 ||
        strip.y > camTop + h + 120
      ) {
        continue;
      }
      ctx.save();
      ctx.translate(strip.x, strip.y);
      ctx.rotate(strip.angle);
      ctx.globalAlpha = strip.triggered ? 0.42 : 0.95;

      // Dark metallic bar
      ctx.fillStyle = '#1b2733';
      ctx.fillRect(-strip.length / 2, -strip.width / 2, strip.length, strip.width);
      ctx.strokeStyle = strip.triggered ? '#546b7d' : '#ff9e3d';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-strip.length / 2, -strip.width / 2, strip.length, strip.width);

      // Steel tire-shredding teeth
      ctx.fillStyle = '#e6f1f5';
      for (let sx = -strip.length / 2 + 6; sx < strip.length / 2 - 4; sx += 10) {
        ctx.fillRect(sx, -4, 4, 8);
      }

      // Blinking hazard end beacons
      if (!strip.triggered && Math.sin(state.worldTime * 12) > 0) {
        ctx.fillStyle = '#ff3b5c';
        ctx.fillRect(-strip.length / 2 - 4, -5, 5, 10);
        ctx.fillRect(strip.length / 2 - 1, -5, 5, 10);
      }
      ctx.restore();
    }
  }

  private renderObjectiveMarker(ctx: CanvasRenderingContext2D, state: RenderWorldState): void {
    const wp = state.waypoint;
    if (!wp) return;
    const isCustom = !state.hasActiveMission && state.hasCustomWaypoint;
    const pulse = (state.worldTime * 2.2) % 1;
    const color = isCustom ? '#ffd166' : '#00e5ff';

    ctx.save();
    ctx.translate(wp.x, wp.y);

    ctx.strokeStyle = color;
    ctx.globalAlpha = 1 - pulse;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 22 + pulse * 42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.25;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private renderVehicle(
    ctx: CanvasRenderingContext2D,
    v: VehicleEntity,
    vx: number,
    vy: number,
    angle: number
  ): void {
    const spec = VEHICLE_SPECS[v.kind];
    const scale = v.airTimer > 0 ? 1 + Math.sin((v.airTimer / 0.85) * Math.PI) * 0.34 : 1;
    const frameKey = resolveVehicleFrame(v.kind, angle, 16);

    const air = v.airTimer > 0 ? Math.sin((v.airTimer / 0.85) * Math.PI) : 0;
    const bodyH = vehicleBodyHeight(v.kind);
    const drawn = this.depthOn
      ? this.drawStacked(ctx, frameKey, vx, vy, bodyH, 5, scale, 0, air * 46)
      : this.drawSprite(ctx, frameKey, vx, vy, scale, scale, 0);
    if (!drawn) {
      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(angle);
      ctx.fillStyle = spec.primaryColor;
      ctx.fillRect(-spec.length / 2, -spec.width / 2, spec.length, spec.width);
      ctx.restore();
    }

    if (v.hitFlash > 0) {
      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(-spec.length / 2, -spec.width / 2, spec.length, spec.width);
      ctx.restore();
    }
  }

  private renderNpc(
    ctx: CanvasRenderingContext2D,
    npc: NpcEntity,
    nx: number,
    ny: number,
    angle: number
  ): void {
    ctx.save();
    ctx.translate(nx, ny);

    // Stealth Guard Vision Cone
    if (npc.isStealthGuard) {
      const range = npc.visionRange ?? 215;
      const halfAngle = npc.visionHalfAngle ?? 0.54;
      const alert = npc.alertLevel ?? 0;
      const coneColor =
        alert > 60
          ? 'rgba(255, 46, 136, 0.28)'
          : alert > 10
            ? 'rgba(255, 158, 61, 0.26)'
            : 'rgba(0, 229, 255, 0.17)';
      const strokeColor =
        alert > 60 ? '#ff2e88' : alert > 10 ? '#ff9e3d' : 'rgba(0, 229, 255, 0.55)';
      ctx.fillStyle = coneColor;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, range, angle - halfAngle, angle + halfAngle);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Sniper Laser Telegraph Sight
    if (npc.archetype === 'sniper' && (npc.sniperCharge ?? 0) > 0.05) {
      const charge = Math.min(1, (npc.sniperCharge ?? 0) / 1.15);
      ctx.strokeStyle = `rgba(255, 46, 136, ${(0.35 + charge * 0.6).toFixed(2)})`;
      ctx.lineWidth = 1.2 + charge * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * 440, Math.sin(angle) * 440);
      ctx.stroke();
    }

    if (npc.role === 'boss' && npc.windupTimer > 0) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 22 + npc.windupTimer * 24, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (npc.isVip) {
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.isFollowTarget) {
      ctx.strokeStyle = '#ff2e88';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.role === 'enemy' || npc.role === 'boss') {
      ctx.strokeStyle = npc.role === 'boss' ? '#ffd166' : 'rgba(255, 59, 92, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, npc.role === 'boss' ? 20 : 14, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.role === 'ally') {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.role === 'civilian' && npc.pedState === 'call_police') {
      ctx.strokeStyle = '#ff3b5c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ff3b5c';
      ctx.font = '700 10px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -20);
    } else if (npc.role === 'civilian' && npc.pedState === 'cower') {
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    const variant =
      npc.spriteVariant ??
      (npc.role === 'boss'
        ? 'boss_rathnavel'
        : npc.role === 'police'
          ? 'police'
          : npc.role === 'ally'
            ? 'ally'
            : npc.role === 'enemy'
              ? 'enemy_guard'
              : 'civilian_a');
    const dir = angleToCardinal(angle);
    const moving = Math.hypot(npc.vx, npc.vy) > 12;
    const animState =
      npc.hitFlash > 0
        ? 'hurt'
        : (npc.shootAnimTimer ?? 0) > 0
          ? 'shoot'
          : moving
            ? 'walk'
            : 'idle';
    const frameKey = resolveCharacterFrame(variant, animState, dir, npc.walkCycle ?? 0);
    const scale = npc.role === 'boss' ? 1.35 : 1.15;

    if (this.depthOn) {
      this.drawStacked(ctx, frameKey, nx, ny - 4, CHARACTER_HEIGHT * (scale / 1.15), 3, scale);
    } else {
      this.drawSprite(ctx, frameKey, nx, ny - 4, scale, scale);
    }

    if (npc.hasUmbrella) {
      const idx = (npc.umbrellaIndex ?? 0) % 6;
      const lo = this.depthOn
        ? liftOffset(nx, ny, CHARACTER_HEIGHT + 12, this.pcx, this.pcy, this.depthCfg)
        : { x: 0, y: 0 };
      this.drawSprite(ctx, `prop_umbrella_${idx}`, nx + lo.x, ny - 6 + lo.y, 1.05, 1.05);
    }
  }

  private renderPlayer(ctx: CanvasRenderingContext2D, state: RenderWorldState, alpha: number): void {
    const p = state.player;
    const px = lerp(p.prevX, p.x, alpha);
    const py = lerp(p.prevY, p.y, alpha);
    const pAngle = lerpAngle(p.prevAngle, p.angle, alpha);

    ctx.save();
    ctx.translate(px, py);
    const dodging = (p.dodgeTimer ?? 0) > 0;
    ctx.strokeStyle = dodging ? '#00e5ff' : 'rgba(0, 229, 255, 0.55)';
    ctx.lineWidth = dodging ? 3.2 : 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, dodging ? 19 : 15, 0, Math.PI * 2);
    ctx.stroke();
    if (dodging) {
      ctx.fillStyle = 'rgba(0, 229, 255, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fill();
    }

    if (p.meleeSwingTimer > 0) {
      ctx.rotate(pAngle);
      ctx.strokeStyle = p.weapon === 'pipe' ? '#ff9e3d' : '#ffd166';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(6, 0, p.weapon === 'pipe' ? 32 : 22, -0.85, 0.85);
      ctx.stroke();
    }
    ctx.restore();

    const dir = angleToCardinal(pAngle);
    const moving = Math.hypot(p.vx, p.vy) > 10;
    const animState =
      p.hitFlash > 0
        ? 'hurt'
        : p.meleeSwingTimer > 0
          ? 'melee'
          : (p.shootAnimTimer ?? 0) > 0
            ? 'shoot'
            : moving
              ? 'walk'
              : 'idle';
    const frameKey = resolveCharacterFrame(state.playerOutfit ?? 'kai', animState, dir, p.walkCycle);
    if (this.depthOn) {
      this.drawStacked(ctx, frameKey, px, py - 4, CHARACTER_HEIGHT * 1.05, 3, 1.2);
    } else {
      this.drawSprite(ctx, frameKey, px, py - 4, 1.2, 1.2);
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D, state: RenderWorldState): void {
    for (const p of state.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      if (p.kind === 'smoke') {
        const growth = 1 + (1 - a) * 0.9;
        const scale = (p.size / 10) * growth;
        if (!this.drawSprite(ctx, 'fx_smoke_puff', p.x, p.y, scale, scale)) {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * growth, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ───────────────────────── 2.5D building passes ───────────────────────── */

  private fillPoly(ctx: CanvasRenderingContext2D, pts: ArrayLike<number>): void {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
    ctx.fill();
  }

  /** Cast shadows, ambient-occlusion skirts, wall faces, windows and wall decals (below entities). */
  private renderBuildingBase(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    this.geoCache.length = 0;
    const cfg = this.depthCfg;
    const sun = this.sun;
    const quad = new Array<number>(8);

    for (const b of BUILDINGS) {
      if (!rectInView(b.x, b.y, b.w, b.h, camLeft, camTop, w, h, 320)) continue;
      const g = computeBuildingGeometry(b, this.pcx, this.pcy, sun, cfg);
      this.geoCache.push({ b, g });

      // Cast shadow
      ctx.fillStyle = `rgba(3, 8, 14, ${sun.alpha.toFixed(3)})`;
      this.fillPoly(ctx, g.shadow);

      // Contact / ambient-occlusion skirt around the footprint
      ctx.fillStyle = 'rgba(2, 6, 12, 0.26)';
      ctx.fillRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10);
    }

    if (!this.depthOn) {
      // Flat mode: footprint block only (roof pass paints the top)
      for (const { b } of this.geoCache) {
        ctx.fillStyle = b.wallColor;
        ctx.fillRect(b.x, b.y, b.w, b.h);
      }
      return;
    }

    for (const { b, g } of this.geoCache) {
      const baseCol = wallBaseColor(b);
      const walls = g.walls;
      for (const wall of walls) {
        const lit = scaleRgb(baseCol, wall.shade);
        // 3 vertical bands: dark ground skirt → main face → bright top lip
        const bands: Array<[number, number, number]> = [
          [0, 0.1, 0.62],
          [0.1, 0.9, 1],
          [0.9, 1, 1.28],
        ];
        for (const [v0, v1, k] of bands) {
          ctx.fillStyle = rgbToCss(scaleRgb(lit, k));
          wallSubQuad(wall, 0, v0, 1, v1, quad);
          this.fillPoly(ctx, quad);
        }

        // Windows (3 colour groups → 3 batched paths)
        const dark = rgbToCss(mixRgb(scaleRgb(lit, 0.34), [34, 62, 92], 0.5));
        const groups: Array<[number, string]> = [
          [WINDOW_GROUP_DARK, dark],
          [WINDOW_GROUP_WARM, '#ffcf7a'],
          [WINDOW_GROUP_COOL, '#7fe9ff'],
        ];
        for (const [grp, color] of groups) {
          ctx.fillStyle = color;
          ctx.beginPath();
          forEachWindow(
            b,
            wall,
            g.height,
            this.night,
            grp,
            (q) => {
              ctx.moveTo(q[0], q[1]);
              ctx.lineTo(q[2], q[3]);
              ctx.lineTo(q[4], q[5]);
              ctx.lineTo(q[6], q[7]);
              ctx.closePath();
            },
            cfg
          );
          ctx.fill();
        }

        // Ground-contact line + roof-edge highlight
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(2, 6, 12, 0.55)';
        ctx.beginPath();
        ctx.moveTo(wall.pts[0], wall.pts[1]);
        ctx.lineTo(wall.pts[2], wall.pts[3]);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(190, 225, 245, 0.38)';
        ctx.beginPath();
        ctx.moveTo(wall.pts[6], wall.pts[7]);
        ctx.lineTo(wall.pts[4], wall.pts[5]);
        ctx.stroke();

        // Vertical corner edges
        ctx.strokeStyle = 'rgba(2, 6, 12, 0.35)';
        ctx.beginPath();
        ctx.moveTo(wall.pts[2], wall.pts[3]);
        ctx.lineTo(wall.pts[4], wall.pts[5]);
        ctx.moveTo(wall.pts[0], wall.pts[1]);
        ctx.lineTo(wall.pts[6], wall.pts[7]);
        ctx.stroke();
      }

      // Decals that live on the street-facing (south) wall
      const south = walls.find((wl) => wl.side === 's');
      if (south) {
        const mapU = (worldX: number): number => (b.x + b.w - worldX) / b.w;
        if (b.hasPosters) {
          for (let px = b.x + 36; px < b.x + b.w - 30; px += 58) {
            const p = wallPoint(south, mapU(px), 0.3);
            this.drawSprite(ctx, 'prop_posters', p.x, p.y, 1, 1);
          }
        }
        if (b.isTeaStall) {
          const p = wallPoint(south, mapU(b.x + Math.min(48, b.w * 0.4)), 0.26);
          this.drawSprite(ctx, 'prop_awning_tea', p.x, p.y, 1, 1);
        }
      }
    }
  }

  private renderBuildingRoof(ctx: CanvasRenderingContext2D, b: BuildingRect, g: BuildingGeometry): void {
    const { roof, scale: s, height } = g;
    const roofPat = this.patterns.get(`tile_roof_${b.district}`);

    ctx.save();
    ctx.translate(roof.x, roof.y);
    ctx.scale(s, s);
    ctx.fillStyle = roofPat ?? b.roofColor;
    ctx.fillRect(0, 0, b.w, b.h);
    // Soft roof shading so the slab reads as a lit surface, not a texture
    ctx.fillStyle = 'rgba(6, 14, 24, 0.16)';
    ctx.fillRect(0, 0, b.w, b.h);
    ctx.fillStyle = 'rgba(190, 225, 245, 0.10)';
    ctx.fillRect(0, 0, b.w, 4);
    // Parapet trim
    ctx.strokeStyle = 'rgba(150, 195, 220, 0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, b.w - 4, b.h - 4);
    ctx.strokeStyle = 'rgba(2, 6, 12, 0.4)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(6, 6, b.w - 12, b.h - 12);
    ctx.restore();

    // Rooftop props sit above the roof plane, so they get their own (slightly higher) projection
    if (b.w >= 110 && b.h >= 72) {
      const ac = projectPoint(b.x + 28, b.y + 26, height + 9, this.pcx, this.pcy, this.depthCfg);
      const tank = projectPoint(b.x + b.w - 30, b.y + 28, height + 14, this.pcx, this.pcy, this.depthCfg);
      this.drawSprite(ctx, 'prop_ac_unit', ac.x, ac.y, 1.1 * s, 1.1 * s);
      this.drawSprite(ctx, 'prop_water_tank', tank.x, tank.y, 1.05 * s, 1.05 * s);
    }

    if (b.label) {
      const c = projectPoint(b.x + b.w / 2, b.y + b.h * 0.56, height, this.pcx, this.pcy, this.depthCfg);
      ctx.fillStyle = 'rgba(230, 241, 245, 0.46)';
      ctx.font = '700 11px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, c.x, c.y);
    }

    if (b.neonSign) {
      const sign = b.neonSign;
      const wx =
        sign.side === 'left' ? b.x - 6 : sign.side === 'right' ? b.x + b.w + 6 : b.x + b.w / 2;
      const wy =
        sign.side === 'top' ? b.y - 6 : sign.side === 'bottom' ? b.y + b.h + 4 : b.y + b.h / 2;
      // Blade sign hanging at ~55% of the building height
      const sp = projectPoint(wx, wy, height * 0.55, this.pcx, this.pcy, this.depthCfg);
      const sx = sp.x;
      const sy = sp.y;

      ctx.save();
      ctx.font = '700 10px "Silkscreen", monospace';
      const tw = ctx.measureText(sign.text).width + 18;
      ctx.fillStyle = '#040a11';
      ctx.strokeStyle = sign.color;
      ctx.lineWidth = 1.8;
      ctx.fillRect(sx - tw / 2, sy - 11, tw, sign.subText ? 26 : 18);
      ctx.strokeRect(sx - tw / 2, sy - 11, tw, sign.subText ? 26 : 18);

      ctx.fillStyle = sign.color;
      ctx.textAlign = 'center';
      ctx.fillText(sign.text, sx, sy + 1);
      if (sign.subText) {
        ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#e6f1f5';
        ctx.fillText(sign.subText, sx, sy + 12);
      }
      ctx.restore();
    }
  }

  /** Palm, lighthouse and street-lamp shadows. */
  private renderPropShadows(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    const sun = this.sun;
    ctx.fillStyle = `rgba(3, 8, 14, ${(sun.alpha * 0.9).toFixed(3)})`;
    const off = { x: 0, y: 0 };
    for (const palm of PALM_TREES) {
      if (!rectInView(palm.x - 40, palm.y - 40, 80, 80, camLeft, camTop, w, h, 60)) continue;
      shadowOffset(52, sun, off);
      const poly = ellipsePoly(
        palm.x + off.x * 0.6,
        palm.y + 18 + off.y * 0.6,
        24 * (palm.r / 22),
        11 * (palm.r / 22),
        0,
        14,
        this.scratchPoly
      );
      this.fillPoly(ctx, poly);
    }
    const lh = LANDMARKS.lighthouse;
    if (lh && rectInView(lh.x - 160, lh.y - 160, 320, 320, camLeft, camTop, w, h, 40)) {
      shadowOffset(150, sun, off);
      ctx.beginPath();
      ctx.moveTo(lh.x - 16, lh.y + 40);
      ctx.lineTo(lh.x + 16, lh.y + 40);
      ctx.lineTo(lh.x + 16 + off.x, lh.y + 40 + off.y);
      ctx.lineTo(lh.x - 16 + off.x, lh.y + 40 + off.y);
      ctx.closePath();
      ctx.fill();
    }
    void state;
  }

  /** Soft contact + cast shadows for vehicles, pedestrians and the player. */
  private renderEntityShadows(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    t: number,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    const sun = this.sun;
    const off = { x: 0, y: 0 };
    const a = Math.min(0.62, sun.alpha + 0.12);

    for (const v of state.vehicles) {
      const vx = lerp(v.prevX, v.x, t);
      const vy = lerp(v.prevY, v.y, t);
      if (!rectInView(vx - 60, vy - 60, 120, 120, camLeft, camTop, w, h, 40)) continue;
      const spec = VEHICLE_SPECS[v.kind];
      const ang = lerpAngle(v.prevAngle, v.angle, t);
      const air = v.airTimer > 0 ? Math.sin((v.airTimer / 0.85) * Math.PI) : 0;
      shadowOffset(vehicleBodyHeight(v.kind) * (0.7 + air * 2.4), sun, off);
      const grow = 1 + air * 0.12;
      const poly = ellipsePoly(
        vx + off.x,
        vy + off.y,
        (spec.length * 0.5 + 3) * grow,
        (spec.width * 0.5 + 2) * grow,
        ang,
        16,
        this.scratchPoly
      );
      ctx.fillStyle = `rgba(2, 6, 12, ${(a * (1 - air * 0.4)).toFixed(3)})`;
      this.fillPoly(ctx, poly);
    }

    ctx.fillStyle = `rgba(2, 6, 12, ${a.toFixed(3)})`;
    for (const npc of state.npcs) {
      const nx = lerp(npc.prevX, npc.x, t);
      const ny = lerp(npc.prevY, npc.y, t);
      if (!rectInView(nx - 20, ny - 20, 40, 40, camLeft, camTop, w, h, 30)) continue;
      shadowOffset(CHARACTER_HEIGHT * 0.9, sun, off);
      this.fillPoly(ctx, ellipsePoly(nx + off.x, ny + 4 + off.y, 9, 5.5, 0, 12, this.scratchPoly));
    }
    if (state.mode !== 'TITLE_DEMO' && state.player.vehicleId === null) {
      const p = state.player;
      const px = lerp(p.prevX, p.x, t);
      const py = lerp(p.prevY, p.y, t);
      shadowOffset(CHARACTER_HEIGHT * 0.9, sun, off);
      this.fillPoly(ctx, ellipsePoly(px + off.x, py + 4 + off.y, 10, 6, 0, 12, this.scratchPoly));
    }
  }

  /** Draws a sprite as a stack of slices so a flat top-down sprite gains visible body thickness. */
  private drawStacked(
    ctx: CanvasRenderingContext2D,
    frame: string,
    x: number,
    y: number,
    height: number,
    slices: number,
    scale: number,
    rotation = 0,
    lift = 0
  ): boolean {
    const stack = entitySlices(x, y, height, slices, this.pcx, this.pcy, lift, this.depthCfg);
    let drawn = false;
    for (let i = 0; i < stack.length; i++) {
      const sl = stack[i];
      const top = i === stack.length - 1;
      drawn = this.drawSprite(ctx, frame, x + sl.dx, y + sl.dy, scale, scale, rotation, !top) || drawn;
    }
    return drawn;
  }

  private renderCityDetails(ctx: CanvasRenderingContext2D, worldTime: number): void {
    ctx.strokeStyle = 'rgba(200, 220, 230, 0.35)';
    ctx.lineWidth = 1;
    const clothColors = ['#ff2e88', '#ffd166', '#00e5ff', '#e6f1f5', '#ff9e3d'];
    for (const line of LAUNDRY_LINES) {
      ctx.beginPath();
      ctx.moveTo(line.x1, line.y1);
      ctx.lineTo(line.x2, line.y2);
      ctx.stroke();
      for (let t = 0.2; t <= 0.8; t += 0.2) {
        const cx = line.x1 + (line.x2 - line.x1) * t;
        const cy = line.y1 + (line.y2 - line.y1) * t + Math.sin(worldTime * 4 + cx) * 2;
        ctx.fillStyle = clothColors[Math.floor((cx + cy) * 0.1) % clothColors.length];
        ctx.fillRect(cx - 4, cy, 8, 9);
      }
    }

    for (const palm of PALM_TREES) {
      const sway = Math.sin(worldTime * 2.2 + palm.x * 0.02) * 3;
      const scale = palm.r / 24;
      const lo = this.depthOn
        ? liftOffset(palm.x, palm.y, 44, this.pcx, this.pcy, this.depthCfg)
        : { x: 0, y: 0 };
      this.drawSprite(ctx, 'prop_palm_tree', palm.x + sway + lo.x, palm.y + lo.y, scale, scale);
    }

    const lh = LANDMARKS.lighthouse;
    if (lh) {
      const lo = this.depthOn
        ? liftOffset(lh.x, lh.y, 90, this.pcx, this.pcy, this.depthCfg)
        : { x: 0, y: 0 };
      this.drawSprite(ctx, 'prop_lighthouse', lh.x + lo.x, lh.y + 38 + lo.y, 1.05, 1.05);
    }
  }

  private renderWaypointArrow(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    alpha: number
  ): void {
    const wp = state.waypoint;
    if (!wp) return;
    const px = lerp(state.player.prevX, state.player.x, alpha);
    const py = lerp(state.player.prevY, state.player.y, alpha);
    const dx = wp.x - px;
    const dy = wp.y - py;
    if (Math.hypot(dx, dy) < 110) return;

    const a = Math.atan2(dy, dx);
    const radius = state.player.vehicleId !== null ? 58 : 42;
    const ax = px + Math.cos(a) * radius;
    const ay = py + Math.sin(a) * radius;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a);
    ctx.fillStyle = state.hasActiveMission ? '#00e5ff' : '#ffd166';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-7, -6);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private renderRain(ctx: CanvasRenderingContext2D, state: RenderWorldState): void {
    const density = state.environment.rainDensity;
    if (density <= 0.01) return;
    const activeCount = Math.floor(state.raindrops.length * density);
    ctx.strokeStyle =
      state.environment.weather === 'heavy_monsoon'
        ? 'rgba(175, 232, 255, 0.34)'
        : 'rgba(175, 230, 255, 0.22)';
    ctx.lineWidth = state.environment.weather === 'heavy_monsoon' ? 1.4 : 1.1;
    const dx = state.environment.rainWindX * 0.03;
    ctx.beginPath();
    for (let i = 0; i < activeCount; i++) {
      const r = state.raindrops[i];
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + dx, r.y + r.len);
    }
    ctx.stroke();
  }

  private renderReticle(ctx: CanvasRenderingContext2D, mx: number, my: number): void {
    ctx.save();
    ctx.translate(mx, my);
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(-5, 0);
    ctx.moveTo(5, 0);
    ctx.lineTo(13, 0);
    ctx.moveTo(0, -13);
    ctx.lineTo(0, -5);
    ctx.moveTo(0, 5);
    ctx.lineTo(0, 13);
    ctx.stroke();
    ctx.restore();
  }
}
