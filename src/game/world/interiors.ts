import * as THREE from 'three';
import type { ActiveInteriorState } from '../simTypes';
import type { ShopEntrance, ShopKind } from '../types';

/**
 * interiors.ts — Stage 5 Real Enterable 3D Interior Cells
 *
 * Provides walkable, lit 3D interior rooms for 1987 Madras venues:
 *  - Gears' Garage (car lift, oil drums, workbenches, spare tire stacks, warm sodium worklamps)
 *  - Harbour Armaments / Weapon Shop (steel gun counter, display racks, wooden ammo crates)
 *  - Mount Road Tailors / Clothing Shop (fabric bolt shelves, tailor counter, garment racks)
 *  - Kai's Safehouse & Madras Tea Room (tiled veranda floor, wooden table, brass tea samovar, warm tube lights)
 *
 * Each interior cell is placed at an isolated world offset (`x <= -2200, y <= -2200`)
 * so it never collides with outdoor Madras buildings or chunks, while preserving
 * Kai's exact outdoor `(x, y, angle)` for seamless exit right back onto the street.
 */

export interface InteriorCellSpec {
  shopKind: ShopKind;
  originX: number;
  originY: number;
  roomWidth: number;
  roomDepth: number;
  roomHeight: number;
  spawnOffsetX: number;
  spawnOffsetY: number;
  counterOffsetX: number;
  counterOffsetY: number;
  exitOffsetX: number;
  exitOffsetY: number;
  wallColorHex: number;
  floorColorHex: number;
  accentColorHex: number;
  keeperName: string;
  counterActionLabel: string;
}

export const INTERIOR_CELL_SPECS: Record<ShopKind, InteriorCellSpec> = {
  garage: {
    shopKind: 'garage',
    originX: -2600,
    originY: -2600,
    roomWidth: 220,
    roomDepth: 200,
    roomHeight: 74,
    spawnOffsetX: 0,
    spawnOffsetY: 66,
    counterOffsetX: -54,
    counterOffsetY: -46,
    exitOffsetX: 0,
    exitOffsetY: 84,
    wallColorHex: 0x5c574d,
    floorColorHex: 0x3b4046,
    accentColorHex: 0xd98a2b,
    keeperName: 'Gears',
    counterActionLabel: 'Talk to Gears · Repair & Customise',
  },
  weapon: {
    shopKind: 'weapon',
    originX: -3200,
    originY: -2600,
    roomWidth: 185,
    roomDepth: 170,
    roomHeight: 62,
    spawnOffsetX: 0,
    spawnOffsetY: 54,
    counterOffsetX: 0,
    counterOffsetY: -42,
    exitOffsetX: 0,
    exitOffsetY: 70,
    wallColorHex: 0x454a52,
    floorColorHex: 0x31363c,
    accentColorHex: 0xc9423a,
    keeperName: 'Armourer',
    counterActionLabel: 'Browse Harbour Armaments',
  },
  clothing: {
    shopKind: 'clothing',
    originX: -3800,
    originY: -2600,
    roomWidth: 190,
    roomDepth: 175,
    roomHeight: 64,
    spawnOffsetX: 0,
    spawnOffsetY: 56,
    counterOffsetX: 0,
    counterOffsetY: -44,
    exitOffsetX: 0,
    exitOffsetY: 72,
    wallColorHex: 0x736355,
    floorColorHex: 0x4f433a,
    accentColorHex: 0x2f8a7d,
    keeperName: 'Master Tailor',
    counterActionLabel: 'Browse 1987 Madras Outfits',
  },
  safehouse: {
    shopKind: 'safehouse',
    originX: -4400,
    originY: -2600,
    roomWidth: 195,
    roomDepth: 180,
    roomHeight: 64,
    spawnOffsetX: 0,
    spawnOffsetY: 58,
    counterOffsetX: 0,
    counterOffsetY: -42,
    exitOffsetX: 0,
    exitOffsetY: 74,
    wallColorHex: 0x6b6052,
    floorColorHex: 0x4a3d33,
    accentColorHex: 0x00b4cc,
    keeperName: 'Tea & Loft Desk',
    counterActionLabel: 'Rest, Save & Tea Counter',
  },
};

export function createActiveInteriorState(
  shop: ShopEntrance,
  exitWorldX: number,
  exitWorldY: number,
  exitWorldAngle: number
): ActiveInteriorState {
  const spec = INTERIOR_CELL_SPECS[shop.kind] ?? INTERIOR_CELL_SPECS.safehouse;
  return {
    shopId: shop.id,
    shopKind: shop.kind,
    shopName: shop.name,
    originX: spec.originX,
    originY: spec.originY,
    exitWorldX,
    exitWorldY,
    exitWorldAngle,
    roomWidth: spec.roomWidth,
    roomDepth: spec.roomDepth,
    counterX: spec.originX + spec.counterOffsetX,
    counterY: spec.originY + spec.counterOffsetY,
    exitDoorX: spec.originX + spec.exitOffsetX,
    exitDoorY: spec.originY + spec.exitOffsetY,
  };
}

export function getInteriorSpawnPosition(interior: ActiveInteriorState): { x: number; y: number } {
  const spec = INTERIOR_CELL_SPECS[interior.shopKind] ?? INTERIOR_CELL_SPECS.safehouse;
  return {
    x: interior.originX + spec.spawnOffsetX,
    y: interior.originY + spec.spawnOffsetY,
  };
}

/**
 * Pure interior room collision check: keeps Kai cleanly inside the room walls and outside the solid counter.
 */
export function isBlockedInsideInterior(
  interior: ActiveInteriorState,
  x: number,
  y: number,
  radius = 12
): boolean {
  const halfW = interior.roomWidth * 0.5 - radius - 4;
  const halfD = interior.roomDepth * 0.5 - radius - 4;
  if (Math.abs(x - interior.originX) > halfW || Math.abs(y - interior.originY) > halfD) {
    return true;
  }
  // Solid service counter barrier slightly behind counter interaction point
  const counterBarrierY = interior.counterY - 18;
  if (Math.abs(x - interior.counterX) < 42 && Math.abs(y - counterBarrierY) < 12) {
    return true;
  }
  return false;
}

export function isNearInteriorCounter(interior: ActiveInteriorState, x: number, y: number): boolean {
  return Math.hypot(x - interior.counterX, y - interior.counterY) < 48;
}

export function isNearInteriorExit(interior: ActiveInteriorState, x: number, y: number): boolean {
  return Math.hypot(x - interior.exitDoorX, y - interior.exitDoorY) < 34;
}

/**
 * Lazily builds and toggles Three.js 3D interior rooms for each venue kind.
 * Zero GPU overhead while player is outdoors; rooms stay hidden until entered.
 */
export class Interior3DManager {
  private readonly root = new THREE.Group();
  private readonly builtRooms = new Map<ShopKind, THREE.Group>();
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private activeKind: ShopKind | null = null;

  constructor(scene: THREE.Scene) {
    this.root.name = 'stage5_interiors';
    this.root.visible = false;
    scene.add(this.root);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  public sync(activeInterior: ActiveInteriorState | null): void {
    if (!activeInterior) {
      if (this.activeKind !== null) {
        this.root.visible = false;
        this.activeKind = null;
      }
      return;
    }

    const kind = activeInterior.shopKind;
    this.root.visible = true;
    if (this.activeKind === kind) return;
    this.activeKind = kind;

    if (!this.builtRooms.has(kind)) {
      const room = this.buildRoom(INTERIOR_CELL_SPECS[kind] ?? INTERIOR_CELL_SPECS.safehouse);
      this.builtRooms.set(kind, room);
      this.root.add(room);
    }

    for (const [k, group] of this.builtRooms) {
      group.visible = k === kind;
    }
  }

  private buildRoom(spec: InteriorCellSpec): THREE.Group {
    const g = new THREE.Group();
    g.position.set(spec.originX, 0, spec.originY);
    const w = spec.roomWidth;
    const d = spec.roomDepth;
    const h = spec.roomHeight;

    const floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: spec.floorColorHex, roughness: 0.78, metalness: 0.06 })
    );
    const wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: spec.wallColorHex, roughness: 0.88, metalness: 0.03 })
    );
    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2b2824, roughness: 0.72, metalness: 0.14 })
    );
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.74, metalness: 0.06 })
    );
    const metalMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5d6770, roughness: 0.42, metalness: 0.65 })
    );
    const accentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.accentColorHex,
        emissive: spec.accentColorHex,
        emissiveIntensity: 0.45,
        roughness: 0.45,
      })
    );
    const tubeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff3d6,
        emissive: 0xffe4b3,
        emissiveIntensity: 1.3,
        roughness: 0.2,
      })
    );

    // Tiled Floor & Ceiling
    const floor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, 2, d)), floorMat);
    floor.position.set(0, -1, 0);
    floor.receiveShadow = true;
    g.add(floor);

    const ceil = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w + 6, 3, d + 6)), trimMat);
    ceil.position.set(0, h + 1.5, 0);
    g.add(ceil);

    // 4 Walls (North, South, West, East)
    const wallN = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w + 4, h, 4)), wallMat);
    wallN.position.set(0, h * 0.5, -d * 0.5 - 2);
    const wallS = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w + 4, h, 4)), wallMat);
    wallS.position.set(0, h * 0.5, d * 0.5 + 2);
    const wallW = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4, h, d + 4)), wallMat);
    wallW.position.set(-w * 0.5 - 2, h * 0.5, 0);
    const wallE = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4, h, d + 4)), wallMat);
    wallE.position.set(w * 0.5 + 2, h * 0.5, 0);
    g.add(wallN, wallS, wallW, wallE);

    // Warm overhead fluorescent tube fixtures + single local interior PointLight
    for (const tz of [-d * 0.22, d * 0.22]) {
      const tube = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w * 0.45, 1.8, 3.2)), tubeMat);
      tube.position.set(0, h - 2.2, tz);
      g.add(tube);
    }
    const roomLight = new THREE.PointLight(0xffe7c2, 1800, 420, 1.5);
    roomLight.position.set(0, h - 10, 0);
    g.add(roomLight);

    // Service Counter + Glowing Counter Interaction Mat + Friendly Shopkeeper Silhouette
    const counter = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(76, 15, 16)), woodMat);
    counter.position.set(spec.counterOffsetX, 7.5, spec.counterOffsetY - 18);
    g.add(counter);

    const counterMatMesh = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(10, 14, 24)),
      accentMat
    );
    counterMatMesh.rotation.x = -Math.PI / 2;
    counterMatMesh.position.set(spec.counterOffsetX, 0.4, spec.counterOffsetY);
    g.add(counterMatMesh);

    // Shopkeeper behind counter
    const keeperBody = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(3.2, 3.6, 13, 10)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: spec.accentColorHex, roughness: 0.8 }))
    );
    keeperBody.position.set(spec.counterOffsetX, 13.5, spec.counterOffsetY - 30);
    const keeperHead = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(2.6, 10, 10)),
      this.trackMat(new THREE.MeshStandardMaterial({ color: 0x7c4e32, roughness: 0.72 }))
    );
    keeperHead.position.set(spec.counterOffsetX, 22.5, spec.counterOffsetY - 30);
    g.add(keeperBody, keeperHead);

    // Exit Doorway Frame + Glowing Green Exit Mat
    const doorFrame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(36, 36, 3)), trimMat);
    doorFrame.position.set(spec.exitOffsetX, 18, d * 0.5 - 1);
    const exitMat = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(28, 0.6, 16)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x10b981,
          emissiveIntensity: 0.65,
          roughness: 0.5,
        })
      )
    );
    exitMat.position.set(spec.exitOffsetX, 0.35, spec.exitOffsetY);
    g.add(doorFrame, exitMat);

    // Venue-specific 1987 Madras Interior Props
    if (spec.shopKind === 'garage') {
      // Hydraulic twin-post lift + oil drums + workbench
      for (const px of [24, 68]) {
        const post = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5, 44, 5)), accentMat);
        post.position.set(px, 22, -10);
        g.add(post);
      }
      for (let i = 0; i < 3; i++) {
        const drum = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(6, 6, 14, 12)), metalMat);
        drum.position.set(-w * 0.38, 7, -10 + i * 18);
        g.add(drum);
      }
    } else if (spec.shopKind === 'weapon') {
      // Wall gun display rack + stacked wooden ammo crates
      const rack = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(92, 26, 4)), metalMat);
      rack.position.set(0, 26, -d * 0.48);
      g.add(rack);
      for (let i = 0; i < 3; i++) {
        const crate = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(16, 12, 14)), woodMat);
        crate.position.set(-w * 0.34, 6, -24 + i * 24);
        g.add(crate);
      }
    } else if (spec.shopKind === 'clothing') {
      // Madras silk/cotton fabric shelves & garment display rails
      for (const sx of [-w * 0.36, w * 0.36]) {
        const shelf = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(12, 34, 72)), woodMat);
        shelf.position.set(sx, 17, -6);
        g.add(shelf);
      }
    } else {
      // Safehouse & Madras Tea Counter: wooden table, brass tea boiler, wall bookshelf
      const samovar = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(4.5, 5.2, 12, 12)),
        this.trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a438, roughness: 0.28, metalness: 0.82 }))
      );
      samovar.position.set(spec.counterOffsetX + 24, 21, spec.counterOffsetY - 18);
      const table = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(34, 12, 22)), woodMat);
      table.position.set(w * 0.28, 6, 6);
      g.add(samovar, table);
    }

    return g;
  }

  public dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.geos.length = 0;
    this.mats.length = 0;
    this.builtRooms.clear();
  }
}
