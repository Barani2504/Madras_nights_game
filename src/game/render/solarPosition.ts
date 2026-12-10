/**
 * Astronomical Solar & Lunar Position Calculator for Madras (Chennai), India — 1987
 *
 * Uses the NOAA / Jean Meeus simplified solar equations:
 *  - Latitude:  13.0827° N
 *  - Longitude: 80.2707° E
 *  - Timezone:  IST (UTC +5:30)
 *  - Default Date: 15 October 1987 (Northeast Monsoon season, Day-of-Year 288)
 *
 * World coordinate convention in ThreeRenderer:
 *  - +X = East (Bay of Bengal coast, sunrise rises over the eastern bay)
 *  - -X = West (inland Mount Road / Kodambakkam, sunset drops behind the city)
 *  - +Z = South (Marina Beach south sea)
 *  - -Z = North (George Town / Parry's Corner)
 *  - +Y = Up (zenith)
 */

export const MADRAS_LAT_DEG = 13.0827;
export const MADRAS_LON_DEG = 80.2707;
export const MADRAS_TZ_OFFSET_HOURS = 5.5; // IST UTC+5:30
export const MADRAS_DEFAULT_DAY_OF_YEAR = 288; // 15 October 1987 (NE Monsoon)

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export interface SolarPosition {
  /** Altitude angle above horizon in degrees (-90..+90). */
  altitudeDeg: number;
  /** Compass azimuth in degrees clockwise from true North (0=N, 90=E, 180=S, 270=W). */
  azimuthDeg: number;
  /** Unit direction vector toward the sun in Three.js world coordinates (+X East, +Y Up, +Z South). */
  dirX: number;
  dirY: number;
  dirZ: number;
  /** True when the sun disc is above the civil twilight horizon (-3°). */
  isDay: boolean;
  /** Smooth 0..1 daylight factor (0 = full night, 1 = full sun). */
  daylight: number;
  /** Estimated natural sky/sun colour temperature in Kelvin (2100K..7200K). */
  colorTempK: number;
}

export interface LunarPosition {
  altitudeDeg: number;
  azimuthDeg: number;
  dirX: number;
  dirY: number;
  dirZ: number;
}

/**
 * Computes astronomical solar altitude, compass azimuth, and Three.js world direction vector
 * using NOAA solar declination & equation-of-time approximations.
 */
export function computeSolarPosition(
  localHours: number,
  dayOfYear: number = MADRAS_DEFAULT_DAY_OF_YEAR,
  latDeg: number = MADRAS_LAT_DEG,
  lonDeg: number = MADRAS_LON_DEG,
  tzOffsetHours: number = MADRAS_TZ_OFFSET_HOURS
): SolarPosition {
  const h = ((localHours % 24) + 24) % 24;
  const doy = Math.max(1, Math.min(365, dayOfYear));

  // Fractional year gamma (radians)
  const gamma = ((2 * Math.PI) / 365) * (doy - 1 + (h - 12) / 24);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination angle (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  // True Solar Time (minutes)
  const timeOffset = eqTime + 4 * lonDeg - 60 * tzOffsetHours;
  const tst = h * 60 + timeOffset;

  // Hour angle (degrees, negative in morning, positive in afternoon)
  const haDeg = tst / 4 - 180;
  const haRad = haDeg * DEG2RAD;
  const latRad = latDeg * DEG2RAD;

  // Solar zenith angle
  const cosZenith = Math.max(
    -1,
    Math.min(1, Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.cos(haRad))
  );
  const zenithRad = Math.acos(cosZenith);
  const altitudeRad = Math.PI / 2 - zenithRad;
  const altitudeDeg = altitudeRad * RAD2DEG;

  // Solar azimuth (clockwise from North: 0=N, 90=E, 180=S, 270=W)
  const sinZenith = Math.max(1e-6, Math.sin(zenithRad));
  const cosAz = Math.max(
    -1,
    Math.min(1, (Math.sin(decl) - Math.sin(latRad) * cosZenith) / (Math.cos(latRad) * sinZenith))
  );
  let azimuthDeg = Math.acos(cosAz) * RAD2DEG;
  if (haDeg > 0) {
    azimuthDeg = 360 - azimuthDeg;
  }
  const azRad = azimuthDeg * DEG2RAD;

  // Convert (altitude, azimuth) to Three.js world vector:
  // +X = East (sin az), -Z = North (cos az -> +Z = -cos az), +Y = Up (sin alt)
  const cosAlt = Math.cos(altitudeRad);
  const dirX = cosAlt * Math.sin(azRad);
  const dirY = Math.sin(altitudeRad);
  const dirZ = -cosAlt * Math.cos(azRad);

  // Smooth daylight factor from civil twilight (-6°) to bright morning (+16°)
  const daylight = Math.max(0, Math.min(1, (altitudeDeg + 6) / 22));
  const isDay = altitudeDeg > -3;

  const colorTempK = computeSolarColorTempK(altitudeDeg, false);

  return {
    altitudeDeg,
    azimuthDeg,
    dirX,
    dirY,
    dirZ,
    isDay,
    daylight,
    colorTempK,
  };
}

/**
 * Computes a realistic moon arc opposite the sun for humid Madras nights.
 */
export function computeLunarPosition(sun: SolarPosition): LunarPosition {
  const moonAlt = Math.max(18, Math.min(68, -sun.altitudeDeg * 0.85 + 24));
  const moonAz = (sun.azimuthDeg + 165) % 360;
  const altRad = moonAlt * DEG2RAD;
  const azRad = moonAz * DEG2RAD;
  const cosAlt = Math.cos(altRad);
  return {
    altitudeDeg: moonAlt,
    azimuthDeg: moonAz,
    dirX: cosAlt * Math.sin(azRad),
    dirY: Math.sin(altRad),
    dirZ: -cosAlt * Math.cos(azRad),
  };
}

/**
 * Maps solar altitude + weather overcast flag to realistic physical Kelvin colour temperature:
 *  - Sunrise/sunset (0..8°): 2100K..3400K warm amber-gold
 *  - Midday (>35°): 5600K..6000K crisp tropical daylight
 *  - Monsoon overcast: 6800K..7200K cool diffused cloud sky
 *  - Night (<-4°): 8500K cool lunar silver-blue
 */
export function computeSolarColorTempK(altitudeDeg: number, overcast: boolean): number {
  if (altitudeDeg < -4) return 8500;
  if (overcast && altitudeDeg > 6) return 7000;
  const t = Math.max(0, Math.min(1, (altitudeDeg + 4) / 38));
  // Smooth ease-out curve from 2100K at horizon to 5900K at high sun
  const eased = 1 - Math.pow(1 - t, 2.1);
  return Math.round(2100 + eased * 3800);
}

/**
 * Tanner Helland approximation converting Kelvin (1800K..10000K) into sRGB [0..1] channels.
 */
export function kelvinToRgb(kelvin: number): { r: number; g: number; b: number } {
  const temp = Math.max(1800, Math.min(10000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    b = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    b = 255;
  }

  return {
    r: Math.max(0, Math.min(255, r)) / 255,
    g: Math.max(0, Math.min(255, g)) / 255,
    b: Math.max(0, Math.min(255, b)) / 255,
  };
}
