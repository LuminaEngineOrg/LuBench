export type TexturePattern = 'noise' | 'bricks' | 'checker' | 'wood' | 'scifi-grid' | 'gradient';

export interface ProceduralTextureParams {
  pattern: TexturePattern;
  size: number;
  colorA: string;
  colorB: string;
  scale: number;
  seed: number;
  normalStrength: number;
}

export interface GeneratedTextureMaps {
  albedoDataUrl: string;
  normalDataUrl: string;
  roughnessDataUrl: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;

  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    value += amp * valueNoise(x * freq, y * freq, seed + i * 13);
    freq *= 2;
    amp *= 0.5;
  }
  return value;
}

function sampleHeight(u: number, v: number, params: ProceduralTextureParams): number {
  const s = Math.max(1, params.scale);
  switch (params.pattern) {
    case 'checker': {
      const cx = Math.floor(u * s) % 2;
      const cy = Math.floor(v * s) % 2;
      return cx === cy ? 0.85 : 0.15;
    }
    case 'bricks': {
      const row = Math.floor(v * s * 2);
      const offset = (row % 2) * 0.5;
      const bx = (u * s + offset) % 1;
      const by = (v * s * 2) % 1;
      const mortar = bx < 0.06 || by < 0.1 ? 0.08 : 0.78 + 0.18 * valueNoise(u * s * 4, v * s * 4, params.seed);
      return mortar;
    }
    case 'wood': {
      const n = fbm(u * s * 1.5, v * s * 0.35, params.seed);
      const rings = Math.sin((u * s * 8 + n * 5) * Math.PI);
      return 0.5 + 0.45 * rings;
    }
    case 'scifi-grid': {
      const gx = (u * s) % 1;
      const gy = (v * s) % 1;
      const border = gx < 0.06 || gx > 0.94 || gy < 0.06 || gy > 0.94;
      const accent = gx > 0.44 && gx < 0.56 && gy > 0.44 && gy < 0.56;
      if (border) return 0.12;
      if (accent) return 0.95;
      return 0.42 + 0.12 * hash2D(Math.floor(u * s), Math.floor(v * s), params.seed);
    }
    case 'gradient': {
      return Math.min(1, Math.max(0, u * 0.65 + v * 0.35));
    }
    case 'noise':
    default:
      return fbm(u * s, v * s, params.seed);
  }
}

export function deriveNormalAndRoughnessFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  normalStrength = 2.5
): { normalDataUrl: string; roughnessDataUrl: string } {
  const size = sourceCanvas.width;
  const srcCtx = sourceCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, size, size).data;

  const heights = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const r = srcData[i * 4];
    const g = srcData[i * 4 + 1];
    const b = srcData[i * 4 + 2];
    heights[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const at = (x: number, y: number) => {
    const wx = (x + size) % size;
    const wy = (y + size) % size;
    return heights[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;

      nImg.data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      // Invert height gently for roughness (recesses slightly rougher)
      const rough = Math.round(Math.min(1, Math.max(0.1, 1 - heights[y * size + x] * 0.7)) * 255);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    normalDataUrl: normalCanvas.toDataURL('image/png'),
    roughnessDataUrl: roughCanvas.toDataURL('image/png'),
  };
}

export function generateTextureMaps(params: ProceduralTextureParams): GeneratedTextureMaps {
  if (typeof document === 'undefined') {
    return { albedoDataUrl: '', normalDataUrl: '', roughnessDataUrl: '' };
  }

  const size = params.size;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const [rA, gA, bA] = hexToRgb(params.colorA);
  const [rB, gB, bB] = hexToRgb(params.colorB);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const h = Math.min(1, Math.max(0, sampleHeight(u, v, params)));
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(rA + (rB - rA) * h);
      img.data[idx + 1] = Math.round(gA + (gB - gA) * h);
      img.data[idx + 2] = Math.round(bA + (bB - bA) * h);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const derived = deriveNormalAndRoughnessFromCanvas(canvas, params.normalStrength);

  return {
    albedoDataUrl: canvas.toDataURL('image/png'),
    ...derived,
  };
}

