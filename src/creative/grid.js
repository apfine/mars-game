import { BUILD_CELL } from './palette.js';

const EPSILON = 1e-6;

export function cellKey(cell) {
  return `${cell.x},${cell.y},${cell.z}`;
}

export function cellCenter(cell, cellSize = BUILD_CELL) {
  return {
    x: cell.x * cellSize + cellSize / 2,
    y: cell.y * cellSize + cellSize / 2,
    z: cell.z * cellSize + cellSize / 2
  };
}

export function pointToCell(point, cellSize = BUILD_CELL) {
  return {
    x: Math.floor(point.x / cellSize + EPSILON),
    y: Math.floor(point.y / cellSize + EPSILON),
    z: Math.floor(point.z / cellSize + EPSILON)
  };
}

export function faceTargetCell(point, normal, cellSize = BUILD_CELL) {
  return pointToCell({
    x: point.x + normal.x * cellSize * 0.5,
    y: point.y + normal.y * cellSize * 0.5,
    z: point.z + normal.z * cellSize * 0.5
  }, cellSize);
}

export function terrainTargetCell(point, groundHeight, cellSize = BUILD_CELL) {
  return {
    x: Math.floor(point.x / cellSize + EPSILON),
    y: Math.max(0, Math.round(groundHeight / cellSize)),
    z: Math.floor(point.z / cellSize + EPSILON)
  };
}

export function snapPrefabPoint(point, cellSize = BUILD_CELL) {
  return {
    x: Math.round(point.x / cellSize) * cellSize,
    z: Math.round(point.z / cellSize) * cellSize
  };
}

export function blockCellOccupied(blocks, cell) {
  return blocks.some(block => block.x === cell.x && block.y === cell.y && block.z === cell.z);
}

export function blockIntersectsPrefab(prefab, cell, footprint = 22, height = 12, cellSize = BUILD_CELL) {
  const center = cellCenter(cell, cellSize);
  const half = footprint / 2 + cellSize / 2;
  if (Math.abs(center.x - prefab.x) > half || Math.abs(center.z - prefab.z) > half) return false;
  return center.y + cellSize / 2 > prefab.y - 0.25 && center.y - cellSize / 2 < prefab.y + height;
}

export function prefabsOverlap(a, b, sizeA = 22, sizeB = 22) {
  return Math.abs(a.x - b.x) < (sizeA + sizeB) / 2
    && Math.abs(a.z - b.z) < (sizeA + sizeB) / 2
    && Math.abs(a.y - b.y) < Math.max(8, Math.min(sizeA, sizeB));
}

export function prefabContainsBlock(prefab, block, footprint = 22, height = 12, cellSize = BUILD_CELL) {
  return blockIntersectsPrefab(prefab, block, footprint, height, cellSize);
}
