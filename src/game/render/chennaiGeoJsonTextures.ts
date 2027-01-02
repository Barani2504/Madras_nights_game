import * as THREE from 'three';

/**
 * chennaiGeoJsonTextures.ts — Offline procedural CanvasTexture PBR materials
 * for weathered asphalt (subtle noise roughness), ground-floor shopfronts /
 * compound walls, matte plaster upper floors (~30% lit warm night windows),
 * and flat weathered concrete roofs.
 */

export interface ChennaiGeoJsonMaterialSet {
  asphalt: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  median: THREE.MeshStandardMaterial;
  markings: THREE.MeshBasicMaterial;
  groundCommercial: THREE.MeshStandardMaterial;
  groundResidential: THREE.MeshStandardMaterial;
  upperPlaster: THREE.MeshStandardMaterial;
  roofConcrete: THREE.MeshStandardMaterial;
  sand: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function wrapRepeat(tex: THREE.CanvasTexture, isColor: boolean): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createWeatheredAsphalt(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const [ac, actx] = makeCanvas(256, 256);
  const [rc, rctx] = makeCanvas(256, 256);
  actx.fillStyle = '#202429';
  actx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, 256, 256);
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(rnd() * 256);
    const y = Math.floor(rnd() * 256);
    const v = 24 + Math.floor(rnd() * 26);
    actx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    actx.fillRect(x, y, 2, 2);
    const rv = 180 + Math.floor(rnd() * 70);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, 2, 2);
  }
  return {
    map: wrapRepeat(new THREE.CanvasTexture(ac), true),
    roughnessMap: wrapRepeat(new THREE.CanvasTexture(rc), false),
  };
}

function createGroundShopfrontTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  // Dark shuttered shop bays + painted Chennai signboard band
  ctx.fillStyle = '#4a4e52';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#8e3b2f';
  ctx.fillRect(0, 0, 256, 28);
  ctx.fillStyle = '#e5cfa0';
  ctx.fillRect(8, 8, 96, 12);
  ctx.fillRect(140, 8, 102, 12);
  for (let b = 0; b < 4; b++) {
    const x = b * 64 + 8;
    ctx.fillStyle = b % 2 === 0 ? '#2b3036' : '#32383e';
    ctx.fillRect(x, 36, 48, 88);
    ctx.fillStyle = '#474f57';
    for (let y = 42; y < 120; y += 8) ctx.fillRect(x + 2, y, 44, 2);
  }
  return wrapRepeat(new THREE.CanvasTexture(c), true);
}

function createUpperWindowTextures(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const [ac, actx] = makeCanvas(256, 256);
  const [ec, ectx] = makeCanvas(256, 256);
  actx.fillStyle = '#f2eee6';
  actx.fillRect(0, 0, 256, 256);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 256, 256);
  // 4×4 varied recessed bays where only ~30% (5/16) emit warm interior light at night
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const lit = (row * 7 + col * 13) % 10 < 3;
      const x = col * 64 + 14;
      const y = row * 64 + 16;
      const w = 36;
      const h = 32;
      actx.fillStyle = '#8d877d'; // sill / recess surround
      actx.fillRect(x - 3, y - 3, w + 6, h + 6);
      actx.fillStyle = lit ? '#e5c17d' : '#2e3540';
      actx.fillRect(x, y, w, h);
      actx.fillStyle = '#4a4640';
      actx.fillRect(x + w * 0.48, y, 2, h);
      if (lit) {
        ectx.fillStyle = '#ffbe66';
        ectx.fillRect(x + 2, y + 2, w - 4, h - 4);
      }
    }
  }
  return {
    map: wrapRepeat(new THREE.CanvasTexture(ac), true),
    emissiveMap: wrapRepeat(new THREE.CanvasTexture(ec), true),
  };
}

export function createChennaiGeoJsonMaterials(): ChennaiGeoJsonMaterialSet {
  const texToDispose: THREE.Texture[] = [];
  const asphaltTex = createWeatheredAsphalt();
  const shopTex = createGroundShopfrontTexture();
  const winTex = createUpperWindowTextures();
  texToDispose.push(asphaltTex.map, asphaltTex.roughnessMap, shopTex, winTex.map, winTex.emissiveMap);

  const asphalt = new THREE.MeshStandardMaterial({
    map: asphaltTex.map,
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.9,
    metalness: 0.04,
  });
  const sidewalk = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const median = new THREE.MeshStandardMaterial({
    color: 0x4d5948,
    roughness: 0.95,
    metalness: 0.0,
  });
  const markings = new THREE.MeshBasicMaterial({
    color: 0xd9d2b0,
    side: THREE.DoubleSide,
  });
  const groundCommercial = new THREE.MeshStandardMaterial({
    map: shopTex,
    roughness: 0.88,
    metalness: 0.06,
  });
  const groundResidential = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
  });
  const upperPlaster = new THREE.MeshStandardMaterial({
    map: winTex.map,
    emissive: new THREE.Color(0xffbe66),
    emissiveMap: winTex.emissiveMap,
    emissiveIntensity: 0.65,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const roofConcrete = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.02,
  });
  const sand = new THREE.MeshStandardMaterial({
    color: 0xc2ab80,
    roughness: 0.98,
    metalness: 0.0,
  });
  const water = new THREE.MeshStandardMaterial({
    color: 0x163d5c,
    roughness: 0.25,
    metalness: 0.15,
  });

  const allMats = [
    asphalt,
    sidewalk,
    median,
    markings,
    groundCommercial,
    groundResidential,
    upperPlaster,
    roofConcrete,
    sand,
    water,
  ];
  return {
    asphalt,
    sidewalk,
    median,
    markings,
    groundCommercial,
    groundResidential,
    upperPlaster,
    roofConcrete,
    sand,
    water,
    dispose: () => {
      for (const m of allMats) m.dispose();
      for (const t of texToDispose) t.dispose();
    },
  };
}
