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
 * Custom GLSL atmospheric gradient sky dome that NEVER collapses to #000000 at pre-dawn/night
 * (fixing Three.js Preetham Sky returning zero radiance when solar altitude < 0°).
 */
function createAtmosphericGradientDome(): {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  geo: THREE.SphereGeometry;
} {
  const geo = new THREE.SphereGeometry(4600, 32, 20);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uZenithColor: { value: new THREE.Color(0x0f1e3d) },
      uMidColor: { value: new THREE.Color(0x284370) },
      uHorizonColor: { value: new THREE.Color(0x6b7c96) },
      uGlowColor: { value: new THREE.Color(0xeb9e70) },
      uGlowDir: { value: new THREE.Vector3(1, 0.08, 0).normalize() },
      uGlowStrength: { value: 0.72 },
      uSunDiscStrength: { value: 0.0 },
      uTime: { value: 0.0 },
      uCloudCover: { value: 0.25 },
      uLightning: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGlowColor;
      uniform vec3 uGlowDir;
      uniform float uGlowStrength;
      uniform float uSunDiscStrength;
      uniform float uTime;
      uniform float uCloudCover;
      uniform float uLightning;
      varying vec3 vWorldDir;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash2(i);
        float b = hash2(i + vec2(1.0, 0.0));
        float c = hash2(i + vec2(0.0, 1.0));
        float d = hash2(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);

        // Smooth 3-stop vertical atmospheric gradient (zenith -> mid -> horizon)
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        col = mix(col, uZenithColor, smoothstep(0.22, 0.88, h));

        // Smooth below-horizon reflection matching horizon fog so aerial overview never shows a black band
        if (d.y < 0.0) {
          col = mix(uHorizonColor * 0.92, uHorizonColor * 0.56, clamp(-d.y * 2.5, 0.0, 1.0));
        }

        // Directional sunrise/sunset/twilight horizon scattering (Bay of Bengal East at 05:24!)
        vec3 gDir = normalize(vec3(uGlowDir.x, max(0.02, uGlowDir.y), uGlowDir.z));
        float azAlign = max(0.0, dot(normalize(vec3(d.x, max(-0.08, d.y), d.z)), gDir));
        float horizonBand = exp(-max(0.0, d.y) * 5.2);
        float wideGlow = pow(azAlign, 2.4) * horizonBand * uGlowStrength;
        float coreGlow = pow(azAlign, 9.0) * exp(-max(0.0, d.y) * 9.0) * uGlowStrength * 0.75;
        col += uGlowColor * (wideGlow + coreGlow);

        // Crisp sun disc when above horizon
        if (uSunDiscStrength > 0.01 && d.y > -0.02) {
          float sunDot = dot(d, normalize(uGlowDir));
          float disc = smoothstep(0.9985, 0.9994, sunDot);
          float halo = pow(max(0.0, sunDot), 64.0) * 0.45;
          col += vec3(1.0, 0.94, 0.82) * (disc * 2.2 + halo) * uSunDiscStrength;
        }

        // Subtle drifting procedural coastal cloud wisps projected on sky dome
        if (d.y > 0.02) {
          vec2 cUv = d.xz / (d.y + 0.18) * 1.45 + vec2(uTime * 0.008, uTime * 0.004);
          float cMask = smoothstep(0.62 - uCloudCover * 0.38, 0.88 - uCloudCover * 0.18, fbm(cUv));
          float horizonFade = smoothstep(0.02, 0.22, d.y);
          vec3 cloudCol = mix(uHorizonColor * 1.15, vec3(0.95, 0.86, 0.78), clamp(azAlign * uGlowStrength + 0.18, 0.0, 1.0));
          cloudCol = mix(cloudCol, vec3(0.85, 0.93, 1.0), uLightning * 0.65);
          col = mix(col, cloudCol, cMask * horizonFade * (0.32 + uCloudCover * 0.42));
        }

        // Lightning ambient sky flash
        col += vec3(0.32, 0.42, 0.56) * uLightning * 0.45;

        gl_FragColor = vec4(max(col, vec3(0.012, 0.022, 0.045)), 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'chennai_atmospheric_sky_dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return { mesh, mat, geo };
}

/**
 * Physical atmospheric scattering sky + layered monsoon cloud deck + night starfield + moon.
 * Combines a guaranteed non-black GLSL gradient sky dome (for pre-dawn 05:24, dusk, and night)
 * with Three.js Preetham `Sky` PMREM IBL reflections and periodic sky-env updates.
 */
export class SkyAtmosphere {
  public readonly group = new THREE.Group();
  private readonly gradientDome: THREE.Mesh;
  private readonly gradientMat: THREE.ShaderMaterial;
  private readonly gradientGeo: THREE.SphereGeometry;
  private readonly sky: Sky;
  private readonly starPoints: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly moonMesh: THREE.Mesh;
  private readonly moonMat: THREE.MeshBasicMaterial;
  private readonly cloudDeck: THREE.Mesh;
  private readonly cloudMat: THREE.MeshBasicMaterial;
  private readonly cloudTex: THREE.CanvasTexture;
  private readonly lowCloudDeck: THREE.Mesh;
  private readonly lowCloudMat: THREE.MeshBasicMaterial;
  private readonly lowCloudTex: THREE.CanvasTexture;

  private readonly pmremScene = new THREE.Scene();
  private readonly pmremSky: Sky;
  private lastIblBucket = -1;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;

  constructor() {
    // 0. Guaranteed non-black atmospheric gradient dome (renders behind clouds/stars/moon)
    const dome = createAtmosphericGradientDome();
    this.gradientDome = dome.mesh;
    this.gradientMat = dome.mat;
    this.gradientGeo = dome.geo;
    this.group.add(this.gradientDome);

    // 1. Preetham Sky kept disabled in the main scene (used only for daytime PMREM IBL capture)
    this.sky = new Sky();
    this.sky.scale.setScalar(4500);
    this.sky.visible = false;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);

    // Clone sky into lightweight PMREM capture scene for periodic real-sky IBL reflections
    this.pmremSky = new Sky();
    this.pmremSky.scale.setScalar(100);
    this.pmremScene.add(this.pmremSky);

    // 2. Deterministic Starfield (crisp at night & gently fading at 05:24 pre-dawn)
    const starCount = 680;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = ((i * 0.61803398875) % 1) * Math.PI * 2;
      const v = 0.14 + (((i * 197 + 41) % 997) / 997) * 0.84;
      const r = 3900;
      const cosElev = Math.sqrt(Math.max(0, 1 - v * v));
      starPositions[i * 3] = Math.cos(u) * cosElev * r;
      starPositions[i * 3 + 1] = v * r;
      starPositions[i * 3 + 2] = Math.sin(u) * cosElev * r;
      const tint = i % 5 === 0 ? 0.92 : i % 3 === 0 ? 0.82 : 1.0;
      starColors[i * 3] = tint;
      starColors[i * 3 + 1] = 0.94;
      starColors[i * 3 + 2] = 1.0;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 2.9,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      fog: false,
    });
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.starPoints.frustumCulled = false;
    this.starPoints.renderOrder = -950;
    this.group.add(this.starPoints);

    // 3. Moon Disc with soft halo
    const moonGeo = new THREE.SphereGeometry(120, 18, 14);
    this.moonMat = new THREE.MeshBasicMaterial({
      color: 0xeef5ff,
      transparent: true,
      opacity: 0.96,
      fog: false,
    });
    this.moonMesh = new THREE.Mesh(moonGeo, this.moonMat);
    this.moonMesh.frustumCulled = false;
    this.moonMesh.renderOrder = -940;
    this.group.add(this.moonMesh);

    // 4a. High Cumulus / Cirrus Canopy (no fog wash-out!)
    this.cloudTex = createMonsoonCloudTexture(0);
    const cloudGeo = new THREE.PlaneGeometry(7800, 7800);
    cloudGeo.rotateX(Math.PI / 2);
    this.cloudMat = new THREE.MeshBasicMaterial({
      map: this.cloudTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.cloudDeck = new THREE.Mesh(cloudGeo, this.cloudMat);
    this.cloudDeck.position.y = 920;
    this.cloudDeck.frustumCulled = false;
    this.cloudDeck.renderOrder = -920;
    this.group.add(this.cloudDeck);

    // 4b. Lower Fast-Moving NE Monsoon Squall Base
    this.lowCloudTex = createMonsoonCloudTexture(1987);
    this.lowCloudTex.repeat.set(4, 4);
    const lowCloudGeo = new THREE.PlaneGeometry(7200, 7200);
    lowCloudGeo.rotateX(Math.PI / 2);
    this.lowCloudMat = new THREE.MeshBasicMaterial({
      map: this.lowCloudTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.lowCloudDeck = new THREE.Mesh(lowCloudGeo, this.lowCloudMat);
    this.lowCloudDeck.position.y = 640;
    this.lowCloudDeck.frustumCulled = false;
    this.lowCloudDeck.renderOrder = -910;
    this.group.add(this.lowCloudDeck);
  }

  public update(
    clockHours: number,
    weather: WeatherKind,
    worldTime: number,
    cameraPos: THREE.Vector3,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    enableDynamicIbl: boolean,
    cloudCover?: number,
    lightningIntensity = 0
  ): SkyAtmosphereState {
    const solar = computeSolarPosition(clockHours);
    const lunar = computeLunarPosition(solar);
    const overcast = weather === 'heavy_monsoon' || weather === 'drizzle';
    const heavyStorm = weather === 'heavy_monsoon';
    const cover =
      typeof cloudCover === 'number'
        ? Math.max(0, Math.min(1, cloudCover))
        : heavyStorm
          ? 0.96
          : overcast
            ? 0.64
            : 0.24;
    const boltGlow = Math.max(0, Math.min(1, lightningIntensity));
    const h = ((clockHours % 24) + 24) % 24;

    // Detect pre-dawn (04:30-06:30), daytime, golden dusk (17:00-19:30), and luminous tropical night
    const isPreDawn = h >= 4.2 && h < 6.4;
    const isDusk = h >= 17.2 && h < 19.6;
    const isTwilight = isPreDawn || isDusk || (solar.altitudeDeg > -10 && solar.altitudeDeg < 14);

    // Center sky dome & clouds smoothly over the camera
    this.group.position.set(cameraPos.x, 0, cameraPos.z);

    // Animate dual-layer parallax NE monsoon cloud canopies
    this.cloudTex.offset.x = (worldTime * 0.0042) % 1;
    this.cloudTex.offset.y = (worldTime * 0.0020) % 1;
    this.lowCloudTex.offset.x = (worldTime * 0.0096 + 0.31) % 1;
    this.lowCloudTex.offset.y = (worldTime * 0.0054 + 0.17) % 1;

    this.cloudMat.opacity = (0.14 + cover * 0.56) * (solar.daylight < 0.12 && !isPreDawn ? 0.55 : 0.85);
    const lowOpacity = Math.max(0, (cover - 0.32) / 0.68) * 0.65;
    this.lowCloudDeck.visible = lowOpacity > 0.02;
    this.lowCloudMat.opacity = lowOpacity;

    // Configure atmospheric gradient sky colors per time-of-day (NEVER #000000!)
    const gu = this.gradientMat.uniforms;
    let zenithHex = 0x102042;
    let midHex = 0x243f70;
    let horizonHex = 0x5c7291;
    let glowHex = 0xeb9e70;
    let glowStrength = 0.0;
    let sunDiscStrength = 0.0;
    let fogColorHex = 0x1e2c44;

    if (isPreDawn) {
      // Iconic Chennai 05:24 pre-dawn over the Bay of Bengal: crisp indigo zenith -> cobalt mid -> rose/peach East!
      const t = Math.max(0, Math.min(1, (h - 4.2) / 2.2));
      zenithHex = lerpHex(0x11254a, 0x22518c, t);
      midHex = lerpHex(0x284e87, 0x4b74a8, t);
      horizonHex = lerpHex(0x52749e, 0xd49c82, t);
      glowHex = 0xf2a36b;
      glowStrength = 0.52 + Math.sin(t * Math.PI) * 0.52;
      sunDiscStrength = Math.max(0, (solar.altitudeDeg + 1.0) / 8.0);
      fogColorHex = lerpHex(0x304a70, 0xa88276, t * 0.68);
      // Orient eastern dawn glow directly toward Bay of Bengal (+X)
      gu.uGlowDir.value.set(0.96, Math.max(0.03, solar.dirY), -0.18).normalize();
    } else if (isDusk) {
      const t = Math.max(0, Math.min(1, (h - 17.2) / 2.4));
      zenithHex = lerpHex(0x234c88, 0x101c3a, t);
      midHex = lerpHex(0x63557a, 0x253257, t);
      horizonHex = lerpHex(0xd48466, 0x444061, t);
      glowHex = 0xff8c5a;
      glowStrength = (1 - t * 0.55) * 0.95;
      sunDiscStrength = Math.max(0, (solar.altitudeDeg + 1.0) / 10.0);
      fogColorHex = lerpHex(0x9a6b65, 0x222c44, t);
      gu.uGlowDir.value.set(-0.95, Math.max(0.03, solar.dirY), 0.14).normalize();
    } else if (solar.daylight >= 0.2) {
      // Bright tropical Chennai coastal daylight
      zenithHex = heavyStorm ? 0x3b4d5c : overcast ? 0x4e6e8a : 0x1d68b5;
      midHex = heavyStorm ? 0x526573 : overcast ? 0x7192aa : 0x58a0df;
      horizonHex = heavyStorm ? 0x6c7f8c : overcast ? 0x99b3c4 : 0xb8daef;
      glowHex = heavyStorm ? 0x9fb2bf : 0xfff0cc;
      glowStrength = heavyStorm ? 0.15 : 0.42;
      sunDiscStrength = heavyStorm ? 0.0 : 1.0;
      fogColorHex = heavyStorm ? 0x5e707d : overcast ? 0x89a4b5 : 0xa5cde6;
      gu.uGlowDir.value.set(solar.dirX, Math.max(0.08, solar.dirY), solar.dirZ).normalize();
    } else {
      // Luminous humid Chennai night (deep coastal indigo + subtle warm horizon glow — never black, never daylight-blue)
      zenithHex = heavyStorm ? 0x0a1324 : 0x091429;
      midHex = heavyStorm ? 0x10203a : 0x132647;
      horizonHex = heavyStorm ? 0x1d2e48 : 0x243a5e;
      glowHex = 0x5c4a3e;
      glowStrength = 0.28;
      sunDiscStrength = 0.0;
      fogColorHex = heavyStorm ? 0x152236 : 0x182944;
      gu.uGlowDir.value.set(lunar.dirX, Math.max(0.14, lunar.dirY), lunar.dirZ).normalize();
    }

    gu.uZenithColor.value.setHex(zenithHex);
    gu.uMidColor.value.setHex(midHex);
    gu.uHorizonColor.value.setHex(horizonHex);
    gu.uGlowColor.value.setHex(glowHex);
    gu.uGlowStrength.value = glowStrength;
    gu.uSunDiscStrength.value = sunDiscStrength;
    gu.uTime.value = worldTime;
    gu.uCloudCover.value = cover;
    gu.uLightning.value = boltGlow;

    if (isPreDawn) {
      this.cloudMat.color.setHex(0xdea082);
      this.lowCloudMat.color.setHex(0x8e5d56);
    } else if (isDusk) {
      this.cloudMat.color.setHex(0xd48e78);
      this.lowCloudMat.color.setHex(0x8c5652);
    } else if (solar.daylight < 0.25) {
      this.cloudMat.color.setHex(heavyStorm ? 0x263447 : 0x3b5273);
      this.lowCloudMat.color.setHex(heavyStorm ? 0x1a2636 : 0x2a3d59);
    } else {
      this.cloudMat.color.setHex(heavyStorm ? 0x627380 : 0xe4eef7);
      this.lowCloudMat.color.setHex(heavyStorm ? 0x42515e : 0x9ab0c2);
    }
    if (boltGlow > 0.05) {
      _skyColor.setHex(0xd8ecff);
      this.lowCloudMat.color.lerp(_skyColor, boltGlow * 0.65);
      this.cloudMat.color.lerp(_skyColor, boltGlow * 0.35);
    }

    // Drive PMREM sky uniforms for daytime metallic/wet reflections
    const applySkyUniforms = (targetSky: Sky) => {
      const uniforms = targetSky.material.uniforms;
      uniforms['turbidity'].value = 4.2 + cover * 4.5;
      uniforms['rayleigh'].value = solar.daylight < 0.15 ? 0.6 : 1.45 - cover * 0.55;
      uniforms['mieCoefficient'].value = 0.003;
      uniforms['mieDirectionalG'].value = 0.72;
      if (uniforms['showSunDisc']) uniforms['showSunDisc'].value = 0.0;
      const skyY = Math.max(0.06, solar.dirY);
      _sunVec.set(solar.dirX, skyY, solar.dirZ).normalize();
      uniforms['sunPosition'].value.copy(_sunVec);
    };

    // Stars & moon visibility (faint fading stars clearly visible at 05:24 pre-dawn!)
    const preDawnStars = isPreDawn ? Math.max(0, 1 - (h - 4.2) / 1.8) * 0.72 : 0;
    const nightVis = Math.max(preDawnStars, Math.max(0, 1 - solar.daylight * 1.45)) * Math.max(0.18, 1 - cover * 0.8);
    this.starPoints.visible = nightVis > 0.04;
    this.starMat.opacity = Math.min(0.92, nightVis * 0.9);

    this.moonMesh.visible = nightVis > 0.08;
    this.moonMat.opacity = Math.min(0.95, nightVis * 0.92);
    this.moonMesh.position.set(lunar.dirX * 3200, lunar.dirY * 3200, lunar.dirZ * 3200);

    // Periodic real-sky PMREM IBL refresh (GPU only; skipped during pure dark night so buildings stay lit)
    const iblBucket = Math.floor(clockHours * 4) * 10 + (heavyStorm ? 2 : overcast ? 1 : 0);
    if (enableDynamicIbl && iblBucket !== this.lastIblBucket) {
      this.lastIblBucket = iblBucket;
      const prevRT = renderer.getRenderTarget();
      try {
        applySkyUniforms(this.pmremSky);
        const pmrem = new THREE.PMREMGenerator(renderer);
        const nextRT = pmrem.fromScene(this.pmremScene, 0.08);
        pmrem.dispose();
        if (this.currentEnvRT) this.currentEnvRT.dispose();
        this.currentEnvRT = nextRT;
        scene.environment = nextRT.texture;
      } catch (err) {
        console.warn('[SkyAtmosphere] Dynamic PMREM refresh skipped:', err);
      } finally {
        renderer.setRenderTarget(prevRT);
      }
    }

    // Physical lighting intensities & Kelvin-calibrated colours (legible at 05:24 dawn AND 22:00 night!)
    const tempK = isPreDawn
      ? 3600
      : isDusk
        ? 2900
        : solar.daylight < 0.12
          ? 7600
          : overcast && solar.altitudeDeg > 8
            ? 6700
            : solar.colorTempK;
    const rgb = kelvinToRgb(tempK);
    _skyColor.setRGB(rgb.r, rgb.g, rgb.b);
    const sunLightHex = _skyColor.getHex();

    const stormAtten = 1.0 - cover * 0.36;
    const sunIntensity = isPreDawn
      ? 1.24
      : solar.daylight < 0.12
        ? 0.90
        : (0.95 + solar.daylight * 1.45) * stormAtten;

    const hemiSkyHex = isPreDawn
      ? 0x7b99cc
      : isDusk
        ? 0xd99b84
        : solar.daylight < 0.15
          ? 0x6f94cc
          : heavyStorm
            ? 0x7b8f9e
            : 0xa4d2f5;
    const hemiGroundHex = solar.daylight < 0.15 && !isPreDawn ? 0x34404f : 0x695d4f;
    const hemiIntensity = isPreDawn
      ? 0.96
      : (0.78 + solar.daylight * 0.36) * (1.0 - cover * 0.12);

    // Calibrated AgX exposure: readable pre-dawn/night streets, crisp unblown midday
    const exposure = isPreDawn ? 1.12 : solar.daylight < 0.2 ? 1.18 : isTwilight ? 0.98 : 0.92;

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
    this.gradientGeo.dispose();
    this.gradientMat.dispose();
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
    this.lowCloudDeck.geometry.dispose();
    this.lowCloudMat.dispose();
    this.lowCloudTex.dispose();
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
      this.currentEnvRT = null;
    }
  }
}

function lerpHex(hexA: number, hexB: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (hexA >> 16) & 0xff;
  const ag = (hexA >> 8) & 0xff;
  const ab = hexA & 0xff;
  const br = (hexB >> 16) & 0xff;
  const bg = (hexB >> 8) & 0xff;
  const bb = hexB & 0xff;
  const rr = Math.round(ar + (br - ar) * k);
  const rg = Math.round(ag + (bg - ag) * k);
  const rb = Math.round(ab + (bb - ab) * k);
  return (rr << 16) | (rg << 8) | rb;
}

function createMonsoonCloudTexture(seedOffset = 0): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    for (let i = 0; i < 64; i++) {
      const k = i + seedOffset;
      const cx = (k * 73 + 19) % size;
      const cy = (k * 137 + 53) % size;
      const r = 24 + ((k * 29) % 44);
      const alpha = 0.08 + ((k * 17) % 10) * 0.014;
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
