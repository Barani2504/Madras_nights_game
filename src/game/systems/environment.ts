import { SeededRng } from '../rng';
import { TimeOfDay } from '../simTypes';
import { GameSettings } from '../types';
import {
  computeTwilightLampWarmup,
  computeWeatherTargets,
  computeWindGust,
  createStormThunderState,
  stepAsymmetricWetness,
  stepStormThunderTrigger,
} from './weatherAtmosphere';

export type WeatherKind = 'clear' | 'drizzle' | 'heavy_monsoon';

export interface EnvironmentState {
  /** 0..24 continuous in-world hour clock */
  clockHours: number;
  clockLabel: string;
  phaseLabel: 'Night' | 'Dawn' | 'Day' | 'Dusk';
  weather: WeatherKind;
  weatherLabel: string;
  /** 0..1 wetness controlling wet-road neon reflections & puddle ripples */
  wetness: number;
  /** 0.25..1.0 multiplier for streetlamps, headlights, and neon bloom */
  nightLightStrength: number;
  /** Screen-space ambient overlay color (hex + alpha) */
  ambientColor: number;
  ambientAlpha: number;
  /** Target Web Audio rain gain & bandpass filter frequency */
  rainAudioGain: number;
  rainAudioFreq: number;
  /** Active rain drop fraction (0..1) and wind slant */
  rainDensity: number;
  rainWindX: number;
  puddleRate: number;
  /** Stage 4: Smoothly interpolated monsoon cloud cover (0..1). */
  cloudCover: number;
  /** Stage 4: Smooth coastal fog humidity (0..1). */
  fogHumidity: number;
  /** Stage 4: Live Bay of Bengal NE monsoon wind speed (km/h) & direction (rad). */
  windSpeedKmh: number;
  windAngleRad: number;
  rainWindZ: number;
  /** Stage 4: Active storm cell azimuth (rad) & distance (m) for 3D lightning placement. */
  stormCellAzimuthRad: number;
  stormCellDistanceMeters: number;
  /** Stage 4: One-shot thunder acoustic arrival intensity [0..1] (0 on non-arrival ticks). */
  thunderTriggerIntensity: number;
}

const WEATHER_ORDER: readonly WeatherKind[] = ['clear', 'drizzle', 'heavy_monsoon'];

export class EnvironmentSystem {
  private clockHours = 22.0; // Start in atmospheric 10:00 PM Clear Coast
  private weather: WeatherKind = 'clear';
  private weatherTimer = 92;
  private wetness = 0.14;
  private cloudCover = 0.24;
  private rainIntensity = 0.0;
  private fogHumidity = 0.28;
  private baseWindKmh = 12;
  private simTime = 0;
  private lastThunderTrigger = 0;
  private readonly thunderState = createStormThunderState();
  private readonly windScratch = { speedKmh: 12, angleRad: 2.52, windX: -10, windZ: 7 };
  private missionTimeLock: TimeOfDay | null = null;
  private benchmarkLocked = false;

  constructor(private readonly rng: SeededRng) {}

  public setBenchmarkOverride(clockHours: number, weather: WeatherKind): void {
    this.benchmarkLocked = true;
    this.clockHours = ((clockHours % 24) + 24) % 24;
    this.weather = weather;
    const targets = computeWeatherTargets(weather);
    this.wetness = weather === 'heavy_monsoon' ? 1.0 : weather === 'drizzle' ? 0.72 : 0.28;
    this.cloudCover = targets.cloudCover;
    this.rainIntensity = targets.rainIntensity;
    this.fogHumidity = targets.fogHumidity;
    this.baseWindKmh = targets.baseWindKmh;
    this.lastThunderTrigger = 0;
  }

  public clearBenchmarkOverride(): void {
    this.benchmarkLocked = false;
  }

  public setMissionTimeLock(tod: TimeOfDay | null): void {
    this.missionTimeLock = tod;
    if (tod === 'night') this.clockHours = 22.5;
    else if (tod === 'dawn') this.clockHours = 5.4;
    else if (tod === 'sunrise') this.clockHours = 6.35;
    else if (tod === 'monsoon_storm') {
      this.clockHours = 23.2;
      this.weather = 'heavy_monsoon';
      const targets = computeWeatherTargets('heavy_monsoon');
      this.wetness = 1;
      this.cloudCover = targets.cloudCover;
      this.rainIntensity = targets.rainIntensity;
      this.fogHumidity = targets.fogHumidity;
      this.baseWindKmh = targets.baseWindKmh;
    }
  }

  public syncFromSettings(settings: GameSettings): void {
    if (this.benchmarkLocked) return;
    if (settings.rainIntensity === 'storm') {
      this.weather = 'heavy_monsoon';
    } else {
      // Both 'light' and default 'monsoon' start on a clear coast; passing showers arrive naturally on schedule
      this.weather = 'clear';
    }
    const targets = computeWeatherTargets(this.weather);
    this.cloudCover = targets.cloudCover;
    this.rainIntensity = targets.rainIntensity;
    this.fogHumidity = targets.fogHumidity;
    this.baseWindKmh = targets.baseWindKmh;
  }

  public update(dt: number, settings: GameSettings): EnvironmentState {
    if (this.benchmarkLocked) {
      return this.getState();
    }
    this.simTime += Math.max(0, dt);

    // Advance day/night clock gradually when not locked to a story mission beat (1 game hr per 26s)
    if (!this.missionTimeLock) {
      this.clockHours = (this.clockHours + dt / 26) % 24;
    }

    // Dynamic coastal weather cycle: mostly clear dry periods with natural intermittent rain fronts
    if (this.missionTimeLock === 'monsoon_storm') {
      this.weather = 'heavy_monsoon';
    } else {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        const roll = this.rng.next();
        if (settings.rainIntensity === 'storm') {
          this.weather = roll < 0.22 ? 'clear' : roll < 0.55 ? 'drizzle' : 'heavy_monsoon';
        } else if (settings.rainIntensity === 'light') {
          this.weather = roll < 0.84 ? 'clear' : 'drizzle';
        } else {
          // Natural Madras coastal rhythm: ~62% clear, ~24% passing drizzle, ~14% heavy monsoon squall
          this.weather = roll < 0.62 ? 'clear' : roll < 0.86 ? 'drizzle' : 'heavy_monsoon';
        }
        // Dry spells last longer than passing rain showers so it never feels like endless rain
        this.weatherTimer =
          this.weather === 'clear'
            ? this.rng.range(85, 145)
            : this.weather === 'drizzle'
              ? this.rng.range(36, 62)
              : this.rng.range(28, 48);
      }
    }

    // Smooth continuous monsoon weather front transitions
    const targets = computeWeatherTargets(this.weather);
    const frontLerp = Math.min(1, dt * 0.28);
    this.cloudCover += (targets.cloudCover - this.cloudCover) * frontLerp;
    this.rainIntensity += (targets.rainIntensity - this.rainIntensity) * Math.min(1, dt * 0.42);
    this.fogHumidity += (targets.fogHumidity - this.fogHumidity) * frontLerp;
    this.baseWindKmh += (targets.baseWindKmh - this.baseWindKmh) * Math.min(1, dt * 0.35);

    // Approximate daylight factor for solar evaporation rate
    const h = this.clockHours;
    const approxDaylight =
      h >= 6 && h <= 18 ? Math.sin(((h - 6) / 12) * Math.PI) : 0;
    this.wetness = stepAsymmetricWetness(this.wetness, this.rainIntensity, approxDaylight, dt);

    // Distance-delayed acoustic thunder scheduler
    this.lastThunderTrigger = stepStormThunderTrigger(
      this.weather,
      this.simTime,
      dt,
      this.thunderState
    );

    return this.getState();
  }

  public getState(): EnvironmentState {
    const h = this.clockHours;
    let phaseLabel: EnvironmentState['phaseLabel'] = 'Night';
    let ambientColor = 0x050e1c;
    let ambientAlpha = 0.22;

    if (h >= 5 && h < 7.2) {
      phaseLabel = 'Dawn';
      const f = (h - 5) / 2.2;
      ambientColor = f > 0.55 ? 0xff7b42 : 0x562863;
      ambientAlpha = 0.19;
    } else if (h >= 7.2 && h < 17.5) {
      phaseLabel = 'Day';
      ambientColor = 0x99d6f0;
      ambientAlpha = this.weather === 'heavy_monsoon' ? 0.14 : 0.06;
    } else if (h >= 17.5 && h < 20) {
      phaseLabel = 'Dusk';
      const f = (h - 17.5) / 2.5;
      ambientColor = 0x8f2d56;
      ambientAlpha = 0.15 + f * 0.07;
    } else {
      phaseLabel = 'Night';
      ambientColor = this.weather === 'heavy_monsoon' ? 0x041224 : 0x06101e;
      ambientAlpha = this.weather === 'heavy_monsoon' ? 0.28 : 0.2;
    }

    // Smooth sodium-vapor streetlamp twilight warm-up + daytime storm headlight activation
    const nightLightStrength = computeTwilightLampWarmup(h, this.weather, this.cloudCover);

    const weatherLabel =
      this.weather === 'heavy_monsoon'
        ? 'Heavy Monsoon'
        : this.weather === 'drizzle'
          ? 'Monsoon Drizzle'
          : this.wetness > 0.45
            ? 'Post-Rain Coast'
            : 'Clear Coast';

    const wind = computeWindGust(this.baseWindKmh, this.simTime, this.weather, this.windScratch);
    const rainDensity = this.rainIntensity;
    const rainWindX = wind.windX * 4.4;
    const rainWindZ = wind.windZ * 4.4;
    const puddleRate = Math.round(rainDensity * 22);

    const rainAudioGain = 0.012 + rainDensity * 0.108;
    const rainAudioFreq = 620 + rainDensity * 830;

    const hh = Math.floor(h);
    const mm = Math.floor((h - hh) * 60);
    const clockLabel = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;

    return {
      clockHours: h,
      clockLabel,
      phaseLabel,
      weather: this.weather,
      weatherLabel,
      wetness: this.wetness,
      nightLightStrength,
      ambientColor,
      ambientAlpha,
      rainAudioGain,
      rainAudioFreq,
      rainDensity,
      rainWindX,
      puddleRate,
      cloudCover: this.cloudCover,
      fogHumidity: this.fogHumidity,
      windSpeedKmh: wind.speedKmh,
      windAngleRad: wind.angleRad,
      rainWindZ,
      stormCellAzimuthRad: this.thunderState.stormCellAzimuthRad,
      stormCellDistanceMeters: this.thunderState.stormCellDistanceMeters,
      thunderTriggerIntensity: this.lastThunderTrigger,
    };
  }
}
