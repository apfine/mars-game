import * as THREE from 'three';

// Procedural Surface Mining & ISRU Propellant Synthesis System.
// DOM-safe so unit tests run cleanly in Node without WebGL or localStorage.

export const ORE_TYPES = Object.freeze({
  regolith: { id: 'regolith', label: 'REGOLITH', fullName: 'REGOLITH SILICATE', color: 0xff8c42, css: '#ff8c42' },
  ice:      { id: 'ice',      label: 'ICE',      fullName: 'WATER ICE VEIN',    color: 0x05d9e8, css: '#05d9e8' },
  titanium: { id: 'titanium', label: 'TI-ORE',   fullName: 'TITANIUM ORE',      color: 0xfcee0a, css: '#fcee0a' },
  he3:      { id: 'he3',      label: 'HE-3',     fullName: 'HELIUM-3 CRYSTAL',  color: 0x00ff9f, css: '#00ff9f' }
});

const ORE_KEYS = Object.keys(ORE_TYPES);
const STORAGE_KEY = 'mars.mining.inventory.v1';
const SCAN_RANGE = 45;
const MINE_RANGE = 18;
const EXTRACT_RATE = 24;
const REGEN_RATE = 0.6;

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function generateNodesForPlanet(planetId, padCoords = { x: 1400, y: 1150 }, surfaceHeight = () => 0) {
  const seedMap = { mars: 4041, earth: 3031, moon: 1737 };
  const rand = seededRand(seedMap[planetId] || 9001);
  const px = padCoords.x ?? 1400;
  const pz = padCoords.y ?? 1150;
  const nodes = [];
  const count = 18;

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    // Keep deposits outside launch apron & factory footprint (95m–880m)
    // On Earth keep deposits inland (west of coast)
    let dist = 95 + rand() * 785;
    let x = px + Math.cos(angle) * dist;
    let z = pz + Math.sin(angle) * dist;
    if (planetId === 'earth' && x > px + 1800) {
      x = px - Math.abs(x - px) * 0.6;
    }
    const y = surfaceHeight(x, z);
    const type = ORE_KEYS[i % ORE_KEYS.length];
    nodes.push({
      id: `${planetId}_ore_${i}`,
      type,
      x, y, z,
      maxYield: 100,
      remaining: 100
    });
  }
  return nodes;
}

export class SurfaceMiningSystem {
  constructor(scene = null, padCoords = { x: 1400, y: 1150 }) {
    this.scene = scene;
    this.padCoords = { x: padCoords.x ?? 1400, y: padCoords.y ?? 1150 };
    this.planetId = 'mars';
    this.nodes = [];
    this.nodeMeshes = new Map();
    this.inventory = { regolith: 0, ice: 0, titanium: 0, he3: 0 };
    this.listeners = new Set();
    this.nearest = null;
    this.activeNode = null;
    this.miningActive = false;
    this.lastMessage = '';
    this._saveTimer = 0;
    this._notifyTimer = 0;
    this._lastSig = '';

    this.loadInventory();

    if (this.scene) {
      this.group = new THREE.Group();
      this.group.name = 'SURFACE_MINING_NODES';
      this.scene.add(this.group);

      // Pulsing scanner ring beneath the nearest deposit
      const ringGeo = new THREE.RingGeometry(2.8, 3.35, 32).rotateX(-Math.PI / 2);
      this.scanRing = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0x05d9e8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.78,
          depthWrite: false
        })
      );
      this.scanRing.visible = false;
      this.group.add(this.scanRing);

      // 3D mining laser beam + impact spark sphere
      const beamGeo = new THREE.CylinderGeometry(0.08, 0.14, 1, 8);
      beamGeo.rotateX(Math.PI / 2);
      this.laserBeam = new THREE.Mesh(
        beamGeo,
        new THREE.MeshBasicMaterial({
          color: 0xfcee0a,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      this.laserBeam.visible = false;
      this.group.add(this.laserBeam);

      this.impactGlow = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 10, 8),
        new THREE.MeshBasicMaterial({
          color: 0x05d9e8,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      this.impactGlow.visible = false;
      this.group.add(this.impactGlow);
    }
  }

  loadInventory() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      for (const k of ORE_KEYS) {
        if (Number.isFinite(parsed?.[k])) this.inventory[k] = Math.max(0, parsed[k]);
      }
    } catch (_) {}
  }

  saveInventory() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.inventory));
    } catch (_) {}
  }

  setPlanet(planetId, surfaceHeight = () => 0) {
    this.planetId = planetId;
    this.nearest = null;
    this.activeNode = null;
    this.miningActive = false;
    this._clearMeshes();

    if (planetId === 'miller') {
      this.nodes = [];
      if (this.group) this.group.visible = false;
      this.notify();
      return;
    }

    this.nodes = generateNodesForPlanet(planetId, this.padCoords, surfaceHeight);
    if (this.group) {
      this.group.visible = true;
      for (const node of this.nodes) {
        const ore = ORE_TYPES[node.type];
        const cluster = new THREE.Group();
        cluster.position.set(node.x, node.y, node.z);
        const mat = new THREE.MeshStandardMaterial({
          color: ore.color,
          emissive: ore.color,
          emissiveIntensity: 0.42,
          roughness: 0.35,
          metalness: 0.6
        });
        const base = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), mat);
        base.position.y = 0.8;
        base.scale.set(1.2, 0.9, 1.1);
        cluster.add(base);
        for (let j = 0; j < 3; j++) {
          const a = j * 2.1;
          const spire = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.5 + (j % 2) * 0.9, 5), mat);
          spire.position.set(Math.cos(a) * 1.1, 1.15, Math.sin(a) * 1.1);
          spire.rotation.set((j - 1) * 0.25, a, 0.22);
          cluster.add(spire);
        }
        this.group.add(cluster);
        this.nodeMeshes.set(node.id, cluster);
      }
    }
    this.notify();
  }

  _clearMeshes() {
    if (!this.group) return;
    for (const mesh of this.nodeMeshes.values()) {
      this.group.remove(mesh);
    }
    this.nodeMeshes.clear();
    if (this.scanRing) this.scanRing.visible = false;
    if (this.laserBeam) this.laserBeam.visible = false;
    if (this.impactGlow) this.impactGlow.visible = false;
  }

  update(dt, actorPos, isMiningInput = false, canMine = true) {
    if (!this.nodes.length || !actorPos) {
      this.nearest = null;
      this.miningActive = false;
      if (this.scanRing) this.scanRing.visible = false;
      if (this.laserBeam) this.laserBeam.visible = false;
      if (this.impactGlow) this.impactGlow.visible = false;
      return;
    }

    let best = null;
    let bestDist = Infinity;
    for (const node of this.nodes) {
      if (node.remaining <= 0) {
        node.remaining = Math.min(node.maxYield, node.remaining + REGEN_RATE * dt);
      } else if (!isMiningInput || this.activeNode?.id !== node.id) {
        node.remaining = Math.min(node.maxYield, node.remaining + REGEN_RATE * dt * 0.25);
      }
      const d = Math.hypot(node.x - actorPos.x, node.z - actorPos.z);
      if (node.remaining > 0.1 && d < bestDist) {
        bestDist = d;
        best = node;
      }
      const mesh = this.nodeMeshes.get(node.id);
      if (mesh) {
        const s = 0.25 + 0.75 * (node.remaining / node.maxYield);
        mesh.scale.setScalar(s);
        mesh.visible = node.remaining > 0.5;
      }
    }

    this.nearest = best && bestDist <= SCAN_RANGE ? { node: best, distance: bestDist, inRange: bestDist <= MINE_RANGE } : null;
    const extracting = Boolean(canMine && isMiningInput && this.nearest?.inRange);
    this.miningActive = extracting;
    this.activeNode = extracting ? this.nearest.node : null;

    if (extracting) {
      const node = this.activeNode;
      const amount = Math.min(node.remaining, EXTRACT_RATE * dt);
      node.remaining = Math.max(0, node.remaining - amount);
      this.inventory[node.type] = (this.inventory[node.type] || 0) + amount;
      this._saveTimer += dt;
      if (this._saveTimer > 1.2) {
        this._saveTimer = 0;
        this.saveInventory();
      }
      if (this.laserBeam && this.impactGlow) {
        const start = new THREE.Vector3(actorPos.x, actorPos.y + 1.4, actorPos.z);
        const end = new THREE.Vector3(node.x, node.y + 1.1, node.z);
        const len = Math.max(0.1, start.distanceTo(end));
        this.laserBeam.position.copy(start).lerp(end, 0.5);
        this.laserBeam.scale.set(1, 1, len);
        this.laserBeam.lookAt(end);
        this.laserBeam.visible = true;
        this.impactGlow.position.copy(end);
        this.impactGlow.visible = true;
        this.impactGlow.scale.setScalar(0.8 + Math.sin(performance.now() * 0.025) * 0.25);
      }
    } else {
      if (this.laserBeam) this.laserBeam.visible = false;
      if (this.impactGlow) this.impactGlow.visible = false;
    }

    if (this.scanRing) {
      if (this.nearest) {
        const n = this.nearest.node;
        const ore = ORE_TYPES[n.type];
        this.scanRing.visible = true;
        this.scanRing.position.set(n.x, n.y + 0.12, n.z);
        this.scanRing.material.color.setHex(this.nearest.inRange ? ore.color : 0x6b7c8a);
        const pulse = 0.92 + Math.sin(Date.now() * 0.006) * 0.12;
        this.scanRing.scale.setScalar(pulse);
      } else {
        this.scanRing.visible = false;
      }
    }

    this._notifyTimer += dt;
    if (this._notifyTimer > 0.12) {
      this._notifyTimer = 0;
      const sig = `${this.nearest?.node?.id || ''}:${Math.round(this.nearest?.distance || 0)}:${this.miningActive ? 1 : 0}:${Math.round(this.nearest?.node?.remaining || 0)}:${Math.floor(this.inventory.regolith)}:${Math.floor(this.inventory.ice)}:${Math.floor(this.inventory.titanium)}:${Math.floor(this.inventory.he3)}`;
      if (sig !== this._lastSig) {
        this._lastSig = sig;
        this.notify();
      }
    }
  }

  canSynthesizeFuel(missionPhysics = null) {
    if (this.inventory.ice < 25 || this.inventory.regolith < 25) return false;
    if (missionPhysics && missionPhysics.starshipFuel >= 99.5) return false;
    return true;
  }

  synthesizePropellant(missionPhysics) {
    if (!this.canSynthesizeFuel(missionPhysics)) return false;
    this.inventory.ice -= 25;
    this.inventory.regolith -= 25;
    if (missionPhysics) {
      missionPhysics.starshipFuel = Math.min(100, (missionPhysics.starshipFuel || 0) + 15);
    }
    this.lastMessage = 'REFINED +15% STARSHIP PROPELLANT';
    this.saveInventory();
    this.notify();
    setTimeout(() => {
      this.lastMessage = '';
      this.notify();
    }, 2800);
    return true;
  }

  snapshot() {
    return {
      planetId: this.planetId,
      inventory: {
        regolith: Math.floor(this.inventory.regolith),
        ice: Math.floor(this.inventory.ice),
        titanium: Math.floor(this.inventory.titanium),
        he3: Math.floor(this.inventory.he3)
      },
      nearest: this.nearest ? {
        id: this.nearest.node.id,
        type: this.nearest.node.type,
        label: ORE_TYPES[this.nearest.node.type].label,
        fullName: ORE_TYPES[this.nearest.node.type].fullName,
        css: ORE_TYPES[this.nearest.node.type].css,
        distance: Math.round(this.nearest.distance),
        inRange: this.nearest.inRange,
        remaining: Math.round(this.nearest.node.remaining),
        maxYield: this.nearest.node.maxYield
      } : null,
      miningActive: this.miningActive,
      canRefine: this.inventory.ice >= 25 && this.inventory.regolith >= 25,
      message: this.lastMessage
    };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  notify() {
    if (!this.listeners.size) return;
    const snap = this.snapshot();
    for (const listener of [...this.listeners]) {
      try { listener(snap); } catch (_) {}
    }
  }

  dispose() {
    this.saveInventory();
    this._clearMeshes();
    if (this.group && this.scene) this.scene.remove(this.group);
    this.listeners.clear();
  }
}
