import { RenderWorldState } from '../simTypes';

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * Swappable rendering backend interface.
 * Canvas2DRenderer is the default/fallback implementation; Phase 2 plugs in PixiJS WebGL here.
 */
export interface Renderer {
  readonly kind: 'canvas2d' | 'webgl';
  resize(width: number, height: number, dpr: number): void;
  getViewportSize(): ViewportSize;
  /**
   * Draws a single frame using `alpha` in [0, 1] to interpolate between previous and current fixed steps.
   */
  render(state: RenderWorldState, alpha: number): void;
  dispose(): void;
}
