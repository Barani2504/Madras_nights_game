import { DistrictId, LocaleId, TextSpeed } from './types';

export const LOCALE_LABELS: Record<LocaleId, string> = {
  en: 'English',
  ta: 'தமிழ் (Tamil)',
  hi: 'हिन्दी (Hindi)',
};

export interface TextSpeedConfig {
  intervalMs: number;
  charsPerTick: number;
  instant: boolean;
}

export function getTextSpeedConfig(speed: TextSpeed = 'normal'): TextSpeedConfig {
  switch (speed) {
    case 'slow':
      return { intervalMs: 38, charsPerTick: 1, instant: false };
    case 'fast':
      return { intervalMs: 14, charsPerTick: 4, instant: false };
    case 'instant':
      return { intervalMs: 0, charsPerTick: 9999, instant: true };
    case 'normal':
    default:
      return { intervalMs: 22, charsPerTick: 2, instant: false };
  }
}

export const STRINGS_EN = {
  // Title Screen
  'title.eyebrow': 'MARINA COAST · 1987 · NEON MONSOON',
  'title.soundOn': 'Sound On',
  'title.soundOff': 'Sound Off',
  'title.blurb':
    'Six years after the Sundari Dock ambush, getaway driver Kai Devaraj walks out into a rain-soaked port city owned by The Maharaja. Five acts, 25 missions, four neon districts.',
  'title.continueStory': 'Continue Story',
  'title.startGame': 'Start Game',
  'title.newGame': 'New Game',
  'title.freeRoam': 'Free Roam',
  'title.controls':
    'WASD Move / Drive · Mouse Aim & Fire · C / RMB Dodge Roll · Space Drift · F Vehicle / Shop · R Radio · M Map · Esc Pause',
  'title.pressEnter': 'Press Enter to Start',

  // Districts
  'district.harbour_row': 'Harbour Row',
  'district.old_town': 'Old Town',
  'district.film_street': 'Film Street',
  'district.marina_hills': 'Marina Hills',
  'district.harbour_row.sub': 'Docks, warehouses, the lighthouse, fish market',
  'district.old_town.sub': "Narrow lanes, bazaars, Zafar's territory",
  'district.film_street.sub': 'Cinemas, nightclubs, Radio Marina — the neon heart',
  'district.marina_hills.sub': "Wealthy residences, Commissioner's villa, sea-front",

  // HUD
  'hud.sideJob': 'SIDE JOB',
  'hud.act': 'ACT {act}',
  'hud.freeRoam': 'FREE ROAM',
  'hud.reels': 'REELS',
  'hud.jumps': 'JUMPS',
  'hud.hp': 'HP',
  'hud.armour': 'ARMOUR',
  'hud.goldPrefix': '★ GOLD:',
  'hud.stealthHidden': 'STEALTH · HIDDEN',
  'hud.stealthSuspicious': 'SUSPICIOUS',
  'hud.stealthAlert': 'GUARD ALERT!',
  'hud.escortPrefix': 'ESCORT · {name}',
  'hud.rollLabel': 'ROLL [C/RMB]',
  'hud.hull': 'HULL {pct}%',
  'hud.time': 'TIME {time}',

  // Cutscenes
  'cutscene.skip': 'Skip Scene (Esc)',
  'cutscene.continue': 'Click or press Space to continue',
  'cutscene.begin': 'Click or press Space to begin',
  'cutscene.reveal': 'Click to reveal full line',
  'cutscene.subtitlesOffHint': 'Subtitles hidden — enable in Settings to view dialogue captions',

  // Pause Modal
  'pause.tabMissions': 'Mission Log',
  'pause.tabMap': 'City Map',
  'pause.tabSettings': 'Settings',
  'pause.resume': 'Resume',
  'pause.complete': '{pct}% Complete',
  'pause.trackerTitle': 'MARINA COMPLETION TRACKER',
  'pause.trackerBreakdown':
    'Story 40% · Side Activities 15% · Film Reels 15% · Stunt Jumps 15% · Gold Medals 15%',
  'pause.storyCampaign': 'Story Campaign (25)',
  'pause.sideActivities': 'Side Activities ({count})',
  'pause.unlockAll': 'Unlock All 25 Chapters (Chapter Select)',
  'pause.switchFreeRoam': 'Switch to Free Roam',
  'pause.play': 'Play',
  'pause.replay': 'Replay',
  'pause.start': 'Start',
  'pause.mapHint': 'Click anywhere on the map to set a golden GPS waypoint',
  'pause.clearWaypoint': 'Clear Waypoint',
  'pause.fourDistricts': 'FOUR DISTRICTS OF MARINA',
  'pause.shopsSafehouse': 'SHOPS & SAFEHOUSE',
  'pause.quickPins': 'QUICK GPS PINS',

  // Settings
  'settings.visualHeader': 'VISUAL & WEATHER',
  'settings.crtTitle': 'CRT Broadcast Shader',
  'settings.rendererTitle': 'Graphics Renderer',
  'settings.rainTitle': 'Monsoon Rain Intensity',
  'settings.audioHeader': 'AUDIO & RADIO',
  'settings.masterAudio': 'Master Audio',
  'settings.radioMusic': 'FM Radio & Adaptive Score',
  'settings.storyHeader': 'STORY, SUBTITLES & LANGUAGE',
  'settings.subtitlesTitle': 'Gameplay & Cutscene Subtitles',
  'settings.subtitlesDesc': 'Show live radio callouts, boss taunts, and cutscene dialogue text',
  'settings.subtitleSizeTitle': 'Subtitle Size',
  'settings.subtitleSizeDesc': 'Adjust readability for live captions and story dialogue',
  'settings.textSpeedTitle': 'Dialogue Text Speed',
  'settings.textSpeedDesc': 'Typewriter reveal pace during story cutscenes',
  'settings.languageTitle': 'Display Language (i18n)',
  'settings.languageDesc': 'English complete; Tamil & Hindi UI tables ready for localization',
  'settings.returnTitle': 'Return to Title Screen',
  'settings.resetSave': 'Reset Save Data',
  'settings.on': 'ON',
  'settings.off': 'OFF',
  'settings.active': 'ACTIVE',
  'settings.muted': 'MUTED',

  // Result Overlays
  'result.missionPassed': 'MISSION PASSED',
  'result.missionFailed': 'MISSION FAILED',
  'result.sideComplete': 'SIDE ACTIVITY COMPLETE',
  'result.missionOf': 'MISSION {num} OF 25',
  'result.rewardTally': 'REWARD TALLY',
  'result.goldEarned': '★ GOLD MEDAL EARNED · +₹500 BONUS',
  'result.goldTarget': 'GOLD TARGET: {desc}',
  'result.weaponUnlocked': 'WEAPON UNLOCKED: {name}',
  'result.nextMission': 'Next Mission',
  'result.continueFreeRoam': 'Continue Free Roam',
  'result.retryCheckpoint': 'Retry Checkpoint',
  'result.restartMission': 'Restart Mission',
  'result.retryMission': 'Retry Mission',
  'result.wakeHospital': 'Wake at Hospital',
  'result.releasePolice': 'Release at Police Station',
  'result.returnFreeRoam': 'Return to Free Roam',
  'result.wastedDesc':
    'Marina General Hospital patched you up before the monsoon washed out the streets (₹100 medical bill).',
  'result.bustedDesc':
    "Inspector Rao's squad booked you at Harbour Police Depot. Gears posted ₹150 bail at the front desk.",
  'result.failedDefault': 'Mission objective failed before completion.',

  // Finale
  'finale.eyebrow': 'DAWN OVER MARINA BAY · CANONICAL ENDING',
  'finale.title': 'THE LAST BROADCAST',
  'finale.chooseEpilogue': "CHOOSE KAI'S EPILOGUE",
  'finale.driveOut': 'DRIVE INTO THE DAWN',
  'finale.stayRebuild': 'STAY & REBUILD MARINA',
  'finale.returnRoam': 'Return to Marina (Free Roam)',

  // Ambient Radio Subtitles
  'radio.sub.radio_marina':
    'Meena (Radio Marina 98.4): "Rain is rolling past Sundari Pier tonight, Marina. Stay dry, stay sharp."',
  'radio.sub.film_street':
    'DJ Prakash (Film Street FM 101.2): "Neon is burning bright down Regal Cinema — spinning 1987 synth disco!"',
  'radio.sub.harbour_bass':
    'DJ Kaveri (Harbour Bass 93.5): "Heavy monsoon swells on the docks. Watch your mirrors on Coastal Road."',
  'radio.sub.off': 'Radio switched off — coastal monsoon ambience active.',
} as const;

export type I18nKey = keyof typeof STRINGS_EN;

/**
 * Tamil (தமிழ்) localization table — ready for full translation pass.
 * Any missing key gracefully falls back to English.
 */
export const STRINGS_TA: Partial<Record<I18nKey, string>> = {
  'title.eyebrow': 'மரீனா கடற்கரை · 1987 · நியான் பருவமழை',
  'title.soundOn': 'ஒலி இயக்கம்',
  'title.soundOff': 'ஒலி நிறுத்தம்',
  'title.continueStory': 'கதையைத் தொடரவும்',
  'title.startGame': 'விளையாட்டைத் தொடங்கு',
  'title.newGame': 'புதிய விளையாட்டு',
  'title.freeRoam': 'சுதந்திரப் பயணம்',
  'title.pressEnter': 'தொடங்க Enter அழுத்தவும்',
  'district.harbour_row': 'துறைமுக வீதி',
  'district.old_town': 'பழைய நகரம்',
  'district.film_street': 'திரைப்பட வீதி',
  'district.marina_hills': 'மரீனா மலைப்பகுதி',
  'cutscene.skip': 'காட்சியைத் தவிர் (Esc)',
  'pause.tabMissions': 'பணிகள்',
  'pause.tabMap': 'நகர வரைபடம்',
  'pause.tabSettings': 'அமைப்புகள்',
  'pause.resume': 'தொடரவும்',
  'result.missionPassed': 'பணி வெற்றி',
  'result.missionFailed': 'பணி தோல்வி',
  'result.nextMission': 'அடுத்த பணி',
  'result.retryCheckpoint': 'சோதனைச்சாவடியில் தொடரு',
  'settings.storyHeader': 'கதை, துணைத்தலைப்பு & மொழி',
};

/**
 * Hindi (हिन्दी) localization table — ready for full translation pass.
 * Any missing key gracefully falls back to English.
 */
export const STRINGS_HI: Partial<Record<I18nKey, string>> = {
  'title.eyebrow': 'मरीना तट · 1987 · नियॉन मानसून',
  'title.soundOn': 'ध्वनि चालू',
  'title.soundOff': 'ध्वनि बंद',
  'title.continueStory': 'कहानी जारी रखें',
  'title.startGame': 'खेल शुरू करें',
  'title.newGame': 'नया खेल',
  'title.freeRoam': 'फ्री रोम',
  'title.pressEnter': 'शुरू करने के लिए Enter दबाएँ',
  'district.harbour_row': 'हार्बर रो',
  'district.old_town': 'ओल्ड टाउन',
  'district.film_street': 'फिल्म स्ट्रीट',
  'district.marina_hills': 'मरीना हिल्स',
  'cutscene.skip': 'दृश्य छोड़ें (Esc)',
  'pause.tabMissions': 'मिशन लॉग',
  'pause.tabMap': 'शहर का नक्शा',
  'pause.tabSettings': 'सेटिंग्स',
  'pause.resume': 'जारी रखें',
  'result.missionPassed': 'मिशन सफल',
  'result.missionFailed': 'मिशन विफल',
  'result.nextMission': 'अगला मिशन',
  'result.retryCheckpoint': 'चेकपॉइंट से फिर कोशिश करें',
  'settings.storyHeader': 'कहानी, उपशीर्षक और भाषा',
};

const TABLES: Record<LocaleId, Partial<Record<I18nKey, string>>> = {
  en: STRINGS_EN,
  ta: STRINGS_TA,
  hi: STRINGS_HI,
};

export function t(
  locale: LocaleId | undefined,
  key: I18nKey,
  params?: Record<string, string | number>
): string {
  const activeLocale = locale ?? 'en';
  let str = TABLES[activeLocale]?.[key] ?? STRINGS_EN[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function getDistrictLabel(locale: LocaleId | undefined, district: DistrictId): string {
  return t(locale, `district.${district}` as I18nKey);
}

export function getDistrictSubtitle(locale: LocaleId | undefined, district: DistrictId): string {
  return t(locale, `district.${district}.sub` as I18nKey);
}

export function getMissingLocaleKeys(locale: LocaleId): I18nKey[] {
  const table = TABLES[locale];
  return (Object.keys(STRINGS_EN) as I18nKey[]).filter((k) => !table[k]);
}
