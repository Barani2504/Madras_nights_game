import { describe, expect, it } from 'vitest';
import {
  AIRCRAFT_CHEAT_CODES,
  CheatCodeBuffer,
  buildAeroplaneMesh,
  buildHelicopterMesh,
  stepAircraftPhysics,
  type AircraftFlightState,
} from '../world/chennaiAircraft';

describe('Chennai Aircraft & GTA-Style Cheat Codes', () => {
  it('matches all 6 short GTA-style aircraft cheat codes case-insensitively with prefix noise and resets after match', () => {
    expect(AIRCRAFT_CHEAT_CODES.map((c) => c.code)).toEqual([
      'BUZZ',
      'CHOP',
      'GARUDA',
      'JETX',
      'KITE',
      'VIMA',
    ]);
    const buf = new CheatCodeBuffer();
    for (const entry of AIRCRAFT_CHEAT_CODES) {
      expect(entry.code.length).toBeGreaterThanOrEqual(4);
      expect(entry.code.length).toBeLessThanOrEqual(6);
      buf.reset();
      // Feed arbitrary gameplay WASD noise before the code
      for (const noise of 'wsad123 ') {
        buf.pushKey(noise);
      }
      let matched = null;
      for (let i = 0; i < entry.code.length; i++) {
        const ch = i % 2 === 0 ? entry.code[i].toLowerCase() : entry.code[i];
        matched = buf.pushKey(ch);
      }
      expect(matched).not.toBeNull();
      expect(matched?.kind).toBe(entry.kind);
      expect(matched?.code).toBe(entry.code);
      // After matching, buffer must reset so repeating the last character does not re-trigger
      expect(buf.pushKey(entry.code[entry.code.length - 1])).toBeNull();
    }
  });

  it('builds multi-part 3D helicopter and aeroplane groups with rotors, propeller, and strobe', () => {
    const heli = buildHelicopterMesh(0x0ea5e9);
    expect(heli.group.children.length).toBeGreaterThanOrEqual(8);
    expect(heli.mainRotor).toBeDefined();
    expect(heli.tailRotor).toBeDefined();
    expect(heli.propeller).toBeUndefined();
    expect(heli.strobeMat).toBeDefined();

    const plane = buildAeroplaneMesh(0xf59e0b);
    expect(plane.group.children.length).toBeGreaterThanOrEqual(8);
    expect(plane.propeller).toBeDefined();
    expect(plane.mainRotor).toBeUndefined();
    expect(plane.strobeMat).toBeDefined();
  });

  it('steps helicopter physics: climb, descend, ground floor clamp, forward flight & pitch/roll', () => {
    const state: AircraftFlightState = {
      kind: 'helicopter',
      x: 0,
      y: 3.1,
      z: 0,
      yaw: 0,
      speed: 0,
      vy: 0,
      pitch: 0,
      roll: 0,
    };

    // Descend on ground must clamp safely at groundY
    for (let i = 0; i < 20; i++) {
      stepAircraftPhysics(state, {
        forward: false,
        backward: false,
        left: false,
        right: false,
        climb: false,
        descend: true,
        groundY: 3.1,
        dt: 0.05,
      });
    }
    expect(state.y).toBeGreaterThanOrEqual(3.1);
    expect(state.vy).toBe(0);

    // Climb + forward + bank left
    for (let i = 0; i < 30; i++) {
      stepAircraftPhysics(state, {
        forward: true,
        backward: false,
        left: true,
        right: false,
        climb: true,
        descend: false,
        groundY: 3.1,
        dt: 0.05,
      });
    }
    expect(state.y).toBeGreaterThan(20);
    expect(state.speed).toBeGreaterThan(30);
    expect(state.yaw).toBeGreaterThan(0.5);
    expect(state.pitch).toBeGreaterThan(0);
    expect(state.roll).toBeLessThan(0);
    expect(Math.hypot(state.x, state.z)).toBeGreaterThan(20);
  });

  it('steps aeroplane physics: stays grounded below 38 wu/s, auto-takes off above 38 wu/s, and banks on turns', () => {
    const state: AircraftFlightState = {
      kind: 'aeroplane',
      x: 0,
      y: 3.1,
      z: 0,
      yaw: 0,
      speed: 0,
      vy: 0,
      pitch: 0,
      roll: 0,
    };

    // Short throttle roll stays below 38 wu/s -> remains grounded
    for (let i = 0; i < 6; i++) {
      stepAircraftPhysics(state, {
        forward: true,
        backward: false,
        left: false,
        right: false,
        climb: false,
        descend: false,
        groundY: 3.1,
        dt: 0.05,
      });
    }
    expect(state.speed).toBeLessThan(38);
    expect(state.y).toBeCloseTo(3.1, 2);

    // Continued throttle past 38 wu/s -> accelerates past 75 wu/s and auto-takes off while banking right
    for (let i = 0; i < 40; i++) {
      stepAircraftPhysics(state, {
        forward: true,
        backward: false,
        left: false,
        right: true,
        climb: false,
        descend: false,
        groundY: 3.1,
        dt: 0.05,
      });
    }
    expect(state.speed).toBeGreaterThan(75);
    expect(state.y).toBeGreaterThan(4.0);
    expect(state.yaw).toBeLessThan(-0.3);
    expect(state.roll).toBeGreaterThan(0);
  });
});
