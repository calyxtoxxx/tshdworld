// The single source of truth for where everything lives in the village entrance.
// World axes: +Y up. The road runs roughly along Z; the viewer starts at z≈+31 facing -Z
// (toward the village). Lateral offsets are X offsets from the road centreline:
//   negative = LEFT side (houses / bicycle / block wall)
//   positive = RIGHT side (vending machine / shop / rice fields / utility poles)

export const ROAD_HALF = 2.1;            // asphalt half-width (4.2 m road)
export const GUTTER_W = 0.55;            // concrete side gutter width
export const EDGE = ROAD_HALF + GUTTER_W; // 2.65 m: outer edge of the gutter

// Gentle S-curve of the country road.
export function roadX(z) {
  return 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
}
export function roadDeriv(z) {
  return 1.4 * 0.022 * Math.cos((z + 6) * 0.022) + 0.4 * 0.05 * Math.cos(z * 0.05 + 0.7);
}
// Yaw (radians) so that an object's local -Z axis points "down the road" toward -Z.
export function roadYaw(z) { return Math.atan(roadDeriv(z)); }
// World position for a (z, lateral) road coordinate.
export function roadPos(z, lateral = 0, y = 0) {
  return { x: roadX(z) + lateral, y, z };
}

export const WORLD = {
  roadZMin: -80,
  roadZMax: 42,
  playZMin: -70,
  playZMax: 35,
  playLatMin: -2.72,
  playLatMax: 2.72,
};

// Named landmarks (z, lateral). All modules should read positions from here.
export const LANDMARKS = {
  playerStart: { z: 31.0, lateral: 0.55, yaw: 0.0 },   // facing -Z
  bicycle:      { z: 12.3, lateral: -2.96 },            // R9: upright on the verge strip between gutter edge (-2.65) and wall face (-3.275); z kept clear of wall pilasters (10.6 / 13.8)
  vending:      { z: 10.4, lateral: 3.62 },             // right side recessed nook
  shop:         { z: -2.2, lateral: 9.2 },              // right side, single-storey shop
  houseA:       { z: 19.5, lateral: -10.6 },            // left, two-storey weathered plaster house
  houseB:       { z: -10.5, lateral: -11.4 },           // left, older dark wood house
  houseC:       { z: -38.0, lateral: -12.5 },           // left, far house
  blockWall:    { zMin: 1.0, zMax: 34.5, lateral: -3.35 }, // left concrete block wall (height 1.75; R9: moved out 0.4 to open the verge for the bicycle)
  rightWall:    { zMin: 15.0, zMax: 36.0, lateral: 3.05 }, // low right concrete wall before the fields
  riceFieldA:   { zMin: -72, zMax: -11.5, latMin: 5.0, latMax: 62 }, // right side, main paddy
  riceFieldB:   { zMin: 16.5, zMax: 40, latMin: 5.6, latMax: 46 },   // right side, near the start
  polesZ:       [36.6, 14.8, -3.8, -22.6, -41.5, -60.5], // utility poles on right shoulder (R9: 33.5/15.4 moved outside the right-wall run 15.2..36.0 to stop pole/wall intersection; spans 21.8/18.6/18.8/18.9/19.0 m)
  poleLateral:  2.94,
  shrinePathZ:  -27.0,                                   // left side gap / steps into trees
  vistaZ:       -58.0,                                   // road bends out of sight here
};

// Fine tune: R9 — bicycle re-seated on the grass verge beside the wall (was floating in the gutter).
export const BIKE_POS = roadPos(LANDMARKS.bicycle.z, LANDMARKS.bicycle.lateral, 0);
