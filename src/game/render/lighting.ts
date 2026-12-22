import { getAccessiblePalette } from '../accessibility';
import { RenderWorldState, lerp, lerpAngle } from '../simTypes';
import { EnvironmentState } from '../systems/environment';
import type { BuildingRect } from '../types';
import { LANDMARKS, STREET_LAMPS, VEHICLE_SPECS } from '../worldData';

const BUILDINGS: readonly BuildingRect[] = [];

function hexToRgba(hex: number, alpha: number): string {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

export function renderLightingLayer(
  ctx: CanvasRenderingContext2D,
  state: RenderWorldState,
  alpha: number,
  camLeft: number,
  camTop: number,
  viewW: number,
  viewH: number
): void {
  const lightStrength = state.environment.nightLightStrength;
  const wetness = state.environment.wetness;
  const reducedFlashing = Boolean(state.settings.reducedFlashing);
  const cbPalette = getAccessiblePalette(state.settings.colorblindMode);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 1. Warm sodium-vapor street lamps & Film Street neon street pools
  if (lightStrength > 0.08) {
    for (const lamp of STREET_LAMPS) {
      if (
        lamp.x < camLeft - 140 ||
        lamp.x > camLeft + viewW + 140 ||
        lamp.y < camTop - 140 ||
        lamp.y > camTop + viewH + 140
      ) {
        continue;
      }
      ctx.globalAlpha = lightStrength;
      const g = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, 118);
      g.addColorStop(0, `${lamp.color}48`);
      g.addColorStop(0.45, `${lamp.color}1a`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 118, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Building neon sign bloom + wet-road reflection shimmer
    for (const b of BUILDINGS) {
      if (!b.neonSign) continue;
      if (
        b.x + b.w < camLeft - 160 ||
        b.x > camLeft + viewW + 160 ||
        b.y + b.h < camTop - 160 ||
        b.y > camTop + viewH + 160
      ) {
        continue;
      }
      const sign = b.neonSign;
      const off = b.heightOffset * 0.45;
      const sx =
        sign.side === 'left'
          ? b.x - 6
          : sign.side === 'right'
            ? b.x + b.w + 6
            : b.x + b.w / 2;
      const sy =
        sign.side === 'top'
          ? b.y - off - 6
          : sign.side === 'bottom'
            ? b.y + b.h + 4
            : b.y + b.h / 2;

      const flicker = reducedFlashing
        ? 0.94
        : 0.88 + Math.sin(state.worldTime * 7.5 + sx * 0.1) * 0.12;
      ctx.globalAlpha = lightStrength * flicker;
      const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 82);
      halo.addColorStop(0, `${sign.color}44`);
      halo.addColorStop(0.5, `${sign.color}18`);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, 82, 0, Math.PI * 2);
      ctx.fill();

      // Elongated wet-road neon reflection below sign
      if (wetness > 0.15) {
        ctx.globalAlpha = lightStrength * wetness * 0.72 * flicker;
        const refl = ctx.createRadialGradient(sx, sy + 36, 4, sx, sy + 36, 76);
        refl.addColorStop(0, `${sign.color}42`);
        refl.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = refl;
        ctx.beginPath();
        ctx.ellipse(sx, sy + 36, 56, 36, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3. Interpolated vehicle headlight cones & police strobes
  for (const v of state.vehicles) {
    const vx = lerp(v.prevX, v.x, alpha);
    const vy = lerp(v.prevY, v.y, alpha);
    if (
      vx < camLeft - 240 ||
      vx > camLeft + viewW + 240 ||
      vy < camTop - 240 ||
      vy > camTop + viewH + 240
    ) {
      continue;
    }
    const vAngle = lerpAngle(v.prevAngle, v.angle, alpha);
    const spec = VEHICLE_SPECS[v.kind];

    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(vAngle);

    if (lightStrength > 0.15) {
      ctx.globalAlpha = lightStrength;
      const cone = ctx.createLinearGradient(spec.length / 2, 0, spec.length / 2 + 172, 0);
      cone.addColorStop(0, 'rgba(255, 240, 185, 0.28)');
      cone.addColorStop(1, 'rgba(255, 240, 185, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(spec.length / 2, -spec.width * 0.35);
      ctx.lineTo(spec.length / 2 + 172, -54);
      ctx.lineTo(spec.length / 2 + 172, 54);
      ctx.lineTo(spec.length / 2, spec.width * 0.35);
      ctx.closePath();
      ctx.fill();
    }

    if (v.isPolice && (state.wantedLevel > 0 || v.driverIsPlayer)) {
      ctx.globalAlpha = reducedFlashing ? 0.65 : 0.95;
      const sirenCol = reducedFlashing
        ? cbPalette.sirenSecondaryRgba
        : Math.sin(v.sirenPhase) > 0
          ? cbPalette.sirenPrimaryRgba
          : cbPalette.sirenSecondaryRgba;
      const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, 108);
      sg.addColorStop(0, sirenCol);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, 108, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Dynamic Muzzle Flash Point Lights
  for (const mf of state.muzzleFlashes) {
    const t = Math.max(0, mf.life / mf.maxLife);
    ctx.globalAlpha = t * 0.95;
    const g = ctx.createRadialGradient(mf.x, mf.y, 2, mf.x, mf.y, mf.radius);
    g.addColorStop(0, mf.color);
    g.addColorStop(0.45, `${mf.color}55`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mf.x, mf.y, mf.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Sweeping Marina Lighthouse Beam
  const lh = LANDMARKS.lighthouse;
  if (lh && lightStrength > 0.15) {
    const beamAngle = state.worldTime * 0.65;
    ctx.save();
    ctx.globalAlpha = lightStrength;
    ctx.translate(lh.x, lh.y + 38);
    ctx.rotate(beamAngle);
    const beamGrad = ctx.createLinearGradient(0, 0, 580, 0);
    beamGrad.addColorStop(0, 'rgba(255, 245, 200, 0.36)');
    beamGrad.addColorStop(1, 'rgba(255, 245, 200, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(580, -98);
    ctx.lineTo(580, 98);
    ctx.lineTo(0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

export function renderEnvironmentAmbient(
  ctx: CanvasRenderingContext2D,
  env: EnvironmentState,
  viewW: number,
  viewH: number
): void {
  if (env.ambientAlpha <= 0.005) return;
  if (env.phaseLabel === 'Dawn' && env.clockHours > 6.1) {
    const grad = ctx.createLinearGradient(0, 0, 0, viewH);
    grad.addColorStop(0, hexToRgba(env.ambientColor, env.ambientAlpha));
    grad.addColorStop(1, 'rgba(255, 209, 102, 0.10)');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = hexToRgba(env.ambientColor, env.ambientAlpha);
  }
  ctx.fillRect(0, 0, viewW, viewH);
}
