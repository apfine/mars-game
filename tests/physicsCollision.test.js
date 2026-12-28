import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CreativeBuildSystem } from '../src/creative/creativeBuild.js';
import { StarbaseSupercar } from '../src/vehicle/supercar.js';
import { StarbaseObstacleSystem } from '../src/flight/solidCollisions.js';
import { MarsScatterManager } from '../src/terrain/scatter.js';

test('CreativeBuildSystem.canEnter blocks build mode during flight and journey', () => {
  const ctx = {
    engine: {
      disposed: false,
      mode: 'rover',
      journey: { active: false },
      getSurfaceHeight: () => 0
    },
    surface: () => 0
  };
  assert.equal(CreativeBuildSystem.prototype.canEnter.call(ctx), true);
  ctx.engine.mode = 'walking';
  assert.equal(CreativeBuildSystem.prototype.canEnter.call(ctx), true);
  ctx.engine.mode = 'starship';
  assert.equal(CreativeBuildSystem.prototype.canEnter.call(ctx), false);
  ctx.engine.mode = 'rover';
  ctx.engine.journey.active = true;
  assert.equal(CreativeBuildSystem.prototype.canEnter.call(ctx), false);
});

test('CreativeBuildSystem block colliders push entities out and avoid 4m teleporting', () => {
  const ctx = {
    builds: {
      blocks: [{ x: 0, y: 0, z: 0, type: 'concrete' }],
      prefabs: []
    },
    _colliderBuckets: new Map(),
    _colliderBucketSize: 16,
    _queryColliders: CreativeBuildSystem.prototype._queryColliders
  };
  CreativeBuildSystem.prototype.rebuildColliders.call(ctx);

  // Standing on ground next to block -> must NOT teleport onto 4m roof
  assert.equal(CreativeBuildSystem.prototype.supportHeight.call(ctx, 0, 0, 0, 0, 1.5), 0);
  // Already on top of block -> stays supported on 4m roof
  assert.equal(CreativeBuildSystem.prototype.supportHeight.call(ctx, 0, 0, 0, 4, 1.5), 4);

  // Walking into block +X face (block at cell 0,0,0 spans [0,4]x[0,4]x[0,4]) -> pushed outside to x >= 4.5
  const pos = new THREE.Vector3(3.8, 0, 2.0);
  const hit = CreativeBuildSystem.prototype.resolve.call(ctx, pos, 0.5, 0, 1.8);
  assert.ok(hit && hit.hit);
  assert.ok(pos.x >= 4.49);
});

test('high-speed supercar substepped collision does not tunnel through thin 1.4m wall', () => {
  const scene = new THREE.Scene();
  const car = new StarbaseSupercar(scene, 0, 0, 0, 0, () => 0);
  car.board();
  car.speed = 67; // 67 m/s = 3.35m per 0.05s step — wider than a 1.4m gate!

  // Thin wall at z in [2.0, 3.4]
  const wallMinZ = 2.0;
  const wallMaxZ = 3.4;
  const resolve = (pos, radius) => {
    if (pos.z + radius > wallMinZ && pos.z - radius < wallMaxZ) {
      const toMin = pos.z + radius - wallMinZ;
      const toMax = wallMaxZ - (pos.z - radius);
      if (toMin <= toMax) {
        pos.z = wallMinZ - radius;
        return { hit: true, nx: 0, nz: -1, pen: toMin, material: 'metal' };
      }
      pos.z = wallMaxZ + radius;
      return { hit: true, nx: 0, nz: 1, pen: toMax, material: 'metal' };
    }
    return null;
  };

  car.updatePiloted(0.05, { throttle: 1, steer: 0 }, () => 0, resolve);
  assert.ok(car.group.position.z <= wallMinZ - 1.64, `expected car stopped before wall, got z=${car.group.position.z}`);
  assert.ok(car.speed < 5, `expected inward speed cancelled, got ${car.speed}`);
});

test('Mars scatter resolve mutates position in place', () => {
  const scatter = {
    sectorSize: 80,
    activeSectors: new Map([
      ['0,0', { cols: [{ x: 2, z: 0, r: 1.5, top: 3 }] }]
    ]),
    monumentCatalog: []
  };
  const pos = new THREE.Vector3(1.2, 0, 0);
  const hit = MarsScatterManager.prototype.resolve.call(scatter, pos, 1.0, 0);
  assert.ok(hit);
  assert.ok(Math.hypot(pos.x - 2, pos.z) >= 2.49);
});

test('StarbaseObstacleSystem resolves cleanly across multiple walls', () => {
  const sys = new StarbaseObstacleSystem(new THREE.Vector2(0, 0));
  const pos = new THREE.Vector3(18, 0, 0); // inside launch tower
  const hit = sys.resolve(pos, 1.0, 0, 1.8);
  assert.ok(hit && hit.hit);
});
