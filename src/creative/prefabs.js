import * as THREE from 'three';
import { PREFAB_BY_ID } from './palette.js';

// Small, self-contained prefab factory for sandbox builds. The career base
// keeps its own scene graph in progression/baseWorld.js so career saves and
// visuals remain completely independent.
const geometry = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 10),
  sphere: new THREE.SphereGeometry(1, 10, 6)
};

const materials = {
  solar: new THREE.MeshStandardMaterial({ color: 0x2a4669, metalness: 0.45, roughness: 0.34 }),
  water: new THREE.MeshStandardMaterial({ color: 0x53a9c1, metalness: 0.36, roughness: 0.38 }),
  greenhouse: new THREE.MeshStandardMaterial({ color: 0x5b9c79, metalness: 0.18, roughness: 0.58 }),
  habitat: new THREE.MeshStandardMaterial({ color: 0xd5c3a0, metalness: 0.28, roughness: 0.52 }),
  lab: new THREE.MeshStandardMaterial({ color: 0x91a8ce, metalness: 0.36, roughness: 0.4 }),
  storage: new THREE.MeshStandardMaterial({ color: 0x9a8b78, metalness: 0.24, roughness: 0.62 }),
  trim: new THREE.MeshStandardMaterial({ color: 0xe1c58e, metalness: 0.6, roughness: 0.3 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0x9bdcc9, transparent: true, opacity: 0.5, metalness: 0.1,
    roughness: 0.18, depthWrite: false
  }),
  crop: new THREE.MeshStandardMaterial({ color: 0x76ba68, roughness: 0.82 }),
  lamp: new THREE.MeshStandardMaterial({
    color: 0xffdd99, emissive: 0xffa53d, emissiveIntensity: 1.3, roughness: 0.36
  })
};

function addPart(group, meshGeometry, material, x, y, z, sx, sy, sz) {
  const mesh = new THREE.Mesh(meshGeometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function makeSolar(group, material) {
  addPart(group, geometry.box, materials.trim, 0, 0.35, 0, 23, 0.7, 23);
  for (const side of [-1, 1]) {
    addPart(group, geometry.box, materials.trim, side * 5, 2, 0, 0.6, 3, 0.6);
    const panel = addPart(group, geometry.box, material, side * 5, 4, 0, 9, 0.25, 15);
    panel.rotation.z = side * 0.18;
    addPart(group, geometry.box, materials.trim, side * 5, 4.2, 0, 0.16, 0.18, 15.2);
  }
}

function makeWater(group, material) {
  addPart(group, geometry.box, materials.trim, 0, 0.35, 0, 23, 0.7, 23);
  for (const side of [-1, 1]) addPart(group, geometry.cylinder, material, side * 5, 4.5, 0, 3.5, 8, 3.5);
  addPart(group, geometry.box, materials.trim, 0, 2.6, 0, 13, 0.5, 2);
  addPart(group, geometry.cylinder, materials.lamp, 7.8, 7.2, 7.2, 0.35, 3.5, 0.35);
}

function makeGreenhouse(group, material) {
  addPart(group, geometry.box, materials.trim, 0, 0.35, 0, 23, 0.7, 23);
  addPart(group, geometry.box, material, 0, 2, 0, 20, 3, 18);
  addPart(group, geometry.box, materials.glass, 0, 5, 0, 19, 3, 17);
  addPart(group, geometry.box, materials.trim, 0, 7.25, 0, 8, 0.3, 8);
  const stem = addPart(group, geometry.cylinder, materials.crop, 0, 6.4, 0, 0.6, 2, 0.6);
  stem.name = 'cropStem';
  const leaves = addPart(group, geometry.sphere, materials.crop, 0, 7.5, 0, 2.3, 1.2, 2.3);
  leaves.name = 'cropLeaves';
}

function makeHabitat(group, material) {
  addPart(group, geometry.box, materials.trim, 0, 0.35, 0, 23, 0.7, 23);
  addPart(group, geometry.cylinder, material, 0, 4.5, 0, 8, 8, 8);
  addPart(group, geometry.cylinder, materials.trim, 0, 9, 0, 8.5, 0.6, 8.5);
  addPart(group, geometry.box, materials.glass, 0, 6, -7.6, 4, 1.3, 0.2);
  addPart(group, geometry.cylinder, materials.lamp, 6.8, 1.4, 6.8, 0.35, 2.1, 0.35);
}

function makeLab(group, material) {
  addPart(group, geometry.box, materials.trim, 0, 0.35, 0, 23, 0.7, 23);
  addPart(group, geometry.box, material, 0, 4.5, 0, 18, 8, 16);
  addPart(group, geometry.box, materials.glass, 0, 6, -8.1, 13, 2, 0.5);
  addPart(group, geometry.cylinder, materials.trim, 5, 10.5, 2, 0.4, 4, 0.4);
  addPart(group, geometry.sphere, materials.lamp, 5, 12.7, 2, 0.7, 0.7, 0.7);
}

function makeStorage(group, material) {
  addPart(group, geometry.box, materials.trim, 0, 0.35, 0, 23, 0.7, 23);
  addPart(group, geometry.box, material, 0, 4, 0, 18, 7, 18);
  for (const z of [-6, 0, 6]) addPart(group, geometry.box, materials.trim, 0, 4, z, 19, 0.28, 0.28);
  addPart(group, geometry.box, materials.lamp, -9.1, 4.8, 0, 0.18, 1.1, 4.5);
}

const builders = {
  solar: makeSolar,
  water: makeWater,
  greenhouse: makeGreenhouse,
  habitat: makeHabitat,
  lab: makeLab,
  storage: makeStorage
};

export function createPrefabGroup(type, options = {}) {
  const def = PREFAB_BY_ID[type];
  const group = new THREE.Group();
  group.name = `Creative prefab ${type}`;
  group.userData.creative = 'prefab';
  group.userData.prefabType = type;
  const material = options.material || materials[type] || materials.storage;
  (builders[type] || makeStorage)(group, material);

  if (options.ghost) {
    group.traverse(object => {
      if (object.isMesh) {
        object.material = options.material;
        object.castShadow = false;
        object.receiveShadow = false;
      }
    });
  }

  group.userData.height = def?.height || 12;
  group.userData.size = def?.size || 22;
  return group;
}

export function disposePrefabResources() {
  Object.values(geometry).forEach(item => item.dispose());
  Object.values(materials).forEach(item => item.dispose());
}

export { materials as prefabMaterials };
