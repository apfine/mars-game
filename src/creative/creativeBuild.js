import * as THREE from 'three';
import { PLANET_PROFILES } from '../flight/planetProfiles.js';
import {
  BLOCK_BY_ID, BUILD_CELL, CREATIVE_PAGES, PREFAB_BY_ID,
  getCreativePage, pageItems, paletteItem, toCssColor
} from './palette.js';
import {
  blockCellOccupied, cellCenter, cellKey, faceTargetCell, pointToCell,
  prefabContainsBlock, prefabsOverlap, snapPrefabPoint, terrainTargetCell
} from './grid.js';
import { CreativeBuildRepository, emptyPlanetBuild } from './store.js';
import { createPrefabGroup } from './prefabs.js';

const MAX_BUILD_DISTANCE = 220;
const LOOK_SENSITIVITY = 0.0022;
const FLY_SPEED = 15;
const FLY_FAST_SPEED = 46;
const PITCH_LIMIT = Math.PI / 2 - 0.02;

function pageItemSnapshots(items) {
  return items.map(item => ({
    id: item.id,
    kind: item.size ? 'prefab' : 'block',
    name: item.name,
    shortName: item.shortName,
    icon: item.icon,
    color: toCssColor(item.color),
    description: item.description,
    size: item.size || BUILD_CELL,
    height: item.height || BUILD_CELL
  }));
}

export class CreativeBuildSystem {
  constructor(engine) {
    this.engine = engine;
    this.scene = engine.scene;
    this.camera = engine.camera;
    this.domElement = engine.renderer.domElement;
    this.repository = new CreativeBuildRepository();
    this.listeners = new Set();
    this.events = new AbortController();

    this.active = false;
    this.locked = false;
    this.planetId = engine.missionPhysics.planetId;
    this.previousMode = engine.mode;
    this.previousFov = this.camera.fov;
    this.page = 'blocks';
    this.selectedIndex = 0;
    this.rotation = 0;
    this.target = null;
    this.picked = null;
    this.message = '';
    this.messageTimer = null;
    this.saveTimer = null;
    this.targetKey = '';
    this.touch = null;
    this.yaw = 0;
    this.pitch = 0;
    this.position = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.move = new THREE.Vector3();
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.surface = (x, z) => this.engine.getSurfaceHeight(x, z);

    this.builds = emptyPlanetBuild(this.planetId);

    this.root = new THREE.Group();
    this.root.name = 'Creative sandbox builds';
    this.solidRoot = new THREE.Group();
    this.ghostRoot = new THREE.Group();
    this.root.add(this.solidRoot, this.ghostRoot);
    this.scene.add(this.root);

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = MAX_BUILD_DISTANCE;

    this.blockGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.blockMaterials = new Map();
    this.blockMeshes = new Map();
    this.blockRecords = new Map();
    this.prefabGroups = [];

    this.ghostMaterial = new THREE.MeshBasicMaterial({
      color: 0x6dffb0, transparent: true, opacity: 0.45,
      depthWrite: false, side: THREE.DoubleSide
    });
    this.ghostLineMaterial = new THREE.LineBasicMaterial({
      color: 0x6dffb0, transparent: true, opacity: 0.92, depthWrite: false
    });
    this.ghostBlock = new THREE.Mesh(this.blockGeometry, this.ghostMaterial);
    this.ghostBlock.visible = false;
    this.ghostBlock.scale.setScalar(BUILD_CELL);
    this.ghostBlock.renderOrder = 8;
    this.ghostRoot.add(this.ghostBlock);

    this.ghostBlockEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.blockGeometry), this.ghostLineMaterial
    );
    this.ghostBlockEdges.visible = false;
    this.ghostBlockEdges.scale.setScalar(BUILD_CELL);
    this.ghostBlockEdges.renderOrder = 9;
    this.ghostRoot.add(this.ghostBlockEdges);

    this.ghostPrefab = null;
    this.ghostPrefabType = null;
    this.ghostPrefabOutline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), this.ghostLineMaterial
    );
    this.ghostPrefabOutline.visible = false;
    this.ghostPrefabOutline.renderOrder = 9;
    this.ghostRoot.add(this.ghostPrefabOutline);

    this.loadPlanet(this.planetId);
    this.bindEvents();
  }

  bindEvents() {
    this.onKeyDown = (event) => this.handleKeyDown(event);
    window.addEventListener('keydown', this.onKeyDown, { capture: true, signal: this.events.signal });

    this.onWheel = (event) => {
      if (!this.active) return;
      event.preventDefault();
      event.stopPropagation();
      this.cycleSlot(event.deltaY > 0 ? 1 : -1);
    };
    window.addEventListener('wheel', this.onWheel, { capture: true, passive: false, signal: this.events.signal });

    this.onContextMenu = (event) => {
      if (!this.active) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('contextmenu', this.onContextMenu, { capture: true, signal: this.events.signal });

    this.onPointerLockChange = () => {
      this.locked = document.pointerLockElement === this.domElement;
      this.notify();
    };
    document.addEventListener('pointerlockchange', this.onPointerLockChange, { signal: this.events.signal });

    this.onMouseMove = (event) => {
      if (!this.active || document.pointerLockElement !== this.domElement) return;
      this.yaw -= event.movementX * LOOK_SENSITIVITY;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - event.movementY * LOOK_SENSITIVITY, -PITCH_LIMIT, PITCH_LIMIT
      );
    };
    document.addEventListener('mousemove', this.onMouseMove, { signal: this.events.signal });

    this.onCanvasPointerDown = (event) => {
      if (!this.active) return;
      if (event.pointerType === 'touch' || event.pointerType === 'pen') {
        this.touch = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
          button: event.button
        };
        return;
      }
      if (document.pointerLockElement !== this.domElement) {
        this.requestLook();
        return;
      }
      if (event.button === 0) this.place();
      else if (event.button === 2) this.removeAtCursor();
    };
    this.domElement.addEventListener('pointerdown', this.onCanvasPointerDown, { signal: this.events.signal });

    this.onCanvasPointerMove = (event) => {
      if (!this.active || !this.touch || event.pointerId !== this.touch.id) return;
      const dx = event.clientX - this.touch.x;
      const dy = event.clientY - this.touch.y;
      this.touch.x = event.clientX;
      this.touch.y = event.clientY;
      if (Math.hypot(event.clientX - this.touch.startX, event.clientY - this.touch.startY) > 6) {
        this.touch.moved = true;
      }
      if (!this.touch.moved) return;
      this.yaw -= dx * 0.006;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.006, -PITCH_LIMIT, PITCH_LIMIT);
    };
    this.domElement.addEventListener('pointermove', this.onCanvasPointerMove, { signal: this.events.signal });

    this.onCanvasPointerUp = (event) => {
      if (!this.active || !this.touch || event.pointerId !== this.touch.id) return;
      const touch = this.touch;
      this.touch = null;
      if (touch.moved) return;
      if (touch.button === 2) this.removeAtCursor();
      else this.place();
    };
    this.domElement.addEventListener('pointerup', this.onCanvasPointerUp, { signal: this.events.signal });
    this.domElement.addEventListener('pointercancel', () => { this.touch = null; }, { signal: this.events.signal });

    this.onPageHide = () => this.persistNow();
    window.addEventListener('pagehide', this.onPageHide, { signal: this.events.signal });
  }

  handleKeyDown(event) {
    const target = event.target;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;

    if (!this.active) {
      if (event.code !== 'KeyV' || event.repeat) return;
      if (this.engine.input?.suspended) return;
      if (document.querySelector('.career-panel.open')) return;
      if (!this.canEnter()) {
        event.preventDefault();
        event.stopPropagation();
        this.flash('BUILDING DISABLED IN FLIGHT');
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.enter();
      return;
    }

    const handled = new Set(['KeyV', 'Escape', 'Tab', 'KeyR', 'KeyM', 'KeyP', 'KeyH']);
    if (event.code.startsWith('Digit')) handled.add(event.code);
    if (!handled.has(event.code)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat && event.code !== 'KeyR') return;

    if (event.code === 'KeyV' || event.code === 'Escape') {
      this.exit();
      return;
    }
    // Map, settings and HUD-detail shortcuts belong to the normal game HUD.
    // Swallow them here so no modal or alternate HUD can open over build mode.
    if (event.code === 'KeyM' || event.code === 'KeyP' || event.code === 'KeyH') return;
    if (event.code === 'Tab') {
      this.selectPage(this.page === 'blocks' ? 'prefabs' : 'blocks');
      return;
    }
    if (event.code === 'KeyR') {
      if (this.page === 'prefabs') {
        this.rotation = (this.rotation + 1) % 4;
        this.notify();
      }
      return;
    }
    if (event.code.startsWith('Digit')) {
      const index = Number(event.code.slice(5)) - 1;
      if (index >= 0 && index < pageItems(this.page).length) this.selectSlot(index);
    }
  }

  canEnter() {
    if (!this.engine || this.engine.disposed) return false;
    if (this.engine.mode === 'starship') return false;
    if (this.engine.journey?.active) return false;
    if (this.engine.mode === 'roadster' && this.engine.roadster?.group) {
      const pos = this.engine.roadster.group.position;
      const ground = this.surface(pos.x, pos.z);
      if (pos.y > ground + 2.5) return false;
    }
    return true;
  }

  enter() {
    if (this.active || this.engine.disposed) return false;
    if (!this.canEnter()) {
      this.flash('BUILDING DISABLED IN FLIGHT');
      return false;
    }
    if (this.engine.input?.suspended) return false;
    if (document.querySelector('.modal-backdrop.active')) return false;
    this.previousMode = this.engine.mode;
    this.previousFov = this.camera.fov;
    this.active = true;
    this.locked = false;
    this.target = null;
    this.picked = null;
    this.message = '';
    this.engine.cameraController.buildMode = true;
    this.engine.cameraController.isDragging = false;
    this.clearInput();
    document.body.classList.add('creative-build-active');
    document.body.dataset.controlMode = 'build';
    this.snapCameraToActor();
    this.camera.fov = 74;
    this.camera.updateProjectionMatrix();
    this.planetId = this.engine.missionPhysics.planetId;
    this.loadPlanet(this.planetId);
    this.notify();
    if (!this.engine.input?.isMobile) this.requestLook();
    return true;
  }

  exit() {
    if (!this.active) return;
    this.persistNow();
    this.active = false;
    this.locked = false;
    this.target = null;
    this.touch = null;
    this.hideGhost();
    if (document.pointerLockElement) document.exitPointerLock?.();
    document.body.classList.remove('creative-build-active');
    document.body.dataset.controlMode = this.previousMode || 'rover';
    this.engine.cameraController.buildMode = false;
    this.engine.cameraController.initialized = false;
    this.camera.fov = this.previousFov;
    this.camera.updateProjectionMatrix();
    this.clearInput();
    this.notify();
  }

  requestLook() {
    if (!this.domElement?.requestPointerLock || this.engine.input?.isMobile) return;
    try {
      const request = this.domElement.requestPointerLock();
      request?.catch?.(() => {});
    } catch (_) {
      // Browser may require a fresh gesture. The next canvas click retries.
    }
  }

  clearInput() {
    const input = this.engine.input;
    if (!input) return;
    input.keys = {};
    if (input.state) {
      for (const key of Object.keys(input.state)) input.state[key] = typeof input.state[key] === 'number' ? 0 : false;
    }
    input.clearTouchFlightInput?.();
  }

  snapCameraToActor() {
    const engine = this.engine;
    let actor = null;
    if (engine.mode === 'walking') actor = engine.walker?.position;
    else if (engine.mode === 'rover') actor = engine.physics?.position;
    else if (engine.mode === 'roadster') actor = engine.activeCar?.group?.position;
    if (actor) this.position.set(actor.x, actor.y + (engine.mode === 'walking' ? 3 : 8), actor.z);
    else this.position.copy(this.camera.position);
    const ground = this.surface(this.position.x, this.position.z);
    if (this.position.y < ground + 3) this.position.y = ground + 5;
    this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = this.euler.y;
    this.pitch = THREE.MathUtils.clamp(this.euler.x, -PITCH_LIMIT, PITCH_LIMIT);
    this.applyCamera();
  }

  applyCamera() {
    this.camera.position.copy(this.position);
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
    this.camera.updateMatrixWorld();
  }

  update(dt = 0) {
    if (this.engine.disposed) return;
    if (this.active && !this.canEnter()) {
      this.exit();
      return;
    }
    const planetId = this.engine.missionPhysics.planetId;
    if (planetId !== this.planetId) {
      this.persistNow();
      this.planetId = planetId;
      this.loadPlanet(planetId);
      if (this.active) this.snapCameraToActor();
    }
    this.root.visible = true;
    if (!this.active) {
      this.root.visible = true;
      return;
    }
    this.updateCamera(dt);
    this.updateTarget();
    this.updateGhost();
    this.updateScene(dt);
    this.notifyTargetChange();
  }

  updateCamera(dt) {
    const input = this.engine.input;
    const keys = input?.keys || {};
    const delta = Math.min(Math.max(dt, 0), 0.05);
    const fast = Boolean(keys.ControlLeft || keys.ControlRight || keys.MetaLeft || keys.MetaRight);
    const speed = fast ? FLY_FAST_SPEED : FLY_SPEED;

    this.applyCamera();
    this.forward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.move.set(0, 0, 0);
    if (keys.KeyW || keys.ArrowUp) this.move.add(this.forward);
    if (keys.KeyS || keys.ArrowDown) this.move.sub(this.forward);
    if (keys.KeyD || keys.ArrowRight) this.move.add(this.right);
    if (keys.KeyA || keys.ArrowLeft) this.move.sub(this.right);
    if (keys.Space) this.move.y += 1;
    if (keys.ShiftLeft || keys.ShiftRight) this.move.y -= 1;
    if (this.move.lengthSq() > 0) {
      this.move.normalize();
      this.position.addScaledVector(this.move, speed * delta);
    }
    const floor = this.surface(this.position.x, this.position.z) + 1.5;
    if (this.position.y < floor) this.position.y = floor;
    this.applyCamera();
  }

  updateTarget() {
    const item = this.selectedItem();
    if (!item) {
      this.target = null;
      this.picked = null;
      return;
    }
    this.root.updateMatrixWorld(true);
    this.camera.getWorldDirection(this.forward).normalize();
    const origin = this.camera.position;
    this.raycaster.set(origin, this.forward);
    this.raycaster.far = MAX_BUILD_DISTANCE;
    const unionHits = this.raycaster.intersectObject(this.solidRoot, true);
    const buildHit = unionHits.length ? this.describeBuildHit(unionHits[0]) : null;
    const terrainHit = this.findTerrainHit(origin, this.forward);
    let hit = buildHit;
    if (terrainHit && (!buildHit || terrainHit.distance < buildHit.distance)) hit = terrainHit;

    this.picked = hit?.picked || null;
    this.target = this.makeTarget(hit, origin, this.forward, item);
  }

  describeBuildHit(hit) {
    const normal = hit.face
      ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
      : new THREE.Vector3(0, 1, 0);
    let picked = null;
    if (hit.object.isInstancedMesh) {
      const type = hit.object.userData.blockType;
      const block = this.blockRecords.get(type)?.[hit.instanceId];
      if (block) picked = { kind: 'block', type, block };
    } else {
      let node = hit.object;
      while (node && node.userData?.prefabIndex === undefined) node = node.parent;
      if (node) {
        const prefab = this.builds.prefabs[node.userData.prefabIndex];
        if (prefab) picked = { kind: 'prefab', prefab };
      }
    }
    return {
      point: hit.point,
      normal,
      distance: hit.distance,
      source: picked?.kind || 'build',
      picked
    };
  }

  findTerrainHit(origin, direction) {
    let previousT = 0.35;
    let previousPoint = origin.clone().addScaledVector(direction, previousT);
    for (let t = 1.1; t <= MAX_BUILD_DISTANCE; t += 1.1) {
      const point = origin.clone().addScaledVector(direction, t);
      const ground = this.surface(point.x, point.z);
      if (point.y <= ground) {
        let low = previousT;
        let high = t;
        for (let i = 0; i < 9; i++) {
          const mid = (low + high) / 2;
          const probe = origin.clone().addScaledVector(direction, mid);
          if (probe.y <= this.surface(probe.x, probe.z)) high = mid;
          else low = mid;
        }
        const distance = (low + high) / 2;
        const hitPoint = origin.clone().addScaledVector(direction, distance);
        return {
          point: hitPoint,
          normal: this.terrainNormal(hitPoint),
          distance,
          source: 'terrain',
          picked: null
        };
      }
      previousT = t;
      previousPoint = point;
    }
    return null;
  }

  terrainNormal(point) {
    const e = 1.25;
    const left = this.surface(point.x - e, point.z);
    const right = this.surface(point.x + e, point.z);
    const down = this.surface(point.x, point.z - e);
    const up = this.surface(point.x, point.z + e);
    return new THREE.Vector3(left - right, 2 * e, down - up).normalize();
  }

  makeTarget(hit, origin, direction, item) {
    if (this.page === 'blocks') {
      let cell;
      let source = 'air';
      if (hit?.source === 'terrain') {
        source = 'terrain';
        let px = hit.point.x;
        let pz = hit.point.z;
        if (Math.abs(hit.normal.x) > 0.36) px += Math.sign(hit.normal.x) * BUILD_CELL * 0.6;
        if (Math.abs(hit.normal.z) > 0.36) pz += Math.sign(hit.normal.z) * BUILD_CELL * 0.6;
        if (Math.abs(hit.normal.y) < 0.55) {
          cell = {
            x: Math.floor(px / BUILD_CELL),
            y: Math.max(0, Math.floor(hit.point.y / BUILD_CELL)),
            z: Math.floor(pz / BUILD_CELL)
          };
        } else {
          cell = terrainTargetCell({ x: px, z: pz }, this.surface(px, pz));
        }
      } else if (hit) {
        source = 'build';
        cell = faceTargetCell(hit.point, hit.normal);
      } else {
        cell = pointToCell(origin.clone().addScaledVector(direction, 14));
      }
      return { kind: 'block', cell, valid: this.blockIsValid(cell), source };
    }

    let anchor;
    let source = 'air';
    if (hit?.source === 'terrain') {
      source = 'terrain';
      let px = hit.point.x;
      let pz = hit.point.z;
      if (Math.abs(hit.normal.x) > 0.36) px += Math.sign(hit.normal.x) * BUILD_CELL * 0.6;
      if (Math.abs(hit.normal.z) > 0.36) pz += Math.sign(hit.normal.z) * BUILD_CELL * 0.6;
      const snapped = snapPrefabPoint({ x: px, z: pz });
      anchor = { x: snapped.x, y: this.prefabBaseHeight(hit, snapped), z: snapped.z };
    } else if (hit) {
      source = 'build';
      const snapped = snapPrefabPoint(hit.point);
      anchor = { x: snapped.x, y: this.prefabBaseHeight(hit, snapped), z: snapped.z };
    } else {
      const point = origin.clone().addScaledVector(direction, 16);
      const snapped = snapPrefabPoint(point);
      anchor = {
        x: snapped.x,
        y: Math.round(point.y / BUILD_CELL) * BUILD_CELL,
        z: snapped.z
      };
    }
    return {
      kind: 'prefab', anchor, rotation: this.rotation,
      valid: this.prefabIsValid(anchor, item.id), source
    };
  }

  prefabBaseHeight(hit, anchor) {
    const ground = this.surface(anchor.x, anchor.z);
    if (hit?.source === 'build' && hit.normal.y > 0.5) {
      return Math.max(ground, Math.round(hit.point.y / BUILD_CELL) * BUILD_CELL);
    }
    return ground;
  }

  blockIsValid(cell) {
    if (!cell) return false;
    if (blockCellOccupied(this.builds.blocks, cell)) return false;
    for (const prefab of this.builds.prefabs) {
      const def = PREFAB_BY_ID[prefab.type];
      if (def && prefabContainsBlock(prefab, cell, def.size, def.height)) return false;
    }
    return true;
  }

  prefabIsValid(anchor, type) {
    const def = PREFAB_BY_ID[type];
    if (!def) return false;
    for (const prefab of this.builds.prefabs) {
      const other = PREFAB_BY_ID[prefab.type];
      if (other && prefabsOverlap(anchor, prefab, def.size, other.size)) return false;
    }
    for (const block of this.builds.blocks) {
      if (prefabContainsBlock(anchor, block, def.size, def.height)) return false;
    }
    return true;
  }

  updateGhost() {
    const item = this.selectedItem();
    if (!this.active || !item || !this.target) {
      this.hideGhost();
      return;
    }
    const valid = Boolean(this.target.valid);
    const color = valid ? 0x6dffb0 : 0xff6b5e;
    this.ghostMaterial.color.setHex(color);
    this.ghostLineMaterial.color.setHex(color);

    if (this.target.kind === 'block') {
      const center = cellCenter(this.target.cell);
      this.ghostBlock.visible = true;
      this.ghostBlock.position.set(center.x, center.y, center.z);
      this.ghostBlockEdges.visible = true;
      this.ghostBlockEdges.position.copy(this.ghostBlock.position);
      this.ghostPrefabOutline.visible = false;
      if (this.ghostPrefab) this.ghostPrefab.visible = false;
    } else {
      const def = PREFAB_BY_ID[item.id];
      if (this.ghostPrefabType !== item.id) {
        if (this.ghostPrefab) this.ghostRoot.remove(this.ghostPrefab);
        this.ghostPrefab = createPrefabGroup(item.id, { ghost: true, material: this.ghostMaterial });
        this.ghostPrefab.userData.ghost = true;
        this.ghostRoot.add(this.ghostPrefab);
        this.ghostPrefabType = item.id;
      }
      this.ghostBlock.visible = false;
      this.ghostBlockEdges.visible = false;
      this.ghostPrefab.visible = true;
      this.ghostPrefab.position.set(this.target.anchor.x, this.target.anchor.y, this.target.anchor.z);
      this.ghostPrefab.rotation.y = this.rotation * Math.PI / 2;
      const size = def?.size || 22;
      const height = def?.height || 12;
      this.ghostPrefabOutline.visible = true;
      this.ghostPrefabOutline.position.set(
        this.target.anchor.x, this.target.anchor.y + height / 2, this.target.anchor.z
      );
      this.ghostPrefabOutline.scale.set(size, height, size);
    }
  }

  hideGhost() {
    this.ghostBlock.visible = false;
    this.ghostBlockEdges.visible = false;
    this.ghostPrefabOutline.visible = false;
    if (this.ghostPrefab) this.ghostPrefab.visible = false;
  }

  updateScene(dt) {
    const engine = this.engine;
    const planet = engine.missionPhysics.planetId;
    const onMars = planet === 'mars';
    const onMoon = planet === 'moon';
    if (engine.terrain?.group) {
      const visible = onMars || onMoon;
      engine.terrain.group.visible = visible;
      if (visible) engine.terrain.update(this.camera.position);
    }
    if (engine.scatter) {
      engine.scatter.setVisible?.(onMars);
      if (onMars) engine.scatter.update?.(this.camera.position);
    }
    if (engine.millerOcean?.group) engine.millerOcean.group.visible = planet === 'miller';
    engine.starship?.updateLOD?.(this.camera.position);
    engine.journey?.updateLocalSky?.(this.camera);
    engine.atmosphere?.setViewScale?.(
      window.innerHeight * engine.renderer.getPixelRatio(), this.camera.fov
    );
    engine.atmosphere?.update?.(Math.min(dt, 0.05), this.camera.position, {
      speed: 0, speedKmh: 0, velocity: new THREE.Vector3(), isNitroActive: false,
      onGroundCount: 0, timeScale: 1
    });
  }

  render() {
    const sun = this.engine.atmosphere?.sunLight;
    if (sun) this.engine.lensOptics?.update(this.camera, sun.position);
  }

  selectedItem() {
    return paletteItem(this.page, this.selectedIndex);
  }

  selectSlot(index) {
    const items = pageItems(this.page);
    if (index < 0 || index >= items.length) return;
    this.selectedIndex = index;
    this.updateTarget();
    this.updateGhost();
    this.notify();
  }

  selectPage(pageId) {
    const page = getCreativePage(pageId);
    if (page.id === this.page) return;
    this.page = page.id;
    if (this.selectedIndex >= page.items.length) this.selectedIndex = 0;
    this.updateTarget();
    this.updateGhost();
    this.notify();
  }

  cycleSlot(delta) {
    const items = pageItems(this.page);
    if (!items.length) return;
    this.selectedIndex = ((this.selectedIndex + delta) % items.length + items.length) % items.length;
    this.updateTarget();
    this.updateGhost();
    this.notify();
  }

  rotate() {
    if (this.page !== 'prefabs') return;
    this.rotation = (this.rotation + 1) % 4;
    this.notify();
  }

  placeFromUI() {
    this.place();
  }

  removeFromUI() {
    this.removeAtCursor();
  }

  place() {
    const item = this.selectedItem();
    if (!item) {
      this.flash('The selected slot is empty.');
      return;
    }
    this.updateTarget();
    if (!this.target || !this.target.valid) {
      this.flash('That space is occupied. Aim at an open face or the ground.');
      return;
    }
    if (this.target.kind === 'block') {
      this.builds.blocks.push({ type: item.id, ...this.target.cell });
    } else {
      this.builds.prefabs.push({
        type: item.id,
        x: this.target.anchor.x,
        y: this.target.anchor.y,
        z: this.target.anchor.z,
        rotation: this.target.rotation
      });
      this.rebuildPrefabs();
    }
    if (this.target.kind === 'block') this.rebuildBlocks();
    this.scheduleSave();
    this.updateTarget();
    this.updateGhost();
    this.notify();
  }

  removeAtCursor() {
    this.updateTarget();
    const picked = this.picked;
    if (!picked) {
      this.flash('Right-click a placed block or prefab to break it.');
      return false;
    }
    if (picked.kind === 'block') {
      const key = cellKey(picked.block);
      this.builds.blocks = this.builds.blocks.filter(block => cellKey(block) !== key);
      this.rebuildBlocks();
    } else {
      const index = this.builds.prefabs.indexOf(picked.prefab);
      if (index < 0) return false;
      this.builds.prefabs.splice(index, 1);
      this.rebuildPrefabs();
    }
    this.scheduleSave();
    this.updateTarget();
    this.updateGhost();
    this.notify();
    return true;
  }

  blockMaterial(type) {
    let material = this.blockMaterials.get(type);
    if (material) return material;
    const def = BLOCK_BY_ID[type] || BLOCK_BY_ID.regolith;
    material = new THREE.MeshStandardMaterial({
      color: def.color,
      metalness: def.metalness ?? 0.1,
      roughness: def.roughness ?? 0.7,
      transparent: Boolean(def.transparent),
      opacity: def.opacity ?? 1,
      emissive: def.emissive ?? 0x000000,
      emissiveIntensity: def.emissiveIntensity ?? 0
    });
    this.blockMaterials.set(type, material);
    return material;
  }

  rebuildBlocks() {
    for (const mesh of this.blockMeshes.values()) {
      this.solidRoot.remove(mesh);
      mesh.dispose();
    }
    this.blockMeshes.clear();
    this.blockRecords.clear();

    const grouped = new Map();
    for (const block of this.builds.blocks) {
      if (!BLOCK_BY_ID[block.type]) continue;
      if (!grouped.has(block.type)) grouped.set(block.type, []);
      grouped.get(block.type).push(block);
    }

    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3(BUILD_CELL, BUILD_CELL, BUILD_CELL);
    const rotation = new THREE.Quaternion();
    for (const [type, records] of grouped) {
      const mesh = new THREE.InstancedMesh(
        this.blockGeometry, this.blockMaterial(type), Math.max(1, records.length)
      );
      mesh.count = records.length;
      mesh.userData.creative = 'block';
      mesh.userData.blockType = type;
      mesh.castShadow = records.length < 2500;
      mesh.receiveShadow = true;
      for (let i = 0; i < records.length; i++) {
        const center = cellCenter(records[i]);
        position.set(center.x, center.y, center.z);
        matrix.compose(position, rotation, scale);
        mesh.setMatrixAt(i, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.solidRoot.add(mesh);
      this.blockMeshes.set(type, mesh);
      this.blockRecords.set(type, records);
    }
    this.rebuildColliders();
  }

  rebuildPrefabs() {
    for (const group of this.prefabGroups) this.solidRoot.remove(group);
    this.prefabGroups = [];
    this.builds.prefabs.forEach((record, index) => {
      if (!PREFAB_BY_ID[record.type]) return;
      const group = createPrefabGroup(record.type);
      group.position.set(record.x, record.y, record.z);
      group.rotation.y = record.rotation * Math.PI / 2;
      group.traverse(object => {
        object.userData.prefabIndex = index;
        object.userData.creative = 'prefab';
      });
      this.solidRoot.add(group);
      this.prefabGroups.push(group);
    });
    this.rebuildColliders();
  }

  rebuildColliders() {
    const bucketSize = 16;
    const buckets = new Map();
    const addBox = (minX, maxX, minY, maxY, minZ, maxZ, material = 'metal') => {
      const box = { minX, maxX, minY, maxY, minZ, maxZ, material };
      const x0 = Math.floor(minX / bucketSize);
      const x1 = Math.floor(maxX / bucketSize);
      const z0 = Math.floor(minZ / bucketSize);
      const z1 = Math.floor(maxZ / bucketSize);
      for (let bx = x0; bx <= x1; bx++) {
        for (let bz = z0; bz <= z1; bz++) {
          const key = `${bx},${bz}`;
          let list = buckets.get(key);
          if (!list) {
            list = [];
            buckets.set(key, list);
          }
          list.push(box);
        }
      }
    };
    const half = BUILD_CELL * 0.5;
    for (const block of this.builds?.blocks || []) {
      if (!BLOCK_BY_ID[block.type]) continue;
      const c = cellCenter(block);
      addBox(c.x - half, c.x + half, c.y - half, c.y + half, c.z - half, c.z + half, 'stone');
    }
    for (const prefab of this.builds?.prefabs || []) {
      const def = PREFAB_BY_ID[prefab.type];
      if (!def) continue;
      const rot = (prefab.rotation || 0) % 2;
      const hw = (rot ? def.depth : def.width) * 0.5;
      const hd = (rot ? def.width : def.depth) * 0.5;
      addBox(prefab.x - hw, prefab.x + hw, prefab.y, prefab.y + (def.height || 10), prefab.z - hd, prefab.z + hd, 'metal');
    }
    this._colliderBuckets = buckets;
    this._colliderBucketSize = bucketSize;
  }

  _queryColliders(x, z, radius = 0) {
    const buckets = this._colliderBuckets;
    if (!buckets || !buckets.size) return [];
    const bs = this._colliderBucketSize || 16;
    const x0 = Math.floor((x - radius) / bs);
    const x1 = Math.floor((x + radius) / bs);
    const z0 = Math.floor((z - radius) / bs);
    const z1 = Math.floor((z + radius) / bs);
    const seen = new Set();
    const out = [];
    for (let bx = x0; bx <= x1; bx++) {
      for (let bz = z0; bz <= z1; bz++) {
        const list = buckets.get(`${bx},${bz}`);
        if (!list) continue;
        for (const box of list) {
          if (!seen.has(box)) {
            seen.add(box);
            out.push(box);
          }
        }
      }
    }
    return out;
  }

  supportHeight(x, z, baseY, currentFeetY = Infinity, maxStepUp = 1.5) {
    const list = this._queryColliders(x, z, 0.05);
    let top = baseY;
    for (const b of list) {
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
        if (b.maxY > top && b.maxY <= currentFeetY + maxStepUp) {
          top = b.maxY;
        }
      }
    }
    return top;
  }

  resolve(position, radius = 0.5, feetY = 0, bodyHeight = 1.8) {
    const list = this._queryColliders(position.x, position.z, radius);
    if (!list.length) return null;
    let hitAny = false;
    let totalNx = 0;
    let totalNz = 0;
    let maxPen = 0;
    let hitMaterial = 'stone';
    for (const b of list) {
      if (feetY + bodyHeight <= b.minY + 0.05 || feetY + 0.35 >= b.maxY) continue;
      if (position.x >= b.minX && position.x <= b.maxX && position.z >= b.minZ && position.z <= b.maxZ) {
        const toMinX = position.x - b.minX;
        const toMaxX = b.maxX - position.x;
        const toMinZ = position.z - b.minZ;
        const toMaxZ = b.maxZ - position.z;
        const minEdge = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);
        let nx = 0;
        let nz = 0;
        const pen = minEdge + radius;
        if (minEdge === toMinX) { nx = -1; position.x = b.minX - radius; }
        else if (minEdge === toMaxX) { nx = 1; position.x = b.maxX + radius; }
        else if (minEdge === toMinZ) { nz = -1; position.z = b.minZ - radius; }
        else { nz = 1; position.z = b.maxZ + radius; }
        totalNx += nx; totalNz += nz; maxPen = Math.max(maxPen, pen);
        hitAny = true; hitMaterial = b.material;
      } else {
        const cx = THREE.MathUtils.clamp(position.x, b.minX, b.maxX);
        const cz = THREE.MathUtils.clamp(position.z, b.minZ, b.maxZ);
        const dx = position.x - cx;
        const dz = position.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          const d = Math.sqrt(d2) || 0.001;
          const pen = radius - d;
          const nx = dx / d;
          const nz = dz / d;
          position.x += nx * pen;
          position.z += nz * pen;
          totalNx += nx; totalNz += nz; maxPen = Math.max(maxPen, pen);
          hitAny = true; hitMaterial = b.material;
        }
      }
    }
    if (!hitAny) return null;
    const len = Math.hypot(totalNx, totalNz) || 1;
    return { hit: true, nx: totalNx / len, nz: totalNz / len, pen: maxPen, material: hitMaterial };
  }

  resolveVertical(position, prevY, radius = 0.5, bodyHeight = 1.8) {
    const list = this._queryColliders(position.x, position.z, radius);
    if (!list.length) return false;
    let clamped = false;
    for (const b of list) {
      if (position.x + radius < b.minX || position.x - radius > b.maxX ||
          position.z + radius < b.minZ || position.z - radius > b.maxZ) continue;
      if (prevY >= b.maxY - 0.15 && position.y < b.maxY) {
        position.y = b.maxY;
        clamped = true;
      } else if (prevY + bodyHeight <= b.minY + 0.15 && position.y + bodyHeight > b.minY) {
        position.y = b.minY - bodyHeight;
        clamped = true;
      }
    }
    return clamped;
  }

  loadPlanet(planetId) {
    this.planetId = planetId;
    this.builds = this.repository.readPlanet(planetId);
    this.rebuildBlocks();
    this.rebuildPrefabs();
    this.hideGhost();
    if (this.ghostPrefab) {
      this.ghostRoot.remove(this.ghostPrefab);
      this.ghostPrefab = null;
      this.ghostPrefabType = null;
    }
  }

  scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persistNow(), 220);
  }

  persistNow() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.planetId) return;
    this.repository.savePlanet(this.planetId, this.builds);
  }

  notifyTargetChange() {
    const key = this.active ? `${this.page}:${this.selectedIndex}:${this.target?.kind || 'none'}:${this.target?.valid ? 1 : 0}` : 'inactive';
    if (key === this.targetKey) return;
    this.targetKey = key;
    this.notify();
  }

  flash(message) {
    this.message = message;
    clearTimeout(this.messageTimer);
    this.messageTimer = setTimeout(() => {
      this.message = '';
      this.notify();
    }, 2600);
    this.notify();
  }

  status() {
    if (this.message) return this.message;
    if (!this.active) return 'READY';
    const item = this.selectedItem();
    if (!item) return 'SELECT A HOTBAR SLOT';
    if (!this.target) return 'AIM AT A SURFACE';
    if (!this.target.valid) return 'BLOCKED BY ANOTHER BUILD';
    return `${item.shortName} READY`;
  }

  snapshot() {
    const items = pageItemSnapshots(pageItems(this.page));
    const selected = items[this.selectedIndex] || null;
    const planet = PLANET_PROFILES[this.planetId] || {};
    return {
      active: this.active,
      available: this.canEnter(),
      locked: this.locked,
      mobile: Boolean(this.engine.input?.isMobile),
      planet: this.planetId,
      planetName: planet.name || this.planetId.toUpperCase(),
      page: this.page,
      pageLabel: getCreativePage(this.page).label,
      pages: CREATIVE_PAGES.map(page => ({ id: page.id, label: page.label, count: page.items.length })),
      items,
      selectedIndex: this.selectedIndex,
      selected,
      rotation: this.rotation,
      valid: Boolean(this.target?.valid),
      targetKind: this.target?.kind || null,
      status: this.status(),
      message: this.message,
      counts: {
        blocks: this.builds.blocks.length,
        prefabs: this.builds.prefabs.length
      },
      storageWarning: this.repository.warning,
      controls: {
        move: 'WASD',
        up: 'SPACE',
        down: 'SHIFT',
        fast: 'CTRL',
        place: 'LMB',
        break: 'RMB',
        select: '1-9 / WHEEL',
        page: 'TAB',
        rotate: 'R',
        exit: 'V'
      }
    };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  notify() {
    if (!this.listeners.size) return;
    const snapshot = this.snapshot();
    for (const listener of [...this.listeners]) {
      try {
        listener(snapshot);
      } catch (_) {
        // A stale React overlay must not break the simulation loop.
      }
    }
  }

  dispose() {
    this.persistNow();
    clearTimeout(this.messageTimer);
    this.events.abort();
    if (this.active) {
      document.body.classList.remove('creative-build-active');
      if (document.pointerLockElement) document.exitPointerLock?.();
    }
    this.scene.remove(this.root);
    for (const mesh of this.blockMeshes.values()) mesh.dispose();
    this.blockMeshes.clear();
    this.blockGeometry.dispose();
    for (const material of this.blockMaterials.values()) material.dispose();
    this.blockMaterials.clear();
    this.ghostMaterial.dispose();
    this.ghostLineMaterial.dispose();
    this.ghostBlockEdges.geometry.dispose();
    this.ghostPrefabOutline.geometry.dispose();
    this.ghostPrefabOutline.material = this.ghostLineMaterial;
    for (const group of this.prefabGroups) group.removeFromParent();
    this.prefabGroups = [];
    if (this.ghostPrefab) this.ghostPrefab.removeFromParent();
    this.ghostPrefab = null;
    this.listeners.clear();
  }
}
