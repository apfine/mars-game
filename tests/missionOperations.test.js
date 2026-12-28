import test from 'node:test';
import assert from 'node:assert/strict';
import { MarsGameEngine } from '../src/game/engine.js';

test('orbital tanker docking conserves propellant and starts transfer afterward', () => {
  const events = [];
  const game = {
    missionPhysics: { phase: 'ORBIT', starshipFuel: 20, tankerActive: false, tankerStatus: '', opsMessage: '' },
    tankerOps: { active: false },
    getTransferFuelRequirement() { return 25; },
    journey: {
      tankerProgress: 0,
      startTankerRendezvous() { events.push('rendezvous'); },
      setTankerPhase(phase) { events.push(phase); },
      endTanker() { events.push('undock'); }
    },
    flightHud: { notifyTanker(phase) { events.push(phase); } },
    setTimeScale() {},
    startInterplanetaryTransfer(target) { events.push(`transfer:${target}`); }
  };
  MarsGameEngine.prototype.beginOrbitalRefuel.call(game, 'mars');
  const operation = game.tankerOps;
  for (let i = 0; i < 100 && game.tankerOps.active; i++) {
    MarsGameEngine.prototype.updateTankerOperations.call(game, .5);
  }
  assert.equal(game.missionPhysics.starshipFuel, 94);
  assert.equal(operation.transferredKg, 888000);
  assert.equal(operation.tankerRemainingKg, 312000);
  assert.ok(events.indexOf('soft-dock') < events.indexOf('docked'));
  assert.ok(events.indexOf('docked') < events.indexOf('transfer'));
  assert.ok(events.includes('transfer:mars'));
});

test('destination orbit tanker replenishes landing propellant without launching another transfer', () => {
  const events = [];
  const game = {
    missionPhysics: { phase: 'ORBIT', starshipFuel: 5, tankerActive: false, tankerStatus: '', opsMessage: '' },
    tankerOps: { active: false },
    getTransferFuelRequirement() { return 0; },
    journey: { startTankerRendezvous() {}, setTankerPhase() {}, endTanker() {} },
    setTimeScale() {},
    startInterplanetaryTransfer() { events.push('transfer'); }
  };
  MarsGameEngine.prototype.beginOrbitalRefuel.call(game, null);
  for (let i = 0; i < 100 && game.tankerOps.active; i++) {
    MarsGameEngine.prototype.updateTankerOperations.call(game, .5);
  }
  assert.equal(game.missionPhysics.starshipFuel, 94);
  assert.equal(game.tankerOps.active, false);
  assert.deepEqual(events, []);
});

test('orbital docking telemetry tracks approach range, manifold pressure, ullage, and cryo flow', () => {
  const game = {
    missionPhysics: { phase: 'ORBIT', starshipFuel: 20, tankerActive: false, tankerStatus: '', opsMessage: '', tankerTelemetry: null },
    tankerOps: { active: false },
    getTransferFuelRequirement() { return 25; },
    journey: { tankerProgress: 0, startTankerRendezvous() {}, setTankerPhase() {}, endTanker() {} },
    setTimeScale() {},
    startInterplanetaryTransfer() {}
  };
  MarsGameEngine.prototype.beginOrbitalRefuel.call(game, 'mars');
  const seenPhases = new Set();
  let sawUllage = false;
  let sawCryoFlow = false;
  let sawPressure = false;
  for (let i = 0; i < 100 && game.tankerOps.active; i++) {
    MarsGameEngine.prototype.updateTankerOperations.call(game, 0.25);
    const t = game.missionPhysics.tankerTelemetry;
    if (t) {
      seenPhases.add(t.phase);
      if (t.ullageActive) sawUllage = true;
      if (t.loxFlowTs > 0 && t.ch4FlowTs > 0) sawCryoFlow = true;
      if (t.manifoldBar >= 6.0) sawPressure = true;
    }
  }
  assert.ok(seenPhases.has('RENDEZVOUS'));
  assert.ok(seenPhases.has('SOFT CAPTURE'));
  assert.ok(seenPhases.has('HARD DOCK & LEAK CHECK'));
  assert.ok(seenPhases.has('CRYO TRANSFER'));
  assert.ok(seenPhases.has('UNDOCKING'));
  assert.equal(sawUllage, true);
  assert.equal(sawCryoFlow, true);
  assert.equal(sawPressure, true);
  assert.equal(game.missionPhysics.tankerTelemetry, null);
});
