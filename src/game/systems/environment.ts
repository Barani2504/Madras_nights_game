import { SeededRng } from '../rng';
import { TimeOfDay } from '../simTypes';
import { GameSettings } from '../types';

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
}

const WEATHER_ORDER: readonly WeatherKind[] = ['clear', 'drizzle', 'heavy_monsoon'];

export class EnvironmentSystem {
  private clockHours = 22.0; // Start in atmospheric 10:00 PM Neon Monsoon
  private weather: WeatherKind = 'drizzle';
  private weatherTimer = 45;
  private wetness = 0.78;
  private missionTimeLock: TimeOfDay | null = null;
  private benchmarkLocked = false;

  constructor(private readonly rng: SeededRng) {}

  public setBenchmarkOverride(clockHours: number, weather: WeatherKind): void {
    this.benchmarkLocked = true;
    this.clockHours = ((clockHours % 24) + 24) % 24;
    this.weather = weather;
    this.wetness = weather === 'heavy_monsoon' ? 1.0 : weather === 'drizzle' ? 0.72 : 0.28;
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
      this.wetness = 1;
    }
  }

  public syncFromSettings(settings: GameSettings): void {
    if (this.benchmarkLocked) return;
    if (settings.rainIntensity === 'storm') {
      this.weather = 'heavy_monsoon';
    } else if (settings.rainIntensity === 'light') {
      this.weather = 'clear';
    } else {
      this.weather = 'drizzle';
    }
  }

  public update(dt: number, settings: GameSettings): EnvironmentState {
    if (this.benchmarkLocked) {
      return this.getState();
    }
    // Advance day/night clock gradually when not locked to a story mission beat (1 game hr per 26s)
    if (!this.missionTimeLock) {
      this.clockHours = (this.clockHours + dt / 26) % 24;
    }

    // Dynamic weather cycle (drifts naturally unless storm mission locks it)
    if (this.missionTimeLock === 'monsoon_storm') {
      this.weather = 'heavy_monsoon';
    } else {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = this.rng.range(38, 72);
        // Bias toward monsoon drizzle/storm when user selected storm/monsoon
        if (settings.rainIntensity === 'storm') {
          this.weather = this.rng.chance(0.75) ? 'heavy_monsoon' : 'drizzle';
        } else if (settings.rainIntensity === 'light') {
          this.weather = this.rng.chance(0.65) ? 'clear' : 'drizzle';
        } else {
          this.weather = this.rng.pick(WEATHER_ORDER);
        }
      }
    }

    const targetWet =
      this.weather === 'heavy_monsoon' ? 1.0 : this.weather === 'drizzle' ? 0.72 : 0.28;
    this.wetness += (targetWet - this.wetness) * Math.min(1, dt * 0.35);

    return this.getState();
  }

  public getState(): EnvironmentState {
    const h = this.clockHours;
    let phaseLabel: EnvironmentState['phaseLabel'] = 'Night';
    let ambientColor = 0x050e1c;
    let ambientAlpha = 0.22;
    let nightLightStrength = 1.0;

    if (h >= 5 && h < 7.2) {
      phaseLabel = 'Dawn';
      const f = (h - 5) / 2.2;
      ambientColor = f > 0.55 ? 0xff7b42 : 0x562863;
      ambientAlpha = 0.19;
      nightLightStrength = 1.0 - f * 0.45;
    } else if (h >= 7.2 && h < 17.5) {
      phaseLabel = 'Day';
      ambientColor = 0x99d6f0;
      ambientAlpha = this.weather === 'heavy_monsoon' ? 0.14 : 0.06;
      nightLightStrength = this.weather === 'heavy_monsoon' ? 0.52 : 0.28;
    } else if (h >= 17.5 && h < 20) {
      phaseLabel = 'Dusk';
      const f = (h - 17.5) / 2.5;
      ambientColor = 0x8f2d56;
      ambientAlpha = 0.15 + f * 0.07;
      nightLightStrength = 0.45 + f * 0.55;
    } else {
      phaseLabel = 'Night';
      ambientColor = this.weather === 'heavy_monsoon' ? 0x041224 : 0x06101e;
      ambientAlpha = this.weather === 'heavy_monsoon' ? 0.28 : 0.2;
      nightLightStrength = 1.0;
    }

    const weatherLabel =
      this.weather === 'heavy_monsoon'
        ? 'Heavy Monsoon'
        : this.weather === 'drizzle'
          ? 'Monsoon Drizzle'
          : 'Clear Coast';

    const rainDensity =
      this.weather === 'heavy_monsoon' ? 1.0 : this.weather === 'drizzle' ? 0.5 : 0.0;
    const rainWindX =
      this.weather === 'heavy_monsoon' ? -240 : this.weather === 'drizzle' ? -115 : -40;
    const puddleRate =
      this.weather === 'heavy_monsoon' ? 22 : this.weather === 'drizzle' ? 9 : 0;

    const rainAudioGain =
      this.weather === 'heavy_monsoon' ? 0.12 : this.weather === 'drizzle' ? 0.06 : 0.012;
    const rainAudioFreq =
      this.weather === 'heavy_monsoon' ? 1450 : this.weather === 'drizzle' ? 1050 : 620;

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
    };
  }
}
