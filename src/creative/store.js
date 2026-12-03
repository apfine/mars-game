import { BLOCK_BY_ID, PREFAB_BY_ID } from './palette.js';

export const CREATIVE_BUILD_KEY = 'dunes:creative-build:v1';
export const CREATIVE_BUILD_VERSION = 1;
export const MAX_BLOCKS = 20_000;
export const MAX_PREFABS = 1_000;

const PLANET_PATTERN = /^[a-z0-9_-]{1,32}$/;

function hasFiniteInput(value) {
  return value !== null && value !== '' && Number.isFinite(Number(value));
}

function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function integer(value, fallback = 0) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function safePlanetId(value) {
  const planetId = String(value || '').toLowerCase();
  return PLANET_PATTERN.test(planetId) ? planetId : null;
}

export function emptyPlanetBuild(planetId = 'mars') {
  return {
    planetId: safePlanetId(planetId) || 'mars',
    blocks: [],
    prefabs: []
  };
}

export function emptyStore() {
  return { version: CREATIVE_BUILD_VERSION, planets: {} };
}

export function normalizeBlock(raw) {
  if (!raw || !BLOCK_BY_ID[raw.type]) return null;
  if (!hasFiniteInput(raw.x) || !hasFiniteInput(raw.y) || !hasFiniteInput(raw.z)) return null;
  const x = integer(raw.x);
  const y = integer(raw.y);
  const z = integer(raw.z);
  if (Math.abs(x) > 1_000_000 || Math.abs(y) > 1_000_000 || Math.abs(z) > 1_000_000) return null;
  return { type: raw.type, x, y, z };
}

export function normalizePrefab(raw) {
  if (!raw || !PREFAB_BY_ID[raw.type]) return null;
  if (!hasFiniteInput(raw.x) || !hasFiniteInput(raw.y) || !hasFiniteInput(raw.z)) return null;
  const x = finiteNumber(raw.x);
  const y = finiteNumber(raw.y);
  const z = finiteNumber(raw.z);
  if (Math.abs(x) > 1_000_000 || Math.abs(y) > 1_000_000 || Math.abs(z) > 1_000_000) return null;
  return {
    type: raw.type,
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    z: Math.round(z * 100) / 100,
    rotation: ((integer(raw.rotation) % 4) + 4) % 4
  };
}

export function normalizePlanetBuild(raw, planetId) {
  const id = safePlanetId(planetId || raw?.planetId) || 'mars';
  const blocks = Array.isArray(raw?.blocks)
    ? raw.blocks.map(normalizeBlock).filter(Boolean).slice(0, MAX_BLOCKS)
    : [];
  const prefabs = Array.isArray(raw?.prefabs)
    ? raw.prefabs.map(normalizePrefab).filter(Boolean).slice(0, MAX_PREFABS)
    : [];

  // Two records can never share a block cell or a prefab anchor. Keep the
  // first one so corrupt/duplicated saves stay deterministic.
  const seenBlocks = new Set();
  const uniqueBlocks = [];
  for (const block of blocks) {
    const key = `${block.x},${block.y},${block.z}`;
    if (seenBlocks.has(key)) continue;
    seenBlocks.add(key);
    uniqueBlocks.push(block);
  }
  const seenPrefabs = new Set();
  const uniquePrefabs = [];
  for (const prefab of prefabs) {
    const key = `${prefab.type}:${prefab.x.toFixed(2)}:${prefab.y.toFixed(2)}:${prefab.z.toFixed(2)}`;
    if (seenPrefabs.has(key)) continue;
    seenPrefabs.add(key);
    uniquePrefabs.push(prefab);
  }

  return { planetId: id, blocks: uniqueBlocks, prefabs: uniquePrefabs };
}

export function normalizeStore(raw) {
  const store = emptyStore();
  if (!raw || typeof raw !== 'object' || raw.version !== CREATIVE_BUILD_VERSION) return store;
  const planets = raw.planets && typeof raw.planets === 'object' ? raw.planets : {};
  for (const [planetId, build] of Object.entries(planets)) {
    const id = safePlanetId(planetId);
    if (!id) continue;
    const normalized = normalizePlanetBuild(build, id);
    if (normalized.blocks.length || normalized.prefabs.length) store.planets[id] = normalized;
  }
  return store;
}

export function serializeStore(raw) {
  return JSON.stringify(normalizeStore(raw));
}

function defaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}

export class CreativeBuildRepository {
  constructor(storage) {
    this.storage = storage === undefined ? defaultStorage() : storage;
    this.store = emptyStore();
    this.loaded = false;
    this.warning = '';
  }

  load() {
    this.loaded = true;
    this.warning = '';
    if (!this.storage) return this.store;
    try {
      const text = this.storage.getItem(CREATIVE_BUILD_KEY);
      if (!text) return this.store;
      const parsed = JSON.parse(text);
      this.store = normalizeStore(parsed);
    } catch (_) {
      this.store = emptyStore();
      this.warning = 'Creative builds could not be read. A fresh local build library is active.';
    }
    return this.store;
  }

  readPlanet(planetId) {
    if (!this.loaded) this.load();
    const id = safePlanetId(planetId) || 'mars';
    return clone(normalizePlanetBuild(this.store.planets[id], id));
  }

  savePlanet(planetId, build) {
    if (!this.loaded) this.load();
    const id = safePlanetId(planetId) || 'mars';
    const normalized = normalizePlanetBuild(build, id);
    if (normalized.blocks.length || normalized.prefabs.length) this.store.planets[id] = normalized;
    else delete this.store.planets[id];
    this.write();
    return clone(normalized);
  }

  saveAll(builds) {
    const next = emptyStore();
    for (const [planetId, build] of Object.entries(builds || {})) {
      const id = safePlanetId(planetId);
      if (!id) continue;
      const normalized = normalizePlanetBuild(build, id);
      if (normalized.blocks.length || normalized.prefabs.length) next.planets[id] = normalized;
    }
    this.store = next;
    this.write();
    return clone(next);
  }

  write() {
    this.warning = '';
    if (!this.storage) return false;
    try {
      this.storage.setItem(CREATIVE_BUILD_KEY, JSON.stringify(this.store));
      return true;
    } catch (_) {
      this.warning = 'Creative builds are saved for this session only: local storage is unavailable.';
      return false;
    }
  }
}
