import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import type { WeatherKind } from '../systems/environment';
import { computeLunarPosition, computeSolarPosition, kelvinToRgb, SolarPosition } from './solarPosition';

const _sunVec = new THREE.Vector3();
const _skyColor = new THREE.Color();

export interface SkyAtmosphereState {
  solar: SolarPosition;
  fogColorHex: number;
  sunLightHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  exposure: number;
}

/**
 * Physical atmospheric scattering sky + layered monsoon cloud deck + night starfield + moon.
 * Uses Three.js's Preetham/Hosek-Wilkie `Sky` shader driven by the real 1987 Madras NOAA sun vector,
 * and regenerates a PMREM IBL cube map periodically (every ~12 in-game minutes) so puddles and
 * clearcoat vehicles reflect the actual dawn/noon/dusk/night sky without per-frame stalls.
 */
export class SkyAtmosphere {
  public readonly group = new THREE.Group();
  private readonly sky: Sky;
  private readonly starPoints: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly moonMesh: THREE.Mesh;
  private readonly moonMat: THREE.MeshBasicMaterial;
  private readonly cloudDeck: THREE.Mesh;
  private readonly cloudMat: THREE.MeshBasicMaterial;
  private readonly cloudTex: THREE.CanvasTexture;

  private readonly pmremScene = new THREE.Scene();
  private readonly pmremSky: Sky;
  private lastIblBucket = -1;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;

  constructor() {
    // 1. Physical Sky Dome (Preetham atmospheric scattering)
    this.sky = new Sky();
    this.sky.scale.setScalar(4500);
    this.sky.frustumCulled = false;
    this.group.add(this.sky);

    // Clone sky into lightweight PMREM capture scene for periodic real-sky IBL reflections
    this.pmremSky = new Sky();
    this.pmremSky.scale.setScalar(100);
    this.pmremScene.add(this.pmremSky);

    // 2. Deterministic Night Starfield (visible above Madras when night falls)
    const starCount = 520;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      // Deterministic golden-angle hemisphere distribution
      const u = ((i * 0.61803398875) % 1) * Math.PI * 2;
      const v = 0.14 + (((i * 197 + 41) % 997) / 997) * 0.84;
      const r = 3400;
      const cosElev = Math.sqrt(Math.max(0, 1 - v * v));
      starPositions[i * 3] = Math.cos(u) * cosElev * r;
      starPositions[i * 3 + 1] = v * r;
      starPositions[i * 3 + 2] = Math.sin(u) * cosElev * r;
      const tint = (i % 5 === 0) ? 0.92 : (i % 3 === 0) ? 0.82 : 1.0;
      starColors[i * 3] = tint;
      starColors[i * 3 + 1] = 0.94;
      starColors[i * 3 + 2] = 1.0;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 16,
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      fog: false,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.starPoints.frustumCulled = false;
    this.group.add(this.starPoints);

    // 3. Moon Disc with soft halo
    const moonGeo = new THREE.SphereGeometry(72, 16, 12);
    this.moonMat = new THREE.MeshBasicMaterial({
      color: 0xdce8ff,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });
    this.moonMesh = new THREE.Mesh(moonGeo, this.moonMat);
    this.moonMesh.frustumCulled = false;
    this.group.add(this.moonMesh);

    // 4. Layered Moving Monsoon Cloud Deck
    this.cloudTex = createMonsoonCloudTexture();
    const cloudGeo = new THREE.PlaneGeometry(7600, 7600);
    cloudGeo.rotateX(Math.PI / 2);
    this.cloudMat = new THREE.MeshBasicMaterial({
      map: this.cloudTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    this.cloudDeck = new THREE.Mesh(cloudGeo, this.cloudMat);
    this.cloudDeck.position.y = 760;
    this.cloudDeck.frustumCulled = false;
    this.group.add(this.cloudDeck);
  }

  public update(
    clockHours: number,
    weather: WeatherKind,
    worldTime: number,
    cameraPos: THREE.Vector3,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    enableDynamicIbl: boolean
  ): SkyAtmosphereState {
    const solar = computeSolarPosition(clockHours);
    const lunar = computeLunarPosition(solar);
    const overcast = weather === 'heavy_monsoon' || weather === 'drizzle';
    const heavyStorm = weather === 'heavy_monsoon';

    // Center sky dome & clouds smoothly over the camera
    this.group.position.set(cameraPos.x, 0, cameraPos.z);

    // Animate drifting NE monsoon cloud canopy
    this.cloudTex.offset.x = (worldTime * 0.0045) % 1;
    this.cloudTex.offset.y = (worldTime * 0.0022) % 1;
    this.cloudMat.opacity = heavyStorm ? 0.78 : overcast ? 0.56 : 0.28;
    if (solar.daylight < 0.25) {
      this.cloudMat.color.setHex(heavyStorm ? 0x162230 : 0x1f2e42);
    } else if (solar.altitudeDeg < 14) {
      this.cloudMat.color.setHex(0xd48e78); // warm golden-pink monsoon sunset/sunrise clouds
    } else {
      this.cloudMat.color.setHex(heavyStorm ? 0x5c6d7a : 0xdbe6f0);
    }

    // Drive physical Sky uniforms
    const applySkyUniforms = (targetSky: Sky) => {
      const uniforms = targetSky.material.uniforms;
      uniforms['turbidity'].value = heavyStorm ? 14 : overcast ? 9.5 : 4.2;
      uniforms['rayleigh'].value = solar.daylight < 0.15 ? 0.35 : heavyStorm ? 1.1 : 2.1;
      uniforms['mieCoefficient'].value = heavyStorm ? 0.018 : 0.006;
      uniforms['mieDirectionalG'].value = heavyStorm ? 0.72 : 0.84;
      // Clamp sun direction slightly above -3 deg for clean horizon scattering gradient
      const skyY = Math.max(-0.04, solar.dirY);
      _sunVec.set(solar.dirX, skyY, solar.dirZ).normalize();
      uniforms['sunPosition'].value.copy(_sunVec);
    };
    applySkyUniforms(this.sky);

    // Night stars & moon visibility
    const nightVis = Math.max(0, 1 - solar.daylight * 1.45) * (heavyStorm ? 0.2 : 1);
    this.starPoints.visible = nightVis > 0.04;
    this.starMat.opacity = nightVis * 0.85;

    this.moonMesh.visible = nightVis > 0.08;
    this.moonMat.opacity = nightVis * 0.92;
    this.moonMesh.position.set(lunar.dirX * 3100, lunar.dirY * 3100, lunar.dirZ * 3100);

    // Periodic real-sky PMREM IBL refresh (~every 15 in-game minutes, GPU only; guarded against GPU quirks)
    const iblBucket = Math.floor(clockHours * 4) * 10 + (heavyStorm ? 2 : overcast ? 1 : 0);
    if (enableDynamicIbl && iblBucket !== this.lastIblBucket) {
      this.lastIblBucket = iblBucket;
      try {
        applySkyUniforms(this.pmremSky);
        const pmrem = new THREE.PMREMGenerator(renderer);
        const nextRT = pmrem.fromScene(this.pmremScene, 0.05);
        pmrem.dispose();
        if (this.currentEnvRT) this.currentEnvRT.dispose();
        this.currentEnvRT = nextRT;
        scene.environment = nextRT.texture;
      } catch (err) {
        console.warn('[SkyAtmosphere] Dynamic PMREM refresh skipped:', err);
      }
    }

    // Physical lighting intensities & Kelvin-calibrated colours
    const isTwilight = solar.altitudeDeg > -5 && solar.altitudeDeg < 14;
    const tempK = solar.daylight < 0.12 ? 8400 : overcast && solar.altitudeDeg > 8 ? 6900 : solar.colorTempK;
    const rgb = kelvinToRgb(tempK);
    _skyColor.setRGB(rgb.r, rgb.g, rgb.b);
    const sunLightHex = _skyColor.getHex();

    let fogColorHex = 0x0f1826;
    if (solar.daylight < 0.15) {
      fogColorHex = heavyStorm ? 0x0c141f : 0x101c2d;
    } else if (isTwilight) {
      fogColorHex = clockHours < 12 ? 0x7a5758 : 0x6b3e4c; // Madras Bay sunrise gold / dusk rose
    } else {
      fogColorHex = heavyStorm ? 0x485b69 : overcast ? 0x6b8496 : 0x89aec4;
    }

    const stormAtten = heavyStorm ? 0.58 : overcast ? 0.78 : 1.0;
    const sunIntensity =
      solar.daylight < 0.12
        ? 0.52 // cool moonlit key
        : (0.65 + solar.daylight * 1.95) * stormAtten;

    const hemiSkyHex =
      solar.daylight < 0.15 ? 0x4b6594 : isTwilight ? 0xd48e7d : heavyStorm ? 0x738899 : 0xaad4f5;
    const hemiGroundHex = solar.daylight < 0.15 ? 0x181f29 : 0x4a453c;
    const hemiIntensity = (0.52 + solar.daylight * 0.75) * (heavyStorm ? 0.85 : 1.0);

    // Skin-safe AgX eye-adaptation exposure (keeps South Indian skin tones rich at noon without blowing out, legible at night)
    const exposure = solar.daylight < 0.2 ? 1.05 : isTwilight ? 1.01 : 0.94;

    return {
      solar,
      fogColorHex,
      sunLightHex,
      sunIntensity,
      hemiSkyHex,
      hemiGroundHex,
      hemiIntensity,
      exposure,
    };
  }

  public dispose(): void {
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.pmremSky.geometry.dispose();
    (this.pmremSky.material as THREE.Material).dispose();
    this.starPoints.geometry.dispose();
    this.starMat.dispose();
    this.moonMesh.geometry.dispose();
    this.moonMat.dispose();
    this.cloudDeck.geometry.dispose();
    this.cloudMat.dispose();
    this.cloudTex.dispose();
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
      this.currentEnvRT = null;
    }
  }
}

function createMonsoonCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    // Deterministic layered soft cumulus/monsoon cloud puffs (tileable across 256x256)
    for (let i = 0; i < 64; i++) {
      const cx = ((i * 73 + 19) % size);
      const cy = ((i * 137 + 53) % size);
      const r = 24 + ((i * 29) % 44);
      const alpha = 0.08 + ((i * 17) % 10) * 0.014;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const gx = cx + ox;
          const gy = cy + oy;
          if (gx < -r || gx > size + r || gy < -r || gy > size + r) continue;
          const g = ctx.createRadialGradient(gx, gy, r * 0.1, gx, gy, r);
          g.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(3)})`);
          g.addColorStop(0.6, `rgba(230,238,248,${(alpha * 0.45).toFixed(3)})`);
          g.addColorStop(1, 'rgba(220,230,242,0)');
          ctx.fillStyle = g;
          ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}
