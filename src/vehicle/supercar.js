import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getPanelMaps, getCarbonMaps, getTireMaps, makeOpticalUnit, makeContactShadow } from '../effects/realism.js';

const MODELS = [
  { name: 'Vortex GT', paint: 0xff482d, accent: 0xffaa48, speed: 61 },
  { name: 'Apex R', paint: 0x147dcb, accent: 0x78dfff, speed: 67 },
  { name: 'Nebula S', paint: 0xe5e7ee, accent: 0xb98aff, speed: 58 }
];

export class StarbaseSupercar {
  constructor(scene, index, x, z, yaw, groundHeight) {
    this.spec = MODELS[index];
    this.name = this.spec.name;
    this.group = new THREE.Group();
    this.group.name = `STARBASE_SUPERCAR_${index}`;
    this.group.position.set(x, groundHeight(x, z), z);
    this.group.rotation.y = yaw;
    this.yaw = yaw;
    this.speed = 0;
    this.verticalSpeed = 0;
    this.piloted = false;
    this.buildModel();
    scene.add(this.group);
  }

  buildModel() {
    const panelMaps = getPanelMaps();
    const carbonMaps = getCarbonMaps();
    const tireMaps = getTireMaps();
    const paint = new THREE.MeshPhysicalMaterial({
      color: this.spec.paint,
      metalness: 0.68,
      roughness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      normalMap: panelMaps.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      envMapIntensity: 1.7
    });
    const carbon = new THREE.MeshStandardMaterial({
      color: 0x15191f,
      map: carbonMaps.map,
      normalMap: carbonMaps.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: carbonMaps.roughnessMap,
      metalness: 0.46,
      roughness: 0.38,
      envMapIntensity: 1.4
    });
    const tire = new THREE.MeshStandardMaterial({
      color: 0x0b0d10,
      normalMap: tireMaps.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: tireMaps.roughnessMap,
      roughness: 0.9,
      metalness: 0.08
    });
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x112331,
      metalness: 0.15,
      roughness: 0.04,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.56,
      ior: 1.52,
      envMapIntensity: 2.1
    });
    const accent = new THREE.MeshBasicMaterial({ color: this.spec.accent });
    const lamp = new THREE.MeshBasicMaterial({ color: 0xe9faff });
    const tail = new THREE.MeshBasicMaterial({ color: 0xff2636 });
    const alloy = new THREE.MeshStandardMaterial({ color: 0x9ea9b6, metalness: 0.92, roughness: 0.2, envMapIntensity: 1.6 });
    const brakeDisc = new THREE.MeshStandardMaterial({ color: 0x5a5f66, metalness: 0.85, roughness: 0.35 });
    const caliper = new THREE.MeshStandardMaterial({ color: 0xd23a1c, metalness: 0.5, roughness: 0.32 });
    const interior = new THREE.MeshStandardMaterial({ color: 0x171b21, roughness: 0.72, metalness: 0.12 });
    const add = (geometry, material, x, y, z) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    const box = (w, h, d, mat, x, y, z) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);

    add(new RoundedBoxGeometry(2.18, 0.42, 4.65, 3, 0.18), paint, 0, 0.57, 0);
    add(new RoundedBoxGeometry(1.95, 0.3, 1.25, 3, 0.14), paint, 0, 0.68, 1.83);
    add(new RoundedBoxGeometry(1.96, 0.33, 1.05, 3, 0.13), paint, 0, 0.7, -1.84);
    const canopy = add(new RoundedBoxGeometry(1.66, 0.55, 2.08, 3, 0.25), glass, 0, 1.01, -0.24);
    canopy.rotation.x = -0.055;
    box(1.62, 0.08, 0.95, paint, 0, 1.31, -0.6);
    box(2.15, 0.1, 0.6, carbon, 0, 0.32, 2.28);
    box(2.04, 0.15, 0.38, carbon, 0, 0.35, -2.25);
    box(1.56, 0.06, 0.28, carbon, 0, 1.02, -2.35);
    box(0.07, 0.25, 0.08, carbon, -0.67, 0.9, -2.25);
    box(0.07, 0.25, 0.08, carbon, 0.67, 0.9, -2.25);
    box(0.84, 0.035, 0.48, carbon, 0, 0.88, 1.47); // hood vent
    box(0.84, 0.03, 0.13, accent, 0, 0.91, 1.57);
    for (const side of [-1, 1]) {
      box(0.16, 0.16, 2.7, carbon, side * 1.08, 0.31, 0);
      box(0.42, 0.11, 0.12, lamp, side * 0.73, 0.63, 2.34);
      box(0.54, 0.1, 0.12, tail, side * 0.72, 0.66, -2.34);
      box(0.27, 0.13, 0.23, paint, side * 1.05, 1.0, 0.47); // mirrors
      box(0.08, 0.12, 0.75, accent, side * 1.02, 0.47, 0.15);
      for (const z of [-1.45, 1.43]) {
        const tyre = add(new THREE.CylinderGeometry(0.4, 0.4, 0.27, 24), tire, side * 1.09, 0.4, z);
        tyre.rotation.z = Math.PI / 2;
        const rim = add(new THREE.CylinderGeometry(0.25, 0.25, 0.29, 12), alloy, side * 1.09, 0.4, z);
        rim.rotation.z = Math.PI / 2;
        const hub = add(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 12), accent, side * 1.09, 0.4, z);
        hub.rotation.z = Math.PI / 2;

        // Five split spokes, a ventilated rotor and a coloured caliper.
        const faceX = side * 1.235;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const spoke = add(new THREE.BoxGeometry(0.035, 0.23, 0.055), alloy, faceX, 0.4 + Math.cos(a) * 0.17, z + Math.sin(a) * 0.17);
          spoke.rotation.x = a;
        }
        const rotor = add(new THREE.CylinderGeometry(0.26, 0.26, 0.022, 20), brakeDisc, side * 1.16, 0.4, z);
        rotor.rotation.z = Math.PI / 2;
        box(0.045, 0.15, 0.11, caliper, side * 1.21, 0.53, z + 0.02);
      }
    }
    // Bucket seats, dash and wheel read through the tinted canopy.
    box(1.42, 0.09, 0.34, interior, 0, 0.87, 0.5);
    box(0.44, 0.52, 0.52, interior, -0.36, 0.94, -0.05);
    box(0.44, 0.52, 0.52, interior, 0.36, 0.94, -0.05);
    box(0.34, 0.32, 0.08, interior, -0.36, 1.31, -0.32);
    box(0.34, 0.32, 0.08, interior, 0.36, 1.31, -0.32);
    const steering = add(new THREE.TorusGeometry(0.14, 0.022, 6, 16), interior, -0.36, 1.08, 0.4);
    steering.rotation.x = -1.05;

    // Roof sensor pod: forward cameras / LiDAR like a real autonomous hypercar.
    const podMount = add(new THREE.CylinderGeometry(0.06, 0.08, 0.06, 10), carbon, 0, 1.39, -1.0);
    const pod = makeOpticalUnit({ radius: 0.06, scale: 0.9, cable: true });
    pod.position.set(0, 1.45, -1.0);
    this.group.add(pod);
    podMount.castShadow = true;

    // Twin exhaust tips and rear diffuser strakes.
    for (const side of [-1, 1]) {
      const tip = add(new THREE.CylinderGeometry(0.065, 0.075, 0.18, 14, 1, true), alloy, side * 0.55, 0.4, -2.42);
      tip.rotation.x = Math.PI / 2;
      const soot = add(new THREE.CircleGeometry(0.055, 12), interior, side * 0.55, 0.4, -2.52);
      soot.rotation.y = Math.PI;
      for (let i = 0; i < 3; i++) {
        box(0.05, 0.16, 0.16, carbon, side * (0.18 + i * 0.16), 0.31, -2.46);
      }
    }

    // Contact shadow grounds the car even where terrain shadows are disabled.
    const shadow = makeContactShadow(3.4, 5.4, 0.5);
    shadow.position.y = 0.025;
    this.group.add(shadow);

    // Each silhouette has a distinct rear treatment.
    if (this.name === 'Apex R') {
      box(1.9, 0.08, 0.4, carbon, 0, 1.18, -2.2);
      box(1.78, 0.025, 0.06, accent, 0, 1.23, -2.18);
    } else if (this.name === 'Nebula S') {
      box(1.7, 0.04, 0.22, accent, 0, 0.89, -2.33);
    }
  }

  board() {
    this.piloted = true;
    this.speed = 0;
  }

  disembark() {
    this.piloted = false;
    this.speed = 0;
    return this.group.position.clone();
  }

  updatePiloted(dt, input, groundHeight, resolveCollisions) {
    const throttle = input.throttle || 0;
    const maxSpeed = this.spec.speed * (input.nitro ? 1.25 : 1);
    const target = throttle >= 0 ? throttle * maxSpeed : throttle * maxSpeed * 0.38;
    this.speed = THREE.MathUtils.damp(this.speed, input.handbrake ? 0 : target, input.handbrake ? 8 : 2.8, dt);
    if (Math.abs(this.speed) < 0.05) this.speed = 0;
    this.yaw -= (input.steer || 0) * Math.min(1, Math.abs(this.speed) / 6) * Math.sign(this.speed || 1) * 1.7 * dt;
    this.group.position.x += Math.sin(this.yaw) * this.speed * dt;
    this.group.position.z += Math.cos(this.yaw) * this.speed * dt;
    this.group.position.y = groundHeight(this.group.position.x, this.group.position.z);
    resolveCollisions?.(this.group.position, 1.3, this.group.position.y);
    this.group.position.y = groundHeight(this.group.position.x, this.group.position.z);
    this.group.rotation.y = this.yaw;
  }
}

export const SUPERCar_SPECS = MODELS;
