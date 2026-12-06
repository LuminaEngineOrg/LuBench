import * as THREE from 'three';
import type { EditableMeshData } from './meshEditor';

export type UVProjectionMethod = 'smart' | 'box' | 'planar' | 'cylindrical';
export type UVAxis = 'x' | 'y' | 'z' | 'auto';

export interface UVIsland {
  id: number;
  triIndices: number[];
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
  centerU: number;
  centerV: number;
  area: number;
}

export interface UVPackResult {
  uvs: number[];
  islandCount: number;
  coverage: number; // 0..100%
}

export interface UVTransformDelta {
  du?: number;
  dv?: number;
  rotateDeg?: number;
  scaleU?: number;
  scaleV?: number;
  flipU?: boolean;
  flipV?: boolean;
}

function posKey(x: number, y: number, z: number): string {
  return `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;
}

function uvKey(u: number, v: number): string {
  return `${Math.round(u * 4000)},${Math.round(v * 4000)}`;
}

function computeTriNormal(positions: number[], triIdx: number, out = new THREE.Vector3()): THREE.Vector3 {
  const b = triIdx * 9;
  const ax = positions[b], ay = positions[b + 1], az = positions[b + 2];
  const bx = positions[b + 3], by = positions[b + 4], bz = positions[b + 5];
  const cx = positions[b + 6], cy = positions[b + 7], cz = positions[b + 8];
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  out.set(aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx);
  const len = out.length();
  if (len > 1e-10) out.divideScalar(len);
  else out.set(0, 1, 0);
  return out;
}

function computeTriArea3D(positions: number[], triIdx: number): number {
  const b = triIdx * 9;
  const ax = positions[b], ay = positions[b + 1], az = positions[b + 2];
  const bx = positions[b + 3], by = positions[b + 4], bz = positions[b + 5];
  const cx = positions[b + 6], cy = positions[b + 7], cz = positions[b + 8];
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  return 0.5 * Math.hypot(nx, ny, nz);
}

function computeMeshBounds(positions: number[]) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return {
    minX, minY, minZ,
    maxX, maxY, maxZ,
    sizeX: Math.max(1e-5, maxX - minX),
    sizeY: Math.max(1e-5, maxY - minY),
    sizeZ: Math.max(1e-5, maxZ - minZ),
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    cz: (minZ + maxZ) * 0.5,
  };
}

/**
 * Extracts connected UV islands via shared UV vertices.
 */
export function extractUVIslands(uvs: number[]): UVIsland[] {
  const triCount = Math.floor(uvs.length / 6);
  if (triCount === 0) return [];

  const vertToTris = new Map<string, number[]>();
  const triKeys: [string, string, string][] = new Array(triCount);

  for (let t = 0; t < triCount; t++) {
    const b = t * 6;
    const k0 = uvKey(uvs[b], uvs[b + 1]);
    const k1 = uvKey(uvs[b + 2], uvs[b + 3]);
    const k2 = uvKey(uvs[b + 4], uvs[b + 5]);
    triKeys[t] = [k0, k1, k2];
    for (const k of triKeys[t]) {
      let arr = vertToTris.get(k);
      if (!arr) {
        arr = [];
        vertToTris.set(k, arr);
      }
      arr.push(t);
    }
  }

  const visited = new Uint8Array(triCount);
  const islands: UVIsland[] = [];
  const queue: number[] = [];

  for (let start = 0; start < triCount; start++) {
    if (visited[start]) continue;
    visited[start] = 1;
    queue.length = 0;
    queue.push(start);
    const tris: number[] = [];
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    let area = 0;

    for (let head = 0; head < queue.length; head++) {
      const t = queue[head];
      tris.push(t);
      const b = t * 6;
      const u0 = uvs[b], v0 = uvs[b + 1];
      const u1 = uvs[b + 2], v1 = uvs[b + 3];
      const u2 = uvs[b + 4], v2 = uvs[b + 5];
      if (u0 < minU) minU = u0; if (u0 > maxU) maxU = u0;
      if (u1 < minU) minU = u1; if (u1 > maxU) maxU = u1;
      if (u2 < minU) minU = u2; if (u2 > maxU) maxU = u2;
      if (v0 < minV) minV = v0; if (v0 > maxV) maxV = v0;
      if (v1 < minV) minV = v1; if (v1 > maxV) maxV = v1;
      if (v2 < minV) minV = v2; if (v2 > maxV) maxV = v2;
      area += Math.abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)) * 0.5;

      for (const k of triKeys[t]) {
        const neighbors = vertToTris.get(k);
        if (!neighbors) continue;
        for (let i = 0; i < neighbors.length; i++) {
          const nb = neighbors[i];
          if (!visited[nb]) {
            visited[nb] = 1;
            queue.push(nb);
          }
        }
      }
    }

    islands.push({
      id: islands.length,
      triIndices: tris,
      minU,
      maxU,
      minV,
      maxV,
      centerU: (minU + maxU) * 0.5,
      centerV: (minV + maxV) * 0.5,
      area,
    });
  }

  return islands;
}

/**
 * Packs UV islands into [0..1] x [0..1] using a binary-searched Shelf/Skyline bin-packer.
 */
export function packUVIslands(
  uvs: number[],
  margin = 0.012,
  allowRotate = true,
  precomputedGroups?: number[][]
): UVPackResult {
  const out = [...uvs];
  const triCount = Math.floor(out.length / 6);
  if (triCount === 0) return { uvs: out, islandCount: 0, coverage: 0 };

  interface RawIsland {
    tris: number[];
    minU: number;
    minV: number;
    w: number;
    h: number;
    rotated: boolean;
    area: number;
  }

  const groups: number[][] = precomputedGroups ?? extractUVIslands(out).map((isl) => isl.triIndices);
  const items: RawIsland[] = [];

  for (const tris of groups) {
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    let area = 0;
    for (let i = 0; i < tris.length; i++) {
      const b = tris[i] * 6;
      const u0 = out[b], v0 = out[b + 1];
      const u1 = out[b + 2], v1 = out[b + 3];
      const u2 = out[b + 4], v2 = out[b + 5];
      if (u0 < minU) minU = u0; if (u0 > maxU) maxU = u0;
      if (u1 < minU) minU = u1; if (u1 > maxU) maxU = u1;
      if (u2 < minU) minU = u2; if (u2 > maxU) maxU = u2;
      if (v0 < minV) minV = v0; if (v0 > maxV) maxV = v0;
      if (v1 < minV) minV = v1; if (v1 > maxV) maxV = v1;
      if (v2 < minV) minV = v2; if (v2 > maxV) maxV = v2;
      area += Math.abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)) * 0.5;
    }
    let w = Math.max(1e-4, maxU - minU);
    let h = Math.max(1e-4, maxV - minV);
    let rotated = false;
    // Prefer landscape orientation (w >= h) for cleaner shelf packing
    if (allowRotate && h > w * 1.15) {
      rotated = true;
      const tmp = w;
      w = h;
      h = tmp;
    }
    items.push({ tris, minU, minV, w, h, rotated, area });
  }

  // Sort tallest first (classic Next-Fit Decreasing Height / Shelf packing)
  items.sort((a, b) => b.h - a.h || b.w - a.w);

  const pad = Math.max(0.001, Math.min(0.05, margin));
  const usable = 1 - pad * 2;

  interface Placement {
    x: number;
    y: number;
  }

  const tryPack = (scale: number): Placement[] | null => {
    const placements: Placement[] = new Array(items.length);
    let cursorX = pad;
    let cursorY = pad;
    let shelfHeight = 0;

    for (let i = 0; i < items.length; i++) {
      const bw = items[i].w * scale;
      const bh = items[i].h * scale;
      if (bw > usable + 1e-6 || bh > usable + 1e-6) return null;

      if (cursorX + bw > 1 - pad + 1e-6) {
        cursorX = pad;
        cursorY += shelfHeight + pad;
        shelfHeight = 0;
      }
      if (cursorY + bh > 1 - pad + 1e-6) return null;

      placements[i] = { x: cursorX, y: cursorY };
      cursorX += bw + pad;
      if (bh > shelfHeight) shelfHeight = bh;
    }
    return placements;
  };

  // Estimate upper bound on scale from total bbox area & max single dimension
  let totalBboxArea = 0;
  let maxDim = 1e-4;
  for (const it of items) {
    totalBboxArea += it.w * it.h;
    if (it.w > maxDim) maxDim = it.w;
    if (it.h > maxDim) maxDim = it.h;
  }
  let hi = Math.min(usable / maxDim, Math.sqrt((usable * usable) / Math.max(1e-6, totalBboxArea)) * 1.35);
  let lo = hi * 0.05;
  while (tryPack(lo) === null && lo > 1e-6) {
    lo *= 0.5;
  }

  let bestScale = lo;
  let bestPlacements = tryPack(lo);
  for (let iter = 0; iter < 18; iter++) {
    const mid = (lo + hi) * 0.5;
    const p = tryPack(mid);
    if (p) {
      bestScale = mid;
      bestPlacements = p;
      lo = mid;
    } else {
      hi = mid;
    }
  }

  if (!bestPlacements) {
    return { uvs: out, islandCount: items.length, coverage: 0 };
  }

  let packedArea = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const pl = bestPlacements[i];
    packedArea += it.area * bestScale * bestScale;
    for (let j = 0; j < it.tris.length; j++) {
      const b = it.tris[j] * 6;
      for (let k = 0; k < 3; k++) {
        const lu = out[b + k * 2] - it.minU;
        const lv = out[b + k * 2 + 1] - it.minV;
        if (it.rotated) {
          out[b + k * 2] = pl.x + lv * bestScale;
          out[b + k * 2 + 1] = pl.y + lu * bestScale;
        } else {
          out[b + k * 2] = pl.x + lu * bestScale;
          out[b + k * 2 + 1] = pl.y + lv * bestScale;
        }
      }
    }
  }

  return {
    uvs: out,
    islandCount: items.length,
    coverage: Math.min(100, Math.round(packedArea * 1000) / 10),
  };
}

/**
 * Planar UV projection along X, Y, Z, or auto-detected best-fit axis.
 */
export function unwrapPlanar(mesh: EditableMeshData, axis: UVAxis = 'auto'): number[] {
  const { positions } = mesh;
  const bounds = computeMeshBounds(positions);
  let chosen = axis;
  if (chosen === 'auto') {
    // Pick the axis with smallest extent (flattest direction)
    if (bounds.sizeY <= bounds.sizeX && bounds.sizeY <= bounds.sizeZ) chosen = 'y';
    else if (bounds.sizeZ <= bounds.sizeX && bounds.sizeZ <= bounds.sizeY) chosen = 'z';
    else chosen = 'x';
  }

  const uvs = new Array<number>((positions.length / 3) * 2);
  const pad = 0.04;
  const span = 1 - pad * 2;
  const maxSpan =
    chosen === 'y'
      ? Math.max(bounds.sizeX, bounds.sizeZ)
      : chosen === 'z'
      ? Math.max(bounds.sizeX, bounds.sizeY)
      : Math.max(bounds.sizeZ, bounds.sizeY);

  for (let i = 0, ui = 0; i < positions.length; i += 3, ui += 2) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    let u = 0, v = 0;
    if (chosen === 'y') {
      u = (x - bounds.minX) / maxSpan;
      v = (z - bounds.minZ) / maxSpan;
    } else if (chosen === 'z') {
      u = (x - bounds.minX) / maxSpan;
      v = (y - bounds.minY) / maxSpan;
    } else {
      u = (z - bounds.minZ) / maxSpan;
      v = (y - bounds.minY) / maxSpan;
    }
    uvs[ui] = pad + u * span;
    uvs[ui + 1] = pad + v * span;
  }
  return uvs;
}

/**
 * Cylindrical UV projection with automatic seam unwrapping so triangles never stretch across U=0/1.
 */
export function unwrapCylindrical(mesh: EditableMeshData, axis: UVAxis = 'y'): number[] {
  const { positions } = mesh;
  const bounds = computeMeshBounds(positions);
  const chosen = axis === 'auto' ? 'y' : axis;
  const triCount = Math.floor(positions.length / 9);
  const uvs = new Array<number>(triCount * 6);

  const projectVertex = (x: number, y: number, z: number): [number, number] => {
    let a = 0, b = 0, h = 0, hMin = 0, hSize = 1;
    if (chosen === 'x') {
      a = z - bounds.cz;
      b = y - bounds.cy;
      h = x;
      hMin = bounds.minX;
      hSize = bounds.sizeX;
    } else if (chosen === 'z') {
      a = x - bounds.cx;
      b = y - bounds.cy;
      h = z;
      hMin = bounds.minZ;
      hSize = bounds.sizeZ;
    } else {
      a = x - bounds.cx;
      b = z - bounds.cz;
      h = y;
      hMin = bounds.minY;
      hSize = bounds.sizeY;
    }
    const angle = Math.atan2(a, b); // -PI..PI
    const u = (angle / (Math.PI * 2)) + 0.5;
    const v = 0.04 + ((h - hMin) / hSize) * 0.92;
    return [u, v];
  };

  for (let t = 0; t < triCount; t++) {
    const bp = t * 9;
    const bu = t * 6;
    const p0 = projectVertex(positions[bp], positions[bp + 1], positions[bp + 2]);
    const p1 = projectVertex(positions[bp + 3], positions[bp + 4], positions[bp + 5]);
    const p2 = projectVertex(positions[bp + 6], positions[bp + 7], positions[bp + 8]);

    // Fix seam crossing: if two vertices differ by > 0.5 in U, shift the smaller U by +1
    const us = [p0[0], p1[0], p2[0]];
    const maxU = Math.max(us[0], us[1], us[2]);
    const minU = Math.min(us[0], us[1], us[2]);
    if (maxU - minU > 0.5) {
      for (let k = 0; k < 3; k++) {
        if (us[k] < 0.5) us[k] += 1;
      }
    }

    uvs[bu] = us[0]; uvs[bu + 1] = p0[1];
    uvs[bu + 2] = us[1]; uvs[bu + 3] = p1[1];
    uvs[bu + 4] = us[2]; uvs[bu + 5] = p2[1];
  }

  return uvs;
}

/**
 * Box (6-sided triplanar) UV projection with automatic island packing.
 */
export function unwrapBox(mesh: EditableMeshData, margin = 0.014): UVPackResult {
  const { positions } = mesh;
  const triCount = Math.floor(positions.length / 9);
  const uvs = new Array<number>(triCount * 6);
  const faceBuckets: number[][] = [[], [], [], [], [], []];
  const n = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    computeTriNormal(positions, t, n);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let bucket = 0;
    if (ax >= ay && ax >= az) bucket = n.x >= 0 ? 0 : 1;
    else if (ay >= ax && ay >= az) bucket = n.y >= 0 ? 2 : 3;
    else bucket = n.z >= 0 ? 4 : 5;
    faceBuckets[bucket].push(t);

    const bp = t * 9;
    const bu = t * 6;
    for (let k = 0; k < 3; k++) {
      const x = positions[bp + k * 3];
      const y = positions[bp + k * 3 + 1];
      const z = positions[bp + k * 3 + 2];
      let u = 0, v = 0;
      if (bucket === 0) { u = -z; v = y; }
      else if (bucket === 1) { u = z; v = y; }
      else if (bucket === 2) { u = x; v = -z; }
      else if (bucket === 3) { u = x; v = z; }
      else if (bucket === 4) { u = x; v = y; }
      else { u = -x; v = y; }
      uvs[bu + k * 2] = u;
      uvs[bu + k * 2 + 1] = v;
    }
  }

  const nonEmptyBuckets = faceBuckets.filter((b) => b.length > 0);
  return packUVIslands(uvs, margin, true, nonEmptyBuckets);
}

/**
 * Smart UV Project (angle-based island segmentation + local tangent flattening + bin packing).
 */
export function unwrapSmartUV(
  mesh: EditableMeshData,
  angleLimitDeg = 66,
  margin = 0.012
): UVPackResult {
  const { positions } = mesh;
  const triCount = Math.floor(positions.length / 9);
  if (triCount === 0) return { uvs: [], islandCount: 0, coverage: 0 };

  const faceNormals: THREE.Vector3[] = new Array(triCount);
  const faceAreas = new Float32Array(triCount);
  const edgeToTris = new Map<string, number[]>();

  for (let t = 0; t < triCount; t++) {
    faceNormals[t] = computeTriNormal(positions, t);
    faceAreas[t] = Math.max(1e-6, computeTriArea3D(positions, t));
    const b = t * 9;
    const ks = [
      posKey(positions[b], positions[b + 1], positions[b + 2]),
      posKey(positions[b + 3], positions[b + 4], positions[b + 5]),
      posKey(positions[b + 6], positions[b + 7], positions[b + 8]),
    ];
    for (let e = 0; e < 3; e++) {
      const a = ks[e];
      const c = ks[(e + 1) % 3];
      const ek = a < c ? `${a}|${c}` : `${c}|${a}`;
      let list = edgeToTris.get(ek);
      if (!list) {
        list = [];
        edgeToTris.set(ek, list);
      }
      list.push(t);
    }
  }

  // Build adjacency list per triangle
  const adj: number[][] = Array.from({ length: triCount }, () => []);
  for (const list of edgeToTris.values()) {
    if (list.length === 2) {
      adj[list[0]].push(list[1]);
      adj[list[1]].push(list[0]);
    } else if (list.length > 2) {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          adj[list[i]].push(list[j]);
          adj[list[j]].push(list[i]);
        }
      }
    }
  }

  const cosLimit = Math.cos(THREE.MathUtils.degToRad(Math.max(5, Math.min(89, angleLimitDeg))));
  const visited = new Uint8Array(triCount);
  const islands: number[][] = [];
  const queue: number[] = [];

  for (let start = 0; start < triCount; start++) {
    if (visited[start]) continue;
    visited[start] = 1;
    queue.length = 0;
    queue.push(start);
    const seedNormal = faceNormals[start];
    const island: number[] = [];

    for (let head = 0; head < queue.length; head++) {
      const t = queue[head];
      island.push(t);
      const nCur = faceNormals[t];
      const neighbors = adj[t];
      for (let i = 0; i < neighbors.length; i++) {
        const nb = neighbors[i];
        if (visited[nb]) continue;
        // Must stay within angle limit both relative to immediate neighbor AND island seed normal
        if (nCur.dot(faceNormals[nb]) >= cosLimit && seedNormal.dot(faceNormals[nb]) >= cosLimit * 0.85) {
          visited[nb] = 1;
          queue.push(nb);
        }
      }
    }
    islands.push(island);
  }

  // Project each island onto its area-weighted average normal tangent plane
  const uvs = new Array<number>(triCount * 6);
  const avgN = new THREE.Vector3();
  const upRef = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();
  const vPos = new THREE.Vector3();

  for (const island of islands) {
    avgN.set(0, 0, 0);
    for (let i = 0; i < island.length; i++) {
      const t = island[i];
      avgN.addScaledVector(faceNormals[t], faceAreas[t]);
    }
    if (avgN.lengthSq() < 1e-10) avgN.copy(faceNormals[island[0]]);
    else avgN.normalize();

    if (Math.abs(avgN.y) < 0.9) upRef.set(0, 1, 0);
    else upRef.set(1, 0, 0);

    tangent.crossVectors(upRef, avgN).normalize();
    bitangent.crossVectors(avgN, tangent).normalize();

    for (let i = 0; i < island.length; i++) {
      const t = island[i];
      const bp = t * 9;
      const bu = t * 6;
      for (let k = 0; k < 3; k++) {
        vPos.set(positions[bp + k * 3], positions[bp + k * 3 + 1], positions[bp + k * 3 + 2]);
        uvs[bu + k * 2] = vPos.dot(tangent);
        uvs[bu + k * 2 + 1] = vPos.dot(bitangent);
      }
    }
  }

  return packUVIslands(uvs, margin, true, islands);
}

/**
 * Applies translation, rotation, scaling, or flipping to a set of selected triangle UV indices.
 */
export function transformUVTriangles(
  uvs: number[],
  triIndices: number[],
  delta: UVTransformDelta
): number[] {
  if (triIndices.length === 0) return uvs;
  const out = [...uvs];

  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i < triIndices.length; i++) {
    const b = triIndices[i] * 6;
    for (let k = 0; k < 3; k++) {
      const u = out[b + k * 2];
      const v = out[b + k * 2 + 1];
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
  }
  const cx = (minU + maxU) * 0.5;
  const cy = (minV + maxV) * 0.5;
  const du = delta.du ?? 0;
  const dv = delta.dv ?? 0;
  const su = (delta.scaleU ?? 1) * (delta.flipU ? -1 : 1);
  const sv = (delta.scaleV ?? 1) * (delta.flipV ? -1 : 1);
  const rad = THREE.MathUtils.degToRad(delta.rotateDeg ?? 0);
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  for (let i = 0; i < triIndices.length; i++) {
    const b = triIndices[i] * 6;
    for (let k = 0; k < 3; k++) {
      const lx = (out[b + k * 2] - cx) * su;
      const ly = (out[b + k * 2 + 1] - cy) * sv;
      const rx = lx * cosR - ly * sinR;
      const ry = lx * sinR + ly * cosR;
      out[b + k * 2] = cx + rx + du;
      out[b + k * 2 + 1] = cy + ry + dv;
    }
  }
  return out;
}

/**
 * Generates a high-contrast color-coded UV Checker grid (A1..H8) for inspecting distortion & orientation.
 */
export function generateUVCheckerDataUrl(size = 512): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cells = 8;
  const step = size / cells;
  const palette = [
    '#2b5b84', '#3d7ea6', '#2e8b7a', '#4a9e6f',
    '#b8862d', '#c76832', '#b34141', '#7d4b94',
  ];

  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const even = (row + col) % 2 === 0;
      const base = palette[(row + col) % palette.length];
      ctx.fillStyle = even ? base : '#1a1f2b';
      ctx.fillRect(col * step, row * step, step, step);

      // Sub-grid 2x2
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      ctx.strokeRect(col * step + 0.5, row * step + 0.5, step - 1, step - 1);
      ctx.beginPath();
      ctx.moveTo(col * step + step * 0.5, row * step);
      ctx.lineTo(col * step + step * 0.5, row * step + step);
      ctx.moveTo(col * step, row * step + step * 0.5);
      ctx.lineTo(col * step + step, row * step + step * 0.5);
      ctx.stroke();

      // Label e.g. A1..H8
      ctx.fillStyle = even ? 'rgba(255,255,255,0.9)' : 'rgba(220,230,245,0.65)';
      ctx.font = `bold ${Math.round(step * 0.28)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = `${String.fromCharCode(65 + col)}${row + 1}`;
      ctx.fillText(label, col * step + step * 0.5, row * step + step * 0.5);
    }
  }
  return canvas.toDataURL('image/png');
}
