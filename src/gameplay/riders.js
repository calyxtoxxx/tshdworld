// Procedural stylised-realistic riders for the bicycle memory. Built from capsules, spheres
// and lathe-like primitives. All IK targets are solved against BIKE (src/world/bicycle.js).
import * as THREE from 'three';
import { buildBicycle, BIKE } from '../world/bicycle.js';
import { buildPBR } from '../core/textures.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V3(0, 1, 0);
const _e = new THREE.Euler();
const _q2 = new THREE.Quaternion();
const _v1 = V3(), _v2 = V3(), _v3 = V3(), _v4 = V3(), _v5 = V3(), _v6 = V3();

// --- shared subtle cloth weave normal map (cached across riders) ---------------
let _clothNormal = null;
function clothNormal() {
  if (_clothNormal) return _clothNormal;
  const t = buildPBR(64, (u, v, x, y) => {
    const weave = 0.5 + 0.22 * Math.sin(x * Math.PI * 0.5) * Math.sin(y * Math.PI * 0.5) + 0.12 * (((x * 7 + y * 13) % 5) / 5 - 0.5);
    return [0.5, 0.5, 0.5, weave, 0.9];
  }, { normalStrength: 1.4, withRoughness: false });
  const n = t.normalMap;
  n.repeat.set(6, 6);
  _clothNormal = n;
  return n;
}

function fabricMat(color, rough = 0.9) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.0, envMapIntensity: 0.45, normalMap: clothNormal(), normalScale: new THREE.Vector2(0.32, 0.32) });
}
function mat(color, roughness = 0.7, metalness = 0.0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.4 });
}
function cast(m) { m.castShadow = true; m.receiveShadow = true; return m; }
function bone(radius, length, material, radial = 10) {
  return cast(new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 6, radial), material));
}
function placeBone(mesh, a, b) {
  _v1.subVectors(b, a);
  const len = _v1.length();
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  if (len > 1e-6) mesh.quaternion.setFromUnitVectors(UP, _v1.multiplyScalar(1 / len));
}

// Two-bone IK in 3D. Writes the joint position into out.
function solveIK(S, T, l1, l2, pole, out) {
  _v2.subVectors(T, S);
  let d = _v2.length();
  const dmax = l1 + l2 - 0.004, dmin = Math.abs(l1 - l2) + 0.01;
  if (d < 1e-5) { _v2.set(0, -1, 0); d = 1e-5; }
  _v2.multiplyScalar(1 / d);
  const dc = Math.min(dmax, Math.max(dmin, d));
  const a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _v3.copy(pole).addScaledVector(_v2, -pole.dot(_v2));
  if (_v3.lengthSq() < 1e-6) _v3.set(0, 1, 0).addScaledVector(_v2, -_v2.y);
  _v3.normalize();
  out.copy(S).addScaledVector(_v2, a).addScaledVector(_v3, h);
}

export const RIDER_DEFAULTS = {
  jay: {
    height: 1.74, frameColor: 0x4a5e6e,
    tee: 0xe9e2d0, shorts: 0xb7a580, shoes: 0xe4dfd3, sole: 0xcfc8b8, hair: 0x2c1e17, skin: 0xcf9a72,
  },
  sunghoon: {
    height: 1.78, frameColor: 0x6b3a32,
    tee: 0x262c38, shorts: 0x9d9a8c, shoes: 0x222327, sole: 0x3a3a3e, hair: 0x121216, skin: 0xd3a17b,
  },
};

// Builds one rider + bicycle under a vehicle group (position on road, yaw, roll applied by caller).
export function createRiderVehicle(preset = RIDER_DEFAULTS.jay, bikeOptions = {}) {
  const s = (preset.height || 1.74) / 1.74;
  const bike = buildBicycle({ frameColor: preset.frameColor, basket: true, fenders: true, ...bikeOptions });
  const vehicle = new THREE.Group();
  vehicle.add(bike.group);
  const root = new THREE.Group(); root.name = 'rider'; vehicle.add(root);

  const M = {
    skin: mat(preset.skin, 0.62, 0.0),
    tee: fabricMat(preset.tee, 0.92),
    shorts: fabricMat(preset.shorts, 0.9),
    shoe: mat(preset.shoes, 0.78),
    sole: mat(preset.sole, 0.85),
    hair: mat(preset.hair, 0.72, 0.05),
    eye: mat(0x1a1310, 0.5),
    lip: mat(0x9a5c4c, 0.7),
    sock: fabricMat(0xe8e4da, 0.92),
  };

  // ---------- torso / head ----------
  const torso = new THREE.Group(); torso.name = 'torso'; root.add(torso);
  torso.scale.setScalar(s);
  {
    const tee = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.146, 0.275, 8, 18), M.tee));
    tee.scale.set(1.22, 1.0, 0.78); tee.position.set(0, 0.235, 0); torso.add(tee);
    // collarbone / shoulder yoke
    const yoke = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.272, 6, 14), M.tee));
    yoke.rotation.z = Math.PI / 2; yoke.scale.set(1, 1.0, 0.94); yoke.position.set(0, 0.452, -0.002); torso.add(yoke);
    // tee hem over the shorts
    const hem = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.176, 0.07, 18, 1, true), M.tee));
    hem.scale.z = 0.76; hem.position.set(0, 0.02, 0); torso.add(hem);
    // neck
    const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.054, 0.11, 12), M.skin));
    neck.position.set(0, 0.535, 0.004); torso.add(neck);
  }
  // pelvis in shorts (static on the saddle, child of root in bike coords)
  {
    const p = cast(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), M.shorts));
    p.scale.set(0.165 * s, 0.115 * s, 0.125); p.position.set(0, 0.995, 0.33); root.add(p);
  }
  const headPivot = new THREE.Group(); headPivot.position.set(0, 0.578, 0.004); torso.add(headPivot);
  {
    const hp = headPivot;
    const skull = cast(new THREE.Mesh(new THREE.SphereGeometry(0.093, 22, 16), M.skin));
    skull.scale.set(0.87, 1.1, 0.98); skull.position.set(0, 0.095, 0); hp.add(skull);
    const jaw = cast(new THREE.Mesh(new THREE.SphereGeometry(0.071, 16, 12), M.skin));
    jaw.scale.set(0.9, 0.82, 0.9); jaw.position.set(0, 0.043, -0.02); hp.add(jaw);
    const nose = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.03, 4, 8), M.skin));
    nose.position.set(0, 0.08, -0.089); nose.rotation.x = 0.42; hp.add(nose);
    for (const sx of [-1, 1]) {
      const ear = cast(new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), M.skin));
      ear.scale.set(0.34, 0.62, 0.5); ear.position.set(sx * 0.079, 0.09, 0.012); hp.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 8, 6), M.eye);
      eye.scale.set(1.25, 0.8, 0.5); eye.position.set(sx * 0.032, 0.105, -0.081); hp.add(eye);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.008), M.hair);
      brow.position.set(sx * 0.032, 0.122, -0.085); brow.rotation.z = -sx * 0.12; hp.add(brow);
    }
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.006, 0.008), M.lip);
    mouth.position.set(0, 0.052, -0.081); hp.add(mouth);
    // hair: cap tilted back + back mass + soft fringe
    const cap = cast(new THREE.Mesh(new THREE.SphereGeometry(0.1005, 24, 16, 0, Math.PI * 2, 0, 1.95), M.hair));
    cap.scale.set(0.905, 1.085, 1.03); cap.position.set(0, 0.102, 0.006); cap.rotation.x = 0.52; hp.add(cap);
    const backHair = cast(new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), M.hair));
    backHair.scale.set(1.04, 1.0, 0.62); backHair.position.set(0, 0.065, 0.048); hp.add(backHair);
    const fringe = cast(new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), M.hair));
    fringe.scale.set(1.25, 0.5, 0.62); fringe.position.set(0.018, 0.168, -0.052); fringe.rotation.z = 0.15; hp.add(fringe);
    const sideL = cast(new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 8), M.hair));
    sideL.scale.set(0.5, 1.0, 0.85); sideL.position.set(-0.07, 0.118, 0.02); hp.add(sideL);
    const sideR = sideL.clone(); sideR.position.x = 0.07; hp.add(sideR);
  }

  // ---------- limbs ----------
  const L = { thigh: 0.44 * s, shin: 0.43 * s, upper: 0.30 * s, fore: 0.27 * s };
  const R = {};
  const mkBone = (name, radius, len, material) => { const m = bone(radius, len, material); root.add(m); R[name] = m; return m; };
  mkBone('thighL', 0.069 * s, L.thigh, M.skin);
  mkBone('thighR', 0.069 * s, L.thigh, M.skin);
  mkBone('shinL', 0.049 * s, L.shin, M.skin);
  mkBone('shinR', 0.049 * s, L.shin, M.skin);
  mkBone('upperL', 0.044 * s, L.upper, M.skin);
  mkBone('upperR', 0.044 * s, L.upper, M.skin);
  mkBone('foreL', 0.038 * s, L.fore, M.skin);
  mkBone('foreR', 0.038 * s, L.fore, M.skin);
  // shorts legs follow the upper thigh
  for (const side of ['L', 'R']) {
    const sl = bone(0.087 * s, 0.19 * s, M.shorts); sl.name = 'shortsLeg' + side; root.add(sl); R['shortsLeg' + side] = sl;
    const knee = cast(new THREE.Mesh(new THREE.SphereGeometry(0.056 * s, 12, 10), M.skin)); root.add(knee); R['knee' + side] = knee;
    const elbow = cast(new THREE.Mesh(new THREE.SphereGeometry(0.043 * s, 10, 8), M.skin)); root.add(elbow); R['elbow' + side] = elbow;
    const sleeve = bone(0.067 * s, 0.085 * s, M.tee); root.add(sleeve); R['sleeve' + side] = sleeve;
    const sh = cast(new THREE.Mesh(new THREE.SphereGeometry(0.064 * s, 12, 10), M.tee)); root.add(sh); R['shoulder' + side] = sh;
  }
  // hands: palm + pointing index finger
  const mkHand = (side) => {
    const g = new THREE.Group(); root.add(g);
    const palm = cast(new THREE.Mesh(new THREE.SphereGeometry(0.042 * s, 12, 10), M.skin));
    palm.scale.set(0.82, 0.72, 1.18); g.add(palm);
    const fingers = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.026 * s, 0.04 * s, 4, 8), M.skin));
    fingers.rotation.x = Math.PI / 2; fingers.position.set(0, -0.012 * s, -0.036 * s); fingers.scale.set(1.02, 1, 0.72); g.add(fingers);
    const index = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.0105 * s, 0.05 * s, 4, 6), M.skin));
    index.rotation.x = Math.PI / 2; index.position.set(-0.022 * s * side, -0.008 * s, -0.075 * s); g.add(index);
    return { g, index };
  };
  const handL = mkHand(-1), handR = mkHand(1);

  // shoes (stay roughly level on the pedals; follow pedal positions)
  const mkShoe = () => {
    const g = new THREE.Group(); root.add(g);
    const upper = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.044 * s, 0.155 * s, 5, 12), M.shoe));
    upper.rotation.x = Math.PI / 2; upper.scale.set(1.02, 1.0, 0.8); upper.position.set(0, 0.042 * s, -0.012); g.add(upper);
    const sole = cast(new THREE.Mesh(new THREE.BoxGeometry(0.088 * s, 0.024 * s, 0.252 * s), M.sole));
    sole.position.set(0, 0.008 * s, -0.012); g.add(sole);
    const toe = cast(new THREE.Mesh(new THREE.SphereGeometry(0.043 * s, 12, 8), M.shoe));
    toe.scale.set(1.0, 0.62, 0.9); toe.position.set(0, 0.03 * s, -0.088 * s); g.add(toe);
    const sock = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s, 0.043 * s, 0.085 * s, 10), M.sock));
    sock.position.set(0, 0.088 * s, 0.045 * s); sock.rotation.x = -0.25; g.add(sock);
    return g;
  };
  const shoeL = mkShoe(), shoeR = mkShoe();

  // ---- reusable pose vectors (bike-local) ----
  const P = {
    pelvis: V3(0, 0.995, 0.328),
    qTorso: new THREE.Quaternion(),
    shoulderCenter: V3(),
    shoulderL: V3(), shoulderR: V3(),
    handL: V3(), handR: V3(),
    elbowL: V3(), elbowR: V3(),
    hipL: V3(), hipR: V3(), kneeL: V3(), kneeR: V3(), ankleL: V3(), ankleR: V3(),
    pedalL: V3(), pedalR: V3(),
    tmpA: V3(),
  };
  const poleLeg = V3(0, 0.15, -1.0);   // knees forward
  const poleArm = V3(0.8, -0.45, 0.55); // temp, x flipped per side
  const polePoint = V3(0.45, -0.85, 0.25);
  const NOSE = V3(0, 0, -1);

  function update(st) {
    const crank = st.crankAngle || 0;
    const lean = st.lean ?? 0.30;          // torso forward lean (rad)
    const bobAmp = st.bob ?? 0;
    const laugh = st.laugh ?? 0;
    const tt = st.t || 0;
    const bob = Math.sin(crank * 2) * 0.012 * bobAmp + Math.sin(tt * 7.3) * 0.012 * laugh;
    const sway = st.sway || 0;
    // torso transform (bike-local)
    _e.set(lean + Math.sin(crank * 2 + 0.6) * 0.022 * bobAmp + Math.sin(tt * 6.1) * 0.02 * laugh, 0, sway + Math.sin(crank) * 0.03 * bobAmp, 'ZXY');
    P.qTorso.setFromEuler(_e);
    P.tmpA.set(0, 0.452 * s, 0).applyQuaternion(P.qTorso);
    P.shoulderCenter.copy(P.pelvis).add(P.tmpA);
    P.shoulderCenter.y += bob;
    P.shoulderCenter.x += Math.sin(crank) * 0.012 * bobAmp + sway * 0.10;
    torso.position.copy(P.shoulderCenter).sub(P.tmpA);
    torso.quaternion.copy(P.qTorso);
    P.tmpA.set(-0.186 * s, -0.012 * s, 0).applyQuaternion(P.qTorso);
    P.shoulderL.copy(P.shoulderCenter).add(P.tmpA);
    P.tmpA.set(0.186 * s, -0.012 * s, 0).applyQuaternion(P.qTorso);
    P.shoulderR.copy(P.shoulderCenter).add(P.tmpA);

    // ---- head look ----
    const lookYaw = st.lookYaw || 0, lookPitch = st.lookPitch || 0;
    const laughNod = Math.sin(tt * 13.0) * 0.05 * laugh + Math.sin(tt * 5.0) * 0.06 * laugh;
    const shake = Math.sin(tt * 9.5) * 0.13 * (st.headShake || 0);
    headPivot.rotation.set(-lookPitch + laughNod + 0.10, lookYaw + shake, (st.headRoll || 0) + Math.sin(tt * 4.1) * 0.05 * laugh + shake * 0.25, 'YXZ');

    // ---- legs ----
    for (const side of [-1, 1]) {
      const isR = side > 0;
      const pedal = BIKE.pedalPos(crank, side, isR ? P.pedalR : P.pedalL);
      const hip = isR ? P.hipR : P.hipL;
      const ankle = isR ? P.ankleR : P.ankleL;
      hip.set(side * 0.096 * s, P.pelvis.y - 0.018 + bob * 0.3, P.pelvis.z - 0.005);
      ankle.set(pedal.x + side * 0.004, pedal.y + 0.072 * s, pedal.z + 0.036);
      const knee = isR ? P.kneeR : P.kneeL;
      solveIK(hip, ankle, L.thigh, L.shin, poleLeg, knee);
      placeBone(isR ? R.thighR : R.thighL, hip, knee);
      placeBone(isR ? R.shinR : R.shinL, knee, ankle);
      (isR ? R.kneeR : R.kneeL).position.copy(knee);
      // shorts leg covers the upper part of the thigh
      const sl = isR ? R.shortsLegR : R.shortsLegL;
      _v4.subVectors(knee, hip).normalize();
      sl.position.copy(hip).addScaledVector(_v4, 0.13 * s);
      sl.quaternion.setFromUnitVectors(UP, _v4);
      // shoe
      const shoe = isR ? shoeR : shoeL;
      const toe = 0.09 + 0.14 * Math.sin(crank + (isR ? 0 : Math.PI)) + 0.04 * Math.sin(tt * 3.1 + side);
      shoe.position.set(pedal.x, pedal.y + 0.010, pedal.z + 0.008);
      shoe.rotation.set(toe, 0, 0);
    }

    // ---- arms ----
    const pt = st.pointR || 0, tl = st.tapL || 0, tr = st.tapR || 0;
    P.handL.copy(BIKE.gripL); P.handL.y += 0.018; P.handL.z += 0.012;
    P.handR.copy(BIKE.gripR); P.handR.y += 0.018; P.handR.z += 0.012;
    if (pt > 0) {
      _v4.set(0.46, 1.52 + bob * 0.5, -0.30);
      P.handR.lerp(_v4, pt);
    }
    if (tl > 0) {
      // tap the other rider's handlebar / forearm area across the lane gap
      const gap = st.tapGap ?? 0.78, dz = st.tapDz ?? 0;
      _v4.set(-gap + 0.30, 1.15, BIKE.gripL.z - dz);
      P.handL.lerp(_v4, tl);
    }
    if (tr > 0) {
      const gap = st.tapGap ?? 0.78, dz = st.tapDz ?? 0;
      _v4.set(gap - 0.30, 1.15, BIKE.gripR.z - dz);
      P.handR.lerp(_v4, tr);
    }
    for (const side of [-1, 1]) {
      const isR = side > 0;
      const S = isR ? P.shoulderR : P.shoulderL;
      const H = isR ? P.handR : P.handL;
      const E = isR ? P.elbowR : P.elbowL;
      poleArm.x = side * 0.8;
      if (isR && pt > 0.01) {
        _v6.copy(polePoint).lerp(poleArm, 1 - pt);
        solveIK(S, H, L.upper, L.fore, _v6, E);
      } else solveIK(S, H, L.upper, L.fore, poleArm, E);
      placeBone(isR ? R.upperR : R.upperL, S, E);
      placeBone(isR ? R.foreR : R.foreL, E, H);
      (isR ? R.elbowR : R.elbowL).position.copy(E);
      (isR ? R.shoulderR : R.shoulderL).position.copy(S);
      _v4.subVectors(E, S).normalize();
      const sleeve = isR ? R.sleeveR : R.sleeveL;
      sleeve.position.copy(S).addScaledVector(_v4, 0.045 * s);
      sleeve.quaternion.setFromUnitVectors(UP, _v4);
      const hand = isR ? handR : handL;
      hand.g.position.copy(H);
      _v5.subVectors(H, E).normalize();
      _q2.setFromUnitVectors(NOSE, _v5);
      hand.g.quaternion.copy(_q2);
      const extend = isR ? 1 + pt * 1.7 : 1;
      hand.index.scale.set(1, 1, extend);
      hand.index.position.z = -0.062 * s - 0.022 * s * (extend - 1);
    }
  }

  return { vehicle, bike, root, torso, headPivot, bones: R, dims: { s, L }, update };
}
