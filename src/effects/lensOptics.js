import * as THREE from 'three';

const HAS_DOM = typeof document !== 'undefined';
const textureCache = new Map();

function flareTexture(kind) {
  if (textureCache.has(kind)) return textureCache.get(kind);
  let tex = null;
  if (HAS_DOM) {
    const size = kind === 'streak' ? 256 : 128;
    const canvas = document.createElement('canvas');
    canvas.width = kind === 'streak' ? 256 : size;
    canvas.height = kind === 'streak' ? 32 : size;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (kind === 'glow' || kind === 'ring' || kind === 'ghost') {
      const cx = w / 2;
      const cy = h / 2;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx - 2);
      if (kind === 'glow') {
        grad.addColorStop(0, 'rgba(255,255,245,1)');
        grad.addColorStop(0.08, 'rgba(255,240,205,0.95)');
        grad.addColorStop(0.28, 'rgba(255,190,125,0.35)');
        grad.addColorStop(1, 'rgba(255,150,90,0)');
      } else if (kind === 'ring') {
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.42, 'rgba(255,255,255,0)');
        grad.addColorStop(0.56, 'rgba(255,255,255,0.85)');
        grad.addColorStop(0.64, 'rgba(190,220,255,0.28)');
        grad.addColorStop(1, 'rgba(120,170,255,0)');
      } else {
        grad.addColorStop(0, 'rgba(180,230,255,0)');
        grad.addColorStop(0.55, 'rgba(180,230,255,0.12)');
        grad.addColorStop(0.72, 'rgba(220,240,255,0.8)');
        grad.addColorStop(1, 'rgba(255,210,160,0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (kind === 'streak') {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, 'rgba(180,220,255,0)');
      grad.addColorStop(0.5, 'rgba(225,240,255,0.9)');
      grad.addColorStop(1, 'rgba(180,220,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, h * 0.42, w, h * 0.16);
    } else if (kind === 'rays') {
      const cx = w / 2;
      const cy = h / 2;
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2 + 0.13;
        const len = cx * (i % 3 === 0 ? 0.96 : 0.55 + ((i * 17) % 23) / 60);
        const spread = 0.012 + (i % 2) * 0.006;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a - spread) * len, cy + Math.sin(a - spread) * len);
        ctx.lineTo(cx + Math.cos(a + spread) * len, cy + Math.sin(a + spread) * len);
        ctx.closePath();
        ctx.fillStyle = i % 4 === 0 ? 'rgba(255,225,180,0.5)' : 'rgba(255,255,255,0.22)';
        ctx.fill();
      }
      const fade = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(0.28, 'rgba(0,0,0,0.55)');
      fade.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  textureCache.set(kind, tex);
  return tex;
}

// Screen-space sun glare built from a handful of additive sprites. This gives
// the live camera real optical character without a full post-processing chain.
export class LensOptics {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.renderOrder = 1200;
    scene.add(this.group);
    this.sprites = [];
    this.quality = 'High';
    this._sun = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._ndc = new THREE.Vector3();

    const add = (kind, color, opacity, tier) => {
      const material = new THREE.SpriteMaterial({
        map: flareTexture(kind),
        color,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        toneMapped: false
      });
      const sprite = new THREE.Sprite(material);
      sprite.frustumCulled = false;
      sprite.renderOrder = 1200 + this.sprites.length;
      this.group.add(sprite);
      this.sprites.push({ sprite, base: opacity, tier, x: 0, y: 0, size: 0.1, stretch: 1 });
      return this.sprites[this.sprites.length - 1];
    };

    add('rays', 0xffd9a8, 0.42, 1);
    add('glow', 0xffd4a0, 0.7, 0);
    add('ring', 0xffc98a, 0.28, 2);
    add('streak', 0xbcd8ff, 0.24, 2);
    add('ghost', 0x8fd8ff, 0.22, 2);
    add('ghost', 0xff9d6c, 0.18, 3);
    add('ring', 0xb6ffd0, 0.13, 3);

    this.setQuality('High');
  }

  setQuality(preset) {
    this.quality = preset;
    this.maxTier = preset === 'Safe' || preset === 'Low' ? 0 : preset === 'Medium' ? 1 : preset === 'Ultra' || preset === 'Cinematic' ? 3 : 2;
    this.gain = preset === 'Cinematic' ? 1.15 : preset === 'Low' || preset === 'Safe' ? 0.7 : 1;
  }

  // Call immediately before renderer.render(). Sun position is the world-space
  // point from MarsAtmosphere.sunLight.position.
  update(camera, sunPosition) {
    if (!sunPosition || this.maxTier < 0) {
      for (const g of this.sprites) g.sprite.visible = false;
      return;
    }
    camera.updateMatrixWorld();
    this._sun.copy(sunPosition).sub(camera.position);
    const distanceToSun = this._sun.length();
    this._sun.divideScalar(distanceToSun || 1);
    camera.getWorldDirection(this._forward);
    const align = this._forward.dot(this._sun);
    // The sky sun is below the horizon at night; suppress glare then.
    if (align < 0.52 || this._sun.y < -0.08) {
      for (const g of this.sprites) g.sprite.visible = false;
      return;
    }

    this._ndc.copy(sunPosition).project(camera);
    if (this._ndc.z > 1 || Math.abs(this._ndc.x) > 2.2 || Math.abs(this._ndc.y) > 2.2) {
      for (const g of this.sprites) g.sprite.visible = false;
      return;
    }

    const falloff = Math.pow(THREE.MathUtils.smoothstep(align, 0.52, 0.985), 2.0) * this.gain;
    const dist = 12;
    this._right.setFromMatrixColumn(camera.matrixWorld, 0);
    this._up.setFromMatrixColumn(camera.matrixWorld, 1);
    const halfH = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
    const halfW = halfH * camera.aspect;

    const defs = [
      [0, 0, 0.55, 2.2],   // rays
      [0, 0, 0.24, 1],     // core glow
      [0, 0, 0.14, 1],     // halo ring
      [0, 0, 0.035, 16],   // anamorphic streak
      [-0.36, -0.22, 0.085, 1],
      [0.44, 0.3, 0.11, 1],
      [-0.78, -0.52, 0.07, 1]
    ];

    for (let i = 0; i < this.sprites.length; i++) {
      const g = this.sprites[i];
      const active = g.tier <= this.maxTier && falloff > 0.002;
      g.sprite.visible = active;
      if (!active) continue;
      const [gx, gy, size, stretch] = defs[i];
      const nx = this._ndc.x * (1 + gx);
      const ny = this._ndc.y * (1 + gy);
      g.sprite.position.copy(camera.position)
        .addScaledVector(this._forward, dist)
        .addScaledVector(this._right, nx * halfW)
        .addScaledVector(this._up, ny * halfH);
      const worldSize = size * halfH * 2;
      g.sprite.scale.set(worldSize * stretch, worldSize, 1);
      g.sprite.material.opacity = g.base * falloff;
    }
  }

  dispose() {
    for (const g of this.sprites) {
      g.sprite.material.dispose();
      this.group.remove(g.sprite);
    }
    this.sprites.length = 0;
    this.group.parent?.remove(this.group);
  }
}
