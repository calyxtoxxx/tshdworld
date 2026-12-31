// R11 asset-physics surface sampler.
// One source of truth for "where is the visible ground?" at a world XZ: road crown, deep gutter ditch,
// left/right meadow profiles, the displaced yard splat overlay, and the paved vending apron / shop
// forecourt. Player walking, prop placement and vegetation all sample this instead of flat constants.
import { roadX, ROAD_HALF } from '../core/layout.js';
import { terrainYardOffset } from './terrain.js';
import { yardGroundHeight, YARD_BOUNDS } from './yard.js';

const lerp = (a, b, t) => a + (b - a) * t;

// Same profiles as the rendered ribbons in terrain.js / yard.js.
export const MLAT = [-350, -250, -160, -95, -55, -32, -20, -13.5, -9.2, -7.4, -5.2, -3.6, -2.9, -2.665];
export const MLY = [-0.09, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09, -0.088, -0.078, -0.052, -0.026, -0.012, 0.004];
export const MRAT = [2.665, 2.86, 3.08, 3.30, 3.70, 4.0, 4.335, 5.4, 6.2, 9.5, 14, 22, 40, 80, 150, 250, 350];
export const MRAY = [0.004, -0.03, -0.035, -0.045, -0.064, -0.075, -0.08, -0.08, -0.086, -0.088, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09];
export const GUTL = [2.10, 2.12, 2.155, 2.19, 2.50, 2.54, 2.59, 2.64, 2.65];
export const GUTY = [0.0, -0.03, -0.28, -0.36, -0.38, -0.14, -0.02, 0.015, 0.02];

export function profileY(lats, ys, v) {
  if (v <= lats[0]) return ys[0];
  if (v >= lats[lats.length - 1]) return ys[ys.length - 1];
  for (let i = 1; i < lats.length; i++) {
    if (v <= lats[i]) return lerp(ys[i - 1], ys[i], (v - lats[i - 1]) / (lats[i] - lats[i - 1]));
  }
  return ys[ys.length - 1];
}

// Road crown + deep gutters + meadow/bank profiles, without any paved overlay or yard splat.
export function baseSurfaceY(wx, wz) {
  const lat = wx - roadX(wz), a = Math.abs(lat);
  if (a <= ROAD_HALF) return 0.035 * (1 - (a / ROAD_HALF) * (a / ROAD_HALF));
  if (a <= 2.65) return profileY(GUTL, GUTY, a);
  if (lat < 0) {
    const y = profileY(MLAT, MLY, lat);
    return lat <= -9.2 ? y + terrainYardOffset(wx, wz) : y;
  }
  return profileY(MRAT, MRAY, lat);
}

// Concrete slabs poured on top of the bank: vending apron (top 0.010) and shop forecourt (top ~0.013).
export const APRON = { lat0: 2.70, lat1: 4.76, z0: 6.5, z1: 14.3, y: 0.010 };
export const FORECOURT = { lat0: 2.70, lat1: 6.0, z0: -7.2, z1: 4.2, y: 0.013 };
export function pavedSurfaceY(wx, wz) {
  const lat = wx - roadX(wz);
  if (wz >= APRON.z0 && wz <= APRON.z1 && lat >= APRON.lat0 && lat <= APRON.lat1) return APRON.y;
  if (wz >= FORECOURT.z0 && wz <= FORECOURT.z1 && lat >= FORECOURT.lat0 && lat <= FORECOURT.lat1) return FORECOURT.y;
  return null;
}

// Final visible surface for assets/vegetation: paved slabs > yard splat overlay > base terrain.
export function surfaceY(wx, wz) {
  const paved = pavedSurfaceY(wx, wz);
  if (paved !== null) return paved;
  const lat = wx - roadX(wz), a = Math.abs(lat);
  if (a > ROAD_HALF && a <= 2.65 && isGrateAt(wx, wz)) return -0.322; // solid cast-iron bars over the ditch
  if (lat >= YARD_BOUNDS.latMin && lat <= YARD_BOUNDS.latMax && wz >= YARD_BOUNDS.zMin && wz <= YARD_BOUNDS.zMax) {
    return yardGroundHeight(wx, wz);
  }
  return baseSurfaceY(wx, wz);
}

// Cast-iron grates sit on the ditch floor every 9.5 m from z=36 (top of bars ~ -0.322).
export function isGrateAt(wx, wz) {
  const a = Math.abs(wx - roadX(wz));
  if (a < ROAD_HALF + 0.075 || a > ROAD_HALF + 0.415) return false;
  const k = (36 - wz) / 9.5;
  return k >= 0 && Math.abs(k - Math.round(k)) * 9.5 < 0.27;
}

// Camera-floor height for the first-person walker: follows the actual road crown, gutter ditch
// (stepping onto a grate keeps the bars solid), banks and paved nooks instead of floating at y=0.01.
export function playerGroundY(wx, wz) {
  const lat = wx - roadX(wz), a = Math.abs(lat);
  if (a <= ROAD_HALF) return 0.035 * (1 - (a / ROAD_HALF) * (a / ROAD_HALF));
  if (a <= 2.65) return isGrateAt(wx, wz) ? -0.322 : profileY(GUTL, GUTY, a);
  const paved = pavedSurfaceY(wx, wz);
  if (paved !== null) return paved;
  if (lat < 0) return profileY(MLAT, MLY, lat); // walkable left strip is lat >= -2.72, so no yard offset needed
  return profileY(MRAT, MRAY, lat);
}
