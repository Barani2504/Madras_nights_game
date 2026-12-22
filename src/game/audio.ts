// Adaptive Web Audio engine for Marina Nights:
// - Real .ogg audio file loading with seamless procedural Web Audio synth fallback
// - 3 adaptive music layers (calm, tension, chase) synced to gameplay heat/combat
// - Per-district ambient soundscapes (Harbour Row, Old Town, Film Street, Marina Hills)
// - Positional stereo-panned & distance-attenuated SFX

import { SeededRng } from './rng';
import { DistrictId, MusicIntensity } from './types';

export interface AudioPosition {
  x: number;
  y: number;
}

export interface SpatialMix {
  pan: number; // -1 (left) .. +1 (right)
  gain: number; // 0 .. 1
}

export interface AudioVolumes {
  master: number; // 0 .. 1
  music: number; // 0 .. 1
  sfx: number; // 0 .. 1
  radio: number; // 0 .. 1
}

export type AudioCueId =
  | 'sfx_gunshot'
  | 'sfx_smg'
  | 'sfx_melee'
  | 'sfx_hit'
  | 'sfx_crash'
  | 'sfx_horn'
  | 'sfx_siren'
  | 'sfx_pickup'
  | 'sfx_stunt'
  | 'sfx_explosion'
  | 'sfx_mission_passed'
  | 'sfx_wasted'
  | 'music_calm'
  | 'music_tension'
  | 'music_chase'
  | 'amb_harbour'
  | 'amb_bazaar'
  | 'amb_city'
  | 'amb_coast';

export const DEFAULT_OGG_MANIFEST: Partial<Record<AudioCueId, string>> = {
  sfx_gunshot: './audio/sfx_gunshot.ogg',
  sfx_smg: './audio/sfx_smg.ogg',
  sfx_melee: './audio/sfx_melee.ogg',
  sfx_hit: './audio/sfx_hit.ogg',
  sfx_crash: './audio/sfx_crash.ogg',
  sfx_horn: './audio/sfx_horn.ogg',
  sfx_siren: './audio/sfx_siren.ogg',
  sfx_pickup: './audio/sfx_pickup.ogg',
  sfx_stunt: './audio/sfx_stunt.ogg',
  sfx_explosion: './audio/sfx_explosion.ogg',
  sfx_mission_passed: './audio/sfx_mission_passed.ogg',
  sfx_wasted: './audio/sfx_wasted.ogg',
  music_calm: './audio/music_calm.ogg',
  music_tension: './audio/music_tension.ogg',
  music_chase: './audio/music_chase.ogg',
  amb_harbour: './audio/amb_harbour.ogg',
  amb_bazaar: './audio/amb_bazaar.ogg',
  amb_city: './audio/amb_city.ogg',
  amb_coast: './audio/amb_coast.ogg',
};

const DISTRICT_AMBIENCE_PROFILE: Record<
  DistrictId,
  { filterHz: number; q: number; gain: number; droneHz: number; droneGain: number }
> = {
  george_town: { filterHz: 720, q: 1.1, gain: 0.048, droneHz: 110, droneGain: 0.012 },
  egmore: { filterHz: 520, q: 0.8, gain: 0.044, droneHz: 92, droneGain: 0.014 },
  nungambakkam: { filterHz: 980, q: 1.0, gain: 0.040, droneHz: 108, droneGain: 0.012 },
  mylapore: { filterHz: 620, q: 0.9, gain: 0.042, droneHz: 96, droneGain: 0.010 },
  santhome: { filterHz: 460, q: 0.55, gain: 0.038, droneHz: 82, droneGain: 0.008 },
  marina: { filterHz: 440, q: 0.55, gain: 0.036, droneHz: 80, droneGain: 0.008 },
  t_nagar: { filterHz: 1220, q: 1.3, gain: 0.048, droneHz: 120, droneGain: 0.016 },
  teynampet: { filterHz: 1050, q: 1.1, gain: 0.044, droneHz: 114, droneGain: 0.014 },
  anna_nagar: { filterHz: 760, q: 0.8, gain: 0.036, droneHz: 98, droneGain: 0.010 },
  adyar: { filterHz: 480, q: 0.65, gain: 0.034, droneHz: 84, droneGain: 0.008 },
  guindy: { filterHz: 600, q: 0.9, gain: 0.050, droneHz: 76, droneGain: 0.018 },
  velachery: { filterHz: 680, q: 0.95, gain: 0.042, droneHz: 90, droneGain: 0.012 },
  omr: { filterHz: 880, q: 0.9, gain: 0.040, droneHz: 100, droneGain: 0.012 },
  royapuram: { filterHz: 340, q: 0.72, gain: 0.052, droneHz: 70, droneGain: 0.020 },
  harbour: { filterHz: 310, q: 0.7, gain: 0.055, droneHz: 68, droneGain: 0.022 },
};

export const ADAPTIVE_LAYER_GAINS: Record<
  MusicIntensity,
  { calm: number; tension: number; chase: number }
> = {
  calm: { calm: 1.0, tension: 0.0, chase: 0.0 },
  tension: { calm: 0.72, tension: 0.9, chase: 0.0 },
  chase: { calm: 0.42, tension: 0.85, chase: 1.0 },
};

/**
 * Pure stereo panning & distance roll-off calculator for positional 2D SFX.
 */
export function computeSpatialMix(
  sourceX: number,
  sourceY: number,
  listenerX: number,
  listenerY: number,
  maxRange = 940
): SpatialMix {
  const dx = sourceX - listenerX;
  const dy = sourceY - listenerY;
  const dist = Math.hypot(dx, dy);
  if (dist >= maxRange) {
    return { pan: Math.max(-1, Math.min(1, dx / Math.max(1, maxRange * 0.55))), gain: 0 };
  }
  const normalizedDist = dist / maxRange;
  const gain = Math.pow(1 - normalizedDist, 1.55);
  const pan = Math.max(-1, Math.min(1, dx / (maxRange * 0.5)));
  return { pan, gain };
}

export class MarinaAudio {
  private readonly rng = new SeededRng(198705);
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private layerCalmGain: GainNode | null = null;
  private layerTensionGain: GainNode | null = null;
  private layerChaseGain: GainNode | null = null;

  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;

  private ambGain: GainNode | null = null;
  private ambFilter: BiquadFilterNode | null = null;
  private ambSource: AudioBufferSourceNode | null = null;
  private ambDroneOsc: OscillatorNode | null = null;
  private ambDroneGain: GainNode | null = null;
  private activeAmbOggSource: AudioBufferSourceNode | null = null;

  private readonly oggBuffers = new Map<AudioCueId, AudioBuffer>();
  private readonly musicStemSources = new Map<MusicIntensity, AudioBufferSourceNode>();
  private manifestLoaded = false;

  private muted = false;
  private radioEnabled = true;
  private masterVolume = 0.85;
  private musicVolume = 0.75;
  private sfxVolume = 0.9;
  private radioVolume = 0.8;
  private stationId = 'radio_marina';
  private musicIntensity: MusicIntensity = 'calm';
  private activeDistrict: DistrictId = 'marina';
  private listenerX = 0;
  private listenerY = 0;

  private stepTimer: number | null = null;
  private stepIdx = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.56 * this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value =
        this.radioEnabled && this.stationId !== 'off'
          ? 0.28 * this.musicVolume * this.radioVolume
          : 0;
      this.musicGain.connect(this.masterGain);

      const initialLayers = ADAPTIVE_LAYER_GAINS[this.musicIntensity];
      this.layerCalmGain = this.ctx.createGain();
      this.layerCalmGain.gain.value = initialLayers.calm;
      this.layerCalmGain.connect(this.musicGain);

      this.layerTensionGain = this.ctx.createGain();
      this.layerTensionGain.gain.value = initialLayers.tension;
      this.layerTensionGain.connect(this.musicGain);

      this.layerChaseGain = this.ctx.createGain();
      this.layerChaseGain.gain.value = initialLayers.chase;
      this.layerChaseGain.connect(this.musicGain);

      this.startRainBed();
      this.startDistrictAmbienceBed();
      this.startRadioSequencer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /**
   * Attempts to preload optional .ogg audio files from a manifest.
   * When called with no explicit manifest, checks `./audio/manifest.json` first so
   * procedural-audio builds emit zero 404 console spam.
   */
  public async loadAudioManifest(
    manifest?: Partial<Record<AudioCueId, string>>,
    fetcher: typeof fetch = fetch
  ): Promise<number> {
    if (this.manifestLoaded) return this.oggBuffers.size;
    this.manifestLoaded = true;

    let resolvedManifest = manifest;
    if (!resolvedManifest) {
      try {
        const res = await fetcher('./audio/manifest.json');
        if (!res.ok) return 0;
        const parsed = (await res.json()) as {
          available?: boolean;
          cues?: Partial<Record<AudioCueId, string>>;
        };
        if (!parsed || parsed.available !== true || !parsed.cues) {
          return 0;
        }
        resolvedManifest = parsed.cues;
      } catch {
        return 0;
      }
    }

    const entries = Object.entries(resolvedManifest) as Array<[AudioCueId, string]>;
    let loadedCount = 0;

    await Promise.all(
      entries.map(async ([cueId, url]) => {
        const ok = await this.preloadOggCue(cueId, url, fetcher);
        if (ok) loadedCount++;
      })
    );

    if (loadedCount > 0 && this.ctx) {
      this.syncOggMusicStems();
      this.applyDistrictAmbience();
    }
    return loadedCount;
  }

  public async preloadOggCue(
    cueId: AudioCueId,
    url: string,
    fetcher: typeof fetch = fetch
  ): Promise<boolean> {
    if (!this.ctx) return false;
    try {
      const res = await fetcher(url);
      if (!res.ok) return false;
      const contentType = res.headers?.get?.('content-type') ?? '';
      if (contentType && contentType.includes('text/html')) return false;
      const arrayBuf = await res.arrayBuffer();
      if (!arrayBuf || arrayBuf.byteLength === 0) return false;
      const decoded = await this.ctx.decodeAudioData(arrayBuf.slice(0));
      this.oggBuffers.set(cueId, decoded);
      return true;
    } catch {
      return false;
    }
  }

  /** Directly register a decoded AudioBuffer (useful for asset packs & unit tests). */
  public registerBuffer(cueId: AudioCueId, buffer: AudioBuffer): void {
    this.oggBuffers.set(cueId, buffer);
    if (this.ctx && (cueId === 'music_calm' || cueId === 'music_tension' || cueId === 'music_chase')) {
      this.syncOggMusicStems();
    }
  }

  public hasLoadedBuffer(cueId: AudioCueId): boolean {
    return this.oggBuffers.has(cueId);
  }

  public setListenerPosition(x: number, y: number): void {
    this.listenerX = x;
    this.listenerY = y;
  }

  public getListenerPosition(): AudioPosition {
    return { x: this.listenerX, y: this.listenerY };
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolumes();
  }

  public setVolumes(vols: Partial<AudioVolumes>): void {
    if (typeof vols.master === 'number' && Number.isFinite(vols.master)) {
      this.masterVolume = Math.max(0, Math.min(1, vols.master));
    }
    if (typeof vols.music === 'number' && Number.isFinite(vols.music)) {
      this.musicVolume = Math.max(0, Math.min(1, vols.music));
    }
    if (typeof vols.sfx === 'number' && Number.isFinite(vols.sfx)) {
      this.sfxVolume = Math.max(0, Math.min(1, vols.sfx));
    }
    if (typeof vols.radio === 'number' && Number.isFinite(vols.radio)) {
      this.radioVolume = Math.max(0, Math.min(1, vols.radio));
    }
    this.applyVolumes();
  }

  public getVolumes(): AudioVolumes {
    return {
      master: this.masterVolume,
      music: this.musicVolume,
      sfx: this.sfxVolume,
      radio: this.radioVolume,
    };
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.56 * this.masterVolume, now, 0.04);
    }
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.04);
    }
    this.updateRadioVolume();
  }

  public setRadioEnabled(enabled: boolean): void {
    this.radioEnabled = enabled;
    this.updateRadioVolume();
  }

  public setMusicIntensity(intensity: MusicIntensity): void {
    if (this.musicIntensity === intensity) return;
    this.musicIntensity = intensity;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const targets = ADAPTIVE_LAYER_GAINS[intensity];
    this.layerCalmGain?.gain.setTargetAtTime(targets.calm, now, 0.45);
    this.layerTensionGain?.gain.setTargetAtTime(targets.tension, now, 0.38);
    this.layerChaseGain?.gain.setTargetAtTime(targets.chase, now, 0.32);
  }

  public getMusicIntensity(): MusicIntensity {
    return this.musicIntensity;
  }

  public setDistrictAmbience(district: DistrictId): void {
    if (this.activeDistrict === district) return;
    this.activeDistrict = district;
    this.applyDistrictAmbience();
  }

  public getActiveDistrict(): DistrictId {
    return this.activeDistrict;
  }

  public setWeatherAudio(gain: number, filterHz: number): void {
    if (!this.ctx || !this.rainGain || !this.rainFilter) return;
    this.rainGain.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.4);
    this.rainFilter.frequency.setTargetAtTime(filterHz, this.ctx.currentTime, 0.4);
  }

  public setStation(stationId: string): void {
    this.stationId = stationId;
    this.stepIdx = 0;
    this.updateRadioVolume();
    this.playRadioClick();
  }

  private updateRadioVolume(): void {
    if (!this.musicGain || !this.ctx) return;
    const target =
      this.radioEnabled && this.stationId !== 'off'
        ? 0.28 * this.musicVolume * this.radioVolume
        : 0;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  private syncOggMusicStems(): void {
    if (!this.ctx) return;
    const pairs: Array<[MusicIntensity, AudioCueId, GainNode | null]> = [
      ['calm', 'music_calm', this.layerCalmGain],
      ['tension', 'music_tension', this.layerTensionGain],
      ['chase', 'music_chase', this.layerChaseGain],
    ];
    for (const [layer, cueId, targetGain] of pairs) {
      const buf = this.oggBuffers.get(cueId);
      if (!buf || !targetGain || this.musicStemSources.has(layer)) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(targetGain);
      src.start();
      this.musicStemSources.set(layer, src);
    }
  }

  private startRainBed(): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = this.rng.next() * 2 - 1;
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 1.8;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.6;
    this.rainFilter = filter;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.07;

    src.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(this.sfxGain ?? this.masterGain);
    src.start();
    this.rainSource = src;
  }

  private startDistrictAmbienceBed(): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let smooth = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = this.rng.next() * 2 - 1;
      smooth = smooth * 0.96 + white * 0.04;
      data[i] = smooth * 2.4;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    this.ambFilter = filter;

    this.ambGain = this.ctx.createGain();
    src.connect(filter);
    filter.connect(this.ambGain);
    this.ambGain.connect(this.sfxGain ?? this.masterGain);
    src.start();
    this.ambSource = src;

    // Subtle tonal drone (harbour foghorn hum / Film Street neon buzz)
    const droneOsc = this.ctx.createOscillator();
    droneOsc.type = 'sine';
    const droneGain = this.ctx.createGain();
    droneOsc.connect(droneGain);
    droneGain.connect(this.sfxGain ?? this.masterGain);
    droneOsc.start();
    this.ambDroneOsc = droneOsc;
    this.ambDroneGain = droneGain;

    this.applyDistrictAmbience();
  }

  private applyDistrictAmbience(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const cueId = `amb_${this.activeDistrict}` as AudioCueId;
    const oggAmb = this.oggBuffers.get(cueId);

    if (this.activeAmbOggSource) {
      try {
        this.activeAmbOggSource.stop();
      } catch {
        // ignore
      }
      this.activeAmbOggSource = null;
    }

    if (oggAmb && this.ambGain) {
      const src = this.ctx.createBufferSource();
      src.buffer = oggAmb;
      src.loop = true;
      src.connect(this.masterGain);
      src.start();
      this.activeAmbOggSource = src;
      this.ambGain.gain.setTargetAtTime(0, now, 0.35);
      this.ambDroneGain?.gain.setTargetAtTime(0, now, 0.35);
      return;
    }

    const profile = DISTRICT_AMBIENCE_PROFILE[this.activeDistrict];
    this.ambFilter?.frequency.setTargetAtTime(profile.filterHz, now, 0.65);
    this.ambFilter?.Q.setTargetAtTime(profile.q, now, 0.65);
    this.ambGain?.gain.setTargetAtTime(profile.gain, now, 0.65);
    this.ambDroneOsc?.frequency.setTargetAtTime(profile.droneHz, now, 0.65);
    this.ambDroneGain?.gain.setTargetAtTime(profile.droneGain, now, 0.65);
  }

  private startRadioSequencer(): void {
    if (this.stepTimer !== null) window.clearInterval(this.stepTimer);
    this.stepTimer = window.setInterval(() => {
      if (
        !this.ctx ||
        !this.musicGain ||
        this.muted ||
        !this.radioEnabled ||
        this.stationId === 'off'
      ) {
        return;
      }
      if (this.ctx.state !== 'running') return;
      this.playRadioStep(this.stepIdx++);
    }, 220);
  }

  private playRadioStep(step: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    // Layer 1: Calm (FM Radio melodic bed — skipped if music_calm.ogg is playing)
    if (this.layerCalmGain && !this.musicStemSources.has('calm')) {
      if (this.stationId === 'radio_marina') {
        const bassNotes = [130.81, 130.81, 155.56, 174.61, 196.0, 174.61, 155.56, 116.54];
        const leadNotes = [
          523.25, 0, 622.25, 587.33, 523.25, 466.16, 392.0, 0, 523.25, 622.25, 698.46, 0,
          622.25, 523.25, 466.16, 392.0,
        ];
        const bFreq = bassNotes[Math.floor(step / 2) % bassNotes.length];
        if (step % 2 === 0) {
          this.synthNote(bFreq, 'triangle', 0.24, 0.25, now, 520, this.layerCalmGain);
        }
        const lFreq = leadNotes[step % leadNotes.length];
        if (lFreq > 0) {
          this.synthNote(lFreq, 'sine', 0.16, 0.18, now, 1800, this.layerCalmGain);
        }
      } else if (this.stationId === 'anna_salai_fm') {
        const bass = [146.83, 293.66, 146.83, 293.66, 174.61, 349.23, 196.0, 392.0];
        const lead = [587.33, 659.25, 783.99, 659.25, 880.0, 0, 783.99, 659.25];
        this.synthNote(bass[step % bass.length], 'sawtooth', 0.15, 0.16, now, 700, this.layerCalmGain);
        if (step % 2 === 1) {
          const lf = lead[Math.floor(step / 2) % lead.length];
          if (lf > 0) this.synthNote(lf, 'square', 0.09, 0.13, now, 1900, this.layerCalmGain);
        }
      } else if (this.stationId === 'harbour_bass') {
        const bass = [98.0, 0, 98.0, 116.54, 130.81, 0, 116.54, 87.31];
        const bf = bass[step % bass.length];
        if (bf > 0) {
          this.synthNote(bf, 'sawtooth', 0.22, 0.22, now, 360, this.layerCalmGain);
        }
        if (step % 4 === 0) {
          this.synthNote(55, 'sine', 0.25, 0.28, now, 200, this.layerCalmGain);
        }
      }
    }

    // Layer 2: Tension (pulsing sub-bass + ominous offbeat arp)
    if (
      this.layerTensionGain &&
      !this.musicStemSources.has('tension') &&
      this.musicIntensity !== 'calm'
    ) {
      const tensionSub = [65.41, 65.41, 77.78, 73.42];
      const tensionArp = [261.63, 311.13, 392.0, 311.13, 293.66, 349.23, 415.3, 349.23];
      if (step % 2 === 0) {
        this.synthNote(
          tensionSub[Math.floor(step / 4) % tensionSub.length],
          'triangle',
          0.22,
          0.18,
          now,
          280,
          this.layerTensionGain
        );
      }
      if (step % 2 === 1) {
        this.synthNote(
          tensionArp[step % tensionArp.length],
          'sawtooth',
          0.08,
          0.12,
          now,
          960,
          this.layerTensionGain
        );
      }
    }

    // Layer 3: Chase (high-energy driving bass + rhythmic pulse)
    if (
      this.layerChaseGain &&
      !this.musicStemSources.has('chase') &&
      this.musicIntensity === 'chase'
    ) {
      const chaseBass = [130.81, 130.81, 155.56, 130.81, 174.61, 155.56, 196.0, 155.56];
      this.synthNote(
        chaseBass[step % chaseBass.length],
        'sawtooth',
        0.19,
        0.13,
        now,
        1250,
        this.layerChaseGain
      );
      if (step % 2 === 0) {
        this.synthNote(52, 'sine', 0.28, 0.11, now, 180, this.layerChaseGain);
      }
    }
  }

  private synthNote(
    freq: number,
    type: OscillatorType,
    vol: number,
    dur: number,
    startTime: number,
    cutoff: number,
    destination: GainNode
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.exponentialRampToValueAtTime(vol, startTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private createSpatialOut(pos?: AudioPosition, maxRange = 940): { node: AudioNode; gainScale: number } | null {
    const destBus = this.sfxGain ?? this.masterGain;
    if (!this.ctx || !destBus) return null;
    if (!pos) return { node: destBus, gainScale: 1 };
    const mix = computeSpatialMix(pos.x, pos.y, this.listenerX, this.listenerY, maxRange);
    if (mix.gain <= 0.01) return null;

    const spatialGain = this.ctx.createGain();
    spatialGain.gain.value = mix.gain;

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = mix.pan;
      spatialGain.connect(panner);
      panner.connect(destBus);
    } else {
      spatialGain.connect(destBus);
    }
    return { node: spatialGain, gainScale: mix.gain };
  }

  private playOggBuffer(cueId: AudioCueId, vol = 0.7, pos?: AudioPosition): boolean {
    if (!this.ctx || !this.masterGain || this.muted) return false;
    const buf = this.oggBuffers.get(cueId);
    if (!buf) return false;
    const out = this.createSpatialOut(pos);
    if (!out) return true; // out of audible range
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(gain);
    gain.connect(out.node);
    src.start(this.ctx.currentTime);
    return true;
  }

  private playRadioClick(): void {
    this.tone(920, 440, 'square', 0.06, 0.08);
  }

  public playMelee(heavy: boolean, pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_melee', heavy ? 0.7 : 0.55, pos)) return;
    this.tone(heavy ? 180 : 220, 62, 'triangle', heavy ? 0.16 : 0.11, 0.24, pos);
  }

  public playGunshot(isSmg: boolean, pos?: AudioPosition): void {
    if (this.playOggBuffer(isSmg ? 'sfx_smg' : 'sfx_gunshot', isSmg ? 0.62 : 0.76, pos)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.createSpatialOut(pos);
    if (!out) return;
    const now = this.ctx.currentTime;
    const dur = isSmg ? 0.08 : 0.14;
    const buf = this.ctx.createBuffer(
      1,
      Math.floor(this.ctx.sampleRate * dur),
      this.ctx.sampleRate
    );
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (this.rng.next() * 2 - 1) * Math.exp(-i / (data.length * 0.25));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isSmg ? 1500 : 950;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isSmg ? 0.28 : 0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out.node);
    src.start(now);

    this.tone(isSmg ? 240 : 185, 55, 'sawtooth', 0.08, 0.2, pos);
  }

  public playHit(pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_hit', 0.6, pos)) return;
    this.tone(160, 48, 'sawtooth', 0.11, 0.26, pos);
  }

  public playCrash(intensity = 1, pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_crash', Math.min(0.85, 0.45 + intensity * 0.3), pos)) return;
    const v = Math.min(0.45, 0.18 + intensity * 0.2);
    this.tone(115, 32, 'sawtooth', 0.22, v, pos);
  }

  public playHorn(pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_horn', 0.55, pos)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.createSpatialOut(pos, 860);
    if (!out) return;
    const now = this.ctx.currentTime;
    this.toneAt(420, 420, 'sawtooth', 0.14, 0.15, now, out.node);
    this.toneAt(530, 530, 'sawtooth', 0.14, 0.12, now, out.node);
    this.toneAt(420, 420, 'sawtooth', 0.16, 0.15, now + 0.18, out.node);
    this.toneAt(530, 530, 'sawtooth', 0.16, 0.12, now + 0.18, out.node);
  }

  public playTrainHorn(pos?: AudioPosition): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.createSpatialOut(pos, 1450);
    if (!out) return;
    const now = this.ctx.currentTime;
    // Authentic dual-tone Indian Railways EMU / WDM-2 air-horn blast
    this.toneAt(277.18, 274.0, 'sawtooth', 0.42, 0.16, now, out.node);
    this.toneAt(349.23, 346.0, 'sawtooth', 0.42, 0.14, now, out.node);
    this.toneAt(554.37, 550.0, 'triangle', 0.42, 0.08, now, out.node);
    this.toneAt(277.18, 274.0, 'sawtooth', 0.55, 0.17, now + 0.52, out.node);
    this.toneAt(349.23, 346.0, 'sawtooth', 0.55, 0.15, now + 0.52, out.node);
  }

  public playSirenChirp(pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_siren', 0.5, pos)) return;
    this.tone(620, 1080, 'sine', 0.22, 0.11, pos);
  }

  public playPickup(): void {
    if (this.playOggBuffer('sfx_pickup', 0.65)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneAt(587.33, 587.33, 'triangle', 0.09, 0.2, now);
    this.toneAt(880, 880, 'triangle', 0.14, 0.22, now + 0.08);
  }

  public playStuntWhoosh(): void {
    if (this.playOggBuffer('sfx_stunt', 0.65)) return;
    this.tone(240, 720, 'sine', 0.45, 0.18);
  }

  public playTypeTick(): void {
    this.tone(720 + this.rng.next() * 120, 680, 'square', 0.025, 0.04);
  }

  public playMissionPassed(): void {
    if (this.playOggBuffer('sfx_mission_passed', 0.75)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      this.toneAt(n, n, 'triangle', 0.28, 0.22, now + idx * 0.11);
    });
  }

  public playWastedSting(): void {
    if (this.playOggBuffer('sfx_wasted', 0.75)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneAt(220, 110, 'sawtooth', 0.7, 0.24, now);
    this.toneAt(164.81, 82.41, 'triangle', 0.85, 0.26, now + 0.05);
  }

  public playExplosion(pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_explosion', 0.85, pos)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.createSpatialOut(pos, 1200);
    if (!out) return;
    const now = this.ctx.currentTime;
    const dur = 0.55;
    const buf = this.ctx.createBuffer(
      1,
      Math.floor(this.ctx.sampleRate * dur),
      this.ctx.sampleRate
    );
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (this.rng.next() * 2 - 1) * Math.exp(-i / (data.length * 0.35));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out.node);
    src.start(now);
    this.tone(95, 24, 'sine', 0.45, 0.4, pos);
  }

  /**
   * Stage 4: Procedural Bay of Bengal monsoon thunder rumble triggered after physical
   * flash-to-bang delay (d / 343 m/s). Deterministic via AudioManager's SeededRng.
   */
  public playThunder(intensity = 0.75): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const clamped = Math.max(0.15, Math.min(1.0, intensity));
    const now = this.ctx.currentTime;
    const dur = 1.9 + clamped * 1.1;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const crack = t < 0.08 ? Math.sin((t / 0.08) * Math.PI) * 1.15 : 0;
      const rumble = Math.exp(-t * 2.2) * (0.65 + 0.35 * Math.sin(t * 28));
      data[i] = (this.rng.next() * 2 - 1) * (crack + rumble);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240 + clamped * 220, now);
    filter.frequency.exponentialRampToValueAtTime(75, now + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28 * clamped * this.sfxVolume, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  private tone(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    dur: number,
    vol: number,
    pos?: AudioPosition
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.createSpatialOut(pos);
    if (!out) return;
    this.toneAt(startFreq, endFreq, type, dur, vol, this.ctx.currentTime, out.node);
  }

  private toneAt(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    dur: number,
    vol: number,
    startTime: number,
    dest?: AudioNode
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + dur);
    }
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(gain);
    gain.connect(dest ?? this.sfxGain ?? this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  public dispose(): void {
    if (this.stepTimer !== null) window.clearInterval(this.stepTimer);
    for (const src of this.musicStemSources.values()) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    this.musicStemSources.clear();
    for (const src of [this.rainSource, this.ambSource, this.activeAmbOggSource, this.ambDroneOsc]) {
      if (!src) continue;
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
