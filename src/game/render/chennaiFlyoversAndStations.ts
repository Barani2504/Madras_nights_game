import * as THREE from 'three';

/**
 * chennaiFlyoversAndStations.ts — Architecturally Authentic Chennai Flyovers,
 * Bowstring Bridges, Heritage Terminals & Animated Rail/Metro Stations.
 *
 * All coordinates are verified public WGS-84 landmarks (no Google Maps scraping):
 *   - Kathipara Cloverleaf Interchange : 13.0072°N, 80.2036°E (2008, 2026 mode)
 *   - Napier Bridge (Cooum River)      : 13.0689°N, 80.2844°E (1869/1944, both eras)
 *   - Gemini / Anna Flyover            : 13.0525°N, 80.2511°E (1973, both eras)
 *   - Koyambedu Parclo Flyover         : 13.0705°N, 80.2039°E (2004, 2026 mode)
 *   - Madhya Kailash L-Flyover         : 13.0067°N, 80.2475°E (2026 mode)
 *   - Chennai Central Terminal (MAS)   : 13.0827°N, 80.2755°E (1873, both eras)
 *   - Chennai Egmore Station (MS)      : 13.0794°N, 80.2567°E (1908, both eras)
 */

export type FlyoverEra = 'both' | '2026';

export interface ChennaiFlyoverSpec {
  readonly id: string;
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  readonly era: FlyoverEra;
  readonly yawRad: number;
  readonly structure: 'cloverleaf' | 'bowstring_arch' | 'roundabout_flyover' | 'parclo' | 'l_flyover';
}

export const CHENNAI_FLYOVER_SPECS: readonly ChennaiFlyoverSpec[] = [
  {
    id: 'kathipara_cloverleaf',
    name: 'Kathipara Cloverleaf Interchange',
    lat: 13.0072,
    lon: 80.2036,
    era: '2026',
    yawRad: 0.42,
    structure: 'cloverleaf',
  },
  {
    id: 'napier_bridge',
    name: 'Napier Bridge',
    lat: 13.0689,
    lon: 80.2844,
    era: 'both',
    yawRad: 0.14,
    structure: 'bowstring_arch',
  },
  {
    id: 'gemini_anna_flyover',
    name: 'Gemini / Anna Flyover',
    lat: 13.0525,
    lon: 80.2511,
    era: 'both',
    yawRad: 0.48,
    structure: 'roundabout_flyover',
  },
  {
    id: 'koyambedu_parclo',
    name: 'Koyambedu Parclo Flyover',
    lat: 13.0705,
    lon: 80.2039,
    era: '2026',
    yawRad: 0.08,
    structure: 'parclo',
  },
  {
    id: 'madhya_kailash_flyover',
    name: 'Madhya Kailash L-Flyover',
    lat: 13.0067,
    lon: 80.2475,
    era: '2026',
    yawRad: -0.25,
    structure: 'l_flyover',
  },
] as const;

export interface ChennaiHeritageStationSpec {
  readonly id: string;
  readonly name: string;
  readonly tamilName: string;
  readonly lat: number;
  readonly lon: number;
  readonly yawRad: number;
  readonly style: 'gothic_central' | 'indo_saracenic_egmore';
}

export const CHENNAI_HERITAGE_STATIONS: readonly ChennaiHeritageStationSpec[] = [
  {
    id: 'chennai_central_terminal',
    name: 'Chennai Central',
    tamilName: 'சென்னை சென்ட்ரல்',
    lat: 13.0827,
    lon: 80.2755,
    yawRad: 0.12,
    style: 'gothic_central',
  },
  {
    id: 'chennai_egmore_terminal',
    name: 'Chennai Egmore',
    tamilName: 'சென்னை எழும்பூர்',
    lat: 13.0794,
    lon: 80.2567,
    yawRad: 0.04,
    style: 'indo_saracenic_egmore',
  },
] as const;

export interface ChennaiInfraAnimationHandles {
  clockMinuteHands: THREE.Object3D[];
  clockHourHands: THREE.Object3D[];
  egmoreFacadeMats: THREE.MeshStandardMaterial[];
  napierArchGlowMats: THREE.MeshStandardMaterial[];
  ledTickerTextures: THREE.CanvasTexture[];
  signalLampMats: THREE.MeshStandardMaterial[];
  beaconMats: THREE.MeshStandardMaterial[];
  update: (worldTime: number, nightStrength: number) => void;
}

export function createChennaiInfraAnimationHandles(): ChennaiInfraAnimationHandles {
  const handles: ChennaiInfraAnimationHandles = {
    clockMinuteHands: [],
    clockHourHands: [],
    egmoreFacadeMats: [],
    napierArchGlowMats: [],
    ledTickerTextures: [],
    signalLampMats: [],
    beaconMats: [],
    update(worldTime: number, nightStrength: number): void {
      const n = Math.max(0, Math.min(1, nightStrength));
      // 1. Chennai Central 4-faced clock hands (smooth visual speed so movement is clearly readable)
      const minAngle = -worldTime * 0.18;
      const hrAngle = minAngle / 12;
      for (let i = 0; i < handles.clockMinuteHands.length; i++) {
        handles.clockMinuteHands[i].rotation.z = minAngle;
      }
      for (let i = 0; i < handles.clockHourHands.length; i++) {
        handles.clockHourHands[i].rotation.z = hrAngle;
      }

      // 2. Chennai Egmore programmable color-shifting architectural facade floodlights at night
      const egmorePalette = [0xf59e0b, 0x38bdf8, 0xf43f5e, 0x10b981, 0xa855f7];
      const eIdx = Math.floor(worldTime * 0.16) % egmorePalette.length;
      const eNext = (eIdx + 1) % egmorePalette.length;
      const eBlend = (worldTime * 0.16) % 1;
      const cA = new THREE.Color(egmorePalette[eIdx]);
      const cB = new THREE.Color(egmorePalette[eNext]);
      cA.lerp(cB, eBlend);
      for (let i = 0; i < handles.egmoreFacadeMats.length; i++) {
        handles.egmoreFacadeMats[i].emissive.copy(cA);
        handles.egmoreFacadeMats[i].emissiveIntensity = 0.06 + n * 0.48;
      }

      // 3. Napier Bridge dynamic coastal / tricolor arch illumination sweep
      const napierColors = [0xff9933, 0xf8fafc, 0x138808, 0x38bdf8];
      for (let i = 0; i < handles.napierArchGlowMats.length; i++) {
        const phase = (worldTime * 0.22 + i * 0.28) % napierColors.length;
        const ni = Math.floor(phase);
        const nj = (ni + 1) % napierColors.length;
        const nc = new THREE.Color(napierColors[ni]).lerp(new THREE.Color(napierColors[nj]), phase % 1);
        handles.napierArchGlowMats[i].emissive.copy(nc);
        handles.napierArchGlowMats[i].emissiveIntensity = 0.10 + n * 0.62;
      }

      // 4. Scrolling LED departure marquee ticker textures on Metro & Suburban stations
      for (let i = 0; i < handles.ledTickerTextures.length; i++) {
        handles.ledTickerTextures[i].offset.x = (worldTime * 0.12 + i * 0.2) % 1;
      }

      // 5. Blinking platform departure signals (emerald green / amber ready)
      for (let i = 0; i < handles.signalLampMats.length; i++) {
        const pulse = Math.floor(worldTime * 0.4 + i) % 3;
        const hex = pulse === 0 ? 0x22c55e : pulse === 1 ? 0xf59e0b : 0x38bdf8;
        handles.signalLampMats[i].emissive.setHex(hex);
        handles.signalLampMats[i].emissiveIntensity = 0.45 + n * 0.95;
      }

      // 6. Flyover high-mast safety beacons
      const bPulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(worldTime * 3.2));
      for (let i = 0; i < handles.beaconMats.length; i++) {
        handles.beaconMats[i].emissiveIntensity = (0.3 + n * 1.15) * bPulse;
      }
    },
  };
  return handles;
}

/** Merges multiple indexed BufferGeometries into one compact geometry (offline, zero extra imports). */
function mergeBoxParts(
  parts: ReadonlyArray<{
    w: number;
    h: number;
    d: number;
    x: number;
    y: number;
    z: number;
    rx?: number;
    ry?: number;
    rz?: number;
  }>
): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const mat4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3(1, 1, 1);
  const t = new THREE.Vector3();

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = new THREE.BoxGeometry(p.w, p.h, p.d);
    e.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    q.setFromEuler(e);
    t.set(p.x, p.y, p.z);
    mat4.compose(t, q, s);
    g.applyMatrix4(mat4);

    const base = pos.length / 3;
    const pAttr = g.getAttribute('position');
    const nAttr = g.getAttribute('normal');
    const uAttr = g.getAttribute('uv');
    for (let vi = 0; vi < pAttr.count; vi++) {
      pos.push(pAttr.getX(vi), pAttr.getY(vi), pAttr.getZ(vi));
      nrm.push(nAttr.getX(vi), nAttr.getY(vi), nAttr.getZ(vi));
      uv.push(uAttr.getX(vi), uAttr.getY(vi));
    }
    const gIdx = g.getIndex();
    if (gIdx) {
      for (let ii = 0; ii < gIdx.count; ii++) {
        idx.push(base + gIdx.getX(ii));
      }
    }
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  merged.setIndex(idx);
  return merged;
}

/** Procedural offline CanvasTexture for animated bilingual station LED departure board. */
export function createLedTickerTexture(
  label = 'NEXT: BEACH -> TAMBARAM 2 MIN  ·  அடுத்த ரயில்: தாம்பரம் 2 நிமிடம்',
  accentHex = '#38bdf8'
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#090e1a';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#141d30';
  for (let y = 0; y < 64; y += 8) {
    ctx.fillRect(0, y, 512, 2);
  }
  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = accentHex;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 14, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural offline CanvasTexture for Chennai Central's illuminated clock face. */
function createClockFaceTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const c = size * 0.5;
  ctx.fillStyle = '#fdf8e6';
  ctx.beginPath();
  ctx.arc(c, c, c - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3b2416';
  ctx.lineWidth = 10;
  ctx.stroke();
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    const r0 = h % 3 === 0 ? c - 36 : c - 26;
    const r1 = c - 14;
    ctx.strokeStyle = '#241812';
    ctx.lineWidth = h % 3 === 0 ? 7 : 4;
    ctx.beginPath();
    ctx.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0);
    ctx.lineTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural bilingual station nameboard CanvasTexture. */
function createStationNameboardTexture(
  english: string,
  tamil: string,
  bgHex = '#facc15',
  fgHex = '#111827'
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = fgHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = fgHex;
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(tamil, 256, 52);
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(english.toUpperCase(), 256, 98);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Upgraded composite river bridge kit (box-girder deck + steel guardrail curbs + hammerhead pier bents). */
export function buildEnhancedRiverBridgeParts(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): {
  deckGeo: THREE.BufferGeometry;
  deckMat: THREE.Material;
  parapetGeo: THREE.BufferGeometry;
  parapetMat: THREE.Material;
  pierGeo: THREE.BufferGeometry;
  pierMat: THREE.Material;
} {
  // Cantilevered box-girder deck: wide upper carriageway + recessed spine beam underneath
  const deckGeo = trackGeo(
    mergeBoxParts([
      { w: 1.0, h: 1.35, d: 1.0, x: 0, y: 0.35, z: 0 },
      { w: 0.62, h: 1.85, d: 0.98, x: 0, y: -1.15, z: 0 },
      { w: 0.05, h: 0.45, d: 0.98, x: 0, y: 1.25, z: 0 }, // raised concrete center median strip
    ])
  );
  // Slatted twin-rail steel parapet with concrete curb base
  const parapetGeo = trackGeo(
    mergeBoxParts([
      { w: 0.12, h: 1.25, d: 1.0, x: 0, y: -0.35, z: 0 },
      { w: 0.08, h: 0.45, d: 1.0, x: 0, y: 0.78, z: 0 },
      { w: 0.09, h: 0.25, d: 1.0, x: 0, y: 1.55, z: 0 },
    ])
  );
  // Hammerhead twin-column concrete pier bent
  const pierGeo = trackGeo(
    mergeBoxParts([
      { w: 22, h: 2.8, d: 5.5, x: 0, y: 5.2, z: 0 }, // cross-head cap beam
      { w: 4.8, h: 14, d: 4.8, x: -6.8, y: -2.2, z: 0 },
      { w: 4.8, h: 14, d: 4.8, x: 6.8, y: -2.2, z: 0 },
      { w: 20, h: 2.2, d: 6.8, x: 0, y: -9.5, z: 0 }, // submerged pile cap footing
    ])
  );

  return {
    deckGeo,
    deckMat: trackMat(
      new THREE.MeshStandardMaterial({ color: 0x525c68, roughness: 0.76, metalness: 0.14 })
    ),
    parapetGeo,
    parapetMat: trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.62, metalness: 0.18 })
    ),
    pierGeo,
    pierMat: trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.88, metalness: 0.05 })
    ),
  };
}

/** Upgraded suburban & MRTS station kit with support columns, yellow safety edge, FOB, and bilingual sign. */
export function buildUpgradedStationKitParts(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  animHandles: ChennaiInfraAnimationHandles
): {
  platformGeo: THREE.BufferGeometry;
  platformMat: THREE.Material;
  roofGeo: THREE.BufferGeometry;
  roofMat: THREE.Material;
  signGeo: THREE.BufferGeometry;
  signMat: THREE.Material;
  tickerGeo: THREE.BufferGeometry;
  tickerMat: THREE.Material;
  signalGeo: THREE.BufferGeometry;
  signalMat: THREE.Material;
} {
  // Platform deck + yellow tactile safety strip borders + 8 steel canopy columns + foot-over-bridge frame
  const platformParts: Array<{ w: number; h: number; d: number; x: number; y: number; z: number }> = [
    { w: 42, h: 6, d: 92, x: 0, y: 0, z: 0 }, // concrete platform body
    { w: 2.2, h: 0.35, d: 92, x: -19.8, y: 3.15, z: 0 }, // left safety strip lip
    { w: 2.2, h: 0.35, d: 92, x: 19.8, y: 3.15, z: 0 }, // right safety strip lip
    // Overhead steel foot-over-bridge (FOB) gantry spanning platform center
    { w: 54, h: 1.8, d: 7.5, x: 0, y: 21.5, z: -26 },
    { w: 2.2, h: 18.5, d: 2.2, x: -18, y: 12.2, z: -26 },
    { w: 2.2, h: 18.5, d: 2.2, x: 18, y: 12.2, z: -26 },
    // Canopy support column pairs
    { w: 1.4, h: 14.2, d: 1.4, x: -12, y: 10.1, z: -30 },
    { w: 1.4, h: 14.2, d: 1.4, x: 12, y: 10.1, z: -30 },
    { w: 1.4, h: 14.2, d: 1.4, x: -12, y: 10.1, z: 0 },
    { w: 1.4, h: 14.2, d: 1.4, x: 12, y: 10.1, z: 0 },
    { w: 1.4, h: 14.2, d: 1.4, x: -12, y: 10.1, z: 30 },
    { w: 1.4, h: 14.2, d: 1.4, x: 12, y: 10.1, z: 30 },
    // OHE traction catenary portal masts at ends
    { w: 1.2, h: 24, d: 1.2, x: -24, y: 12, z: 42 },
    { w: 1.2, h: 24, d: 1.2, x: 24, y: 12, z: 42 },
    { w: 49, h: 0.9, d: 0.9, x: 0, y: 23.2, z: 42 },
  ];
  const platformGeo = trackGeo(mergeBoxParts(platformParts));

  // Vaulted corrugated steel canopy roof with raised ventilation ridge
  const roofGeo = trackGeo(new THREE.CylinderGeometry(18, 18, 86, 12, 1, false, 0, Math.PI));
  roofGeo.rotateX(Math.PI * 0.5);
  roofGeo.rotateZ(Math.PI * 0.5);
  roofGeo.scale(1.18, 0.44, 1.0);

  const signTex = createStationNameboardTexture('CHENNAI SUBURBAN', 'சென்னை புறநகர்', '#facc15', '#111827');
  if (signTex) trackTex(signTex);
  const tickerTex = createLedTickerTexture(
    'BEACH  ->  EGMORE  ->  GUINDY  ->  TAMBARAM   ·   ON TIME   ',
    '#fbbf24'
  );
  if (tickerTex) {
    trackTex(tickerTex);
    animHandles.ledTickerTextures.push(tickerTex);
  }
  const signalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x22c55e,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    })
  );
  animHandles.signalLampMats.push(signalMat);

  return {
    platformGeo,
    platformMat: trackMat(
      new THREE.MeshStandardMaterial({ color: 0xa1a8b0, roughness: 0.84, metalness: 0.08 })
    ),
    roofGeo,
    roofMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e3a5f,
        roughness: 0.34,
        metalness: 0.65,
        side: THREE.DoubleSide,
      })
    ),
    signGeo: trackGeo(new THREE.BoxGeometry(30, 5.2, 1.8)),
    signMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: signTex ?? undefined,
        emissive: 0xfacc15,
        emissiveMap: signTex ?? undefined,
        emissiveIntensity: 0.28,
        roughness: 0.42,
      })
    ),
    tickerGeo: trackGeo(new THREE.BoxGeometry(24, 2.2, 0.8)),
    tickerMat: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        map: tickerTex ?? undefined,
        emissive: 0xfbbf24,
        emissiveMap: tickerTex ?? undefined,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      })
    ),
    signalGeo: trackGeo(new THREE.SphereGeometry(1.15, 8, 6)),
    signalMat,
  };
}

/** Builds Kathipara Cloverleaf Interchange (India's largest multi-level cloverleaf, 2026 mode). */
export function buildKathiparaCloverleaf(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  animHandles: ChennaiInfraAnimationHandles
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'chennai_flyover_kathipara_cloverleaf';

  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.82, metalness: 0.08 }));
  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f3742, roughness: 0.78, metalness: 0.08 }));
  const barrierMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.65, metalness: 0.12 }));
  const grassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f6f44, roughness: 0.94, metalness: 0.02 }));
  const beaconMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.0 }));
  animHandles.beaconMats.push(beaconMat);

  // Central landscaped rotary island
  const island = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(28, 30, 1.4, 24)), grassMat);
  island.position.y = 0.7;
  grp.add(island);

  // High-level GST / Anna Salai twin decks (along Z)
  const deckGeoZ = trackGeo(new THREE.BoxGeometry(28, 2.2, 220));
  const roadZ = new THREE.Mesh(deckGeoZ, asphaltMat);
  roadZ.position.y = 14.5;
  grp.add(roadZ);
  for (const sx of [-13.5, 13.5]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 2.2, 220)), barrierMat);
    rail.position.set(sx, 16.0, 0);
    grp.add(rail);
  }

  // Mid-level Inner Ring Road / Mount-Poonamallee deck (along X)
  const deckGeoX = trackGeo(new THREE.BoxGeometry(220, 2.0, 24));
  const roadX = new THREE.Mesh(deckGeoX, asphaltMat);
  roadX.position.y = 9.0;
  grp.add(roadX);
  for (const sz of [-11.5, 11.5]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(220, 2.0, 1.1)), barrierMat);
    rail.position.set(0, 10.4, sz);
    grp.add(rail);
  }

  // Four signature sweeping cloverleaf loop ramps connecting upper & mid decks
  const loopGeo = trackGeo(new THREE.TorusGeometry(28, 4.2, 8, 28, Math.PI * 1.52));
  loopGeo.rotateX(Math.PI * 0.5);
  const quadOffsets: Array<[number, number, number]> = [
    [36, 36, 0],
    [-36, 36, Math.PI * 0.5],
    [-36, -36, Math.PI],
    [36, -36, Math.PI * 1.5],
  ];
  for (const [qx, qz, rot] of quadOffsets) {
    const loop = new THREE.Mesh(loopGeo, asphaltMat);
    loop.position.set(qx, 11.6, qz);
    loop.rotation.y = rot;
    loop.scale.set(1, 0.35, 1);
    grp.add(loop);

    // Flared concrete pier under each cloverleaf quadrant
    const pier = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.4, 3.2, 11.4, 8)), concreteMat);
    pier.position.set(qx * 1.18, 5.7, qz * 1.18);
    grp.add(pier);
  }

  // Main deck concrete piers + high-mast junction lighting beacons
  for (const p of [-82, -46, 46, 82]) {
    const pZ = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18, 14.0, 3.8)), concreteMat);
    pZ.position.set(0, 7.0, p);
    const pX = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 8.6, 16)), concreteMat);
    pX.position.set(p, 4.3, 0);
    grp.add(pZ, pX);
  }
  const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.6, 1.1, 32, 8)), concreteMat);
  mast.position.y = 16;
  const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.2, 10, 8)), beaconMat);
  beacon.position.y = 32.8;
  grp.add(mast, beacon);

  return grp;
}

/** Builds Napier Bridge with stark-white twin bowstring arches, suspender hangers & animated night illumination. */
export function buildNapierBridgeHero(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  animHandles: ChennaiInfraAnimationHandles
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'chennai_bridge_napier_bowstring';

  const whiteArchMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.42, metalness: 0.16 }));
  const deckMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.78, metalness: 0.1 }));
  const hangerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.72 }));

  // Parallel 6-lane pre-stressed concrete bridge deck (1944 + 1999 twin span)
  const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44, 2.6, 168)), deckMat);
  deck.position.y = 3.2;
  grp.add(deck);

  for (const sx of [-21.4, -0.8, 0.8, 21.4]) {
    const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 2.4, 168)), whiteArchMat);
    curb.position.set(sx, 4.9, 0);
    grp.add(curb);
  }

  // Twin-span stark-white bowstring arches on both sides with vertical suspender cables
  const archSpan = 74;
  const archRadius = archSpan * 0.52;
  const archGeo = trackGeo(new THREE.TorusGeometry(archRadius, 1.85, 8, 28, Math.PI));
  archGeo.rotateY(Math.PI * 0.5);

  const zCenters = [-40, 40];
  const xSides = [-21.2, 21.2];
  for (let zi = 0; zi < zCenters.length; zi++) {
    const zc = zCenters[zi];
    const glowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      })
    );
    animHandles.napierArchGlowMats.push(glowMat);

    for (const xs of xSides) {
      const arch = new THREE.Mesh(archGeo, whiteArchMat);
      arch.position.set(xs, 3.8, zc);
      arch.scale.set(1, 0.58, 1);
      grp.add(arch);

      // Subtle glowing accent strip tracing the bowstring arch crest
      const strip = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(archRadius + 0.9, 0.45, 6, 22, Math.PI)), glowMat);
      strip.rotateY(Math.PI * 0.5);
      strip.position.set(xs, 3.8, zc);
      strip.scale.set(1, 0.58, 1);
      grp.add(strip);

      // Vertical steel suspender cables
      for (let hi = -3; hi <= 3; hi++) {
        const dz = hi * 9.5;
        const frac = dz / archRadius;
        if (Math.abs(frac) >= 0.96) continue;
        const h = Math.sqrt(1 - frac * frac) * archRadius * 0.58;
        const cable = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.28, h, 5)), hangerMat);
        cable.position.set(xs, 3.8 + h * 0.5, zc + dz);
        grp.add(cable);
      }
    }
    // Concrete abutment pier supporting each arch springer
    const pier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(46, 8, 6.5)), whiteArchMat);
    pier.position.set(0, -1.0, zc + archSpan * 0.5);
    grp.add(pier);
  }

  return grp;
}

/** Builds Gemini / Anna Flyover (1973, circular roundabout dual-arm flyover on Anna Salai). */
export function buildGeminiAnnaFlyover(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  animHandles: ChennaiInfraAnimationHandles
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'chennai_flyover_gemini_anna';

  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa8b0b8, roughness: 0.84, metalness: 0.06 }));
  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x303640, roughness: 0.8, metalness: 0.08 }));
  const barrierMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xede9e1, roughness: 0.72, metalness: 0.05 }));
  const gardenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2e6f40, roughness: 0.95 }));
  const beaconMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.9 }));
  animHandles.beaconMats.push(beaconMat);

  // Historic circular park roundabout beneath the flyover
  const park = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(24, 25, 1.1, 24)), gardenMat);
  park.position.y = 0.55;
  grp.add(park);

  // Iconic circular elevated ring bridge deck
  const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(32, 4.8, 8, 32)), asphaltMat);
  ring.rotateX(Math.PI * 0.5);
  ring.position.y = 10.2;
  ring.scale.set(1, 0.25, 1);
  grp.add(ring);

  // Dual sweeping Anna Salai arms ramping up to the ring
  for (const sgn of [-1, 1]) {
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(22, 1.9, 98)), asphaltMat);
    deck.position.set(0, 7.6, sgn * 72);
    deck.rotation.x = sgn * 0.095;
    grp.add(deck);

    for (const bx of [-10.6, 10.6]) {
      const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.8, 98)), barrierMat);
      curb.position.set(bx, 8.9, sgn * 72);
      curb.rotation.x = sgn * 0.095;
      grp.add(curb);
    }
    const rampPier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16, 9.2, 3.2)), concreteMat);
    rampPier.position.set(0, 4.6, sgn * 48);
    grp.add(rampPier);
  }

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pier = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.9, 2.4, 10.0, 8)), concreteMat);
    pier.position.set(Math.cos(a) * 32, 5.0, Math.sin(a) * 32);
    grp.add(pier);
  }

  const lamp = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.5, 8, 6)), beaconMat);
  lamp.position.set(0, 18.5, 0);
  const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.8, 18, 6)), concreteMat);
  pole.position.set(0, 9.0, 0);
  grp.add(pole, lamp);

  return grp;
}

/** Builds Koyambedu Parclo Flyover (2026 mode, CMBT / Inner Ring Road). */
export function buildKoyambeduParcloFlyover(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'chennai_flyover_koyambedu_parclo';
  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.84, metalness: 0.08 }));
  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f3742, roughness: 0.8 }));
  const railMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.6 }));

  // Main elevated Inner Ring Road carriageway
  const mainDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(26, 2.1, 210)), asphaltMat);
  mainDeck.position.y = 11.2;
  grp.add(mainDeck);
  for (const sx of [-12.6, 12.6]) {
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 2.0, 210)), railMat);
    rail.position.set(sx, 12.6, 0);
    grp.add(rail);
  }
  // Two opposing partial-cloverleaf looping slip ramps
  const rampGeo = trackGeo(new THREE.TorusGeometry(26, 3.8, 8, 24, Math.PI * 1.15));
  rampGeo.rotateX(Math.PI * 0.5);
  for (const [qx, qz, rot] of [[32, -26, 0], [-32, 26, Math.PI]] as Array<[number, number, number]>) {
    const ramp = new THREE.Mesh(rampGeo, asphaltMat);
    ramp.position.set(qx, 7.6, qz);
    ramp.rotation.y = rot;
    ramp.scale.set(1, 0.35, 1);
    grp.add(ramp);
  }
  for (const pz of [-74, -36, 0, 36, 74]) {
    const pier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(18, 11.0, 3.4)), concreteMat);
    pier.position.set(0, 5.5, pz);
    grp.add(pier);
  }
  return grp;
}

/** Builds Madhya Kailash L-shaped flyover (Sardar Patel Rd -> OMR Rajiv Gandhi Salai, 2026 mode). */
export function buildMadhyaKailashLFlyover(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'chennai_flyover_madhya_kailash';
  const concreteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.82 }));
  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f3742, roughness: 0.78 }));

  const curveGeo = trackGeo(new THREE.TorusGeometry(48, 5.2, 8, 28, Math.PI * 0.56));
  curveGeo.rotateX(Math.PI * 0.5);
  const curve = new THREE.Mesh(curveGeo, asphaltMat);
  curve.position.set(0, 10.6, 0);
  curve.scale.set(1, 0.32, 1);
  grp.add(curve);

  const armA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.5, 1.8, 92)), asphaltMat);
  armA.position.set(48, 6.2, -46);
  armA.rotation.x = 0.095;
  const armB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(92, 1.8, 11.5)), asphaltMat);
  armB.position.set(-46, 6.2, 48);
  armB.rotation.z = -0.095;
  grp.add(armA, armB);

  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * Math.PI * 0.5;
    const pier = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.7, 2.2, 10.2, 8)), concreteMat);
    pier.position.set(Math.cos(a) * 48, 5.1, Math.sin(a) * 48);
    grp.add(pier);
  }
  return grp;
}

/** Builds Chennai Central Heritage Gothic-Revival Terminal with live animated 4-faced clock tower. */
export function buildChennaiCentralTerminal(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  animHandles: ChennaiInfraAnimationHandles
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'chennai_station_central_heritage';

  const brickMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9c2f27, roughness: 0.78, metalness: 0.04 }));
  const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xede4d3, roughness: 0.72, metalness: 0.04 }));
  const slateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 }));
  const shedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.62 }));
  const handMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x111827 }));

  // Main brick-red terminal facade hall + white stone cornice bands
  const mainHall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(116, 26, 36)), brickMat);
  mainHall.position.set(0, 13, 0);
  const cornice = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(120, 2.8, 38.5)), stoneMat);
  cornice.position.set(0, 26.8, 0);
  grp.add(mainHall, cornice);

  // Iconic central four-faced Clock Tower
  const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20, 62, 20)), brickMat);
  tower.position.set(0, 31, 4);
  const towerCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(22.5, 4.0, 22.5)), stoneMat);
  towerCap.position.set(0, 62.5, 4);
  const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(13.5, 22, 4)), slateMat);
  spire.rotation.y = Math.PI * 0.25;
  spire.position.set(0, 75.5, 4);
  grp.add(tower, towerCap, spire);

  // Four illuminated clock faces with rotating hour & minute hands
  const clockTex = createClockFaceTexture();
  if (clockTex) trackTex(clockTex);
  const faceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: clockTex ?? undefined,
      emissive: 0xfff3c4,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    })
  );
  const faces: Array<[number, number, number, number]> = [
    [0, 50, 14.2, 0],
    [0, 50, -6.2, Math.PI],
    [10.2, 50, 4, Math.PI * 0.5],
    [-10.2, 50, 4, -Math.PI * 0.5],
  ];
  for (const [fx, fy, fz, ry] of faces) {
    const faceGrp = new THREE.Group();
    faceGrp.position.set(fx, fy, fz);
    faceGrp.rotation.y = ry;
    const dial = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(6.0, 20)), faceMat);
    faceGrp.add(dial);

    const minPivot = new THREE.Group();
    minPivot.position.z = 0.25;
    const minHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 4.6, 0.2)), handMat);
    minHand.position.y = 2.0;
    minPivot.add(minHand);

    const hrPivot = new THREE.Group();
    hrPivot.position.z = 0.35;
    const hrHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 3.2, 0.2)), handMat);
    hrHand.position.y = 1.4;
    hrPivot.add(hrHand);

    faceGrp.add(minPivot, hrPivot);
    animHandles.clockMinuteHands.push(minPivot);
    animHandles.clockHourHands.push(hrPivot);
    grp.add(faceGrp);
  }

  // Twin flanking corner turrets with pyramidal roofs
  for (const tx of [-54, 54]) {
    const turret = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 38, 16)), brickMat);
    turret.position.set(tx, 19, 4);
    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(10.5, 14, 4)), slateMat);
    roof.rotation.y = Math.PI * 0.25;
    roof.position.set(tx, 45, 4);
    grp.add(turret, roof);
  }

  // Sprawling steel-truss terminal platform sheds extending behind the facade
  for (const sx of [-32, 0, 32]) {
    const shed = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(14, 14, 96, 10, 1, false, 0, Math.PI)), shedMat);
    shed.rotateX(Math.PI * 0.5);
    shed.rotateZ(Math.PI * 0.5);
    shed.scale.set(1.05, 0.38, 1.0);
    shed.position.set(sx, 12.5, -66);
    grp.add(shed);
  }

  // Bilingual Central nameboard & scrolling departure ticker
  const nameTex = createStationNameboardTexture('CHENNAI CENTRAL', 'சென்னை சென்ட்ரல்', '#9c2f27', '#fef3c7');
  if (nameTex) trackTex(nameTex);
  const nameBoard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(44, 7.2, 1.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: nameTex ?? undefined, roughness: 0.45 }))
  );
  nameBoard.position.set(0, 22, 18.8);
  grp.add(nameBoard);

  return grp;
}

/** Builds Chennai Egmore Indo-Saracenic Station with animated programmable facade lighting. */
export function buildChennaiEgmoreTerminal(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  animHandles: ChennaiInfraAnimationHandles
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'chennai_station_egmore_heritage';

  const facadeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa63c32,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.28,
      roughness: 0.72,
      metalness: 0.06,
    })
  );
  animHandles.egmoreFacadeMats.push(facadeMat);
  const creamMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf3ecde, roughness: 0.68 }));
  const shedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.62 }));

  const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(98, 22, 32)), facadeMat);
  body.position.y = 11;
  const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(102, 2.2, 34)), creamMat);
  trim.position.y = 22.8;
  grp.add(body, trim);

  // Iconic Indo-Saracenic central Dravidian dome + flanking side domes
  const mainDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(13, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)), creamMat);
  mainDome.position.set(0, 29, 2);
  const mainDrum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(12.5, 13.5, 8, 12)), facadeMat);
  mainDrum.position.set(0, 25, 2);
  const finial = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.6, 8, 8)), creamMat);
  finial.position.set(0, 44, 2);
  grp.add(mainDome, mainDrum, finial);

  for (const sx of [-38, 38]) {
    const sDrum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.8, 7.6, 6, 10)), facadeMat);
    sDrum.position.set(sx, 24, 2);
    const sDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(7.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), creamMat);
    sDome.position.set(sx, 26.8, 2);
    grp.add(sDrum, sDome);
  }

  // Twin steel platform sheds behind Egmore facade
  for (const sx of [-26, 26]) {
    const shed = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(13, 13, 86, 10, 1, false, 0, Math.PI)), shedMat);
    shed.rotateX(Math.PI * 0.5);
    shed.rotateZ(Math.PI * 0.5);
    shed.scale.set(1.05, 0.36, 1.0);
    shed.position.set(sx, 11.5, -60);
    grp.add(shed);
  }

  const nameTex = createStationNameboardTexture('CHENNAI EGMORE', 'சென்னை எழும்பூர்', '#a63c32', '#fef3c7');
  if (nameTex) trackTex(nameTex);
  const nameBoard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(40, 6.8, 1.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: nameTex ?? undefined, roughness: 0.45 }))
  );
  nameBoard.position.set(0, 18.5, 16.8);
  grp.add(nameBoard);

  return grp;
}

/** Builds a modern CMRL elevated Metro station concourse with glass curtain, tensile canopy & animated LED ticker. */
export function buildUpgradedMetroStation(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  colorHex: number,
  isInterchange: boolean,
  animHandles: ChennaiInfraAnimationHandles
): THREE.Group {
  const grp = new THREE.Group();
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.36, metalness: 0.58 }));
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  const bandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.25,
      roughness: 0.35,
    })
  );

  // Concourse & elevated platform box with glass facade walls
  const baseW = isInterchange ? 32 : 24;
  const baseL = isInterchange ? 68 : 52;
  const concourse = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(baseW, 9.5, baseL)), glassMat);
  concourse.position.y = 4.75;
  const floorDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(baseW + 2, 1.8, baseL + 2)), steelMat);
  floorDeck.position.y = 0.2;
  const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(baseW + 1.4, 2.0, baseL + 1.4)), bandMat);
  stripe.position.y = 8.4;
  grp.add(floorDeck, concourse, stripe);

  // Curved tensile fabric roof canopy
  const roof = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(baseW * 0.58, baseW * 0.58, baseL + 6, 12, 1, false, 0, Math.PI)), steelMat);
  roof.rotateX(Math.PI * 0.5);
  roof.rotateZ(Math.PI * 0.5);
  roof.scale.set(1.06, 0.28, 1.0);
  roof.position.y = 10.6;
  grp.add(roof);

  // Animated LED departure marquee ticker on both station sides
  const hexStr = '#' + new THREE.Color(colorHex).getHexString();
  const tickerTex = createLedTickerTexture(
    isInterchange ? 'CMRL INTERCHANGE · BLUE / GREEN LINE · 2 MIN   ' : 'CMRL METRO · NEXT TRAIN 3 MIN   ',
    hexStr
  );
  if (tickerTex) {
    trackTex(tickerTex);
    animHandles.ledTickerTextures.push(tickerTex);
  }
  const tickerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      map: tickerTex ?? undefined,
      emissive: colorHex,
      emissiveMap: tickerTex ?? undefined,
      emissiveIntensity: 0.9,
    })
  );
  for (const sz of [-baseL * 0.5 - 0.6, baseL * 0.5 + 0.6]) {
    const board = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(baseW * 0.72, 2.1, 0.5)), tickerMat);
    board.position.set(0, 8.6, sz);
    grp.add(board);
  }

  // Glowing golden interchange crown ring for major hubs (Central / Alandur)
  if (isInterchange) {
    const crown = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(baseW * 0.56, 0.85, 8, 28)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.85 }))
    );
    crown.rotateX(Math.PI * 0.5);
    crown.position.y = 13.5;
    grp.add(crown);
  }

  return grp;
}
