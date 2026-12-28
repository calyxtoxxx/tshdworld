// Procedural Japanese "mamachari" city bicycle. Local space: origin on the ground under the
// bottom-bracket midpoint, FRONT wheel toward -Z, rear wheel toward +Z, up +Y, rider's right +X.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V3(0, 1, 0);

// Shared key dimensions (metres) so riders can solve their IK against the exact bike.
export const BIKE = {
  wheelR: 0.345, tireTube: 0.026, rimR: 0.301, wheelbase: 1.08,
  frontHub: V3(0, 0.345, -0.54), rearHub: V3(0, 0.345, 0.54),
  bb: V3(0, 0.29, 0.08), crankLen: 0.17, pedalX: 0.105,
  headBottom: V3(0, 0.67, -0.38), headTop: V3(0, 0.846, -0.309),
  steerPivot: V3(0, 0.846, -0.309),
  saddle: V3(0, 0.925, 0.33),
  gripL: V3(-0.29, 1.012, -0.174), gripR: V3(0.29, 1.012, -0.174),
  barCenter: V3(0, 1.030, -0.399),
  basket: { cx: 0, top: 0.93, bottom: 0.69, halfW: 0.17, zFront: -0.77, zBack: -0.51 },
  // Pedal axle position for crank angle a (rotation.x = a) and side (+1 right, -1 left).
  pedalPos(a, side, out = V3(0, 0, 0)) {
    const s = side >= 0 ? 1 : -1;
    return out.set(s * BIKE.pedalX, BIKE.bb.y - s * BIKE.crankLen * Math.cos(a), BIKE.bb.z - s * BIKE.crankLen * Math.sin(a));
  },
};

function segGeo(a, b, r, radial = 8) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, radial, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
  g.applyQuaternion(q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

function tubeGeo(points, r, radial = 8, segs = 24) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : V3(p[0], p[1], p[2]))));
  return new THREE.TubeGeometry(curve, segs, r, radial, false);
}

function shadow(m, cast = true, recv = true) { m.castShadow = cast; m.receiveShadow = recv; return m; }

function arcStrip(radius, tube, start, arc, xOffset = 0, yOffset = 0, zOffset = 0) {
  // Partial fender: sweeps from "front" (angle start) over the top toward the rear.
  const g = new THREE.TorusGeometry(radius, tube, 6, 30, arc);
  g.rotateZ(start);
  g.rotateY(Math.PI / 2);
  g.scale(1.75, 1, 1); // widen the tube into a mudguard band
  g.translate(xOffset, yOffset, zOffset);
  return g;
}

function buildWheel(mats, isFront) {
  const pivot = new THREE.Object3D();
  pivot.name = isFront ? 'wheelFront' : 'wheelRear';
  const R = BIKE.wheelR, tr = BIKE.tireTube;
  const tireG = new THREE.TorusGeometry(R - tr, tr, 12, 56); tireG.rotateY(Math.PI / 2);
  pivot.add(shadow(new THREE.Mesh(tireG, mats.rubber), true, true));
  // tread hint: thin ring slightly proud of the tire
  const treadG = new THREE.TorusGeometry(R - 0.002, 0.006, 4, 56); treadG.rotateY(Math.PI / 2);
  pivot.add(new THREE.Mesh(treadG, mats.rubberDark));
  // alloy rim
  const rimG = new THREE.TorusGeometry(BIKE.rimR, 0.011, 8, 48); rimG.rotateY(Math.PI / 2); rimG.scale(1.9, 1, 1);
  pivot.add(shadow(new THREE.Mesh(rimG, mats.chrome), true, false));
  const rimIn = new THREE.TorusGeometry(BIKE.rimR - 0.022, 0.006, 6, 48); rimIn.rotateY(Math.PI / 2); rimIn.scale(1.9, 1, 1);
  pivot.add(new THREE.Mesh(rimIn, mats.chromeSoft));
  // hub + flanges + axle
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.105, 14), mats.chrome); hub.rotation.z = Math.PI / 2;
  pivot.add(shadow(hub));
  for (const s of [-1, 1]) {
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.007, 16), mats.chrome);
    fl.rotation.z = Math.PI / 2; fl.position.x = s * 0.03; pivot.add(fl);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.14, 8), mats.steelDark); axle.rotation.z = Math.PI / 2; pivot.add(axle);
  // spokes (merged, 28, laced + alternating flanges)
  const parts = [];
  const rimR = BIKE.rimR - 0.012;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (s > 0 ? 0 : Math.PI / 14);
      const ha = a + (i % 2 ? 0.42 : -0.42);
      const hubP = V3(s * 0.03, Math.cos(ha) * 0.036, Math.sin(ha) * 0.036);
      const rimP = V3(s * 0.004, Math.cos(a) * rimR, Math.sin(a) * rimR);
      parts.push(segGeo(hubP, rimP, 0.0017, 4));
    }
  }
  // valve stem
  parts.push(segGeo(V3(0, rimR - 0.005, 0), V3(0, rimR - 0.05, 0), 0.004, 6));
  const spokes = new THREE.Mesh(mergeGeometries(parts), mats.spoke);
  spokes.castShadow = false; spokes.receiveShadow = false;
  pivot.add(spokes);
  return pivot;
}

export function buildBicycle({ frameColor = 0x2c4a45, basket = true, fenders = true, frameStyle = 'stepthrough' } = {}) {
  const group = new THREE.Group();
  group.name = 'bicycle';

  const mats = {
    paint: new THREE.MeshPhysicalMaterial({ color: frameColor, roughness: 0.38, metalness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.9 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.22, metalness: 1.0, envMapIntensity: 1.1 }),
    chromeSoft: new THREE.MeshStandardMaterial({ color: 0xaeb3b8, roughness: 0.32, metalness: 0.9, envMapIntensity: 1.0 }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x35383b, roughness: 0.45, metalness: 0.85, envMapIntensity: 0.8 }),
    spoke: new THREE.MeshStandardMaterial({ color: 0xb9bec3, roughness: 0.3, metalness: 0.9, envMapIntensity: 0.9 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.35 }),
    rubberDark: new THREE.MeshStandardMaterial({ color: 0x1a1a1b, roughness: 0.85, metalness: 0.0 }),
    grip: new THREE.MeshStandardMaterial({ color: 0x171514, roughness: 0.88, metalness: 0.0 }),
    saddle: new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 0.7, metalness: 0.0, envMapIntensity: 0.5 }),
    saddleBase: new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.55, metalness: 0.5 }),
    cable: new THREE.MeshStandardMaterial({ color: 0x121314, roughness: 0.6, metalness: 0.2 }),
    reflector: new THREE.MeshStandardMaterial({ color: 0xb3140f, roughness: 0.25, metalness: 0.1, emissive: 0x5a0806, emissiveIntensity: 0.45 }),
    lens: new THREE.MeshStandardMaterial({ color: 0xf1e6c4, roughness: 0.18, metalness: 0.1, emissive: 0x6b5a30, emissiveIntensity: 0.25 }),
    plate: new THREE.MeshStandardMaterial({ color: 0xd9d2b8, roughness: 0.7, metalness: 0.1 }),
  };

  // ---------- wheels ----------
  const rear = buildWheel(mats, false); rear.position.copy(BIKE.rearHub); group.add(rear);
  const front = buildWheel(mats, true); front.position.copy(BIKE.frontHub); group.add(front);

  // ---------- frame ----------
  const frame = new THREE.Group(); frame.name = 'frame'; group.add(frame);
  const { bb, headBottom, headTop, rearHub, frontHub } = BIKE;
  // head tube (steering axis)
  const headAxis = new THREE.Vector3().subVectors(headTop, headBottom).normalize();
  const headTube = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.20, 14), mats.paint));
  headTube.position.copy(headBottom).addScaledVector(headAxis, 0.095);
  headTube.quaternion.setFromUnitVectors(UP, headAxis);
  frame.add(headTube);
  for (const k of [0.0, 0.19]) {
    const hs = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.022, 14), mats.chrome);
    hs.position.copy(headBottom).addScaledVector(headAxis, k + 0.005);
    hs.quaternion.setFromUnitVectors(UP, headAxis); frame.add(hs);
  }
  // seat tube + post
  frame.add(shadow(new THREE.Mesh(tubeGeo([[0, bb.y - 0.01, bb.z + 0.005], [0, 0.55, 0.18], [0, 0.79, 0.272]], 0.021, 10, 10), mats.paint)));
  const seatPost = shadow(new THREE.Mesh(segGeo(V3(0, 0.775, 0.268), V3(0, 0.895, 0.292), 0.0125, 12), mats.chrome));
  frame.add(seatPost);
  const seatClamp = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.028, 12), mats.chrome);
  seatClamp.position.set(0, 0.785, 0.271); seatClamp.rotation.x = 0.37; frame.add(seatClamp);
  // step-through main down tube (gentle curve from head tube down to BB)
  frame.add(shadow(new THREE.Mesh(tubeGeo([[0, 0.715, -0.36], [0, 0.63, -0.25], [0, 0.48, -0.05], [0, 0.33, 0.065], [0, bb.y, bb.z]], 0.029, 12, 28), mats.paint)));
  // low curved top tube ("U" style) from upper head tube to seat tube
  const topTubePts = frameStyle === 'diamond'
    ? [[0, 0.805, -0.33], [0, 0.72, -0.04], [0, 0.615, 0.205]]
    : [[0, 0.80, -0.335], [0, 0.755, -0.19], [0, 0.675, 0.01], [0, 0.615, 0.20]];
  frame.add(shadow(new THREE.Mesh(tubeGeo(topTubePts, 0.023, 10, 22), mats.paint)));
  // a slim twin rail under the top tube for a classic mamachari look
  frame.add(shadow(new THREE.Mesh(tubeGeo([[0, 0.755, -0.335], [0, 0.70, -0.17], [0, 0.615, 0.03], [0, 0.555, 0.175]], 0.012, 8, 18), mats.paint)));
  // BB shell + lugs
  const bbShell = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.08, 14), mats.paint));
  bbShell.rotation.z = Math.PI / 2; bbShell.position.copy(bb); frame.add(bbShell);
  const lug = (x, y, z, r = 0.031) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mats.paint); m.position.set(x, y, z); m.scale.set(1.1, 0.9, 1.25); frame.add(m); };
  lug(0, 0.716, -0.36, 0.033); lug(0, 0.80, -0.335, 0.030); lug(0, 0.783, 0.27, 0.030);
  // chain stays / seat stays
  for (const s of [-1, 1]) {
    frame.add(shadow(new THREE.Mesh(tubeGeo([[s * 0.04, bb.y, bb.z + 0.01], [s * 0.058, 0.315, 0.28], [s * 0.062, rearHub.y, rearHub.z]], 0.0125, 8, 12), mats.paint)));
    frame.add(shadow(new THREE.Mesh(tubeGeo([[s * 0.03, 0.775, 0.266], [s * 0.058, 0.56, 0.42], [s * 0.062, rearHub.y, rearHub.z]], 0.0105, 8, 12), mats.paint)));
    const drop = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.05, 0.055), mats.steelDark);
    drop.position.set(s * 0.063, rearHub.y, rearHub.z); frame.add(drop);
  }
  // seat stay bridge (brake mount)
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.12, 8), mats.paint);
  bridge.rotation.z = Math.PI / 2; bridge.position.set(0, 0.565, 0.435); frame.add(bridge);
  // rear brake caliper
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.028), mats.chrome);
  caliper.position.set(0, 0.56, 0.47); frame.add(caliper);

  // ---------- fork + front brake + lamp ----------
  const fork = new THREE.Group(); fork.name = 'fork'; group.add(fork);
  const crown = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.032, 0.05), mats.paint));
  crown.position.set(0, 0.655, -0.385); fork.add(crown);
  for (const s of [-1, 1]) {
    fork.add(shadow(new THREE.Mesh(tubeGeo([[s * 0.052, 0.648, -0.385], [s * 0.056, 0.57, -0.425], [s * 0.056, 0.45, -0.505], [s * 0.054, frontHub.y, frontHub.z]], 0.0155, 9, 16), mats.paint)));
  }
  const steerer = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 10), mats.chrome);
  steerer.position.set(0, 0.665, -0.372); steerer.quaternion.setFromUnitVectors(UP, headAxis); fork.add(steerer);
  const fBrake = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.026), mats.chrome);
  fBrake.position.set(0, 0.66, -0.415); fork.add(fBrake);
  // front dynamo lamp
  const lampBody = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.028, 0.085, 16), mats.chrome));
  lampBody.rotation.x = Math.PI / 2 - 0.08; lampBody.position.set(0.06, 0.645, -0.45); fork.add(lampBody);
  const lampRim = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.006, 6, 16), mats.chrome); lampRim.position.set(0.06, 0.651, -0.494); fork.add(lampRim);
  const lampLens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), mats.lens); lampLens.position.set(0.06, 0.648, -0.495); lampLens.rotation.y = Math.PI; fork.add(lampLens);
  const lampBracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.016), mats.steelDark); lampBracket.position.set(0.035, 0.655, -0.42); fork.add(lampBracket);

  // ---------- fenders, rack, reflector, plate ----------
  if (fenders) {
    const fz = frontHub.z, rz = rearHub.z;
    const frontArc = arcStrip(0.378, 0.02, -0.42, 2.55, 0, frontHub.y + 0.008, fz);
    const rearArc = arcStrip(0.382, 0.021, 0.60, 2.80, 0, rearHub.y + 0.006, rz);
    group.add(shadow(new THREE.Mesh(mergeGeometries([frontArc, rearArc]), mats.paint)));
    const stays = [];
    const fy = (a) => frontHub.y + 0.008 + 0.378 * Math.sin(a), fzz = (a) => fz - 0.378 * Math.cos(a);
    const ry = (a) => rearHub.y + 0.006 + 0.382 * Math.sin(a), rzz = (a) => rz - 0.382 * Math.cos(a);
    for (const s of [-1, 1]) {
      stays.push(segGeo(V3(s * 0.062, frontHub.y, frontHub.z), V3(s * 0.05, fy(-0.28), fzz(-0.28)), 0.0038, 6));
      stays.push(segGeo(V3(s * 0.064, rearHub.y, rearHub.z), V3(s * 0.055, ry(3.28), rzz(3.28)), 0.0038, 6));
      stays.push(segGeo(V3(s * 0.064, rearHub.y, rearHub.z), V3(s * 0.055, ry(1.05), rzz(1.05)), 0.0038, 6));
    }
    group.add(shadow(new THREE.Mesh(mergeGeometries(stays), mats.steelDark)));
  }
  // rear rack: flat rails + legs + struts
  {
    const rack = [];
    const yTop = 0.742, xr = 0.075, z0 = 0.42, z1 = 0.90;
    for (const s of [-1, 1]) {
      rack.push(segGeo(V3(s * xr, yTop, z0), V3(s * xr, yTop, z1), 0.008, 7));
      rack.push(segGeo(V3(s * xr, yTop - 0.03, z0), V3(s * xr, yTop - 0.03, z1), 0.006, 6));
      // vertical struts at the rear
      rack.push(segGeo(V3(s * xr, yTop, z1 - 0.02), V3(s * xr, yTop - 0.03, z1 - 0.02), 0.006, 6));
      // legs down to the dropouts
      rack.push(segGeo(V3(s * (xr - 0.01), yTop - 0.005, z0 + 0.10), V3(s * 0.064, rearHub.y + 0.01, rearHub.z), 0.0065, 6));
      // front mount arms to seat stays
      rack.push(segGeo(V3(s * (xr - 0.01), yTop - 0.005, z0 + 0.02), V3(s * 0.03, 0.765, 0.275), 0.006, 6));
    }
    for (const z of [z0 + 0.02, 0.56, 0.72, z1 - 0.01]) rack.push(segGeo(V3(-xr, yTop, z), V3(xr, yTop, z), 0.007, 6));
    for (const z of [z0 + 0.03, 0.74, z1 - 0.02]) rack.push(segGeo(V3(-xr, yTop - 0.03, z), V3(xr, yTop - 0.03, z), 0.0055, 6));
    // curved rear loop
    rack.push(tubeGeo([[-xr, yTop, z1], [-xr * 0.7, yTop, z1 + 0.035], [xr * 0.7, yTop, z1 + 0.035], [xr, yTop, z1]], 0.0075, 6, 12));
    group.add(shadow(new THREE.Mesh(mergeGeometries(rack), mats.chrome)));
    // reflector
    const refl = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.038, 0.014), mats.reflector));
    refl.position.set(0, 0.69, 0.925); refl.rotation.x = -0.12; group.add(refl);
    const reflBack = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.048, 0.008), mats.steelDark);
    reflBack.position.set(0, 0.69, 0.917); reflBack.rotation.x = -0.12; group.add(reflBack);
    // faded registration plate hanging under the saddle
    const plate = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.075, 0.006), mats.plate));
    plate.position.set(0, 0.565, 0.83); plate.rotation.x = 0.16; group.add(plate);
  }

  // ---------- chain + guard (right side, +X) ----------
  {
    const cg = new THREE.Group(); cg.name = 'chainguard';
    const guard = shadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.33, 5, 14), mats.paint));
    guard.rotation.x = Math.PI / 2; guard.scale.set(0.22, 1.0, 1.05); guard.position.set(0.088, 0.318, 0.315); cg.add(guard);
    // chain runs
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.011, 0.47), mats.steelDark); top.position.set(0.062, 0.377, 0.305); cg.add(top);
    const bot = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.011, 0.47), mats.steelDark); bot.position.set(0.062, 0.205, 0.305); cg.add(bot);
    const cog = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.012, 18), mats.steelDark); cog.rotation.z = Math.PI / 2; cog.position.set(0.062, rearHub.y, rearHub.z); cg.add(cog);
    group.add(cg);
  }

  // ---------- crank + pedals ----------
  const crank = new THREE.Object3D(); crank.name = 'crank'; crank.position.copy(bb); group.add(crank);
  {
    const ring = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.009, 8, 28), mats.chrome)); ring.rotation.y = Math.PI / 2; ring.position.x = 0.058; crank.add(ring);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.008, 18), mats.chromeSoft); disc.rotation.z = Math.PI / 2; disc.position.x = 0.058; crank.add(disc);
    const teeth = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.004, 5, 28), mats.steelDark); teeth.rotation.y = Math.PI / 2; teeth.position.x = 0.058; crank.add(teeth);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const gg = segGeo(V3(0.06, 0, 0), V3(0.06, Math.cos(a) * 0.09, Math.sin(a) * 0.09), 0.006, 5);
      crank.add(new THREE.Mesh(gg, mats.chromeSoft));
    }
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.15, 10), mats.steelDark); spindle.rotation.z = Math.PI / 2; crank.add(spindle);
    // arms: right arm points down at angle 0, left arm points up (180° out of phase)
    for (const s of [1, -1]) {
      const arm = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.016, BIKE.crankLen + 0.03, 0.026), mats.chrome));
      arm.position.set(s * 0.062, -s * (BIKE.crankLen / 2), 0); crank.add(arm);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.02, 10), mats.steelDark);
      cap.rotation.z = Math.PI / 2; cap.position.set(s * 0.068, -s * BIKE.crankLen, 0); crank.add(cap);
    }
  }
  const mkPedal = (side) => {
    const p = new THREE.Object3D(); p.name = side > 0 ? 'pedalRight' : 'pedalLeft';
    p.position.set(side * BIKE.pedalX, -side * BIKE.crankLen, 0);
    const body = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.024, 0.075), mats.rubberDark));
    body.position.x = side * 0.012; p.add(body);
    const cage = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.012, 0.05), mats.chrome);
    cage.position.x = side * 0.012; p.add(cage);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.10, 8), mats.steelDark);
    axle.rotation.z = Math.PI / 2; axle.position.x = -side * 0.035; p.add(axle);
    const refl = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.045), mats.reflector); refl.position.set(side * 0.06, 0, 0.0); p.add(refl);
    crank.add(p);
    return p;
  };
  const rightPedal = mkPedal(1), leftPedal = mkPedal(-1);

  // ---------- saddle ----------
  const seat = new THREE.Object3D(); seat.name = 'saddle'; seat.position.copy(BIKE.saddle); group.add(seat);
  {
    const rearP = shadow(new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mats.saddle));
    rearP.scale.set(0.105, 0.042, 0.088); rearP.position.set(0, 0.0, 0.045); seat.add(rearP);
    const nose = shadow(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), mats.saddle));
    nose.scale.set(0.04, 0.03, 0.135); nose.position.set(0, 0.002, -0.085); seat.add(nose);
    const skirt = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), mats.saddleBase);
    skirt.scale.set(0.108, 0.02, 0.10); skirt.position.set(0, -0.022, 0.03); seat.add(skirt);
    for (const s of [-1, 1]) {
      const spring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0035, 5, 12), mats.chrome);
      spring.position.set(s * 0.05, -0.052, 0.06); spring.rotation.y = Math.PI / 2; spring.scale.set(1, 1.5, 1); seat.add(spring);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.13, 6), mats.chrome);
      rail.rotation.x = Math.PI / 2; rail.position.set(s * 0.022, -0.038, 0.02); seat.add(rail);
    }
  }

  // ---------- stem + swept-back handlebar ----------
  const handlebar = new THREE.Object3D(); handlebar.name = 'handlebar'; handlebar.position.copy(BIKE.steerPivot); group.add(handlebar);
  {
    const P = BIKE.steerPivot;
    const loc = (x, y, z) => V3(x - P.x, y - P.y, z - P.z);
    // quill + extension
    handlebar.add(shadow(new THREE.Mesh(segGeo(V3(0, -0.01, -0.004), V3(0, 0.168, 0.062), 0.0125, 12), mats.chrome)));
    handlebar.add(shadow(new THREE.Mesh(segGeo(V3(0, 0.168, 0.062), V3(0, 0.184, -0.088), 0.013, 12), mats.chrome)));
    const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.05, 12), mats.chrome);
    clamp.rotation.z = Math.PI / 2; clamp.position.set(0, 0.184, -0.09); handlebar.add(clamp);
    // bar (world coords minus pivot)
    const barPts = [[-0.318, 0.156, 0.148], [-0.285, 0.166, 0.125], [-0.245, 0.176, 0.055], [-0.15, 0.184, -0.035], [0, 0.184, -0.09], [0.15, 0.184, -0.035], [0.245, 0.176, 0.055], [0.285, 0.166, 0.125], [0.318, 0.156, 0.148]];
    const bar = shadow(new THREE.Mesh(tubeGeo(barPts, 0.0115, 10, 34), mats.chrome)); handlebar.add(bar);
    // grips (rubber) + end caps + brake levers
    for (const s of [-1, 1]) {
      const g0 = V3(s * 0.214, 0.178, 0.083), g1 = V3(s * 0.326, 0.155, 0.152);
      const dir = new THREE.Vector3().subVectors(g1, g0).normalize();
      const grip = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0185, 0.0185, 0.125, 12), mats.grip));
      grip.position.copy(g0).addScaledVector(dir, 0.062); grip.quaternion.setFromUnitVectors(UP, dir); handlebar.add(grip);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), mats.grip); cap.position.copy(g1).addScaledVector(dir, 0.004); handlebar.add(cap);
      // brake lever: mounted just ahead of the grip, sweeping down/out
      const piv = V3(s * 0.195, 0.182, 0.062), tip = V3(s * 0.268, 0.128, 0.038);
      handlebar.add(shadow(new THREE.Mesh(segGeo(piv, tip, 0.006, 8), mats.chrome)));
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.026, 0.03), mats.chrome); mount.position.copy(piv).add(V3(0, 0.004, 0.012)); handlebar.add(mount);
      // brake cable: lever → down to frame
      const cpts = s > 0
        ? [[0.205, 0.172, 0.064], [0.265, 0.075, 0.04], [0.21, 0.02, -0.06], [0.09, -0.06, -0.10], [0.075, -0.16, -0.04], [0.06, -0.19, 0.01]]
        : [[-0.205, 0.172, 0.064], [-0.268, 0.07, 0.045], [-0.20, 0.01, -0.05], [-0.10, -0.07, -0.07], [-0.055, -0.17, 0.0], [-0.035, -0.21, 0.02]];
      handlebar.add(new THREE.Mesh(tubeGeo(cpts, 0.0036, 6, 22), mats.cable));
      // lever return spring nub
      const nub = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), mats.steelDark); nub.position.copy(piv).add(V3(0, 0.002, -0.012)); handlebar.add(nub);
    }
    // bell on the left
    const bell = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mats.chrome));
    bell.position.set(-0.105, 0.192, -0.03); handlebar.add(bell);
    const bellBase = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.01, 14), mats.chrome); bellBase.position.set(-0.105, 0.187, -0.03); handlebar.add(bellBase);
    const bellLever = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.012), mats.steelDark); bellLever.position.set(-0.078, 0.19, -0.02); bellLever.rotation.z = 0.4; handlebar.add(bellLever);
    // static rear-brake cable run along the frame (not part of the steering pivot)
    group.add(new THREE.Mesh(tubeGeo([[-0.03, 0.81, -0.325], [-0.032, 0.70, -0.16], [-0.036, 0.62, 0.08], [-0.03, 0.60, 0.36], [-0.02, 0.58, 0.47]], 0.0036, 6, 22), mats.cable));
  }

  // ---------- front wire basket ----------
  if (basket) {
    const B = BIKE.basket, yT = B.top, yB = B.bottom, wT = B.halfW, wB = B.halfW - 0.027, zF = B.zFront, zB = B.zBack, dZ = 0.026;
    const wires = [];
    const lerpX = (s, i, n) => { const t = i / n; return s * (wB + (wT - wB) * t); };
    // vertical wires on the front and back faces (run along Z faces, i.e. x varies)
    for (const face of [0, 1]) {
      for (let i = 0; i <= 8; i++) {
        const s = -1 + (2 * i) / 8;
        const xb = s * wB, xt = s * wT;
        const zb = face ? zB : zF + dZ, zt = face ? zB - dZ : zF;
        wires.push(segGeo(V3(xb, yB, zb), V3(xt, yT, zt), 0.0032, 5));
      }
    }
    // vertical wires on the two side faces (run along Z, i.e. z varies)
    for (const sx of [-1, 1]) {
      for (let i = 0; i <= 5; i++) {
        const s = i / 5;
        const zb0 = zB - 0.03, zf0 = zF + 0.03;
        const zb = zb0 + (zf0 - zb0) * s, zt = zB + (zF - zB) * s;
        wires.push(segGeo(V3(sx * wB, yB, zb), V3(sx * wT, yT, zt), 0.0032, 5));
      }
    }
    // horizontal rings (4 + bottom)
    const levels = 4;
    for (let k = 0; k <= levels; k++) {
      const t = k / levels, y = yB + (yT - yB) * t, w = wB + (wT - wB) * t, s = 0.012 + 0.012 * t;
      const zf = zF + s, zb = zB - s;
      const corners = [V3(-w, y, zf), V3(w, y, zf), V3(w, y, zb), V3(-w, y, zb)];
      for (let e = 0; e < 4; e++) wires.push(segGeo(corners[e], corners[(e + 1) % 4], k === levels ? 0.0052 : 0.0032, 6));
    }
    // bottom floor wires
    for (let i = -3; i <= 3; i++) {
      const x = (i / 3) * wB;
      wires.push(segGeo(V3(x, yB + 0.004, zF + 0.03), V3(x, yB + 0.004, zB - 0.03), 0.003, 5));
    }
    const bm = shadow(new THREE.Mesh(mergeGeometries(wires), mats.chrome), true, false);
    group.add(bm);
    // basket brackets to fork crown and front hub
    const br = [];
    for (const s of [-1, 1]) {
      br.push(segGeo(V3(s * 0.05, yB + 0.005, zB - 0.01), V3(s * 0.052, 0.652, -0.39), 0.0055, 6));
      br.push(segGeo(V3(s * 0.04, yB + 0.005, zF + 0.03), V3(s * 0.055, 0.62, -0.44), 0.005, 6));
      br.push(segGeo(V3(s * 0.06, yB - 0.005, (zF + zB) / 2 - 0.02), V3(s * 0.06, frontHub.y + 0.005, frontHub.z + 0.01), 0.0045, 6));
    }
    br.push(segGeo(V3(-0.06, yB - 0.005, (zF + zB) / 2 - 0.02), V3(0.06, yB - 0.005, (zF + zB) / 2 - 0.02), 0.005, 6));
    group.add(shadow(new THREE.Mesh(mergeGeometries(br), mats.steelDark)));
  }

  // ---------- kickstand ----------
  const kickstand = new THREE.Object3D(); kickstand.name = 'kickstand';
  kickstand.position.set(-0.058, 0.295, 0.34);
  {
    const rod = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.30, 8), mats.steelDark));
    rod.position.y = -0.15; kickstand.add(rod);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.014, 0.03), mats.steelDark); foot.position.y = -0.30; kickstand.add(foot);
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 8), mats.steelDark); hinge.rotation.z = Math.PI / 2; kickstand.add(hinge);
  }
  kickstand.rotation.x = -1.2; // half-folded by default
  group.add(kickstand);

  return {
    group, wheels: { front, rear }, crank, pedals: [leftPedal, rightPedal], handlebar, handlebarSteer: handlebar,
    seat, kickstand, materials: mats,
    setCrankAngle(a) { crank.rotation.x = a; leftPedal.rotation.x = -a; rightPedal.rotation.x = -a; },
    setWheelAngle(a) { front.rotation.x = a; rear.rotation.x = a; },
  };
}

// Parked, leaning pose for the present-day scene. Outer group origin stays on the ground contact.
export function createParkedBicycle(opts = {}) {
  const built = buildBicycle({ frameColor: 0x2c4a45, ...opts });
  const group = new THREE.Group();
  group.name = 'parkedBicycle';
  const inner = built.group;
  inner.rotation.order = 'YXZ';
  inner.rotation.z = 0.16;          // lean toward local -X (against the block wall)
  inner.rotation.y = 0.10;          // front wheel turned ever so slightly toward the wall
  inner.position.y = -0.0045;       // keep tire contact on the ground after the lean
  built.handlebar.rotation.y = 0.22;
  built.kickstand.rotation.x = 0.02; built.kickstand.rotation.z = 0.3;
  group.add(inner);
  return { group, built };
}
