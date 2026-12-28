import * as THREE from 'three';
import { STARBASE_LAYOUT as L } from './starbaseLayout.js';

// ---------------------------------------------------------------------------
// Solid Collision System for Mars & Earth Starbases
// Prevents vehicles (Rover, Astronaut on foot, Rocket) from passing through:
// - Mechazilla Launch Tower
// - Orbital Launch Mount (OLM)
// - Booster Catch Tower
// - Ship Catch Tower
// - Starbase Factory / Mega Bay (solid walls)
// - Cryogenic Methane & LOX Storage Spheres & Tanks
// - Launch Control Pedestal
// - Conveyor Piers & Erector Trestle
// - Landed Vehicles & Tree Trunks
// ---------------------------------------------------------------------------

export class StarbaseObstacleSystem {
  constructor(padCoords = new THREE.Vector2(1400, 1150)) {
    this.padCoords = padCoords.clone();
    this.obstacles = [];
    this._initObstacles();
  }

  setPadCoords(coords) {
    this.padCoords.copy(coords);
    this._initObstacles();
  }

  _initObstacles() {
    const ox = this.padCoords.x;
    const oz = this.padCoords.y;
    this.obstacles = [
      // 1. Orbital Launch Mount (OLM) Table
      {
        type: 'cylinder',
        name: 'OLM_TABLE',
        material: 'metal',
        x: ox,
        z: oz,
        radius: 12.0,
        minY: -5,
        maxY: L.olmTop
      },

      // 2. Mechazilla Launch Tower (Main 145m tower)
      {
        type: 'box',
        name: 'LAUNCH_TOWER',
        material: 'metal',
        minX: ox + L.launchTower.x - 7.5,
        maxX: ox + L.launchTower.x + 7.5,
        minZ: oz + L.launchTower.z - 7.5,
        maxZ: oz + L.launchTower.z + 7.5,
        minY: -5,
        maxY: L.launchTower.height + 10.0
      },

      // 3. Super Heavy Booster Catch Tower
      {
        type: 'box',
        name: 'BOOSTER_TOWER',
        material: 'metal',
        minX: ox + L.boosterTower.x - 7.0,
        maxX: ox + L.boosterTower.x + 7.0,
        minZ: oz + L.boosterTower.z - 7.0,
        maxZ: oz + L.boosterTower.z + 7.0,
        minY: -5,
        maxY: L.boosterTower.height + 10.0
      },

      // 4. Starship Catch Tower
      {
        type: 'box',
        name: 'SHIP_TOWER',
        material: 'metal',
        minX: ox + L.shipTower.x - 7.0,
        maxX: ox + L.shipTower.x + 7.0,
        minZ: oz + L.shipTower.z - 7.0,
        maxZ: oz + L.shipTower.z + 7.0,
        minY: -5,
        maxY: L.shipTower.height + 10.0
      },

      // 5. Dual 155m Mega Bays: Production Bay (West) & Repair Bay (East)
      // Perimeter walls are solid colliders, while entrance doors remain open for walk-in access!
      // Mega Bay West Wall
      {
        type: 'box',
        name: 'MEGA_BAY_WEST_WALL',
        material: 'metal',
        minX: ox + L.factory.x - L.factory.width * 0.5 - 2.0,
        maxX: ox + L.factory.x - L.factory.width * 0.5 + 2.0,
        minZ: oz + L.factory.z - L.factory.depth * 0.5,
        maxZ: oz + L.factory.z + L.factory.depth * 0.5,
        minY: -5,
        maxY: L.factory.height + 2.0
      },
      // Mega Bay East Wall
      {
        type: 'box',
        name: 'MEGA_BAY_EAST_WALL',
        material: 'metal',
        minX: ox + L.factory.x + L.factory.width * 0.5 - 2.0,
        maxX: ox + L.factory.x + L.factory.width * 0.5 + 2.0,
        minZ: oz + L.factory.z - L.factory.depth * 0.5,
        maxZ: oz + L.factory.z + L.factory.depth * 0.5,
        minY: -5,
        maxY: L.factory.height + 2.0
      },
      // Mega Bay South Wall (Full solid rear wall)
      {
        type: 'box',
        name: 'MEGA_BAY_SOUTH_WALL',
        material: 'metal',
        minX: ox + L.factory.x - L.factory.width * 0.5,
        maxX: ox + L.factory.x + L.factory.width * 0.5,
        minZ: oz + L.factory.z + L.factory.depth * 0.5 - 2.0,
        maxZ: oz + L.factory.z + L.factory.depth * 0.5 + 2.0,
        minY: -5,
        maxY: L.factory.height + 2.0
      },
      // Mega Bay North Wall Left Section (flanking Production walk-in portal)
      {
        type: 'box',
        name: 'MEGA_BAY_NORTH_WALL_LEFT',
        material: 'metal',
        minX: ox + L.factory.x - L.factory.width * 0.5,
        maxX: ox + L.factory.productionX - 14.0,
        minZ: oz + L.factory.z - L.factory.depth * 0.5 - 2.0,
        maxZ: oz + L.factory.z - L.factory.depth * 0.5 + 2.0,
        minY: -5,
        maxY: L.factory.height + 2.0
      },
      // Mega Bay North Wall Center Section (between Production and Repair portals)
      {
        type: 'box',
        name: 'MEGA_BAY_NORTH_WALL_MID',
        material: 'metal',
        minX: ox + L.factory.productionX + 14.0,
        maxX: ox + L.factory.repairX - 14.0,
        minZ: oz + L.factory.z - L.factory.depth * 0.5 - 2.0,
        maxZ: oz + L.factory.z - L.factory.depth * 0.5 + 2.0,
        minY: -5,
        maxY: L.factory.height + 2.0
      },
      // Mega Bay North Wall Right Section (flanking Repair walk-in portal)
      {
        type: 'box',
        name: 'MEGA_BAY_NORTH_WALL_RIGHT',
        material: 'metal',
        minX: ox + L.factory.repairX + 14.0,
        maxX: ox + L.factory.x + L.factory.width * 0.5,
        minZ: oz + L.factory.z - L.factory.depth * 0.5 - 2.0,
        maxZ: oz + L.factory.z - L.factory.depth * 0.5 + 2.0,
        minY: -5,
        maxY: L.factory.height + 2.0
      },
      // Central dividing column between Production and Repair Bays
      {
        type: 'box',
        name: 'MEGA_BAY_DIVIDER',
        material: 'metal',
        minX: ox + L.factory.x - 2.0,
        maxX: ox + L.factory.x + 2.0,
        minZ: oz + L.factory.z - L.factory.depth * 0.5 + 18.0,
        maxZ: oz + L.factory.z + L.factory.depth * 0.5 - 18.0,
        minY: -5,
        maxY: L.factory.height + 2.0
      },

      // 6. Cryogenic Tank Farm (Methane & LOX vertical cylinders & vacuum spheres)
      {
        type: 'cylinder',
        name: 'CRYO_TANK_LOX_1',
        material: 'metal',
        x: ox - 58.0,
        z: oz - 110.0,
        radius: 9.0,
        minY: -5,
        maxY: 32.0
      },
      {
        type: 'cylinder',
        name: 'CRYO_TANK_LOX_2',
        material: 'metal',
        x: ox - 82.0,
        z: oz - 110.0,
        radius: 9.0,
        minY: -5,
        maxY: 32.0
      },
      {
        type: 'cylinder',
        name: 'CRYO_TANK_CH4_1',
        material: 'metal',
        x: ox - 58.0,
        z: oz - 138.0,
        radius: 9.0,
        minY: -5,
        maxY: 32.0
      },
      {
        type: 'cylinder',
        name: 'CRYO_TANK_CH4_2',
        material: 'metal',
        x: ox - 82.0,
        z: oz - 138.0,
        radius: 9.0,
        minY: -5,
        maxY: 32.0
      },
      {
        type: 'cylinder',
        name: 'CRYO_SPHERE_1',
        material: 'metal',
        x: ox - 112.0,
        z: oz - 124.0,
        radius: 11.5,
        minY: -5,
        maxY: 28.0
      },

      // 7. Physical Launch Control Pedestal
      {
        type: 'cylinder',
        name: 'LAUNCH_PEDESTAL',
        material: 'concrete',
        x: ox - 38.0,
        z: oz - 38.0,
        radius: 2.2,
        minY: -5,
        maxY: 6.0
      },

      // 8. Erector Base
      {
        type: 'cylinder',
        name: 'ERECTOR_BASE',
        material: 'metal',
        x: ox + L.erector.x,
        z: oz + L.erector.z,
        radius: 7.0,
        minY: -5,
        maxY: 22.0
      }
    ];

    // Conveyor support piers
    for (let i = 0; i < L.conveyor.path.length; i++) {
      const p = L.conveyor.path[i];
      this.obstacles.push({
        type: 'cylinder',
        name: `CONVEYOR_PIER_${i}`,
        material: 'metal',
        x: ox + p.x,
        z: oz + p.z,
        radius: 2.8,
        minY: -5,
        maxY: L.conveyor.beltY + 2.0
      });
    }
    // Match the TWO rendered halls, including their central alley, portal
    // lintels, foundations and roofs. The former single big box did not match art.
    this.obstacles = this.obstacles.filter(o => !o.name.startsWith('MEGA_BAY') && !o.name.startsWith('CONVEYOR_PIER'));
    const f = L.factory, front = f.z - f.depth / 2;
    const box = (name, x, z, w, d, minY, maxY) => this.obstacles.push({
      type: 'box', name, material: 'metal', minX: ox+x-w/2, maxX: ox+x+w/2,
      minZ: oz+z-d/2, maxZ: oz+z+d/2, minY, maxY
    });
    box('FACTORY_FOUNDATION', f.x, f.z, f.width+16, f.depth+16, 0, f.slabTop);
    for (const [i, offset] of f.bayOffsets.entries()) {
      const x = f.x + offset, w = f.bayWidth, door = f.doorWidth;
      for (const side of [-1, 1]) {
        box(`BAY_${i}_SIDE_${side}`, x+side*(w/2-0.8), f.z, 2.4, f.depth, 0, f.height);
        const flank = (w-door)/2;
        box(`BAY_${i}_FRONT_${side}`, x+side*(door/2+flank/2), front+0.8, flank, 2.2, 0, f.height);
      }
      box(`BAY_${i}_REAR`, x, f.z+f.depth/2-0.8, w, 1.6, 0, f.height);
      box(`BAY_${i}_HEADER`, x, front+0.8, door, 2.2, f.doorHeight, f.height);
      box(`BAY_${i}_ROOF`, x, f.z, w+2, f.depth+2, f.height, f.height+2.4);
      box(`GATE_${i ? 'ship' : 'booster'}`, x, front+0.8, door, 1.4, f.doorHeight, f.doorHeight*2);
    }
  }

  setGate(kind, open) {
    const gate = this.obstacles.find(o => o.name === `GATE_${kind}`);
    if (gate) { gate.minY = open * L.factory.doorHeight; gate.maxY = gate.minY + L.factory.doorHeight; }
  }

  supportHeight(x, z, groundY) {
    const f = L.factory;
    const localZ = z-this.padCoords.y, localX = x-this.padCoords.x;
    const edge = f.z-f.depth/2-8;
    if (localZ > edge-10 && localZ < edge &&
      f.bayOffsets.some(offset => Math.abs(localX-f.x-offset)<14)) {
      return groundY+(localZ-edge+10)/10*f.slabTop;
    }
    return Math.abs(x-this.padCoords.x-f.x) <= (f.width+16)/2 &&
      Math.abs(z-this.padCoords.y-f.z) <= (f.depth+16)/2 ? groundY+f.slabTop : groundY;
  }

  // Resolves a circle/sphere against all obstacles in XZ.
  // Returns { nx, nz, pen, hit: true } if collision was detected, or null.
  resolve(position, radius = 1.0, currentY = 0, bodyHeight = 0) {
    let hitAny = false;
    let totalNx = 0;
    let totalNz = 0;
    let maxPen = 0;
    let hitMaterial = 'metal';

    for (let iter = 0; iter < 3; iter++) {
      let iterHit = false;
      for (const obs of this.obstacles) {
        // Floors are resolved vertically by supportHeight, including their ramps.
        if (obs.name === 'FACTORY_FOUNDATION') continue;
        // Height check
        if (currentY !== undefined && (currentY + bodyHeight < obs.minY || currentY >= obs.maxY)) {
          continue;
        }

        if (obs.type === 'cylinder') {
          const dx = position.x - obs.x;
          const dz = position.z - obs.z;
          const distSq = dx * dx + dz * dz;
          const minSafeDist = obs.radius + radius;
          if (distSq < minSafeDist * minSafeDist) {
            const dist = Math.sqrt(distSq) || 0.001;
            const pen = minSafeDist - dist;
            const nx = distSq < 1e-10 ? 1 : dx / dist;
            const nz = dz / dist;
            position.x += nx * pen;
            position.z += nz * pen;
            totalNx += nx;
            totalNz += nz;
            maxPen = Math.max(maxPen, pen);
            hitAny = true;
            iterHit = true;
            hitMaterial = obs.material || 'metal';
          }
        } else if (obs.type === 'box') {
          // Nearest point on AABB
          const clampedX = THREE.MathUtils.clamp(position.x, obs.minX, obs.maxX);
          const clampedZ = THREE.MathUtils.clamp(position.z, obs.minZ, obs.maxZ);
          const dx = position.x - clampedX;
          const dz = position.z - clampedZ;
          const distSq = dx * dx + dz * dz;

          // Inside the box
          if (position.x >= obs.minX && position.x <= obs.maxX &&
              position.z >= obs.minZ && position.z <= obs.maxZ) {
            const toMinX = position.x - obs.minX;
            const toMaxX = obs.maxX - position.x;
            const toMinZ = position.z - obs.minZ;
            const toMaxZ = obs.maxZ - position.z;
            const minEdge = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);

            let nx = 0;
            let nz = 0;
            let pen = minEdge + radius;
            if (minEdge === toMinX) { nx = -1; position.x = obs.minX - radius; }
            else if (minEdge === toMaxX) { nx = 1; position.x = obs.maxX + radius; }
            else if (minEdge === toMinZ) { nz = -1; position.z = obs.minZ - radius; }
            else { nz = 1; position.z = obs.maxZ + radius; }

            totalNx += nx;
            totalNz += nz;
            maxPen = Math.max(maxPen, pen);
            hitAny = true;
            iterHit = true;
            hitMaterial = obs.material || 'metal';
          } else if (distSq < radius * radius) {
            // Outside but touching corner/edge
            const dist = Math.sqrt(distSq) || 0.001;
            const pen = radius - dist;
            const nx = dx / dist;
            const nz = dz / dist;
            position.x += nx * pen;
            position.z += nz * pen;
            totalNx += nx;
            totalNz += nz;
            maxPen = Math.max(maxPen, pen);
            hitAny = true;
            iterHit = true;
            hitMaterial = obs.material || 'metal';
          }
        }
      }
      if (!iterHit) break;
    }

    if (hitAny) {
      const len = Math.hypot(totalNx, totalNz) || 1.0;
      return {
        hit: true,
        material: hitMaterial,
        nx: totalNx / len,
        nz: totalNz / len,
        pen: maxPen
      };
    }
    return null;
  }

  resolveVertical(position, prevY, radius = 1.0, bodyHeight = 1.8) {
    let clamped = false;
    for (const obs of this.obstacles) {
      if (obs.type !== 'box') continue;
      if (position.x + radius < obs.minX || position.x - radius > obs.maxX ||
          position.z + radius < obs.minZ || position.z - radius > obs.maxZ) continue;
      if (prevY >= obs.maxY - 0.15 && position.y < obs.maxY) {
        position.y = obs.maxY;
        clamped = true;
      } else if (prevY + bodyHeight <= obs.minY + 0.15 && position.y + bodyHeight > obs.minY) {
        position.y = obs.minY - bodyHeight;
        clamped = true;
      }
    }
    return clamped;
  }
}
