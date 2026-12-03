// Headless Chrome smoke test for the creative sandbox. Run against `npm run dev`
// and Chrome with remote debugging on port 9333.
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const tabs = await (await fetch('http://localhost:9333/json')).json();
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let seq = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const promise = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) promise.reject(message.error);
    else promise.resolve(message.result);
  }
  if (message.method === 'Runtime.exceptionThrown') {
    errors.push(message.params.exceptionDetails.text + ': ' + message.params.exceptionDetails.exception?.description);
  }
  if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
    errors.push(message.params.entry.text);
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    errors.push(message.params.args.map(arg => arg.value || arg.description || '').join(' '));
  }
});
function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function key(code, keyValue, windowsVirtualKeyCode) {
  await call('Input.dispatchKeyEvent', {
    type: 'keyDown', code, key: keyValue, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode
  });
  await call('Input.dispatchKeyEvent', {
    type: 'keyUp', code, key: keyValue, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode
  });
  await delay(120);
}

await call('Runtime.enable');
await call('Log.enable');
await call('Page.enable');
await call('Runtime.discardConsoleEntries');
await call('Log.clear');
errors.length = 0;
await call('Page.navigate', { url: process.env.TEST_URL || 'http://localhost:3000' });

let ready = false;
for (let i = 0; i < 90; i++) {
  await delay(1000);
  ready = await evaluate('Boolean(window.__marsGame?.creativeBuild)').catch(() => false);
  if (ready) break;
}
assert.equal(ready, true, 'engine did not initialize');
await evaluate(`(() => {
  const b = window.__marsGame.creativeBuild;
  b.repository.saveAll({});
  b.loadPlanet(b.planetId);
})()`);
await evaluate(`document.getElementById('mars-loading-screen')?.click()`);
for (let i = 0; i < 20; i++) {
  await delay(250);
  if (await evaluate(`Boolean(document.querySelector('.creative-build-launcher'))`)) break;
}

assert.equal(await evaluate(`Boolean(document.querySelector('.creative-build-launcher'))`), true, 'build launcher missing');
assert.equal(await evaluate(`document.querySelector('.creative-build-launcher').textContent.includes('CREATIVE BUILD')`), true);
assert.equal(await evaluate(`window.__marsGame.creativeBuild.active`), false);

await key('KeyV', 'v', 86);
const entered = await evaluate(`(() => {
  const g = window.__marsGame, b = g.creativeBuild;
  return {
    active: b.active,
    bodyClass: document.body.classList.contains('creative-build-active'),
    controlMode: document.body.dataset.controlMode,
    slots: document.querySelectorAll('.creative-slot').length,
    pages: Array.from(document.querySelectorAll('.creative-pages button')).map(button => button.textContent.trim()),
    status: document.querySelector('.creative-status b')?.textContent,
    hudHidden: getComputedStyle(document.getElementById('hud-layer')).display === 'none',
    lookLocked: document.pointerLockElement === g.renderer.domElement
  };
})()`);
assert.deepEqual({
  active: entered.active,
  bodyClass: entered.bodyClass,
  controlMode: entered.controlMode,
  slots: entered.slots,
  hudHidden: entered.hudHidden
}, {
  active: true,
  bodyClass: true,
  controlMode: 'build',
  slots: 9,
  hudHidden: true
});
assert.ok(entered.pages.length === 2 && entered.pages[0].includes('BLOCKS'));

const placedBlock = await evaluate(`(() => {
  const g = window.__marsGame, b = g.creativeBuild;
  b.position.set(1400, g.getSurfaceHeight(1400, 1150) + 12, 1150);
  b.yaw = 0;
  b.pitch = -0.62;
  b.applyCamera();
  b.updateTarget();
  b.updateGhost();
  const before = {
    target: b.target?.cell || null,
    source: b.target?.source,
    valid: b.target?.valid,
    blocks: b.builds.blocks.length
  };
  b.place();
  b.updateTarget();
  const after = {
    blocks: b.builds.blocks.length,
    prefabs: b.builds.prefabs.length,
    picked: b.picked?.kind || null,
    ghostVisible: b.ghostBlock.visible,
    meshCount: [...b.blockMeshes.values()].reduce((sum, mesh) => sum + mesh.count, 0)
  };
  return { before, after };
})()`);
assert.equal(placedBlock.before.valid, true);
assert.equal(placedBlock.before.source, 'terrain');
assert.equal(placedBlock.after.blocks, 1);
assert.equal(placedBlock.after.meshCount, 1);
assert.equal(placedBlock.after.ghostVisible, true);

const removedBlock = await evaluate(`(() => {
  const b = window.__marsGame.creativeBuild;
  b.updateTarget();
  const picked = b.picked?.kind || null;
  const removed = b.removeAtCursor();
  return { picked, removed, blocks: b.builds.blocks.length };
})()`);
assert.equal(removedBlock.removed, true);
assert.equal(removedBlock.picked, 'block');
assert.equal(removedBlock.blocks, 0);

await evaluate(`window.__marsGame.creativeBuild.selectPage('prefabs')`);
const prefabState = await evaluate(`(() => {
  const g = window.__marsGame, b = g.creativeBuild;
  b.position.set(1410, g.getSurfaceHeight(1410, 1175) + 18, 1175);
  b.yaw = 0.35;
  b.pitch = -0.62;
  b.applyCamera();
  b.updateTarget();
  const target = b.target ? { kind: b.target.kind, anchor: b.target.anchor, valid: b.target.valid, source: b.target.source } : null;
  b.place();
  return {
    page: b.page,
    selected: b.selectedItem()?.id,
    target,
    prefabs: b.builds.prefabs.length,
    groups: b.prefabGroups.length,
    hotbarSelected: document.querySelector('.creative-slot.selected')?.textContent
  };
})()`);
assert.equal(prefabState.page, 'prefabs');
assert.equal(prefabState.selected, 'solar');
assert.equal(prefabState.target?.kind, 'prefab');
assert.equal(prefabState.target?.valid, true);
assert.equal(prefabState.prefabs, 1);
assert.equal(prefabState.groups, 1);

await evaluate(`window.__marsGame.creativeBuild.rotation = 1`);
const rotatedPrefab = await evaluate(`(() => {
  const g = window.__marsGame, b = g.creativeBuild;
  const rec = b.builds.prefabs[0];
  b.position.set(rec.x + 26, rec.y + 20, rec.z + 26);
  const dx = rec.x - b.position.x;
  const dz = rec.z - b.position.z;
  const dy = (rec.y + 6) - b.position.y;
  b.yaw = Math.atan2(-dx, -dz);
  b.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  b.applyCamera();
  b.updateTarget();
  const picked = b.picked?.kind || null;
  const removed = b.removeAtCursor();
  return { picked, removed, prefabs: b.builds.prefabs.length, groups: b.prefabGroups.length };
})()`);
assert.equal(rotatedPrefab.picked, 'prefab');
assert.equal(rotatedPrefab.removed, true);
assert.equal(rotatedPrefab.prefabs, 0);
assert.equal(rotatedPrefab.groups, 0);

await evaluate(`document.querySelectorAll('.creative-pages button')[0].click()`);
assert.equal(await evaluate(`window.__marsGame.creativeBuild.page`), 'blocks');
await evaluate(`window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }))`);
assert.equal(await evaluate(`window.__marsGame.creativeBuild.selectedIndex`), 1);
await key('Digit3', '3', 51);
assert.equal(await evaluate(`window.__marsGame.creativeBuild.selectedIndex`), 2);
await key('Tab', 'Tab', 9);
assert.equal(await evaluate(`window.__marsGame.creativeBuild.page`), 'prefabs');
await key('KeyR', 'r', 82);
assert.equal(await evaluate(`window.__marsGame.creativeBuild.rotation`), 2);

const persisted = await evaluate(`(() => {
  const g = window.__marsGame, b = g.creativeBuild;
  b.selectPage('blocks');
  b.selectSlot(0);
  b.position.set(1400, g.getSurfaceHeight(1400, 1150) + 12, 1150);
  b.yaw = 0;
  b.pitch = -0.62;
  b.applyCamera();
  b.updateTarget();
  b.place();
  b.persistNow();
  const raw = JSON.parse(localStorage.getItem('dunes:creative-build:v1'));
  return {
    blocks: b.builds.blocks.length,
    storedPlanets: Object.keys(raw.planets),
    storedBlocks: raw.planets.mars?.blocks.length || 0,
    separateKey: !localStorage.getItem('dunes:creative-build:v1').includes('SAVE_VERSION')
  };
})()`);
assert.equal(persisted.blocks, 1);
assert.deepEqual(persisted.storedPlanets, ['mars']);
assert.equal(persisted.storedBlocks, 1);

await key('KeyV', 'v', 86);
assert.equal(await evaluate(`window.__marsGame.creativeBuild.active`), false);
assert.equal(await evaluate(`document.body.classList.contains('creative-build-active')`), false);
assert.equal(await evaluate(`getComputedStyle(document.getElementById('hud-layer')).display !== 'none'`), true);
assert.equal(await evaluate(`window.__marsGame.creativeBuild.root.visible`), true);

await key('KeyV', 'v', 86);
assert.equal(await evaluate(`window.__marsGame.creativeBuild.active`), true);

await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
await delay(300);
const desktopBounds = await evaluate(`(() => {
  const rect = selector => {
    const r = document.querySelector(selector).getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  };
  return {
    hotbar: rect('.creative-hotbar'),
    bottom: rect('.creative-bottom'),
    exit: rect('.creative-exit'),
    top: rect('.creative-top'),
    viewport: { width: innerWidth, height: innerHeight }
  };
})()`);
for (const name of ['hotbar', 'bottom', 'exit', 'top']) {
  const box = desktopBounds[name];
  assert.ok(box.left >= -1 && box.right <= desktopBounds.viewport.width + 1, `${name} overflows horizontally`);
  assert.ok(box.top >= -1 && box.bottom <= desktopBounds.viewport.height + 1, `${name} overflows vertically`);
}
await writeFile('.creative-desktop.png', Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
await delay(300);
const mobileState = await evaluate(`(() => {
  const hotbar = document.querySelector('.creative-hotbar').getBoundingClientRect();
  const touch = getComputedStyle(document.querySelector('.creative-touch-actions')).display;
  return {
    hotbar: { left: hotbar.left, right: hotbar.right, width: hotbar.width },
    touch,
    viewport: { width: innerWidth, height: innerHeight },
    slots: document.querySelectorAll('.creative-slot').length
  };
})()`);
assert.ok(mobileState.hotbar.left >= -1 && mobileState.hotbar.right <= mobileState.viewport.width + 1);
assert.equal(mobileState.touch, 'flex');
assert.equal(mobileState.slots, 9);
await writeFile('.creative-mobile.png', Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

await call('Emulation.setTouchEmulationEnabled', { enabled: false });
await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await key('KeyV', 'v', 86);

await call('Page.reload');
ready = false;
for (let i = 0; i < 60; i++) {
  await delay(1000);
  ready = await evaluate('Boolean(window.__marsGame?.creativeBuild)').catch(() => false);
  if (ready) break;
}
assert.equal(ready, true, 'engine did not reload');
await evaluate(`document.getElementById('mars-loading-screen')?.click()`);
await delay(500);
const reloaded = await evaluate(`(() => {
  const b = window.__marsGame.creativeBuild;
  return {
    active: b.active,
    blocks: b.builds.blocks.length,
    prefabs: b.builds.prefabs.length,
    visible: b.root.visible,
    planet: b.planetId
  };
})()`);
assert.equal(reloaded.active, false);
assert.equal(reloaded.blocks, 1);
assert.equal(reloaded.prefabs, 0);
assert.equal(reloaded.visible, true);
assert.equal(reloaded.planet, 'mars');
await evaluate(`(() => {
  const b = window.__marsGame.creativeBuild;
  b.repository.saveAll({});
  b.loadPlanet(b.planetId);
})()`);

console.log('Creative sandbox smoke: enter/exit, place/remove blocks, place/remove prefabs, hotbar input, persistence, desktop/mobile layout: pass');
console.log('Console errors:', [...new Set(errors)].filter(Boolean));
ws.close();
if (errors.some(error => error.startsWith('Uncaught') || error.includes('creativeBuild') || error.includes('TypeError'))) {
  process.exitCode = 1;
}
