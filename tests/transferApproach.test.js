import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { InterplanetaryJourney } from '../src/flight/interplanetary.js';
import { createTransfer, sceneRadius, SCENE_AU, AU, computeContinuousTransferBodyScale } from '../src/flight/orbitalMechanics.js';
import { PLANET_PROFILES } from '../src/flight/planetProfiles.js';

for (const [from, to] of [['mars', 'earth'], ['earth', 'mars'], ['earth', 'jupiter']]) {
  test(`${from} to ${to} approach ends outside the destination globe without a path gap`, () => {
    const route = {
      routeKind: 'kepler', orbit: createTransfer(from, to),
      solarOrigin: new THREE.Vector3(), arrivalOffset: new THREE.Vector3()
    };
    const sample = (t) => InterplanetaryJourney.prototype._samplePath.call(route, t, new THREE.Vector3());
    const center = sample(1);
    const approach = sample(0.995);
    const profile = PLANET_PROFILES[to];
    const visualScale = Math.max(1, 70 / sceneRadius(profile.radius));
    const captureRadius = sceneRadius(profile.radius + profile.entryAltitude) * visualScale;
    route.arrivalOffset.subVectors(approach, center).normalize().multiplyScalar(captureRadius);
    assert.ok(Math.abs(sample(1).distanceTo(center) - captureRadius) < 1e-6);
    assert.ok(sample(0.970001).distanceTo(sample(0.97)) < 1);
    assert.ok(sample(0.999).distanceTo(center) > captureRadius);
  });
}

for (const id of ['mars', 'earth', 'moon', 'jupiter']) {
  test(`continuous transfer scale preserves exact real angular size for ${id}`, () => {
    const profile = PLANET_PROFILES[id];
    const R = profile.radius;
    const entryAlt = profile.entryAltitude || 100000;

    // 1:1 local continuity at navDistance = 0
    const local = computeContinuousTransferBodyScale(R, entryAlt, 0);
    assert.equal(local.blend, 0);
    assert.ok(Math.abs(local.renderRadius - R) < 1e-6);
    assert.ok(Math.abs(local.renderDistance - (R + entryAlt)) < 1e-6);
    assert.ok(local.renderDistance > local.renderRadius);

    // Exact angular diameter across the entire distance range
    const distances = [0, 1e-6, 0.0001, 0.001, 0.01, 0.1, 0.5, 1, 2].map((f) => f * SCENE_AU);
    for (const d of distances) {
      const s = computeContinuousTransferBodyScale(R, entryAlt, d);
      assert.ok(s.renderDistance > s.renderRadius);
      assert.ok(s.blend >= 0 && s.blend <= 1);
      const angularRender = s.renderRadius / s.renderDistance;
      const angularReal = R / s.physicalDistance;
      assert.ok(Math.abs(angularRender / angularReal - 1) < 1e-12);
    }

    // Exact convergence to navigation frame in deep space
    const deep = computeContinuousTransferBodyScale(R, entryAlt, 2 * SCENE_AU);
    assert.equal(deep.blend, 1);
    assert.ok(Math.abs(deep.renderRadius - sceneRadius(R)) < 1e-9);
    assert.ok(Math.abs(deep.renderDistance - deep.physicalDistance * (SCENE_AU / AU)) < 1e-6);
  });
}
