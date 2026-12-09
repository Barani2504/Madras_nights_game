import React, { useEffect, useState } from 'react';
import { Gamepad2, Map, Pause, Radio, Save, Video, Volume2, VolumeX } from 'lucide-react';
import {
  AccessiblePalette,
  DEFAULT_KEY_BINDINGS,
  formatKeyLabel,
  getAccessiblePalette,
} from '../game/accessibility';
import { getTextSpeedConfig, t } from '../game/i18n';
import { VICE_CAMERA_PRESET_LABELS } from '../game/render/viceCamera';
import { GameSettings, HudSnapshot, WeaponId } from '../game/types';
import { BAY_EAST_X, ROADS, SEA_START_Y, WEAPONS } from '../game/worldData';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  settings?: GameSettings;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onCycleRadio: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onSelectWeapon: (w: WeaponId) => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  settings,
  onTogglePause,
  onToggleMap,
  onCycleRadio,
  onCycleCamera,
  onToggleMute,
  onSelectWeapon,
}) => {
  const locale = settings?.locale ?? 'en';
  const subtitlesEnabled = settings?.subtitlesEnabled !== false;
  const subtitleSize = settings?.subtitleSize ?? 'normal';
  const textSpeed = settings?.textSpeed ?? 'normal';
  const reducedFlashing = Boolean(settings?.reducedFlashing);
  const palette = getAccessiblePalette(settings?.colorblindMode);
  const dodgeKeyLabel = formatKeyLabel(settings?.keyBindings?.dodge ?? DEFAULT_KEY_BINDINGS.dodge);
  // Animated ticking cash counter (GDD Section 2.1)
  const [displayCash, setDisplayCash] = useState(hud.cash);
  useEffect(() => {
    if (displayCash === hud.cash) return;
    const diff = hud.cash - displayCash;
    const step = Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) / 8));
    const timer = window.setTimeout(() => {
      setDisplayCash((prev) => {
        const next = prev + step;
        return (step > 0 && next >= hud.cash) || (step < 0 && next <= hud.cash) ? hud.cash : next;
      });
    }, 28);
    return () => window.clearTimeout(timer);
  }, [hud.cash, displayCash]);

  // Typewriter reveal whenever objective text changes (respects textSpeed option)
  const [typedObjective, setTypedObjective] = useState('');
  useEffect(() => {
    const full = hud.objectiveText ?? '';
    setTypedObjective('');
    if (!full) return;
    const cfg = getTextSpeedConfig(textSpeed);
    if (cfg.instant) {
      setTypedObjective(full);
      return;
    }
    let i = 0;
    const id = window.setInterval(() => {
      i += cfg.charsPerTick;
      setTypedObjective(full.slice(0, i));
      if (i >= full.length) window.clearInterval(id);
    }, cfg.intervalMs);
    return () => window.clearInterval(id);
  }, [hud.objectiveText, textSpeed]);

  const weaponInfo = WEAPONS[hud.weapon];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-5">
      {/* TOP ROW */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Mission Title + Radio Station Popup */}
        <div className="flex flex-col gap-2 max-w-sm">
          {hud.activeMissionTitle ? (
            <div className="bg-[#07111a]/88 border border-[#00e5ff]/25 px-3.5 py-2">
              <div className="flex items-center gap-2 text-[11px] font-mono-num text-[#00e5ff]">
                <span>{hud.activeMissionAct > 0 ? `ACT ${hud.activeMissionAct}` : 'SIDE JOB'}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#eef6f8] font-pixel">{hud.activeMissionTitle}</span>
              </div>
              <div className="flex items-center gap-3 mt-1 text-xs font-mono-num text-[#ffd166]">
                {hud.objectiveProgress && <span>{hud.objectiveProgress}</span>}
                {hud.timerSeconds !== null && (
                  <span className={hud.timerSeconds <= 15 ? 'text-[#ff3b5c] font-bold' : 'text-[#eef6f8]'}>
                    TIME {Math.floor(hud.timerSeconds / 60)}:{String(hud.timerSeconds % 60).padStart(2, '0')}
                  </span>
                )}
              </div>
              {hud.goldHint && (
                <div className="mt-1 text-[10px] font-mono-num text-[#9cb5c4]">
                  <span className="text-[#ffd166]">★ GOLD:</span> {hud.goldHint}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-[#07111a]/80 border border-[#00e5ff]/20 px-3 py-1.5 text-xs font-mono-num text-[#9cb5c4]">
              FREE ROAM · {hud.completionPct ?? 0}% · {hud.reelsCount}/{hud.totalReels} REELS · {hud.jumpsCount}/{hud.totalJumps} JUMPS
            </div>
          )}

          {/* Quiet Autosave / Gamepad indicator row */}
          {((hud.autosavePulse ?? 0) > 0 || hud.gamepadConnected) && (
            <div className="flex items-center gap-2 text-[10px] font-mono-num">
              {(hud.autosavePulse ?? 0) > 0 && (
                <div className="flex items-center gap-1.5 bg-[#07111a]/90 border border-[#00e5ff]/35 px-2.5 py-1 text-[#00e5ff]">
                  <Save className="w-3 h-3" />
                  <span>AUTOSAVED</span>
                </div>
              )}
              {hud.gamepadConnected && (
                <div className="flex items-center gap-1.5 bg-[#07111a]/88 border border-[#ffd166]/35 px-2.5 py-1 text-[#ffd166]">
                  <Gamepad2 className="w-3 h-3" />
                  <span>GAMEPAD</span>
                </div>
              )}
            </div>
          )}

          {/* Radio Station Popup with vinyl/cassette SVG art */}
          {hud.radioPopupTimer > 0 && (
            <div className="flex items-center gap-3 bg-[#091420]/94 border border-[#ff2e88]/40 px-3 py-2 transition-opacity">
              <svg width="34" height="34" viewBox="0 0 36 36" className="shrink-0" aria-hidden="true">
                <rect width="36" height="36" rx="4" fill="#122233" />
                <circle cx="18" cy="18" r="12" fill="#071018" stroke={hud.radioStation.accent} strokeWidth="2" />
                <circle cx="18" cy="18" r="4" fill={hud.radioStation.accent} />
              </svg>
              <div className="min-w-0">
                <div className="text-xs font-pixel truncate" style={{ color: hud.radioStation.accent }}>
                  {hud.radioStation.name}
                </div>
                <div className="text-[11px] text-[#b4cad6] truncate">{hud.radioStation.host}</div>
              </div>
            </div>
          )}
        </div>

        {/* Top-Center: Boss Bar, Stealth Meter, VIP Health & Toast */}
        <div className="flex flex-col items-center gap-2">
          {hud.bossHpPct !== null && hud.bossName && (
            <div className="bg-[#07111a]/92 border border-[#ffd166]/55 px-4 py-2 min-w-[260px] md:min-w-[340px]">
              <div className="flex items-center justify-between gap-3 text-[11px] font-pixel text-[#ffd166] mb-1">
                <span>
                  {hud.bossName}
                  {hud.bossPhase ? ` · PHASE ${hud.bossPhase}` : ''}
                </span>
                <span className="font-mono-num">{hud.bossHpPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-[#1b2936]">
                <div
                  className="h-full bg-[#ff2e88] transition-all duration-150"
                  style={{ width: `${hud.bossHpPct}%` }}
                />
              </div>
            </div>
          )}

          {hud.stealthAlertPct !== null && hud.stealthAlertPct !== undefined && (
            <div className="bg-[#07111a]/92 border border-[#00e5ff]/45 px-4 py-1.5 min-w-[220px]">
              <div className="flex items-center justify-between text-[10px] font-pixel mb-1">
                <span
                  style={{
                    color:
                      hud.stealthAlertPct >= 65
                        ? palette.stealthAlert
                        : hud.stealthAlertPct >= 25
                          ? palette.stealthWarn
                          : palette.stealthSafe,
                  }}
                >
                  {hud.stealthAlertPct >= 65
                    ? 'GUARD ALERT!'
                    : hud.stealthAlertPct >= 25
                      ? 'SUSPICIOUS'
                      : 'STEALTH · HIDDEN'}
                </span>
                <span className="font-mono-num text-[#eef6f8]">{hud.stealthAlertPct}%</span>
              </div>
              <div className="w-full h-1.5 bg-[#1b2936]">
                <div
                  className="h-full transition-all duration-100"
                  style={{
                    width: `${hud.stealthAlertPct}%`,
                    backgroundColor:
                      hud.stealthAlertPct >= 65
                        ? palette.stealthAlert
                        : hud.stealthAlertPct >= 25
                          ? palette.stealthWarn
                          : palette.stealthSafe,
                  }}
                />
              </div>
            </div>
          )}

          {hud.vipHpPct !== null && hud.vipHpPct !== undefined && hud.vipName && (
            <div
              className="bg-[#07111a]/92 border px-4 py-1.5 min-w-[240px]"
              style={{ borderColor: `${palette.ally}88` }}
            >
              <div
                className="flex items-center justify-between text-[10px] font-pixel mb-1"
                style={{ color: palette.ally }}
              >
                <span>ESCORT · {hud.vipName}</span>
                <span className="font-mono-num">{hud.vipHpPct}%</span>
              </div>
              <div className="w-full h-2 bg-[#1b2936]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${hud.vipHpPct}%`,
                    backgroundColor: hud.vipHpPct < 35 ? palette.healthLow : palette.ally,
                  }}
                />
              </div>
            </div>
          )}

          {hud.toastText && (
            <div className="bg-[#08131e]/92 border border-[#ffd166]/45 px-4 py-1.5 text-xs font-pixel text-[#ffd166] tracking-wide">
              {hud.toastText}
            </div>
          )}
        </div>

        {/* Top-Right: Cash, Wanted Stars, Health/Armour, Weapon & Controls */}
        <div className="flex flex-col items-end gap-2">
          {/* Cash + Quick Action Buttons */}
          <div className="flex items-center gap-2">
            <div className="bg-[#07111a]/88 border border-[#ffd166]/35 px-3 py-1.5 font-mono-num text-sm md:text-base font-bold text-[#ffd166]">
              ₹{displayCash.toLocaleString('en-IN')}
            </div>

            <div className="flex items-center gap-1 pointer-events-auto">
              <button
                type="button"
                onClick={onCycleCamera}
                title={
                  hud.rendererKind === 'webgl3d'
                    ? `Cycle Camera View (V) · ${VICE_CAMERA_PRESET_LABELS[hud.cameraPreset ?? 'chase_close']}`
                    : 'Switch to 3D Vice City Camera (V)'
                }
                className="p-2 bg-[#07111a]/88 hover:bg-[#122638] border border-[#00e5ff]/25 text-[#ffd166] transition-colors cursor-pointer"
              >
                <Video className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onCycleRadio}
                title="Cycle Radio Station (R)"
                className="p-2 bg-[#07111a]/88 hover:bg-[#122638] border border-[#00e5ff]/25 text-[#00e5ff] transition-colors cursor-pointer"
              >
                <Radio className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMap}
                title="City Map (M)"
                className="p-2 bg-[#07111a]/88 hover:bg-[#122638] border border-[#00e5ff]/25 text-[#eef6f8] transition-colors cursor-pointer"
              >
                <Map className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                title="Mute / Unmute"
                className="p-2 bg-[#07111a]/88 hover:bg-[#122638] border border-[#00e5ff]/25 text-[#eef6f8] transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4 text-[#ff2e88]" /> : <Volume2 className="w-4 h-4 text-[#00e5ff]" />}
              </button>
              <button
                type="button"
                onClick={onTogglePause}
                title="Pause / Mission Log (Esc)"
                className="p-2 bg-[#07111a]/88 hover:bg-[#122638] border border-[#00e5ff]/25 text-[#eef6f8] transition-colors cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Health & Armour bars with explicit numeric readouts */}
          <div className="bg-[#07111a]/88 border border-[#00e5ff]/20 px-3 py-2 w-52 space-y-1.5">
            <div>
              <div className="flex justify-between text-[11px] font-mono-num text-[#eef6f8] mb-0.5">
                <span>HP</span>
                <span>
                  {hud.health}/{hud.maxHealth}
                </span>
              </div>
              <div className="w-full h-2 bg-[#1a2936]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, (hud.health / hud.maxHealth) * 100)}%`,
                    backgroundColor: hud.health < 30 ? palette.healthLow : palette.health,
                  }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[11px] font-mono-num text-[#9cb5c4] mb-0.5">
                <span>ARMOUR</span>
                <span>
                  {hud.armour}/{hud.maxArmour}
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#1a2936]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, (hud.armour / hud.maxArmour) * 100)}%`,
                    backgroundColor: palette.armour,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Wanted Stars (flashing red & blue, or calm steady highlight when reducedFlashing is enabled) */}
          {hud.wantedLevel > 0 && (
            <div className="flex items-center gap-1.5 bg-[#07111a]/90 border border-[#ff3b5c]/45 px-2.5 py-1">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = star <= hud.wantedLevel;
                return (
                  <span
                    key={star}
                    className={`text-base leading-none ${
                      active && !reducedFlashing ? 'animate-siren' : ''
                    }`}
                    style={
                      !active
                        ? { color: '#253746' }
                        : reducedFlashing
                          ? { color: palette.wantedSteady }
                          : undefined
                    }
                  >
                    ★
                  </span>
                );
              })}
            </div>
          )}

          {/* Weapon Selector OR Vehicle Speedometer */}
          {hud.inVehicle ? (
            <div className="bg-[#07111a]/88 border border-[#00e5ff]/25 px-3 py-1.5 text-right">
              <div className="text-[11px] font-pixel text-[#00e5ff]">{hud.vehicleName}</div>
              <div className="flex items-center justify-end gap-3 text-xs font-mono-num mt-0.5">
                <span className="text-[#eef6f8] font-bold">{hud.vehicleSpeedKmh} KM/H</span>
                <span className="text-[#8aa4b5]">HULL {hud.vehicleHpPct}%</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-end gap-1.5">
              <div className="flex flex-wrap justify-end items-center gap-1 max-w-xs pointer-events-auto bg-[#07111a]/88 border border-[#00e5ff]/20 p-1">
                {hud.unlockedWeapons.map((wid, idx) => {
                  const active = hud.weapon === wid;
                  return (
                    <button
                      key={wid}
                      type="button"
                      onClick={() => onSelectWeapon(wid)}
                      className={`px-2 py-1 text-[11px] font-mono-num transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#ff2e88] text-white font-bold'
                          : 'text-[#8aa4b5] hover:text-white'
                      }`}
                    >
                      {idx + 1}:{WEAPONS[wid].name.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
              <div className="bg-[#07111a]/84 border border-[#00e5ff]/20 px-2.5 py-1 flex items-center gap-2 text-[10px] font-mono-num text-[#9cb5c4]">
                <span>ROLL [{dodgeKeyLabel}/RMB]</span>
                <div className="w-12 h-1.5 bg-[#1a2936]">
                  <div
                    className="h-full transition-all duration-100"
                    style={{
                      width: `${Math.round((1 - (hud.dodgeCooldownPct ?? 0)) * 100)}%`,
                      backgroundColor: (hud.dodgeCooldownPct ?? 0) <= 0.02 ? palette.armour : palette.gold,
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM ROW: Circular Minimap (left) + Typewriter Mission Banner (center) */}
      <div className="flex items-end justify-between gap-4">
        {/* Circular Minimap with District Name (GDD Section 2.1) */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <div className="relative w-36 h-36 md:w-40 md:h-40 rounded-full overflow-hidden border-2 border-[#00e5ff]/60 bg-[#06131f] shadow-[0_0_24px_rgba(0,229,255,0.2)]">
            <CircularMinimap hud={hud} palette={palette} />
          </div>
          <div className="bg-[#07111a]/90 border border-[#00e5ff]/25 px-3 py-0.5 text-[11px] font-pixel text-[#00e5ff] tracking-wide">
            {hud.districtLabel}
          </div>
        </div>

        {/* Bottom-Centre Live Subtitles + Mission Text with Typewriter Effect + Prompt */}
        <div className="flex-1 flex flex-col items-center gap-2 max-w-2xl mx-auto mb-1">
          {subtitlesEnabled && hud.subtitleText && (
            <div className="w-full bg-[#040b12]/90 border-l-2 border-[#ffd166] px-4 py-2 text-center">
              {hud.subtitleSpeaker && (
                <span className="font-pixel text-[11px] text-[#ffd166] mr-2">
                  {hud.subtitleSpeaker}:
                </span>
              )}
              <span
                className={`text-[#eef6f8] ${
                  subtitleSize === 'large' ? 'text-base md:text-lg' : 'text-xs md:text-sm'
                }`}
              >
                {hud.subtitleText}
              </span>
            </div>
          )}

          {hud.nearbyPrompt && (
            <div className="bg-[#07111a]/90 border border-[#ffd166]/45 px-3.5 py-1 text-xs font-mono-num text-[#ffd166]">
              {hud.nearbyPrompt}
            </div>
          )}

          {typedObjective && (
            <div className="w-full bg-[#060f18]/92 border-t-2 border-[#00e5ff] px-5 py-2.5 text-center">
              <p className="text-sm md:text-[15px] font-medium text-[#eef6f8] tracking-wide">
                {typedObjective}
              </p>
            </div>
          )}
        </div>

        {/* Right balance spacer showing active weapon, clock, weather & radio freq quietly */}
        <div className="hidden md:flex flex-col items-end justify-end w-48 text-right text-[11px] font-mono-num text-[#8aa4b5]">
          <div style={{ color: weaponInfo.color }}>{weaponInfo.name}</div>
          <div>{hud.radioStation.freq} · {hud.radioStation.name}</div>
          {hud.clockLabel && hud.weatherLabel && (
            <div className="text-[#6d8a9c]">
              {hud.clockLabel} · {hud.weatherLabel} · {t(locale, 'hud.hp')} {hud.health}
            </div>
          )}
          {hud.rendererKind === 'webgl3d' && (
            <div className="text-[10px] text-[#00e5ff]/75">
              V: {VICE_CAMERA_PRESET_LABELS[hud.cameraPreset ?? 'chase_close']} · RMB Drag: Look
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const CircularMinimap: React.FC<{ hud: HudSnapshot; palette: AccessiblePalette }> = ({
  hud,
  palette,
}) => {
  // Zoomed local view centered on the player (radius ~950 world units)
  const scale = 0.082;
  const cx = 80;
  const cy = 80;

  const toMapX = (wx: number) => cx + (wx - hud.playerX) * scale;
  const toMapY = (wy: number) => cy + (wy - hud.playerY) * scale;

  // Clamp waypoint to rim if outside minimap circle
  let wpPin: { x: number; y: number } | null = null;
  if (hud.waypointX !== null && hud.waypointY !== null) {
    const dx = (hud.waypointX - hud.playerX) * scale;
    const dy = (hud.waypointY - hud.playerY) * scale;
    const dist = Math.hypot(dx, dy);
    const maxR = 68;
    if (dist > maxR) {
      wpPin = { x: cx + (dx / dist) * maxR, y: cy + (dy / dist) * maxR };
    } else {
      wpPin = { x: cx + dx, y: cy + dy };
    }
  }

  return (
    <svg viewBox="0 0 160 160" className="w-full h-full">
      {/* Sea background */}
      <rect width="160" height="160" fill="#071b29" />
      {/* Land mass */}
      <rect
        x={toMapX(180)}
        y={toMapY(250)}
        width={(BAY_EAST_X - 180) * scale}
        height={(SEA_START_Y - 250) * scale}
        fill="#122534"
      />
      {/* Roads */}
      {ROADS.map((r, i) => (
        <rect
          key={i}
          x={toMapX(r.x)}
          y={toMapY(r.y)}
          width={Math.max(2, r.w * scale)}
          height={Math.max(2, r.h * scale)}
          fill="#2d4759"
        />
      ))}

      {/* Blips (enemies, police, allies, reels) using accessible colourblind palette */}
      {hud.minimapBlips.map((b, idx) => {
        const bx = toMapX(b.x);
        const by = toMapY(b.y);
        if (Math.hypot(bx - cx, by - cy) > 74) return null;
        const fill =
          b.kind === 'enemy'
            ? palette.enemy
            : b.kind === 'police'
              ? palette.police
              : b.kind === 'ally'
                ? palette.ally
                : palette.target;
        return <circle key={idx} cx={bx} cy={by} r={b.kind === 'reel' ? 2.2 : 3.2} fill={fill} />;
      })}

      {/* Mission / Custom Waypoint */}
      {wpPin && (
        <g>
          <circle
            cx={wpPin.x}
            cy={wpPin.y}
            r="6.5"
            fill={hud.activeMissionTitle ? palette.waypointMission : palette.waypointCustom}
            fillOpacity="0.28"
          />
          <circle
            cx={wpPin.x}
            cy={wpPin.y}
            r="3.8"
            fill={hud.activeMissionTitle ? palette.waypointMission : palette.waypointCustom}
          />
        </g>
      )}

      {/* Player directional arrow at center */}
      <g transform={`translate(${cx}, ${cy}) rotate(${(hud.playerAngle * 180) / Math.PI})`}>
        <polygon points="7,0 -5,-4.5 -3,0 -5,4.5" fill="#ffffff" stroke="#06131f" strokeWidth="1" />
      </g>

      {/* North compass tick */}
      <text x="80" y="13" textAnchor="middle" fill="#8aa4b5" fontSize="8" fontFamily="JetBrains Mono, monospace">
        N
      </text>
    </svg>
  );
};
