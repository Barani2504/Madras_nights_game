import { VehicleKind } from '../types';
import { VEHICLE_SPECS } from '../worldData';
import { CardinalDir } from './animation';
import { AssetPreloadProgress, AtlasJsonDescriptor, LoadedAtlas } from './atlasLoader';
import { CHARACTER_PALETTES, CharacterSpriteVariant, NEON_MONSOON_PALETTE as P } from './palette';

const ATLAS_SIZE = 2048;
const VEHICLE_ANGLES = 16;

class ShelfPacker {
  private x = 2;
  private y = 2;
  private shelfH = 0;

  public alloc(w: number, h: number): { x: number; y: number } {
    const pad = 2;
    if (this.x + w + pad > ATLAS_SIZE) {
      this.x = 2;
      this.y += this.shelfH + pad;
      this.shelfH = 0;
    }
    if (this.y + h + pad > ATLAS_SIZE) {
      throw new Error(`Procedural atlas overflow (${ATLAS_SIZE}x${ATLAS_SIZE})`);
    }
    const pos = { x: this.x, y: this.y };
    this.x += w + pad;
    if (h > this.shelfH) this.shelfH = h;
    return pos;
  }
}

function registerFrame(
  descriptor: AtlasJsonDescriptor,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  descriptor.frames[name] = {
    frame: { x, y, w, h },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w, h },
    sourceSize: { w, h },
    pivot: { x: 0.5, y: 0.5 },
  };
}

/**
 * Generates a complete, crisp 32-color pixel-art texture atlas + Aseprite-compatible JSON descriptor at boot.
 * Designed so real Aseprite `atlas.png` + `atlas.json` drops in with zero code changes.
 */
export async function generateProceduralAtlas(
  onProgress?: (p: AssetPreloadProgress) => void
): Promise<LoadedAtlas> {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create offscreen atlas canvas');
  ctx.imageSmoothingEnabled = false;

  const packer = new ShelfPacker();
  const descriptor: AtlasJsonDescriptor = {
    frames: {},
    meta: {
      app: 'Marina Nights Procedural Pixel Baker',
      version: '1.0',
      image: 'atlas.png',
      format: 'RGBA8888',
      size: { w: ATLAS_SIZE, h: ATLAS_SIZE },
      scale: '1',
    },
  };

  const addSprite = (
    name: string,
    w: number,
    h: number,
    drawFn: (c: CanvasRenderingContext2D, ox: number, oy: number) => void
  ) => {
    const { x, y } = packer.alloc(w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    drawFn(ctx, x, y);
    ctx.restore();
    registerFrame(descriptor, name, x, y, w, h);
  };

  onProgress?.({ stage: 'Baking 32x32 Neon Monsoon city tiles...', percent: 15 });
  await nextTick();
  bakeTiles(addSprite);

  onProgress?.({ stage: 'Pre-rotating 8 vehicles across 16 angles...', percent: 40 });
  await nextTick();
  bakeVehicles(addSprite);

  onProgress?.({ stage: 'Generating animated characters & NPC variants...', percent: 68 });
  await nextTick();
  bakeCharacters(addSprite);

  onProgress?.({ stage: 'Baking building props, neon signs & lighting sprites...', percent: 88 });
  await nextTick();
  bakePropsAndFx(addSprite);

  onProgress?.({ stage: 'Atlas ready', percent: 100 });

  return {
    source: canvas,
    descriptor,
    isExternal: false,
    frameCount: Object.keys(descriptor.frames).length,
  };
}

function nextTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

type AddSpriteFn = (
  name: string,
  w: number,
  h: number,
  drawFn: (c: CanvasRenderingContext2D, ox: number, oy: number) => void
) => void;

function bakeTiles(add: AddSpriteFn): void {
  // Animated Marina Bay Water tiles (32x32)
  for (let frame = 0; frame < 2; frame++) {
    add(`tile_water_${frame}`, 32, 32, (c, x, y) => {
      c.fillStyle = P.abyss;
      c.fillRect(x, y, 32, 32);
      c.fillStyle = P.deepTeal;
      c.fillRect(x, y + 4, 32, 6);
      c.fillRect(x, y + 18, 32, 6);
      // Shimmer wave pixels
      c.fillStyle = P.cyanDeep;
      const shift = frame * 8;
      c.fillRect(x + ((4 + shift) % 24), y + 6, 8, 2);
      c.fillRect(x + ((14 + shift) % 22), y + 20, 10, 2);
      c.fillStyle = P.electricCyan;
      c.fillRect(x + ((6 + shift) % 24), y + 6, 3, 1);
      c.fillRect(x + ((18 + shift) % 22), y + 20, 3, 1);
    });
  }

  // Wet Asphalt Road Horizontal (32x32)
  add('tile_road_h', 32, 32, (c, x, y) => {
    c.fillStyle = P.wetAsphalt;
    c.fillRect(x, y, 32, 32);
    // Subtle pixel asphalt grain + wet reflection streaks
    c.fillStyle = P.deepTeal;
    c.fillRect(x + 2, y + 3, 10, 2);
    c.fillRect(x + 18, y + 25, 12, 2);
    c.fillStyle = P.slateDark;
    c.fillRect(x + 6, y + 10, 6, 1);
    c.fillRect(x + 20, y + 21, 5, 1);
    // Center dashed amber marking
    c.fillStyle = P.sodiumAmber;
    c.fillRect(x + 4, y + 15, 14, 2);
  });

  // Wet Asphalt Road Vertical (32x32)
  add('tile_road_v', 32, 32, (c, x, y) => {
    c.fillStyle = P.wetAsphalt;
    c.fillRect(x, y, 32, 32);
    c.fillStyle = P.deepTeal;
    c.fillRect(x + 3, y + 4, 2, 10);
    c.fillRect(x + 25, y + 16, 2, 12);
    c.fillStyle = P.sodiumAmber;
    c.fillRect(x + 15, y + 4, 2, 14);
  });

  // Road intersection asphalt (no center dash)
  add('tile_road_plain', 32, 32, (c, x, y) => {
    c.fillStyle = P.wetAsphalt;
    c.fillRect(x, y, 32, 32);
    c.fillStyle = P.deepTeal;
    c.fillRect(x + 4, y + 6, 8, 2);
    c.fillRect(x + 18, y + 22, 8, 2);
    c.fillStyle = P.indigoShadow;
    c.fillRect(x + 12, y + 14, 6, 2);
  });

  // District Sidewalk Tiles (32x32)
  const districtFloors: Array<{ name: string; base: string; grid: string; accent: string }> = [
    { name: 'tile_ground_harbour_row', base: P.deepTeal, grid: P.slateDark, accent: P.harbourBlue },
    { name: 'tile_ground_old_town', base: '#1a1826', grid: P.warmStone, accent: P.rustBrown },
    { name: 'tile_ground_film_street', base: P.indigoShadow, grid: '#231c3d', accent: P.magentaDeep },
    { name: 'tile_ground_marina_hills', base: '#12222c', grid: P.harbourBlue, accent: P.steelMid },
  ];

  for (const df of districtFloors) {
    add(df.name, 32, 32, (c, x, y) => {
      c.fillStyle = df.base;
      c.fillRect(x, y, 32, 32);
      c.fillStyle = df.grid;
      c.fillRect(x, y + 15, 32, 1);
      c.fillRect(x + 15, y, 1, 32);
      c.fillStyle = df.accent;
      c.fillRect(x + 2, y + 2, 3, 2);
      c.fillRect(x + 18, y + 18, 3, 2);
    });
  }

  // Rooftop Texture Tiles (32x32)
  const roofs: Array<{ name: string; base: string; trim: string }> = [
    { name: 'tile_roof_harbour_row', base: P.slateDark, trim: P.harbourBlue },
    { name: 'tile_roof_old_town', base: '#272033', trim: P.warmStone },
    { name: 'tile_roof_film_street', base: '#251a38', trim: '#382454' },
    { name: 'tile_roof_marina_hills', base: '#1e2c3a', trim: P.steelMid },
  ];
  for (const rf of roofs) {
    add(rf.name, 32, 32, (c, x, y) => {
      c.fillStyle = rf.base;
      c.fillRect(x, y, 32, 32);
      c.fillStyle = rf.trim;
      c.fillRect(x, y, 32, 2);
      c.fillRect(x, y + 16, 32, 1);
      c.fillRect(x + 16, y, 1, 32);
    });
  }

  // Sea-wall concrete promenade edge (32x32)
  add('tile_seawall', 32, 32, (c, x, y) => {
    c.fillStyle = P.concreteDark;
    c.fillRect(x, y, 32, 32);
    c.fillStyle = P.concreteMid;
    c.fillRect(x, y, 32, 6);
    c.fillStyle = P.concreteLight;
    c.fillRect(x, y, 32, 2);
    c.fillStyle = P.void;
    c.fillRect(x + 15, y + 6, 2, 26);
  });
}

function bakeVehicles(add: AddSpriteFn): void {
  const kinds = Object.keys(VEHICLE_SPECS) as VehicleKind[];
  const frameSize = 96;

  for (const kind of kinds) {
    const spec = VEHICLE_SPECS[kind];
    for (let i = 0; i < VEHICLE_ANGLES; i++) {
      const angle = (i / VEHICLE_ANGLES) * Math.PI * 2;
      const frameName = `veh_${kind}_${String(i).padStart(2, '0')}`;

      add(frameName, frameSize, frameSize, (c, ox, oy) => {
        c.save();
        c.translate(ox + frameSize / 2, oy + frameSize / 2);
        c.rotate(angle);

        const L = spec.length;
        const W = spec.width;
        const hl = L / 2;
        const hw = W / 2;

        // Pixelated ground shadow
        c.fillStyle = 'rgba(4, 10, 17, 0.55)';
        c.fillRect(-hl + 3, -hw + 3, L, W);

        // Tires (4 corners or 3 for rickshaw/2 for scooter; none for speedboat)
        c.fillStyle = P.void;
        if (kind === 'speedboat') {
          // Twin outboard stern motors
          c.fillRect(-hl - 4, -8, 6, 5);
          c.fillRect(-hl - 4, 3, 6, 5);
        } else if (kind === 'scooter') {
          c.fillRect(-hl + 2, -3, 7, 6);
          c.fillRect(hl - 9, -3, 7, 6);
        } else if (kind === 'auto_rickshaw') {
          c.fillRect(-hl + 4, -hw - 1, 8, 4);
          c.fillRect(-hl + 4, hw - 3, 8, 4);
          c.fillRect(hl - 7, -3, 6, 6);
        } else {
          c.fillRect(-hl + 6, -hw - 1, 10, 4);
          c.fillRect(-hl + 6, hw - 3, 10, 4);
          c.fillRect(hl - 16, -hw - 1, 10, 4);
          c.fillRect(hl - 16, hw - 3, 10, 4);
        }

        // Body silhouette per vehicle archetype
        if (kind === 'speedboat') {
          // Pointed V-hull smuggler speedboat
          c.fillStyle = P.void;
          c.beginPath();
          c.moveTo(-hl - 1, -hw - 1);
          c.lineTo(hl * 0.42, -hw - 1);
          c.lineTo(hl + 2, 0);
          c.lineTo(hl * 0.42, hw + 1);
          c.lineTo(-hl - 1, hw + 1);
          c.closePath();
          c.fill();

          c.fillStyle = P.chalkWhite;
          c.beginPath();
          c.moveTo(-hl, -hw);
          c.lineTo(hl * 0.4, -hw);
          c.lineTo(hl, 0);
          c.lineTo(hl * 0.4, hw);
          c.lineTo(-hl, hw);
          c.closePath();
          c.fill();

          // Cyan & hot-pink hull racing stripes
          c.fillStyle = P.electricCyan;
          c.fillRect(-hl + 3, -hw + 2, L * 0.64, 3);
          c.fillRect(-hl + 3, hw - 5, L * 0.64, 3);
          c.fillStyle = P.hotPink;
          c.fillRect(hl * 0.25, -2, hl * 0.62, 4);

          // Recessed cockpit & tinted wraparound windshield
          c.fillStyle = P.deepTeal;
          c.fillRect(-hl + 8, -hw + 6, L * 0.44, W - 12);
          c.fillStyle = P.abyss;
          c.fillRect(hl * 0.08, -hw + 5, 7, W - 10);
          c.fillStyle = P.cyanDeep;
          c.fillRect(hl * 0.12, -hw + 7, 3, W - 14);
        } else if (kind === 'auto_rickshaw') {
          // Iconic yellow & black Indian auto-rickshaw
          c.fillStyle = P.taxiYellow;
          c.fillRect(-hl, -hw, L * 0.72, W);
          c.fillStyle = P.void;
          c.fillRect(-hl + 2, -hw + 2, L * 0.54, W - 4);
          // Canopy canvas folds
          c.fillStyle = P.concreteDark;
          c.fillRect(-hl + 5, -hw + 4, L * 0.36, W - 8);
          // Tapered front cowling
          c.fillStyle = P.taxiYellow;
          c.beginPath();
          c.moveTo(L * 0.2, -hw + 2);
          c.lineTo(hl, -4);
          c.lineTo(hl, 4);
          c.lineTo(L * 0.2, hw - 2);
          c.closePath();
          c.fill();
          // Windshield strip
          c.fillStyle = P.electricCyan;
          c.fillRect(L * 0.14, -hw + 4, 4, W - 8);
        } else if (kind === 'scooter') {
          c.fillStyle = P.electricCyan;
          c.fillRect(-hl + 2, -hw + 2, L - 4, W - 4);
          c.fillStyle = P.cyanDeep;
          c.fillRect(-hl + 6, -hw + 4, L - 12, W - 8);
          // Hot steel tiffin dabba strapped to rack
          c.fillStyle = P.warmGold;
          c.fillRect(-hl + 3, -5, 11, 10);
          c.fillStyle = P.sodiumAmber;
          c.fillRect(-hl + 5, -3, 7, 6);
          // Handlebars
          c.fillStyle = P.chalkWhite;
          c.fillRect(hl - 7, -hw, 3, W);
        } else {
          // Outer body chassis
          c.fillStyle = P.void;
          c.fillRect(-hl - 1, -hw - 1, L + 2, W + 2);
          c.fillStyle = spec.primaryColor;
          c.fillRect(-hl, -hw, L, W);

          // Subtle top pixel highlight bevel
          c.fillStyle = 'rgba(230, 241, 245, 0.16)';
          c.fillRect(-hl + 2, -hw + 1, L - 4, 3);

          // Hood detail / engine louver
          c.fillStyle = 'rgba(4, 10, 17, 0.3)';
          c.fillRect(hl * 0.36, -hw * 0.55, hl * 0.44, W * 0.55);

          // Cabin Roof
          c.fillStyle = spec.accentColor;
          c.fillRect(-hl * 0.52, -hw * 0.72, L * 0.48, W * 0.72);
          c.fillStyle = 'rgba(230, 241, 245, 0.2)';
          c.fillRect(-hl * 0.46, -hw * 0.62, L * 0.38, 3);

          // Windshield & Rear Window
          c.fillStyle = P.abyss;
          c.fillRect(hl * 0.22, -hw * 0.68, L * 0.14, W * 0.68);
          c.fillRect(-hl * 0.72, -hw * 0.62, L * 0.1, W * 0.62);
          // Glass cyan reflection glint
          c.fillStyle = P.cyanDeep;
          c.fillRect(hl * 0.28, -hw * 0.56, 3, W * 0.32);

          // Special vehicle trim details
          if (kind === 'taxi') {
            // Yellow roof taxi sign
            c.fillStyle = P.taxiYellow;
            c.fillRect(-4, -6, 8, 12);
            c.fillStyle = P.void;
            c.fillRect(-2, -4, 4, 8);
          } else if (kind === 'sports_coupe') {
            // Cyan twin racing stripes
            c.fillStyle = P.electricCyan;
            c.fillRect(-hl + 2, -4, L - 4, 3);
            c.fillRect(-hl + 2, 1, L - 4, 3);
            // Rear spoiler
            c.fillStyle = P.void;
            c.fillRect(-hl + 1, -hw + 1, 5, W - 2);
          } else if (kind === 'police_cruiser') {
            // Police roof siren bar
            c.fillStyle = P.crimsonRed;
            c.fillRect(-4, -hw * 0.65, 6, hw * 0.62);
            c.fillStyle = P.policeBlue;
            c.fillRect(-4, 1, 6, hw * 0.62);
            c.fillStyle = P.chalkWhite;
            c.fillRect(-2, -2, 3, 4);
          } else if (kind === 'armoured_van') {
            // Steel reinforcement ribs
            c.fillStyle = P.concreteLight;
            for (let rx = -hl + 10; rx < hl - 16; rx += 12) {
              c.fillRect(rx, -hw + 2, 3, W - 4);
            }
          } else if (kind === 'gold_truck') {
            // Canvas cargo bed with gold bars peeking
            c.fillStyle = P.rustBrown;
            c.fillRect(-hl + 3, -hw + 3, L * 0.62, W - 6);
            c.fillStyle = P.warmGold;
            c.fillRect(-hl + 8, -hw + 6, 12, 8);
            c.fillRect(-hl + 24, -hw + 6, 12, 8);
            c.fillRect(-hl + 8, hw - 14, 12, 8);
          } else if (kind === 'rusty_sedan') {
            // Rust patch details on Gears' battered sedan
            c.fillStyle = P.rustBrown;
            c.fillRect(hl * 0.45, -hw + 3, 8, 6);
            c.fillRect(-hl + 6, hw - 9, 10, 6);
          }
        }

        // Taillights & Headlight lenses
        c.fillStyle = P.crimsonRed;
        c.fillRect(-hl, -hw + 2, 3, 5);
        c.fillRect(-hl, hw - 7, 3, 5);
        c.fillStyle = P.warmGold;
        c.fillRect(hl - 3, -hw + 2, 3, 5);
        c.fillRect(hl - 3, hw - 7, 3, 5);

        c.restore();
      });
    }
  }
}

function bakeCharacters(add: AddSpriteFn): void {
  const variants = Object.keys(CHARACTER_PALETTES) as CharacterSpriteVariant[];
  const dirs: CardinalDir[] = ['n', 's', 'e', 'w'];

  const drawChar = (
    c: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    variant: CharacterSpriteVariant,
    dir: CardinalDir,
    pose: 'idle' | 'walk0' | 'walk1' | 'shoot' | 'melee0' | 'melee1' | 'hurt' | 'death'
  ) => {
    const pal = CHARACTER_PALETTES[variant];
    const cx = ox + 12;
    const cy = oy + 16;

    if (pose === 'death') {
      // Downed horizontal silhouette
      c.fillStyle = 'rgba(4, 10, 17, 0.55)';
      c.fillRect(ox + 3, oy + 14, 18, 9);
      c.fillStyle = pal.pants;
      c.fillRect(ox + 4, oy + 15, 7, 6);
      c.fillStyle = pal.shirt;
      c.fillRect(ox + 10, oy + 14, 7, 7);
      c.fillStyle = P.skinMid;
      c.fillRect(ox + 17, oy + 15, 4, 5);
      return;
    }

    const flash = pose === 'hurt';
    const shirt = flash ? P.chalkWhite : pal.shirt;
    const trim = flash ? P.crimsonRed : pal.trim;
    const pants = flash ? P.chalkWhite : pal.pants;
    const skin = flash ? P.chalkWhite : P.skinLight;

    // Ground drop shadow
    c.fillStyle = 'rgba(4, 10, 17, 0.5)';
    c.fillRect(cx - 6, cy + 7, 12, 4);

    // Legs / stride offset
    const stride = pose === 'walk0' ? -2 : pose === 'walk1' ? 2 : 0;
    c.fillStyle = pants;
    if (dir === 'e' || dir === 'w') {
      c.fillRect(cx - 3 + stride, cy + 3, 4, 6);
      c.fillRect(cx - 1 - stride, cy + 3, 4, 6);
    } else {
      c.fillRect(cx - 5, cy + 3 + (stride > 0 ? 1 : 0), 4, 6);
      c.fillRect(cx + 1, cy + 3 + (stride < 0 ? 1 : 0), 4, 6);
    }

    // Torso / Jacket
    c.fillStyle = P.void;
    c.fillRect(cx - 7, cy - 6, 14, 11);
    c.fillStyle = shirt;
    c.fillRect(cx - 6, cy - 5, 12, 9);
    // Collar / trim stripe
    c.fillStyle = trim;
    c.fillRect(cx - 4, cy - 5, 8, 2);

    // Head
    c.fillStyle = P.void;
    c.fillRect(cx - 5, cy - 13, 10, 9);
    c.fillStyle = skin;
    c.fillRect(cx - 4, cy - 12, 8, 7);

    // Hair / Police Cap / Boss Silver Hair
    c.fillStyle =
      variant === 'boss_rathnavel'
        ? P.mistGrey
        : variant === 'police'
          ? P.steelMid
          : P.hairBlack;
    c.fillRect(cx - 4, cy - 13, 8, 3);
    if (dir === 'n') {
      c.fillRect(cx - 4, cy - 11, 8, 5);
    } else if (dir === 's') {
      // Eyes facing south
      c.fillStyle = P.void;
      c.fillRect(cx - 3, cy - 9, 2, 2);
      c.fillRect(cx + 1, cy - 9, 2, 2);
    } else if (dir === 'e') {
      c.fillStyle = P.void;
      c.fillRect(cx + 1, cy - 9, 2, 2);
    } else {
      c.fillStyle = P.void;
      c.fillRect(cx - 3, cy - 9, 2, 2);
    }

    // Shoot pose: extended weapon + bright muzzle glint
    if (pose === 'shoot') {
      c.fillStyle = P.chalkWhite;
      if (dir === 'e') {
        c.fillRect(cx + 5, cy - 2, 6, 2);
        c.fillStyle = P.warmGold;
        c.fillRect(cx + 10, cy - 3, 2, 4);
      } else if (dir === 'w') {
        c.fillRect(cx - 11, cy - 2, 6, 2);
        c.fillStyle = P.warmGold;
        c.fillRect(cx - 12, cy - 3, 2, 4);
      } else if (dir === 'n') {
        c.fillRect(cx + 3, cy - 11, 2, 6);
        c.fillStyle = P.warmGold;
        c.fillRect(cx + 2, cy - 13, 4, 2);
      } else {
        c.fillRect(cx + 3, cy + 2, 2, 6);
        c.fillStyle = P.warmGold;
        c.fillRect(cx + 2, cy + 7, 4, 2);
      }
    }

    // Melee pose: iron pipe / fist swing arc
    if (pose === 'melee0' || pose === 'melee1') {
      c.fillStyle = pose === 'melee1' ? P.warmGold : P.sodiumAmber;
      if (dir === 'e') c.fillRect(cx + 5, cy - 5 + (pose === 'melee1' ? 5 : 0), 6, 3);
      else if (dir === 'w') c.fillRect(cx - 11, cy - 5 + (pose === 'melee1' ? 5 : 0), 6, 3);
      else if (dir === 'n') c.fillRect(cx - 5 + (pose === 'melee1' ? 6 : 0), cy - 14, 5, 3);
      else c.fillRect(cx - 5 + (pose === 'melee1' ? 6 : 0), cy + 5, 5, 3);
    }
  };

  for (const variant of variants) {
    for (const dir of dirs) {
      add(`char_${variant}_idle_${dir}`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'idle'));
      add(`char_${variant}_walk_${dir}_0`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'walk0'));
      add(`char_${variant}_walk_${dir}_1`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'walk1'));
      add(`char_${variant}_shoot_${dir}`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'shoot'));
      add(`char_${variant}_melee_${dir}_0`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'melee0'));
      add(`char_${variant}_melee_${dir}_1`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'melee1'));
      add(`char_${variant}_hurt_${dir}`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'hurt'));
    }
    add(`char_${variant}_death_0`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, 's', 'death'));
  }

  // Monsoon Umbrellas (28x28)
  const umbrellaCols = [P.hotPink, P.electricCyan, P.warmGold, P.sodiumAmber, P.policeBlue, P.magentaDeep];
  umbrellaCols.forEach((col, i) => {
    add(`prop_umbrella_${i}`, 28, 28, (c, x, y) => {
      c.fillStyle = P.void;
      c.beginPath();
      c.arc(x + 14, y + 14, 13, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = col;
      c.beginPath();
      c.arc(x + 14, y + 14, 11.5, 0, Math.PI * 2);
      c.fill();
      // Canopy ribs
      c.strokeStyle = 'rgba(230, 241, 245, 0.35)';
      c.lineWidth = 1;
      for (let a = 0; a < Math.PI; a += Math.PI / 4) {
        c.beginPath();
        c.moveTo(x + 14 - Math.cos(a) * 11, y + 14 - Math.sin(a) * 11);
        c.lineTo(x + 14 + Math.cos(a) * 11, y + 14 + Math.sin(a) * 11);
        c.stroke();
      }
      c.fillStyle = P.chalkWhite;
      c.fillRect(x + 13, y + 13, 2, 2);
    });
  });
}

function bakePropsAndFx(add: AddSpriteFn): void {
  // Rooftop AC unit & Water Tank (32x32)
  add('prop_water_tank', 32, 32, (c, x, y) => {
    c.fillStyle = P.void;
    c.fillRect(x + 4, y + 4, 24, 24);
    c.fillStyle = P.concreteDark;
    c.fillRect(x + 6, y + 6, 20, 20);
    c.fillStyle = P.concreteMid;
    c.fillRect(x + 8, y + 8, 16, 16);
    c.fillStyle = P.cyanDeep;
    c.beginPath();
    c.arc(x + 16, y + 16, 6, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.chalkWhite;
    c.fillRect(x + 14, y + 14, 2, 2);
  });

  add('prop_ac_unit', 24, 24, (c, x, y) => {
    c.fillStyle = P.void;
    c.fillRect(x + 2, y + 4, 20, 16);
    c.fillStyle = P.concreteMid;
    c.fillRect(x + 3, y + 5, 18, 14);
    c.fillStyle = P.abyss;
    c.beginPath();
    c.arc(x + 10, y + 12, 5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.concreteLight;
    c.fillRect(x + 16, y + 7, 4, 10);
  });

  // Hand-painted 1987 Film Posters strip (48x14)
  add('prop_posters', 48, 14, (c, x, y) => {
    const cols = [P.hotPink, P.warmGold, P.electricCyan];
    cols.forEach((col, idx) => {
      const px = x + 2 + idx * 15;
      c.fillStyle = P.void;
      c.fillRect(px, y + 1, 13, 12);
      c.fillStyle = col;
      c.fillRect(px + 1, y + 2, 11, 10);
      c.fillStyle = P.indigoShadow;
      c.fillRect(px + 3, y + 4, 7, 4);
      c.fillStyle = P.chalkWhite;
      c.fillRect(px + 2, y + 9, 9, 2);
    });
  });

  // Tea Stall Striped Awning (64x14)
  add('prop_awning_tea', 64, 14, (c, x, y) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 === 0 ? P.sodiumAmber : P.terracotta;
      c.fillRect(x + i * 8, y + 1, 8, 12);
    }
    c.fillStyle = P.warmGold;
    c.fillRect(x, y + 11, 64, 2);
  });

  // Coastal Palm Tree (56x56)
  add('prop_palm_tree', 56, 56, (c, x, y) => {
    c.save();
    c.translate(x + 28, y + 28);
    c.fillStyle = 'rgba(4,10,17,0.45)';
    c.beginPath();
    c.arc(4, 5, 21, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 7; i++) {
      c.rotate((Math.PI * 2) / 7);
      c.fillStyle = P.palmDark;
      c.fillRect(2, -4, 22, 8);
      c.fillStyle = P.palmMid;
      c.fillRect(4, -2, 18, 4);
    }
    c.fillStyle = P.rustBrown;
    c.fillRect(-3, -3, 6, 6);
    c.restore();
  });

  // Marina Lighthouse Tower (72x72)
  add('prop_lighthouse', 72, 72, (c, x, y) => {
    const cx = x + 36;
    const cy = y + 36;
    c.fillStyle = P.concreteDark;
    c.beginPath();
    c.arc(cx, cy, 33, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.concreteMid;
    c.beginPath();
    c.arc(cx, cy, 26, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.chalkWhite;
    c.beginPath();
    c.arc(cx, cy, 19, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.crimsonRed;
    c.beginPath();
    c.arc(cx, cy, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.warmGold;
    c.beginPath();
    c.arc(cx, cy, 6, 0, Math.PI * 2);
    c.fill();
  });

  // Stunt Ramp sprites (64x44)
  for (const done of [false, true]) {
    add(done ? 'prop_ramp_done' : 'prop_ramp_todo', 64, 44, (c, x, y) => {
      c.fillStyle = done ? P.deepTeal : P.warmStone;
      c.fillRect(x + 2, y + 2, 60, 40);
      c.strokeStyle = done ? P.electricCyan : P.warmGold;
      c.lineWidth = 2;
      c.strokeRect(x + 3, y + 3, 58, 38);
      for (let cx = 16; cx <= 48; cx += 14) {
        c.beginPath();
        c.moveTo(x + cx - 6, y + 12);
        c.lineTo(x + cx + 4, y + 22);
        c.lineTo(x + cx - 6, y + 32);
        c.stroke();
      }
    });
  }

  // Golden Film Reel Collectible (32x32)
  add('prop_film_reel', 32, 32, (c, x, y) => {
    const cx = x + 16;
    const cy = y + 16;
    c.fillStyle = P.void;
    c.beginPath();
    c.arc(cx, cy, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.warmGold;
    c.beginPath();
    c.arc(cx, cy, 10, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.indigoShadow;
    c.beginPath();
    c.arc(cx, cy, 3, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      c.beginPath();
      c.arc(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6, 2, 0, Math.PI * 2);
      c.fill();
    }
  });

  // Soft Additive Radial Glow Sprite (128x128) — tinted at runtime for streetlamps, neon, sirens, muzzle flashes!
  add('fx_glow_soft', 128, 128, (c, x, y) => {
    const g = c.createRadialGradient(x + 64, y + 64, 2, x + 64, y + 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(x, y, 128, 128);
  });

  // Headlight Cone Sprite (176x112)
  add('fx_headlight_cone', 176, 112, (c, x, y) => {
    const g = c.createLinearGradient(x, y + 56, x + 176, y + 56);
    g.addColorStop(0, 'rgba(255, 245, 200, 0.55)');
    g.addColorStop(1, 'rgba(255, 245, 200, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x, y + 42);
    c.lineTo(x + 176, y + 4);
    c.lineTo(x + 176, y + 108);
    c.lineTo(x, y + 70);
    c.closePath();
    c.fill();
  });

  // Lighthouse Sweeping Beam Sprite (256x96)
  add('fx_lighthouse_beam', 256, 96, (c, x, y) => {
    const g = c.createLinearGradient(x, y + 48, x + 256, y + 48);
    g.addColorStop(0, 'rgba(255, 248, 210, 0.52)');
    g.addColorStop(1, 'rgba(255, 248, 210, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x, y + 40);
    c.lineTo(x + 256, y + 2);
    c.lineTo(x + 256, y + 94);
    c.lineTo(x, y + 56);
    c.closePath();
    c.fill();
  });

  // Particle & Ripple Sprites (16x16 / 32x32)
  add('fx_particle_dot', 16, 16, (c, x, y) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(x + 8, y + 8, 6, 0, Math.PI * 2);
    c.fill();
  });

  add('fx_smoke_puff', 24, 24, (c, x, y) => {
    const g = c.createRadialGradient(x + 12, y + 12, 1, x + 12, y + 12, 11);
    g.addColorStop(0, 'rgba(230,241,245,0.75)');
    g.addColorStop(1, 'rgba(230,241,245,0)');
    c.fillStyle = g;
    c.fillRect(x, y, 24, 24);
  });

  add('fx_puddle_ripple', 32, 32, (c, x, y) => {
    c.strokeStyle = 'rgba(0, 229, 255, 0.65)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(x + 16, y + 16, 12, 0, Math.PI * 2);
    c.stroke();
  });
}

export interface CharacterFaceOptions {
  moustache?: 'none' | 'thin' | 'bushy';
  sunglasses?: boolean;
  bindi?: boolean;
  browHex?: string;
  lipHex?: string;
  ageLines?: boolean;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  if (!Number.isFinite(n)) return [184, 130, 94];
  return [(n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}

function rgbScale(rgb: [number, number, number], factor: number, alpha = 1): string {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
  return alpha >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha.toFixed(2)})`;
}

/**
 * Generates a deterministic 128x128 UV-mapped human face texture for 3D character heads.
 * Centered at u = 0.5 (x = 64) so it aligns directly onto the +X forward hemisphere of a SphereGeometry.
 * Zero Math.random() calls; all shading is derived from skinHex and CharacterFaceOptions.
 */
export function generateCharacterFaceCanvas(
  skinHex: string,
  opts: CharacterFaceOptions = {}
): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const baseRgb = hexToRgbTuple(skinHex || '#b8825e');
  const browCol = opts.browHex || '#161214';
  const lipCol = opts.lipHex || rgbScale(baseRgb, 0.68);
  const cx = 64;
  const cy = 66;

  // Base skin fill across full head UV
  ctx.fillStyle = rgbScale(baseRgb, 1.0);
  ctx.fillRect(0, 0, size, size);

  // Subtle top-to-chin vertical warmth & under-jaw ambient occlusion
  const faceShade = ctx.createLinearGradient(0, 18, 0, 112);
  faceShade.addColorStop(0.0, rgbScale(baseRgb, 0.88));
  faceShade.addColorStop(0.32, rgbScale(baseRgb, 1.06));
  faceShade.addColorStop(0.68, rgbScale(baseRgb, 0.97));
  faceShade.addColorStop(1.0, rgbScale(baseRgb, 0.72));
  ctx.fillStyle = faceShade;
  ctx.fillRect(0, 0, size, size);

  // Warm cheek & forehead highlight plane
  const cheekGlow = ctx.createRadialGradient(cx, cy - 6, 3, cx, cy, 34);
  cheekGlow.addColorStop(0, rgbScale(baseRgb, 1.1, 0.45));
  cheekGlow.addColorStop(1, rgbScale(baseRgb, 0.95, 0));
  ctx.fillStyle = cheekGlow;
  ctx.fillRect(cx - 34, cy - 34, 68, 68);

  // Subtle cheekbone & temple contour shading
  ctx.fillStyle = rgbScale(baseRgb, 0.8, 0.35);
  ctx.beginPath();
  ctx.ellipse(cx - 17, cy + 8, 7, 11, 0.25, 0, Math.PI * 2);
  ctx.ellipse(cx + 17, cy + 8, 7, 11, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Orbital eye socket shadows
  const eyeY = cy - 6;
  const eyeOffsetX = 9.5;
  ctx.fillStyle = rgbScale(baseRgb, 0.74, 0.55);
  ctx.beginPath();
  ctx.ellipse(cx - eyeOffsetX, eyeY, 6.2, 4.2, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + eyeOffsetX, eyeY, 6.2, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes (sclera, deep brown iris, pupil, specular catchlight, upper lash line)
  for (const side of [-1, 1]) {
    const ex = cx + side * eyeOffsetX;
    // Sclera
    ctx.fillStyle = '#ece8e2';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 4.3, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Iris
    ctx.fillStyle = '#241610';
    ctx.beginPath();
    ctx.arc(ex, eyeY, 2.0, 0, Math.PI * 2);
    ctx.fill();
    // Pupil
    ctx.fillStyle = '#080608';
    ctx.beginPath();
    ctx.arc(ex, eyeY, 1.0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle catchlight
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(ex - 0.9, eyeY - 1.1, 1.0, 1.0);
    // Upper eyelid & lashes
    ctx.strokeStyle = '#140f12';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ex - 4.4, eyeY - 0.4);
    ctx.quadraticCurveTo(ex, eyeY - 3.3, ex + 4.4, eyeY - 0.4);
    ctx.stroke();
  }

  // Expressive eyebrows
  ctx.strokeStyle = browCol;
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 14.5, eyeY - 4.8);
  ctx.quadraticCurveTo(cx - 9.5, eyeY - 6.8, cx - 4.5, eyeY - 4.6);
  ctx.moveTo(cx + 4.5, eyeY - 4.6);
  ctx.quadraticCurveTo(cx + 9.5, eyeY - 6.8, cx + 14.5, eyeY - 4.8);
  ctx.stroke();

  // Optional bindi on forehead
  if (opts.bindi) {
    ctx.fillStyle = '#c81e32';
    ctx.beginPath();
    ctx.arc(cx, eyeY - 6.8, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose bridge highlight + nostrils shadow
  ctx.fillStyle = rgbScale(baseRgb, 1.12, 0.55);
  ctx.fillRect(cx - 1.2, eyeY + 0.5, 2.4, 9.5);
  ctx.fillStyle = rgbScale(baseRgb, 0.68, 0.55);
  ctx.beginPath();
  ctx.ellipse(cx, eyeY + 11.2, 3.8, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgbScale(baseRgb, 0.45, 0.72);
  ctx.beginPath();
  ctx.arc(cx - 2.1, eyeY + 11.4, 1.05, 0, Math.PI * 2);
  ctx.arc(cx + 2.1, eyeY + 11.4, 1.05, 0, Math.PI * 2);
  ctx.fill();

  // Optional age/laugh lines
  if (opts.ageLines) {
    ctx.strokeStyle = rgbScale(baseRgb, 0.68, 0.45);
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(cx - 7, eyeY + 11);
    ctx.quadraticCurveTo(cx - 9, eyeY + 16, cx - 7, eyeY + 20);
    ctx.moveTo(cx + 7, eyeY + 11);
    ctx.quadraticCurveTo(cx + 9, eyeY + 16, cx + 7, eyeY + 20);
    ctx.stroke();
  }

  // Lips (upper darker shade + fuller lower lip + parting line)
  const mouthY = cy + 12.2;
  ctx.fillStyle = lipCol;
  ctx.beginPath();
  ctx.moveTo(cx - 6.5, mouthY);
  ctx.quadraticCurveTo(cx - 2.5, mouthY - 2.2, cx, mouthY - 1.1);
  ctx.quadraticCurveTo(cx + 2.5, mouthY - 2.2, cx + 6.5, mouthY);
  ctx.quadraticCurveTo(cx, mouthY + 3.4, cx - 6.5, mouthY);
  ctx.fill();

  ctx.strokeStyle = rgbScale(baseRgb, 0.36, 0.72);
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(cx - 6.2, mouthY + 0.1);
  ctx.quadraticCurveTo(cx, mouthY + 0.8, cx + 6.2, mouthY + 0.1);
  ctx.stroke();

  // Classic 1987 Madras moustache variants
  if (opts.moustache && opts.moustache !== 'none') {
    ctx.fillStyle = browCol;
    const thick = opts.moustache === 'bushy' ? 3.2 : 1.9;
    const span = opts.moustache === 'bushy' ? 9.5 : 7.8;
    ctx.beginPath();
    ctx.moveTo(cx - span, mouthY - 0.5);
    ctx.quadraticCurveTo(cx - span * 0.45, mouthY - 2.6 - thick * 0.6, cx, mouthY - 1.8);
    ctx.quadraticCurveTo(cx + span * 0.45, mouthY - 2.6 - thick * 0.6, cx + span, mouthY - 0.5);
    ctx.quadraticCurveTo(cx + span * 0.45, mouthY - 0.6, cx, mouthY - 0.9);
    ctx.quadraticCurveTo(cx - span * 0.45, mouthY - 0.6, cx - span, mouthY - 0.5);
    ctx.fill();
  }

  // Optional 1987 retro aviator sunglasses
  if (opts.sunglasses) {
    ctx.fillStyle = '#091118';
    ctx.strokeStyle = '#c8b482';
    ctx.lineWidth = 1.2;
    for (const side of [-1, 1]) {
      const lx = cx + side * eyeOffsetX;
      ctx.beginPath();
      ctx.ellipse(lx, eyeY + 0.8, 6.2, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Diagonal cyan-gold lens glint
      ctx.fillStyle = 'rgba(120, 220, 240, 0.32)';
      ctx.fillRect(lx - 3.2, eyeY - 1.8, 3.2, 1.4);
      ctx.fillStyle = '#091118';
    }
    ctx.beginPath();
    ctx.moveTo(cx - 3.3, eyeY - 0.4);
    ctx.lineTo(cx + 3.3, eyeY - 0.4);
    ctx.stroke();
  }

  // Hairline back-of-head dark fill (helps blend with sculpted 3D hair mesh)
  ctx.fillStyle = browCol;
  ctx.fillRect(0, 0, size, 24);
  ctx.fillRect(0, 24, 24, 62);
  ctx.fillRect(size - 24, 24, 24, 62);

  return canvas;
}

