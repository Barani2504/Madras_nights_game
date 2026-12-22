import { DEFAULT_KEY_BINDINGS, normalizeKeyName, sanitizeKeyBindings } from '../accessibility';
import { EngineMode } from '../simTypes';
import { ControlAction, KeyBindings, WeaponId } from '../types';

export interface InputCallbacks {
  getMode: () => EngineMode;
  onUnlockAudio: () => void;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onCycleRadio: () => void;
  onHorn: () => void;
  onInteractOrVehicle: () => void;
  onCycleWeapon: (dir: 1 | -1) => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onDodgeRoll?: () => void;
  onBoardTrainPassenger?: () => boolean;
  onTrainFastSkip?: () => void;
  onCycleCamera?: () => void;
  onCameraOrbit?: (deltaYaw: number, deltaPitch: number) => void;
}

export interface DriveInput {
  throttle: number; // -1 .. +1
  steer: number; // -1 .. +1
  handbrake: boolean;
}

const STICK_DEADZONE = 0.22;
const AIM_DEADZONE = 0.28;

function applyDeadzone(v: number, deadzone = STICK_DEADZONE): number {
  if (Math.abs(v) < deadzone) return 0;
  return Math.sign(v) * ((Math.abs(v) - deadzone) / (1 - deadzone));
}

export class InputManager {
  public readonly heldKeys = new Set<string>();
  public mouseScreenX = 0;
  public mouseScreenY = 0;
  public mouseDown = false;
  public gamepadConnected = false;
  public gamepadName: string | null = null;

  private bindings: KeyBindings;
  private readonly virtualHeldActions = new Set<ControlAction>();
  private virtualStickX = 0;
  private virtualStickY = 0;

  private gamepadMoveX = 0;
  private gamepadMoveY = 0;
  private gamepadAimX = 0;
  private gamepadAimY = 0;
  private gamepadThrottle = 0;
  private gamepadFire = false;
  private gamepadSprint = false;
  private gamepadHandbrake = false;
  private readonly prevGamepadButtons = new Map<number, boolean>();
  private lastAimSource: 'mouse' | 'gamepad' | 'move' = 'mouse';

  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputCallbacks;
  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;
  private readonly boundBlur: () => void;
  private readonly boundMouseMove: (e: MouseEvent) => void;
  private readonly boundMouseDown: (e: MouseEvent) => void;
  private readonly boundMouseUp: (e: MouseEvent) => void;
  private readonly boundWheel: (e: WheelEvent) => void;
  private readonly boundContextMenu: (e: MouseEvent) => void;
  private readonly boundTouchStart: (e: TouchEvent) => void;
  private readonly boundTouchMove: (e: TouchEvent) => void;
  private readonly boundTouchEnd: (e: TouchEvent) => void;
  private rmbDown = false;
  private rmbStartX = 0;
  private rmbStartY = 0;
  private rmbLastX = 0;
  private rmbLastY = 0;
  private rmbDragged = false;
  private rmbDownTime = 0;
  private orbitTouchId: number | null = null;
  private orbitTouchLastX = 0;
  private orbitTouchLastY = 0;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: InputCallbacks,
    initialBindings?: KeyBindings
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.bindings = sanitizeKeyBindings(initialBindings ?? DEFAULT_KEY_BINDINGS);

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundBlur = this.handleBlur.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContextMenu = this.handleContextMenu.bind(this);
    this.boundTouchStart = this.handleTouchStart.bind(this);
    this.boundTouchMove = this.handleTouchMove.bind(this);
    this.boundTouchEnd = this.handleTouchEnd.bind(this);

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.boundKeyDown);
      window.addEventListener('keyup', this.boundKeyUp);
      window.addEventListener('blur', this.boundBlur);
      window.addEventListener('mousemove', this.boundMouseMove);
      window.addEventListener('mouseup', this.boundMouseUp);
    }
    if (typeof canvas.addEventListener === 'function') {
      canvas.addEventListener('mousedown', this.boundMouseDown);
      canvas.addEventListener('wheel', this.boundWheel, { passive: true });
      canvas.addEventListener('contextmenu', this.boundContextMenu);
      canvas.addEventListener('touchstart', this.boundTouchStart, { passive: true });
      canvas.addEventListener('touchmove', this.boundTouchMove, { passive: false });
      canvas.addEventListener('touchend', this.boundTouchEnd, { passive: true });
      canvas.addEventListener('touchcancel', this.boundTouchEnd, { passive: true });
    }
  }

  public setKeyBindings(next: KeyBindings | undefined): void {
    this.bindings = sanitizeKeyBindings(next);
  }

  public getKeyBindings(): KeyBindings {
    return { ...this.bindings };
  }

  public clearHeld(): void {
    this.heldKeys.clear();
    this.virtualHeldActions.clear();
    this.virtualStickX = 0;
    this.virtualStickY = 0;
    this.mouseDown = false;
    this.rmbDown = false;
    this.rmbDragged = false;
    this.orbitTouchId = null;
    this.gamepadFire = false;
    try {
      if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore if pointer lock not supported in iframe
    }
    this.gamepadSprint = false;
    this.gamepadHandbrake = false;
  }

  public isHeld(key: string): boolean {
    return this.heldKeys.has(normalizeKeyName(key));
  }

  public setVirtualStick(x: number, y: number): void {
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      this.virtualStickX = x / mag;
      this.virtualStickY = y / mag;
    } else {
      this.virtualStickX = x;
      this.virtualStickY = y;
    }
    if (mag > 0.15) {
      this.lastAimSource = 'move';
    }
  }

  public setVirtualAction(action: ControlAction, pressed: boolean): void {
    if (pressed) {
      this.callbacks.onUnlockAudio();
      this.virtualHeldActions.add(action);
    } else {
      this.virtualHeldActions.delete(action);
    }
  }

  public triggerVirtualPulse(action: ControlAction): void {
    if (this.callbacks.getMode() !== 'PLAYING' && action !== 'pause' && action !== 'map') return;
    this.callbacks.onUnlockAudio();
    this.dispatchDiscreteAction(action);
  }

  public isActionHeld(action: ControlAction): boolean {
    if (this.virtualHeldActions.has(action)) return true;

    const bound = this.bindings[action];
    if (bound && this.heldKeys.has(bound)) return true;

    // Preserve arrow-key convenience alongside custom WASD bindings
    if (action === 'moveUp' && this.heldKeys.has('arrowup')) return true;
    if (action === 'moveDown' && this.heldKeys.has('arrowdown')) return true;
    if (action === 'moveLeft' && this.heldKeys.has('arrowleft')) return true;
    if (action === 'moveRight' && this.heldKeys.has('arrowright')) return true;

    if (action === 'fire') {
      return this.mouseDown || this.gamepadFire;
    }
    if (action === 'sprint') {
      return this.gamepadSprint;
    }
    if (action === 'handbrake') {
      return this.gamepadHandbrake;
    }
    return false;
  }

  public getMoveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isActionHeld('moveUp')) y -= 1;
    if (this.isActionHeld('moveDown')) y += 1;
    if (this.isActionHeld('moveLeft')) x -= 1;
    if (this.isActionHeld('moveRight')) x += 1;

    x += this.gamepadMoveX + this.virtualStickX;
    y += this.gamepadMoveY + this.virtualStickY;

    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    return { x, y };
  }

  public getDriveInput(): DriveInput {
    const keyThrottle =
      (this.isActionHeld('moveUp') ? 1 : 0) - (this.isActionHeld('moveDown') ? 1 : 0);
    const keySteer =
      (this.isActionHeld('moveRight') ? 1 : 0) - (this.isActionHeld('moveLeft') ? 1 : 0);

    // Virtual stick Y up (-1) = forward throttle, X = steer
    const touchThrottle = Math.abs(this.virtualStickY) > 0.12 ? -this.virtualStickY : 0;
    const touchSteer = Math.abs(this.virtualStickX) > 0.12 ? this.virtualStickX : 0;

    // Gamepad triggers (RT/LT) take priority over left-stick Y if pressed
    const padThrottle =
      Math.abs(this.gamepadThrottle) > 0.08
        ? this.gamepadThrottle
        : Math.abs(this.gamepadMoveY) > 0.12
          ? -this.gamepadMoveY
          : 0;

    const throttle = Math.max(-1, Math.min(1, keyThrottle + padThrottle + touchThrottle));
    const steer = Math.max(-1, Math.min(1, keySteer + this.gamepadMoveX + touchSteer));
    const handbrake = this.isActionHeld('handbrake');

    return { throttle, steer, handbrake };
  }

  public getAimVector(): { x: number; y: number } | null {
    if (this.lastAimSource === 'gamepad' && Math.hypot(this.gamepadAimX, this.gamepadAimY) > 0.1) {
      return { x: this.gamepadAimX, y: this.gamepadAimY };
    }
    return null;
  }

  public shouldUseMouseAim(): boolean {
    return this.lastAimSource === 'mouse' && (this.mouseScreenX !== 0 || this.mouseScreenY !== 0);
  }

  /**
   * Polls the browser Gamepad API (Standard Gamepad mapping: Xbox/DualSense/Switch Pro).
   * Accepts an optional gamepad list override for deterministic unit testing.
   */
  public pollGamepad(padsOverride?: readonly (Gamepad | null)[]): void {
    const pads =
      padsOverride ??
      (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
        ? navigator.getGamepads()
        : null);

    let active: Gamepad | null = null;
    if (pads) {
      for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        if (gp && gp.connected) {
          active = gp;
          break;
        }
      }
    }

    if (!active) {
      this.gamepadConnected = false;
      this.gamepadName = null;
      this.gamepadMoveX = 0;
      this.gamepadMoveY = 0;
      this.gamepadAimX = 0;
      this.gamepadAimY = 0;
      this.gamepadThrottle = 0;
      this.gamepadFire = false;
      this.gamepadSprint = false;
      this.gamepadHandbrake = false;
      return;
    }

    this.gamepadConnected = true;
    this.gamepadName = active.id || 'Standard Gamepad';

    const btn = (index: number): boolean => {
      const b = active!.buttons[index];
      return Boolean(b && (b.pressed || b.value > 0.45));
    };
    const btnVal = (index: number): number => active!.buttons[index]?.value ?? 0;

    // Left stick + D-Pad movement
    let lx = applyDeadzone(active.axes[0] ?? 0);
    let ly = applyDeadzone(active.axes[1] ?? 0);
    if (btn(12)) ly -= 1; // D-pad Up
    if (btn(13)) ly += 1; // D-pad Down
    if (btn(14)) lx -= 1; // D-pad Left
    if (btn(15)) lx += 1; // D-pad Right
    const lMag = Math.hypot(lx, ly);
    if (lMag > 1) {
      lx /= lMag;
      ly /= lMag;
    }
    this.gamepadMoveX = lx;
    this.gamepadMoveY = ly;

    // Right stick aim
    const rx = applyDeadzone(active.axes[2] ?? 0, AIM_DEADZONE);
    const ry = applyDeadzone(active.axes[3] ?? 0, AIM_DEADZONE);
    if (Math.hypot(rx, ry) > 0.1) {
      this.gamepadAimX = rx;
      this.gamepadAimY = ry;
      this.lastAimSource = 'gamepad';
    } else if (lMag > 0.25 && this.lastAimSource === 'gamepad') {
      this.gamepadAimX = lx;
      this.gamepadAimY = ly;
    }

    // Triggers & held buttons (RT=7 fire/gas, LT=6 brake/reverse, A=0 sprint, B=1/LB=4 handbrake)
    const rt = btnVal(7);
    const lt = btnVal(6);
    this.gamepadThrottle = rt - lt;
    this.gamepadFire = rt > 0.35;
    this.gamepadSprint = btn(0) || btn(10);
    this.gamepadHandbrake = btn(1) || btn(4);

    // Edge-triggered discrete actions
    const edge = (index: number): boolean => {
      const now = btn(index);
      const prev = this.prevGamepadButtons.get(index) ?? false;
      this.prevGamepadButtons.set(index, now);
      return now && !prev;
    };

    const isPlaying = this.callbacks.getMode() === 'PLAYING';
    if (edge(9)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onTogglePause();
      return;
    }
    if (edge(8)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onToggleMap();
      return;
    }

    if (!isPlaying) {
      // Still update previous button states so returning to gameplay doesn't misfire
      for (const idx of [1, 2, 3, 4, 5]) edge(idx);
      return;
    }

    if (edge(2)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onInteractOrVehicle();
    }
    if (edge(3)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onCycleWeapon(1);
    }
    if (edge(1)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onDodgeRoll?.();
    }
    if (edge(5)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onCycleRadio();
    }
    if (edge(4)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onHorn();
    }
    if (edge(11)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onCycleCamera?.();
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    window.removeEventListener('mousemove', this.boundMouseMove);
    this.canvas.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.canvas.removeEventListener('wheel', this.boundWheel);
    this.canvas.removeEventListener('contextmenu', this.boundContextMenu);
    this.canvas.removeEventListener('touchstart', this.boundTouchStart);
    this.canvas.removeEventListener('touchmove', this.boundTouchMove);
    this.canvas.removeEventListener('touchend', this.boundTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.boundTouchEnd);
  }

  private dispatchDiscreteAction(action: ControlAction): void {
    switch (action) {
      case 'pause':
        this.callbacks.onTogglePause();
        break;
      case 'map':
        this.callbacks.onToggleMap();
        break;
      case 'radioNext':
        this.callbacks.onCycleRadio();
        break;
      case 'horn':
        this.callbacks.onHorn();
        break;
      case 'interact':
        this.callbacks.onInteractOrVehicle();
        break;
      case 'weaponNext':
        this.callbacks.onCycleWeapon(1);
        break;
      case 'dodge':
        this.callbacks.onDodgeRoll?.();
        break;
      default:
        break;
    }
  }

  private handleBlur(): void {
    this.clearHeld();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.callbacks.getMode() !== 'PLAYING') return;
    const key = normalizeKeyName(e.key);

    this.callbacks.onUnlockAudio();

    if (key === this.bindings.pause || key === 'escape') {
      e.preventDefault();
      this.callbacks.onTogglePause();
      return;
    }
    if (key === this.bindings.map && !e.repeat) {
      e.preventDefault();
      this.callbacks.onToggleMap();
      return;
    }
    if (key === this.bindings.radioNext && !e.repeat) {
      this.callbacks.onCycleRadio();
      return;
    }
    if (key === this.bindings.horn && !e.repeat) {
      this.callbacks.onHorn();
      return;
    }
    if (key === 'e' && !e.repeat) {
      if (this.callbacks.onBoardTrainPassenger?.()) {
        return;
      }
    }
    if ((key === this.bindings.interact || (this.bindings.interact === 'f' && key === 'e')) && !e.repeat) {
      this.callbacks.onInteractOrVehicle();
      return;
    }
    if ((key === ' ' || key === 'enter') && !e.repeat) {
      this.callbacks.onTrainFastSkip?.();
    }
    if (key === this.bindings.weaponNext && !e.repeat) {
      this.callbacks.onCycleWeapon(1);
      return;
    }
    if (key === this.bindings.dodge && !e.repeat) {
      this.callbacks.onDodgeRoll?.();
      return;
    }
    if (key === 'v' && !e.repeat) {
      this.callbacks.onCycleCamera?.();
      return;
    }
    if (key === '1') this.callbacks.onSelectWeapon('fists');
    if (key === '2') this.callbacks.onSelectWeapon('pipe');
    if (key === '3') this.callbacks.onSelectWeapon('pistol');
    if (key === '4') this.callbacks.onSelectWeapon('smg');
    if (key === '5') this.callbacks.onSelectWeapon('shotgun');
    if (key === '6') this.callbacks.onSelectWeapon('molotov');
    if (key === '7') this.callbacks.onSelectWeapon('grenade');

    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
      e.preventDefault();
    }
    this.heldKeys.add(key);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(normalizeKeyName(e.key));
  }

  public isPointerLocked(): boolean {
    return typeof document !== 'undefined' && document.pointerLockElement === this.canvas;
  }

  private handleMouseMove(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
    this.lastAimSource = 'mouse';

    if (this.callbacks.getMode() !== 'PLAYING') {
      return;
    }

    // 1. Full GTA PC Pointer-Lock 360° mouse look (engaged by clicking the 3D canvas)
    if (this.isPointerLocked()) {
      const mx = Math.max(-90, Math.min(90, e.movementX || 0));
      const my = Math.max(-90, Math.min(90, e.movementY || 0));
      if (mx !== 0 || my !== 0) {
        // 0.0034 rad/px yaw, 0.0022 rad/px pitch — crisp 360 mouse-look without twitchiness
        this.callbacks.onCameraOrbit?.(mx * 0.0034, my * 0.0022);
      }
      return;
    }

    // 2. Right-Mouse-Button drag orbit & pitch (works reliably even in iframes where pointer lock is blocked)
    if (this.rmbDown) {
      const dx = e.clientX - this.rmbLastX;
      const dy = e.clientY - this.rmbLastY;
      this.rmbLastX = e.clientX;
      this.rmbLastY = e.clientY;
      if (!this.rmbDragged && Math.hypot(e.clientX - this.rmbStartX, e.clientY - this.rmbStartY) >= 5) {
        this.rmbDragged = true;
      }
      if (this.rmbDragged) {
        // 0.0056 rad/px yaw, 0.0034 rad/px pitch — comfortable drag sweep across viewport
        this.callbacks.onCameraOrbit?.(dx * 0.0056, dy * 0.0034);
      }
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.callbacks.getMode() !== 'PLAYING') return;
    this.callbacks.onUnlockAudio();
    this.lastAimSource = 'mouse';
    if (e.button === 2) {
      this.rmbDown = true;
      this.rmbStartX = e.clientX;
      this.rmbStartY = e.clientY;
      this.rmbLastX = e.clientX;
      this.rmbLastY = e.clientY;
      this.rmbDragged = false;
      this.rmbDownTime = performance.now();
      return;
    }
    if (e.button !== 0) return;
    // Engage Pointer Lock for 360° mouse-look when clicking the active 3D canvas
    if (!this.isPointerLocked() && typeof this.canvas.requestPointerLock === 'function') {
      try {
        const res = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Gracefully fall back to RMB drag when sandboxed iframe denies pointer lock
          });
        }
      } catch {
        // Ignore pointer lock rejection in restricted environments
      }
    }
    this.mouseDown = true;
  }

  private handleTouchStart(e: TouchEvent): void {
    if (this.callbacks.getMode() !== 'PLAYING') return;
    if (this.orbitTouchId !== null) return;
    if (e.target !== this.canvas) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    this.callbacks.onUnlockAudio();
    this.orbitTouchId = touch.identifier;
    this.orbitTouchLastX = touch.clientX;
    this.orbitTouchLastY = touch.clientY;
  }

  private handleTouchMove(e: TouchEvent): void {
    if (this.orbitTouchId === null || this.callbacks.getMode() !== 'PLAYING') return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier !== this.orbitTouchId) continue;
      const dx = Math.max(-64, Math.min(64, touch.clientX - this.orbitTouchLastX));
      const dy = Math.max(-64, Math.min(64, touch.clientY - this.orbitTouchLastY));
      this.orbitTouchLastX = touch.clientX;
      this.orbitTouchLastY = touch.clientY;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        e.preventDefault();
        // 0.0065 rad/px touch yaw, 0.0040 rad/px touch pitch for responsive thumb swipe
        this.callbacks.onCameraOrbit?.(dx * 0.0065, dy * 0.004);
      }
      break;
    }
  }

  private handleTouchEnd(e: TouchEvent): void {
    if (this.orbitTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.orbitTouchId) {
        this.orbitTouchId = null;
        break;
      }
    }
  }

  private handleContextMenu(e: MouseEvent): void {
    if (this.callbacks.getMode() === 'PLAYING') {
      e.preventDefault();
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 2 && this.rmbDown) {
      const wasDragged = this.rmbDragged;
      const elapsed = performance.now() - this.rmbDownTime;
      this.rmbDown = false;
      this.rmbDragged = false;
      if (!wasDragged && elapsed < 280 && this.callbacks.getMode() === 'PLAYING') {
        this.callbacks.onDodgeRoll?.();
      }
      return;
    }
    if (e.button === 0) {
      this.mouseDown = false;
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.callbacks.getMode() !== 'PLAYING') return;
    this.callbacks.onCycleWeapon(e.deltaY > 0 ? 1 : -1);
  }
}
