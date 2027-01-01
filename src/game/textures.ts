import * as THREE from 'three';
import type { EnvironmentConfig } from './rules';

function configureRepeat(
  tex: THREE.CanvasTexture,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a rich procedural equirectangular sky environment map via PMREMGenerator
 * matching the active time of day & weather (sky gradient, clouds, sun/moon glow,
 * coastal skyline silhouette, and turquoise ocean/horizon bounce).
 */
export function createEnvironmentMapForPreset(
  renderer: THREE.WebGLRenderer,
  env: EnvironmentConfig
): THREE.Texture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
  const zenith = hex(env.skyZenith);
  const mid = hex(env.skyMid);
  const horizon = hex(env.skyHorizon);
  const waterDeep = hex(env.waterDeepColor);
  const waterShallow = hex(env.waterShallowColor);

  // Vertical sky + ocean reflection gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0.0, zenith);
  skyGrad.addColorStop(0.28, mid);
  skyGrad.addColorStop(0.47, horizon);
  skyGrad.addColorStop(0.51, waterShallow);
  skyGrad.addColorStop(0.68, waterDeep);
  skyGrad.addColorStop(1.0, '#070c16');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Stylized drifting sunlit cloud bands across upper hemisphere so car clearcoat & glass skyscrapers reflect real clouds
  const cTop = `rgba(${Math.round(env.cloudColorTop[0] * 255)},${Math.round(env.cloudColorTop[1] * 255)},${Math.round(env.cloudColorTop[2] * 255)},`;
  const cBot = `rgba(${Math.round(env.cloudColorBottom[0] * 255)},${Math.round(env.cloudColorBottom[1] * 255)},${Math.round(env.cloudColorBottom[2] * 255)},`;

  let seed = 4207;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 42; i++) {
    const cx = rand() * w;
    const cy = h * (0.14 + rand() * 0.28);
    const rx = 46 + rand() * 110;
    const ry = 10 + rand() * 20;
    const g = ctx.createRadialGradient(cx, cy - ry * 0.25, 2, cx, cy, rx);
    const alpha = env.cloudOpacity * (0.28 + rand() * 0.35);
    g.addColorStop(0.0, `${cTop}${alpha.toFixed(3)})`);
    g.addColorStop(0.55, `${cBot}${(alpha * 0.52).toFixed(3)})`);
    g.addColorStop(1.0, `${cBot}0)`);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sun / Moon specular bloom mapped accurately from env.skyGlowDir
  const dx = env.skyGlowDir[0];
  const dy = env.skyGlowDir[1];
  const dz = env.skyGlowDir[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const az = Math.atan2(dx / len, -dz / len); // [-PI..PI]
  const el = Math.asin(Math.max(-1, Math.min(1, dy / len)));
  const sunX = ((az / (Math.PI * 2)) + 0.5) * w;
  const sunY = (0.5 - el / Math.PI) * h;

  const haloR = env.id === 'sunset' ? 140 : env.id === 'day' ? 110 : 65;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, haloR);
  const scR = Math.round(env.sunDiscColor[0] * 255);
  const scG = Math.round(env.sunDiscColor[1] * 255);
  const scB = Math.round(env.sunDiscColor[2] * 255);
  sunGrad.addColorStop(0.0, `rgba(${scR},${scG},${scB},1.0)`);
  sunGrad.addColorStop(0.14, `rgba(${scR},${scG},${scB},0.78)`);
  sunGrad.addColorStop(0.45, `rgba(${Math.round(env.skyGlowColor[0] * 255)},${Math.round(env.skyGlowColor[1] * 255)},${Math.round(env.skyGlowColor[2] * 255)},0.32)`);
  sunGrad.addColorStop(1.0, `rgba(${scR},${scG},${scB},0.0)`);
  ctx.fillStyle = sunGrad;
  ctx.beginPath();
  ctx.arc(sunX, sunY, haloR, 0, Math.PI * 2);
  ctx.fill();

  // Warm coastal horizon city skyline band (soft towers reflected along car doors & wet puddles)
  ctx.fillStyle = env.id === 'day' ? 'rgba(60, 96, 130, 0.25)' : 'rgba(18, 24, 38, 0.55)';
  for (let i = 0; i < 64; i++) {
    const bw = 6 + rand() * 14;
    const bh = 6 + rand() * 28;
    const bx = (i / 64) * w;
    ctx.fillRect(bx, h * 0.5 - bh, bw, bh + 4);
  }

  // Streetlight / city sheen dots along horizon for night, rain & sunset reflections
  if (env.streetlampOpacity > 0.1) {
    for (let i = 0; i < 28; i++) {
      const cx = (i / 28) * w + ((i * 37) % 19);
      const cy = h * 0.495 + ((i % 3) - 1) * 3;
      const rad = 14 + (i % 4) * 9;
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      if (i % 5 === 0) {
        g.addColorStop(0, `rgba(56, 189, 248, ${(0.55 * env.streetlampOpacity).toFixed(2)})`);
        g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      } else {
        g.addColorStop(0, `rgba(255, 186, 82, ${(0.68 * env.streetlampOpacity).toFixed(2)})`);
        g.addColorStop(1, 'rgba(255, 186, 82, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const srcTex = new THREE.CanvasTexture(canvas);
  srcTex.mapping = THREE.EquirectangularReflectionMapping;
  srcTex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTex = pmrem.fromEquirectangular(srcTex).texture;
  srcTex.dispose();
  pmrem.dispose();
  return envTex;
}

/**
 * Generates an equirectangular twilight/night-city reflection map for PMREM.
 */
export function createNightSkyEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  return createEnvironmentMapForPreset(renderer, {
    id: 'night',
    label: 'NIGHT',
    skyZenith: 0x050a18,
    skyMid: 0x0e1d3b,
    skyHorizon: 0x203254,
    skyGlowColor: [0.16, 0.24, 0.42],
    skyGlowDir: [-0.35, 0.26, -0.9],
    skyBandColor: [0.14, 0.08, 0.06],
    sunDiscColor: [0.85, 0.92, 1.0],
    sunDiscSize: 0.9982,
    cloudColorTop: [0.18, 0.26, 0.42],
    cloudColorBottom: [0.06, 0.09, 0.16],
    cloudCoverage: 0.46,
    cloudOpacity: 0.42,
    fogColor: 0x16243f,
    fogDensityMul: 0.95,
    hemiSky: 0x7ca6e8,
    hemiGround: 0x3b2c24,
    hemiIntensity: 0.95,
    keyColor: 0xd6e8ff,
    keyIntensity: 1.45,
    keyOffset: [55, 84, 38],
    rimColor: 0xffa860,
    rimIntensity: 0.52,
    windowEmissive: 0.95,
    roadRoughness: 0.88,
    roadEnvIntensity: 1.85,
    streetlampOpacity: 0.72,
    headlightsOn: true,
    rainEnabled: false,
    tireGripMul: 1.0,
    exposure: 1.15,
    waterColor: 0x091c34,
    waterShallowColor: 0x0f4d61,
    waterDeepColor: 0x061428,
    waterSparkleColor: 0x99d6ff,
    waterFoamColor: 0x3c6980,
    waterFresnelStrength: 0.85,
    envIntensityMul: 1.0,
    sidewalkColor: 0xb8c2d1,
    foliageColor: 0x1c3d38,
    palmColor: 0x1b4236,
  });
}

/**
 * Generates seamless asphalt textures with realistic mineral aggregate grain,
 * faded oil/tire wear tracks, tar crack seams, AND high-gloss puddle patches
 * (low roughnessMap spots down to ~0.05) that catch crisp sky, cloud & skyline reflections.
 */
export function createWetAsphaltTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dryRoughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const dryRoughCanvas = document.createElement('canvas');
  dryRoughCanvas.width = size;
  dryRoughCanvas.height = size;
  const drCtx = dryRoughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const hash = (ix: number, iy: number, seed: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const tileNoise = (u: number, v: number, period: number, seed: number) => {
    const x = u * period;
    const y = v * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const ix0 = ((x0 % period) + period) % period;
    const ix1 = (ix0 + 1) % period;
    const iy0 = ((y0 % period) + period) % period;
    const iy1 = (iy0 + 1) % period;
    const a = hash(ix0, iy0, seed);
    const b = hash(ix1, iy0, seed);
    const c = hash(ix0, iy1, seed);
    const d = hash(ix1, iy1, seed);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const drImg = drCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // 3-octave tileable puddle field
      const n1 = tileNoise(u, v, 3, 11);
      const n2 = tileNoise(u, v, 7, 29);
      const n3 = tileNoise(u, v, 15, 47);
      const damp = n1 * 0.56 + n2 * 0.30 + n3 * 0.14;

      // Multi-scale mineral aggregate grain
      const grit = hash(x, y, 91);
      const speckle = hash(x >> 1, y >> 1, 137);
      const aggregate = grit * 0.65 + speckle * 0.35;

      // Subtle broad tire-track oil/wear darkened paths
      const trackA = Math.exp(-Math.pow((u - 0.27) / 0.065, 2));
      const trackB = Math.exp(-Math.pow((u - 0.73) / 0.065, 2));
      const tracks = (trackA + trackB) * 0.22;

      // Crisp glossy puddle mask (0 = gritty concrete/asphalt, 1 = mirror-smooth standing puddle)
      const puddle = Math.max(0, Math.min(1, (damp - 0.51) * 3.8));
      const smoothPuddle = puddle * puddle * (3 - 2 * puddle);

      // Sunlit Miami warm-neutral charcoal asphalt (slightly darker inside puddles & tire wear)
      const baseR = 46 + aggregate * 22 - smoothPuddle * 16 - tracks * 14;
      const baseG = 50 + aggregate * 23 - smoothPuddle * 15 - tracks * 14;
      const baseB = 58 + aggregate * 25 - smoothPuddle * 11 - tracks * 12;

      // Roughness: gritty asphalt ~0.78 (200) -> mirror-gloss puddles ~0.05 (14)!
      const rough = Math.max(12, Math.min(228, 206 - smoothPuddle * 190 - tracks * 42 + (grit - 0.5) * 18));
      const dryRough = Math.max(175, Math.min(238, 214 - tracks * 22 + (grit - 0.5) * 16));

      // Micro bump flattened smoothly inside puddles
      const bump = 128 + (aggregate - 0.5) * (1 - smoothPuddle * 0.92) * 86;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.max(18, baseR);
      cImg.data[idx + 1] = Math.max(20, baseG);
      cImg.data[idx + 2] = Math.max(26, baseB);
      cImg.data[idx + 3] = 255;

      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      drImg.data[idx] = dryRough;
      drImg.data[idx + 1] = dryRough;
      drImg.data[idx + 2] = dryRough;
      drImg.data[idx + 3] = 255;

      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  drCtx.putImageData(drImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle asphalt tar crack seams & faded tire oil smears
  cCtx.strokeStyle = 'rgba(18, 20, 26, 0.52)';
  cCtx.lineWidth = 1.6;
  rCtx.strokeStyle = 'rgba(26, 26, 26, 0.78)';
  rCtx.lineWidth = 2.1;
  bCtx.strokeStyle = 'rgba(84, 84, 84, 0.65)';
  bCtx.lineWidth = 1.6;

  for (let i = 0; i < 6; i++) {
    const startX = (i * 97) % size;
    const startY = (i * 151) % size;
    cCtx.beginPath();
    rCtx.beginPath();
    bCtx.beginPath();
    let cx = startX;
    let cy = startY;
    cCtx.moveTo(cx, cy);
    rCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 1; s <= 7; s++) {
      cx += (hash(i, s, 401) - 0.5) * 44;
      cy += 22 + hash(i, s, 509) * 28;
      cCtx.lineTo(cx, cy);
      rCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    cCtx.stroke();
    rCtx.stroke();
    bCtx.stroke();
  }

  // Subtle faded pale lane-paint micro speckles for authentic road weathering
  cCtx.fillStyle = 'rgba(215, 222, 232, 0.08)';
  for (let i = 0; i < 160; i++) {
    cCtx.fillRect(hash(i, 1, 701) * size, hash(i, 2, 701) * size, 3 + hash(i, 3, 701) * 5, 2);
  }

  return {
    map: configureRepeat(new THREE.CanvasTexture(colorCanvas), 1, 1, true, maxAnisotropy),
    roughnessMap: configureRepeat(new THREE.CanvasTexture(roughCanvas), 1, 1, false, maxAnisotropy),
    dryRoughnessMap: configureRepeat(new THREE.CanvasTexture(dryRoughCanvas), 1, 1, false, maxAnisotropy),
    bumpMap: configureRepeat(new THREE.CanvasTexture(bumpCanvas), 1, 1, false, maxAnisotropy),
  };
}

/**
 * Generates concrete sidewalk slab texture with sunlit coastal aggregate grain & clean expansion joints.
 */
export function createSidewalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#aeb6c2';
  ctx.fillRect(0, 0, size, size);

  let seed = 777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 2400; i++) {
    const v = Math.floor(152 + rand() * 44);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 3})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  // Subtle weathered stains near slab edges
  for (let i = 0; i < 16; i++) {
    const rx = rand() * size;
    const ry = rand() * size;
    const rad = 10 + rand() * 18;
    const g = ctx.createRadialGradient(rx, ry, 2, rx, ry, rad);
    g.addColorStop(0, 'rgba(70, 76, 86, 0.14)');
    g.addColorStop(1, 'rgba(70, 76, 86, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(42, 48, 58, 0.45)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= size; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  return configureRepeat(new THREE.CanvasTexture(canvas), 6, 6, true, maxAnisotropy);
}

/**
 * Generates high-density architectural building facade albedo + emissive window maps.
 * Style 2 is a sleek Miami coastal glass curtain-wall skyscraper with vertical mullions
 * and subtle sky-reflection gradient.
 */
export function createBuildingFacadeTextures(
  style: 0 | 1 | 2 | 3,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const cCtx = cCanvas.getContext('2d')!;

  const eCanvas = document.createElement('canvas');
  eCanvas.width = w;
  eCanvas.height = h;
  const eCtx = eCanvas.getContext('2d')!;

  // Distinct coastal Miami urban materials:
  // 0 = warm coastal stucco/terracotta, 1 = sunlit architectural concrete, 2 = reflective blue-teal glass curtain wall, 3 = coastal warehouse steel
  const baseColors = ['#c9b5a6', '#b8c0c9', '#3f6c8f', '#6d7785'];
  cCtx.fillStyle = baseColors[style];
  cCtx.fillRect(0, 0, w, h);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  let seed = 9101 + style * 3571;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (style === 0) {
    // Sunlit Miami stucco / running-bond tile variation
    const bh = 12;
    const bw = 24;
    for (let y = 0; y < h; y += bh) {
      const offset = (Math.floor(y / bh) % 2) * (bw * 0.5);
      for (let x = -bw; x < w + bw; x += bw) {
        const shade = Math.floor((rand() - 0.5) * 20);
        cCtx.fillStyle = `rgb(${202 + shade},${184 + Math.floor(shade * 0.85)},${168 + Math.floor(shade * 0.8)})`;
        cCtx.fillRect(x + offset + 1, y + 1, bw - 2, bh - 2);
      }
    }
  } else if (style === 1) {
    // Clean sunlit architectural concrete panels
    for (let i = 0; i < 1800; i++) {
      const v = Math.floor(172 + rand() * 38);
      cCtx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
      cCtx.fillRect(rand() * w, rand() * h, 3, 2);
    }
    cCtx.strokeStyle = 'rgba(42, 52, 66, 0.25)';
    cCtx.lineWidth = 2;
    for (let p = 0; p < w; p += 64) {
      cCtx.beginPath();
      cCtx.moveTo(p, 0);
      cCtx.lineTo(p, h);
      cCtx.stroke();
    }
  } else if (style === 2) {
    // Reflective Miami mirror curtain-wall glass gradient
    const skyRef = cCtx.createLinearGradient(0, 0, 0, h);
    skyRef.addColorStop(0.0, '#6db6e6');
    skyRef.addColorStop(0.35, '#3b79ab');
    skyRef.addColorStop(0.68, '#285880');
    skyRef.addColorStop(1.0, '#1e4260');
    cCtx.fillStyle = skyRef;
    cCtx.fillRect(0, 0, w, h);
  }

  if (style === 3) {
    // Industrial warehouse vertical ribbing + loading bay stripe + upper clerestory strip
    for (let x = 0; x < w; x += 12) {
      cCtx.fillStyle = x % 24 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.22)';
      cCtx.fillRect(x, 0, 5, h);
    }
    const bandY = 112;
    for (let x = 18; x < w - 18; x += 48) {
      cCtx.fillStyle = '#0c1220';
      cCtx.fillRect(x, bandY, 32, 22);
      if (rand() < 0.65) {
        const col = rand() < 0.78 ? '#eab308' : '#cbd5e1';
        cCtx.fillStyle = col;
        cCtx.fillRect(x + 3, bandY + 3, 26, 16);
        eCtx.fillStyle = col;
        eCtx.globalAlpha = 0.68;
        eCtx.fillRect(x + 3, bandY + 3, 26, 16);
        eCtx.globalAlpha = 1;
      }
    }
    // Lower loading bay shutter doors + safety stripe
    for (let x = 28; x < w - 40; x += 124) {
      cCtx.fillStyle = '#1f2530';
      cCtx.fillRect(x, h - 104, 82, 100);
      for (let sy = h - 98; sy < h - 8; sy += 10) {
        cCtx.fillStyle = 'rgba(255,255,255,0.06)';
        cCtx.fillRect(x + 4, sy, 74, 3);
      }
    }
    cCtx.fillStyle = 'rgba(245, 158, 11, 0.42)';
    cCtx.fillRect(0, h - 110, w, 6);
  } else {
    const cols = style === 2 ? 16 : style === 1 ? 10 : 8;
    const rows = style === 2 ? 26 : style === 1 ? 16 : 10;
    const cellW = w / cols;
    const cellH = h / rows;

    // Horizontal architectural spandrel ledges + subtle recessed sill shadows
    for (let r = 0; r < rows; r++) {
      cCtx.fillStyle = 'rgba(8,12,20,0.48)';
      cCtx.fillRect(0, r * cellH, w, Math.max(3, cellH * 0.24));
      cCtx.fillStyle = 'rgba(255,255,255,0.07)';
      cCtx.fillRect(0, r * cellH + cellH * 0.24, w, 1.5);
    }

    for (let r = 0; r < rows; r++) {
      const floorBusy = rand() < 0.55 ? 1.18 : 0.48;
      const isGroundFloor = r >= rows - 1;
      for (let c = 0; c < cols; c++) {
        const padX = style === 2 ? 2.5 : isGroundFloor ? 2 : 5.5;
        const padY = style === 2 ? 2.5 : isGroundFloor ? 2 : 5.5;
        const wx = c * cellW + padX;
        const wy = r * cellH + padY;
        const ww = cellW - padX * 2;
        const wh = cellH - padY * 2;

        // Recessed stone sill & dark frame depth
        if (style !== 2) {
          cCtx.fillStyle = 'rgba(195, 204, 218, 0.16)';
          cCtx.fillRect(wx - 2, wy + wh, ww + 4, 3);
        }

        // Reflective glass pane
        cCtx.fillStyle = style === 2 ? '#122238' : '#0b1322';
        cCtx.fillRect(wx, wy, ww, wh);

        // Mullion crossbars for architectural realism
        const baseChance = isGroundFloor ? 0.58 : style === 2 ? 0.30 : style === 1 ? 0.28 : 0.24;
        if (rand() < baseChance * floorBusy) {
          const paletteRoll = rand();
          let color: string;
          if (isGroundFloor) {
            color = paletteRoll < 0.72 ? '#f5b856' : '#7dd3fc';
          } else if (paletteRoll < 0.46) {
            color = rand() < 0.5 ? '#eab45e' : '#d28e3a';
          } else if (paletteRoll < 0.76) {
            color = '#9ec0e6';
          } else if (paletteRoll < 0.91) {
            color = '#f4d9a6';
          } else {
            color = '#67c7eb';
          }

          const alpha = (isGroundFloor ? 0.68 : 0.32) + rand() * 0.62;
          cCtx.fillStyle = color;
          cCtx.globalAlpha = 0.78;
          cCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
          cCtx.globalAlpha = 1;

          eCtx.fillStyle = color;
          eCtx.globalAlpha = Math.min(1, alpha);
          eCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
          eCtx.globalAlpha = 1;

          if (!isGroundFloor && rand() < 0.62) {
            eCtx.fillStyle = '#000000';
            eCtx.globalAlpha = 0.5;
            if (rand() < 0.65) {
              eCtx.fillRect(wx + 1, wy + 1, ww - 2, wh * (0.24 + rand() * 0.28));
            } else {
              eCtx.fillRect(wx + 1, wy + 1, (ww - 2) * 0.44, wh - 2);
            }
            eCtx.globalAlpha = 1;
          }
        }

        // Crisp dark window divider mullions
        cCtx.fillStyle = 'rgba(12, 16, 24, 0.55)';
        cCtx.fillRect(wx + ww * 0.5 - 0.5, wy, 1.2, wh);
      }
    }

    // Subtle vertical ambient shading from cornice parapet down to street
    const shadeGrad = cCtx.createLinearGradient(0, 0, 0, h);
    shadeGrad.addColorStop(0, 'rgba(8, 12, 22, 0.3)');
    shadeGrad.addColorStop(0.75, 'rgba(8, 12, 22, 0.0)');
    shadeGrad.addColorStop(1, 'rgba(22, 16, 10, 0.25)');
    cCtx.fillStyle = shadeGrad;
    cCtx.fillRect(0, 0, w, h);
  }

  return {
    map: configureRepeat(new THREE.CanvasTexture(cCanvas), 1, 1, true, maxAnisotropy),
    emissiveMap: configureRepeat(new THREE.CanvasTexture(eCanvas), 1, 1, true, maxAnisotropy),
  };
}

/**
 * Generates striped retail storefront awning canvas texture.
 */
export function createAwningTexture(
  stripeA: string,
  stripeB: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = (x / 16) % 2 === 0 ? stripeA : stripeB;
    ctx.fillRect(x, 0, 16, 64);
  }
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates reflective amber/slate jersey barrier stripe texture for island water edge.
 */
export function createBarrierStripeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3b4252';
  ctx.fillRect(0, 0, 256, 64);

  // Top amber hazard chevron band
  ctx.fillStyle = '#f59e0b';
  for (let x = -32; x < 288; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 4, 24);
    ctx.lineTo(x - 12, 24);
    ctx.closePath();
    ctx.fill();
  }

  // Dark weathered concrete base
  const g = ctx.createLinearGradient(0, 24, 0, 64);
  g.addColorStop(0, '#363f4e');
  g.addColorStop(1, '#1e2430');
  ctx.fillStyle = g;
  ctx.fillRect(0, 24, 256, 40);

  return configureRepeat(new THREE.CanvasTexture(canvas), 1, 1, true, maxAnisotropy);
}

/**
 * Generates the illuminated "HUB 04 · GARAGE" canopy fascia sign texture.
 */
export function createGarageSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 192);

  // Amber top/bottom accent stripes
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 1024, 12);
  ctx.fillRect(0, 180, 1024, 12);

  // Subtle diagonal caution hash marks on left and right flanks
  ctx.fillStyle = '#f59e0b';
  for (let i = 0; i < 4; i++) {
    const ox = 28 + i * 26;
    ctx.beginPath();
    ctx.moveTo(ox, 44);
    ctx.lineTo(ox + 12, 44);
    ctx.lineTo(ox - 8, 148);
    ctx.lineTo(ox - 20, 148);
    ctx.closePath();
    ctx.fill();

    const rx = 996 - i * 26;
    ctx.beginPath();
    ctx.moveTo(rx, 44);
    ctx.lineTo(rx - 12, 44);
    ctx.lineTo(rx + 8, 148);
    ctx.lineTo(rx + 20, 148);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 84px "Oxanium", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HUB 04  ·  GARAGE', 512, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a soft radial texture for contact shadows beneath the car and warm streetlight ground pools.
 */
export function createRadialGlowTexture(innerRgba: string, outerRgba: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.45, innerRgba.replace(/[\d.]+\)$/, '0.35)'));
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a vertical fading alpha gradient for glowing checkpoint light columns.
 */
export function createBeaconColumnTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 256, 0, 0);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.72)');
  g.addColorStop(0.18, 'rgba(255, 255, 255, 0.36)');
  g.addColorStop(0.55, 'rgba(255, 255, 255, 0.11)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates subtle headlight projection cone on the asphalt surface.
 */
export function createHeadlightPoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 250, 6, 64, 150, 200);
  g.addColorStop(0, 'rgba(255, 246, 214, 0.65)');
  g.addColorStop(0.45, 'rgba(225, 238, 255, 0.25)');
  g.addColorStop(1, 'rgba(200, 225, 255, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(46, 256);
  ctx.lineTo(82, 256);
  ctx.lineTo(126, 0);
  ctx.lineTo(2, 0);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates subtly worn zebra crosswalk bar texture with tire scrub streaks and chipped paint edges.
 */
export function createWornCrosswalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c8d1de';
  ctx.fillRect(0, 0, w, h);

  let seed = 4401;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 6; i++) {
    const sx = rand() * w;
    ctx.fillStyle = `rgba(30, 36, 48, ${0.14 + rand() * 0.18})`;
    ctx.fillRect(sx, 0, 2 + rand() * 5, h);
  }

  for (let i = 0; i < 190; i++) {
    const edgeBias = rand() < 0.65 ? (rand() < 0.5 ? rand() * 10 : w - rand() * 10) : rand() * w;
    ctx.fillStyle = 'rgba(26, 32, 44, 0.36)';
    ctx.fillRect(edgeBias, rand() * h, 2 + rand() * 3, 2 + rand() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates subtle painted concrete curb wear texture (weathered stone with scuffed amber curb segments).
 */
export function createCurbWearTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#475061';
  ctx.fillRect(0, 0, w, h);

  let seed = 8821;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let x = 0; x < w; x += 64) {
    ctx.fillStyle = 'rgba(12, 16, 24, 0.52)';
    ctx.fillRect(x, 0, 2, h);
    if (x % 128 === 0) {
      ctx.fillStyle = 'rgba(214, 154, 48, 0.42)';
      ctx.fillRect(x + 2, 0, 62, 18);
    }
  }

  for (let i = 0; i < 48; i++) {
    ctx.fillStyle = 'rgba(16, 20, 28, 0.30)';
    ctx.fillRect(rand() * w, rand() * h, 6 + rand() * 14, 3 + rand() * 6);
  }

  return configureRepeat(new THREE.CanvasTexture(canvas), 8, 1, true, maxAnisotropy);
}

/**
 * Generates glowing neon city billboard signage across 4 distinct district themes.
 */
export function createNeonBillboardTexture(
  style: 0 | 1 | 2 | 3,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const themes = [
    { bg: '#091426', border: '#22d3ee', accent: '#38bdf8', title: 'DISTRICT 04', sub: 'NIGHT LOOP · OPEN' },
    { bg: '#160d24', border: '#f59e0b', accent: '#fbbf24', title: 'MOTOR CLUB', sub: 'E36 · TUNING BAY' },
    { bg: '#091b1e', border: '#2dd4bf', accent: '#5eead4', title: 'HARBOR 24H', sub: 'FUEL · EXPRESS' },
    { bg: '#1b0f18', border: '#fb7185', accent: '#fda4af', title: 'BAYSIDE LINE', sub: 'MIDNIGHT EXPRESS' },
  ];
  const th = themes[style];

  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal neon scan sheen
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, 'rgba(255,255,255,0.06)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  g.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Glowing frame border
  ctx.strokeStyle = th.border;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Accent corner bars
  ctx.fillStyle = th.border;
  ctx.fillRect(24, 30, 10, h - 60);
  ctx.fillRect(w - 34, 30, 10, h - 60);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 54px "Oxanium", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(th.title, w * 0.5, 68);

  ctx.fillStyle = th.accent;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(th.sub, w * 0.5, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates crisp European-style rear license plate texture ("M · E36 04").
 */
export function createE36PlateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 30, 64);
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(15, 22, 6, 0, Math.PI * 2);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('D', 15, 48);

  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 36px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('M·E36 04', 142, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates classic blue-and-white quadrant roundel emblem texture for the E36 hood and trunk.
 */
export function createRoundelTexture(): THREE.CanvasTexture {
  const s = 64;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const c = s / 2;

  ctx.clearRect(0, 0, s, s);
  ctx.beginPath();
  ctx.arc(c, c, 30, 0, Math.PI * 2);
  ctx.fillStyle = '#cbd5e1';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(c, c, 27, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  const r = 18;
  // White base
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  // Blue quadrants (top-left, bottom-right)
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.arc(c, c, r, Math.PI, Math.PI * 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.arc(c, c, r, 0, Math.PI * 0.5);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates authentic street-level glass storefront podium textures (dark bronze mullions,
 * recessed warm-lit shop bays, subtle reflection slashes, and stone kickplate).
 */
export function createStorefrontTextures(
  maxAnisotropy: number
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 128;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const cCtx = cCanvas.getContext('2d')!;

  const eCanvas = document.createElement('canvas');
  eCanvas.width = w;
  eCanvas.height = h;
  const eCtx = eCanvas.getContext('2d')!;

  // Dark slate/bronze structural surround
  cCtx.fillStyle = '#1b2029';
  cCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Granite sidewalk kickplate base
  cCtx.fillStyle = '#2d333d';
  cCtx.fillRect(0, h - 18, w, 18);

  // Top fascia cornice band
  cCtx.fillStyle = '#252b36';
  cCtx.fillRect(0, 0, w, 14);

  const bays = 6;
  const bayW = w / bays;
  const shopTints = [
    { albedo: '#6b533b', glow: '#f5b864' },
    { albedo: '#46586e', glow: '#9ec5e6' },
    { albedo: '#634538', glow: '#e89d54' },
    { albedo: '#232b38', glow: '#0f1724' }, // dark closed shop bay for contrast
    { albedo: '#665a44', glow: '#ffd58a' },
    { albedo: '#3d4f5c', glow: '#8ab4cf' },
  ];

  for (let i = 0; i < bays; i++) {
    const x = i * bayW + 8;
    const bw = bayW - 16;
    const y = 20;
    const bh = h - 42;
    const t = shopTints[i % shopTints.length];

    // Window bay interior gradient
    const g = cCtx.createLinearGradient(x, y, x, y + bh);
    g.addColorStop(0, t.albedo);
    g.addColorStop(1, '#1a202c');
    cCtx.fillStyle = g;
    cCtx.fillRect(x, y, bw, bh);

    // Warm emissive shop glow inside bay (brighter near ceiling lights)
    const eg = eCtx.createLinearGradient(x, y, x, y + bh);
    eg.addColorStop(0, t.glow);
    eg.addColorStop(0.55, t.glow);
    eg.addColorStop(1, '#141414');
    eCtx.fillStyle = eg;
    eCtx.fillRect(x + 2, y + 2, bw - 4, bh - 4);

    // Dark interior counter / display silhouette along lower window
    cCtx.fillStyle = 'rgba(12, 16, 22, 0.55)';
    cCtx.fillRect(x + 4, y + bh * 0.62, bw - 8, bh * 0.38);
    eCtx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    eCtx.fillRect(x + 4, y + bh * 0.62, bw - 8, bh * 0.38);

    // Center aluminum mullion bar & door transom
    cCtx.fillStyle = '#141820';
    cCtx.fillRect(x + bw * 0.5 - 2, y, 4, bh);
    cCtx.fillRect(x, y + 18, bw, 3);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(x + bw * 0.5 - 2, y, 4, bh);
    eCtx.fillRect(x, y + 18, bw, 3);

    // Diagonal glass reflection highlight
    cCtx.fillStyle = 'rgba(220, 235, 255, 0.14)';
    cCtx.beginPath();
    cCtx.moveTo(x + 6, y + bh);
    cCtx.lineTo(x + 22, y);
    cCtx.lineTo(x + 32, y);
    cCtx.lineTo(x + 16, y + bh);
    cCtx.closePath();
    cCtx.fill();

    // Subtle shop doorway handle on alternate bays
    if (i % 2 === 1) {
      cCtx.fillStyle = '#cbd5e1';
      cCtx.fillRect(x + bw * 0.5 + 4, y + bh * 0.52, 2, 14);
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(2, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.repeat.set(2, 1);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap };
}

/**
 * Generates cast-iron storm drain grate texture for street curb gutters.
 */
export function createStormDrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d333d';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#525c6b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // Dark drainage slots
  ctx.fillStyle = '#090c12';
  for (let x = 10; x < w - 10; x += 12) {
    ctx.fillRect(x, 8, 6, h - 16);
  }
  // Center divider rib
  ctx.fillStyle = '#3f4754';
  ctx.fillRect(6, h * 0.5 - 2, w - 12, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates warm golden-ivory Miami Beach sand texture with subtle wind-blown ripples.
 */
export function createSandTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  const hash = (ix: number, iy: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const grain = hash(x, y);
      const ripple = 0.5 + 0.5 * Math.sin((u * 10 + v * 2 + Math.sin(v * Math.PI * 4) * 0.35) * Math.PI * 2);
      const shade = (grain - 0.5) * 20 + (ripple - 0.5) * 16;
      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.max(0, Math.min(255, 198 + shade));
      cImg.data[idx + 1] = Math.max(0, Math.min(255, 173 + shade * 0.92));
      cImg.data[idx + 2] = Math.max(0, Math.min(255, 132 + shade * 0.78));
      cImg.data[idx + 3] = 255;

      const b = Math.max(0, Math.min(255, 128 + (ripple - 0.5) * 65 + (grain - 0.5) * 45));
      bImg.data[idx] = b;
      bImg.data[idx + 1] = b;
      bImg.data[idx + 2] = b;
      bImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return {
    map: configureRepeat(new THREE.CanvasTexture(cCanvas), 8, 18, true, maxAnisotropy),
    bumpMap: configureRepeat(new THREE.CanvasTexture(bCanvas), 8, 18, false, maxAnisotropy),
  };
}

