import { RenderWorldState } from '../simTypes';
import type { RenderDebugStats } from './qualityPresets';
import type {
  PlayableChennaiHudState,
  PlayableChennaiInput,
} from '../world/chennaiPlayableController';
import type { ChennaiPeriod } from '../world/chennaiPeriodData';

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * 3D rendering backend interface (Three.js WebGL 3D Vice City Chase View).
 */
export interface Renderer {
  readonly kind: 'webgl3d';
  /** True when the renderer detected a software WebGL rasterizer (SwiftShader / llvmpipe / WARP). */
  readonly isSoftwareGl?: boolean;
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
  /** Captures the active framebuffer as a PNG data URL (used by ?bench=1&shot=1). */
  captureCanvasPng?(): string | null;
  /** Awaits loading of public/geo/ binary layers for Greater Chennai. */
  ensureChennaiMacroLoaded?(): Promise<boolean>;
  /** Moves the Real Chennai macro camera target to world coordinates (optionally setting orbit distance). */
  setChennaiMacroFocus?(x: number, z: number, distance?: number): void;
  /** Returns the current Real Chennai macro camera focus target (single source of truth). */
  getChennaiMacroFocus?(): { x: number; z: number; distance: number };
  /** Pans the Real Chennai macro camera target by camera-relative delta (wu). */
  panChennaiMacro?(dx: number, dz: number): void;
  /** Scales the Real Chennai macro camera orbit distance by a multiplier. */
  zoomChennaiMacro?(factor: number): void;
  /** Steps on-foot / drivable vehicle gameplay inside the Real Greater Chennai 3D city. */
  stepPlayableChennai?(dt: number, input: PlayableChennaiInput): void;
  /** Toggles between third-person street chase camera and aerial Greater Chennai overview. */
  setChennaiOverview?(enabled: boolean): void;
  /** Returns true when the Real Chennai aerial overview camera is active. */
  getChennaiOverview?(): boolean;
  /** Enters the nearest drivable vehicle or exits the current vehicle in Real Chennai. */
  toggleChennaiVehicle?(): { entered: boolean; name: string } | null;
  /** Sounds horn visual pulse in Real Chennai mode. */
  honkChennaiVehicle?(): void;
  /** Teleports Kai and spawns nearby road vehicles near a Real Chennai coordinate. */
  teleportPlayableChennai?(x: number, z: number, overview?: boolean): void;
  /** Sets or clears the golden 3D sky waypoint beacon in Real Chennai mode. */
  setPlayableChennaiWaypoint?(pt: { x: number; z: number } | null): void;
  /** Triggers a nearby Greater Chennai service POI (safehouse, tea stall, Pay-n-Spray, arms supply). */
  triggerChennaiService?(): {
    kind: 'safehouse' | 'tea_stall' | 'garage' | 'arms';
    label: string;
    message: string;
    repairedVehicle?: boolean;
  } | null;
  /** Updates monsoon rain state for Greater Chennai pedestrians (umbrellas). */
  setChennaiRaining?(raining: boolean): void;
  /** Switches historical era: '1987' Madras (default) vs '2026' Modern Chennai (Metro, MRTS, towers). */
  setChennaiPeriod?(period: ChennaiPeriod): void;
  /** Returns the active historical period for Greater Chennai. */
  getChennaiPeriod?(): ChennaiPeriod;
  /** Summons a flyable Helicopter or Aeroplane right ahead of Kai (GTA cheat code). */
  summonChennaiAircraft?(kind: 'helicopter' | 'aeroplane'): string | null;
  /** Returns live HUD snapshot data for the playable Real Chennai controller. */
  getPlayableChennaiHud?(): PlayableChennaiHudState | null;
}
