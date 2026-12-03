import * as THREE from 'three';
import { getSuitMaps, getPanelMaps, getTireMaps, makeOpticalUnit } from '../effects/realism.js';

// Articulated Mars EVA astronaut. The mesh is the player avatar in third-person
// walking mode and reuses the same root transform as the walker physics body.
export class AstronautAvatar {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'EVA_ASTRONAUT';
    this.group.visible = false;

    const suitMaps = getSuitMaps();
    const panelMaps = getPanelMaps();
    const suitMat = new THREE.MeshStandardMaterial({
      color: 0xf1f4f7,
      map: suitMaps.map,
      normalMap: suitMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: suitMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.06,
      envMapIntensity: 0.9
    });
    const fabricMat = new THREE.MeshStandardMaterial({
      color: 0x242a31,
      normalMap: suitMaps.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.86,
      metalness: 0.12
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x11161d,
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 1.4
    });
    const jointMat = new THREE.MeshStandardMaterial({
      color: 0xc3cbd2,
      roughness: 0.36,
      metalness: 0.68,
      envMapIntensity: 1.2
    });
    // Gold-coated, anti-reflective visor: physically reflective coating plus a
    // dim HUD reflection so the helmet reads as real optical hardware.
    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1118,
      roughness: 0.02,
      metalness: 0.75,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      iridescence: 1,
      iridescenceIOR: 1.5,
      envMapIntensity: 2.2,
      emissive: new THREE.Color(0x9c7524),
      emissiveIntensity: 0.2
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xff4f1f,
      roughness: 0.4,
      metalness: 0.2,
      emissive: new THREE.Color(0xb32800),
      emissiveIntensity: 0.35
    });
    const packMat = new THREE.MeshStandardMaterial({
      color: 0xe6ebf0,
      roughness: 0.45,
      metalness: 0.25
    });

    // Torso and life-support backpack
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.31, 0.44, 6, 12), suitMat);
    torso.position.y = 1.13;
    this.group.add(torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.22, 0.22), fabricMat);
    chest.position.set(0, 1.26, 0.24);
    this.group.add(chest);

    const controlPanel = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.045), darkMat);
    controlPanel.position.set(0.1, 1.27, 0.355);
    this.group.add(controlPanel);
    const statusLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0x55ff9b })
    );
    statusLight.position.set(0.105, 1.31, 0.38);
    this.group.add(statusLight);

    // Harness webbing, mission patch and redundant status LEDs.
    for (const sx of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.5, 0.02), fabricMat);
      strap.position.set(sx * 0.13, 1.2, 0.29);
      strap.rotation.z = sx * 0.24;
      this.group.add(strap);
    }
    const patch = new THREE.Mesh(
      new THREE.PlaneGeometry(0.11, 0.07),
      new THREE.MeshBasicMaterial({ color: 0xd8a445 })
    );
    patch.position.set(-0.19, 1.33, 0.306);
    patch.rotation.z = 0.18;
    this.group.add(patch);
    for (let i = 0; i < 3; i++) {
      const led = new THREE.Mesh(
        new THREE.SphereGeometry(0.012, 6, 5),
        new THREE.MeshBasicMaterial({ color: i === 2 ? 0xffb24a : 0x6cffa8 })
      );
      led.position.set(0.02 + i * 0.035, 1.3, 0.382);
      this.group.add(led);
    }

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.28), packMat);
    pack.material.normalMap = panelMaps.normalMap;
    pack.material.roughnessMap = panelMaps.roughnessMap;
    pack.material.envMapIntensity = 1.0;
    pack.position.set(0, 1.15, -0.29);
    this.group.add(pack);
    const packDetail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.1), darkMat);
    packDetail.position.set(0, 1.38, -0.46);
    this.group.add(packDetail);

    // PLSS: twin gas tanks, heat-exchanger fins, vents and a corrugated hose.
    const tankGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.46, 12);
    for (const sx of [-1, 1]) {
      const tank = new THREE.Mesh(tankGeo, jointMat);
      tank.position.set(sx * 0.13, 1.13, -0.47);
      this.group.add(tank);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 6), darkMat);
      cap.position.set(sx * 0.13, 1.36, -0.47);
      this.group.add(cap);
      for (let i = 0; i < 4; i++) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.05), darkMat);
        vent.position.set(0, 0.98 + i * 0.045, -0.44);
        this.group.add(vent);
      }
    }
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.15, 1.4, -0.44),
      new THREE.Vector3(0.26, 1.58, -0.31),
      new THREE.Vector3(0.19, 1.6, -0.13)
    ]);
    this.group.add(new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 12, 0.018, 6, false), fabricMat));

    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.18, 10), fabricMat);
    waist.position.y = 0.86;
    this.group.add(waist);

    // Helmet with gold-ringed visor
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.12, 8), darkMat);
    neck.position.y = 1.52;
    this.group.add(neck);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.255, 18, 14), suitMat);
    helmet.position.y = 1.72;
    helmet.scale.set(1.02, 1.08, 1.0);
    this.group.add(helmet);

    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.235, 18, 12, Math.PI * 0.16, Math.PI * 0.68, Math.PI * 0.28, Math.PI * 0.42),
      visorMat
    );
    visor.position.set(0, 1.73, 0.04);
    visor.rotation.x = -0.05;
    this.group.add(visor);

    const visorRim = new THREE.Mesh(new THREE.TorusGeometry(0.238, 0.014, 8, 28), jointMat);
    visorRim.position.set(0, 1.72, 0.03);
    visorRim.rotation.x = Math.PI / 2;
    this.group.add(visorRim);

    const helmetSeal = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.012, 6, 24), fabricMat);
    helmetSeal.position.y = 1.55;
    helmetSeal.rotation.x = Math.PI / 2;
    this.group.add(helmetSeal);
    const helmetRail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.36), jointMat);
    helmetRail.position.set(0, 1.96, -0.02);
    this.group.add(helmetRail);

    // Faceplate and HUD reflection seen through the gold coating.
    const faceplate = new THREE.Mesh(
      new THREE.SphereGeometry(0.215, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0x050a10, roughness: 0.25, metalness: 0.5, emissive: 0x0a2630, emissiveIntensity: 0.4 })
    );
    faceplate.position.set(0, 1.72, 0.05);
    faceplate.scale.set(1, 0.86, 0.55);
    this.group.add(faceplate);
    for (let i = 0; i < 2; i++) {
      const hud = new THREE.Mesh(
        new THREE.PlaneGeometry(i === 0 ? 0.1 : 0.06, 0.006),
        new THREE.MeshBasicMaterial({ color: 0x6ff0c8, transparent: true, opacity: 0.55 })
      );
      hud.position.set(i === 0 ? -0.035 : 0.06, 1.75 - i * 0.035, 0.172);
      this.group.add(hud);
    }

    // Helmet-mounted cameras: the EVA suit records the surface like a real rig.
    for (const sx of [-1, 1]) {
      const cam = makeOpticalUnit({ radius: 0.07, scale: 0.42 });
      cam.position.set(sx * 0.25, 1.74, 0.01);
      cam.rotation.y = sx * Math.PI / 2;
      this.group.add(cam);
      const workLamp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.04, 0.045, 12),
        darkMat
      );
      workLamp.rotation.x = Math.PI / 2;
      workLamp.position.set(sx * 0.4, 1.4, 0.13);
      this.group.add(workLamp);
      const lampFace = new THREE.Mesh(
        new THREE.CircleGeometry(0.03, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff0d2 })
      );
      lampFace.position.set(sx * 0.4, 1.4, 0.157);
      this.group.add(lampFace);
    }

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 4), darkMat);
    antenna.position.set(-0.13, 1.93, -0.04);
    this.group.add(antenna);
    const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), accentMat);
    antennaTip.position.set(-0.13, 2.05, -0.04);
    this.group.add(antennaTip);

    // Arms (pivot groups at the shoulders so they swing naturally)
    this.leftArm = this.makeLimb(suitMat, fabricMat, accentMat, jointMat, 0.095, 0.72, true);
    this.leftArm.position.set(-0.38, 1.39, 0);
    this.group.add(this.leftArm);

    this.rightArm = this.makeLimb(suitMat, fabricMat, accentMat, jointMat, 0.095, 0.72, true);
    this.rightArm.position.set(0.38, 1.39, 0);
    this.group.add(this.rightArm);

    // Legs
    this.leftLeg = this.makeLimb(suitMat, fabricMat, accentMat, jointMat, 0.12, 0.82, false);
    this.leftLeg.position.set(-0.16, 0.83, 0);
    this.group.add(this.leftLeg);

    this.rightLeg = this.makeLimb(suitMat, fabricMat, accentMat, jointMat, 0.12, 0.82, false);
    this.rightLeg.position.set(0.16, 0.83, 0);
    this.group.add(this.rightLeg);

    const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.34), darkMat);
    bootL.position.set(0, -0.79, 0.07);
    this.leftLeg.add(bootL);
    const bootR = bootL.clone();
    bootR.position.x = 0;
    this.rightLeg.add(bootR);
    const treadMaps = getTireMaps();
    const treadMat = new THREE.MeshStandardMaterial({
      color: 0x1b1e22,
      normalMap: treadMaps.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: treadMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.04
    });
    for (const leg of [this.leftLeg, this.rightLeg]) {
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.035, 0.35), treadMat);
      sole.position.set(0, -0.855, 0.07);
      leg.add(sole);
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 7), jointMat);
      toe.scale.set(1, 0.55, 1.15);
      toe.position.set(0, -0.79, 0.2);
      leg.add(toe);
    }

    // Small chest/helmet work light.
    const light = new THREE.PointLight(0xffe3c2, 0.8, 9, 2);
    light.position.set(0, 1.3, 0.42);
    this.group.add(light);

    this.group.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    this.time = 0;
    this._lastYaw = 0;
  }

  makeLimb(suitMat, fabricMat, accentMat, jointMat, radius, length, isArm) {
    const pivot = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length * 0.5, 4, 8), suitMat);
    upper.position.y = -length * 0.25;
    pivot.add(upper);

    const joint = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.04, 8, 6), jointMat);
    joint.position.y = -length * 0.52;
    pivot.add(joint);

    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.9, length * 0.46, 4, 8), fabricMat);
    lower.position.y = -length * 0.75;
    pivot.add(lower);

    if (!isArm) {
      const knee = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.6, radius * 1.3, radius * 0.55), jointMat);
      knee.position.set(0, -length * 0.7, radius * 0.9);
      pivot.add(knee);
    }

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.94, 0.018, 5, 14), accentMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = isArm ? -length * 0.94 : -length * 0.96;
    pivot.add(cuff);

    return pivot;
  }

  update(dt, walker) {
    this.time += dt;
    const moving = Math.abs(walker.speed) > 0.15;
    const speedNorm = THREE.MathUtils.clamp(Math.abs(walker.speed) / 5.5, 0, 1.4);

    this.group.position.copy(walker.position);
    this.group.rotation.y = walker.yaw;

    // The walker's bobPhase already drives footfalls. Use it for an articulated
    // stride, including a subtle forward lean at run speed.
    const stride = walker.bobPhase || 0;
    const swing = moving ? Math.sin(stride) * (0.62 + speedNorm * 0.28) : 0;
    const armSwing = moving ? -swing * 0.72 : 0;

    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = armSwing + (moving ? -0.08 : 0.03);
    this.rightArm.rotation.x = -armSwing + (moving ? -0.08 : 0.03);
    this.leftArm.rotation.z = -0.09;
    this.rightArm.rotation.z = 0.09;
    this.leftLeg.rotation.z = -0.015;
    this.rightLeg.rotation.z = 0.015;

    // Idle breathing / surface scanning when stationary.
    if (!moving) {
      const idle = Math.sin(this.time * 1.9) * 0.025;
      this.leftArm.rotation.x = idle;
      this.rightArm.rotation.x = -idle;
    }

    this.group.rotation.x = THREE.MathUtils.lerp(this.group.rotation.x, moving ? -0.05 * speedNorm : 0, 0.12);
  }
}
