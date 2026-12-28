import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  getCarPaintMaps,
  getCarbonMaps,
  getCarTireMaps,
  getBrakeRotorMaps,
  getHeadlightMap,
  getTaillightMap,
  getLeatherInteriorMaps,
  makeOpticalUnit,
  makeContactShadow
} from '../effects/realism.js';

const MODELS = [
  { name: 'Vortex GT', paint: 0xff482d, accent: 0xffaa48, speed: 61 },
  { name: 'Apex R', paint: 0x147dcb, accent: 0x78dfff, speed: 67 },
  { name: 'Nebula S', paint: 0xe5e7ee, accent: 0xb98aff, speed: 58 }
];

const WHEEL_RADIUS = 0.345; // 690mm OD realistic hypercar tire

export class StarbaseSupercar {
  constructor(scene, index, x, z, yaw, groundHeight) {
    this.index = index;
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
    this.wheels = [];
    this.frontWheelPivots = [];
    this.buildModel();
    scene.add(this.group);
  }

  buildModel() {
    const paintMaps = getCarPaintMaps(this.spec.paint, this.spec.accent, this.index);
    const carbonMaps = getCarbonMaps();
    const tireMaps = getCarTireMaps();
    const rotorMaps = getBrakeRotorMaps();
    const headlightMap = getHeadlightMap();
    const taillightMap = getTaillightMap();
    const leatherMaps = getLeatherInteriorMaps();

    const paint = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: paintMaps.map,
      metalness: 0.72,
      roughness: 0.2,
      roughnessMap: paintMaps.roughnessMap,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      normalMap: paintMaps.normalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      envMapIntensity: 1.85
    });
    const carbon = new THREE.MeshStandardMaterial({
      color: 0x15191f,
      map: carbonMaps.map,
      normalMap: carbonMaps.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: carbonMaps.roughnessMap,
      metalness: 0.46,
      roughness: 0.36,
      envMapIntensity: 1.4
    });
    const tire = new THREE.MeshStandardMaterial({
      color: 0x181b20,
      map: tireMaps.map,
      normalMap: tireMaps.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: tireMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.06
    });
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x112331,
      metalness: 0.15,
      roughness: 0.03,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.56,
      ior: 1.52,
      envMapIntensity: 2.2
    });
    const accent = new THREE.MeshBasicMaterial({ color: this.spec.accent });
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff, map: headlightMap });
    const tail = new THREE.MeshBasicMaterial({ color: 0xffffff, map: taillightMap });
    const alloy = new THREE.MeshStandardMaterial({ color: 0xaab4c0, metalness: 0.94, roughness: 0.18, envMapIntensity: 1.7 });
    const brakeDisc = new THREE.MeshStandardMaterial({
      color: 0x8a9099,
      map: rotorMaps.map,
      normalMap: rotorMaps.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      metalness: 0.88,
      roughness: 0.32
    });
    const caliper = new THREE.MeshStandardMaterial({ color: 0xd23a1c, metalness: 0.5, roughness: 0.3 });
    const interior = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leatherMaps.map,
      normalMap: leatherMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: leatherMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.08
    });
    const add = (geometry, material, x, y, z, parent = this.group) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const box = (w, h, d, mat, x, y, z) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);

    // Realistic modern hypercar proportions: ~1.98m W × 4.62m L × 1.19m H, wheelbase 2.70m, ground clearance 0.14m
    add(new RoundedBoxGeometry(1.98, 0.38, 4.48, 3, 0.15), paint, 0, 0.50, 0);
    add(new RoundedBoxGeometry(1.80, 0.27, 1.24, 3, 0.12), paint, 0, 0.60, 1.66);
    add(new RoundedBoxGeometry(1.84, 0.30, 1.06, 3, 0.12), paint, 0, 0.62, -1.72);
    const canopy = add(new RoundedBoxGeometry(1.52, 0.48, 1.98, 3, 0.22), glass, 0, 0.90, -0.20);
    canopy.rotation.x = -0.055;
    box(1.48, 0.07, 0.92, paint, 0, 1.155, -0.52);
    box(1.98, 0.08, 0.56, carbon, 0, 0.24, 2.08); // front splitter
    box(1.88, 0.14, 0.36, carbon, 0, 0.28, -2.14); // rear diffuser
    box(1.48, 0.05, 0.26, carbon, 0, 0.94, -2.18); // rear wing
    box(0.06, 0.22, 0.07, carbon, -0.60, 0.83, -2.10);
    box(0.06, 0.22, 0.07, carbon, 0.60, 0.83, -2.10);
    box(0.76, 0.03, 0.46, carbon, 0, 0.77, 1.38); // hood vent
    box(0.76, 0.025, 0.11, accent, 0, 0.795, 1.48);

    for (const side of [-1, 1]) {
      box(0.14, 0.13, 2.52, carbon, side * 0.96, 0.24, 0); // side skirts
      box(0.38, 0.10, 0.08, lamp, side * 0.66, 0.54, 2.24); // LED headlight
      box(0.50, 0.09, 0.08, tail, side * 0.65, 0.58, -2.23); // LED taillight
      box(0.24, 0.11, 0.20, paint, side * 0.96, 0.88, 0.44); // wing mirrors
      box(0.07, 0.10, 0.68, accent, side * 0.94, 0.40, 0.14);

      for (const z of [-1.35, 1.35]) {
        const isFront = z > 0;
        const tireWidth = isFront ? 0.28 : 0.31;
        const trackX = side * 0.94;
        const pivot = new THREE.Group();
        pivot.position.set(trackX, WHEEL_RADIUS, z);
        this.group.add(pivot);
        if (isFront) this.frontWheelPivots.push(pivot);

        const spinGroup = new THREE.Group();
        pivot.add(spinGroup);
        this.wheels.push(spinGroup);

        const tyre = add(new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, tireWidth, 26), tire, 0, 0, 0, spinGroup);
        tyre.rotation.z = Math.PI / 2;
        const rim = add(new THREE.CylinderGeometry(0.23, 0.23, tireWidth + 0.02, 14), alloy, 0, 0, 0, spinGroup);
        rim.rotation.z = Math.PI / 2;
        const hub = add(new THREE.CylinderGeometry(0.08, 0.08, tireWidth + 0.03, 12), accent, 0, 0, 0, spinGroup);
        hub.rotation.z = Math.PI / 2;

        // Five split spokes inside the wheel barrel
        const faceX = side * (tireWidth * 0.5 + 0.006);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const spoke = add(new THREE.BoxGeometry(0.03, 0.21, 0.048), alloy, faceX, Math.cos(a) * 0.15, Math.sin(a) * 0.15, spinGroup);
          spoke.rotation.x = a;
        }
        // Ventilated cross-drilled rotor spins with the wheel; caliper stays fixed on pivot
        const rotor = add(new THREE.CylinderGeometry(0.21, 0.21, 0.022, 22), brakeDisc, side * 0.06, 0, 0, spinGroup);
        rotor.rotation.z = Math.PI / 2;
        const caliperMesh = add(new THREE.BoxGeometry(0.045, 0.13, 0.10), caliper, side * 0.105, 0.11, 0.02, pivot);
        caliperMesh.castShadow = true;
      }
    }

    // Perforated leather bucket seats, dash, and steering wheel visible through tinted canopy
    box(1.30, 0.08, 0.30, interior, 0, 0.77, 0.44);
    box(0.40, 0.46, 0.48, interior, -0.33, 0.84, -0.05);
    box(0.40, 0.46, 0.48, interior, 0.33, 0.84, -0.05);
    box(0.30, 0.28, 0.07, interior, -0.33, 1.13, -0.30);
    box(0.30, 0.28, 0.07, interior, 0.33, 1.13, -0.30);
    const steering = add(new THREE.TorusGeometry(0.13, 0.02, 6, 16), interior, -0.33, 0.96, 0.36);
    steering.rotation.x = -1.05;

    // Low-profile roof sensor pod
    const podMount = add(new THREE.CylinderGeometry(0.05, 0.07, 0.05, 10), carbon, 0, 1.21, -0.88);
    const pod = makeOpticalUnit({ radius: 0.05, scale: 0.85, cable: true });
    pod.position.set(0, 1.26, -0.88);
    this.group.add(pod);
    podMount.castShadow = true;

    // Twin exhaust tips and rear diffuser strakes
    for (const side of [-1, 1]) {
      const tip = add(new THREE.CylinderGeometry(0.058, 0.068, 0.16, 14, 1, true), alloy, side * 0.50, 0.33, -2.28);
      tip.rotation.x = Math.PI / 2;
      const soot = add(new THREE.CircleGeometry(0.048, 12), interior, side * 0.50, 0.33, -2.37);
      soot.rotation.y = Math.PI;
      for (let i = 0; i < 3; i++) {
        box(0.045, 0.14, 0.15, carbon, side * (0.16 + i * 0.14), 0.26, -2.32);
      }
    }

    // Contact shadow grounds the car tightly under its realistic footprint
    const shadow = makeContactShadow(2.75, 5.1, 0.52);
    shadow.position.y = 0.02;
    this.group.add(shadow);

    // Distinct rear aero treatment per model
    if (this.name === 'Apex R') {
      box(1.76, 0.07, 0.36, carbon, 0, 1.07, -2.06);
      box(1.66, 0.022, 0.055, accent, 0, 1.11, -2.04);
    } else if (this.name === 'Nebula S') {
      box(1.58, 0.036, 0.20, accent, 0, 0.81, -2.18);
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

    // Distance-based substepping so high-speed supercars cannot tunnel through thin gates or walls
    const totalDist = Math.abs(this.speed) * dt;
    const substeps = Math.max(1, Math.ceil(totalDist / 0.45));
    const subDt = dt / substeps;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    for (let s = 0; s < substeps; s++) {
      this.group.position.x += sinY * this.speed * subDt;
      this.group.position.z += cosY * this.speed * subDt;
      const gY = groundHeight(this.group.position.x, this.group.position.z, this.group.position.y, 1.2);
      this.group.position.y = gY;
      if (resolveCollisions) {
        const hit = resolveCollisions(this.group.position, 1.65, gY, 1.3);
        if (hit) {
          const vn = sinY * hit.nx + cosY * hit.nz;
          if (vn * this.speed < 0) {
            this.speed *= Math.max(0, 1 - Math.abs(vn));
            if (Math.abs(this.speed) < 0.2) this.speed = 0;
          }
        }
      }
    }

    const x = this.group.position.x;
    const z = this.group.position.z;
    const centerY = groundHeight(x, z, this.group.position.y, 1.2);
    const frontY = groundHeight(x + sinY * 1.35, z + cosY * 1.35, centerY, 1.2);
    const rearY = groundHeight(x - sinY * 1.35, z - cosY * 1.35, centerY, 1.2);
    const rightY = groundHeight(x + cosY * 0.94, z - sinY * 0.94, centerY, 1.2);
    const leftY = groundHeight(x - cosY * 0.94, z + sinY * 0.94, centerY, 1.2);
    this.group.position.y = centerY;

    const pitch = THREE.MathUtils.clamp(Math.atan2(rearY - frontY, 2.7), -0.45, 0.45);
    const roll = THREE.MathUtils.clamp(Math.atan2(rightY - leftY, 1.88), -0.35, 0.35);
    this.group.rotation.set(pitch, this.yaw, roll, 'YXZ');

    // Spin wheels proportionally to linear ground speed and steer front pivots
    const spin = (this.speed * dt) / WHEEL_RADIUS;
    for (const wheel of this.wheels) wheel.rotation.x += spin;
    const steerAngle = -(input.steer || 0) * 0.36;
    for (const pivot of this.frontWheelPivots) pivot.rotation.y = steerAngle;
  }
}

export const SUPERCar_SPECS = MODELS;
