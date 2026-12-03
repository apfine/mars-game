import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_CATALOG, PREFAB_CATALOG, BUILD_CELL } from '../src/creative/palette.js';
import {
  blockCellOccupied, blockIntersectsPrefab, cellCenter, faceTargetCell,
  pointToCell, prefabsOverlap, snapPrefabPoint, terrainTargetCell
} from '../src/creative/grid.js';
import {
  CREATIVE_BUILD_KEY, CreativeBuildRepository, normalizePlanetBuild, normalizeStore,
  serializeStore
} from '../src/creative/store.js';
import { MODULES, SAVE_VERSION, WORLD_VERSION } from '../src/progression/content.js';

class MemoryStorage {
  constructor() { this.items = new Map(); }
  getItem(key) { return this.items.has(key) ? this.items.get(key) : null; }
  setItem(key, value) { this.items.set(key, String(value)); }
  removeItem(key) { this.items.delete(key); }
}

class BrokenStorage {
  getItem() { return null; }
  setItem() { throw new Error('quota'); }
}

test('creative palette has a full block page and the existing career modules as prefabs', () => {
  assert.equal(BLOCK_CATALOG.length, 9);
  assert.deepEqual(PREFAB_CATALOG.map(item => item.id), Object.keys(MODULES));
  assert.ok(BLOCK_CATALOG.every(item => item.id && item.name && item.css));
  assert.ok(PREFAB_CATALOG.every(item => item.size > 0 && item.height > 0));
});

test('grid helpers snap blocks, faces, terrain and prefab anchors', () => {
  assert.equal(BUILD_CELL, 4);
  assert.deepEqual(pointToCell({ x: 4, y: 0, z: -1 }), { x: 1, y: 0, z: -1 });
  assert.deepEqual(faceTargetCell({ x: 2, y: 4, z: 2 }, { x: 0, y: 1, z: 0 }), { x: 0, y: 1, z: 0 });
  assert.deepEqual(terrainTargetCell({ x: 9, z: 11 }, 7.2), { x: 2, y: 2, z: 2 });
  assert.deepEqual(cellCenter({ x: 0, y: 0, z: 0 }), { x: 2, y: 2, z: 2 });
  assert.deepEqual(snapPrefabPoint({ x: 6.2, z: -7.1 }), { x: 8, z: -8 });
});

test('occupancy checks prevent blocks from overlapping blocks and prefabs', () => {
  const blocks = [{ type: 'metal', x: 0, y: 0, z: 0 }];
  assert.equal(blockCellOccupied(blocks, { x: 0, y: 0, z: 0 }), true);
  assert.equal(blockCellOccupied(blocks, { x: 1, y: 0, z: 0 }), false);

  const prefab = { type: 'solar', x: 0, y: 0, z: 0 };
  assert.equal(blockIntersectsPrefab(prefab, { x: 0, y: 0, z: 0 }, 22, 10), true);
  assert.equal(blockIntersectsPrefab(prefab, { x: 10, y: 0, z: 0 }, 22, 10), false);

  assert.equal(prefabsOverlap({ x: 0, y: 0, z: 0 }, { x: 20, y: 0, z: 0 }, 22, 22), true);
  assert.equal(prefabsOverlap({ x: 0, y: 0, z: 0 }, { x: 23, y: 0, z: 0 }, 22, 22), false);
});

test('per-planet creative builds persist independently and read back as copies', () => {
  const storage = new MemoryStorage();
  const repository = new CreativeBuildRepository(storage);

  repository.savePlanet('mars', {
    planetId: 'mars',
    blocks: [{ type: 'regolith', x: 1, y: 2, z: 3 }],
    prefabs: [{ type: 'solar', x: 8, y: 4.25, z: 12, rotation: 3 }]
  });
  repository.savePlanet('earth', {
    planetId: 'earth',
    blocks: [{ type: 'glass', x: -2, y: 0, z: 7 }],
    prefabs: []
  });

  const mars = repository.readPlanet('mars');
  const earth = repository.readPlanet('earth');
  const moon = repository.readPlanet('moon');
  assert.equal(mars.blocks.length, 1);
  assert.equal(mars.prefabs[0].rotation, 3);
  assert.equal(earth.blocks[0].type, 'glass');
  assert.deepEqual(moon.blocks, []);

  mars.blocks.push({ type: 'metal', x: 0, y: 0, z: 0 });
  assert.equal(repository.readPlanet('mars').blocks.length, 1);

  const reloaded = new CreativeBuildRepository(storage);
  assert.equal(reloaded.readPlanet('mars').prefabs[0].type, 'solar');
  assert.equal(reloaded.readPlanet('earth').blocks[0].x, -2);
  assert.ok(storage.getItem(CREATIVE_BUILD_KEY).includes('"mars"'));
});

test('creative serialization rejects malformed records and de-duplicates cells', () => {
  const store = normalizeStore({
    version: 1,
    planets: {
      mars: {
        blocks: [
          { type: 'concrete', x: 1, y: 2, z: 3 },
          { type: 'concrete', x: 1, y: 2, z: 3 },
          { type: 'not-a-block', x: 4, y: 5, z: 6 },
          { type: 'metal', x: Number.NaN, y: 0, z: 0 },
          { type: 'metal', x: 2, y: 1, z: 0 }
        ],
        prefabs: [
          { type: 'habitat', x: 20, y: 1.2345, z: -20, rotation: 7 },
          { type: 'habitat', x: 20, y: 1.2345, z: -20, rotation: 7 },
          { type: 'ghost-module', x: 0, y: 0, z: 0, rotation: 0 }
        ]
      },
      'bad/planet': { blocks: [], prefabs: [] }
    }
  });

  assert.equal(store.planets.mars.blocks.length, 2);
  assert.equal(store.planets.mars.prefabs.length, 1);
  assert.equal(store.planets.mars.prefabs[0].rotation, 3);
  assert.equal(store.planets.mars.prefabs[0].y, 1.23);
  assert.equal(store.planets['bad/planet'], undefined);
  assert.equal(JSON.parse(serializeStore(store)).version, 1);
  assert.deepEqual(normalizePlanetBuild(null, 'moon'), { planetId: 'moon', blocks: [], prefabs: [] });
});

test('creative storage is separate from career progress and survives storage failure', () => {
  assert.ok(CREATIVE_BUILD_KEY.includes('creative-build'));
  assert.ok(!CREATIVE_BUILD_KEY.includes('career'));
  assert.equal(SAVE_VERSION, 1);
  assert.equal(WORLD_VERSION, 1);

  const repository = new CreativeBuildRepository(new BrokenStorage());
  repository.savePlanet('mars', {
    planetId: 'mars', blocks: [{ type: 'ice', x: 0, y: 0, z: 0 }], prefabs: []
  });
  assert.match(repository.warning, /session only/);
  assert.equal(repository.readPlanet('mars').blocks.length, 1);
});
