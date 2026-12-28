import * as THREE from 'three';

// Shared procedural PBR detail maps and optical hardware. Everything here is
// generated once and cached, so the realistic materials cost no external assets
// and no per-frame work. Node tests run without a DOM, so texture creation is
// skipped there while the material/geometry APIs still work.
const HAS_DOM = typeof document !== 'undefined';
const cache = new Map();

function cached(key, factory) {
  if (!cache.has(key)) cache.set(key, factory());
  return cache.get(key);
}

function makeCanvas(w, h) {
  if (!HAS_DOM) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function texFrom(canvas, { srgb = false, repeat = [1, 1], anisotropy = 4 } = {}) {
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  return tex;
}

function hash(x, y) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Height field -> tangent-space normal map. Keeping this tiny and deterministic
// avoids the large normal textures that procedural height maps usually need.
function normalFromHeight(heightAt, size = 256, strength = 2.4) {
  const canvas = makeCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const h = (x, y) => heightAt((x + size) % size, (y + size) % size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function grayCanvas(size, valueAt) {
  const canvas = makeCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = Math.max(0, Math.min(255, Math.round(valueAt(x, y) * 255)));
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// Woven Nomex-like EVA fabric: fine over-under weave, dust speckle and stitch rows.
export function getSuitMaps() {
  return cached('suit', () => {
    const size = 256;
    const canvas = makeCanvas(size, size);
    let map = null;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#e9ecee';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < size; i += 4) {
        ctx.fillStyle = 'rgba(115,124,132,0.10)';
        ctx.fillRect(i, 0, 1, size);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(0, i, size, 1);
      }
      for (let i = 0; i < 900; i++) {
        const x = hash(i, 11) * size;
        const y = hash(i, 29) * size;
        const a = 0.02 + hash(i, 71) * 0.05;
        ctx.fillStyle = hash(i, 5) > 0.5 ? `rgba(120,96,74,${a})` : `rgba(255,255,255,${a})`;
        ctx.fillRect(x, y, 1 + hash(i, 3) * 3, 1 + hash(i, 7) * 2);
      }
      ctx.strokeStyle = 'rgba(120,126,132,0.42)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;
      for (const y of [42, 214]) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
      }
      ctx.setLineDash([]);
      map = texFrom(canvas, { srgb: true, repeat: [2, 2] });
    }
    const height = (x, y) => {
      const weave = Math.sin(x * 1.5708) * Math.sin(y * 1.5708) * 0.09;
      const stitch = (Math.abs(y - 42) < 1.5 || Math.abs(y - 214) < 1.5) ? 0.18 : 0;
      return 0.5 + weave + stitch + (hash(x, y) - 0.5) * 0.05;
    };
    return {
      map,
      normalMap: texFrom(normalFromHeight(height, size, 1.8), { repeat: [2, 2] }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.72 + (hash(x, y) - 0.5) * 0.16), { repeat: [2, 2] })
    };
  });
}

// Painted rover/car panelling: seams, rivets and a fine dust film.
export function getPanelMaps() {
  return cached('panels', () => {
    const size = 256;
    const seam = (x, y) => {
      const sx = Math.min(x % 64, 64 - (x % 64));
      const sy = Math.min(y % 85, 85 - (y % 85));
      const rivet = Math.min(
        Math.hypot((x % 64) - 6, (y % 85) - 6),
        Math.hypot((x % 64) - 58, (y % 85) - 6),
        Math.hypot((x % 64) - 6, (y % 85) - 79),
        Math.hypot((x % 64) - 58, (y % 85) - 79)
      );
      let h = 0.5 + (sx < 1.5 || sy < 1.5 ? -0.22 : 0);
      if (rivet < 3.2) h += 0.2 * (1 - rivet / 3.2);
      return h + (hash(x, y) - 0.5) * 0.035;
    };
    return {
      normalMap: texFrom(normalFromHeight(seam, size, 2.1)),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.28 + hash(x, y) * 0.18 + (y / size) * 0.14))
    };
  });
}

// Carbon twill for splitters, diffusers and wheel barrels.
export function getCarbonMaps() {
  return cached('carbon', () => {
    const size = 128;
    const weave = (x, y) => {
      const cell = 8;
      const over = ((Math.floor(x / cell) + Math.floor(y / cell)) & 1) === 0;
      const u = (x % cell) / cell;
      const v = (y % cell) / cell;
      return (over ? Math.sin(u * Math.PI) : Math.sin(v * Math.PI)) * 0.24 + 0.38;
    };
    const canvas = makeCanvas(size, size);
    let map = null;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const v = Math.round((weave(x, y) * 0.32 + 0.08) * 255);
          const i = (y * size + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      map = texFrom(canvas, { srgb: true });
    }
    return {
      map,
      normalMap: texFrom(normalFromHeight(weave, size, 3.1)),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.32 + weave(x, y) * 0.3))
    };
  });
}

// Machined tread blocks and rim grooves. Used by rover wheels and supercar tyres.
export function getTireMaps() {
  return cached('tire', () => {
    const size = 256;
    const tread = (x, y) => {
      const block = (x % 40) < 27 && (y % 64) < 44 ? 0.72 : 0.28;
      const sipe = ((x + y * 0.35) % 40) < 3 ? -0.18 : 0;
      const rim = Math.min(x % 128, 128 - (x % 128)) < 6 ? -0.14 : 0;
      return block + sipe + rim + (hash(x, y) - 0.5) * 0.04;
    };
    return {
      normalMap: texFrom(normalFromHeight(tread, size, 2.7)),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.62 + (hash(x, y) - 0.5) * 0.16))
    };
  });
}

export function getShadowTexture() {
  return cached('shadow', () => {
    const canvas = makeCanvas(128, 128);
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 3, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.92)');
    grad.addColorStop(0.48, 'rgba(0,0,0,0.52)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  });
}

export function getOpticalMaterials() {
  return cached('optics', () => ({
    housing: new THREE.MeshStandardMaterial({ color: 0x171b20, roughness: 0.42, metalness: 0.82 }),
    barrel: new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.3, metalness: 0.94, envMapIntensity: 1.4 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0a0c0f, roughness: 0.86, metalness: 0.05 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x07121e,
      roughness: 0.02,
      metalness: 0.18,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      iridescence: 0.9,
      iridescenceIOR: 1.45,
      envMapIntensity: 2.0
    }),
    aperture: new THREE.MeshStandardMaterial({ color: 0x040608, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }),
    led: new THREE.MeshBasicMaterial({ color: 0xff5a3c })
  }));
}

// A self-contained camera/lens assembly facing local +Z. Reused on the rover
// mast, Hazcams, helmet side-cams and the supercar sensor pod.
export function makeOpticalUnit({ radius = 0.07, scale = 1, cable = false } = {}) {
  const m = getOpticalMaterials();
  const unit = new THREE.Group();
  unit.scale.setScalar(scale);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(radius * 3.1, radius * 3.1, radius * 0.7), m.housing);
  plate.position.z = -radius * 0.75;
  unit.add(plate);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.24, radius * 1.34, radius * 2.2, 18, 1, true),
    m.barrel
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = radius * 0.2;
  unit.add(barrel);

  const hood = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.5, radius * 1.14, radius * 1.75, 20, 1, true),
    m.rubber
  );
  hood.rotation.x = Math.PI / 2;
  hood.position.z = radius * 1.6;
  unit.add(hood);

  const focusRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.3, radius * 0.13, 6, 20), m.rubber);
  focusRing.position.z = radius * 0.32;
  unit.add(focusRing);

  const retainer = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.05, radius * 0.09, 6, 20), m.barrel);
  retainer.position.z = radius * 2.4;
  unit.add(retainer);

  const glass = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.98, 22), m.glass);
  glass.position.z = radius * 2.36;
  unit.add(glass);

  // Six aperture blades behind the front element give the lens real depth.
  for (let i = 0; i < 6; i++) {
    const blade = new THREE.Mesh(new THREE.PlaneGeometry(radius * 1.05, radius * 0.3), m.aperture);
    const a = (i / 6) * Math.PI * 2;
    blade.position.set(Math.cos(a) * radius * 0.72, Math.sin(a) * radius * 0.72, radius * 1.98);
    blade.rotation.z = a + Math.PI / 2;
    unit.add(blade);
  }

  const boltGeo = new THREE.SphereGeometry(radius * 0.075, 5, 4);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bolt = new THREE.Mesh(boltGeo, m.barrel);
    bolt.position.set(Math.cos(a) * radius * 1.35, Math.sin(a) * radius * 1.35, radius * 0.36);
    unit.add(bolt);
  }

  const status = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.1, 6, 5), m.led);
  status.position.set(radius * 1.5, -radius * 1.5, -radius * 0.4);
  unit.add(status);

  if (cable) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -radius, -radius * 0.7),
      new THREE.Vector3(radius * 1.8, -radius * 2.4, -radius * 0.9),
      new THREE.Vector3(radius * 3.4, -radius * 3.2, -radius * 1.6)
    ]);
    unit.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, radius * 0.07, 4, false), m.rubber));
  }

  unit.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return unit;
}

// Soft contact shadow quad for cars parked on terrain that has no real shadows.
export function makeContactShadow(width, depth, opacity = 0.6) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: getShadowTexture(),
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6
    })
  );
  mesh.renderOrder = 3;
  return mesh;
}

// ===========================================================================
// Procedural PBR Surface & Automotive Texture Library
// All generators are cached and DOM-safe so Node unit tests run without canvas.
// ===========================================================================

function fbm2D(x, y, octaves = 3) {
  let v = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    const ix = Math.floor(x * f);
    const iy = Math.floor(y * f);
    const fx = x * f - ix;
    const fy = y * f - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const h00 = hash(ix, iy);
    const h10 = hash(ix + 1, iy);
    const h01 = hash(ix, iy + 1);
    const h11 = hash(ix + 1, iy + 1);
    const nx0 = h00 + (h10 - h00) * ux;
    const nx1 = h01 + (h11 - h01) * ux;
    v += (nx0 + (nx1 - nx0) * uy) * a;
    f *= 2;
    a *= 0.5;
  }
  return v;
}

function rgbCanvas(size, pixelFn) {
  const canvas = makeCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixelFn(x, y, size);
      const i = (y * size + x) * 4;
      d[i] = Math.max(0, Math.min(255, Math.round(r)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// 1. Weathered Concrete: expansion joints, aggregate grain, subtle weathering stains.
export function getConcreteMaps(repeat = [16, 16]) {
  return cached(`concrete_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const height = (x, y) => {
      const jx = Math.min(x % 128, 128 - (x % 128));
      const jy = Math.min(y % 128, 128 - (y % 128));
      const joint = (jx < 2 || jy < 2) ? -0.26 : 0;
      const stain = (fbm2D(x * 0.04, y * 0.04, 3) - 0.5) * 0.22;
      const agg = (hash(x, y) - 0.5) * 0.14;
      return 0.52 + joint + stain + agg;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const jx = Math.min(x % 128, 128 - (x % 128));
      const jy = Math.min(y % 128, 128 - (y % 128));
      const joint = (jx < 2 || jy < 2) ? 0.58 : 1.0;
      const mottle = 0.86 + fbm2D(x * 0.03, y * 0.03, 3) * 0.28;
      const grit = (hash(x, y) - 0.5) * 20;
      const base = (158 * mottle + grit) * joint;
      return [base + 4, base + 2, base - 4];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat }),
      normalMap: texFrom(normalFromHeight(height, size, 2.6), { repeat }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.78 + (fbm2D(x * 0.05, y * 0.05, 2) - 0.5) * 0.18 + (hash(x, y) - 0.5) * 0.08), { repeat })
    };
  });
}

// 2. Coarse Asphalt Road: dark mineral aggregate, subtle tire-lane polish.
export function getAsphaltMaps(repeat = [2, 12]) {
  return cached(`asphalt_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const laneWear = (x) => {
      const u = x / size;
      return Math.exp(-Math.pow((u - 0.3) / 0.12, 2)) + Math.exp(-Math.pow((u - 0.7) / 0.12, 2));
    };
    const height = (x, y) => {
      const wear = laneWear(x) * 0.08;
      const agg = (hash(x, y) - 0.5) * 0.26 + (fbm2D(x * 0.08, y * 0.08, 2) - 0.5) * 0.15;
      return 0.5 - wear + agg;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const wear = laneWear(x) * 14;
      const stone = hash(x, y) > 0.88 ? 22 : (hash(x, y) - 0.5) * 18;
      const mottle = (fbm2D(x * 0.04, y * 0.04, 2) - 0.5) * 14;
      const v = 50 + wear + stone + mottle;
      return [v, v + 1, v + 3];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat }),
      normalMap: texFrom(normalFromHeight(height, size, 3.0), { repeat }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.88 - laneWear(x) * 0.18 + (hash(x, y) - 0.5) * 0.08), { repeat })
    };
  });
}

// 3. Coastal Sand: warm mineral sand with gentle wind/wave ripples.
export function getSandMaps(repeat = [24, 24]) {
  return cached(`sand_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const height = (x, y) => {
      const warp = fbm2D(x * 0.03, y * 0.03, 2) * 8.0;
      const ripple = Math.sin((x * 0.19 + y * 0.05) + warp) * 0.16;
      const grit = (hash(x, y) - 0.5) * 0.1;
      return 0.5 + ripple + grit;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const h = height(x, y);
      const grain = (hash(x, y) - 0.5) * 16;
      const base = 186 + (h - 0.5) * 28 + grain;
      return [base + 14, base - 4, base - 42];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat }),
      normalMap: texFrom(normalFromHeight(height, size, 2.2), { repeat }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.84 + (hash(x, y) - 0.5) * 0.14), { repeat })
    };
  });
}

// 4. Grass / Soil Micro-Relief for Earth meadows, hills, and woodland.
export function getGrassSoilMaps(repeat = [18, 18]) {
  return cached(`grass_soil_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const height = (x, y) => {
      const clumps = fbm2D(x * 0.07, y * 0.07, 3) * 0.35;
      const blades = (hash(x, y) - 0.5) * 0.25;
      return 0.4 + clumps + blades;
    };
    return {
      normalMap: texFrom(normalFromHeight(height, size, 2.8), { repeat }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.82 + (fbm2D(x * 0.06, y * 0.06, 2) - 0.5) * 0.2), { repeat })
    };
  });
}

// 5. Tree Bark: vertical organic ridges and furrows.
export function getBarkMaps(repeat = [2, 4]) {
  return cached(`bark_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const height = (x, y) => {
      const ridge = Math.sin(x * 0.22 + fbm2D(x * 0.05, y * 0.03, 2) * 3.8) * 0.26;
      const fiber = fbm2D(x * 0.18, y * 0.04, 3) * 0.24;
      return 0.5 + ridge + fiber + (hash(x, y) - 0.5) * 0.08;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const h = height(x, y);
      const v = 90 + (h - 0.5) * 90 + (hash(x, y) - 0.5) * 14;
      return [v * 1.15, v * 0.92, v * 0.72];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat }),
      normalMap: texFrom(normalFromHeight(height, size, 3.2), { repeat }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.9 + (hash(x, y) - 0.5) * 0.09), { repeat })
    };
  });
}

// 6. Foliage: organic dappled leaf clusters (neutral bright multiply map so tree tint stays intact).
export function getFoliageMaps(repeat = [2, 2]) {
  return cached(`foliage_${repeat[0]}_${repeat[1]}`, () => {
    const size = 128;
    const canvas = makeCanvas(size, size);
    let map = null;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#c8cfc2';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 420; i++) {
        const lx = hash(i, 3) * size;
        const ly = hash(i, 17) * size;
        const rx = 3 + hash(i, 29) * 6;
        const ry = 2 + hash(i, 41) * 4;
        const bright = 140 + Math.round(hash(i, 53) * 105);
        ctx.fillStyle = `rgb(${Math.round(bright * 0.94)},${bright},${Math.round(bright * 0.88)})`;
        ctx.beginPath();
        ctx.ellipse(lx, ly, rx, ry, hash(i, 7) * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      map = texFrom(canvas, { srgb: true, repeat });
    }
    return {
      map,
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.74 + (fbm2D(x * 0.12, y * 0.12, 2) - 0.5) * 0.2), { repeat })
    };
  });
}

// 7. Lunar Regolith: dusty basaltic powder with subtle micro-craters.
export function getRegolithMaps(repeat = [64, 64]) {
  return cached(`regolith_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const craters = [];
    for (let i = 0; i < 28; i++) {
      craters.push({
        cx: hash(i, 13) * size,
        cy: hash(i, 37) * size,
        r: 4 + hash(i, 71) * 16
      });
    }
    const height = (x, y) => {
      let h = 0.5 + (fbm2D(x * 0.05, y * 0.05, 3) - 0.5) * 0.22 + (hash(x, y) - 0.5) * 0.14;
      for (const c of craters) {
        const dx = Math.min(Math.abs(x - c.cx), size - Math.abs(x - c.cx));
        const dy = Math.min(Math.abs(y - c.cy), size - Math.abs(y - c.cy));
        const d = Math.hypot(dx, dy) / c.r;
        if (d < 1.35) {
          h -= Math.exp(-d * d * 3.8) * 0.24;
          h += Math.exp(-Math.pow((d - 1.0) / 0.18, 2)) * 0.09;
        }
      }
      return h;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const h = height(x, y);
      const v = 178 + (h - 0.5) * 76 + (hash(x, y) - 0.5) * 18;
      return [v, v, v * 0.97];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat }),
      normalMap: texFrom(normalFromHeight(height, size, 2.8), { repeat }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.94 + (hash(x, y) - 0.5) * 0.06), { repeat })
    };
  });
}

// 8. Fractured Rock: basalt/sandstone strata and chipping for Mars boulders.
export function getRockMaps(repeat = [2, 2]) {
  return cached(`rock_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const height = (x, y) => {
      const strata = Math.sin(y * 0.11 + fbm2D(x * 0.04, y * 0.04, 2) * 3.2) * 0.16;
      const chip = (fbm2D(x * 0.08, y * 0.08, 3) - 0.5) * 0.36;
      return 0.5 + strata + chip + (hash(x, y) - 0.5) * 0.1;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const h = height(x, y);
      const base = 170 + (h - 0.5) * 90 + (hash(x, y) - 0.5) * 16;
      return [base + 12, base - 4, base - 16];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat }),
      normalMap: texFrom(normalFromHeight(height, size, 3.0), { repeat }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.88 + (fbm2D(x * 0.06, y * 0.06, 2) - 0.5) * 0.16), { repeat })
    };
  });
}

// 9. Industrial Structural Steel: weld ribs, corrugated plating, brushed grain.
export function getIndustrialMetalMaps(repeat = [4, 4]) {
  return cached(`industrial_metal_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const height = (x, y) => {
      const rib = Math.sin(x * 0.1963) * 0.08;
      const seam = (y % 64 < 2) ? -0.18 : 0;
      const brush = (hash(x, Math.floor(y / 6)) - 0.5) * 0.05;
      return 0.5 + rib + seam + brush;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const seam = (y % 64 < 2) ? 0.72 : 1.0;
      const rib = 1.0 + Math.sin(x * 0.1963) * 0.07;
      const brush = (hash(x, Math.floor(y / 6)) - 0.5) * 12;
      const v = (142 * rib + brush) * seam;
      return [v, v + 3, v + 7];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat }),
      normalMap: texFrom(normalFromHeight(height, size, 2.4), { repeat }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.42 + (fbm2D(x * 0.05, y * 0.05, 2) - 0.5) * 0.22), { repeat })
    };
  });
}

// 10. Architectural Skyscraper Curtain-Wall Facade (daylight glass + concrete mullions).
export function getFacadeMaps(cols = 2, rows = 4) {
  return cached(`facade_${cols}_${rows}`, () => {
    const w = 64 * cols;
    const h = 64 * rows;
    const colorCanvas = makeCanvas(w, h);
    const heightCanvas = makeCanvas(w, h);
    const roughCanvas = makeCanvas(w, h);
    if (!colorCanvas || !heightCanvas || !roughCanvas) {
      return { map: null, normalMap: null, roughnessMap: null };
    }
    const cg = colorCanvas.getContext('2d');
    const hg = heightCanvas.getContext('2d');
    const rg = roughCanvas.getContext('2d');

    cg.fillStyle = '#8b949e';
    cg.fillRect(0, 0, w, h);
    hg.fillStyle = '#b0b0b0';
    hg.fillRect(0, 0, w, h);
    rg.fillStyle = '#cfcfcf';
    rg.fillRect(0, 0, w, h);

    for (let y = 0; y < rows * 8; y++) {
      for (let x = 0; x < cols * 8; x++) {
        const shade = Math.round(62 + hash(x + cols * 7, y + rows * 13) * 44);
        cg.fillStyle = `rgb(${shade},${shade + 16},${shade + 32})`;
        cg.fillRect(x * 8 + 1.5, y * 8 + 2, 5, 4.5);
        hg.fillStyle = '#555555';
        hg.fillRect(x * 8 + 1.5, y * 8 + 2, 5, 4.5);
        rg.fillStyle = '#242424';
        rg.fillRect(x * 8 + 1.5, y * 8 + 2, 5, 4.5);
      }
    }
    // Convert height canvas directly to tangent-space normal map.
    const src = hg.getImageData(0, 0, w, h).data;
    const nCanvas = makeCanvas(w, h);
    const nCtx = nCanvas.getContext('2d');
    const nImg = nCtx.createImageData(w, h);
    const samp = (px, py) => src[(((py + h) % h) * w + ((px + w) % w)) * 4] / 255;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (samp(x + 1, y) - samp(x - 1, y)) * 2.2;
        const dy = (samp(x, y + 1) - samp(x, y - 1)) * 2.2;
        const len = Math.hypot(dx, dy, 1);
        const i = (y * w + x) * 4;
        nImg.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
        nImg.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
        nImg.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
        nImg.data[i + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat: [1, 1], anisotropy: 8 }),
      normalMap: texFrom(nCanvas, { repeat: [1, 1], anisotropy: 8 }),
      roughnessMap: texFrom(roughCanvas, { repeat: [1, 1], anisotropy: 8 })
    };
  });
}

// 11. Automotive Metallic-Flake Clearcoat Paint (clean shutlines, livery stripe, NO rivets).
export function getCarPaintMaps(paintHex, accentHex = 0xffffff, liveryIndex = 0) {
  return cached(`carpaint_${paintHex}_${accentHex}_${liveryIndex}`, () => {
    const size = 256;
    const base = new THREE.Color(paintHex);
    const accent = new THREE.Color(accentHex);
    const br = Math.round(base.r * 255);
    const bg = Math.round(base.g * 255);
    const bb = Math.round(base.b * 255);
    const ar = Math.round(accent.r * 255);
    const ag = Math.round(accent.g * 255);
    const ab = Math.round(accent.b * 255);

    const canvas = makeCanvas(size, size);
    let map = null;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = `rgb(${br},${bg},${bb})`;
      ctx.fillRect(0, 0, size, size);

      // Subtle metallic flake micro-sparkle
      for (let i = 0; i < 3200; i++) {
        const x = hash(i, 19) * size;
        const y = hash(i, 43) * size;
        const bright = hash(i, 7) > 0.5 ? 255 : 0;
        const a = 0.03 + hash(i, 61) * 0.045;
        ctx.fillStyle = `rgba(${bright},${bright},${bright},${a})`;
        ctx.fillRect(x, y, 1, 1);
      }

      // Model-specific subtle racing stripe / carbon accent livery
      if (liveryIndex === 0) {
        ctx.fillStyle = `rgba(${ar},${ag},${ab},0.22)`;
        ctx.fillRect(size * 0.45, 0, size * 0.1, size);
      } else if (liveryIndex === 1) {
        ctx.fillStyle = `rgba(${ar},${ag},${ab},0.28)`;
        ctx.fillRect(size * 0.41, 0, size * 0.055, size);
        ctx.fillRect(size * 0.535, 0, size * 0.055, size);
      } else {
        ctx.fillStyle = 'rgba(20,24,30,0.22)';
        ctx.fillRect(size * 0.46, 0, size * 0.08, size);
        ctx.fillStyle = `rgba(${ar},${ag},${ab},0.35)`;
        ctx.fillRect(size * 0.45, 0, size * 0.012, size);
        ctx.fillRect(size * 0.538, 0, size * 0.012, size);
      }

      // Clean automotive door/hood/trunk panel shutlines (no rivets!)
      ctx.strokeStyle = 'rgba(10,12,16,0.34)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, 64); ctx.lineTo(size, 64);
      ctx.moveTo(0, 192); ctx.lineTo(size, 192);
      ctx.moveTo(128, 0); ctx.lineTo(128, size);
      ctx.stroke();

      // Very light lower-body road dust gradient
      const dust = ctx.createLinearGradient(0, size * 0.72, 0, size);
      dust.addColorStop(0, 'rgba(120,108,92,0)');
      dust.addColorStop(1, 'rgba(120,108,92,0.12)');
      ctx.fillStyle = dust;
      ctx.fillRect(0, size * 0.72, size, size * 0.28);

      map = texFrom(canvas, { srgb: true, repeat: [1, 1], anisotropy: 8 });
    }

    const height = (x, y) => {
      const shut = (Math.abs(y - 64) < 1.2 || Math.abs(y - 192) < 1.2 || Math.abs(x - 128) < 1.2) ? -0.18 : 0;
      const flake = (hash(x, y) - 0.5) * 0.025;
      return 0.5 + shut + flake;
    };
    return {
      map,
      normalMap: texFrom(normalFromHeight(height, size, 1.4), { repeat: [1, 1] }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.16 + (y / size) * 0.06 + (hash(x, y) - 0.5) * 0.04), { repeat: [1, 1] })
    };
  });
}

// 12. Low-Profile Performance Tire Tread & Sidewall.
export function getCarTireMaps() {
  return cached('car_tire', () => {
    const size = 256;
    const height = (x, y) => {
      const channel = (x % 48) < 6 ? -0.28 : 0;
      const diag = ((Math.floor((y + x * 0.4) / 22)) % 2 === 0 && (x % 48) >= 6) ? 0.16 : -0.06;
      const siping = ((y % 22) < 2) ? -0.14 : 0;
      return 0.5 + channel + diag + siping + (hash(x, y) - 0.5) * 0.03;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const h = height(x, y);
      const v = 18 + (h - 0.5) * 26 + (hash(x, y) - 0.5) * 6;
      return [v, v, v + 2];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat: [1, 2] }),
      normalMap: texFrom(normalFromHeight(height, size, 3.0), { repeat: [1, 2] }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.78 + (hash(x, y) - 0.5) * 0.14), { repeat: [1, 2] })
    };
  });
}

// 13. Cross-Drilled Ventilated Steel Brake Rotor.
export function getBrakeRotorMaps() {
  return cached('brake_rotor', () => {
    const size = 128;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const height = (x, y) => {
      const r = Math.hypot(x - cx, y - cy);
      const groove = Math.sin(r * 1.1) * 0.05;
      const ang = Math.atan2(y - cy, x - cx);
      const holeRing = Math.abs(r - 34) < 3 || Math.abs(r - 48) < 3;
      const holeAng = Math.abs(((ang * 12 / (Math.PI * 2)) % 1 + 1) % 1 - 0.5) < 0.09;
      return 0.55 + groove + (holeRing && holeAng ? -0.35 : 0);
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const h = height(x, y);
      if (h < 0.35) return [24, 24, 28];
      const v = 135 + (h - 0.55) * 90 + (hash(x, y) - 0.5) * 14;
      return [v, v, v + 5];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat: [1, 1] }),
      normalMap: texFrom(normalFromHeight(height, size, 2.5), { repeat: [1, 1] })
    };
  });
}

// 14. LED DRL Headlight Optics Map.
export function getHeadlightMap() {
  return cached('headlight', () => {
    const canvas = makeCanvas(128, 64);
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0d141c';
    ctx.fillRect(0, 0, 128, 64);
    // Bright crisp DRL strip
    ctx.fillStyle = '#f0fbff';
    ctx.fillRect(8, 12, 112, 10);
    // Twin projector lenses
    for (const px of [38, 90]) {
      const g = ctx.createRadialGradient(px, 40, 2, px, 40, 18);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#aee8ff');
      g.addColorStop(1, '#0d141c');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, 40, 18, 0, Math.PI * 2);
      ctx.fill();
    }
    return texFrom(canvas, { srgb: true, repeat: [1, 1] });
  });
}

// 15. LED Signature Taillight Optics Map.
export function getTaillightMap() {
  return cached('taillight', () => {
    const canvas = makeCanvas(128, 64);
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#180406';
    ctx.fillRect(0, 0, 128, 64);
    const bar = ctx.createLinearGradient(0, 14, 0, 50);
    bar.addColorStop(0, '#ff1f2d');
    bar.addColorStop(0.5, '#ff7362');
    bar.addColorStop(1, '#b80010');
    ctx.fillStyle = bar;
    ctx.fillRect(6, 16, 116, 12);
    for (let x = 14; x < 114; x += 22) {
      ctx.fillStyle = '#ff3846';
      ctx.fillRect(x, 34, 14, 16);
    }
    return texFrom(canvas, { srgb: true, repeat: [1, 1] });
  });
}

// 16. Perforated Leather / Alcantara Interior.
export function getLeatherInteriorMaps() {
  return cached('leather_interior', () => {
    const size = 128;
    const height = (x, y) => {
      const perf = (x % 8 === 4 && y % 8 === 4) ? -0.22 : 0;
      const grain = (fbm2D(x * 0.25, y * 0.25, 2) - 0.5) * 0.1;
      return 0.5 + perf + grain;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const perf = (x % 8 === 4 && y % 8 === 4) ? 0.55 : 1.0;
      const v = (36 + (fbm2D(x * 0.2, y * 0.2, 2) - 0.5) * 14) * perf;
      return [v, v + 1, v + 4];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat: [2, 2] }),
      normalMap: texFrom(normalFromHeight(height, size, 1.8), { repeat: [2, 2] }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => 0.68 + (hash(x, y) - 0.5) * 0.12), { repeat: [2, 2] })
    };
  });
}

// 17. Cold-rolled 304L Starship stainless steel: circumferential ring weld seams,
// subtle HAZ tint, vertical mill-finish grain, and realistic surface oxidation.
export function getStarshipSteelMaps(repeat = [2, 4]) {
  return cached(`starship_steel_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const height = (x, y) => {
      const ringWeld = (y % 64 < 2) ? 0.18 : 0;
      const vSeam = (x % 128 < 1.5) ? -0.14 : 0;
      const brush = (hash(x, Math.floor(y / 10)) - 0.5) * 0.05;
      return 0.5 + ringWeld + vSeam + brush;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const ring = Math.floor(y / 64);
      const ringShade = 212 + ((ring * 19) % 16) - 8;
      const haz = Math.exp(-Math.pow((y % 64) / 4.5, 2));
      const vSeam = (x % 128 < 1.5) ? 0.68 : 1.0;
      const brush = (hash(x, Math.floor(y / 10)) - 0.5) * 14;
      const r = (ringShade + brush + haz * 16) * vSeam;
      const g = (ringShade + 2 + brush + haz * 6) * vSeam;
      const b = (ringShade + 6 + brush - haz * 8) * vSeam;
      return [r, g, b];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat, anisotropy: 8 }),
      normalMap: texFrom(normalFromHeight(height, size, 2.1), { repeat, anisotropy: 8 }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => {
        const ring = Math.floor(y / 64);
        const haz = Math.exp(-Math.pow((y % 64) / 4.0, 2));
        return 0.18 + ((ring * 7) % 5) * 0.025 + haz * 0.22 + (hash(x, y) - 0.5) * 0.05;
      }), { repeat, anisotropy: 8 })
    };
  });
}

// 18. SpaceX hexagonal black ceramic TPS heat-shield tiles with bevel grout lines.
export function getHeatshieldTileMaps(repeat = [6, 10]) {
  return cached(`heatshield_hex_${repeat[0]}_${repeat[1]}`, () => {
    const size = 256;
    const hexScale = 16;
    const tileInfo = (x, y) => {
      const row = Math.floor(y / hexScale);
      const off = (row % 2) * (hexScale * 0.5);
      const fx = ((x + off) % hexScale) / hexScale - 0.5;
      const fy = (y % hexScale) / hexScale - 0.5;
      const edge = Math.max(Math.abs(fx), Math.abs(fy) * 0.866 + Math.abs(fx) * 0.5);
      const grout = edge > 0.43 ? 1 : 0;
      const id = hash(Math.floor((x + off) / hexScale), row);
      return { grout, id, edge };
    };
    const height = (x, y) => {
      const t = tileInfo(x, y);
      return t.grout ? 0.25 : 0.62 + (t.id - 0.5) * 0.06;
    };
    const colorCanvas = rgbCanvas(size, (x, y) => {
      const t = tileInfo(x, y);
      if (t.grout) return [12, 13, 16];
      const v = 28 + t.id * 16 + (hash(x, y) - 0.5) * 4;
      return [v, v + 1, v + 4];
    });
    return {
      map: texFrom(colorCanvas, { srgb: true, repeat, anisotropy: 8 }),
      normalMap: texFrom(normalFromHeight(height, size, 2.8), { repeat, anisotropy: 8 }),
      roughnessMap: texFrom(grayCanvas(size, (x, y) => {
        const t = tileInfo(x, y);
        return t.grout ? 0.94 : 0.58 + t.id * 0.2;
      }), { repeat, anisotropy: 8 })
    };
  });
}
