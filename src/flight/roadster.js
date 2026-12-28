import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  getSuitMaps,
  getCarPaintMaps,
  getCarbonMaps,
  getCarTireMaps,
  getHeadlightMap,
  getTaillightMap,
  getLeatherInteriorMaps,
  makeOpticalUnit
} from '../effects/realism.js';
import { FLIGHT_PHASES } from './missionPhysics.js';

// ---------------------------------------------------------------------------
// Flying Tesla Roadster + Starman.
//
// This is a deliberate, physics-adjacent easter egg rather than a car driving
// on the surface: it hovers/orbits the Starbase and can accompany the ship in
// orbit and on interplanetary cruise. It works on both Mars and Earth.
// ---------------------------------------------------------------------------
export class FlyingRoadster {
  constructor(scene, physics, options = {}) {
    this.scene = scene;
    this.physics = physics;
    this.options = options;
    this.enabled = false;
    this.time = 0;
    this.planetId = 'mars';
    this.speed = 0; this.verticalSpeed = 0;
    this.yaw = 0; this.pitch = 0; this.roll = 0;

    this.group = new THREE.Group();
    this.group.name = 'FLYING_ROADSTER';
    this.group.visible = false;
    this.scene.add(this.group);

    this.buildModel();
    this._anchor = new THREE.Vector3();
    this._tangent = new THREE.Vector3();
  }

  buildModel() {
    const paintMaps = getCarPaintMaps(0x99000a, 0x22262e, 0);
    const carbonMaps = getCarbonMaps();
    const tireMaps = getCarTireMaps();
    const suitMaps = getSuitMaps();
    const headlightMap = getHeadlightMap();
    const taillightMap = getTaillightMap();
    const leatherMaps = getLeatherInteriorMaps();
    const paint = new THREE.MeshPhysicalMaterial({
      clearcoat: 1, clearcoatRoughness: 0.05,
      color: 0xffffff,
      map: paintMaps.map,
      metalness: 0.88,
      roughness: 0.17,
      roughnessMap: paintMaps.roughnessMap,
      normalMap: paintMaps.normalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      envMapIntensity: 1.9
    });
    const carbon = new THREE.MeshStandardMaterial({
      color: 0x15191f,
      map: carbonMaps.map,
      normalMap: carbonMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: carbonMaps.roughnessMap,
      metalness: 0.55,
      roughness: 0.36,
      envMapIntensity: 1.4
    });
    const black = new THREE.MeshStandardMaterial({
      color: 0x14171c,
      map: tireMaps.map,
      normalMap: tireMaps.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: tireMaps.roughnessMap,
      metalness: 0.12,
      roughness: 0.88
    });
    const interior = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leatherMaps.map,
      normalMap: leatherMaps.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: leatherMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.08
    });
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x0a1c2a,
      metalness: 0.12,
      roughness: 0.04,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.52,
      transmission: 0.5,
      ior: 1.52,
      envMapIntensity: 2.0
    });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe6edf3, metalness: 0.98, roughness: 0.1, envMapIntensity: 1.8 });
    const white = new THREE.MeshStandardMaterial({
      color: 0xf5f8fa,
      map: suitMaps.map,
      normalMap: suitMaps.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: suitMaps.roughnessMap,
      roughness: 0.64,
      metalness: 0.08,
      envMapIntensity: 1.1
    });
    const visor = new THREE.MeshPhysicalMaterial({
      color: 0x0a0d12,
      metalness: 0.72,
      roughness: 0.02,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      iridescence: 1,
      iridescenceIOR: 1.45,
      envMapIntensity: 2.2,
      emissive: 0x6f4d16,
      emissiveIntensity: 0.16
    });

    // Sculpted aerodynamic Midnight Cherry Roadster body (~4.35m L × 1.94m W × 1.16m H, wheelbase 2.65m)
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.94, 0.42, 4.18, 3, 0.16), paint);
    body.position.y = 0.46;
    this.group.add(body);

    // Front aerodynamic splitter & aggressive nose cone
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.07, 0.82), carbon);
    splitter.position.set(0, 0.22, 2.08);
    this.group.add(splitter);

    const nose = new THREE.Mesh(new RoundedBoxGeometry(1.80, 0.29, 1.08, 3, 0.12), paint);
    nose.position.set(0, 0.53, 2.02);
    nose.rotation.x = -0.09;
    this.group.add(nose);

    // Hood scoop / indentation
    const hoodScoop = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 1.4), carbon);
    hoodScoop.position.set(0, 0.62, 1.4);
    this.group.add(hoodScoop);

    // Rear diffuser and ducktail spoiler
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.18, 0.8), carbon);
    diffuser.position.set(0, 0.28, -2.15);
    diffuser.rotation.x = 0.12;
    this.group.add(diffuser);

    const rear = new THREE.Mesh(new RoundedBoxGeometry(2.02, 0.40, 1.05, 3, 0.12), paint);
    rear.position.set(0, 0.56, -2.02);
    this.group.add(rear);

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.08, 0.42), carbon);
    spoiler.position.set(0, 0.82, -2.48);
    spoiler.rotation.x = -0.14;
    this.group.add(spoiler);

    // Side aero skirts and rocker panels
    for (const sx of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 2.9), carbon);
      skirt.position.set(sx * 1.04, 0.26, 0);
      this.group.add(skirt);

      // Side mirrors
      const mirrorArm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 6), carbon);
      mirrorArm.rotation.z = sx * 0.8;
      mirrorArm.position.set(sx * 0.95, 0.96, 0.52);
      this.group.add(mirrorArm);

      const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.14), paint);
      mirrorHousing.position.set(sx * 1.08, 1.02, 0.52);
      this.group.add(mirrorHousing);
    }

    const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.64, 0.56, 1.88, 3, 0.16), glass);
    cabin.position.set(0, 0.92, -0.15);
    this.group.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 1.16), paint);
    roof.position.set(0, 1.16, -0.22);
    this.group.add(roof);

    // Windshield frames and roll hoop
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.64, 8), carbon);
      pillar.position.set(side * 0.76, 0.97, 0.64);
      pillar.rotation.x = 0.3;
      this.group.add(pillar);
    }
    const rollHoop = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 8, 16, Math.PI), carbon);
    rollHoop.position.set(0, 1.08, -0.75);
    this.group.add(rollHoop);

    // Luxury Interior: Steering Yoke & Center Touchscreen
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.20, 0.46), interior);
    dash.position.set(0, 0.85, 0.42);
    this.group.add(dash);

    const centerScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.34, 0.04),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    centerScreen.position.set(0, 0.88, 0.22);
    centerScreen.rotation.x = -0.32;
    this.group.add(centerScreen);

    const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.02, 6, 16, Math.PI * 1.3), carbon);
    yoke.position.set(-0.38, 0.94, 0.22);
    yoke.rotation.x = -0.35;
    this.group.add(yoke);

    // Wheels with chrome hub caps (realistic 0.34m radius, 2.65m wheelbase).
    const wheelPositions = [
      [-0.94, 0.34, 1.32], [0.94, 0.34, 1.32],
      [-0.94, 0.34, -1.33], [0.94, 0.34, -1.33]
    ];
    for (const [x, y, z] of wheelPositions) {
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 22), black);
      tyre.rotation.z = Math.PI / 2;
      tyre.position.set(x, y, z);
      this.group.add(tyre);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.25, 14), chrome);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, y, z);
      this.group.add(hub);
    }

    // Headlights / tail lights with realistic LED optics textures.
    const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: headlightMap });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: taillightMap });
    for (const side of [-1, 1]) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.12, 0.08), headMat);
      head.position.set(side * 0.60, 0.59, 2.52);
      this.group.add(head);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.07), tailMat);
      tail.position.set(side * 0.60, 0.62, -2.42);
      this.group.add(tail);
    }

    // Starman in the driver seat.
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.24, 5, 10), white);
    torso.position.set(-0.38, 1.18, -0.16);
    torso.rotation.x = -0.18;
    this.group.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), white);
    head.position.set(-0.38, 1.54, -0.15);
    this.group.add(head);

    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 12, 8, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.3, Math.PI * 0.38),
      visor
    );
    face.position.set(-0.38, 1.55, -0.04);
    face.rotation.x = -0.1;
    this.group.add(face);

    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.28, 4, 8), white);
    arm.position.set(-0.53, 1.16, 0.1);
    arm.rotation.z = 0.7;
    arm.rotation.x = -0.6;
    this.group.add(arm);
    const arm2 = arm.clone();
    arm2.position.x = -0.23;
    arm2.rotation.z = -0.7;
    this.group.add(arm2);

    // Seated legs, boots, harness and helmet seal complete the figure.
    for (const sx of [-1, 1]) {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.3, 4, 8), white);
      thigh.position.set(-0.38 + sx * 0.11, 0.93, 0.16);
      thigh.rotation.x = Math.PI / 2.5;
      this.group.add(thigh);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.28), black);
      boot.position.set(-0.38 + sx * 0.11, 0.76, 0.38);
      this.group.add(boot);
    }
    const harness = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, 0.025), black);
    harness.position.set(-0.38, 1.2, 0.03);
    harness.rotation.x = -0.18;
    this.group.add(harness);
    const seal = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.012, 5, 16), chrome);
    seal.position.set(-0.38, 1.45, -0.13);
    seal.rotation.x = Math.PI / 2;
    this.group.add(seal);
    const chestCam = makeOpticalUnit({ radius: 0.045, scale: 0.55 });
    chestCam.position.set(-0.22, 1.28, 0.02);
    chestCam.rotation.y = Math.PI / 2;
    this.group.add(chestCam);

    // Underbody hover thrusters and their glow cones.
    this.thrusterMats = [];
    this.flames = [];
    for (const [x, z] of [[-0.7, 0.9], [0.7, 0.9], [-0.7, -1.0], [0.7, -1.0]]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.24, 10), chrome);
      pod.position.set(x, 0.22, z);
      this.group.add(pod);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x72d8ff,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      this.thrusterMats.push(mat);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.15, 10), mat);
      flame.rotation.x = Math.PI;
      flame.position.set(x, -0.33, z);
      this.group.add(flame);
      this.flames.push(flame);
    }

    const glow = new THREE.PointLight(0x59c8ff, 1.4, 14, 2);
    glow.position.set(0, -0.2, 0);
    this.group.add(glow);

    this.group.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  toggle() {
    this.enabled = !this.enabled;
    this.group.visible = this.enabled;
    return this.enabled;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.group.visible = this.enabled;
  }

  setPlanet(planetId) {
    this.planetId = planetId;
  }

  board(startPos, startYaw = 0) {
    this.enabled = true;
    this.isPiloted = true;
    this.group.visible = true;
    this.speed = 0;
    this.verticalSpeed = 0;
    this.yaw = startYaw;
    this.pitch = 0;
    this.roll = 0;
    this.group.position.copy(startPos);
    return true;
  }

  disembark() {
    this.isPiloted = false;
    return this.group.position.clone();
  }

  updatePiloted(dt, input, getSurfaceHeight = null, resolveCollisions = null) {
    this.time += dt;
    const isBoost = Boolean(input.nitro);
    const maxSpeed = isBoost ? 82.0 : 48.0;

    // Steering & Yaw rotation
    if (Math.abs(input.steer) > 0.02) {
      this.yaw += -input.steer * 2.2 * dt;
    }

    // Forward/Backward acceleration
    const throttle = input.throttle || (input.forward ? 1 : input.backward ? -0.6 : 0);
    const targetSpeed = throttle * maxSpeed;
    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1.0, dt * (throttle !== 0 ? 4.5 : 2.5)));

    // Vertical flight controls:
    // Shift climbs UP (+Y), Ctrl / Cmd descends DOWN (-Y), Space climbs, C descends
    let targetVy = 0;
    if (input.nitro || input.throttleUp || input.handbrake) {
      targetVy = isBoost ? 24.0 : 16.0;
    } else if (input.throttleDown || input.brake) {
      targetVy = -16.0;
    }
    this.verticalSpeed = THREE.MathUtils.lerp(this.verticalSpeed, targetVy, Math.min(1.0, dt * 6.0));

    // Aerodynamic banking into turns
    const targetRoll = THREE.MathUtils.clamp(-input.steer * 0.42, -0.6, 0.6);
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, dt * 7.0);
    const targetPitch = THREE.MathUtils.clamp((this.speed / maxSpeed) * -0.15 + (targetVy * 0.02), -0.3, 0.3);
    this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, dt * 5.0);

    // Apply 3D movement with distance-based substepping so the Roadster cannot tunnel through walls or roofs
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const totalMove = Math.hypot(sinY * this.speed, this.verticalSpeed, cosY * this.speed) * dt;
    const substeps = Math.max(1, Math.ceil(totalMove / 0.45));
    const subDt = dt / substeps;

    for (let s = 0; s < substeps; s++) {
      const prevY = this.group.position.y;
      this.group.position.x += sinY * this.speed * subDt;
      this.group.position.z += cosY * this.speed * subDt;
      this.group.position.y += this.verticalSpeed * subDt;

      // Solid obstacle collisions
      if (resolveCollisions) {
        const hit = resolveCollisions(this.group.position, 1.8, this.group.position.y, 1.35, prevY);
        if (hit) {
          const vn = sinY * hit.nx + cosY * hit.nz;
          if (vn * this.speed < 0) {
            this.speed *= Math.max(0, 1 - Math.abs(vn));
            if (Math.abs(this.speed) < 0.2) this.speed = 0;
          }
        }
      }

      // Floor terrain constraint
      if (getSurfaceHeight) {
        const groundY = getSurfaceHeight(this.group.position.x, this.group.position.z, prevY, 2.0);
        if (this.group.position.y < groundY + 1.2) {
          this.group.position.y = groundY + 1.2;
          if (this.verticalSpeed < 0) this.verticalSpeed = 0;
        }
      }
    }

    // Orient mesh
    this.group.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');

    // Thruster flames flare dynamically
    const thrustLevel = Math.max(0.2, Math.abs(throttle) + (this.verticalSpeed > 0 ? 0.6 : 0));
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      f.scale.y = (0.7 + thrustLevel * 0.9) + Math.sin(this.time * 24 + i * 2.0) * 0.18;
      const mat = this.thrusterMats[i];
      mat.opacity = THREE.MathUtils.clamp(0.4 + thrustLevel * 0.55, 0.0, 1.0);
    }
  }

  update(dt, active) {
    this.time += dt;
    if (!this.enabled || this.isPiloted || this.parked) return;

    const p = this.physics;
    const inSpace = p.phase === FLIGHT_PHASES.INTERPLANETARY || p.phase === FLIGHT_PHASES.ORBIT;
    const pad = p.padCoords;

    if (inSpace) {
      this._anchor.copy(p.position);
      const radius = 26;
      const angle = this.time * 0.42;
      const offsetX = Math.cos(angle) * radius;
      const offsetZ = Math.sin(angle) * radius;
      this.group.position.set(
        this._anchor.x + offsetX,
        this._anchor.y + 10 + Math.sin(this.time * 0.7) * 2.5,
        this._anchor.z + offsetZ
      );
      this._tangent.set(-Math.sin(angle), 0, Math.cos(angle));

      // Match the ship's travel direction while in cruise/coast.
      const shipDir = p.velocity.lengthSq() > 0.1
        ? this._tangent.copy(p.velocity).normalize()
        : this._tangent;
      this.group.rotation.y = Math.atan2(shipDir.x, shipDir.z) + Math.PI * 0.5;
    } else {
      const radius = 118;
      const angle = this.time * 0.24 + 1.2;
      const y = p.padGroundY + 42 + Math.sin(this.time * 0.8) * 5.5;
      const x = pad.x + Math.cos(angle) * radius;
      const z = pad.y + Math.sin(angle) * radius;
      // Avoid driving through the towers on the low passes.
      this.group.position.set(x, y, z);
      this.group.rotation.y = -angle + Math.PI * 0.5;
    }

    // Bank into the turn and bob like a hovering car.
    this.group.rotation.z = Math.sin(this.time * 0.8) * 0.1;
    this.group.rotation.x = Math.sin(this.time * 0.55) * 0.04;
    this.group.position.y += Math.sin(this.time * 1.4) * 0.35;

    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      f.scale.y = 0.85 + Math.sin(this.time * 18 + i * 1.7) * 0.2;
      const mat = this.thrusterMats[i];
      mat.opacity = 0.55 + Math.sin(this.time * 12 + i) * 0.15;
    }
  }
}
