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
