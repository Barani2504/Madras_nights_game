import { useState } from 'react';
import { CHENNAI_CAMPAIGN_1987 } from '../game/missions/chennaiCampaign1987';
import {
  CHENNAI_FICTIONAL_TURF_ZONES,
  CHENNAI_PROPERTIES,
  computeDailyPropertyIncome,
  computeTurfDailyIncome,
} from '../game/systems/propertiesAndTurf';
import { CHENNAI_RADIO_STATIONS } from '../game/systems/radioAndWorldEvents';
import { computeCollectibleProgress } from '../game/systems/sideActivitiesAndCollectibles';
import type { PlayerProgressionStats } from '../game/systems/statsAndAppearance';
import type { FastTravelNode, FastTravelQuote } from '../game/world/fastTravel';

export type WorldModalTab = 'travel' | 'stats' | 'properties' | 'campaign' | 'radio';

interface ChennaiWorldModalProps {
  open: boolean;
  onClose: () => void;
  cashInr: number;
  period: '1987' | '2026';
  stats: PlayerProgressionStats;
  ownedPropertyIds: readonly string[];
  capturedTurfIds: readonly string[];
  collectibleIds: readonly string[];
  fastTravelOptions: Array<{ node: FastTravelNode; quote: FastTravelQuote }>;
  onFastTravel: (nodeId: string) => void;
  onGym: (activity: 'treadmill' | 'weights' | 'boxing') => void;
  onMeal: (meal: 'idli_sambar' | 'filter_coffee' | 'biryani' | 'street_bajji') => void;
  onBuyProperty: (propertyId: string) => void;
  onPinMission: (missionId: string) => void;
}

export function ChennaiWorldModal(props: ChennaiWorldModalProps) {
  const [tab, setTab] = useState<WorldModalTab>('travel');
  const [stationIdx, setStationIdx] = useState(0);
  if (!props.open) return null;

  const propIncome = computeDailyPropertyIncome(props.ownedPropertyIds);
  const turfIncome = computeTurfDailyIncome(props.capturedTurfIds);
  const colProg = computeCollectibleProgress(props.collectibleIds);
  const activeStation = CHENNAI_RADIO_STATIONS[stationIdx] ?? CHENNAI_RADIO_STATIONS[0];

  const tabs: Array<{ id: WorldModalTab; label: string }> = [
    { id: 'travel', label: 'Fast Travel' },
    { id: 'stats', label: 'Stats & Gym' },
    { id: 'properties', label: 'Properties & Turf' },
    { id: 'campaign', label: '1987 Campaign (36)' },
    { id: 'radio', label: 'Radio & Items' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-3">
      <div className="w-full max-w-3xl max-h-[82vh] flex flex-col rounded-xl border border-cyan-400/35 bg-[#070d16]/95 text-[#f2f6fa] shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div>
            <h2 className="text-sm font-display uppercase tracking-wider text-cyan-300">
              Greater Chennai City Hub · {props.period === '2026' ? '2026 Modern' : '1987 Madras'}
            </h2>
            <p className="text-[11px] text-slate-400 font-mono-num">
              Cash: ₹{props.cashInr.toLocaleString()} · Daily Income: ₹{(propIncome + turfIncome).toLocaleString()} · Collectibles: {colProg.totalCollected}/{colProg.totalAvailable}
            </p>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="flex gap-1.5 px-4 py-2 border-b border-white/10 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                tab === t.id ? 'bg-cyan-400 text-[#04101a] font-semibold' : 'bg-white/5 hover:bg-white/10 text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto mn-scroll p-4 space-y-2.5 text-xs">
          {tab === 'travel' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {props.fastTravelOptions.map(({ node, quote }) => (
                <div key={node.id} className="p-2.5 rounded-lg border border-white/10 bg-white/5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 truncate">{node.nameEn}</div>
                    <div className="text-[10px] text-cyan-300/80 font-tamil truncate">{node.nameTa}</div>
                    <div className="text-[10px] text-slate-400 font-mono-num uppercase">
                      {node.mode.replace('_', ' ')} · {quote.distanceKm} km · ₹{quote.fareInr}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!quote.allowed}
                    onClick={() => {
                      props.onFastTravel(node.id);
                      props.onClose();
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold shrink-0 ${
                      quote.allowed
                        ? 'bg-cyan-400 hover:bg-cyan-300 text-[#04101a] cursor-pointer'
                        : 'bg-white/10 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {quote.allowed ? 'Go' : 'Locked'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'stats' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ['Fitness', props.stats.fitness, 'bg-emerald-400'],
                    ['Muscle', props.stats.muscle, 'bg-amber-400'],
                    ['Stamina', props.stats.stamina, 'bg-cyan-400'],
                    ['Driving', props.stats.drivingSkill, 'bg-sky-400'],
                    ['Weapons', props.stats.weaponSkill, 'bg-rose-400'],
                    ['Respect', props.stats.respect, 'bg-fuchsia-400'],
                  ] as const
                ).map(([label, val, color]) => (
                  <div key={label} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>{label}</span>
                      <span className="font-mono-num">{val}/100</span>
                    </div>
                    <div className="h-2 rounded bg-white/10 overflow-hidden">
                      <div className={`h-full ${color}`} style={{ width: `${Math.min(100, Math.max(0, val))}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {(['treadmill', 'weights', 'boxing'] as const).map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => props.onGym(act)}
                    className="px-3 py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 capitalize cursor-pointer"
                  >
                    Gym: {act}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['idli_sambar', 'Idli Sambar (₹12)'],
                    ['filter_coffee', 'Filter Coffee (₹5)'],
                    ['biryani', 'Biryani (₹35)'],
                    ['street_bajji', 'Street Bajji (₹8)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => props.onMeal(id)}
                    className="px-3 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'properties' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CHENNAI_PROPERTIES.map((p) => {
                  const owned = props.ownedPropertyIds.includes(p.id);
                  return (
                    <div key={p.id} className="p-2.5 rounded-lg border border-white/10 bg-white/5 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold">{p.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono-num">
                          {p.kind.replace('_', ' ')} · +₹{p.dailyIncomeInr}/day · Garage {p.garageCapacity}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={owned || props.cashInr < p.priceInr}
                        onClick={() => props.onBuyProperty(p.id)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold shrink-0 ${
                          owned
                            ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                            : props.cashInr >= p.priceInr
                              ? 'bg-amber-400 hover:bg-amber-300 text-[#120b00] cursor-pointer'
                              : 'bg-white/10 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {owned ? 'Owned' : `₹${p.priceInr.toLocaleString()}`}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="pt-2 border-t border-white/10">
                <div className="text-[11px] uppercase tracking-wider text-pink-300 mb-1.5">
                  Fictional Turf Zones (Real Locations Only)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {CHENNAI_FICTIONAL_TURF_ZONES.map((z) => {
                    const held = props.capturedTurfIds.includes(z.id);
                    return (
                      <div key={z.id} className="px-2.5 py-1.5 rounded bg-white/5 border border-white/10 flex justify-between">
                        <span>{z.factionName}</span>
                        <span className={held ? 'text-emerald-300' : 'text-pink-300'}>
                          {held ? `Held (+₹${z.passiveIncomeInr})` : `${z.wavesToCapture} waves`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'campaign' && (
            <div className="space-y-1.5">
              {CHENNAI_CAMPAIGN_1987.map((m) => (
                <div key={m.id} className="p-2 rounded-lg border border-white/10 bg-white/5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 truncate">
                      Ch.{m.chapter} · {m.title}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {m.style.replace('_', ' ')} · ₹{m.rewardInr.toLocaleString()} · {m.goldCriteria}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      props.onPinMission(m.id);
                      props.onClose();
                    }}
                    className="px-2.5 py-1 rounded bg-cyan-400/20 hover:bg-cyan-400/40 border border-cyan-300/40 text-cyan-200 text-[11px] shrink-0 cursor-pointer"
                  >
                    Pin
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'radio' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg border border-cyan-400/30 bg-cyan-500/10">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-semibold text-cyan-200">{activeStation.name}</span>
                  <span className="font-mono-num text-[11px] text-cyan-300">{activeStation.frequency}</span>
                </div>
                <div className="text-[11px] text-slate-200 mb-1">DJ: {activeStation.djName} — “{activeStation.banterLines[0]}”</div>
                <div className="text-[10px] text-amber-300/90">Ad: {activeStation.fictionalAds[0]}</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CHENNAI_RADIO_STATIONS.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStationIdx(idx)}
                    className={`px-2.5 py-1 rounded text-[11px] cursor-pointer ${
                      idx === stationIdx ? 'bg-cyan-400 text-[#04101a] font-semibold' : 'bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    {st.frequency}
                  </button>
                ))}
              </div>
              <div className="pt-2 border-t border-white/10 text-[11px] text-slate-300 space-y-1">
                <div>Collectibles: <span className="font-mono-num text-cyan-300">{colProg.totalCollected} / {colProg.totalAvailable}</span> (posters, kolam murals, bell plaques, temple lamps)</div>
                <div className="text-slate-400">
                  Cheats: <span className="font-mono-num text-amber-300">BUZZ</span> Heli ·{' '}
                  <span className="font-mono-num text-amber-300">ZULU</span> Jet ·{' '}
                  <span className="font-mono-num text-amber-300">KNGT</span> Unlock Regions ·{' '}
                  <span className="font-mono-num text-amber-300">JNPX</span> Toggle Era ·{' '}
                  <span className="font-mono-num text-amber-300">TYPU</span> Max Stats
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
