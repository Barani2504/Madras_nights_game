import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';
import {
  AIRCRAFT_CHEAT_CODES,
  AIRCRAFT_GLB_IDS,
  CheatCodeBuffer,
  bindAircraftGlbRotors,
  buildAeroplaneMesh,
  buildHelicopterMesh,
  stepAircraftPhysics,
  type AircraftFlightState,
} from '../world/chennaiAircraft';

describe('Chennai Aircraft & GTA-Style Cheat Codes', () => {
  it('matches all 6 short conflict-free GTA-style aircraft cheat codes case-insensitively with prefix noise and resets after match', () => {
    expect(AIRCRAFT_CHEAT_CODES.map((c) => c.code)).toEqual([
      'BUZZ',
      'ZING',
      'LYNX',
      'ZULU',
      'BLITZ',
      'VULT',
    ]);
    // Guarantee zero overlap with bound gameplay/UI hotkeys (W,A,S,D,F,C,Q,R,H,M,O,E)
    const forbidden = new Set(['W', 'A', 'S', 'D', 'F', 'C', 'Q', 'R', 'H', 'M', 'O', 'E']);
    const buf = new CheatCodeBuffer();
    for (const entry of AIRCRAFT_CHEAT_CODES) {
      expect(entry.code.length).toBeGreaterThanOrEqual(4);
      expect(entry.code.length).toBeLessThanOrEqual(6);
      for (const ch of entry.code) {
        expect(forbidden.has(ch)).toBe(false);
      }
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

  it('ships optimized veh_attack_heli & veh_aeroplane GLBs, binds rotor nodes, and spools helicopter rotorRpm realistically', () => {
    const heliPath = path.join(process.cwd(), 'public', 'models', 'custom', `${AIRCRAFT_GLB_IDS.helicopter}_lod0.glb`);
    const aeroPath = path.join(process.cwd(), 'public', 'models', 'custom', `${AIRCRAFT_GLB_IDS.aeroplane}_lod0.glb`);
    expect(fs.existsSync(heliPath)).toBe(true);
    expect(fs.existsSync(aeroPath)).toBe(true);
    expect(fs.statSync(heliPath).size).toBeLessThan(4_500_000);
    expect(fs.statSync(aeroPath).size).toBeLessThan(3_000_000);

    // Inspect the real compiled veh_attack_heli_lod0.glb for baked rotor & tail-rotor pivots
    const heliBuf = fs.readFileSync(heliPath);
    const jLen = heliBuf.readUInt32LE(12);
    const heliJson = JSON.parse(heliBuf.subarray(20, 20 + jLen).toString('utf8'));
    const nodeNames = (heliJson.nodes as Array<{ name: string; mesh?: number }>).map((n) => n.name);
    expect(nodeNames).toContain('veh_attack_heli_body');
    expect(nodeNames).toContain('main_rotor_pivot');
    expect(nodeNames).toContain('tail_rotor_pivot');
    const mainNode = heliJson.nodes.find((n: { name: string }) => n.name === 'main_rotor_pivot');
    const mainPosAcc = heliJson.accessors[heliJson.meshes[mainNode.mesh].primitives[0].attributes.POSITION];
    const mainSpanX = mainPosAcc.max[0] - mainPosAcc.min[0];
    expect(mainSpanX).toBeGreaterThan(12); // full 16.75m rotor blade assembly spins together!

    // Verify bindAircraftGlbRotors prioritizes baked pivot nodes
    const mockRoot = new THREE.Group();
    const mr = new THREE.Object3D();
    mr.name = 'rotorbladehub_low';
    const tr = new THREE.Object3D();
    tr.name = 'tailrotorblades_low';
    const sp = new THREE.Object3D();
    sp.name = 'engine_spinner';
    mockRoot.add(mr, tr, sp);
    const bound = bindAircraftGlbRotors(mockRoot);
    expect(bound.mainRotor).toBe(mr);
    expect(bound.tailRotor).toBe(tr);
    expect(bound.propeller).toBe(sp);

    // Realistic helicopter spool-up from cold idle (rotorRpm = 0)
    const coldHeli: AircraftFlightState = {
      kind: 'helicopter',
      x: 0,
      y: 0.62,
      z: 0,
      yaw: 0,
      speed: 0,
      vy: 0,
      pitch: 0,
      roll: 0,
      rotorRpm: 0,
    };
    for (let i = 0; i < 20; i++) {
      stepAircraftPhysics(coldHeli, {
        forward: false,
        backward: false,
        left: false,
        right: false,
        climb: true,
        descend: false,
        groundY: 0.62,
        dt: 0.05,
      });
    }
    expect(coldHeli.rotorRpm).toBeGreaterThan(0.75);
    expect(coldHeli.y).toBeGreaterThan(2.0);
  });
});
