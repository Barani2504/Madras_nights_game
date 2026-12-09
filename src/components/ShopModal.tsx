import React, { useEffect } from 'react';
import { Car, Check, Shield, Shirt, Sparkles, Wrench, X, Save, Crosshair } from 'lucide-react';
import { KaiOutfitId, ShopEntrance, VehicleKind, WeaponId } from '../game/types';
import { VEHICLE_SPECS } from '../game/worldData';

export interface ShopViewState {
  cash: number;
  hp: number;
  maxHp: number;
  armour: number;
  maxArmour: number;
  wantedLevel: number;
  unlockedWeapons: WeaponId[];
  storedVehicles: VehicleKind[];
  ownedOutfits: KaiOutfitId[];
  equippedOutfit: KaiOutfitId;
  activeVehicle: {
    kind: VehicleKind;
    name: string;
    hpPct: number;
    tiresPopped: boolean;
    turboTuned: boolean;
  } | null;
}

interface ShopModalProps {
  shop: ShopEntrance;
  state: ShopViewState;
  onClose: () => void;
  onSafehouseSave: () => void;
  onStoreVehicle: () => void;
  onRetrieveVehicle: (kind: VehicleKind) => void;
  onBuyWeaponItem: (
    item: 'pipe' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'grenade' | 'armour' | 'medkit'
  ) => void;
  onGarageService: (service: 'repair' | 'respray' | 'turbo') => void;
  onSelectOutfit: (outfitId: KaiOutfitId, cost: number) => void;
}

const WEAPON_CATALOG: Array<{
  id: 'pipe' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'grenade' | 'armour' | 'medkit';
  name: string;
  desc: string;
  cost: number;
  weaponId?: WeaponId;
}> = [
  { id: 'pipe', name: 'Iron Dock Pipe', desc: 'Heavy close-range melee hitter', cost: 150, weaponId: 'pipe' },
  { id: 'pistol', name: '9mm Service Pistol', desc: 'Reliable semi-auto sidearm', cost: 450, weaponId: 'pistol' },
  { id: 'shotgun', name: 'Dockyard Pump Shotgun', desc: '6-pellet close-quarters street clearer', cost: 850, weaponId: 'shotgun' },
  { id: 'smg', name: 'Port SMG', desc: 'High-fire-rate rapid street sweeper', cost: 1100, weaponId: 'smg' },
  { id: 'molotov', name: 'Kerosene Molotov', desc: 'Thrown incendiary bottle leaving burning puddles', cost: 350, weaponId: 'molotov' },
  { id: 'grenade', name: 'Harbour Frag Grenade', desc: 'Bouncing timed explosive with wide blast radius', cost: 500, weaponId: 'grenade' },
  { id: 'armour', name: 'Kevlar Street Vest', desc: 'Restores Armour to 100%', cost: 250 },
  { id: 'medkit', name: 'Monsoon Medkit', desc: 'Restores Health to 100%', cost: 120 },
];

const OUTFIT_CATALOG: Array<{
  id: KaiOutfitId;
  name: string;
  desc: string;
  cost: number;
  swatches: [string, string, string];
}> = [
  {
    id: 'kai',
    name: 'Harbour Cyan Jacket',
    desc: 'Kai’s signature 1987 coastal windbreaker',
    cost: 0,
    swatches: ['#00e5ff', '#00a3c4', '#16283b'],
  },
  {
    id: 'kai_pink',
    name: 'Film Street Neon',
    desc: 'Hot-pink marquee jacket & midnight denim',
    cost: 300,
    swatches: ['#ff2e88', '#b81d68', '#23163b'],
  },
  {
    id: 'kai_amber',
    name: 'Sunset Monsoon Gold',
    desc: 'Warm streetlamp amber blazer for Marina Hills',
    cost: 350,
    swatches: ['#ffd166', '#ff9e3d', '#16283b'],
  },
  {
    id: 'kai_stealth',
    name: 'Midnight Dock Stealth',
    desc: 'Low-profile slate tactical coat for night runs',
    cost: 500,
    swatches: ['#506c85', '#2a4159', '#09111c'],
  },
];

export const ShopModal: React.FC<ShopModalProps> = ({
  shop,
  state,
  onClose,
  onSafehouseSave,
  onStoreVehicle,
  onRetrieveVehicle,
  onBuyWeaponItem,
  onGarageService,
  onSelectOutfit,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const HeaderIcon =
    shop.kind === 'safehouse'
      ? Save
      : shop.kind === 'weapon'
        ? Crosshair
        : shop.kind === 'garage'
          ? Wrench
          : Shirt;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#030810]/85">
      <div
        className="w-full max-w-2xl bg-[#0a1520] border shadow-[0_0_50px_rgba(0,0,0,0.8)] flex flex-col max-h-[86vh]"
        style={{ borderColor: `${shop.accent}70` }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-4 px-6 py-4 border-b"
          style={{ borderColor: `${shop.accent}35` }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 flex items-center justify-center border shrink-0"
              style={{ borderColor: shop.accent, backgroundColor: `${shop.accent}18`, color: shop.accent }}
            >
              <HeaderIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-pixel text-base md:text-lg text-[#eef6f8] truncate">{shop.name}</div>
              <div className="text-xs text-[#8aa4b5] truncate">{shop.subtitle}</div>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <div className="text-[10px] font-mono-num text-[#8aa4b5] uppercase">Cash</div>
              <div className="font-mono-num text-base font-bold text-[#ffd166]">
                ₹{state.cash.toLocaleString('en-IN')}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Leave shop"
              className="p-2 text-[#8aa4b5] hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto mn-scroll space-y-5">
          {/* ================= SAFEHOUSE ================= */}
          {shop.kind === 'safehouse' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-[#0f1f2e] border border-[#00e5ff]/25">
                <div>
                  <div className="font-pixel text-xs text-[#00e5ff] mb-1">REST &amp; SAVE PROGRESS</div>
                  <div className="text-xs text-[#9cb5c4]">
                    Saves bankroll, missions, garage rides, restores Health to 100%, and cools off police heat.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSafehouseSave}
                  className="px-5 py-2.5 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-xs cursor-pointer whitespace-nowrap"
                >
                  Save &amp; Rest
                </button>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-pixel text-xs text-[#ffd166]">
                    GARAGE STORAGE ({state.storedVehicles.length}/4 SLOTS)
                  </div>
                  {state.activeVehicle && (
                    <button
                      type="button"
                      onClick={onStoreVehicle}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-[11px] cursor-pointer whitespace-nowrap"
                    >
                      <Car className="w-3.5 h-3.5" />
                      <span>Store {state.activeVehicle.name}</span>
                    </button>
                  )}
                </div>

                {!state.activeVehicle && (
                  <div className="text-xs text-[#8aa4b5]">
                    Drive or park any vehicle near Gears’ Garage entrance to store it in your bay.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {state.storedVehicles.map((kind, idx) => {
                    const spec = VEHICLE_SPECS[kind];
                    return (
                      <div
                        key={`${kind}-${idx}`}
                        className="flex items-center justify-between gap-3 p-3.5 bg-[#0e1c2b] border border-[#00e5ff]/20"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#eef6f8] truncate">{spec.name}</div>
                          <div className="text-[11px] font-mono-num text-[#8aa4b5]">
                            TOP {Math.round(spec.maxSpeed * 0.28)} KM/H · HP {spec.maxHp}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRetrieveVehicle(kind)}
                          className="px-3 py-1.5 bg-[#122638] hover:bg-[#1a3750] border border-[#00e5ff]/35 text-[#00e5ff] font-pixel text-[11px] cursor-pointer whitespace-nowrap"
                        >
                          Roll Out
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ================= WEAPON SHOP ================= */}
          {shop.kind === 'weapon' && (
            <div className="space-y-2.5">
              <div className="text-xs text-[#9cb5c4] mb-3 flex items-center gap-4">
                <span>
                  HP: <strong className="text-[#eef6f8]">{state.hp}/{state.maxHp}</strong>
                </span>
                <span>
                  ARMOUR: <strong className="text-[#00e5ff]">{state.armour}/{state.maxArmour}</strong>
                </span>
              </div>
              {WEAPON_CATALOG.map((item) => {
                const owned = item.weaponId ? state.unlockedWeapons.includes(item.weaponId) : false;
                const fullStat =
                  (item.id === 'armour' && state.armour >= state.maxArmour) ||
                  (item.id === 'medkit' && state.hp >= state.maxHp);
                const canAfford = state.cash >= item.cost;
                const disabled = owned || fullStat || !canAfford;

                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 p-3.5 bg-[#0e1c2b] border border-[#ff2e88]/20"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#eef6f8]">{item.name}</div>
                      <div className="text-xs text-[#8aa4b5]">{item.desc}</div>
                    </div>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onBuyWeaponItem(item.id)}
                      className={`px-4 py-2 font-pixel text-xs whitespace-nowrap shrink-0 ${
                        owned || fullStat
                          ? 'bg-[#122334] text-[#10b981] cursor-default'
                          : canAfford
                            ? 'bg-[#ff2e88] hover:bg-[#ff4796] text-white cursor-pointer'
                            : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                      }`}
                    >
                      {owned ? 'OWNED' : fullStat ? 'FULL' : `₹${item.cost}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* ================= GARAGE MOD SHOP ================= */}
          {shop.kind === 'garage' && (
            <div className="space-y-4">
              {!state.activeVehicle ? (
                <div className="p-6 text-center bg-[#0e1c2b] border border-[#ff9e3d]/30 text-sm text-[#9cb5c4]">
                  Drive or park a vehicle outside Marina Custom Garage to repair tires, respray plates, or install Gears’ Turbo Tune.
                </div>
              ) : (
                <>
                  <div className="p-4 bg-[#0f1f2e] border border-[#ff9e3d]/30 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-pixel text-xs text-[#ff9e3d]">{state.activeVehicle.name}</div>
                      <div className="text-xs text-[#9cb5c4] mt-1">
                        Body Integrity: <strong className="text-[#eef6f8]">{state.activeVehicle.hpPct}%</strong>
                        {state.activeVehicle.tiresPopped && (
                          <span className="ml-2 text-[#ff3b5c] font-semibold">· TIRES PUNCTURED</span>
                        )}
                        {state.activeVehicle.turboTuned && (
                          <span className="ml-2 text-[#00e5ff] font-semibold">· TURBO TUNED</span>
                        )}
                      </div>
                    </div>
                    {state.wantedLevel > 0 && (
                      <div className="text-xs font-mono-num text-[#ff2e88]">
                        WANTED ★{state.wantedLevel}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-4 p-3.5 bg-[#0e1c2b] border border-[#ff9e3d]/20">
                      <div>
                        <div className="text-sm font-semibold text-[#eef6f8] flex items-center gap-1.5">
                          <Wrench className="w-4 h-4 text-[#ff9e3d]" />
                          <span>Full Body Repair &amp; Fresh Tires</span>
                        </div>
                        <div className="text-xs text-[#8aa4b5]">Restores 100% hull HP and replaces spike-punctured tires</div>
                      </div>
                      <button
                        type="button"
                        disabled={state.cash < 120}
                        onClick={() => onGarageService('repair')}
                        className={`px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                          state.cash >= 120
                            ? 'bg-[#ff9e3d] hover:bg-[#ffb05c] text-[#04101a] cursor-pointer'
                            : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                        }`}
                      >
                        ₹120
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 p-3.5 bg-[#0e1c2b] border border-[#00e5ff]/25">
                      <div>
                        <div className="text-sm font-semibold text-[#eef6f8] flex items-center gap-1.5">
                          <Shield className="w-4 h-4 text-[#00e5ff]" />
                          <span>Midnight Respray &amp; Fake Plates</span>
                        </div>
                        <div className="text-xs text-[#8aa4b5]">Repairs vehicle + wipes all Wanted stars immediately</div>
                      </div>
                      <button
                        type="button"
                        disabled={state.cash < 300}
                        onClick={() => onGarageService('respray')}
                        className={`px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                          state.cash >= 300
                            ? 'bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] cursor-pointer'
                            : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                        }`}
                      >
                        ₹300
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 p-3.5 bg-[#0e1c2b] border border-[#ff2e88]/25">
                      <div>
                        <div className="text-sm font-semibold text-[#eef6f8] flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-[#ff2e88]" />
                          <span>Stage-2 Turbocharger Tune</span>
                        </div>
                        <div className="text-xs text-[#8aa4b5]">+15% top speed and +18% acceleration on this vehicle</div>
                      </div>
                      <button
                        type="button"
                        disabled={state.activeVehicle.turboTuned || state.cash < 650}
                        onClick={() => onGarageService('turbo')}
                        className={`px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                          state.activeVehicle.turboTuned
                            ? 'bg-[#122334] text-[#10b981] cursor-default'
                            : state.cash >= 650
                              ? 'bg-[#ff2e88] hover:bg-[#ff4796] text-white cursor-pointer'
                              : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                        }`}
                      >
                        {state.activeVehicle.turboTuned ? 'INSTALLED' : '₹650'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================= CLOTHING SHOP ================= */}
          {shop.kind === 'clothing' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {OUTFIT_CATALOG.map((outfit) => {
                const owned = state.ownedOutfits.includes(outfit.id);
                const equipped = state.equippedOutfit === outfit.id;
                const canAfford = state.cash >= outfit.cost;

                return (
                  <div
                    key={outfit.id}
                    className={`p-4 bg-[#0e1c2b] border flex flex-col justify-between gap-3 ${
                      equipped ? 'border-[#ffd166]' : 'border-[#ffd166]/20'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="text-sm font-semibold text-[#eef6f8]">{outfit.name}</div>
                        <div className="flex items-center gap-1">
                          {outfit.swatches.map((hex, i) => (
                            <span
                              key={i}
                              className="w-3.5 h-3.5 border border-white/25 inline-block"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="text-xs text-[#8aa4b5]">{outfit.desc}</div>
                    </div>

                    <button
                      type="button"
                      disabled={equipped || (!owned && !canAfford)}
                      onClick={() => onSelectOutfit(outfit.id, outfit.cost)}
                      className={`w-full py-2 font-pixel text-xs flex items-center justify-center gap-1.5 ${
                        equipped
                          ? 'bg-[#122334] text-[#ffd166] cursor-default'
                          : owned
                            ? 'bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] cursor-pointer'
                            : canAfford
                              ? 'bg-[#ff2e88] hover:bg-[#ff4796] text-white cursor-pointer'
                              : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>EQUIPPED</span>
                        </>
                      ) : owned ? (
                        <span>WEAR OUTFIT</span>
                      ) : (
                        <span>BUY · ₹{outfit.cost}</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[#00e5ff]/15 flex items-center justify-between text-xs text-[#8aa4b5]">
          <span>Press F or Esc to step back onto the street</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#122334] hover:bg-[#1a324a] text-[#eef6f8] font-pixel text-xs cursor-pointer"
          >
            Exit
          </button>
        </div>
      </div>
    </div>
  );
};
