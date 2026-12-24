import * as THREE from 'three';
import {
  HUMAN_REFERENCES,
  MACRO_WU_PER_METER,
  STREET_REFERENCES,
  metersToWu,
} from '../world/units';

/**
 * scaleDebugTools.ts — Placeable 1.65 m Human Reference Figure & Metric Debug Ruler
 *
 * Allows visual proportion checks against doors (2.1 m), residential floors (3.0 m),
 * shop ground floors (3.5 m), kerbs (0.15 m), and footpaths (1.8 m) anywhere in Chennai.
 */

export interface ScaleDebugMarkerOptions {
  wuPerMeter?: number;
  humanHeightMeters?: number;
  rulerHeightMeters?: number;
}

export function createDebugScaleMarker(opts: ScaleDebugMarkerOptions = {}): THREE.Group {
  const wuPerM = opts.wuPerMeter ?? MACRO_WU_PER_METER;
  const humanH = opts.humanHeightMeters ?? HUMAN_REFERENCES.adultMaleHeightM.value;
  const rulerH = opts.rulerHeightMeters ?? 5.0;

  const group = new THREE.Group();
  group.name = 'debug_scale_marker_165cm';

  // 1. 1.65 m reference human figure (feet flush at y = 0)
  const figMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: false, transparent: true, opacity: 0.9 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const headR = humanH * 0.08 * wuPerM;
  const bodyH = humanH * 0.44 * wuPerM;
  const legH = humanH * 0.42 * wuPerM;
  const bodyW = humanH * 0.24 * wuPerM;

  const legs = new THREE.Mesh(new THREE.CylinderGeometry(bodyW * 0.34, bodyW * 0.3, legH, 8), figMat);
  legs.position.y = legH * 0.5;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(bodyW * 0.52, bodyW * 0.42, bodyH, 8), figMat);
  torso.position.y = legH + bodyH * 0.5;
  const head = new THREE.Mesh(new THREE.SphereGeometry(headR, 10, 8), figMat);
  head.position.y = legH + bodyH + headR * 0.9;
  const eyeBand = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.72, 0.04 * wuPerM, headR * 2.1), eyeMat);
  eyeBand.position.y = metersToWu(humanH * 0.93, wuPerM);
  group.add(legs, torso, head, eyeBand);

  // 2. Vertical metric ruler beside figure (ticks every 1 m + key door/floor/shop bars)
  const poleX = metersToWu(0.95, wuPerM);
  const poleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pole = new THREE.Mesh(
    new THREE.BoxGeometry(0.05 * wuPerM, metersToWu(rulerH, wuPerM), 0.05 * wuPerM),
    poleMat
  );
  pole.position.set(poleX, metersToWu(rulerH * 0.5, wuPerM), 0);
  group.add(pole);

  const ticks: Array<{ m: number; color: number; lenM: number }> = [
    { m: 0.15, color: 0x94a3b8, lenM: 0.45 }, // kerb
    { m: 1.0, color: 0xffffff, lenM: 0.32 },
    { m: 1.65, color: 0x22d3ee, lenM: 0.55 }, // male height
    { m: 2.0, color: 0xffffff, lenM: 0.32 },
    { m: STREET_REFERENCES.doorHeightM.value, color: 0x22c55e, lenM: 0.7 }, // 2.1 m door
    { m: STREET_REFERENCES.residentialFloorM.value, color: 0xf59e0b, lenM: 0.8 }, // 3.0 m floor
    { m: STREET_REFERENCES.shopGroundFloorM.value, color: 0xff2e7a, lenM: 0.85 }, // 3.5 m shopfront
    { m: 4.0, color: 0xffffff, lenM: 0.32 },
    { m: 5.0, color: 0xffffff, lenM: 0.45 },
  ];
  for (const tk of ticks) {
    if (tk.m > rulerH + 0.01) continue;
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(metersToWu(tk.lenM, wuPerM), 0.045 * wuPerM, 0.045 * wuPerM),
      new THREE.MeshBasicMaterial({ color: tk.color })
    );
    bar.position.set(poleX + metersToWu(tk.lenM * 0.5, wuPerM), metersToWu(tk.m, wuPerM), 0);
    group.add(bar);
  }

  // 3. Ground footprint disc showing 1.8 m minimum footpath width reference
  const footW = metersToWu(STREET_REFERENCES.minFootpathWidthM.value, wuPerM);
  const footStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(footW, metersToWu(0.45, wuPerM)),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
  );
  footStrip.rotation.x = -Math.PI * 0.5;
  footStrip.position.set(0, 0.04, metersToWu(0.45, wuPerM));
  group.add(footStrip);

  group.userData.referenceHeightM = humanH;
  group.userData.rulerHeightM = rulerH;
  return group;
}
