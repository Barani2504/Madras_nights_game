import { AIRCRAFT_CHEAT_CODES } from '../world/chennaiAircraft';

/**
 * qaCheats.ts — Conflict-Free QA Cheat Registry (preserves existing aircraft cheats).
 *
 * Forbidden gameplay/UI keys avoided across all cheat strings:
 *   W, A, S, D, F, C, Q, R, H, M, O, E
 */

export type QaCheatAction =
  | 'summon_helicopter'
  | 'summon_aeroplane'
  | 'unlock_all_regions'
  | 'toggle_period'
  | 'max_stats';

export interface QaCheatEntry {
  readonly code: string;
  readonly action: QaCheatAction;
  readonly label: string;
}

export const QA_CHEAT_CODES: readonly QaCheatEntry[] = [
  ...AIRCRAFT_CHEAT_CODES.map((c) => ({
    code: c.code,
    action: (c.kind === 'helicopter' ? 'summon_helicopter' : 'summon_aeroplane') as QaCheatAction,
    label: c.label,
  })),
  { code: 'KNGT', action: 'unlock_all_regions', label: 'QA: Unlock All Chennai Regions' },
  { code: 'JNPX', action: 'toggle_period', label: 'QA: Toggle Era (1987 <-> 2026)' },
  { code: 'TYPU', action: 'max_stats', label: 'QA: Max Progression Stats' },
];

export const FORBIDDEN_CHEAT_KEYS = new Set(['W', 'A', 'S', 'D', 'F', 'C', 'Q', 'R', 'H', 'M', 'O', 'E']);

export function resolveQaCheat(buffer: string): QaCheatEntry | null {
  const upper = buffer.toUpperCase();
  for (const entry of QA_CHEAT_CODES) {
    if (upper.endsWith(entry.code)) return entry;
  }
  return null;
}
