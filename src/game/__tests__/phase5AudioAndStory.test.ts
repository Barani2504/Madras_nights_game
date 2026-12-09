import { describe, expect, it } from 'vitest';
import {
  ADAPTIVE_LAYER_GAINS,
  computeSpatialMix,
  DEFAULT_OGG_MANIFEST,
  MarinaAudio,
} from '../audio';
import {
  getDistrictLabel,
  getMissingLocaleKeys,
  getTextSpeedConfig,
  STRINGS_EN,
  t,
} from '../i18n';
import { MAIN_MISSIONS } from '../missions';
import { DEFAULT_SETTINGS, loadSettings } from '../save';
import { CameraState, NpcEntity } from '../simTypes';
import { CutsceneDirector } from '../systems/cutsceneDirector';
import { LandmarkMarker } from '../types';
import { LANDMARKS } from '../worldData';

const TEST_LANDMARKS: Record<string, LandmarkMarker> = {
  prison_gate: { id: 'prison_gate', name: 'Central Prison', district: 'harbour_row', x: 500, y: 1200 },
  gears_garage: { id: 'gears_garage', name: 'Gears Garage', district: 'harbour_row', x: 900, y: 1400 },
};

describe('Phase 5 — Audio Engine (OGG fallback, Adaptive Layers, Ambience, Spatial SFX)', () => {
  it('computes stereo pan and distance attenuation accurately', () => {
    const center = computeSpatialMix(100, 100, 100, 100, 900);
    expect(center.pan).toBe(0);
    expect(center.gain).toBeCloseTo(1, 5);

    const farRight = computeSpatialMix(600, 100, 100, 100, 900);
    expect(farRight.pan).toBeGreaterThan(0.9);
    expect(farRight.gain).toBeGreaterThan(0);
    expect(farRight.gain).toBeLessThan(0.5);

    const left = computeSpatialMix(-200, 100, 100, 100, 900);
    expect(left.pan).toBeLessThan(-0.5);
    expect(left.gain).toBeGreaterThan(0);

    const outOfRange = computeSpatialMix(1500, 100, 100, 100, 900);
    expect(outOfRange.gain).toBe(0);
  });

  it('tracks adaptive music intensity layers, district ambience, listener position, and OGG manifest fallback', async () => {
    const audio = new MarinaAudio();
    expect(audio.getMusicIntensity()).toBe('calm');
    audio.setMusicIntensity('tension');
    expect(audio.getMusicIntensity()).toBe('tension');
    audio.setMusicIntensity('chase');
    expect(audio.getMusicIntensity()).toBe('chase');

    expect(ADAPTIVE_LAYER_GAINS.calm.chase).toBe(0);
    expect(ADAPTIVE_LAYER_GAINS.tension.tension).toBeGreaterThan(0);
    expect(ADAPTIVE_LAYER_GAINS.chase.chase).toBe(1);

    audio.setDistrictAmbience('film_street');
    expect(audio.getActiveDistrict()).toBe('film_street');
    audio.setDistrictAmbience('marina_hills');
    expect(audio.getActiveDistrict()).toBe('marina_hills');

    audio.setListenerPosition(1234, 567);
    expect(audio.getListenerPosition()).toEqual({ x: 1234, y: 567 });

    // Missing .ogg files fail gracefully with 0 loaded buffers (procedural synth fallback stays active)
    const mock404Fetch = (async () =>
      ({ ok: false, status: 404, headers: new Headers() } as Response)) as typeof fetch;
    const loaded = await audio.loadAudioManifest(DEFAULT_OGG_MANIFEST, mock404Fetch);
    expect(loaded).toBe(0);
    expect(audio.hasLoadedBuffer('sfx_gunshot')).toBe(false);

    // Registering a decoded buffer marks cue as OGG-backed
    const fakeBuffer = {} as AudioBuffer;
    audio.registerBuffer('sfx_gunshot', fakeBuffer);
    expect(audio.hasLoadedBuffer('sfx_gunshot')).toBe(true);

    audio.dispose();
  });
});

describe('Phase 5 — Cutscene Director & Mission Choreography', () => {
  it('pans camera smoothly, triggers screen shake, walks scripted NPCs, and cleans up on end/skip', () => {
    const director = new CutsceneDirector(TEST_LANDMARKS);
    const cam: CameraState = { x: 400, y: 1150, prevX: 400, prevY: 1150, shake: 0, demoTime: 0 };
    const npcs: NpcEntity[] = [];

    director.startScene(
      'prison_gate',
      {
        speaker: 'guard',
        speakerName: 'PRISON GUARD',
        expression: 'neutral',
        text: 'Sign here.',
        cameraTarget: 'prison_gate',
        cameraOffset: { x: 50, y: 0 },
        screenShake: 10,
        transition: 'fade',
        actorMoves: [
          {
            actorId: 'kai_cs',
            name: 'Kai',
            role: 'ally',
            fromOffset: { x: -60, y: 0 },
            toOffset: { x: 40, y: 0 },
            speed: 100,
          },
        ],
      },
      cam,
      npcs
    );

    expect(director.active).toBe(true);
    expect(cam.shake).toBeGreaterThanOrEqual(10);
    expect(director.getActiveActorIds()).toContain('kai_cs');
    expect(npcs.length).toBe(1);
    const startX = npcs[0].x;

    // Step 1.2s of cutscene animation
    for (let i = 0; i < 24; i++) {
      director.update(0.05, cam, npcs);
    }

    // Camera moved toward targetCamX (550), shake decayed, actor walked right toward 540
    expect(cam.x).toBeGreaterThan(510);
    expect(cam.shake).toBe(0);
    expect(npcs[0].x).toBeGreaterThan(startX + 80);

    // Advancing beat to a new landmark redirects camera pan
    director.applyBeat(
      {
        speaker: 'gears',
        speakerName: 'GEARS',
        expression: 'warm',
        text: 'Back to the garage.',
        cameraTarget: 'gears_garage',
      },
      cam,
      npcs
    );
    expect(director.targetCamX).toBe(900);
    expect(director.targetCamY).toBe(1400);

    // Skipping or ending cutscene cleans up all scripted actors
    director.endScene(npcs);
    expect(director.active).toBe(false);
    expect(npcs.length).toBe(0);
    expect(director.getActiveActorIds().length).toBe(0);
  });

  it('references valid landmarks in all choreographed story cutscenes', () => {
    let choreographedLines = 0;
    for (const mission of MAIN_MISSIONS) {
      const allLines = [...mission.introCutscene, ...(mission.outroCutscene ?? [])];
      for (const line of allLines) {
        if (line.cameraTarget) {
          expect(LANDMARKS[line.cameraTarget]).toBeDefined();
          choreographedLines++;
        }
      }
    }
    expect(choreographedLines).toBeGreaterThanOrEqual(10);
  });
});

describe('Phase 5 — Subtitles, Text Speed & i18n String Tables', () => {
  it('supports text-speed presets and validates persisted subtitle/locale settings', () => {
    const slow = getTextSpeedConfig('slow');
    const normal = getTextSpeedConfig('normal');
    const fast = getTextSpeedConfig('fast');
    const instant = getTextSpeedConfig('instant');

    expect(slow.intervalMs).toBeGreaterThan(normal.intervalMs);
    expect(normal.intervalMs).toBeGreaterThan(fast.intervalMs);
    expect(instant.instant).toBe(true);

    const mockStorage = {
      getItem: () =>
        JSON.stringify({
          locale: 'ta',
          subtitlesEnabled: false,
          subtitleSize: 'large',
          textSpeed: 'fast',
        }),
    };
    const loaded = loadSettings(mockStorage);
    expect(loaded.locale).toBe('ta');
    expect(loaded.subtitlesEnabled).toBe(false);
    expect(loaded.subtitleSize).toBe('large');
    expect(loaded.textSpeed).toBe('fast');

    // Invalid locale falls back cleanly to default ('en')
    const badStorage = { getItem: () => JSON.stringify({ locale: 'xx', textSpeed: 'warp' }) };
    const fallback = loadSettings(badStorage);
    expect(fallback.locale).toBe(DEFAULT_SETTINGS.locale);
    expect(fallback.textSpeed).toBe(DEFAULT_SETTINGS.textSpeed);
  });

  it('resolves English, Tamil, and Hindi strings with parameter interpolation and clean fallback', () => {
    expect(Object.keys(STRINGS_EN).length).toBeGreaterThan(50);
    expect(getMissingLocaleKeys('en')).toEqual([]);

    expect(t('en', 'result.missionOf', { num: 14 })).toBe('MISSION 14 OF 25');
    expect(t('ta', 'result.missionPassed')).toBe('பணி வெற்றி');
    expect(t('hi', 'result.missionPassed')).toBe('मिशन सफल');

    // Untranslated key in Tamil/Hindi seamlessly falls back to English
    expect(t('ta', 'result.missionOf', { num: 5 })).toBe('MISSION 5 OF 25');
    expect(t('hi', 'result.missionOf', { num: 5 })).toBe('MISSION 5 OF 25');

    // Localized district names
    expect(getDistrictLabel('en', 'harbour_row')).toBe('Harbour Row');
    expect(getDistrictLabel('ta', 'harbour_row')).toBe('துறைமுக வீதி');
    expect(getDistrictLabel('hi', 'harbour_row')).toBe('हार्बर रो');
  });
});
