import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SurfaceMiningSystem, generateNodesForPlanet } from '../src/terrain/mining.js';
import { InterplanetaryJourney } from '../src/flight/interplanetary.js';
import { createTransfer, AU, SCENE_AU } from '../src/flight/orbitalMechanics.js';

test('generateNodesForPlanet places 18 deposits across Mars, Earth, and Moon', () => {
  for (const planet of ['mars', 'earth', 'moon']) {
    const nodes = generateNodesForPlanet(planet, { x: 1400, y: 1150 }, () => 5);
    assert.equal(nodes.length, 18);
    assert.ok(nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.z) && n.y === 5));
    assert.ok(nodes.every((n) => Math.hypot(n.x - 1400, n.z - 1150) >= 90));
  }
});

test('SurfaceMiningSystem extracts ore, blocks mining in flight, and refines Starship propellant', () => {
  const mining = new SurfaceMiningSystem(null, { x: 0, y: 0 });
  mining.setPlanet('mars', () => 0);
  const target = mining.nodes[0];
  const actorPos = new THREE.Vector3(target.x + 2, 0, target.z);

  // Blocked while flying (canMine = false)
  mining.update(1.0, actorPos, true, false);
  assert.equal(mining.miningActive, false);
  assert.equal(target.remaining, 100);

  // Active mining extracts ore into inventory
  mining.update(1.0, actorPos, true, true);
  assert.equal(mining.miningActive, true);
  assert.ok(target.remaining < 100);
  assert.ok(mining.inventory[target.type] > 0);

  // Synthesize propellant: 25 ice + 25 regolith -> +15% Starship fuel
  mining.inventory.ice = 30;
  mining.inventory.regolith = 30;
  const mockPhysics = { starshipFuel: 50 };
  const refined = mining.synthesizePropellant(mockPhysics);
  assert.equal(refined, true);
  assert.equal(mockPhysics.starshipFuel, 65);
  assert.equal(mining.inventory.ice, 5);
  assert.equal(mining.inventory.regolith, 5);
});

test('InterplanetaryJourney.getManeuverTelemetry returns valid KSP planning and active burn data', () => {
  const baseCtx = {
    planetId: 'earth',
    physics: {
      position: new THREE.Vector3(),
      destination: 'mars',
      starshipFuel: 80,
      speed: 32000
    },
    active: false,
    orbit: null,
    bodyEphemeris: new Map([['mars', new THREE.Vector3(SCENE_AU * 1.5, 0, 0)]]),
    moonEphemeris: new THREE.Vector3()
  };

  const plan = InterplanetaryJourney.prototype.getManeuverTelemetry.call(baseCtx, 'mars');
  assert.equal(plan.active, false);
  assert.equal(plan.stage, 'PLANNED');
  assert.ok(plan.injectionDeltaV > 2000 && plan.captureRequiredDeltaV > 1000);
  assert.ok(plan.totalDays > 200 && plan.totalDays < 300);

  // Active transfer burn snapshot
  baseCtx.active = true;
  baseCtx.target = 'mars';
  baseCtx.routeKind = 'kepler';
  baseCtx.transferStage = 'INJECTION';
  baseCtx.orbit = createTransfer('earth', 'mars');
  baseCtx.burnDeltaV = 1200;
  baseCtx.captureRequiredDeltaV = 2100;
  baseCtx.captureDeltaV = 0;
  baseCtx.progress = 0.02;

  const active = InterplanetaryJourney.prototype.getManeuverTelemetry.call(baseCtx);
  assert.equal(active.active, true);
  assert.equal(active.stage, 'INJECTION');
  assert.equal(active.burnDeltaV, 1200);
  assert.ok(active.remainingInjectionDeltaV > 0);
  assert.ok(active.distanceKm > AU / 1000);
});
