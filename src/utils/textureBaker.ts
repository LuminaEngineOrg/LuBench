import * as THREE from 'three';
import type { SceneObject } from '../store/useStudioStore';
import { buildGeometryForObject } from './exporters';

export interface BakeOptions {
  size: number;
  bakeAO: boolean;
  bakeCurvature: boolean;
  bakeWorldNormal: boolean;
  bakeHighToLowNormal: boolean;
  aoSamples: number;
  aoDistance: number;
  curvatureStrength: number;
  cageDistance: number;
  padding: number;
  onProgress?: (percent: number, stage: string) => void;
}

export interface BakeOutput {
  aoDataUrl?: string;
  curvatureDataUrl?: string;
  worldNormalDataUrl?: string;
  tangentNormalDataUrl?: string;
  elapsedMs: number;
}

interface WorldMeshData {
  triCount: number;
  positions: Float32Array; // 9 floats per tri (world space)
  normals: Float32Array;   // 9 floats per tri (world smooth normals)
  uvs: Float32Array;       // 6 floats per tri
  tangents: Float32Array;  // 3 floats per tri (T)
  bitangents: Float32Array;// 3 floats per tri (B)
  curvatures: Float32Array;// 3 floats per tri (vertex curvature)
  boundsSize: number;
}

interface BVHNode {
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  left: BVHNode | null;
  right: BVHNode | null;
  tris: number[] | null;
}

function posHash(x: number, y: number, z: number): string {
  return `${Math.round(x * 1500)},${Math.round(y * 1500)},${Math.round(z * 1500)}`;
}

function extractWorldMeshData(obj: SceneObject, allObjects: SceneObject[]): WorldMeshData {
  const geo = buildGeometryForObject(obj, allObjects);
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!nonIndexed.getAttribute('normal')) nonIndexed.computeVertexNormals();

  const posAttr = nonIndexed.getAttribute('position');
  const normAttr = nonIndexed.getAttribute('normal');
  const uvAttr = nonIndexed.getAttribute('uv');
  const triCount = Math.floor(posAttr.count / 3);

  const worldMat = new THREE.Matrix4().compose(
    new THREE.Vector3(obj.position.x, obj.position.y, obj.position.z),
    new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(obj.rotation.x),
        THREE.MathUtils.degToRad(obj.rotation.y),
        THREE.MathUtils.degToRad(obj.rotation.z)
      )
    ),
    new THREE.Vector3(obj.scale.x, obj.scale.y, obj.scale.z)
  );
  const normalMat = new THREE.Matrix3().getNormalMatrix(worldMat);

  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  const uvs = new Float32Array(triCount * 6);
  const tangents = new Float32Array(triCount * 3);
  const bitangents = new Float32Array(triCount * 3);

  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < triCount * 3; i++) {
    v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(worldMat);
    positions[i * 3] = v.x;
    positions[i * 3 + 1] = v.y;
    positions[i * 3 + 2] = v.z;
    if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
    if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;

    n.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i)).applyMatrix3(normalMat).normalize();
    normals[i * 3] = n.x;
    normals[i * 3 + 1] = n.y;
    normals[i * 3 + 2] = n.z;

    if (uvAttr) {
      uvs[i * 2] = uvAttr.getX(i);
      uvs[i * 2 + 1] = uvAttr.getY(i);
    }
  }

  // Compute per-triangle tangent & bitangent from UV gradients
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const tVec = new THREE.Vector3();
  const bVec = new THREE.Vector3();
  const nTri = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const bp = t * 9;
    const bu = t * 6;
    e1.set(positions[bp + 3] - positions[bp], positions[bp + 4] - positions[bp + 1], positions[bp + 5] - positions[bp + 2]);
    e2.set(positions[bp + 6] - positions[bp], positions[bp + 7] - positions[bp + 1], positions[bp + 8] - positions[bp + 2]);
    const du1 = uvs[bu + 2] - uvs[bu];
    const dv1 = uvs[bu + 3] - uvs[bu + 1];
    const du2 = uvs[bu + 4] - uvs[bu];
    const dv2 = uvs[bu + 5] - uvs[bu + 1];

    nTri.crossVectors(e1, e2);
    if (nTri.lengthSq() > 1e-12) nTri.normalize();
    else nTri.set(0, 1, 0);

    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) > 1e-8) {
      const f = 1 / det;
      tVec.set(
        f * (dv2 * e1.x - dv1 * e2.x),
        f * (dv2 * e1.y - dv1 * e2.y),
        f * (dv2 * e1.z - dv1 * e2.z)
      );
      bVec.set(
        f * (-du2 * e1.x + du1 * e2.x),
        f * (-du2 * e1.y + du1 * e2.y),
        f * (-du2 * e1.z + du1 * e2.z)
      );
      if (tVec.lengthSq() > 1e-10) tVec.normalize();
      else {
        const up = Math.abs(nTri.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
        tVec.crossVectors(up, nTri).normalize();
      }
      if (bVec.lengthSq() > 1e-10) bVec.normalize();
      else bVec.crossVectors(nTri, tVec).normalize();
    } else {
      const up = Math.abs(nTri.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      tVec.crossVectors(up, nTri).normalize();
      bVec.crossVectors(nTri, tVec).normalize();
    }

    tangents[t * 3] = tVec.x; tangents[t * 3 + 1] = tVec.y; tangents[t * 3 + 2] = tVec.z;
    bitangents[t * 3] = bVec.x; bitangents[t * 3 + 1] = bVec.y; bitangents[t * 3 + 2] = bVec.z;
  }

  // Compute discrete mean curvature per unique 3D vertex using connected edge normal divergence
  interface VertAccum {
    px: number; py: number; pz: number;
    nx: number; ny: number; nz: number;
    count: number;
    neighbors: Set<string>;
  }
  const vertMap = new Map<string, VertAccum>();
  const vertKeys = new Array<string>(triCount * 3);

  for (let t = 0; t < triCount; t++) {
    const bp = t * 9;
    const keys: [string, string, string] = ['', '', ''];
    for (let k = 0; k < 3; k++) {
      const idx = bp + k * 3;
      const px = positions[idx], py = positions[idx + 1], pz = positions[idx + 2];
      const key = posHash(px, py, pz);
      keys[k] = key;
      vertKeys[t * 3 + k] = key;
      let acc = vertMap.get(key);
      if (!acc) {
        acc = { px, py, pz, nx: 0, ny: 0, nz: 0, count: 0, neighbors: new Set() };
        vertMap.set(key, acc);
      }
      acc.nx += normals[idx];
      acc.ny += normals[idx + 1];
      acc.nz += normals[idx + 2];
      acc.count++;
    }
    vertMap.get(keys[0])!.neighbors.add(keys[1]);
    vertMap.get(keys[0])!.neighbors.add(keys[2]);
    vertMap.get(keys[1])!.neighbors.add(keys[0]);
    vertMap.get(keys[1])!.neighbors.add(keys[2]);
    vertMap.get(keys[2])!.neighbors.add(keys[0]);
    vertMap.get(keys[2])!.neighbors.add(keys[1]);
  }

  // Normalize averaged vertex normals
  for (const acc of vertMap.values()) {
    const len = Math.hypot(acc.nx, acc.ny, acc.nz) || 1;
    acc.nx /= len; acc.ny /= len; acc.nz /= len;
  }

  const curvMap = new Map<string, number>();
  for (const [key, acc] of vertMap.entries()) {
    let sum = 0;
    let cnt = 0;
    for (const nk of acc.neighbors) {
      if (nk === key) continue;
      const nb = vertMap.get(nk);
      if (!nb) continue;
      const dx = nb.px - acc.px;
      const dy = nb.py - acc.py;
      const dz = nb.pz - acc.pz;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1e-5) continue;
      const dnx = nb.nx - acc.nx;
      const dny = nb.ny - acc.ny;
      const dnz = nb.nz - acc.nz;
      // Positive dot(dp, dn) => convex outward corner; negative => concave crease
      sum += (dx * dnx + dy * dny + dz * dnz) / dist;
      cnt++;
    }
    curvMap.set(key, cnt > 0 ? sum / cnt : 0);
  }

  const curvatures = new Float32Array(triCount * 3);
  for (let i = 0; i < triCount * 3; i++) {
    curvatures[i] = curvMap.get(vertKeys[i]) ?? 0;
  }

  nonIndexed.dispose();
  geo.dispose();

  const boundsSize = Math.max(0.01, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ));
  return { triCount, positions, normals, uvs, tangents, bitangents, curvatures, boundsSize };
}

function buildBVH(mesh: WorldMeshData): BVHNode | null {
  if (mesh.triCount === 0) return null;
  const { positions, triCount } = mesh;
  const centroids = new Float32Array(triCount * 3);
  const allTris: number[] = new Array(triCount);

  for (let t = 0; t < triCount; t++) {
    allTris[t] = t;
    const b = t * 9;
    centroids[t * 3] = (positions[b] + positions[b + 3] + positions[b + 6]) / 3;
    centroids[t * 3 + 1] = (positions[b + 1] + positions[b + 4] + positions[b + 7]) / 3;
    centroids[t * 3 + 2] = (positions[b + 2] + positions[b + 5] + positions[b + 8]) / 3;
  }

  const buildNode = (tris: number[], depth: number): BVHNode => {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < tris.length; i++) {
      const b = tris[i] * 9;
      for (let k = 0; k < 3; k++) {
        const x = positions[b + k * 3];
        const y = positions[b + k * 3 + 1];
        const z = positions[b + k * 3 + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
    }

    if (tris.length <= 6 || depth >= 22) {
      return { minX, minY, minZ, maxX, maxY, maxZ, left: null, right: null, tris };
    }

    const ex = maxX - minX;
    const ey = maxY - minY;
    const ez = maxZ - minZ;
    const axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    const mid = (axis === 0 ? minX + maxX : axis === 1 ? minY + maxY : minZ + maxZ) * 0.5;

    const leftTris: number[] = [];
    const rightTris: number[] = [];
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      if (centroids[t * 3 + axis] < mid) leftTris.push(t);
      else rightTris.push(t);
    }

    if (leftTris.length === 0 || rightTris.length === 0) {
      const half = tris.length >> 1;
      return {
        minX, minY, minZ, maxX, maxY, maxZ,
        left: buildNode(tris.slice(0, half), depth + 1),
        right: buildNode(tris.slice(half), depth + 1),
        tris: null,
      };
    }

    return {
      minX, minY, minZ, maxX, maxY, maxZ,
      left: buildNode(leftTris, depth + 1),
      right: buildNode(rightTris, depth + 1),
      tris: null,
    };
  };

  return buildNode(allTris, 0);
}

function rayAABBHit(
  node: BVHNode,
  ox: number, oy: number, oz: number,
  invDx: number, invDy: number, invDz: number,
  tMin: number, tMax: number
): boolean {
  let tx1 = (node.minX - ox) * invDx;
  let tx2 = (node.maxX - ox) * invDx;
  let tmin = Math.max(tMin, Math.min(tx1, tx2));
  let tmax = Math.min(tMax, Math.max(tx1, tx2));

  let ty1 = (node.minY - oy) * invDy;
  let ty2 = (node.maxY - oy) * invDy;
  tmin = Math.max(tmin, Math.min(ty1, ty2));
  tmax = Math.min(tmax, Math.max(ty1, ty2));

  let tz1 = (node.minZ - oz) * invDz;
  let tz2 = (node.maxZ - oz) * invDz;
  tmin = Math.max(tmin, Math.min(tz1, tz2));
  tmax = Math.min(tmax, Math.max(tz1, tz2));

  return tmax >= tmin;
}

interface RayHitResult {
  t: number;
  triIndex: number;
  u: number;
  v: number;
}

function intersectRayBVH(
  root: BVHNode | null,
  positions: Float32Array,
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  tMin: number, tMax: number,
  anyHit: boolean
): RayHitResult | null {
  if (!root) return null;
  const invDx = Math.abs(dx) > 1e-12 ? 1 / dx : 1e12;
  const invDy = Math.abs(dy) > 1e-12 ? 1 / dy : 1e12;
  const invDz = Math.abs(dz) > 1e-12 ? 1 / dz : 1e12;

  const stack: BVHNode[] = [root];
  let bestT = tMax;
  let bestTri = -1;
  let bestU = 0;
  let bestV = 0;

  while (stack.length > 0) {
    const node = stack.pop()!;
    if (!rayAABBHit(node, ox, oy, oz, invDx, invDy, invDz, tMin, bestT)) continue;

    if (node.tris) {
      const tris = node.tris;
      for (let i = 0; i < tris.length; i++) {
        const tIdx = tris[i];
        const b = tIdx * 9;
        const ax = positions[b], ay = positions[b + 1], az = positions[b + 2];
        const e1x = positions[b + 3] - ax, e1y = positions[b + 4] - ay, e1z = positions[b + 5] - az;
        const e2x = positions[b + 6] - ax, e2y = positions[b + 7] - ay, e2z = positions[b + 8] - az;

        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-9) continue;

        const invDet = 1 / det;
        const tx = ox - ax, ty = oy - ay, tz = oz - az;
        const u = (tx * px + ty * py + tz * pz) * invDet;
        if (u < 0 || u > 1) continue;

        const qx = ty * e1z - tz * e1y;
        const qy = tz * e1x - tx * e1z;
        const qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * invDet;
        if (v < 0 || u + v > 1) continue;

        const hitT = (e2x * qx + e2y * qy + e2z * qz) * invDet;
        if (hitT >= tMin && hitT < bestT) {
          bestT = hitT;
          bestTri = tIdx;
          bestU = u;
          bestV = v;
          if (anyHit) return { t: bestT, triIndex: bestTri, u: bestU, v: bestV };
        }
      }
    } else {
      if (node.left) stack.push(node.left);
      if (node.right) stack.push(node.right);
    }
  }

  return bestTri >= 0 ? { t: bestT, triIndex: bestTri, u: bestU, v: bestV } : null;
}

/**
 * Dilates filled UV island pixels into neighboring empty UV gutter pixels to eliminate seam lines.
 */
function dilateRgba(data: Uint8ClampedArray, mask: Uint8Array, size: number, iterations: number) {
  let curMask = new Uint8Array(mask);
  const nextMask = new Uint8Array(mask);
  const nextData = new Uint8ClampedArray(data);

  const offsets = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];

  for (let iter = 0; iter < iterations; iter++) {
    let changed = false;
    nextMask.set(curMask);
    nextData.set(data);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const pi = y * size + x;
        if (curMask[pi]) continue;
        let r = 0, g = 0, b = 0, cnt = 0;
        for (let k = 0; k < offsets.length; k++) {
          const nx = x + offsets[k][0];
          const ny = y + offsets[k][1];
          if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
          const npi = ny * size + nx;
          if (!curMask[npi]) continue;
          const ndi = npi * 4;
          r += data[ndi];
          g += data[ndi + 1];
          b += data[ndi + 2];
          cnt++;
        }
        if (cnt > 0) {
          const di = pi * 4;
          nextData[di] = Math.round(r / cnt);
          nextData[di + 1] = Math.round(g / cnt);
          nextData[di + 2] = Math.round(b / cnt);
          nextData[di + 3] = 255;
          nextMask[pi] = 1;
          changed = true;
        }
      }
    }

    data.set(nextData);
    curMask.set(nextMask);
    if (!changed) break;
  }
}

function rgbaToDataUrl(data: Uint8ClampedArray, size: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  img.data.set(data);
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

function hash2Float(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Bakes Ambient Occlusion, Curvature, World-Space Normal, and High-Poly -> Low-Poly Tangent Normal maps.
 */
export async function bakeObjectMaps(
  targetObj: SceneObject,
  highPolyObj: SceneObject | null,
  allObjects: SceneObject[],
  options: BakeOptions
): Promise<BakeOutput> {
  const t0 = performance.now();
  const { size } = options;
  const pixelCount = size * size;

  options.onProgress?.(5, 'Extracting world geometry & building BVH...');
  await new Promise((r) => setTimeout(r, 0));

  const lowMesh = extractWorldMeshData(targetObj, allObjects);
  const lowBVH = options.bakeAO ? buildBVH(lowMesh) : null;

  let highMesh: WorldMeshData | null = null;
  let highBVH: BVHNode | null = null;
  if (options.bakeHighToLowNormal && highPolyObj) {
    options.onProgress?.(12, `Building High-Poly BVH (${highPolyObj.name})...`);
    await new Promise((r) => setTimeout(r, 0));
    highMesh = extractWorldMeshData(highPolyObj, allObjects);
    highBVH = buildBVH(highMesh);
  }

  const aoData = options.bakeAO ? new Uint8ClampedArray(pixelCount * 4) : null;
  const curvData = options.bakeCurvature ? new Uint8ClampedArray(pixelCount * 4) : null;
  const wnData = options.bakeWorldNormal ? new Uint8ClampedArray(pixelCount * 4) : null;
  const tnData = options.bakeHighToLowNormal && highMesh && highBVH ? new Uint8ClampedArray(pixelCount * 4) : null;

  // Initialize neutral backgrounds
  for (let i = 0; i < pixelCount * 4; i += 4) {
    if (aoData) { aoData[i] = 255; aoData[i + 1] = 255; aoData[i + 2] = 255; aoData[i + 3] = 255; }
    if (curvData) { curvData[i] = 128; curvData[i + 1] = 128; curvData[i + 2] = 128; curvData[i + 3] = 255; }
    if (wnData) { wnData[i] = 128; wnData[i + 1] = 128; wnData[i + 2] = 255; wnData[i + 3] = 255; }
    if (tnData) { tnData[i] = 128; tnData[i + 1] = 128; tnData[i + 2] = 255; tnData[i + 3] = 255; }
  }

  const filledMask = new Uint8Array(pixelCount);

  // Precompute cosine-weighted hemisphere sample directions (Fibonacci spiral)
  const aoN = Math.max(4, Math.min(64, Math.round(options.aoSamples)));
  const hemiDirs = new Float32Array(aoN * 3);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < aoN; i++) {
    const r = Math.sqrt((i + 0.5) / aoN);
    const theta = i * goldenAngle;
    const x = r * Math.cos(theta);
    const y = r * Math.sin(theta);
    const z = Math.sqrt(Math.max(0.001, 1 - x * x - y * y));
    hemiDirs[i * 3] = x;
    hemiDirs[i * 3 + 1] = y;
    hemiDirs[i * 3 + 2] = z;
  }

  const aoMaxDist = Math.max(0.02, options.aoDistance * lowMesh.boundsSize);
  const epsBias = Math.max(0.0008, lowMesh.boundsSize * 0.0012);
  const cageDist = Math.max(0.01, options.cageDistance);

  let lastYield = performance.now();

  for (let t = 0; t < lowMesh.triCount; t++) {
    if (performance.now() - lastYield > 28) {
      const pct = 15 + Math.round((t / Math.max(1, lowMesh.triCount)) * 75);
      options.onProgress?.(pct, `Rasterizing UV triangles (${t}/${lowMesh.triCount})...`);
      await new Promise((r) => setTimeout(r, 0));
      lastYield = performance.now();
    }

    const bu = t * 6;
    const bp = t * 9;

    // Three.js UV origin is bottom-left (v=0 bottom -> y=size-1)
    const x0 = lowMesh.uvs[bu] * size;
    const y0 = (1 - lowMesh.uvs[bu + 1]) * size;
    const x1 = lowMesh.uvs[bu + 2] * size;
    const y1 = (1 - lowMesh.uvs[bu + 3]) * size;
    const x2 = lowMesh.uvs[bu + 4] * size;
    const y2 = (1 - lowMesh.uvs[bu + 5]) * size;

    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(y0, y1, y2)));

    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-6) continue;
    const invArea = 1 / area;

    const tx = lowMesh.tangents[t * 3];
    const ty = lowMesh.tangents[t * 3 + 1];
    const tz = lowMesh.tangents[t * 3 + 2];
    const bx = lowMesh.bitangents[t * 3];
    const by = lowMesh.bitangents[t * 3 + 1];
    const bz = lowMesh.bitangents[t * 3 + 2];

    for (let py = minY; py <= maxY; py++) {
      const cy = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const cx = px + 0.5;
        let w0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) * invArea;
        let w1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) * invArea;
        let w2 = 1 - w0 - w1;
        if (w0 < -0.002 || w1 < -0.002 || w2 < -0.002) continue;
        w0 = Math.max(0, w0);
        w1 = Math.max(0, w1);
        w2 = Math.max(0, w2);
        const wSum = w0 + w1 + w2 || 1;
        w0 /= wSum; w1 /= wSum; w2 /= wSum;

        const pi = py * size + px;
        const di = pi * 4;
        filledMask[pi] = 1;

        // Interpolated world position & normal
        const wx = lowMesh.positions[bp] * w0 + lowMesh.positions[bp + 3] * w1 + lowMesh.positions[bp + 6] * w2;
        const wy = lowMesh.positions[bp + 1] * w0 + lowMesh.positions[bp + 4] * w1 + lowMesh.positions[bp + 7] * w2;
        const wz = lowMesh.positions[bp + 2] * w0 + lowMesh.positions[bp + 5] * w1 + lowMesh.positions[bp + 8] * w2;

        let nx = lowMesh.normals[bp] * w0 + lowMesh.normals[bp + 3] * w1 + lowMesh.normals[bp + 6] * w2;
        let ny = lowMesh.normals[bp + 1] * w0 + lowMesh.normals[bp + 4] * w1 + lowMesh.normals[bp + 7] * w2;
        let nz = lowMesh.normals[bp + 2] * w0 + lowMesh.normals[bp + 5] * w1 + lowMesh.normals[bp + 8] * w2;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen; ny /= nLen; nz /= nLen;

        // 1. World-Space Normal
        if (wnData) {
          wnData[di] = Math.round((nx * 0.5 + 0.5) * 255);
          wnData[di + 1] = Math.round((ny * 0.5 + 0.5) * 255);
          wnData[di + 2] = Math.round((nz * 0.5 + 0.5) * 255);
          wnData[di + 3] = 255;
        }

        // 2. Curvature
        if (curvData) {
          const cVal =
            lowMesh.curvatures[t * 3] * w0 +
            lowMesh.curvatures[t * 3 + 1] * w1 +
            lowMesh.curvatures[t * 3 + 2] * w2;
          const mapped = Math.max(0, Math.min(1, 0.5 + cVal * options.curvatureStrength));
          const byte = Math.round(mapped * 255);
          curvData[di] = byte;
          curvData[di + 1] = byte;
          curvData[di + 2] = byte;
          curvData[di + 3] = 255;
        }

        // 3. Ambient Occlusion (Hemisphere Raycasting via BVH)
        if (aoData && lowBVH) {
          // Orthonormal basis around normal
          const ux = Math.abs(ny) < 0.9 ? 0 : 1;
          const uy = Math.abs(ny) < 0.9 ? 1 : 0;
          const uz = 0;
          // tAxis = normalize(up x N)
          let tax = uy * nz - uz * ny;
          let tay = uz * nx - ux * nz;
          let taz = ux * ny - uy * nx;
          const tLen = Math.hypot(tax, tay, taz) || 1;
          tax /= tLen; tay /= tLen; taz /= tLen;
          // bAxis = N x tAxis
          const bax = ny * taz - nz * tay;
          const bay = nz * tax - nx * taz;
          const baz = nx * tay - ny * tax;

          const rotAng = hash2Float(px, py) * Math.PI * 2;
          const cosA = Math.cos(rotAng);
          const sinA = Math.sin(rotAng);
          const ox = wx + nx * epsBias;
          const oy = wy + ny * epsBias;
          const oz = wz + nz * epsBias;

          let hits = 0;
          for (let s = 0; s < aoN; s++) {
            const lx = hemiDirs[s * 3];
            const ly = hemiDirs[s * 3 + 1];
            const lz = hemiDirs[s * 3 + 2];
            const rx = lx * cosA - ly * sinA;
            const ry = lx * sinA + ly * cosA;
            const rdx = tax * rx + bax * ry + nx * lz;
            const rdy = tay * rx + bay * ry + ny * lz;
            const rdz = taz * rx + baz * ry + nz * lz;
            if (intersectRayBVH(lowBVH, lowMesh.positions, ox, oy, oz, rdx, rdy, rdz, epsBias, aoMaxDist, true)) {
              hits++;
            }
          }
          const aoByte = Math.round((1 - hits / aoN) * 255);
          aoData[di] = aoByte;
          aoData[di + 1] = aoByte;
          aoData[di + 2] = aoByte;
          aoData[di + 3] = 255;
        }

        // 4. High-Poly -> Low-Poly Tangent-Space Normal Map
        if (tnData && highMesh && highBVH) {
          // Cast inward from cage surface P + N * cageDist toward -N (range 0..2*cageDist)
          const hit = intersectRayBVH(
            highBVH,
            highMesh.positions,
            wx + nx * cageDist,
            wy + ny * cageDist,
            wz + nz * cageDist,
            -nx,
            -ny,
            -nz,
            0,
            cageDist * 2.2,
            false
          );
          if (hit) {
            const hb = hit.triIndex * 9;
            const hw0 = 1 - hit.u - hit.v;
            const hw1 = hit.u;
            const hw2 = hit.v;
            let hnx = highMesh.normals[hb] * hw0 + highMesh.normals[hb + 3] * hw1 + highMesh.normals[hb + 6] * hw2;
            let hny = highMesh.normals[hb + 1] * hw0 + highMesh.normals[hb + 4] * hw1 + highMesh.normals[hb + 7] * hw2;
            let hnz = highMesh.normals[hb + 2] * hw0 + highMesh.normals[hb + 5] * hw1 + highMesh.normals[hb + 8] * hw2;
            const hLen = Math.hypot(hnx, hny, hnz) || 1;
            hnx /= hLen; hny /= hLen; hnz /= hLen;

            // Gram-Schmidt orthogonalize T against interpolated N
            const dotTN = tx * nx + ty * ny + tz * nz;
            let otx = tx - nx * dotTN;
            let oty = ty - ny * dotTN;
            let otz = tz - nz * dotTN;
            const otLen = Math.hypot(otx, oty, otz) || 1;
            otx /= otLen; oty /= otLen; otz /= otLen;

            const dotBN = bx * nx + by * ny + bz * nz;
            let obx = bx - nx * dotBN;
            let oby = by - ny * dotBN;
            let obz = bz - nz * dotBN;
            const obLen = Math.hypot(obx, oby, obz) || 1;
            obx /= obLen; oby /= obLen; obz /= obLen;

            const tsx = Math.max(-1, Math.min(1, hnx * otx + hny * oty + hnz * otz));
            const tsy = Math.max(-1, Math.min(1, hnx * obx + hny * oby + hnz * obz));
            const tsz = Math.max(0.01, Math.min(1, hnx * nx + hny * ny + hnz * nz));

            tnData[di] = Math.round((tsx * 0.5 + 0.5) * 255);
            tnData[di + 1] = Math.round((tsy * 0.5 + 0.5) * 255);
            tnData[di + 2] = Math.round((tsz * 0.5 + 0.5) * 255);
            tnData[di + 3] = 255;
          }
        }
      }
    }
  }

  // Edge dilation / gutter padding
  const padIter = Math.max(0, Math.min(16, Math.round(options.padding)));
  if (padIter > 0) {
    options.onProgress?.(92, `Applying ${padIter}px UV edge dilation padding...`);
    await new Promise((r) => setTimeout(r, 0));
    if (aoData) dilateRgba(aoData, filledMask, size, padIter);
    if (curvData) dilateRgba(curvData, filledMask, size, padIter);
    if (wnData) dilateRgba(wnData, filledMask, size, padIter);
    if (tnData) dilateRgba(tnData, filledMask, size, padIter);
  }

  options.onProgress?.(100, 'Bake complete!');
  return {
    aoDataUrl: aoData ? rgbaToDataUrl(aoData, size) : undefined,
    curvatureDataUrl: curvData ? rgbaToDataUrl(curvData, size) : undefined,
    worldNormalDataUrl: wnData ? rgbaToDataUrl(wnData, size) : undefined,
    tangentNormalDataUrl: tnData ? rgbaToDataUrl(tnData, size) : undefined,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
