import * as THREE from 'three';
import { getMarsHeight } from './terrain/noise.js';

// Dynamic multi-mode controller with full 360° gimbal on all cameras and a
// third-person EVA walking camera.
export class MarsCameraController {
  constructor(camera, domElement) {
    this.events = new AbortController();
    this.camera = camera;
    this.domElement = domElement;
    this.surfaceHeight = getMarsHeight;

    this.modes = ['CHASE', 'COCKPIT', 'ORBIT'];
    this.modeIndex = 0;

    this.flightModes = ['CHASE', 'BOOSTER_CAM', 'GROUND_CAM', 'TOWER_CAM', 'COCKPIT', 'FREE_ORBIT'];
    this.flightModeIndex = 0;

    this.targetPos = new THREE.Vector3();
    this.targetLook = new THREE.Vector3();
    this.currentPos = new THREE.Vector3();
    this.currentLook = new THREE.Vector3();

    this.cameraYaw = 0;
    this.initialized = false;

    // Universal 360-degree gimbal angles applied across ALL cameras (Rover, Walking, Flight)
    this.gimbalYaw = 0.0;
    this.gimbalPitch = 0.0;

    // Free Orbit zoom radius
    this.orbitTheta = 0.55;
    this.orbitPhi = 0.28;
    this.orbitRadius = 90.0;
    this._walkTarget = new THREE.Vector3();
    this.roverOrbitRadius = 11.0;
    this.zoomFactor = 1;

    // 360-degree Gimbal angles for stationary Ground Cam & Tower Cam
    this.groundGimbalYaw = Math.atan2(110, 95); // ~0.858 rad pointing directly at launch pad
    this.groundGimbalPitch = 0.24;              // looking slightly up at the full rocket stack & tower
    this.towerGimbalYaw = Math.atan2(-20, -6);  // ~-1.86 rad pointing at chopsticks & OLM
    this.towerGimbalPitch = -0.45;              // looking down across chopsticks

    this.activeSimMode = 'rover'; // 'rover' | 'walking' | 'starship'
    this.buildMode = false;
    this.isDragging = false;
    this.dragMoved = false;
    this.lastPointerX = 0;
    this.lastPointerY = 0;

    if (this.domElement) {
      this.initPointerDrag();
    }

    this.baseFov = 65;
    this.camera.fov = this.baseFov;

    this.shakeIntensity = 0;
    this.shakeTime = 0;
    this._flightSmoothPos = new THREE.Vector3();
    this._flightSmoothLook = new THREE.Vector3();
    this._flightSmoothReady = false;
  }

  _damp(a, b, lambda, dt) {
    return THREE.MathUtils.lerp(a, b, 1 - Math.exp(-lambda * Math.max(0, dt)));
  }

  _dampVec3(out, target, lambda, dt) {
    const f = 1 - Math.exp(-lambda * Math.max(0, dt));
    out.lerp(target, f);
    return out;
  }

  // Smooth multi-frequency harmonic trauma shake (replaces harsh white-noise jitter)
  _harmonicShake(amount, time) {
    const t = time * 14.0;
    const s = amount * amount;
    return {
      x: (Math.sin(t * 1.13) * 0.55 + Math.sin(t * 2.71 + 1.4) * 0.30 + Math.cos(t * 4.37) * 0.15) * s,
      y: (Math.cos(t * 1.37 + 0.8) * 0.55 + Math.sin(t * 2.39 + 2.1) * 0.30 + Math.sin(t * 5.03) * 0.15) * s,
      z: (Math.sin(t * 0.97 + 2.3) * 0.55 + Math.cos(t * 2.93 + 0.5) * 0.30 + Math.sin(t * 3.89) * 0.15) * s
    };
  }

  // 3-point terrain probe along camera arm so intervening hills never clip the view
  _probeArmGround(target, camPos, minClearance) {
    for (const frac of [0.4, 0.7, 1.0]) {
      const px = THREE.MathUtils.lerp(target.x, camPos.x, frac);
      const pz = THREE.MathUtils.lerp(target.z, camPos.z, frac);
      const ground = this.surfaceHeight(px, pz) + minClearance;
      if (frac === 1.0) {
        if (camPos.y < ground) camPos.y = ground;
      } else {
        const lineY = THREE.MathUtils.lerp(target.y, camPos.y, frac);
        if (lineY < ground) camPos.y += (ground - lineY) / frac;
      }
    }
  }

  initPointerDrag() {
    const pointers = new Map();
    let pinchDistance = 0;
    this.domElement.addEventListener('pointerdown', (e) => {
      if (this.buildMode) return;
      if (e.target && (e.target.tagName === 'BUTTON' || e.target.closest('button'))) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
      }
      this.isDragging = true;
      this.dragMoved = false;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }, { signal: this.events.signal });

    window.addEventListener('pointermove', (e) => {
      if (this.buildMode || !pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const nextDistance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDistance) this.zoomBy((pinchDistance - nextDistance) * 3);
        pinchDistance = nextDistance;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        return;
      }
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        this.dragMoved = true;
      }
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      this.adjustGimbal(-dx * 0.0055, -dy * 0.0055);
    }, { signal: this.events.signal });

    const release = (e) => {
      pointers.delete(e.pointerId);
      pinchDistance = 0;
      this.isDragging = pointers.size > 0;
      if (this.isDragging) {
        const [remaining] = pointers.values();
        this.lastPointerX = remaining.x;
        this.lastPointerY = remaining.y;
      }
    };
    window.addEventListener('pointerup', release, { signal: this.events.signal });
    window.addEventListener('pointercancel', release, { signal: this.events.signal });

    this.domElement.addEventListener('wheel', (e) => {
      if (this.buildMode) return;
      e.preventDefault();
      this.zoomBy(e.deltaY);
    }, { passive: false, signal: this.events.signal });
  }

  zoomBy(delta) {
    this.zoomFactor = THREE.MathUtils.clamp(this.zoomFactor * Math.exp(delta * 0.0012), 0.5, 2.5);
    return this.zoomFactor;
  }

  zoomFov(base) {
    return THREE.MathUtils.clamp(base * this.zoomFactor, 30, 105);
  }

  resetView() {
    this.zoomFactor = 1;
    this.orbitRadius = 90;
    this.roverOrbitRadius = 11;
    this.resetGimbal();
  }

  adjustGimbal(dYaw, dPitch) {
    if (this.activeSimMode === 'starship') {
      const mode = this.flightModes[this.flightModeIndex];
      if (mode === 'GROUND_CAM') {
        this.groundGimbalYaw += dYaw;
        this.groundGimbalPitch = THREE.MathUtils.clamp(this.groundGimbalPitch + dPitch, -1.48, 1.48);
        return;
      }
      if (mode === 'TOWER_CAM') {
        this.towerGimbalYaw += dYaw;
        this.towerGimbalPitch = THREE.MathUtils.clamp(this.towerGimbalPitch + dPitch, -1.48, 1.48);
        return;
      }
    }

    // Universal 360° gimbal for all Rover, Walking, and Flight cameras
    this.gimbalYaw += dYaw;
    this.gimbalPitch = THREE.MathUtils.clamp(this.gimbalPitch + dPitch, -1.42, 1.42);
    this.orbitTheta += dYaw;
    this.orbitPhi = THREE.MathUtils.clamp(this.orbitPhi - dPitch, -1.35, 1.35);
  }

  resetGimbal() {
    this.gimbalYaw = 0.0;
    this.gimbalPitch = 0.0;
    this.groundGimbalYaw = Math.atan2(110, 95);
    this.groundGimbalPitch = 0.24;
    this.towerGimbalYaw = Math.atan2(-20, -6);
    this.towerGimbalPitch = -0.45;
    this.orbitTheta = 0.55;
    this.orbitPhi = 0.28;
  }

  nextFlightMode() {
    this.flightModeIndex = (this.flightModeIndex + 1) % this.flightModes.length;
    return this.flightModes[this.flightModeIndex];
  }

  setFlightMode(modeName) {
    const idx = this.flightModes.indexOf(modeName);
    if (idx !== -1) {
      this.flightModeIndex = idx;
    }
    return this.flightModes[this.flightModeIndex];
  }

  getFlightMode() {
    return this.flightModes[this.flightModeIndex];
  }

  setRoverMode(modeName) {
    const idx = this.modes.indexOf(modeName);
    if (idx !== -1) {
      this.modeIndex = idx;
    }
    return this.modes[this.modeIndex];
  }

  getRoverMode() {
    return this.modes[this.modeIndex];
  }

  nextMode() {
    this.modeIndex = (this.modeIndex + 1) % this.modes.length;
    return this.modes[this.modeIndex];
  }

  addShake(amount) {
    this.shakeIntensity = Math.min(2.0, this.shakeIntensity + amount);
  }

  // Third-person EVA camera. The astronaut is a real articulated mesh, so the
  // camera orbits behind the suit instead of living inside its helmet. The
  // universal gimbal still lets the player look around and inspect the base.
  updateWalking(dt, walker) {
    if (dt <= 0) return;
    this.activeSimMode = 'walking';
    this.shakeTime += dt;

    const walkSpeed = Math.abs(walker.speed || 0);
    const targetFov = 62.0 + Math.min(7.0, walkSpeed * 0.75);
    this.camera.fov = this._damp(this.camera.fov, this.zoomFov(targetFov), 10.0, dt);
    this.camera.updateProjectionMatrix();

    const totalYaw = walker.yaw + this.gimbalYaw;
    const orbitPitch = THREE.MathUtils.clamp(0.17 + this.gimbalPitch, -0.5, 0.95);
    const lookPitch = THREE.MathUtils.clamp(this.gimbalPitch, -0.9, 0.9);
    const distance = 5.4 * this.zoomFactor;

    const horizontal = Math.cos(orbitPitch) * distance;
    const rightX = Math.cos(totalYaw);
    const rightZ = -Math.sin(totalYaw);
    const desiredX = walker.position.x - Math.sin(totalYaw) * horizontal + rightX * 0.55;
    const desiredY = walker.position.y + 1.62 + Math.sin(orbitPitch) * distance;
    const desiredZ = walker.position.z - Math.cos(totalYaw) * horizontal + rightZ * 0.55;

    this._walkTarget.set(desiredX, desiredY, desiredZ);
    this._probeArmGround(walker.position, this._walkTarget, 0.72);

    const snap = this.currentPos.distanceToSquared(this._walkTarget) > 900 || !this.initialized;
    if (snap) {
      this.currentPos.copy(this._walkTarget);
      this.initialized = true;
    } else {
      this._dampVec3(this.currentPos, this._walkTarget, 11.0, dt);
    }

    const cosP = Math.cos(lookPitch);
    this.targetLook.set(
      walker.position.x + Math.sin(totalYaw) * cosP * 9.0,
      walker.position.y + 1.45 + Math.sin(lookPitch) * 9.0,
      walker.position.z + Math.cos(totalYaw) * cosP * 9.0
    );
    if (snap) this.currentLook.copy(this.targetLook);
    else this._dampVec3(this.currentLook, this.targetLook, 15.0, dt);

    // Final post-damping ground clamp
    const camGround = this.surfaceHeight(this.currentPos.x, this.currentPos.z);
    if (this.currentPos.y < camGround + 0.65) this.currentPos.y = camGround + 0.65;

    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  updateRoadster(dt, roadster) {
    if (dt <= 0 || !roadster?.group) return;
    this.activeSimMode = 'roadster';
    this.shakeTime += dt;
    const rPos = roadster.group.position;
    const rYaw = roadster.yaw || 0;
    const speedRatio = Math.min(1.0, Math.abs(roadster.speed || 0) / 67.0);
    const targetFov = 64.0 + speedRatio * 14.0;
    this.camera.fov = this._damp(this.camera.fov, this.zoomFov(targetFov), 9.0, dt);
    this.camera.updateProjectionMatrix();

    const totalYaw = rYaw + this.gimbalYaw;
    const chaseDist = (7.4 + speedRatio * 1.4) * this.zoomFactor;
    const chaseHeight = (2.35 + speedRatio * 0.35) * this.zoomFactor;

    this.targetPos.set(
      rPos.x - Math.sin(totalYaw) * chaseDist,
      rPos.y + chaseHeight - Math.sin(this.gimbalPitch) * 2.5,
      rPos.z - Math.cos(totalYaw) * chaseDist
    );
    this._probeArmGround(rPos, this.targetPos, 0.95);

    if (!this.initialized || this.currentPos.distanceToSquared(this.targetPos) > 1600) {
      this.currentPos.copy(this.targetPos);
      this.initialized = true;
    } else {
      this._dampVec3(this.currentPos, this.targetPos, 10.5, dt);
    }

    const lookAhead = 10.0 + speedRatio * 8.0;
    this.targetLook.set(
      rPos.x + Math.sin(totalYaw) * lookAhead,
      rPos.y + 1.05 + Math.sin(this.gimbalPitch) * 5.0,
      rPos.z + Math.cos(totalYaw) * lookAhead
    );
    this._dampVec3(this.currentLook, this.targetLook, 14.0, dt);

    // Guarantee roadster camera never clips below terrain
    const camGround = this.surfaceHeight(this.currentPos.x, this.currentPos.z);
    if (this.currentPos.y < camGround + 0.9) this.currentPos.y = camGround + 0.9;

    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  update(dt, physics) {
    if (dt <= 0) return;
    this.activeSimMode = 'rover';
    this.shakeTime += dt;
    this.camera.up.set(0, 1, 0);

    const roverPos = physics.position;
    const mode = this.modes[this.modeIndex];

    const speedRatio = Math.min(1.0, physics.speedKmh / 140.0);
    const nitroFactor = physics.isNitroActive ? 1.0 : 0.0;

    // Dynamic FOV widening during high speed & nitro (lambda=14 converges cleanly on resetView)
    const targetFov = this.baseFov + speedRatio * 14 + nitroFactor * 10;
    this.camera.fov = this._damp(this.camera.fov, mode === 'COCKPIT' ? this.zoomFov(targetFov) : targetFov, 14.0, dt);
    this.camera.updateProjectionMatrix();

    if (!this.initialized) {
      this.cameraYaw = physics.yaw;
    }

    // Smoothly follow rover yaw via shortest angle
    let angleDiff = physics.yaw - this.cameraYaw;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    this.cameraYaw += angleDiff * (1 - Math.exp(-7.5 * dt));

    // Full 360-degree gimbal yaw & pitch applied to all Rover camera modes
    const viewYaw = this.cameraYaw + this.gimbalYaw;
    const viewPitch = this.gimbalPitch;
    const cosY = Math.cos(viewYaw);
    const sinY = Math.sin(viewYaw);

    if (mode === 'CHASE') {
      const dist = (8.8 + speedRatio * 2.2) * this.zoomFactor * Math.cos(viewPitch * 0.65);
      const heightAbove = 3.5 * this.zoomFactor - Math.sin(viewPitch) * 6.5;

      this.targetPos.set(
        roverPos.x - sinY * dist,
        roverPos.y + Math.max(1.2, heightAbove),
        roverPos.z - cosY * dist
      );
      this._probeArmGround(roverPos, this.targetPos, 1.05);

      const lookLead = 2.5 + speedRatio * 3.5;
      this.targetLook.set(
        roverPos.x + sinY * lookLead,
        roverPos.y + 1.0 + Math.sin(viewPitch) * 1.5,
        roverPos.z + cosY * lookLead
      );

      if (!this.initialized) {
        this.currentPos.copy(this.targetPos);
        this.currentLook.copy(this.targetLook);
        this.initialized = true;
      } else {
        this._dampVec3(this.currentPos, this.targetPos, 12.0, dt);
        this._dampVec3(this.currentLook, this.targetLook, 15.0, dt);
      }

    } else if (mode === 'COCKPIT') {
      const fSin = Math.sin(physics.yaw);
      const fCos = Math.cos(physics.yaw);
      this.targetPos.set(
        roverPos.x + fSin * 0.75,
        roverPos.y + 1.32,
        roverPos.z + fCos * 0.75
      );
      const cosP = Math.cos(viewPitch);
      this.targetLook.set(
        this.targetPos.x + cosP * sinY * 30.0,
        this.targetPos.y + Math.sin(viewPitch) * 30.0,
        this.targetPos.z + cosP * cosY * 30.0
      );

      this.currentPos.copy(this.targetPos);
      this.currentLook.copy(this.targetLook);

    } else if (mode === 'ORBIT') {
      const rad = this.roverOrbitRadius * this.zoomFactor;
      const pitchAngle = THREE.MathUtils.clamp(0.32 - viewPitch, 0.05, 1.45);
      const horizRad = rad * Math.cos(pitchAngle);
      this.targetPos.set(
        roverPos.x - sinY * horizRad,
        roverPos.y + rad * Math.sin(pitchAngle),
        roverPos.z - cosY * horizRad
      );
      this._probeArmGround(roverPos, this.targetPos, 1.05);
      this.targetLook.set(roverPos.x, roverPos.y + 1.0, roverPos.z);

      this._dampVec3(this.currentPos, this.targetPos, 12.5, dt);
      this._dampVec3(this.currentLook, this.targetLook, 15.0, dt);
    }

    // Smooth harmonic trauma shake
    if (physics.isNitroActive) {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
    }

    let outX = this.currentPos.x;
    let outY = this.currentPos.y;
    let outZ = this.currentPos.z;
    if (this.shakeIntensity > 0.001) {
      const s = this._harmonicShake(this.shakeIntensity * 0.55, this.shakeTime);
      outX += s.x;
      outY += s.y;
      outZ += s.z;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.2);
    }

    // Post-damping, post-shake terrain collision clamp so camera NEVER dips underground
    const camGround = this.surfaceHeight(outX, outZ);
    if (outY < camGround + 1.05) {
      outY = camGround + 1.05;
    }

    this.camera.position.set(outX, outY, outZ);
    this.camera.lookAt(this.currentLook);
  }

  updateFlight(dt, physics) {
    if (dt <= 0) return;
    this.activeSimMode = 'starship';
    this.camera.up.set(0, 1, 0);

    const shipPos = physics.position;
    const phase = physics.phase;
    const alt = physics.altitude;
    const mode = this.flightModes[this.flightModeIndex] || 'CHASE';

    const stackCenterY = physics.vehicle?.isMated ? 45.0 : 25.0;

    if (mode === 'GROUND_CAM') {
      // Fixed stationary camera at Starbase observation mound with full 360° gimbal
      const padX = physics.padCoords.x;
      const padZ = physics.padCoords.y;
      const stationX = padX - 110.0;
      const stationZ = padZ - 95.0;
      const groundY = physics.planetId === 'earth'
        ? physics.padGroundY + 4.5
        : this.surfaceHeight(stationX, stationZ) + 4.5;
      this.currentPos.set(stationX, groundY, stationZ);

      const cosP = Math.cos(this.groundGimbalPitch);
      const lookDirX = cosP * Math.sin(this.groundGimbalYaw);
      const lookDirY = Math.sin(this.groundGimbalPitch);
      const lookDirZ = cosP * Math.cos(this.groundGimbalYaw);

      this.currentLook.set(
        this.currentPos.x + lookDirX * 150.0,
        this.currentPos.y + lookDirY * 150.0,
        this.currentPos.z + lookDirZ * 150.0
      );

      this.camera.fov = this._damp(this.camera.fov, this.zoomFov(58), 14.0, dt);
      this.camera.updateProjectionMatrix();
      this.shakeTime += dt;
      let gx = this.currentPos.x, gy = this.currentPos.y, gz = this.currentPos.z;
      if (physics.throttle > 0.1 && alt < 600) {
        const rumble = this._harmonicShake(physics.throttle * 0.25 * (1 - alt / 600), this.shakeTime);
        gx += rumble.x; gy += rumble.y; gz += rumble.z;
      }
      this.camera.position.set(gx, gy, gz);
      this.camera.lookAt(this.currentLook);
      return;
    }

    if (mode === 'TOWER_CAM') {
      // Fixed stationary camera mounted high on Mechazilla Tower (112m up) with full 360° gimbal
      const towerX = physics.padCoords.x + 20.0;
      const towerZ = physics.padCoords.y + 6.0;
      const towerY = physics.padElevation + 112.0;
      this.currentPos.set(towerX, towerY, towerZ);

      const cosP = Math.cos(this.towerGimbalPitch);
      const lookDirX = cosP * Math.sin(this.towerGimbalYaw);
      const lookDirY = Math.sin(this.towerGimbalPitch);
      const lookDirZ = cosP * Math.cos(this.towerGimbalYaw);

      this.currentLook.set(
        this.currentPos.x + lookDirX * 150.0,
        this.currentPos.y + lookDirY * 150.0,
        this.currentPos.z + lookDirZ * 150.0
      );

      this.camera.fov = this._damp(this.camera.fov, this.zoomFov(66), 14.0, dt);
      this.camera.updateProjectionMatrix();
      this.shakeTime += dt;
      let tx = this.currentPos.x, ty = this.currentPos.y, tz = this.currentPos.z;
      if (physics.throttle > 0.1 && alt < 500) {
        const rumble = this._harmonicShake(physics.throttle * 0.2 * (1 - alt / 500), this.shakeTime);
        tx += rumble.x; ty += rumble.y; tz += rumble.z;
      }
      this.camera.position.set(tx, ty, tz);
      this.camera.lookAt(this.currentLook);
      return;
    }

    if (mode === 'BOOSTER_CAM') {
      // Dedicated Super Heavy Booster tracking camera with full 360° gimbal orbit around Booster
      const isSeparated = physics.boosterState && physics.boosterState !== 'ATTACHED';
      const bPos = isSeparated ? physics.boosterPosition : shipPos;
      const rad = ((physics.boosterState === 'APPROACH' || physics.boosterState === 'CAUGHT') ? 68.0 : 82.0) * this.zoomFactor;
      const ox = Math.cos(this.orbitPhi) * Math.sin(this.orbitTheta) * rad;
      const oy = Math.sin(this.orbitPhi) * rad;
      const oz = Math.cos(this.orbitPhi) * Math.cos(this.orbitTheta) * rad;
      this.currentPos.set(bPos.x + ox, bPos.y + 35.0 + oy, bPos.z + oz);
      this.currentLook.set(bPos.x, bPos.y + 35.0, bPos.z);

      // Prevent camera from penetrating planet during booster return
      if (physics.planetId && physics.planetProfile && (physics.boosterState === 'BOOSTBACK' || physics.boosterState === 'DESCENT' || physics.boosterState === 'APPROACH')) {
        const profile = physics.planetProfile;
        const planetRadius = profile.radius || 3390000;
        const planetPos = profile.position || new THREE.Vector3();
        const camToPlanet = new THREE.Vector3().subVectors(this.currentPos, planetPos);
        const distToPlanetCenter = camToPlanet.length();
        const minCamDist = planetRadius * 1.12;
        if (distToPlanetCenter < minCamDist) {
          camToPlanet.normalize().multiplyScalar(minCamDist);
          this.currentPos.copy(planetPos).add(camToPlanet);
        }
      }

      this.camera.fov = 62.0;
      this.camera.updateProjectionMatrix();
      const gH = this.surfaceHeight(this.currentPos.x, this.currentPos.z);
      if (this.currentPos.y < gH + 3.0) this.currentPos.y = gH + 3.0;
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);
      return;
    }

    // FOV for Starship vehicle-mounted/chase modes
    const targetFov = this.baseFov + Math.min(14, (parseFloat(physics.mach) || 0) * 1.1);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, mode === 'COCKPIT' ? this.zoomFov(targetFov) : targetFov, Math.min(1.0, dt * 4.0));
    this.camera.updateProjectionMatrix();

    if (mode === 'CHASE' && phase === 'INTERPLANETARY' && physics.quaternion) {
      // Transfer: frame the ship in its own body frame so it sits level and
      // steady in view (no world-up tilt as the nose swings toward the target).
      if (!this._spaceQ) this._spaceQ = physics.quaternion.clone();
      this._spaceQ.slerp(physics.quaternion, 1.0 - Math.exp(-dt * 3.0));
      const fwd = new THREE.Vector3(0, 1, 0).applyQuaternion(this._spaceQ);
      // Ship "roof" direction: body +Z is the dorsal side of the stack.
      const roof = new THREE.Vector3(0, 0, 1).applyQuaternion(this._spaceQ);
      roof.addScaledVector(fwd, -roof.dot(fwd)).normalize();
      const side = new THREE.Vector3().crossVectors(fwd, roof).normalize();
      const a = 0.55 + this.gimbalYaw;
      const e = 0.2 - this.gimbalPitch;
      const dir = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwd, -Math.sin(a));
      dir.multiplyScalar(Math.cos(e)).addScaledVector(roof, Math.sin(e));
      const camDist = 80.0 * this.zoomFactor;
      const center = new THREE.Vector3().copy(shipPos).addScaledVector(fwd, stackCenterY);
      this.currentPos.copy(center).addScaledVector(dir, camDist);
      this.currentLook.copy(center);
      this.camera.up.copy(roof);

      // Prevent camera from penetrating planet during orbit transfer
      if (physics.planetId && physics.planetProfile) {
        const profile = physics.planetProfile;
        const planetRadius = profile.radius || 3390000; // meters, default Mars
        const planetPos = profile.position || new THREE.Vector3();
        const camToPlanet = new THREE.Vector3().subVectors(this.currentPos, planetPos);
        const distToPlanetCenter = camToPlanet.length();
        const minCamDist = planetRadius * 1.15; // 15% clearance above surface
        if (distToPlanetCenter < minCamDist) {
          // Push camera out to safe distance
          camToPlanet.normalize().multiplyScalar(minCamDist);
          this.currentPos.copy(planetPos).add(camToPlanet);
        }
      }
    } else if (mode === 'CHASE') {
      // Full 360° gimbal orbit around Starship (default angle frames ship + planet, drag or gimbal buttons rotate 360°)
      const baseYaw = (phase === 'ON_PAD' || phase === 'COUNTDOWN')
        ? Math.PI * 0.25
        : physics.yaw + Math.PI * 0.82;
      const totalYaw = baseYaw + this.gimbalYaw;
      const basePitch = (phase === 'HYPERSONIC_ENTRY' || phase === 'BELLYFLOP') ? 0.22 : 0.16;
      const totalPitch = THREE.MathUtils.clamp(basePitch - this.gimbalPitch, -1.35, 1.35);

      const camDist = ((phase === 'ON_PAD' || phase === 'COUNTDOWN')
        ? 96.0
        : (phase === 'HYPERSONIC_ENTRY' || phase === 'BELLYFLOP')
          ? 68.0
          : 86.0 + Math.min(35.0, alt * 0.0005)) * this.zoomFactor;

      const horizDist = camDist * Math.cos(totalPitch);
      const offsetX = Math.sin(totalYaw) * horizDist;
      const offsetY = camDist * Math.sin(totalPitch);
      const offsetZ = Math.cos(totalYaw) * horizDist;

      this.currentPos.set(shipPos.x + offsetX, shipPos.y + stackCenterY + offsetY, shipPos.z + offsetZ);
      this.currentLook.set(shipPos.x, shipPos.y + stackCenterY, shipPos.z);

      // Prevent camera from penetrating planet during orbital/entry phases
      if (physics.planetId && physics.planetProfile && (phase === 'ORBIT' || phase === 'DEORBIT' || phase === 'HYPERSONIC_ENTRY' || phase === 'BELLYFLOP' || phase === 'LANDING_FLIP' || phase === 'TOUCHDOWN')) {
        const profile = physics.planetProfile;
        const planetRadius = profile.radius || 3390000; // meters, default Mars
        const planetPos = profile.position || new THREE.Vector3();
        const camToPlanet = new THREE.Vector3().subVectors(this.currentPos, planetPos);
        const distToPlanetCenter = camToPlanet.length();
        const minCamDist = planetRadius * 1.12; // 12% clearance above surface
        if (distToPlanetCenter < minCamDist) {
          // Push camera out to safe distance
          camToPlanet.normalize().multiplyScalar(minCamDist);
          this.currentPos.copy(planetPos).add(camToPlanet);
        }
      }
    } else if (mode === 'COCKPIT') {
      // Starship flight deck camera with full 360° gimbal look-around
      const localNose = new THREE.Vector3(0, physics.vehicle?.isMated ? 115.0 : 42.0, 4.7);
      localNose.applyQuaternion(physics.quaternion);
      const nosePos = new THREE.Vector3().copy(shipPos).add(localNose);
      this.currentPos.copy(nosePos);

      const lookEuler = new THREE.Euler(
        physics.pitch + this.gimbalPitch,
        physics.yaw + this.gimbalYaw,
        physics.roll,
        'YXZ'
      );
      const lookDir = new THREE.Vector3(0, 1, 0).applyEuler(lookEuler).normalize();
      this.currentLook.copy(nosePos).addScaledVector(lookDir, 150.0);
    } else if (mode === 'FREE_ORBIT') {
      const ox = Math.cos(this.orbitPhi) * Math.sin(this.orbitTheta) * this.orbitRadius * this.zoomFactor;
      const oy = Math.sin(this.orbitPhi) * this.orbitRadius * this.zoomFactor;
      const oz = Math.cos(this.orbitPhi) * Math.cos(this.orbitTheta) * this.orbitRadius * this.zoomFactor;

      this.currentPos.set(shipPos.x + ox, shipPos.y + stackCenterY + oy, shipPos.z + oz);
      this.currentLook.set(shipPos.x, shipPos.y + stackCenterY, shipPos.z);

      // Prevent camera from penetrating planet in free orbit
      if (physics.planetId && physics.planetProfile) {
        const profile = physics.planetProfile;
        const planetRadius = profile.radius || 3390000;
        const planetPos = profile.position || new THREE.Vector3();
        const camToPlanet = new THREE.Vector3().subVectors(this.currentPos, planetPos);
        const distToPlanetCenter = camToPlanet.length();
        const minCamDist = planetRadius * 1.15;
        if (distToPlanetCenter < minCamDist) {
          camToPlanet.normalize().multiplyScalar(minCamDist);
          this.currentPos.copy(planetPos).add(camToPlanet);
        }
      }
    }

    // Smooth harmonic camera shake during engine burns and hypersonic re-entry
    this.shakeTime += dt;
    let flightShake = 0;
    if (physics.throttle > 0.05) flightShake += physics.throttle * 0.14;
    if (physics.heat > 0.1) flightShake += physics.heat * 0.24;
    if (phase === 'HOT_STAGING') flightShake += 0.32;

    this.shakeIntensity = Math.max(this.shakeIntensity, flightShake);

    if (this.shakeIntensity > 0.001) {
      const s = this._harmonicShake(this.shakeIntensity * 0.85, this.shakeTime);
      this.camera.position.set(
        this.currentPos.x + s.x,
        this.currentPos.y + s.y,
        this.currentPos.z + s.z
      );
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.2);
    } else {
      this.camera.position.copy(this.currentPos);
    }

    const groundH = this.surfaceHeight(this.camera.position.x, this.camera.position.z);
    if (this.camera.position.y < groundH + 2.5) {
      this.camera.position.y = groundH + 2.5;
    }

    this.camera.lookAt(this.currentLook);
  }

  dispose() { this.events.abort(); }
}
