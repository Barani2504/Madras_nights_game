import {
  Application,
  Container,
  Filter,
  GlProgram,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  Texture,
  TilingSprite,
  defaultFilterVert,
} from 'pixi.js';
import { getAccessiblePalette } from '../accessibility';
import {
  LoadedAtlas,
  angleToCardinal,
  resolveCharacterFrame,
  resolveVehicleFrame,
} from '../assets';
import { RenderWorldState, lerp, lerpAngle } from '../simTypes';
import type { BuildingRect } from '../types';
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
  STREET_LAMPS,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';
import { Renderer, ViewportSize } from './renderer';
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
  rgbToHex,
  scaleRgb,
  shadowOffset,
  sunFromClock,
  vehicleBodyHeight,
  wallBaseColor,
  wallPoint,
  wallSubQuad,
} from './depth25d';

const CRT_FRAGMENT_SHADER = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform float uTime;

void main(void) {
  vec2 uv = vTextureCoord;
  vec2 centered = uv * 2.0 - 1.0;

  // Subtle 1987 broadcast CRT barrel curve
  vec2 offset = centered.yx / 7.2;
  vec2 curved = centered + centered * offset * offset;
  vec2 sampleUv = curved * 0.5 + 0.5;

  if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
    finalColor = vec4(0.015, 0.035, 0.06, 1.0);
    return;
  }

  // Slight chromatic phosphor convergence offset
  float chroma = 0.0011;
  float r = texture(uTexture, vec2(sampleUv.x + chroma, sampleUv.y)).r;
  float g = texture(uTexture, sampleUv).g;
  float b = texture(uTexture, vec2(sampleUv.x - chroma, sampleUv.y)).b;
  vec3 col = vec3(r, g, b);

  // Horizontal scanlines
  float scan = sin(sampleUv.y * uInputSize.y * 1.45 + uTime * 2.0) * 0.055;
  col -= scan;

  // Soft CRT phosphor vignette
  float vig = clamp(1.0 - dot(centered, centered) * 0.24, 0.45, 1.0);
  col *= vig * 1.04;

  finalColor = vec4(col, 1.0);
}
`;

function parseCssColorToHex(color: string, fallback = 0xffffff): number {
  if (color.startsWith('#')) {
    const clean = color.slice(1);
    if (clean.length === 6) {
      const parsed = Number.parseInt(clean, 16);
      if (!Number.isNaN(parsed)) return parsed;
    } else if (clean.length === 3) {
      const expanded = clean
        .split('')
        .map((c) => c + c)
        .join('');
      const parsed = Number.parseInt(expanded, 16);
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return fallback;
}

class SpritePool {
  private readonly pool: Sprite[] = [];
  private active = 0;

  constructor(
    private readonly parent: Container,
    private readonly defaultTexture: Texture
  ) {}

  public beginFrame(): void {
    this.active = 0;
  }

  public acquire(tex: Texture): Sprite {
    let spr: Sprite;
    if (this.active < this.pool.length) {
      spr = this.pool[this.active];
      spr.texture = tex;
      spr.visible = true;
    } else {
      spr = new Sprite(tex ?? this.defaultTexture);
      spr.anchor.set(0.5);
      this.parent.addChild(spr);
      this.pool.push(spr);
    }
    this.active++;
    return spr;
  }

  public endFrame(): void {
    for (let i = this.active; i < this.pool.length; i++) {
      this.pool[i].visible = false;
    }
  }
}

interface BuildingView {
  b: BuildingRect;
  roofGroup: Container;
  roof: TilingSprite;
  trim: Graphics;
  ac?: Sprite;
  tank?: Sprite;
  label?: Text;
  posters: Array<{ spr: Sprite; worldX: number }>;
  awning?: { spr: Sprite; worldX: number };
  sign?: { group: Container; halo: Sprite; wx: number; wy: number };
}

interface NeonLightRef {
  halo: Sprite;
  reflection: Sprite;
  seed: number;
}

/**
 * Hardware-accelerated PixiJS v8 WebGL renderer behind the swappable Renderer interface.
 * Uses single-atlas sprite batching, additive neon/headlight/strobe/muzzle lighting,
 * wet-road reflections, puddle ripples, day/night tinting, and a toggleable GLSL CRT shader.
 */
export class PixiRenderer implements Renderer {
  public readonly kind = 'webgl' as const;
  private readonly app: Application;
  private readonly textures = new Map<string, Texture>();
  private readonly fallbackTexture: Texture;
  private viewW = 1280;
  private viewH = 720;

  private readonly worldContainer = new Container();
  private readonly waterTiles: TilingSprite[] = [];
  private readonly wetReflectionLayer = new Container();
  private readonly decalGraphics = new Graphics();
  private readonly puddleLayer = new Container();
  private readonly rampLayer = new Container();
  private readonly reelLayer = new Container();
  private readonly bodyLayer = new Container();
  private readonly vehicleLayer = new Container();
  private readonly npcRingGraphics = new Graphics();
  private readonly characterLayer = new Container();
  private readonly bulletGraphics = new Graphics();
  private readonly particleLayer = new Container();
  private readonly buildingLayer = new Container();
  // 2.5D ground-level layers (below entities)
  private readonly shadowGfx = new Graphics();
  private readonly wallGfx = new Graphics();
  private readonly wallDecalLayer = new Container();
  private readonly entityShadowGfx = new Graphics();
  private readonly buildingViews: BuildingView[] = [];
  private readonly playerSlices: Sprite[] = [];
  private lighthouseSprite: Sprite | null = null;
  private depthOn = true;
  private depthCfg: Depth25Config = DEFAULT_DEPTH_CONFIG;
  private sun: SunLight = sunFromClock(12);
  private night = 0.5;
  private pcx = 0;
  private pcy = 0;
  private readonly laundryGraphics = new Graphics();
  private readonly lightingLayer = new Container();
  private readonly waypointGraphics = new Graphics();

  // Screen-space HUD/weather overlays
  private readonly ambientOverlay = new Graphics();
  private readonly rainGraphics = new Graphics();
  private readonly reticleGraphics = new Graphics();

  // Sprite pools (zero per-frame allocations)
  private readonly puddlePool: SpritePool;
  private readonly bodyPool: SpritePool;
  private readonly vehiclePool: SpritePool;
  private readonly charPool: SpritePool;
  private readonly umbrellaPool: SpritePool;
  private readonly particlePool: SpritePool;
  private readonly dynamicLightPool: SpritePool;

  // Static/animated world refs
  private readonly rampSprites: Array<{ id: string; spr: Sprite }> = [];
  private readonly reelSprites: Array<{ id: string; x: number; y: number; spr: Sprite }> = [];
  private readonly palmSprites: Array<{ baseX: number; y: number; spr: Sprite }> = [];
  private readonly lampSprites: Sprite[] = [];
  private readonly neonLightRefs: NeonLightRef[] = [];
  private readonly playerSprite: Sprite;
  private readonly lighthouseBeam: Sprite;

  private crtFilter: Filter | null = null;
  private disposed = false;

  private constructor(app: Application, atlas: LoadedAtlas) {
    this.app = app;

    // Upload the single 2048x2048 atlas to GPU once with nearest-neighbor crisp pixel filtering
    const baseTex = Texture.from(atlas.source);
    baseTex.source.scaleMode = 'nearest';
    this.fallbackTexture = baseTex;

    for (const [key, entry] of Object.entries(atlas.descriptor.frames)) {
      const f = entry.frame;
      const sub = new Texture({
        source: baseTex.source,
        frame: new Rectangle(f.x, f.y, f.w, f.h),
      });
      this.textures.set(key, sub);
    }

    // Configure blend modes
    this.wetReflectionLayer.blendMode = 'add';
    this.lightingLayer.blendMode = 'add';

    // Assemble world scene graph in draw order
    const waterContainer = new Container();
    const groundContainer = new Container();
    this.worldContainer.addChild(
      waterContainer,
      groundContainer,
      this.wetReflectionLayer,
      this.decalGraphics,
      this.puddleLayer,
      this.rampLayer,
      this.reelLayer,
      this.shadowGfx,
      this.wallGfx,
      this.wallDecalLayer,
      this.entityShadowGfx,
      this.bodyLayer,
      this.vehicleLayer,
      this.npcRingGraphics,
      this.characterLayer,
      this.bulletGraphics,
      this.particleLayer,
      this.buildingLayer,
      this.laundryGraphics,
      this.lightingLayer,
      this.waypointGraphics
    );

    this.app.stage.addChild(
      this.worldContainer,
      this.ambientOverlay,
      this.rainGraphics,
      this.reticleGraphics
    );

    // Initialize pools
    const glowTex = this.tex('fx_glow_soft');
    this.puddlePool = new SpritePool(this.puddleLayer, this.tex('fx_puddle_ripple'));
    this.bodyPool = new SpritePool(this.bodyLayer, this.tex('char_civilian_a_death_0'));
    this.vehiclePool = new SpritePool(this.vehicleLayer, this.tex('veh_rusty_sedan_00'));
    this.charPool = new SpritePool(this.characterLayer, this.tex('char_kai_idle_s'));
    this.umbrellaPool = new SpritePool(this.characterLayer, this.tex('prop_umbrella_0'));
    this.particlePool = new SpritePool(this.particleLayer, this.tex('fx_particle_dot'));
    this.dynamicLightPool = new SpritePool(this.lightingLayer, glowTex);

    for (let i = 0; i < 2; i++) {
      const slice = new Sprite(this.tex('char_kai_idle_s'));
      slice.anchor.set(0.5);
      slice.scale.set(1.2);
      this.characterLayer.addChild(slice);
      this.playerSlices.push(slice);
    }
    this.playerSprite = new Sprite(this.tex('char_kai_idle_s'));
    this.playerSprite.anchor.set(0.5);
    this.playerSprite.scale.set(1.2);
    this.characterLayer.addChild(this.playerSprite);

    this.lighthouseBeam = new Sprite(this.tex('fx_lighthouse_beam'));
    this.lighthouseBeam.anchor.set(0, 0.5);
    this.lighthouseBeam.scale.set(2.3, 2.0);
    const lh = LANDMARKS.lighthouse;
    if (lh) {
      this.lighthouseBeam.position.set(lh.x, lh.y + 38);
    } else {
      this.lighthouseBeam.visible = false;
    }
    this.lightingLayer.addChild(this.lighthouseBeam);

    // Build static city geometry, tiled roads, buildings, props & static lights once
    this.buildStaticWorld(waterContainer, groundContainer);
    this.initCrtFilter();
  }

  public static async create(
    canvas: HTMLCanvasElement,
    atlas: LoadedAtlas,
    width: number,
    height: number,
    dpr: number
  ): Promise<PixiRenderer> {
    const app = new Application();
    await app.init({
      canvas,
      width: Math.max(320, Math.floor(width)),
      height: Math.max(240, Math.floor(height)),
      resolution: dpr,
      autoDensity: false,
      antialias: false,
      preference: 'webgl',
      backgroundColor: 0x040a11,
      autoStart: false,
    });
    const renderer = new PixiRenderer(app, atlas);
    renderer.viewW = Math.max(320, Math.floor(width));
    renderer.viewH = Math.max(240, Math.floor(height));
    return renderer;
  }

  private tex(name: string): Texture {
    return this.textures.get(name) ?? this.fallbackTexture;
  }

  private initCrtFilter(): void {
    try {
      const glProgram = GlProgram.from({
        vertex: defaultFilterVert,
        fragment: CRT_FRAGMENT_SHADER,
      });
      this.crtFilter = new Filter({
        glProgram,
        resources: {
          crtUniforms: {
            uTime: { value: 0.0, type: 'f32' },
          },
        },
      });
    } catch {
      this.crtFilter = null;
    }
  }

  private buildStaticWorld(waterContainer: Container, groundContainer: Container): void {
    // 1. Marina Bay Water & Seawall
    const southWater = new TilingSprite({
      texture: this.tex('tile_water_0'),
      width: WORLD_WIDTH + 200,
      height: WORLD_HEIGHT - SEA_START_Y + 260,
    });
    southWater.position.set(0, SEA_START_Y - 12);
    waterContainer.addChild(southWater);
    this.waterTiles.push(southWater);

    const eastWater = new TilingSprite({
      texture: this.tex('tile_water_0'),
      width: WORLD_WIDTH - BAY_EAST_X + 260,
      height: WORLD_HEIGHT + 200,
    });
    eastWater.position.set(BAY_EAST_X, 0);
    waterContainer.addChild(eastWater);
    this.waterTiles.push(eastWater);

    const seawall = new TilingSprite({
      texture: this.tex('tile_seawall'),
      width: BAY_EAST_X - 120,
      height: 24,
    });
    seawall.position.set(120, SEA_START_Y - 16);
    waterContainer.addChild(seawall);

    // 2. Four District Ground Pavements
    const addGround = (key: string, x: number, y: number, w: number, h: number) => {
      const ts = new TilingSprite({ texture: this.tex(key), width: w, height: h });
      ts.position.set(x, y);
      groundContainer.addChild(ts);
    };
    addGround('tile_ground_old_town', 120, 140, DISTRICT_SPLIT_X - 120, DISTRICT_SPLIT_Y - 140);
    addGround('tile_ground_film_street', DISTRICT_SPLIT_X, 140, BAY_EAST_X - DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y - 140);
    addGround('tile_ground_harbour_row', 120, DISTRICT_SPLIT_Y, DISTRICT_SPLIT_X - 120, SEA_START_Y - DISTRICT_SPLIT_Y);
    addGround('tile_ground_marina_hills', DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y, BAY_EAST_X - DISTRICT_SPLIT_X, SEA_START_Y - DISTRICT_SPLIT_Y);

    // 3. Curbs & Tiled Roads
    const curbs = new Graphics();
    for (const r of ROADS) {
      curbs.rect(r.x - 10, r.y - 10, r.w + 20, r.h + 20).fill(0x253848);
    }
    groundContainer.addChild(curbs);

    for (const r of ROADS) {
      const roadTile = new TilingSprite({
        texture: this.tex(r.orientation === 'h' ? 'tile_road_h' : 'tile_road_v'),
        width: r.w,
        height: r.h,
      });
      roadTile.position.set(r.x, r.y);
      groundContainer.addChild(roadTile);
    }

    // 4. Stunt Ramps & Film Reels
    for (const ramp of STUNT_RAMPS) {
      const spr = new Sprite(this.tex('prop_ramp_todo'));
      spr.anchor.set(0.5);
      spr.position.set(ramp.x, ramp.y);
      spr.rotation = ramp.angle;
      spr.scale.set(ramp.length / 64, ramp.width / 44);
      this.rampLayer.addChild(spr);
      this.rampSprites.push({ id: ramp.id, spr });
    }

    for (const reel of FILM_REELS) {
      const spr = new Sprite(this.tex('prop_film_reel'));
      spr.anchor.set(0.5);
      spr.position.set(reel.x, reel.y);
      this.reelLayer.addChild(spr);
      this.reelSprites.push({ id: reel.id, x: reel.x, y: reel.y, spr });
    }

    // 5. Buildings: every roof, prop and sign is a *dynamic* view re-projected each frame
    //    (perspective lean). Walls & shadows are drawn per-frame into wallGfx / shadowGfx.
    const roofLayer = new Container();
    const detailContainer = new Container();
    const signContainer = new Container();
    this.buildingLayer.addChild(roofLayer, detailContainer, signContainer);

    const glowTex = this.tex('fx_glow_soft');

    for (const b of BUILDINGS) {
      const roofGroup = new Container();
      roofLayer.addChild(roofGroup);

      const roof = new TilingSprite({
        texture: this.tex(`tile_roof_${b.district}`),
        width: b.w,
        height: b.h,
      });
      roofGroup.addChild(roof);

      // Roof shading + parapet trim, authored in local (unscaled) roof space
      const trim = new Graphics();
      trim.rect(0, 0, b.w, b.h).fill({ color: 0x060e18, alpha: 0.16 });
      trim.rect(0, 0, b.w, 4).fill({ color: 0xbee1f5, alpha: 0.1 });
      trim.rect(2, 2, b.w - 4, b.h - 4).stroke({ color: 0x96c3dc, alpha: 0.34, width: 2 });
      trim.rect(6, 6, b.w - 12, b.h - 12).stroke({ color: 0x02060c, alpha: 0.4, width: 1.2 });
      roofGroup.addChild(trim);

      const view: BuildingView = { b, roofGroup, roof, trim, posters: [] };

      if (b.w >= 110 && b.h >= 72) {
        const ac = new Sprite(this.tex('prop_ac_unit'));
        ac.anchor.set(0.5);
        roofGroup.addChild(ac);
        view.ac = ac;
        const tank = new Sprite(this.tex('prop_water_tank'));
        tank.anchor.set(0.5);
        roofGroup.addChild(tank);
        view.tank = tank;
      }

      if (b.hasPosters) {
        for (let px = b.x + 36; px < b.x + b.w - 30; px += 58) {
          const poster = new Sprite(this.tex('prop_posters'));
          poster.anchor.set(0.5);
          poster.visible = false;
          this.wallDecalLayer.addChild(poster);
          view.posters.push({ spr: poster, worldX: px });
        }
      }

      if (b.isTeaStall) {
        const awning = new Sprite(this.tex('prop_awning_tea'));
        awning.anchor.set(0.5);
        awning.visible = false;
        this.wallDecalLayer.addChild(awning);
        view.awning = { spr: awning, worldX: b.x + Math.min(48, b.w * 0.4) };
      }

      if (b.label) {
        const lbl = new Text({
          text: b.label,
          style: {
            fontFamily: 'Silkscreen, monospace',
            fontSize: 11,
            fontWeight: '700',
            fill: 0xdceef8,
          },
        });
        lbl.alpha = 0.46;
        lbl.anchor.set(0.5);
        roofGroup.addChild(lbl);
        view.label = lbl;
      }

      // Hanging Dual-Script Neon Blade Sign + Bloom Halo + Wet-Road Reflection
      if (b.neonSign) {
        const sign = b.neonSign;
        const signHex = parseCssColorToHex(sign.color, 0xff2e88);
        const wx =
          sign.side === 'left' ? b.x - 6 : sign.side === 'right' ? b.x + b.w + 6 : b.x + b.w / 2;
        const wy =
          sign.side === 'top' ? b.y - 6 : sign.side === 'bottom' ? b.y + b.h + 4 : b.y + b.h / 2;

        const group = new Container();
        const mainTxt = new Text({
          text: sign.text,
          style: {
            fontFamily: 'Silkscreen, monospace',
            fontSize: 10,
            fontWeight: '700',
            fill: signHex,
          },
        });
        mainTxt.anchor.set(0.5);
        const boxW = Math.max(54, mainTxt.width + 18);
        const boxH = sign.subText ? 26 : 18;

        const frame = new Graphics();
        frame
          .rect(-boxW / 2, -11, boxW, boxH)
          .fill(0x040a11)
          .stroke({ color: signHex, width: 1.8 });
        group.addChild(frame);

        mainTxt.position.set(0, -2);
        group.addChild(mainTxt);

        if (sign.subText) {
          const subTxt = new Text({
            text: sign.subText,
            style: {
              fontFamily: 'Plus Jakarta Sans, sans-serif',
              fontSize: 9,
              fontWeight: '600',
              fill: 0xe6f1f5,
            },
          });
          subTxt.anchor.set(0.5);
          subTxt.position.set(0, 9);
          group.addChild(subTxt);
        }
        signContainer.addChild(group);

        const halo = new Sprite(glowTex);
        halo.anchor.set(0.5);
        halo.tint = signHex;
        halo.scale.set(1.5);
        halo.alpha = 0.45;
        this.lightingLayer.addChild(halo);

        const reflection = new Sprite(glowTex);
        reflection.anchor.set(0.5);
        reflection.position.set(wx, wy + 42);
        reflection.tint = signHex;
        reflection.scale.set(1.35, 0.85);
        reflection.alpha = 0.36;
        this.wetReflectionLayer.addChild(reflection);

        this.neonLightRefs.push({ halo, reflection, seed: wx * 0.13 + wy * 0.07 });
        view.sign = { group, halo, wx, wy };
      }

      this.buildingViews.push(view);
    }

    // 6. Coastal Palms & Marina Lighthouse
    for (const palm of PALM_TREES) {
      const spr = new Sprite(this.tex('prop_palm_tree'));
      spr.anchor.set(0.5);
      spr.position.set(palm.x, palm.y);
      const sc = palm.r / 24;
      spr.scale.set(sc);
      detailContainer.addChild(spr);
      this.palmSprites.push({ baseX: palm.x, y: palm.y, spr });
    }

    const lh = LANDMARKS.lighthouse;
    if (lh) {
      const lhSpr = new Sprite(this.tex('prop_lighthouse'));
      lhSpr.anchor.set(0.5);
      lhSpr.position.set(lh.x, lh.y + 38);
      lhSpr.scale.set(1.05);
      detailContainer.addChild(lhSpr);
      this.lighthouseSprite = lhSpr;
    }

    // 7. Static Streetlamp Glow Pools (Sodium Amber / Neon Film Street)
    for (const lamp of STREET_LAMPS) {
      const spr = new Sprite(glowTex);
      spr.anchor.set(0.5);
      spr.position.set(lamp.x, lamp.y);
      spr.tint = parseCssColorToHex(lamp.color, 0xff9e3d);
      spr.scale.set(1.85);
      spr.alpha = 0.36;
      this.lightingLayer.addChild(spr);
      this.lampSprites.push(spr);
    }
  }

  public resize(width: number, height: number, dpr: number): void {
    if (this.disposed) return;
    this.viewW = Math.max(320, Math.floor(width));
    this.viewH = Math.max(240, Math.floor(height));
    this.app.renderer.resolution = dpr;
    this.app.renderer.resize(this.viewW, this.viewH);
  }

  public getViewportSize(): ViewportSize {
    return { width: this.viewW, height: this.viewH };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.app.stage.filters = null;
      this.crtFilter?.destroy();
      for (const tex of this.textures.values()) {
        tex.destroy(false);
      }
      this.textures.clear();
      this.fallbackTexture.destroy(true);
      this.app.destroy(false, { children: true });
    } catch {
      // ignore teardown issues if WebGL context already lost
    }
  }

  /** Re-projects every visible building: cast shadows, wall faces + windows, roofs, props, signs. */
  private updateBuildings(camLeft: number, camTop: number, w: number, h: number): void {
    const cfg = this.depthCfg;
    const sun = this.sun;
    const sg = this.shadowGfx;
    const wg = this.wallGfx;
    sg.clear();
    wg.clear();

    const visible: Array<{ v: BuildingView; g: BuildingGeometry }> = [];
    for (const v of this.buildingViews) {
      const b = v.b;
      const inView = rectInView(b.x, b.y, b.w, b.h, camLeft, camTop, w, h, 320);
      v.roofGroup.visible = inView;
      if (v.sign) v.sign.group.visible = inView;
      for (const p of v.posters) p.spr.visible = false;
      if (v.awning) v.awning.spr.visible = false;
      if (!inView) continue;

      const g = computeBuildingGeometry(b, this.pcx, this.pcy, sun, cfg);
      visible.push({ v, g });

      sg.poly(g.shadow).fill({ color: 0x030810, alpha: sun.alpha });
      sg.rect(b.x - 5, b.y - 5, b.w + 10, b.h + 10).fill({ color: 0x02060c, alpha: 0.26 });
    }

    const darkGroupAlpha = 0.92;
    for (const { v, g } of visible) {
      const b = v.b;

      if (!this.depthOn) {
        wg.rect(b.x, b.y, b.w, b.h).fill(parseCssColorToHex(b.wallColor, 0x162230));
      } else {
        const baseCol = wallBaseColor(b);
        for (const wall of g.walls) {
          const lit = scaleRgb(baseCol, wall.shade);
          const bands: Array<[number, number, number]> = [
            [0, 0.1, 0.62],
            [0.1, 0.9, 1],
            [0.9, 1, 1.28],
          ];
          for (const [v0, v1, k] of bands) {
            wg.poly(wallSubQuad(wall, 0, v0, 1, v1, new Array<number>(8))).fill(
              rgbToHex(scaleRgb(lit, k))
            );
          }

          const darkWin = rgbToHex(mixRgb(scaleRgb(lit, 0.34), [34, 62, 92], 0.5));
          const groups: Array<[number, number, number]> = [
            [WINDOW_GROUP_DARK, darkWin, darkGroupAlpha],
            [WINDOW_GROUP_WARM, 0xffcf7a, 1],
            [WINDOW_GROUP_COOL, 0x7fe9ff, 1],
          ];
          for (const [grp, color, alpha] of groups) {
            let any = false;
            forEachWindow(
              b,
              wall,
              g.height,
              this.night,
              grp,
              (q) => {
                wg.poly(q.slice());
                any = true;
              },
              cfg
            );
            if (any) wg.fill({ color, alpha });
          }

          const p = wall.pts;
          wg.moveTo(p[0], p[1]).lineTo(p[2], p[3]).stroke({ color: 0x02060c, alpha: 0.55, width: 1.5 });
          wg.moveTo(p[6], p[7]).lineTo(p[4], p[5]).stroke({ color: 0xbee1f5, alpha: 0.38, width: 1.5 });
          wg
            .moveTo(p[2], p[3])
            .lineTo(p[4], p[5])
            .moveTo(p[0], p[1])
            .lineTo(p[6], p[7])
            .stroke({ color: 0x02060c, alpha: 0.35, width: 1.5 });
        }

        // Decals on the street-facing wall
        const south = g.walls.find((wl) => wl.side === 's');
        if (south) {
          const mapU = (worldX: number): number => (b.x + b.w - worldX) / b.w;
          for (const poster of v.posters) {
            const pt = wallPoint(south, mapU(poster.worldX), 0.3);
            poster.spr.position.set(pt.x, pt.y);
            poster.spr.visible = true;
          }
          if (v.awning) {
            const pt = wallPoint(south, mapU(v.awning.worldX), 0.26);
            v.awning.spr.position.set(pt.x, pt.y);
            v.awning.spr.visible = true;
          }
        }
      }

      // Roof slab (perspective scaled & shifted)
      const s = g.scale;
      v.roof.position.set(g.roof.x, g.roof.y);
      v.roof.width = g.roof.w;
      v.roof.height = g.roof.h;
      v.roof.tileScale.set(s);
      v.trim.position.set(g.roof.x, g.roof.y);
      v.trim.scale.set(s);

      if (v.ac && v.tank) {
        const ac = projectPoint(b.x + 28, b.y + 26, g.height + 9, this.pcx, this.pcy, cfg);
        const tank = projectPoint(b.x + b.w - 30, b.y + 28, g.height + 14, this.pcx, this.pcy, cfg);
        v.ac.position.set(ac.x, ac.y);
        v.ac.scale.set(1.1 * s);
        v.tank.position.set(tank.x, tank.y);
        v.tank.scale.set(1.05 * s);
      }
      if (v.label) {
        const c = projectPoint(b.x + b.w / 2, b.y + b.h * 0.54, g.height, this.pcx, this.pcy, cfg);
        v.label.position.set(c.x, c.y);
      }
      if (v.sign) {
        const sp = projectPoint(v.sign.wx, v.sign.wy, g.height * 0.55, this.pcx, this.pcy, cfg);
        v.sign.group.position.set(sp.x, sp.y);
        v.sign.halo.position.set(sp.x, sp.y);
      }
    }
  }

  /** Palm / lighthouse cast shadows. */
  private updatePropShadows(camLeft: number, camTop: number, w: number, h: number): void {
    const sun = this.sun;
    const g = this.entityShadowGfx;
    for (const palm of PALM_TREES) {
      if (!rectInView(palm.x - 40, palm.y - 40, 80, 80, camLeft, camTop, w, h, 60)) continue;
      const off = shadowOffset(52, sun);
      const k = palm.r / 22;
      g.poly(ellipsePoly(palm.x + off.x * 0.6, palm.y + 18 + off.y * 0.6, 24 * k, 11 * k, 0, 14)).fill({
        color: 0x030810,
        alpha: sun.alpha * 0.9,
      });
    }
    const lh = LANDMARKS.lighthouse;
    if (lh && rectInView(lh.x - 160, lh.y - 160, 320, 320, camLeft, camTop, w, h, 40)) {
      const off = shadowOffset(150, sun);
      g.poly([
        lh.x - 16, lh.y + 40,
        lh.x + 16, lh.y + 40,
        lh.x + 16 + off.x, lh.y + 40 + off.y,
        lh.x - 16 + off.x, lh.y + 40 + off.y,
      ]).fill({ color: 0x030810, alpha: sun.alpha * 0.9 });
    }
  }

  public render(state: RenderWorldState, alpha: number): void {
    if (this.disposed) return;

    const w = this.viewW;
    const h = this.viewH;
    const t = Math.max(0, Math.min(1, alpha));
    const env = state.environment;

    const reducedFlashing = Boolean(state.settings.reducedFlashing);
    const cbPalette = getAccessiblePalette(state.settings.colorblindMode);

    // 1. Camera Transform with Deterministic Shake
    const camX = lerp(state.cam.prevX, state.cam.x, t);
    const camY = lerp(state.cam.prevY, state.cam.y, t);
    const shakeAmt = state.settings.screenShake === false ? 0 : state.cam.shake;
    const shakeX = shakeAmt > 0 ? Math.sin(state.worldTime * 97.3) * shakeAmt : 0;
    const shakeY = shakeAmt > 0 ? Math.cos(state.worldTime * 83.7) * shakeAmt : 0;
    const camLeft = camX - w / 2 + shakeX;
    const camTop = camY - h / 2 + shakeY;

    this.worldContainer.position.set(-camLeft, -camTop);

    // 2.5D: perspective camera above the screen centre (tilted slightly north)
    this.depthOn = state.settings.depth25d !== false;
    this.depthCfg = this.depthOn ? DEFAULT_DEPTH_CONFIG : FLAT_DEPTH_CONFIG;
    this.sun = sunFromClock(env.clockHours, env.weather);
    this.night = env.nightLightStrength;
    this.pcx = camLeft + w / 2;
    this.pcy = camTop + h / 2 + this.depthCfg.tiltY;
    this.updateBuildings(camLeft, camTop, w, h);
    this.entityShadowGfx.clear();
    this.updatePropShadows(camLeft, camTop, w, h);

    // 2. Animated Marina Bay Water Tiles
    const waterTex = this.tex(Math.floor(state.worldTime * 2) % 2 === 0 ? 'tile_water_0' : 'tile_water_1');
    for (const wt of this.waterTiles) {
      wt.texture = waterTex;
      wt.tilePosition.x = Math.sin(state.worldTime * 0.8) * 6;
    }

    // 3. Static Lighting Modulation (Day/Night + Wet-Road Reflections)
    const lightStr = env.nightLightStrength;
    for (const lamp of this.lampSprites) {
      lamp.visible = lightStr > 0.08;
      lamp.alpha = 0.36 * lightStr;
    }
    for (const ref of this.neonLightRefs) {
      const flicker = reducedFlashing
        ? 0.94
        : 0.88 + Math.sin(state.worldTime * 7.5 + ref.seed) * 0.12;
      ref.halo.visible = lightStr > 0.08;
      ref.halo.alpha = 0.44 * lightStr * flicker;
      ref.reflection.visible = lightStr > 0.08 && env.wetness > 0.12;
      ref.reflection.alpha = 0.38 * lightStr * env.wetness * flicker;
    }

    // Sweeping Lighthouse Beam
    this.lighthouseBeam.visible = lightStr > 0.15 && Boolean(LANDMARKS.lighthouse);
    this.lighthouseBeam.rotation = state.worldTime * 0.65;
    this.lighthouseBeam.alpha = 0.55 * lightStr;

    // 4. Skid Marks, Shop Entrances, Police Spike Strips & Active Objective Beacon
    this.decalGraphics.clear();
    for (const s of state.skids) {
      this.decalGraphics
        .moveTo(s.x1, s.y1)
        .lineTo(s.x2, s.y2)
        .stroke({ color: 0x040a11, alpha: s.alpha, width: 3 });
    }

    // Shop / Safehouse entrance zones
    for (const shop of state.shops) {
      if (shop.x < camLeft - 90 || shop.x > camLeft + w + 90 || shop.y < camTop - 90 || shop.y > camTop + h + 90) {
        continue;
      }
      const hex = parseCssColorToHex(shop.accent, 0x00e5ff);
      const pulse = 0.72 + Math.sin(state.worldTime * 3.4 + shop.x * 0.02) * 0.24;
      this.decalGraphics.circle(shop.x, shop.y, 28).fill({ color: hex, alpha: 0.16 * pulse });
      this.decalGraphics.circle(shop.x, shop.y, 22).stroke({ color: hex, alpha: 0.85, width: 2 });
    }

    // Deployable police spike strips
    for (const strip of state.spikeStrips) {
      if (
        strip.x < camLeft - 120 ||
        strip.x > camLeft + w + 120 ||
        strip.y < camTop - 120 ||
        strip.y > camTop + h + 120
      ) {
        continue;
      }
      const cos = Math.cos(strip.angle);
      const sin = Math.sin(strip.angle);
      const halfL = strip.length * 0.5;
      const halfW = strip.width * 0.5;
      const alphaStrip = strip.triggered ? 0.42 : 0.95;
      const corners = [
        strip.x - cos * halfL - sin * halfW,
        strip.y - sin * halfL + cos * halfW,
        strip.x + cos * halfL - sin * halfW,
        strip.y + sin * halfL + cos * halfW,
        strip.x + cos * halfL + sin * halfW,
        strip.y + sin * halfL - cos * halfW,
        strip.x - cos * halfL + sin * halfW,
        strip.y - sin * halfL - cos * halfW,
      ];
      this.decalGraphics
        .poly(corners)
        .fill({ color: 0x1b2733, alpha: alphaStrip })
        .stroke({ color: strip.triggered ? 0x546b7d : 0xff9e3d, alpha: alphaStrip, width: 1.8 });
      // Metallic spike teeth ticks along the strip
      for (let d = -halfL + 8; d < halfL - 6; d += 12) {
        const tx = strip.x + cos * d;
        const ty = strip.y + sin * d;
        this.decalGraphics
          .moveTo(tx - sin * 4, ty + cos * 4)
          .lineTo(tx + sin * 4, ty - cos * 4)
          .stroke({ color: 0xe6f1f5, alpha: alphaStrip, width: 2.5 });
      }
      if (!strip.triggered && (reducedFlashing || Math.sin(state.worldTime * 12) > 0)) {
        this.decalGraphics
          .circle(strip.x - cos * halfL, strip.y - sin * halfL, 4)
          .fill(cbPalette.sirenPrimaryHex);
        this.decalGraphics
          .circle(strip.x + cos * halfL, strip.y + sin * halfL, 4)
          .fill(cbPalette.sirenPrimaryHex);
      }
    }

    if (state.waypoint) {
      const wp = state.waypoint;
      const isCustom = !state.hasActiveMission && state.hasCustomWaypoint;
      const col = isCustom ? 0xffd166 : 0x00e5ff;
      const pulse = (state.worldTime * 2.2) % 1;
      this.decalGraphics
        .circle(wp.x, wp.y, 22 + pulse * 42)
        .stroke({ color: col, alpha: 1 - pulse, width: 3 });
      this.decalGraphics.circle(wp.x, wp.y, 34).fill({ color: col, alpha: 0.24 });
      this.decalGraphics.circle(wp.x, wp.y, 26).stroke({ color: col, alpha: 0.95, width: 2.5 });
    }

    // 5. Puddle Ripples
    this.puddlePool.beginFrame();
    const rippleTex = this.tex('fx_puddle_ripple');
    for (const rp of state.puddleRipples) {
      if (rp.x < camLeft - 40 || rp.x > camLeft + w + 40 || rp.y < camTop - 40 || rp.y > camTop + h + 40) {
        continue;
      }
      const prog = 1 - rp.life / rp.maxLife;
      const spr = this.puddlePool.acquire(rippleTex);
      spr.position.set(rp.x, rp.y);
      const sc = 0.25 + prog * 1.1;
      spr.scale.set(sc);
      spr.alpha = (1 - prog) * 0.68 * env.wetness;
    }
    this.puddlePool.endFrame();

    // 6. Ramps & Film Reels State Sync
    const rampDoneTex = this.tex('prop_ramp_done');
    const rampTodoTex = this.tex('prop_ramp_todo');
    for (const rs of this.rampSprites) {
      rs.spr.texture = state.save.completedJumps.includes(rs.id) ? rampDoneTex : rampTodoTex;
    }
    for (const rl of this.reelSprites) {
      const collected = state.save.collectedReels.includes(rl.id);
      rl.spr.visible = !collected;
      if (!collected) {
        const pulse = 1 + Math.sin(state.worldTime * 5 + rl.x) * 0.14;
        rl.spr.scale.set(pulse);
      }
    }

    // 7. Downed Bodies
    this.bodyPool.beginFrame();
    for (const body of state.downedBodies) {
      if (
        body.x < camLeft - 50 ||
        body.x > camLeft + w + 50 ||
        body.y < camTop - 50 ||
        body.y > camTop + h + 50
      ) {
        continue;
      }
      const spr = this.bodyPool.acquire(this.tex(`char_${body.variant}_death_0`));
      spr.position.set(body.x, body.y);
      spr.scale.set(1.15);
      spr.alpha = Math.min(1, body.life / 1.5);
    }
    this.bodyPool.endFrame();

    // 8. Pre-Rotated 16-Angle Vehicles + Dynamic Headlights & Police Strobes
    this.vehiclePool.beginFrame();
    this.dynamicLightPool.beginFrame();
    const headlightTex = this.tex('fx_headlight_cone');
    const glowTex = this.tex('fx_glow_soft');

    for (const v of state.vehicles) {
      const vx = lerp(v.prevX, v.x, t);
      const vy = lerp(v.prevY, v.y, t);
      if (vx < camLeft - 220 || vx > camLeft + w + 220 || vy < camTop - 220 || vy > camTop + h + 220) {
        continue;
      }
      const vAngle = lerpAngle(v.prevAngle, v.angle, t);
      const spec = VEHICLE_SPECS[v.kind];
      const scale = v.airTimer > 0 ? 1 + Math.sin((v.airTimer / 0.85) * Math.PI) * 0.34 : 1;

      const vehTex = this.tex(resolveVehicleFrame(v.kind, vAngle, 16));
      const air = v.airTimer > 0 ? Math.sin((v.airTimer / 0.85) * Math.PI) : 0;
      const bodyH = vehicleBodyHeight(v.kind);

      // Cast shadow stays on the ground even while airborne
      const so = shadowOffset(bodyH * (0.7 + air * 2.4), this.sun);
      const grow = 1 + air * 0.12;
      this.entityShadowGfx
        .poly(
          ellipsePoly(
            vx + so.x,
            vy + so.y,
            (spec.length * 0.5 + 3) * grow,
            (spec.width * 0.5 + 2) * grow,
            vAngle,
            16
          )
        )
        .fill({ color: 0x02060c, alpha: Math.min(0.62, this.sun.alpha + 0.12) * (1 - air * 0.4) });

      // Stacked slices → solid body thickness from a flat pre-rotated sprite
      const stack = this.depthOn
        ? entitySlices(vx, vy, bodyH, 5, this.pcx, this.pcy, air * 46, this.depthCfg)
        : [{ dx: 0, dy: 0, tone: 1 }];
      for (let si = 0; si < stack.length; si++) {
        const sl = stack[si];
        const top = si === stack.length - 1;
        const spr = this.vehiclePool.acquire(vehTex);
        spr.position.set(vx + sl.dx, vy + sl.dy);
        spr.scale.set(scale);
        const g = top ? 255 : 88 + Math.round(sl.tone * 60);
        spr.tint = (g << 16) | (Math.min(255, g + 6) << 8) | Math.min(255, g + 16);
        spr.alpha = top && v.hitFlash > 0 ? 0.72 : 1;
      }

      // Dynamic Headlight Cone
      if (lightStr > 0.14) {
        const hl = this.dynamicLightPool.acquire(headlightTex);
        hl.anchor.set(0, 0.5);
        hl.position.set(
          vx + Math.cos(vAngle) * (spec.length * 0.45),
          vy + Math.sin(vAngle) * (spec.length * 0.45)
        );
        hl.rotation = vAngle;
        hl.scale.set(1.0, 0.92);
        hl.tint = 0xfff0b8;
        hl.alpha = 0.55 * lightStr;
      }

      // Police Strobe (or calm steady beacon when reducedFlashing is active)
      if (v.isPolice && (state.wantedLevel > 0 || v.driverIsPlayer)) {
        const strobe = this.dynamicLightPool.acquire(glowTex);
        strobe.anchor.set(0.5);
        strobe.position.set(vx, vy);
        strobe.rotation = 0;
        strobe.scale.set(1.75);
        strobe.tint = reducedFlashing
          ? cbPalette.sirenSecondaryHex
          : Math.sin(v.sirenPhase) > 0
            ? cbPalette.sirenPrimaryHex
            : cbPalette.sirenSecondaryHex;
        strobe.alpha = reducedFlashing ? 0.3 : 0.48;
      }
    }
    this.vehiclePool.endFrame();

    // Dynamic Muzzle Flash & Fire Zone Point Lights
    for (const mf of state.muzzleFlashes) {
      const ratio = Math.max(0, mf.life / mf.maxLife);
      const flash = this.dynamicLightPool.acquire(glowTex);
      flash.anchor.set(0.5);
      flash.position.set(mf.x, mf.y);
      flash.rotation = 0;
      const sc = (mf.radius / 60) * (0.7 + ratio * 0.4);
      flash.scale.set(sc);
      flash.tint = parseCssColorToHex(mf.color, 0xffd166);
      flash.alpha = ratio * 0.92;
    }
    if (state.fireZones) {
      for (const fz of state.fireZones) {
        const ratio = Math.max(0, Math.min(1, fz.life / fz.maxLife));
        const glow = this.dynamicLightPool.acquire(glowTex);
        glow.anchor.set(0.5);
        glow.position.set(fz.x, fz.y);
        glow.rotation = 0;
        glow.scale.set((fz.radius / 38) * (0.9 + Math.sin(state.worldTime * 17 + fz.x) * 0.1));
        glow.tint = 0xff6b35;
        glow.alpha = 0.65 * ratio;
      }
    }
    this.dynamicLightPool.endFrame();

    // 9. Animated Characters (NPCs + Player) & Umbrellas
    this.charPool.beginFrame();
    this.umbrellaPool.beginFrame();
    this.npcRingGraphics.clear();

    for (const npc of state.npcs) {
      const nx = lerp(npc.prevX, npc.x, t);
      const ny = lerp(npc.prevY, npc.y, t);
      if (nx < camLeft - 60 || nx > camLeft + w + 60 || ny < camTop - 60 || ny > camTop + h + 60) {
        continue;
      }
      const nAngle = lerpAngle(npc.prevAngle, npc.angle, t);

      // Stealth Guard Vision Cone
      if (npc.isStealthGuard) {
        const range = npc.visionRange ?? 215;
        const halfAngle = npc.visionHalfAngle ?? 0.54;
        const alert = npc.alertLevel ?? 0;
        const coneHex = alert > 60 ? 0xff2e88 : alert > 10 ? 0xff9e3d : 0x00e5ff;
        const coneAlpha = alert > 60 ? 0.28 : alert > 10 ? 0.24 : 0.16;
        const pts: number[] = [nx, ny];
        const steps = 8;
        for (let si = 0; si <= steps; si++) {
          const a = nAngle - halfAngle + (si / steps) * halfAngle * 2;
          pts.push(nx + Math.cos(a) * range, ny + Math.sin(a) * range);
        }
        this.npcRingGraphics
          .poly(pts)
          .fill({ color: coneHex, alpha: coneAlpha })
          .stroke({ color: coneHex, alpha: 0.6, width: 1.4 });
      }

      // Sniper Laser Telegraph Sight
      if (npc.archetype === 'sniper' && (npc.sniperCharge ?? 0) > 0.05) {
        const charge = Math.min(1, (npc.sniperCharge ?? 0) / 1.15);
        this.npcRingGraphics
          .moveTo(nx, ny)
          .lineTo(nx + Math.cos(nAngle) * 440, ny + Math.sin(nAngle) * 440)
          .stroke({ color: 0xff2e88, alpha: 0.35 + charge * 0.6, width: 1.2 + charge * 1.4 });
      }

      if (npc.role === 'boss' && npc.windupTimer > 0) {
        this.npcRingGraphics
          .circle(nx, ny, 22 + npc.windupTimer * 24)
          .stroke({ color: 0xffd166, width: 3 });
      }
      if (npc.isVip) {
        this.npcRingGraphics.circle(nx, ny, 17).stroke({ color: 0x00e5ff, alpha: 0.92, width: 2.4 });
      } else if (npc.isFollowTarget) {
        this.npcRingGraphics.circle(nx, ny, 18).stroke({ color: 0xff2e88, alpha: 0.92, width: 2.4 });
      } else if (npc.role === 'enemy' || npc.role === 'boss') {
        this.npcRingGraphics
          .circle(nx, ny, npc.role === 'boss' ? 20 : 14)
          .stroke({ color: npc.role === 'boss' ? 0xffd166 : 0xff3b5c, alpha: 0.78, width: 2 });
      } else if (npc.role === 'ally') {
        this.npcRingGraphics.circle(nx, ny, 14).stroke({ color: 0x10b981, alpha: 0.8, width: 2 });
      } else if (npc.role === 'civilian' && npc.pedState === 'call_police') {
        this.npcRingGraphics.circle(nx, ny, 15).stroke({ color: 0xff3b5c, alpha: 0.9, width: 2.2 });
        this.npcRingGraphics.circle(nx, ny - 22, 3.5).fill(0xff3b5c);
      } else if (npc.role === 'civilian' && npc.pedState === 'cower') {
        this.npcRingGraphics.circle(nx, ny, 12).stroke({ color: 0xffd166, alpha: 0.65, width: 1.5 });
      }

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
      const dir = angleToCardinal(nAngle);
      const moving = Math.hypot(npc.vx, npc.vy) > 12;
      const animState =
        npc.hitFlash > 0
          ? 'hurt'
          : (npc.shootAnimTimer ?? 0) > 0
            ? 'shoot'
            : moving
              ? 'walk'
              : 'idle';
      const charTex = this.tex(resolveCharacterFrame(variant, animState, dir, npc.walkCycle ?? 0));
      const charScale = npc.role === 'boss' ? 1.35 : 1.15;
      const cso = shadowOffset(CHARACTER_HEIGHT * 0.9, this.sun);
      this.entityShadowGfx
        .poly(ellipsePoly(nx + cso.x, ny + 4 + cso.y, 9, 5.5, 0, 12))
        .fill({ color: 0x02060c, alpha: Math.min(0.62, this.sun.alpha + 0.12) });
      const cStack = this.depthOn
        ? entitySlices(nx, ny - 4, CHARACTER_HEIGHT * (charScale / 1.15), 3, this.pcx, this.pcy, 0, this.depthCfg)
        : [{ dx: 0, dy: 0, tone: 1 }];
      for (let si = 0; si < cStack.length; si++) {
        const sl = cStack[si];
        const top = si === cStack.length - 1;
        const spr = this.charPool.acquire(charTex);
        spr.position.set(nx + sl.dx, ny - 4 + sl.dy);
        spr.scale.set(charScale);
        const g = top ? 255 : 92 + Math.round(sl.tone * 50);
        spr.tint = (g << 16) | (Math.min(255, g + 6) << 8) | Math.min(255, g + 16);
      }

      if (npc.hasUmbrella) {
        const umb = this.umbrellaPool.acquire(
          this.tex(`prop_umbrella_${(npc.umbrellaIndex ?? 0) % 6}`)
        );
        const lo = this.depthOn
          ? liftOffset(nx, ny, CHARACTER_HEIGHT + 12, this.pcx, this.pcy, this.depthCfg)
          : { x: 0, y: 0 };
        umb.position.set(nx + lo.x, ny - 6 + lo.y);
        umb.scale.set(1.05);
      }
    }
    this.charPool.endFrame();
    this.umbrellaPool.endFrame();

    // Player Character Sprite
    if (state.mode !== 'TITLE_DEMO' && state.player.vehicleId === null) {
      const p = state.player;
      const px = lerp(p.prevX, p.x, t);
      const py = lerp(p.prevY, p.y, t);
      const pAngle = lerpAngle(p.prevAngle, p.angle, t);

      const dodging = (p.dodgeTimer ?? 0) > 0;
      this.npcRingGraphics
        .circle(px, py, dodging ? 19 : 15)
        .stroke({ color: 0x00e5ff, alpha: dodging ? 0.95 : 0.58, width: dodging ? 3.2 : 1.8 });
      if (dodging) {
        this.npcRingGraphics.circle(px, py, 19).fill({ color: 0x00e5ff, alpha: 0.2 });
      }
      if (p.meleeSwingTimer > 0) {
        const r = p.weapon === 'pipe' ? 32 : 22;
        this.npcRingGraphics
          .arc(px + Math.cos(pAngle) * 6, py + Math.sin(pAngle) * 6, r, pAngle - 0.85, pAngle + 0.85)
          .stroke({ color: p.weapon === 'pipe' ? 0xff9e3d : 0xffd166, width: 4 });
      }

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
      this.playerSprite.visible = true;
      this.playerSprite.texture = this.tex(
        resolveCharacterFrame(state.playerOutfit ?? 'kai', animState, dir, p.walkCycle)
      );
      const pTex = this.playerSprite.texture;
      const pso = shadowOffset(CHARACTER_HEIGHT * 0.9, this.sun);
      this.entityShadowGfx
        .poly(ellipsePoly(px + pso.x, py + 4 + pso.y, 10, 6, 0, 12))
        .fill({ color: 0x02060c, alpha: Math.min(0.62, this.sun.alpha + 0.12) });
      const pStack = this.depthOn
        ? entitySlices(px, py - 4, CHARACTER_HEIGHT * 1.05, 3, this.pcx, this.pcy, 0, this.depthCfg)
        : [{ dx: 0, dy: 0, tone: 1 }];
      for (let si = 0; si < this.playerSlices.length; si++) {
        const slice = this.playerSlices[si];
        const sl = pStack[si] ?? pStack[0];
        slice.visible = this.depthOn;
        slice.texture = pTex;
        slice.position.set(px + sl.dx, py - 4 + sl.dy);
        const g = 92 + Math.round(sl.tone * 50);
        slice.tint = (g << 16) | (Math.min(255, g + 6) << 8) | Math.min(255, g + 16);
      }
      const pTop = pStack[pStack.length - 1];
      this.playerSprite.position.set(px + pTop.dx, py - 4 + pTop.dy);
    } else {
      this.playerSprite.visible = false;
      for (const slice of this.playerSlices) slice.visible = false;
    }

    // 10. Molotov Fire Zones, Thrown Projectiles, Bullets & Sprite Particles
    this.bulletGraphics.clear();
    if (state.fireZones) {
      for (const fz of state.fireZones) {
        const lifeRatio = Math.max(0, Math.min(1, fz.life / fz.maxLife));
        const flicker = 0.88 + Math.sin(state.worldTime * 19 + fz.x) * 0.12;
        this.bulletGraphics
          .circle(fz.x, fz.y, fz.radius)
          .fill({ color: 0xff6b35, alpha: 0.36 * lifeRatio * flicker });
        this.bulletGraphics
          .circle(fz.x, fz.y, fz.radius * 0.56)
          .fill({ color: 0xffd166, alpha: 0.55 * lifeRatio * flicker });
      }
    }
    if (state.thrownProjectiles) {
      for (const pr of state.thrownProjectiles) {
        const py = pr.y - pr.z * 0.55;
        this.bulletGraphics.circle(pr.x, pr.y + 4, 4.5).fill({ color: 0x040a11, alpha: 0.45 });
        if (pr.kind === 'molotov') {
          this.bulletGraphics.circle(pr.x, py, 5).fill(0xff9e3d);
          this.bulletGraphics.circle(pr.x + 2, py - 4, 3).fill(0xffd166);
        } else {
          this.bulletGraphics.circle(pr.x, py, 5).fill(0x10b981);
          if (Math.sin(state.worldTime * 22) > 0) {
            this.bulletGraphics.circle(pr.x, py, 2.5).fill(0xff3b5c);
          }
        }
      }
    }
    for (const b of state.bullets) {
      const bx = lerp(b.prevX, b.x, t);
      const by = lerp(b.prevY, b.y, t);
      this.bulletGraphics
        .moveTo(bx, by)
        .lineTo(bx - b.vx * 0.025, by - b.vy * 0.025)
        .stroke({ color: parseCssColorToHex(b.color, 0xffd166), width: 2.5 });
    }

    this.particlePool.beginFrame();
    const smokeTex = this.tex('fx_smoke_puff');
    const dotTex = this.tex('fx_particle_dot');
    for (const p of state.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'spark') {
        this.bulletGraphics
          .moveTo(p.x, p.y)
          .lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035)
          .stroke({ color: parseCssColorToHex(p.color, 0xff9e3d), alpha: a, width: 2 });
      } else if (p.kind === 'smoke') {
        const growth = 1 + (1 - a) * 0.9;
        const spr = this.particlePool.acquire(smokeTex);
        spr.position.set(p.x, p.y);
        spr.scale.set((p.size / 10) * growth);
        spr.tint = 0xdbeeff;
        spr.alpha = a * 0.58;
      } else {
        const spr = this.particlePool.acquire(dotTex);
        spr.position.set(p.x, p.y);
        spr.scale.set(Math.max(0.25, p.size / 6));
        spr.tint = parseCssColorToHex(p.color, 0x00e5ff);
        spr.alpha = a;
      }
    }
    this.particlePool.endFrame();

    // 11. Animated Coastal Palms & Hanging Laundry Lines
    for (const palm of this.palmSprites) {
      const lo = this.depthOn
        ? liftOffset(palm.baseX, palm.y, 44, this.pcx, this.pcy, this.depthCfg)
        : { x: 0, y: 0 };
      palm.spr.x = palm.baseX + Math.sin(state.worldTime * 2.2 + palm.baseX * 0.02) * 3 + lo.x;
      palm.spr.y = palm.y + lo.y;
    }
    const lhPos = LANDMARKS.lighthouse;
    if (this.lighthouseSprite && lhPos) {
      const lo = this.depthOn
        ? liftOffset(lhPos.x, lhPos.y, 90, this.pcx, this.pcy, this.depthCfg)
        : { x: 0, y: 0 };
      this.lighthouseSprite.position.set(lhPos.x + lo.x, lhPos.y + 38 + lo.y);
    }

    this.laundryGraphics.clear();
    const clothPalette = [0xff2e88, 0xffd166, 0x00e5ff, 0xe6f1f5, 0xff9e3d];
    for (const line of LAUNDRY_LINES) {
      this.laundryGraphics
        .moveTo(line.x1, line.y1)
        .lineTo(line.x2, line.y2)
        .stroke({ color: 0xc8dce6, alpha: 0.35, width: 1 });
      for (let lt = 0.2; lt <= 0.8; lt += 0.2) {
        const cx = line.x1 + (line.x2 - line.x1) * lt;
        const cy = line.y1 + (line.y2 - line.y1) * lt + Math.sin(state.worldTime * 4 + cx) * 2;
        const col = clothPalette[Math.floor((cx + cy) * 0.1) % clothPalette.length];
        this.laundryGraphics.rect(cx - 4, cy, 8, 9).fill(col);
      }
    }

    // 12. Player Waypoint Arrow
    this.waypointGraphics.clear();
    if (state.mode === 'PLAYING' && state.waypoint) {
      const px = lerp(state.player.prevX, state.player.x, t);
      const py = lerp(state.player.prevY, state.player.y, t);
      const dx = state.waypoint.x - px;
      const dy = state.waypoint.y - py;
      if (Math.hypot(dx, dy) >= 110) {
        const a = Math.atan2(dy, dx);
        const radius = state.player.vehicleId !== null ? 58 : 42;
        const ax = px + Math.cos(a) * radius;
        const ay = py + Math.sin(a) * radius;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const pts = [
          ax + cos * 10,
          ay + sin * 10,
          ax + cos * -7 - sin * -6,
          ay + sin * -7 + cos * -6,
          ax + cos * -4,
          ay + sin * -4,
          ax + cos * -7 - sin * 6,
          ay + sin * -7 + cos * 6,
        ];
        this.waypointGraphics
          .poly(pts)
          .fill(state.hasActiveMission ? 0x00e5ff : 0xffd166);
      }
    }

    // 13. Continuous Day/Night & Weather Ambient Tint
    this.ambientOverlay.clear();
    if (env.ambientAlpha > 0.005) {
      this.ambientOverlay.rect(0, 0, w, h).fill({ color: env.ambientColor, alpha: env.ambientAlpha });
    }

    // 14. Screen-space Monsoon Rain
    this.rainGraphics.clear();
    if (env.rainDensity > 0.01) {
      const count = Math.floor(state.raindrops.length * env.rainDensity);
      const dx = env.rainWindX * 0.03;
      const rainAlpha = env.weather === 'heavy_monsoon' ? 0.34 : 0.22;
      const rainWidth = env.weather === 'heavy_monsoon' ? 1.4 : 1.1;
      for (let i = 0; i < count; i++) {
        const r = state.raindrops[i];
        this.rainGraphics.moveTo(r.x, r.y).lineTo(r.x + dx, r.y + r.len);
      }
      this.rainGraphics.stroke({ color: 0xafe6ff, alpha: rainAlpha, width: rainWidth });
    }

    // 15. Aim Reticle
    this.reticleGraphics.clear();
    if (
      state.mode === 'PLAYING' &&
      state.player.vehicleId === null &&
      (state.mouseScreenX > 0 || state.mouseScreenY > 0)
    ) {
      const mx = state.mouseScreenX;
      const my = state.mouseScreenY;
      this.reticleGraphics.circle(mx, my, 8).stroke({ color: 0x00e5ff, width: 1.6 });
      this.reticleGraphics
        .moveTo(mx - 13, my)
        .lineTo(mx - 5, my)
        .moveTo(mx + 5, my)
        .lineTo(mx + 13, my)
        .moveTo(mx, my - 13)
        .lineTo(mx, my - 5)
        .moveTo(mx, my + 5)
        .lineTo(mx, my + 13)
        .stroke({ color: 0x00e5ff, width: 1.6 });
    }

    // 16. Toggleable WebGL CRT Shader Filter
    if (this.crtFilter) {
      if (state.settings.crtScanlines) {
        const uniforms = (this.crtFilter.resources as { crtUniforms?: { uniforms: { uTime: number } } })
          .crtUniforms?.uniforms;
        if (uniforms) uniforms.uTime = state.worldTime;
        if (!this.app.stage.filters || this.app.stage.filters.length === 0) {
          this.app.stage.filterArea = this.app.screen;
          this.app.stage.filters = [this.crtFilter];
        }
      } else if (this.app.stage.filters && this.app.stage.filters.length > 0) {
        this.app.stage.filters = null;
      }
    }

    // Submit batched WebGL draw calls
    this.app.render();
  }
}
