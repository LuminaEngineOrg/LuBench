import type { EditableMeshData } from './meshEditor';
import { deriveNormalAndRoughnessFromCanvas } from './proceduralTextures';

export interface VoxelEntry {
  x: number;
  y: number;
  z: number;
  color: string;
}

export interface GreedyMeshResult {
  mesh: EditableMeshData;
  paletteColors: string[];
  voxelCount: number;
  rawTriangles: number;
  greedyTriangles: number;
  reductionPercent: number;
}

export interface VoxelPalettePreset {
  name: string;
  colors: string[];
}

export const VOXEL_PALETTES: VoxelPalettePreset[] = [
  {
    name: 'Cyberpunk',
    colors: ['#161b2e', '#2c365e', '#4f8cff', '#00f0ff', '#ff2e93', '#facc15', '#e2e8f0', '#0f172a'],
  },
  {
    name: 'Medieval RPG',
    colors: ['#5c4033', '#8b5a2b', '#a8a29e', '#64748b', '#2f6f3e', '#4d8b31', '#b91c1c', '#d97706'],
  },
  {
    name: 'Sports Car',
    colors: ['#dc2626', '#991b1b', '#18181b', '#3f3f46', '#94a3b8', '#38bdf8', '#fde047', '#f8fafc'],
  },
  {
    name: 'Pastel Toy',
    colors: ['#f472b6', '#c084fc', '#60a5fa', '#34d399', '#fbbf24', '#fb923c', '#f8fafc', '#334155'],
  },
];

export function voxelKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

export function parseVoxelKey(key: string): [number, number, number] {
  const [x, y, z] = key.split(',').map(Number);
  return [x || 0, y || 0, z || 0];
}

export function createVoxelPreset(preset: 'robot' | 'tower' | 'car'): Record<string, string> {
  const map: Record<string, string> = {};
  const setBox = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    color: string
  ) => {
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          map[voxelKey(x, y, z)] = color;
        }
      }
    }
  };

  if (preset === 'robot') {
    // Feet & legs
    setBox(-3, 0, -1, -1, 0, 2, '#2c365e');
    setBox(1, 0, -1, 3, 0, 2, '#2c365e');
    setBox(-2, 1, 0, -1, 4, 1, '#475569');
    setBox(1, 1, 0, 2, 4, 1, '#475569');
    // Torso
    setBox(-3, 5, -1, 3, 10, 2, '#4f8cff');
    // Glowing chest core
    setBox(-1, 7, 2, 1, 8, 2, '#00f0ff');
    // Arms
    setBox(-5, 6, 0, -4, 10, 1, '#2c365e');
    setBox(4, 6, 0, 5, 10, 1, '#2c365e');
    setBox(-5, 5, 0, -4, 5, 1, '#facc15');
    setBox(4, 5, 0, 5, 5, 1, '#facc15');
    // Head + Visor + Antenna
    setBox(-2, 11, -1, 2, 14, 2, '#e2e8f0');
    setBox(-2, 12, 2, 2, 13, 2, '#00f0ff');
    setBox(0, 15, 0, 0, 16, 0, '#ff2e93');
    return map;
  }

  if (preset === 'tower') {
    // Stone base & shaft
    setBox(-4, 0, -4, 4, 1, 4, '#64748b');
    setBox(-3, 2, -3, 3, 10, 3, '#a8a29e');
    // Hollow doorway
    for (let y = 2; y <= 5; y++) {
      delete map[voxelKey(0, y, 3)];
      delete map[voxelKey(-1, y, 3)];
      delete map[voxelKey(1, y, 3)];
    }
    setBox(-1, 2, 2, 1, 5, 2, '#5c4033');
    // Battlements
    setBox(-4, 11, -4, 4, 12, 4, '#64748b');
    for (let i = -4; i <= 4; i += 2) {
      map[voxelKey(i, 13, 4)] = '#a8a29e';
      map[voxelKey(i, 13, -4)] = '#a8a29e';
      map[voxelKey(4, 13, i)] = '#a8a29e';
      map[voxelKey(-4, 13, i)] = '#a8a29e';
    }
    // Red banner
    setBox(0, 7, 4, 0, 10, 4, '#b91c1c');
    return map;
  }

  // Voxel Sports Car
  setBox(-3, 1, -6, 3, 2, 6, '#dc2626');
  setBox(-2, 3, -3, 2, 4, 2, '#38bdf8');
  setBox(-2, 5, -2, 2, 5, 1, '#dc2626');
  // Wheels
  setBox(-4, 0, 3, -3, 2, 5, '#18181b');
  setBox(3, 0, 3, 4, 2, 5, '#18181b');
  setBox(-4, 0, -5, -3, 2, -3, '#18181b');
  setBox(3, 0, -5, 4, 2, -3, '#18181b');
  // Headlights & Taillights
  map[voxelKey(-2, 2, 6)] = '#fde047';
  map[voxelKey(2, 2, 6)] = '#fde047';
  setBox(-2, 2, -6, 2, 2, -6, '#991b1b');
  // Rear spoiler
  setBox(-3, 4, -6, 3, 4, -6, '#18181b');
  map[voxelKey(-2, 3, -6)] = '#18181b';
  map[voxelKey(2, 3, -6)] = '#18181b';
  return map;
}

/**
 * True 3D Greedy Meshing algorithm across all 6 cardinal directions.
 * Performs full hidden-face culling and merges maximal same-color rectangles
 * per 2D slice, assigning exact padded palette-atlas UV coordinates!
 */
export function greedyMeshVoxels(
  voxels: Record<string, string>,
  voxelSize = 0.25
): GreedyMeshResult {
  const keys = Object.keys(voxels);
  if (keys.length === 0) {
    return {
      mesh: { positions: [], uvs: [] },
      paletteColors: ['#ffffff'],
      voxelCount: 0,
      rawTriangles: 0,
      greedyTriangles: 0,
      reductionPercent: 0,
    };
  }

  // Build palette index map & bounds
  const paletteColors: string[] = [];
  const colorToIdx = new Map<string, number>();

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (const k of keys) {
    const c = voxels[k];
    if (!colorToIdx.has(c)) {
      colorToIdx.set(c, paletteColors.length);
      paletteColors.push(c);
    }
    const [x, y, z] = parseVoxelKey(k);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const dims = [maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1];
  const mins = [minX, minY, minZ];
  const centerX = (minX + maxX + 1) * 0.5;
  const centerZ = (minZ + maxZ + 1) * 0.5;

  const getColorIndex = (x: number, y: number, z: number): number => {
    const col = voxels[voxelKey(x, y, z)];
    if (col === undefined) return -1;
    return colorToIdx.get(col) ?? -1;
  };

  const positions: number[] = [];
  const uvs: number[] = [];

  // Atlas layout: grid of N×N cells (each cell has padded center UV to prevent texture bleed)
  const gridN = Math.max(1, Math.ceil(Math.sqrt(paletteColors.length)));
  const colorUv = (cIdx: number): [number, number] => {
    const cx = cIdx % gridN;
    const cy = Math.floor(cIdx / gridN);
    const u = (cx + 0.5) / gridN;
    const v = 1.0 - (cy + 0.5) / gridN;
    return [u, v];
  };

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    uvPt: [number, number]
  ) => {
    positions.push(
      (a[0] - centerX) * voxelSize,
      (a[1] - minY) * voxelSize,
      (a[2] - centerZ) * voxelSize,
      (b[0] - centerX) * voxelSize,
      (b[1] - minY) * voxelSize,
      (b[2] - centerZ) * voxelSize,
      (c[0] - centerX) * voxelSize,
      (c[1] - minY) * voxelSize,
      (c[2] - centerZ) * voxelSize
    );
    uvs.push(uvPt[0], uvPt[1], uvPt[0], uvPt[1], uvPt[0], uvPt[1]);
  };

  // Sweep along each of the 3 axes (d = 0: X, 1: Y, 2: Z)
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;
    const uLen = dims[u];
    const vLen = dims[v];
    const mask = new Int32Array(uLen * vLen);
    const maskSign = new Int8Array(uLen * vLen);

    const x = [0, 0, 0];
    const q = [0, 0, 0];
    q[d] = 1;

    for (let slice = -1; slice < dims[d]; slice++) {
      x[d] = mins[d] + slice;

      // Compute exposed face mask for this slice
      let n = 0;
      for (let j = 0; j < vLen; j++) {
        x[v] = mins[v] + j;
        for (let i = 0; i < uLen; i++) {
          x[u] = mins[u] + i;
          const a = getColorIndex(x[0], x[1], x[2]);
          const b = getColorIndex(x[0] + q[0], x[1] + q[1], x[2] + q[2]);
          if ((a >= 0) === (b >= 0)) {
            mask[n] = -1;
            maskSign[n] = 0;
          } else if (a >= 0) {
            mask[n] = a;
            maskSign[n] = 1; // +d face
          } else {
            mask[n] = b;
            maskSign[n] = -1; // -d face
          }
          n++;
        }
      }

      // Greedy rectangle merging on the 2D mask
      n = 0;
      for (let j = 0; j < vLen; j++) {
        for (let i = 0; i < uLen; ) {
          const cIdx = mask[n];
          const sign = maskSign[n];
          if (cIdx < 0) {
            i++;
            n++;
            continue;
          }

          // Expand width along u
          let w = 1;
          while (
            i + w < uLen &&
            mask[n + w] === cIdx &&
            maskSign[n + w] === sign
          ) {
            w++;
          }

          // Expand height along v
          let h = 1;
          outer: while (j + h < vLen) {
            for (let k = 0; k < w; k++) {
              const idx = n + k + h * uLen;
              if (mask[idx] !== cIdx || maskSign[idx] !== sign) {
                break outer;
              }
            }
            h++;
          }

          // Emit merged quad at plane coord `mins[d] + slice + 1`
          const base: [number, number, number] = [0, 0, 0];
          base[d] = mins[d] + slice + 1;
          base[u] = mins[u] + i;
          base[v] = mins[v] + j;

          const du: [number, number, number] = [0, 0, 0];
          du[u] = w;
          const dv: [number, number, number] = [0, 0, 0];
          dv[v] = h;

          const p0: [number, number, number] = [base[0], base[1], base[2]];
          const p1: [number, number, number] = [base[0] + du[0], base[1] + du[1], base[2] + du[2]];
          const p2: [number, number, number] = [
            base[0] + du[0] + dv[0],
            base[1] + du[1] + dv[1],
            base[2] + du[2] + dv[2],
          ];
          const p3: [number, number, number] = [base[0] + dv[0], base[1] + dv[1], base[2] + dv[2]];

          const uvPt = colorUv(cIdx);
          if (sign > 0) {
            pushTri(p0, p1, p2, uvPt);
            pushTri(p0, p2, p3, uvPt);
          } else {
            pushTri(p0, p2, p1, uvPt);
            pushTri(p0, p3, p2, uvPt);
          }

          // Zero out merged cells
          for (let l = 0; l < h; l++) {
            for (let k = 0; k < w; k++) {
              const idx = n + k + l * uLen;
              mask[idx] = -1;
              maskSign[idx] = 0;
            }
          }

          i += w;
          n += w;
        }
      }
    }
  }

  const rawTriangles = keys.length * 12;
  const greedyTriangles = Math.floor(positions.length / 9);
  const reductionPercent =
    rawTriangles > 0 ? Math.max(0, Math.round((1 - greedyTriangles / rawTriangles) * 100)) : 0;

  return {
    mesh: { positions, uvs },
    paletteColors,
    voxelCount: keys.length,
    rawTriangles,
    greedyTriangles,
    reductionPercent,
  };
}

/**
 * Bakes the voxel color palette into a crisp power-of-two PNG texture atlas
 * plus derived Normal & Roughness maps ready for Three.js / LuminaEngine PBR!
 */
export function bakeVoxelPaletteTexture(paletteColors: string[], size = 256): {
  albedoDataUrl: string;
  normalDataUrl: string;
  roughnessDataUrl: string;
} {
  if (typeof document === 'undefined') {
    return { albedoDataUrl: '', normalDataUrl: '', roughnessDataUrl: '' };
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = paletteColors[0] ?? '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const gridN = Math.max(1, Math.ceil(Math.sqrt(paletteColors.length)));
  const cell = size / gridN;

  paletteColors.forEach((hex, idx) => {
    const cx = idx % gridN;
    const cy = Math.floor(idx / gridN);
    ctx.fillStyle = hex;
    ctx.fillRect(Math.floor(cx * cell), Math.floor(cy * cell), Math.ceil(cell), Math.ceil(cell));
  });

  const albedoDataUrl = canvas.toDataURL('image/png');
  const derived = deriveNormalAndRoughnessFromCanvas(canvas, 0.8);
  return { albedoDataUrl, ...derived };
}

