// R8: local reflection probe for House C glazing. Captures the surrounding sky/foliage/yard once after the
// world is built, prefilters via PMREM, then applies it only to House C glass materials. This replaces the
// generic scene-sky reflection on the window panes with a position-appropriate local environment reflection.
import * as THREE from 'three';
import { roadX, LANDMARKS } from './layout.js';

export function createHouseCGlassProbe({ scene, renderer, buildings, size = 256, glassEnvIntensity = 2.2 }) {
  const house = buildings && buildings.group && buildings.group.getObjectByName('houseC');
  if (!house) return null;
  const glassMeshes = [];
  house.traverse((o) => {
    if (o.isMesh && /^glass_/i.test((o.material && o.material.name) || '')) glassMeshes.push(o);
  });
  if (!glassMeshes.length) return null;

  const oldVis = glassMeshes.map((m) => m.visible);
  glassMeshes.forEach((m) => { m.visible = false; });
  const cubeRT = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  const cubeCam = new THREE.CubeCamera(0.25, 180, cubeRT);
  const L = LANDMARKS.houseC;
  // Just in front of the sand-plaster facade, centred on the door/window plane at eye height.
  cubeCam.position.set(roadX(L.z) + L.lateral + 5.5, 1.8, L.z);
  scene.add(cubeCam);

  const prevTone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  cubeCam.update(renderer, scene);
  renderer.toneMapping = prevTone;
  cubeCam.removeFromParent();

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const envRT = pmrem.fromCubemap(cubeRT.texture);
  pmrem.dispose();

  const clones = new Map();
  glassMeshes.forEach((o) => {
    const m = o.material;
    let n = clones.get(m);
    if (!n) {
      n = m.clone();
      n.name = m.name + '_houseCProbe';
      n.envMap = envRT.texture;
      n.envMapIntensity = glassEnvIntensity;
      n.needsUpdate = true;
      clones.set(m, n);
    }
    o.material = n;
  });
  glassMeshes.forEach((m, i) => { m.visible = oldVis[i]; });

  return {
    house, cubeRT, envRT, glassMeshes, glassMaterials: [...clones.values()],
    dispose() {
      for (const m of clones.values()) m.dispose();
      envRT.dispose(); cubeRT.dispose();
    },
  };
}