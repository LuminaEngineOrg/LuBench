export type TextureNodeType =
  | 'perlin'
  | 'voronoi'
  | 'worley'
  | 'brick'
  | 'gradient'
  | 'color'
  | 'blend'
  | 'levels'
  | 'blur'
  | 'warp'
  | 'slopeBlur'
  | 'colorRamp'
  | 'heightToNormal'
  | 'curvature'
  | 'ao'
  | 'output';

export interface NodePortDef {
  id: string;
  label: string;
  kind: 'gray' | 'color' | 'any';
}

export interface TextureNodeDef {
  type: TextureNodeType;
  label: string;
  category: 'Generator' | 'Filter' | 'PBR' | 'Output';
  color: string;
  inputs: NodePortDef[];
  outputs: NodePortDef[];
  defaultParams: Record<string, number | string | boolean>;
}

export interface TextureGraphNode {
  id: string;
  type: TextureNodeType;
  label: string;
  x: number;
  y: number;
  params: Record<string, number | string | boolean>;
}

export interface TextureGraphEdge {
  id: string;
  fromNodeId: string;
  fromPort: string;
  toNodeId: string;
  toPort: string;
}

export interface TextureGraphData {
  name: string;
  nodes: TextureGraphNode[];
  edges: TextureGraphEdge[];
}

export interface EvaluatedPBRChannels {
  size: number;
  albedoDataUrl: string;
  normalDataUrl: string;
  roughnessDataUrl: string;
  metalnessDataUrl: string;
  aoDataUrl: string;
  heightDataUrl: string;
  emissiveDataUrl: string;
  nodePreviews: Record<string, string>;
}

export interface RawChannelBuffers {
  size: number;
  thumbSize: number;
  albedo: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  roughness: Uint8ClampedArray;
  metalness: Uint8ClampedArray;
  ao: Uint8ClampedArray;
  height: Uint8ClampedArray;
  emissive: Uint8ClampedArray;
  nodeThumbs: Record<string, Uint8ClampedArray>;
  elapsedMs: number;
}

/**
 * Returns a deterministic signature of graph topology + node parameters ONLY
 * (ignores node x/y layout positions, labels, and graph name so dragging nodes costs 0ms!).
 */
export function getGraphContentSignature(graph: TextureGraphData): string {
  const nPart = graph.nodes
    .map((n) => `${n.id}:${n.type}:${JSON.stringify(n.params)}`)
    .join('|');
  const ePart = graph.edges
    .map((e) => `${e.fromNodeId}.${e.fromPort}>${e.toNodeId}.${e.toPort}`)
    .sort()
    .join('|');
  return `${nPart}##${ePart}`;
}

export const TEXTURE_NODE_DEFS: Record<TextureNodeType, TextureNodeDef> = {
  perlin: {
    type: 'perlin',
    label: 'Perlin Noise',
    category: 'Generator',
    color: '#3b82f6',
    inputs: [],
    outputs: [{ id: 'out', label: 'Height', kind: 'gray' }],
    defaultParams: { scale: 6, octaves: 4, persistence: 0.5, seed: 11 },
  },
  voronoi: {
    type: 'voronoi',
    label: 'Voronoi / Cellular',
    category: 'Generator',
    color: '#2563eb',
    inputs: [],
    outputs: [{ id: 'out', label: 'Cell', kind: 'gray' }],
    defaultParams: { scale: 6, jitter: 0.85, mode: 'edge', seed: 23 },
  },
  worley: {
    type: 'worley',
    label: 'Worley Noise',
    category: 'Generator',
    color: '#0284c7',
    inputs: [],
    outputs: [{ id: 'out', label: 'Ridge', kind: 'gray' }],
    defaultParams: { scale: 5, power: 1.4, invert: true, seed: 41 },
  },
  brick: {
    type: 'brick',
    label: 'Bricks / Tiles',
    category: 'Generator',
    color: '#0891b2',
    inputs: [],
    outputs: [{ id: 'out', label: 'Height', kind: 'gray' }],
    defaultParams: { rows: 8, cols: 4, offset: 0.5, mortar: 0.06, bevel: 0.06, variation: 0.25, seed: 7 },
  },
  gradient: {
    type: 'gradient',
    label: 'Pattern / Stripes',
    category: 'Generator',
    color: '#0d9488',
    inputs: [],
    outputs: [{ id: 'out', label: 'Mask', kind: 'gray' }],
    defaultParams: { mode: 'stripes', repeat: 6, angle: 0 },
  },
  color: {
    type: 'color',
    label: 'Uniform Color',
    category: 'Generator',
    color: '#6366f1',
    inputs: [],
    outputs: [{ id: 'out', label: 'Color', kind: 'color' }],
    defaultParams: { color: '#6b7280' },
  },
  blend: {
    type: 'blend',
    label: 'Blend',
    category: 'Filter',
    color: '#8b5cf6',
    inputs: [
      { id: 'a', label: 'Base A', kind: 'any' },
      { id: 'b', label: 'Layer B', kind: 'any' },
      { id: 'mask', label: 'Mask', kind: 'gray' },
    ],
    outputs: [{ id: 'out', label: 'Out', kind: 'any' }],
    defaultParams: { mode: 'overlay', opacity: 0.65 },
  },
  levels: {
    type: 'levels',
    label: 'Levels',
    category: 'Filter',
    color: '#a855f7',
    inputs: [{ id: 'src', label: 'Input', kind: 'any' }],
    outputs: [{ id: 'out', label: 'Out', kind: 'any' }],
    defaultParams: { inMin: 0.05, inMax: 0.95, gamma: 1.0, outMin: 0.0, outMax: 1.0, invert: false },
  },
  blur: {
    type: 'blur',
    label: 'Gaussian Blur',
    category: 'Filter',
    color: '#9333ea',
    inputs: [{ id: 'src', label: 'Input', kind: 'any' }],
    outputs: [{ id: 'out', label: 'Out', kind: 'any' }],
    defaultParams: { radius: 2 },
  },
  warp: {
    type: 'warp',
    label: 'Directional Warp',
    category: 'Filter',
    color: '#c026d3',
    inputs: [
      { id: 'src', label: 'Source', kind: 'any' },
      { id: 'warp', label: 'Intensity', kind: 'gray' },
    ],
    outputs: [{ id: 'out', label: 'Out', kind: 'any' }],
    defaultParams: { intensity: 0.08, angle: 35 },
  },
  slopeBlur: {
    type: 'slopeBlur',
    label: 'Slope Blur',
    category: 'Filter',
    color: '#db2777',
    inputs: [
      { id: 'src', label: 'Source', kind: 'any' },
      { id: 'slope', label: 'Slope', kind: 'gray' },
    ],
    outputs: [{ id: 'out', label: 'Out', kind: 'any' }],
    defaultParams: { intensity: 0.04, samples: 6, mode: 'min' },
  },
  colorRamp: {
    type: 'colorRamp',
    label: 'Color Ramp',
    category: 'Filter',
    color: '#ec4899',
    inputs: [{ id: 'src', label: 'Height', kind: 'gray' }],
    outputs: [{ id: 'out', label: 'Color', kind: 'color' }],
    defaultParams: { colorA: '#23272f', colorB: '#6d4c3d', colorC: '#d2b49c', midPos: 0.5 },
  },
  heightToNormal: {
    type: 'heightToNormal',
    label: 'Height → Normal',
    category: 'PBR',
    color: '#10b981',
    inputs: [{ id: 'src', label: 'Height', kind: 'gray' }],
    outputs: [{ id: 'out', label: 'Normal', kind: 'color' }],
    defaultParams: { strength: 3.0, flipY: false },
  },
  curvature: {
    type: 'curvature',
    label: 'Curvature',
    category: 'PBR',
    color: '#059669',
    inputs: [{ id: 'src', label: 'Height', kind: 'gray' }],
    outputs: [{ id: 'out', label: 'Curv', kind: 'gray' }],
    defaultParams: { strength: 3.2, radius: 1 },
  },
  ao: {
    type: 'ao',
    label: 'Ambient Occlusion',
    category: 'PBR',
    color: '#14b8a6',
    inputs: [{ id: 'src', label: 'Height', kind: 'gray' }],
    outputs: [{ id: 'out', label: 'AO', kind: 'gray' }],
    defaultParams: { radius: 6, intensity: 1.6 },
  },
  output: {
    type: 'output',
    label: 'PBR Material Output',
    category: 'Output',
    color: '#f59e0b',
    inputs: [
      { id: 'albedo', label: 'Albedo', kind: 'color' },
      { id: 'normal', label: 'Normal', kind: 'color' },
      { id: 'roughness', label: 'Roughness', kind: 'gray' },
      { id: 'metalness', label: 'Metalness', kind: 'gray' },
      { id: 'ao', label: 'AO', kind: 'gray' },
      { id: 'height', label: 'Height', kind: 'gray' },
      { id: 'emissive', label: 'Emissive', kind: 'color' },
    ],
    outputs: [],
    defaultParams: {},
  },
};

// Internal pixel buffer: RGBA float [0..1], length = size * size * 4
type PixelBuffer = Float32Array;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = (hex || '#808080').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full, 16) || 0;
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

const GRAD_LUT_SIZE = 256;
const GRAD_COS = new Float32Array(GRAD_LUT_SIZE);
const GRAD_SIN = new Float32Array(GRAD_LUT_SIZE);
for (let i = 0; i < GRAD_LUT_SIZE; i++) {
  const ang = (i / GRAD_LUT_SIZE) * Math.PI * 2;
  GRAD_COS[i] = Math.cos(ang);
  GRAD_SIN[i] = Math.sin(ang);
}

function hash2Byte(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 24) & 255;
}

function hash2Int(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function modInt(n: number, m: number): number {
  const r = n % m;
  return r < 0 ? r + m : r;
}

function periodicGradDot(ix: number, iy: number, period: number, dx: number, dy: number, seed: number): number {
  const wx = ix >= 0 ? ix % period : ((ix % period) + period) % period;
  const wy = iy >= 0 ? iy % period : ((iy % period) + period) % period;
  const gi = hash2Byte(wx, wy, seed);
  return GRAD_COS[gi] * dx + GRAD_SIN[gi] * dy;
}

function extractLuminanceGrid(src: PixelBuffer, size: number): Float32Array {
  const count = size * size;
  const lum = new Float32Array(count);
  for (let i = 0, s = 0; i < count; i++, s += 4) {
    lum[i] = src[s] * 0.299 + src[s + 1] * 0.587 + src[s + 2] * 0.114;
  }
  return lum;
}

function periodicPerlin(u: number, v: number, period: number, seed: number): number {
  const p = Math.max(1, Math.round(period));
  const x = u * p;
  const y = v * p;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const n00 = periodicGradDot(ix, iy, p, fx, fy, seed);
  const n10 = periodicGradDot(ix + 1, iy, p, fx - 1, fy, seed);
  const n01 = periodicGradDot(ix, iy + 1, p, fx, fy - 1, seed);
  const n11 = periodicGradDot(ix + 1, iy + 1, p, fx - 1, fy - 1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return clamp01(0.5 + 0.72 * (nx0 + (nx1 - nx0) * sy));
}

function makeSolidBuffer(size: number, r: number, g: number, b: number): PixelBuffer {
  const buf = new Float32Array(size * size * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = 1;
  }
  return buf;
}

function sampleBilinear(buf: PixelBuffer, size: number, u: number, v: number, out: [number, number, number]) {
  const x = (((u % 1) + 1) % 1) * size;
  const y = (((v % 1) + 1) % 1) * size;
  const x0 = Math.floor(x) % size;
  const y0 = Math.floor(y) % size;
  const x1 = (x0 + 1) % size;
  const y1 = (y0 + 1) % size;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);

  const i00 = (y0 * size + x0) * 4;
  const i10 = (y0 * size + x1) * 4;
  const i01 = (y1 * size + x0) * 4;
  const i11 = (y1 * size + x1) * 4;

  for (let c = 0; c < 3; c++) {
    const top = buf[i00 + c] + (buf[i10 + c] - buf[i00 + c]) * fx;
    const bot = buf[i01 + c] + (buf[i11 + c] - buf[i01 + c]) * fx;
    out[c] = top + (bot - top) * fy;
  }
}

function luminanceAt(buf: PixelBuffer, idx: number): number {
  return buf[idx] * 0.299 + buf[idx + 1] * 0.587 + buf[idx + 2] * 0.114;
}

function evalNode(
  node: TextureGraphNode,
  size: number,
  inputs: Record<string, PixelBuffer | undefined>
): PixelBuffer {
  const count = size * size;
  const out = new Float32Array(count * 4);
  const p = node.params;

  switch (node.type) {
    case 'color': {
      const [r, g, b] = hexToRgb01(String(p.color ?? '#808080'));
      return makeSolidBuffer(size, r, g, b);
    }

    case 'perlin': {
      const scale = Math.max(1, Math.round(Number(p.scale ?? 6)));
      const octaves = Math.max(1, Math.min(7, Math.round(Number(p.octaves ?? 4))));
      const pers = Math.max(0.1, Math.min(0.9, Number(p.persistence ?? 0.5)));
      const seed = Math.round(Number(p.seed ?? 11));

      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          let sum = 0;
          let amp = 1;
          let norm = 0;
          let freq = scale;
          for (let o = 0; o < octaves; o++) {
            sum += periodicPerlin(u, v, freq, seed + o * 31) * amp;
            norm += amp;
            amp *= pers;
            freq *= 2;
          }
          const h = clamp01(sum / norm);
          const idx = (y * size + x) * 4;
          out[idx] = h;
          out[idx + 1] = h;
          out[idx + 2] = h;
          out[idx + 3] = 1;
        }
      }
      return out;
    }

    case 'voronoi':
    case 'worley': {
      const scale = Math.max(1, Math.round(Number(p.scale ?? 6)));
      const jitter = node.type === 'worley' ? 0.92 : Math.max(0, Math.min(1, Number(p.jitter ?? 0.85)));
      const mode = node.type === 'worley' ? 'f1' : String(p.mode ?? 'edge');
      const power = Number(p.power ?? 1.4);
      const invert = node.type === 'worley' ? Boolean(p.invert ?? true) : false;
      const seed = Math.round(Number(p.seed ?? 23));

      // Precompute periodic cell feature points
      const ptsX = new Float32Array(scale * scale);
      const ptsY = new Float32Array(scale * scale);
      const cellVal = new Float32Array(scale * scale);
      for (let cy = 0; cy < scale; cy++) {
        for (let cx = 0; cx < scale; cx++) {
          const ci = cy * scale + cx;
          ptsX[ci] = 0.5 + (hash2Int(cx, cy, seed) - 0.5) * jitter;
          ptsY[ci] = 0.5 + (hash2Int(cx, cy, seed + 97) - 0.5) * jitter;
          cellVal[ci] = hash2Int(cx, cy, seed + 211);
        }
      }

      for (let y = 0; y < size; y++) {
        const fy = (y / size) * scale;
        const iy = Math.floor(fy);
        const ly = fy - iy;
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * scale;
          const ix = Math.floor(fx);
          const lx = fx - ix;

          let f1 = 1e9;
          let f2 = 1e9;
          let bestCell = 0;

          for (let oy = -1; oy <= 1; oy++) {
            const wy = modInt(iy + oy, scale);
            for (let ox = -1; ox <= 1; ox++) {
              const wx = modInt(ix + ox, scale);
              const ci = wy * scale + wx;
              const dx = ox + ptsX[ci] - lx;
              const dy = oy + ptsY[ci] - ly;
              const d = Math.hypot(dx, dy);
              if (d < f1) {
                f2 = f1;
                f1 = d;
                bestCell = cellVal[ci];
              } else if (d < f2) {
                f2 = d;
              }
            }
          }

          let val = 0;
          if (mode === 'f1') val = clamp01(f1);
          else if (mode === 'f2') val = clamp01(f2 * 0.7);
          else if (mode === 'cell') val = bestCell;
          else val = clamp01((f2 - f1) * 1.8); // edge distance

          if (node.type === 'worley') {
            val = Math.pow(clamp01(invert ? 1 - val : val), power);
          }

          const idx = (y * size + x) * 4;
          out[idx] = val;
          out[idx + 1] = val;
          out[idx + 2] = val;
          out[idx + 3] = 1;
        }
      }
      return out;
    }

    case 'brick': {
      const rows = Math.max(1, Math.round(Number(p.rows ?? 8)));
      const cols = Math.max(1, Math.round(Number(p.cols ?? 4)));
      const offset = Number(p.offset ?? 0.5);
      const mortar = Math.max(0.005, Math.min(0.35, Number(p.mortar ?? 0.06)));
      const bevel = Math.max(0.005, Math.min(0.4, Number(p.bevel ?? 0.06)));
      const variation = Math.max(0, Math.min(1, Number(p.variation ?? 0.25)));
      const seed = Math.round(Number(p.seed ?? 7));

      for (let y = 0; y < size; y++) {
        const v = (y / size) * rows;
        const row = Math.floor(v);
        const lv = v - row;
        const rowShift = (row % 2) * offset;
        for (let x = 0; x < size; x++) {
          const u = (x / size) * cols + rowShift;
          const col = modInt(Math.floor(u), cols);
          const lu = u - Math.floor(u);

          const distX = Math.min(lu, 1 - lu);
          const distY = Math.min(lv, 1 - lv);
          const mx = mortar * 0.5;
          const my = mortar * 0.5 * (rows / cols);
          const bx = Math.min(1, Math.max(0, (distX - mx) / Math.max(1e-4, bevel)));
          const by = Math.min(1, Math.max(0, (distY - my) / Math.max(1e-4, bevel * (rows / cols))));
          const shape = Math.min(bx, by);
          const smooth = shape * shape * (3 - 2 * shape);
          const cellTone = 1 - variation * hash2Int(col, modInt(row, rows), seed);
          const h = clamp01(0.06 + smooth * 0.92 * cellTone);
          const idx = (y * size + x) * 4;
          out[idx] = h;
          out[idx + 1] = h;
          out[idx + 2] = h;
          out[idx + 3] = 1;
        }
      }
      return out;
    }

    case 'gradient': {
      const mode = String(p.mode ?? 'stripes');
      const repeat = Math.max(1, Math.round(Number(p.repeat ?? 6)));
      const rad = (Number(p.angle ?? 0) * Math.PI) / 180;
      const ca = Math.cos(rad);
      const sa = Math.sin(rad);

      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          let h = 0;
          if (mode === 'radial') {
            const dx = (u - 0.5) * 2;
            const dy = (v - 0.5) * 2;
            h = clamp01(1 - Math.hypot(dx, dy));
          } else if (mode === 'checker') {
            const cx = Math.floor(u * repeat) % 2;
            const cy = Math.floor(v * repeat) % 2;
            h = cx === cy ? 0.9 : 0.1;
          } else if (mode === 'linear') {
            const proj = (u - 0.5) * ca + (v - 0.5) * sa + 0.5;
            h = clamp01(proj);
          } else {
            // tileable stripes
            const proj = u * Math.round(ca * repeat) + v * Math.round(sa * repeat || (Math.abs(ca) < 0.01 ? repeat : 0));
            const t = Math.sin(proj * Math.PI * 2);
            h = 0.5 + 0.5 * t;
          }
          const idx = (y * size + x) * 4;
          out[idx] = h;
          out[idx + 1] = h;
          out[idx + 2] = h;
          out[idx + 3] = 1;
        }
      }
      return out;
    }

    case 'blend': {
      const a = inputs.a ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const b = inputs.b ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const mask = inputs.mask;
      const mode = String(p.mode ?? 'overlay');
      const opacity = clamp01(Number(p.opacity ?? 0.65));

      for (let i = 0; i < count * 4; i += 4) {
        const m = mask ? luminanceAt(mask, i) * opacity : opacity;
        for (let c = 0; c < 3; c++) {
          const va = a[i + c];
          const vb = b[i + c];
          let res = vb;
          if (mode === 'multiply') res = va * vb;
          else if (mode === 'screen') res = 1 - (1 - va) * (1 - vb);
          else if (mode === 'overlay') res = va < 0.5 ? 2 * va * vb : 1 - 2 * (1 - va) * (1 - vb);
          else if (mode === 'add') res = clamp01(va + vb);
          else if (mode === 'subtract') res = clamp01(va - vb);
          else if (mode === 'min') res = Math.min(va, vb);
          else if (mode === 'max') res = Math.max(va, vb);
          out[i + c] = clamp01(va + (res - va) * m);
        }
        out[i + 3] = 1;
      }
      return out;
    }

    case 'levels': {
      const src = inputs.src ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const inMin = Number(p.inMin ?? 0.05);
      const inMax = Math.max(inMin + 0.001, Number(p.inMax ?? 0.95));
      const gamma = Math.max(0.1, Number(p.gamma ?? 1.0));
      const outMin = Number(p.outMin ?? 0.0);
      const outMax = Number(p.outMax ?? 1.0);
      const invert = Boolean(p.invert ?? false);

      for (let i = 0; i < count * 4; i += 4) {
        for (let c = 0; c < 3; c++) {
          let v = clamp01((src[i + c] - inMin) / (inMax - inMin));
          v = Math.pow(v, 1 / gamma);
          if (invert) v = 1 - v;
          out[i + c] = clamp01(outMin + v * (outMax - outMin));
        }
        out[i + 3] = 1;
      }
      return out;
    }

    case 'blur': {
      const src = inputs.src ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const radius = Math.max(1, Math.min(16, Math.round(Number(p.radius ?? 2) * (size / 256))));
      const tmp = new Float32Array(count * 4);
      const weights = new Float32Array(radius * 2 + 1);
      const sigma = Math.max(0.8, radius * 0.5);
      let wSum = 0;
      for (let k = -radius; k <= radius; k++) {
        const w = Math.exp(-(k * k) / (2 * sigma * sigma));
        weights[k + radius] = w;
        wSum += w;
      }
      for (let k = 0; k < weights.length; k++) weights[k] /= wSum;

      // Horizontal pass (tileable wrap)
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          let r = 0, g = 0, b = 0;
          for (let k = -radius; k <= radius; k++) {
            const wx = modInt(x + k, size);
            const si = (y * size + wx) * 4;
            const w = weights[k + radius];
            r += src[si] * w;
            g += src[si + 1] * w;
            b += src[si + 2] * w;
          }
          const di = (y * size + x) * 4;
          tmp[di] = r; tmp[di + 1] = g; tmp[di + 2] = b; tmp[di + 3] = 1;
        }
      }
      // Vertical pass (tileable wrap)
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          let r = 0, g = 0, b = 0;
          for (let k = -radius; k <= radius; k++) {
            const wy = modInt(y + k, size);
            const si = (wy * size + x) * 4;
            const w = weights[k + radius];
            r += tmp[si] * w;
            g += tmp[si + 1] * w;
            b += tmp[si + 2] * w;
          }
          const di = (y * size + x) * 4;
          out[di] = r; out[di + 1] = g; out[di + 2] = b; out[di + 3] = 1;
        }
      }
      return out;
    }

    case 'warp': {
      const src = inputs.src ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const warpMap = inputs.warp;
      if (!warpMap) return new Float32Array(src);
      const intensity = Number(p.intensity ?? 0.08);
      const rad = (Number(p.angle ?? 35) * Math.PI) / 180;
      const dxDir = Math.cos(rad);
      const dyDir = Math.sin(rad);
      const rgb: [number, number, number] = [0, 0, 0];

      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const idx = (y * size + x) * 4;
          const wv = (luminanceAt(warpMap, idx) - 0.5) * intensity;
          sampleBilinear(src, size, u + dxDir * wv, v + dyDir * wv, rgb);
          out[idx] = rgb[0];
          out[idx + 1] = rgb[1];
          out[idx + 2] = rgb[2];
          out[idx + 3] = 1;
        }
      }
      return out;
    }

    case 'slopeBlur': {
      const src = inputs.src ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const slopeMap = inputs.slope;
      if (!slopeMap) return new Float32Array(src);
      const intensity = Number(p.intensity ?? 0.04);
      const samples = Math.max(2, Math.min(12, Math.round(Number(p.samples ?? 6))));
      const mode = String(p.mode ?? 'min');
      const rgb: [number, number, number] = [0, 0, 0];

      for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const xm = modInt(x - 1, size);
          const xp = modInt(x + 1, size);
          const ym = modInt(y - 1, size);
          const yp = modInt(y + 1, size);
          const gx = luminanceAt(slopeMap, (y * size + xp) * 4) - luminanceAt(slopeMap, (y * size + xm) * 4);
          const gy = luminanceAt(slopeMap, (yp * size + x) * 4) - luminanceAt(slopeMap, (ym * size + x) * 4);
          const idx = (y * size + x) * 4;
          let accR = src[idx], accG = src[idx + 1], accB = src[idx + 2];

          for (let s = 1; s <= samples; s++) {
            const step = (s / samples) * intensity;
            sampleBilinear(src, size, u + gx * step, v + gy * step, rgb);
            if (mode === 'min') {
              accR = Math.min(accR, rgb[0]);
              accG = Math.min(accG, rgb[1]);
              accB = Math.min(accB, rgb[2]);
            } else if (mode === 'max') {
              accR = Math.max(accR, rgb[0]);
              accG = Math.max(accG, rgb[1]);
              accB = Math.max(accB, rgb[2]);
            } else {
              accR += rgb[0];
              accG += rgb[1];
              accB += rgb[2];
            }
          }
          if (mode === 'blur') {
            const div = samples + 1;
            accR /= div; accG /= div; accB /= div;
          }
          out[idx] = accR; out[idx + 1] = accG; out[idx + 2] = accB; out[idx + 3] = 1;
        }
      }
      return out;
    }

    case 'colorRamp': {
      const src = inputs.src ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const [rA, gA, bA] = hexToRgb01(String(p.colorA ?? '#23272f'));
      const [rB, gB, bB] = hexToRgb01(String(p.colorB ?? '#6d4c3d'));
      const [rC, gC, bC] = hexToRgb01(String(p.colorC ?? '#d2b49c'));
      const mid = Math.max(0.05, Math.min(0.95, Number(p.midPos ?? 0.5)));

      for (let i = 0; i < count * 4; i += 4) {
        const t = luminanceAt(src, i);
        if (t <= mid) {
          const lt = t / mid;
          out[i] = rA + (rB - rA) * lt;
          out[i + 1] = gA + (gB - gA) * lt;
          out[i + 2] = bA + (bB - bA) * lt;
        } else {
          const lt = (t - mid) / (1 - mid);
          out[i] = rB + (rC - rB) * lt;
          out[i + 1] = gB + (gC - gB) * lt;
          out[i + 2] = bB + (bC - bB) * lt;
        }
        out[i + 3] = 1;
      }
      return out;
    }

    case 'heightToNormal': {
      const src = inputs.src ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const strength = Number(p.strength ?? 3.0);
      const flipSign = Boolean(p.flipY ?? false) ? -strength : strength;
      const lum = extractLuminanceGrid(src, size);

      for (let y = 0; y < size; y++) {
        const ym = (y === 0 ? size - 1 : y - 1) * size;
        const yc = y * size;
        const yp = (y === size - 1 ? 0 : y + 1) * size;
        for (let x = 0; x < size; x++) {
          const xm = x === 0 ? size - 1 : x - 1;
          const xp = x === size - 1 ? 0 : x + 1;
          const tl = lum[ym + xm], t = lum[ym + x], tr = lum[ym + xp];
          const l = lum[yc + xm], r = lum[yc + xp];
          const bl = lum[yp + xm], b = lum[yp + x], br = lum[yp + xp];
          const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
          const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * flipSign;
          const invLen = 0.5 / (Math.sqrt(dx * dx + dy * dy + 1) || 1);
          const idx = (yc + x) * 4;
          out[idx] = -dx * invLen + 0.5;
          out[idx + 1] = -dy * invLen + 0.5;
          out[idx + 2] = invLen + 0.5;
          out[idx + 3] = 1;
        }
      }
      return out;
    }

    case 'curvature': {
      const src = inputs.src ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const strength = Number(p.strength ?? 3.2);
      const rad = Math.max(1, Math.min(8, Math.round(Number(p.radius ?? 1) * (size / 256))));
      const lum = extractLuminanceGrid(src, size);

      for (let y = 0; y < size; y++) {
        const ym = modInt(y - rad, size) * size;
        const yc = y * size;
        const yp = modInt(y + rad, size) * size;
        for (let x = 0; x < size; x++) {
          const xm = modInt(x - rad, size);
          const xp = modInt(x + rad, size);
          const c = lum[yc + x];
          const avg = (lum[yc + xm] + lum[yc + xp] + lum[ym + x] + lum[yp + x]) * 0.25;
          const curv = clamp01(0.5 + (c - avg) * strength);
          const idx = (yc + x) * 4;
          out[idx] = curv;
          out[idx + 1] = curv;
          out[idx + 2] = curv;
          out[idx + 3] = 1;
        }
      }
      return out;
    }

    case 'ao': {
      const src = inputs.src ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
      const radius = Math.max(2, Math.min(20, Math.round(Number(p.radius ?? 6) * (size / 256))));
      const intensity = Number(p.intensity ?? 1.6);
      const lum = extractLuminanceGrid(src, size);
      const dirs = 8;
      const steps = 4;

      // Precompute integer sample offsets & inverse distance weights outside pixel loop
      const offX = new Int32Array(dirs * steps);
      const offY = new Int32Array(dirs * steps);
      const invW = new Float32Array(steps);
      for (let s = 0; s < steps; s++) {
        invW[s] = 1 / ((s + 1) / steps + 0.35);
      }
      for (let d = 0; d < dirs; d++) {
        const ang = (d / dirs) * Math.PI * 2;
        const cx = Math.cos(ang);
        const cy = Math.sin(ang);
        for (let s = 0; s < steps; s++) {
          const dist = ((s + 1) / steps) * radius;
          offX[d * steps + s] = Math.round(cx * dist);
          offY[d * steps + s] = Math.round(cy * dist);
        }
      }

      const invDirs = 1 / dirs;
      for (let y = 0; y < size; y++) {
        const rowOff = y * size;
        for (let x = 0; x < size; x++) {
          const h0 = lum[rowOff + x];
          let occ = 0;
          for (let d = 0; d < dirs; d++) {
            const base = d * steps;
            let maxHorizon = 0;
            for (let s = 0; s < steps; s++) {
              let sx = x + offX[base + s];
              if (sx < 0) sx += size; else if (sx >= size) sx -= size;
              let sy = y + offY[base + s];
              if (sy < 0) sy += size; else if (sy >= size) sy -= size;
              const diff = lum[sy * size + sx] - h0;
              if (diff > 0) {
                const elev = diff * invW[s];
                if (elev > maxHorizon) maxHorizon = elev;
              }
            }
            const dirOcc = maxHorizon * intensity;
            occ += dirOcc > 1 ? 1 : dirOcc;
          }
          const ao = clamp01(1 - occ * invDirs);
          const idx = (rowOff + x) * 4;
          out[idx] = ao;
          out[idx + 1] = ao;
          out[idx + 2] = ao;
          out[idx + 3] = 1;
        }
      }
      return out;
    }

    default:
      return makeSolidBuffer(size, 0.5, 0.5, 0.5);
  }
}

function floatBufferToRgba(buf: PixelBuffer, size: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    const r = buf[i];
    const g = buf[i + 1];
    const b = buf[i + 2];
    rgba[i] = r <= 0 ? 0 : r >= 1 ? 255 : (r * 255 + 0.5) | 0;
    rgba[i + 1] = g <= 0 ? 0 : g >= 1 ? 255 : (g * 255 + 0.5) | 0;
    rgba[i + 2] = b <= 0 ? 0 : b >= 1 ? 255 : (b * 255 + 0.5) | 0;
    rgba[i + 3] = 255;
  }
  return rgba;
}

function downsampleToThumbRgba(buf: PixelBuffer, size: number, thumbSize: number): Uint8ClampedArray {
  if (thumbSize >= size) return floatBufferToRgba(buf, size);
  const rgba = new Uint8ClampedArray(thumbSize * thumbSize * 4);
  const ratio = size / thumbSize;
  for (let y = 0; y < thumbSize; y++) {
    const sy = ((y * ratio) | 0) * size;
    for (let x = 0; x < thumbSize; x++) {
      const si = (sy + ((x * ratio) | 0)) * 4;
      const di = (y * thumbSize + x) * 4;
      const r = buf[si], g = buf[si + 1], b = buf[si + 2];
      rgba[di] = r <= 0 ? 0 : r >= 1 ? 255 : (r * 255 + 0.5) | 0;
      rgba[di + 1] = g <= 0 ? 0 : g >= 1 ? 255 : (g * 255 + 0.5) | 0;
      rgba[di + 2] = b <= 0 ? 0 : b >= 1 ? 255 : (b * 255 + 0.5) | 0;
      rgba[di + 3] = 255;
    }
  }
  return rgba;
}

export function rgbaBufferToDataUrl(rgba: Uint8ClampedArray, size: number): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  img.data.set(rgba);
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Incremental LRU node buffer cache so tweaking a downstream node reuses all unchanged upstream nodes in 0ms!
 */
export class TextureGraphCache {
  private map = new Map<string, PixelBuffer>();
  private maxEntries: number;

  constructor(maxEntries = 48) {
    this.maxEntries = maxEntries;
  }

  get(key: string): PixelBuffer | undefined {
    const v = this.map.get(key);
    if (v) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }

  set(key: string, buf: PixelBuffer) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, buf);
    while (this.map.size > this.maxEntries) {
      const firstKey = this.map.keys().next().value;
      if (firstKey !== undefined) this.map.delete(firstKey);
      else break;
    }
  }

  clear() {
    this.map.clear();
  }
}

/**
 * DOM-free fast evaluator (runs inside Web Worker or main thread) returning raw RGBA Uint8ClampedArrays.
 */
export function evaluateTextureGraphRaw(
  graph: TextureGraphData,
  size = 128,
  includeThumbs = true,
  persistentCache?: TextureGraphCache,
  onProgress?: (percent: number, nodeLabel: string) => void
): RawChannelBuffers {
  const t0 = performance.now();
  const nodeMap = new Map<string, TextureGraphNode>();
  for (const n of graph.nodes) nodeMap.set(n.id, n);

  const localCache = new Map<string, { buf: PixelBuffer; hash: string }>();
  const visiting = new Set<string>();
  const nonOutputCount = Math.max(1, graph.nodes.filter((n) => n.type !== 'output').length);
  let evaluatedCount = 0;

  const computeNode = (nodeId: string): { buf: PixelBuffer; hash: string } => {
    const existing = localCache.get(nodeId);
    if (existing) return existing;
    if (visiting.has(nodeId)) {
      return { buf: makeSolidBuffer(size, 0.5, 0.5, 0.5), hash: `cycle_${size}` };
    }
    visiting.add(nodeId);

    const node = nodeMap.get(nodeId);
    if (!node) {
      visiting.delete(nodeId);
      return { buf: makeSolidBuffer(size, 0.5, 0.5, 0.5), hash: `missing_${size}` };
    }

    const inputBuffers: Record<string, PixelBuffer | undefined> = {};
    const inputHashParts: string[] = [];
    for (const edge of graph.edges) {
      if (edge.toNodeId === nodeId) {
        const res = computeNode(edge.fromNodeId);
        inputBuffers[edge.toPort] = res.buf;
        inputHashParts.push(`${edge.toPort}=${res.hash}`);
      }
    }
    inputHashParts.sort();
    const contentHash = `${size}|${node.type}|${JSON.stringify(node.params)}|${inputHashParts.join(',')}`;

    let buf = persistentCache?.get(contentHash);
    if (!buf) {
      buf = evalNode(node, size, inputBuffers);
      persistentCache?.set(contentHash, buf);
    }

    evaluatedCount++;
    if (onProgress) {
      onProgress(Math.min(95, Math.round((evaluatedCount / nonOutputCount) * 90)), node.label);
    }

    const entry = { buf, hash: contentHash };
    localCache.set(nodeId, entry);
    visiting.delete(nodeId);
    return entry;
  };

  for (const n of graph.nodes) {
    if (n.type !== 'output') {
      computeNode(n.id);
    }
  }

  const outNode = graph.nodes.find((n) => n.type === 'output');
  const getOutInput = (port: string): PixelBuffer | undefined => {
    if (!outNode) return undefined;
    const edge = graph.edges.find((e) => e.toNodeId === outNode.id && e.toPort === port);
    return edge ? computeNode(edge.fromNodeId).buf : undefined;
  };

  const heightBuf = getOutInput('height') ?? makeSolidBuffer(size, 0.5, 0.5, 0.5);
  const albedoBuf = getOutInput('albedo') ?? heightBuf;
  const normalBuf = getOutInput('normal') ?? makeSolidBuffer(size, 0.5, 0.5, 1.0);
  const roughBuf = getOutInput('roughness') ?? makeSolidBuffer(size, 0.55, 0.55, 0.55);
  const metalBuf = getOutInput('metalness') ?? makeSolidBuffer(size, 0.0, 0.0, 0.0);
  const aoBuf = getOutInput('ao') ?? makeSolidBuffer(size, 1.0, 1.0, 1.0);
  const emissiveBuf = getOutInput('emissive') ?? makeSolidBuffer(size, 0.0, 0.0, 0.0);

  const thumbSize = Math.min(64, size);
  const nodeThumbs: Record<string, Uint8ClampedArray> = {};
  if (includeThumbs) {
    for (const n of graph.nodes) {
      if (n.type === 'output') continue;
      const entry = localCache.get(n.id);
      if (entry) {
        nodeThumbs[n.id] = downsampleToThumbRgba(entry.buf, size, thumbSize);
      }
    }
  }

  if (onProgress) onProgress(100, 'Done');

  return {
    size,
    thumbSize,
    albedo: floatBufferToRgba(albedoBuf, size),
    normal: floatBufferToRgba(normalBuf, size),
    roughness: floatBufferToRgba(roughBuf, size),
    metalness: floatBufferToRgba(metalBuf, size),
    ao: floatBufferToRgba(aoBuf, size),
    height: floatBufferToRgba(heightBuf, size),
    emissive: floatBufferToRgba(emissiveBuf, size),
    nodeThumbs,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

/**
 * Evaluates a TextureGraphData DAG and outputs all 7 PBR channels as PNG data URLs.
 */
export function evaluateTextureGraph(
  graph: TextureGraphData,
  size = 256,
  includeNodePreviews = true
): EvaluatedPBRChannels {
  const raw = evaluateTextureGraphRaw(graph, size, includeNodePreviews);
  const nodePreviews: Record<string, string> = {};
  if (includeNodePreviews) {
    for (const [id, thumb] of Object.entries(raw.nodeThumbs)) {
      nodePreviews[id] = rgbaBufferToDataUrl(thumb, raw.thumbSize);
    }
  }
  return {
    size,
    albedoDataUrl: rgbaBufferToDataUrl(raw.albedo, size),
    normalDataUrl: rgbaBufferToDataUrl(raw.normal, size),
    roughnessDataUrl: rgbaBufferToDataUrl(raw.roughness, size),
    metalnessDataUrl: rgbaBufferToDataUrl(raw.metalness, size),
    aoDataUrl: rgbaBufferToDataUrl(raw.ao, size),
    heightDataUrl: rgbaBufferToDataUrl(raw.height, size),
    emissiveDataUrl: rgbaBufferToDataUrl(raw.emissive, size),
    nodePreviews,
  };
}

export const TEXTURE_GRAPH_PRESETS: { id: string; label: string; graph: TextureGraphData }[] = [
  {
    id: 'weathered-stone',
    label: 'Weathered Stone Bricks',
    graph: {
      name: 'Weathered_Stone_PBR',
      nodes: [
        { id: 'n_brick', type: 'brick', label: 'Stone Blocks', x: 30, y: 40, params: { rows: 6, cols: 3, offset: 0.5, mortar: 0.07, bevel: 0.07, variation: 0.3, seed: 12 } },
        { id: 'n_perlin', type: 'perlin', label: 'Surface Grain', x: 30, y: 240, params: { scale: 8, octaves: 5, persistence: 0.55, seed: 19 } },
        { id: 'n_slope', type: 'slopeBlur', label: 'Chipped Edges', x: 260, y: 60, params: { intensity: 0.035, samples: 6, mode: 'min' } },
        { id: 'n_blend', type: 'blend', label: 'Combined Height', x: 470, y: 120, params: { mode: 'overlay', opacity: 0.42 } },
        { id: 'n_ramp', type: 'colorRamp', label: 'Stone Albedo', x: 700, y: 20, params: { colorA: '#262320', colorB: '#7a685b', colorC: '#b8a99a', midPos: 0.52 } },
        { id: 'n_norm', type: 'heightToNormal', label: 'Height → Normal', x: 700, y: 185, params: { strength: 3.4, flipY: false } },
        { id: 'n_rough', type: 'levels', label: 'Roughness Map', x: 700, y: 315, params: { inMin: 0.1, inMax: 0.9, gamma: 1.0, outMin: 0.42, outMax: 0.94, invert: true } },
        { id: 'n_ao', type: 'ao', label: 'Mortar AO', x: 700, y: 445, params: { radius: 7, intensity: 1.8 } },
        { id: 'n_out', type: 'output', label: 'PBR Output', x: 960, y: 140, params: {} },
      ],
      edges: [
        { id: 'e1', fromNodeId: 'n_brick', fromPort: 'out', toNodeId: 'n_slope', toPort: 'src' },
        { id: 'e2', fromNodeId: 'n_perlin', fromPort: 'out', toNodeId: 'n_slope', toPort: 'slope' },
        { id: 'e3', fromNodeId: 'n_slope', fromPort: 'out', toNodeId: 'n_blend', toPort: 'a' },
        { id: 'e4', fromNodeId: 'n_perlin', fromPort: 'out', toNodeId: 'n_blend', toPort: 'b' },
        { id: 'e5', fromNodeId: 'n_blend', fromPort: 'out', toNodeId: 'n_ramp', toPort: 'src' },
        { id: 'e6', fromNodeId: 'n_blend', fromPort: 'out', toNodeId: 'n_norm', toPort: 'src' },
        { id: 'e7', fromNodeId: 'n_blend', fromPort: 'out', toNodeId: 'n_rough', toPort: 'src' },
        { id: 'e8', fromNodeId: 'n_blend', fromPort: 'out', toNodeId: 'n_ao', toPort: 'src' },
        { id: 'e9', fromNodeId: 'n_ramp', fromPort: 'out', toNodeId: 'n_out', toPort: 'albedo' },
        { id: 'e10', fromNodeId: 'n_norm', fromPort: 'out', toNodeId: 'n_out', toPort: 'normal' },
        { id: 'e11', fromNodeId: 'n_rough', fromPort: 'out', toNodeId: 'n_out', toPort: 'roughness' },
        { id: 'e12', fromNodeId: 'n_ao', fromPort: 'out', toNodeId: 'n_out', toPort: 'ao' },
        { id: 'e13', fromNodeId: 'n_blend', fromPort: 'out', toNodeId: 'n_out', toPort: 'height' },
      ],
    },
  },
  {
    id: 'scifi-armor',
    label: 'Sci-Fi Armor Hull',
    graph: {
      name: 'SciFi_Armor_PBR',
      nodes: [
        { id: 's_brick', type: 'brick', label: 'Hull Plates', x: 30, y: 40, params: { rows: 4, cols: 4, offset: 0.25, mortar: 0.05, bevel: 0.05, variation: 0.18, seed: 42 } },
        { id: 's_noise', type: 'perlin', label: 'Micro Scratches', x: 30, y: 240, params: { scale: 14, octaves: 4, persistence: 0.5, seed: 55 } },
        { id: 's_curv', type: 'curvature', label: 'Edge Wear', x: 270, y: 40, params: { strength: 4.0, radius: 2 } },
        { id: 's_blend', type: 'blend', label: 'Metal Height', x: 270, y: 210, params: { mode: 'multiply', opacity: 0.25 } },
        { id: 's_albedo', type: 'colorRamp', label: 'Titanium Paint', x: 520, y: 20, params: { colorA: '#161b26', colorB: '#334155', colorC: '#94a3b8', midPos: 0.55 } },
        { id: 's_norm', type: 'heightToNormal', label: 'Plate Normal', x: 520, y: 170, params: { strength: 3.6, flipY: false } },
        { id: 's_metal', type: 'levels', label: 'Metalness', x: 520, y: 310, params: { inMin: 0.1, inMax: 0.7, gamma: 1.0, outMin: 0.2, outMax: 0.92, invert: false } },
        { id: 's_rough', type: 'levels', label: 'Roughness', x: 520, y: 440, params: { inMin: 0.0, inMax: 1.0, gamma: 1.1, outMin: 0.18, outMax: 0.58, invert: true } },
        { id: 's_ao', type: 'ao', label: 'Seam AO', x: 760, y: 390, params: { radius: 6, intensity: 1.5 } },
        { id: 's_out', type: 'output', label: 'PBR Output', x: 960, y: 140, params: {} },
      ],
      edges: [
        { id: 'se1', fromNodeId: 's_brick', fromPort: 'out', toNodeId: 's_curv', toPort: 'src' },
        { id: 'se2', fromNodeId: 's_brick', fromPort: 'out', toNodeId: 's_blend', toPort: 'a' },
        { id: 'se3', fromNodeId: 's_noise', fromPort: 'out', toNodeId: 's_blend', toPort: 'b' },
        { id: 'se4', fromNodeId: 's_curv', fromPort: 'out', toNodeId: 's_albedo', toPort: 'src' },
        { id: 'se5', fromNodeId: 's_blend', fromPort: 'out', toNodeId: 's_norm', toPort: 'src' },
        { id: 'se6', fromNodeId: 's_blend', fromPort: 'out', toNodeId: 's_metal', toPort: 'src' },
        { id: 'se7', fromNodeId: 's_curv', fromPort: 'out', toNodeId: 's_rough', toPort: 'src' },
        { id: 'se8', fromNodeId: 's_blend', fromPort: 'out', toNodeId: 's_ao', toPort: 'src' },
        { id: 'se9', fromNodeId: 's_albedo', fromPort: 'out', toNodeId: 's_out', toPort: 'albedo' },
        { id: 'se10', fromNodeId: 's_norm', fromPort: 'out', toNodeId: 's_out', toPort: 'normal' },
        { id: 'se11', fromNodeId: 's_rough', fromPort: 'out', toNodeId: 's_out', toPort: 'roughness' },
        { id: 'se12', fromNodeId: 's_metal', fromPort: 'out', toNodeId: 's_out', toPort: 'metalness' },
        { id: 'se13', fromNodeId: 's_ao', fromPort: 'out', toNodeId: 's_out', toPort: 'ao' },
        { id: 'se14', fromNodeId: 's_blend', fromPort: 'out', toNodeId: 's_out', toPort: 'height' },
      ],
    },
  },
  {
    id: 'volcanic-magma',
    label: 'Volcanic Magma Emissive',
    graph: {
      name: 'Volcanic_Magma_PBR',
      nodes: [
        { id: 'm_vor', type: 'voronoi', label: 'Crust Cracks', x: 30, y: 40, params: { scale: 6, jitter: 0.9, mode: 'edge', seed: 33 } },
        { id: 'm_perlin', type: 'perlin', label: 'Heat Warp', x: 30, y: 230, params: { scale: 5, octaves: 4, persistence: 0.55, seed: 88 } },
        { id: 'm_warp', type: 'warp', label: 'Warped Cracks', x: 260, y: 60, params: { intensity: 0.08, angle: 45 } },
        { id: 'm_glowMask', type: 'levels', label: 'Lava Veins', x: 480, y: 310, params: { inMin: 0.0, inMax: 0.28, gamma: 0.75, outMin: 0.0, outMax: 1.0, invert: true } },
        { id: 'm_albedo', type: 'colorRamp', label: 'Basalt Crust', x: 480, y: 20, params: { colorA: '#ff4d00', colorB: '#262121', colorC: '#443d3b', midPos: 0.25 } },
        { id: 'm_emissive', type: 'colorRamp', label: 'Molten Glow', x: 710, y: 310, params: { colorA: '#000000', colorB: '#e63900', colorC: '#ffdd55', midPos: 0.45 } },
        { id: 'm_norm', type: 'heightToNormal', label: 'Crust Normal', x: 480, y: 165, params: { strength: 4.2, flipY: false } },
        { id: 'm_out', type: 'output', label: 'PBR Output', x: 960, y: 140, params: {} },
      ],
      edges: [
        { id: 'me1', fromNodeId: 'm_vor', fromPort: 'out', toNodeId: 'm_warp', toPort: 'src' },
        { id: 'me2', fromNodeId: 'm_perlin', fromPort: 'out', toNodeId: 'm_warp', toPort: 'warp' },
        { id: 'me3', fromNodeId: 'm_warp', fromPort: 'out', toNodeId: 'm_albedo', toPort: 'src' },
        { id: 'me4', fromNodeId: 'm_warp', fromPort: 'out', toNodeId: 'm_norm', toPort: 'src' },
        { id: 'me5', fromNodeId: 'm_warp', fromPort: 'out', toNodeId: 'm_glowMask', toPort: 'src' },
        { id: 'me6', fromNodeId: 'm_glowMask', fromPort: 'out', toNodeId: 'm_emissive', toPort: 'src' },
        { id: 'me7', fromNodeId: 'm_albedo', fromPort: 'out', toNodeId: 'm_out', toPort: 'albedo' },
        { id: 'me8', fromNodeId: 'm_norm', fromPort: 'out', toNodeId: 'm_out', toPort: 'normal' },
        { id: 'me9', fromNodeId: 'm_emissive', fromPort: 'out', toNodeId: 'm_out', toPort: 'emissive' },
        { id: 'me10', fromNodeId: 'm_warp', fromPort: 'out', toNodeId: 'm_out', toPort: 'height' },
      ],
    },
  },
  {
    id: 'rusted-metal',
    label: 'Rusted Painted Metal',
    graph: {
      name: 'Rusted_Metal_PBR',
      nodes: [
        { id: 'r_wor', type: 'worley', label: 'Rust Pits', x: 30, y: 40, params: { scale: 6, power: 1.5, invert: true, seed: 15 } },
        { id: 'r_per', type: 'perlin', label: 'Paint Peeling', x: 30, y: 230, params: { scale: 4, octaves: 5, persistence: 0.6, seed: 91 } },
        { id: 'r_mask', type: 'levels', label: 'Rust Mask', x: 260, y: 210, params: { inMin: 0.38, inMax: 0.62, gamma: 1.0, outMin: 0.0, outMax: 1.0, invert: false } },
        { id: 'r_paint', type: 'color', label: 'Base Paint', x: 260, y: 40, params: { color: '#2b6b7f' } },
        { id: 'r_rustCol', type: 'colorRamp', label: 'Rust Gradient', x: 260, y: 360, params: { colorA: '#3d1c0c', colorB: '#8c3b15', colorC: '#c96b2c', midPos: 0.5 } },
        { id: 'r_alb', type: 'blend', label: 'Mixed Albedo', x: 520, y: 80, params: { mode: 'mix', opacity: 1.0 } },
        { id: 'r_norm', type: 'heightToNormal', label: 'Rust Normal', x: 520, y: 250, params: { strength: 2.8, flipY: false } },
        { id: 'r_met', type: 'levels', label: 'Metalness', x: 520, y: 390, params: { inMin: 0.0, inMax: 1.0, gamma: 1.0, outMin: 0.08, outMax: 0.85, invert: true } },
        { id: 'r_rgh', type: 'levels', label: 'Roughness', x: 740, y: 390, params: { inMin: 0.0, inMax: 1.0, gamma: 1.0, outMin: 0.25, outMax: 0.92, invert: false } },
        { id: 'r_out', type: 'output', label: 'PBR Output', x: 960, y: 140, params: {} },
      ],
      edges: [
        { id: 're1', fromNodeId: 'r_per', fromPort: 'out', toNodeId: 'r_mask', toPort: 'src' },
        { id: 're2', fromNodeId: 'r_wor', fromPort: 'out', toNodeId: 'r_rustCol', toPort: 'src' },
        { id: 're3', fromNodeId: 'r_paint', fromPort: 'out', toNodeId: 'r_alb', toPort: 'a' },
        { id: 're4', fromNodeId: 'r_rustCol', fromPort: 'out', toNodeId: 'r_alb', toPort: 'b' },
        { id: 're5', fromNodeId: 'r_mask', fromPort: 'out', toNodeId: 'r_alb', toPort: 'mask' },
        { id: 're6', fromNodeId: 'r_mask', fromPort: 'out', toNodeId: 'r_norm', toPort: 'src' },
        { id: 're7', fromNodeId: 'r_mask', fromPort: 'out', toNodeId: 'r_met', toPort: 'src' },
        { id: 're8', fromNodeId: 'r_mask', fromPort: 'out', toNodeId: 'r_rgh', toPort: 'src' },
        { id: 're9', fromNodeId: 'r_alb', fromPort: 'out', toNodeId: 'r_out', toPort: 'albedo' },
        { id: 're10', fromNodeId: 'r_norm', fromPort: 'out', toNodeId: 'r_out', toPort: 'normal' },
        { id: 're11', fromNodeId: 'r_met', fromPort: 'out', toNodeId: 'r_out', toPort: 'metalness' },
        { id: 're12', fromNodeId: 'r_rgh', fromPort: 'out', toNodeId: 'r_out', toPort: 'roughness' },
        { id: 're13', fromNodeId: 'r_mask', fromPort: 'out', toNodeId: 'r_out', toPort: 'height' },
      ],
    },
  },
];
