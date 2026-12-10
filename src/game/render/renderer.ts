import { RenderWorldState } from '../simTypes';
import type { RenderDebugStats } from './qualityPresets';

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * Swappable rendering backend interface.
 * Supports Three.js 3D Vice City Chase View ('webgl3d'), PixiJS Top-Down ('webgl'),
 * and Canvas 2D fallback ('canvas2d').
 */
export interface Renderer {
  readonly kind: 'canvas2d' | 'webgl' | 'webgl3d';
  resize(width: number, height: number, dpr: number): void;
  getViewportSize(): ViewportSize;
  /**
   * Draws a single frame using `alpha` in [0, 1] to interpolate between previous and current fixed steps.
   */
  render(state: RenderWorldState, alpha: number): void;
  dispose(): void;
  /** True when the renderer presents a 3D third-person behind-the-back view (GTA Vice City style). */
  isThirdPerson?(): boolean;
  /** Current horizontal camera look heading in 2D world radians (0 = East, +PI/2 = South). */
  getCameraYaw?(): number;
  /** Applies user mouse/gamepad orbit deltas in 3D third-person mode. */
  adjustCameraOrbit?(deltaYaw: number, deltaPitch: number): void;
  /** Projects screen pixel coordinates onto the 2D simulation world plane for mouse aiming. */
  screenToWorld?(screenX: number, screenY: number): { x: number; y: number } | null;
  /** Returns live GPU / frame / solar telemetry for the optional F3 debug overlay. */
  getDebugStats?(): RenderDebugStats;
}
