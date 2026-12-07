import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { EditableMeshData } from './meshEditor';
import { simplifyMesh } from './meshEditor';
import { evaluateModifierStack } from './modifiers';
import type { SceneObject, TextureAsset, Vec3Tuple } from '../store/useStudioStore';

export interface LodConfig {
  enabled: boolean;
  lod1Ratio: number; // e.g. 0.50 (50% of LOD0 triangles)
  lod2Ratio: number; // e.g. 0.22 (22% of LOD0 triangles)
  lod1Distance: number; // meters
  lod2Distance: number; // meters
}

export interface GeneratedLodLevel {
  level: 0 | 1 | 2;
  distance: number;
  mesh: EditableMeshData;
  triangles: number;
  vertices: number;
}

export interface ObjectLodSet {
  objectId: string;
  objectName: string;
  levels: [GeneratedLodLevel, GeneratedLodLevel, GeneratedLodLevel];
}

export interface MeshBoundsInfo {
  min: Vec3Tuple;
  max: Vec3Tuple;
  size: Vec3Tuple;
  center: Vec3Tuple;
  boundingSphereRadius: number;
  capsuleRadius: number;
  capsuleHeight: number;
}

export interface ConvexHullData {
  positions: number[]; // flat non-indexed xyz triangles
  uniqueVertices: number[]; // flat unique hull vertices
  triangleCount: number;
  vertexCount: number;
}

export interface PerformanceWarning {
  severity: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
  objectId?: string;
}

export interface AssetPerformanceReport {
  visibleObjects: number;
  totalTrianglesLod0: number;
  totalTrianglesLod1: number;
  totalTrianglesLod2: number;
  totalVerticesLod0: number;
  estimatedDrawCalls: number;
  uniqueMaterialBatches: number;
  vertexMemoryKB: number;
  textureMemoryMB: number;
  colliderCount: number;
  dynamicBodiesCount: number;
  warnings: PerformanceWarning[];
  budgetScore: number; // 0..100
}

export function computeMeshBounds(mesh: EditableMeshData): MeshBoundsInfo {
  const pos = mesh.positions;
  if (pos.length < 3) {
    return {
      min: { x: -0.5, y: -0.5, z: -0.5 },
      max: { x: 0.5, y: 0.5, z: 0.5 },
      size: { x: 1, y: 1, z: 1 },
      center: { x: 0, y: 0, z: 0 },
      boundingSphereRadius: 0.5,
      capsuleRadius: 0.35,
      capsuleHeight: 1.0,
    };
  }

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i];
    const y = pos[i + 1];
    const z = pos[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const sx = Math.max(0.01, maxX - minX);
  const sy = Math.max(0.01, maxY - minY);
  const sz = Math.max(0.01, maxZ - minZ);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  let maxR2 = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const dx = pos[i] - cx;
    const dy = pos[i + 1] - cy;
    const dz = pos[i + 2] - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > maxR2) maxR2 = d2;
  }

  const capsuleRadius = Math.max(0.05, Math.max(sx, sz) * 0.5);
  const capsuleHeight = Math.max(capsuleRadius * 2, sy);

  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
    size: { x: sx, y: sy, z: sz },
    center: { x: cx, y: cy, z: cz },
    boundingSphereRadius: Math.max(0.05, Math.sqrt(maxR2)),
    capsuleRadius,
    capsuleHeight,
  };
}

/**
 * Computes a clean, lightweight 3D Convex Hull from an EditableMeshData
 * using Three.js ConvexGeometry (with deterministic spatial downsampling
 * so high-poly meshes compute in <5ms).
 */
export function computeConvexHull(
  mesh: EditableMeshData,
  maxSamplePoints = 180
): ConvexHullData {
  const pos = mesh.positions;
  const totalPts = Math.floor(pos.length / 3);
  if (totalPts < 4) {
    return { positions: [], uniqueVertices: [], triangleCount: 0, vertexCount: 0 };
  }

  // Deduplicate & optionally stride-sample vertices while preserving extreme corners
  const bounds = computeMeshBounds(mesh);
  const step = Math.max(1, Math.floor(totalPts / maxSamplePoints));
  const seen = new Set<string>();
  const pts: THREE.Vector3[] = [];

  const pushPt = (x: number, y: number, z: number) => {
    const k = `${Math.round(x * 1000)}_${Math.round(y * 1000)}_${Math.round(z * 1000)}`;
    if (!seen.has(k)) {
      seen.add(k);
      pts.push(new THREE.Vector3(x, y, z));
    }
  };

  for (let i = 0; i < totalPts; i += step) {
    pushPt(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  }
  // Always ensure extrema vertices are included
  for (let i = 0; i < totalPts; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    if (
      Math.abs(x - bounds.min.x) < 1e-4 ||
      Math.abs(x - bounds.max.x) < 1e-4 ||
      Math.abs(y - bounds.min.y) < 1e-4 ||
      Math.abs(y - bounds.max.y) < 1e-4 ||
      Math.abs(z - bounds.min.z) < 1e-4 ||
      Math.abs(z - bounds.max.z) < 1e-4
    ) {
      pushPt(x, y, z);
      if (pts.length >= maxSamplePoints + 40) break;
    }
  }

  if (pts.length < 4) {
    return { positions: [], uniqueVertices: [], triangleCount: 0, vertexCount: 0 };
  }

  try {
    const geo = new ConvexGeometry(pts);
    const attr = geo.getAttribute('position') as THREE.BufferAttribute;
    const outPositions = Array.from(attr.array as Float32Array);
    geo.dispose();

    const uniqSeen = new Set<string>();
    const uniqueVertices: number[] = [];
    for (let i = 0; i < outPositions.length; i += 3) {
      const x = outPositions[i];
      const y = outPositions[i + 1];
      const z = outPositions[i + 2];
      const k = `${Math.round(x * 10000)}_${Math.round(y * 10000)}_${Math.round(z * 10000)}`;
      if (!uniqSeen.has(k)) {
        uniqSeen.add(k);
        uniqueVertices.push(x, y, z);
      }
    }

    return {
      positions: outPositions,
      uniqueVertices,
      triangleCount: Math.floor(outPositions.length / 9),
      vertexCount: Math.floor(uniqueVertices.length / 3),
    };
  } catch {
    // Fallback for coplanar meshes (e.g. Plane): bounding box hull
    const boxGeo = new THREE.BoxGeometry(bounds.size.x, bounds.size.y, bounds.size.z);
    boxGeo.translate(bounds.center.x, bounds.center.y, bounds.center.z);
    const nonIdx = boxGeo.toNonIndexed();
    const outPositions = Array.from(
      (nonIdx.getAttribute('position') as THREE.BufferAttribute).array as Float32Array
    );
    boxGeo.dispose();
    nonIdx.dispose();
    return {
      positions: outPositions,
      uniqueVertices: [],
      triangleCount: Math.floor(outPositions.length / 9),
      vertexCount: 8,
    };
  }
}

/**
 * Cleans up an EditableMeshData by welding near-coincident vertices and
 * stripping degenerate zero-area triangles.
 */
export function optimizeEditableMesh(
  mesh: EditableMeshData,
  weldTolerance = 1e-4
): { mesh: EditableMeshData; removedTriangles: number; weldedVertices: number } {
  const pos = mesh.positions;
  const uvs = mesh.uvs;
  const triCount = Math.floor(pos.length / 9);
  if (triCount === 0) {
    return { mesh, removedTriangles: 0, weldedVertices: 0 };
  }

  const invTol = 1 / Math.max(weldTolerance, 1e-6);
  const bucketMap = new Map<string, [number, number, number]>();
  const origUnique = new Set<string>();

  const snap = (x: number, y: number, z: number): [number, number, number] => {
    origUnique.add(`${x.toFixed(6)}_${y.toFixed(6)}_${z.toFixed(6)}`);
    const key = `${Math.round(x * invTol)}_${Math.round(y * invTol)}_${Math.round(z * invTol)}`;
    let rep = bucketMap.get(key);
    if (!rep) {
      rep = [x, y, z];
      bucketMap.set(key, rep);
    }
    return rep;
  };

  const outPos: number[] = [];
  const outUv: number[] = [];
  let removedTriangles = 0;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 9;
    const a = snap(pos[i0], pos[i0 + 1], pos[i0 + 2]);
    const b = snap(pos[i0 + 3], pos[i0 + 4], pos[i0 + 5]);
    const c = snap(pos[i0 + 6], pos[i0 + 7], pos[i0 + 8]);

    vA.set(a[0], a[1], a[2]);
    vB.set(b[0], b[1], b[2]);
    vC.set(c[0], c[1], c[2]);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    cross.crossVectors(e1, e2);

    if (cross.lengthSq() < 1e-12) {
      removedTriangles++;
      continue;
    }

    outPos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    const u0 = t * 6;
    if (uvs.length >= u0 + 6) {
      outUv.push(uvs[u0], uvs[u0 + 1], uvs[u0 + 2], uvs[u0 + 3], uvs[u0 + 4], uvs[u0 + 5]);
    } else {
      outUv.push(0, 0, 1, 0, 0.5, 1);
    }
  }

  return {
    mesh: { positions: outPos, uvs: outUv },
    removedTriangles,
    weldedVertices: Math.max(0, origUnique.size - bucketMap.size),
  };
}

/**
 * Generates a simplified LOD mesh targeting `targetRatio` (0.05..0.95) of original triangles
 * by iteratively tuning vertex-clustering resolution.
 */
export function generateLodMesh(baseMesh: EditableMeshData, targetRatio: number): EditableMeshData {
  const baseTris = Math.floor(baseMesh.positions.length / 9);
  const clamped = Math.max(0.08, Math.min(0.95, targetRatio));
  if (baseTris <= 12 || clamped >= 0.94) {
    return { positions: [...baseMesh.positions], uvs: [...baseMesh.uvs] };
  }

  const targetTris = Math.max(8, Math.round(baseTris * clamped));
  let bestMesh = baseMesh;
  let bestDiff = Math.abs(baseTris - targetTris);

  // Binary search simplification strength in [0.02, 0.85]
  let lo = 0.02;
  let hi = 0.85;
  for (let iter = 0; iter < 6; iter++) {
    const mid = (lo + hi) * 0.5;
    const candidate = simplifyMesh(baseMesh, mid);
    const tris = Math.floor(candidate.positions.length / 9);
    const diff = Math.abs(tris - targetTris);
    if (tris >= 4 && diff < bestDiff) {
      bestDiff = diff;
      bestMesh = candidate;
    }
    if (tris > targetTris) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return bestMesh;
}

export function generateLodChainForObject(
  obj: SceneObject,
  allObjects: SceneObject[],
  config: LodConfig
): ObjectLodSet {
  const lod0Mesh = evaluateModifierStack(obj, allObjects);
  const lod1Mesh = config.enabled ? generateLodMesh(lod0Mesh, config.lod1Ratio) : lod0Mesh;
  const lod2Mesh = config.enabled ? generateLodMesh(lod0Mesh, config.lod2Ratio) : lod0Mesh;

  const makeLevel = (level: 0 | 1 | 2, distance: number, mesh: EditableMeshData): GeneratedLodLevel => ({
    level,
    distance,
    mesh,
    triangles: Math.floor(mesh.positions.length / 9),
    vertices: Math.floor(mesh.positions.length / 3),
  });

  return {
    objectId: obj.id,
    objectName: obj.name,
    levels: [
      makeLevel(0, 0, lod0Mesh),
      makeLevel(1, config.lod1Distance, lod1Mesh),
      makeLevel(2, config.lod2Distance, lod2Mesh),
    ],
  };
}

export function analyzeAssetPerformance(
  objects: SceneObject[],
  textures: TextureAsset[],
  lodConfig: LodConfig
): { report: AssetPerformanceReport; lodSets: ObjectLodSet[] } {
  const visible = objects.filter((o) => o.visible);
  const lodSets: ObjectLodSet[] = [];
  const batchKeys = new Set<string>();
  const warnings: PerformanceWarning[] = [];

  let totalTrianglesLod0 = 0;
  let totalTrianglesLod1 = 0;
  let totalTrianglesLod2 = 0;
  let totalVerticesLod0 = 0;
  let colliderCount = 0;
  let dynamicBodiesCount = 0;

  for (const obj of visible) {
    const set = generateLodChainForObject(obj, objects, lodConfig);
    lodSets.push(set);

    const t0 = set.levels[0].triangles;
    const t1 = set.levels[1].triangles;
    const t2 = set.levels[2].triangles;
    totalTrianglesLod0 += t0;
    totalTrianglesLod1 += t1;
    totalTrianglesLod2 += t2;
    totalVerticesLod0 += set.levels[0].vertices;

    // Each mesh with distinct material/shader/texture counts as a material batch;
    // in Three.js/LuminaEngine every separate Mesh is 1 draw call unless merged.
    const matKey = obj.material.shaderId
      ? `shd:${obj.material.shaderId}`
      : `pbr:${obj.material.color}:${obj.material.roughness}:${obj.material.metalness}:${obj.material.textureId ?? 'none'}`;
    batchKeys.add(matKey);

    if (obj.collider.type !== 'none') {
      colliderCount++;
      if (obj.collider.bodyType === 'dynamic') dynamicBodiesCount++;
    }

    if (t0 > 12000) {
      warnings.push({
        severity: 'error',
        title: `Heavy Mesh: "${obj.name}" (${t0.toLocaleString()} tris)`,
        detail: 'Exceeds 12,000 tris for a single game object. Enable LODs or run Mesh Optimizer.',
        objectId: obj.id,
      });
    } else if (t0 > 5000) {
      warnings.push({
        severity: 'warning',
        title: `Mid-High Poly Mesh: "${obj.name}" (${t0.toLocaleString()} tris)`,
        detail: 'Recommended to generate LOD1/LOD2 for smooth frame rates in LuminaEngine.',
        objectId: obj.id,
      });
    }
  }

  const estimatedDrawCalls = visible.length;

  // Estimate GPU vertex buffer size (pos 12B + normal 12B + uv 8B = 32 bytes per vertex)
  const vertexMemoryKB = Math.round((totalVerticesLod0 * 32) / 1024);

  // Estimate uncompressed GPU RGBA texture memory (including ~1.33x mipmaps)
  let texBytes = 0;
  for (const t of textures) {
    const px = (t.size || 512) * (t.size || 512) * 4 * 1.33;
    let mapCount = 0;
    if (t.albedoDataUrl) mapCount++;
    if (t.normalDataUrl) mapCount++;
    if (t.roughnessDataUrl) mapCount++;
    if (t.metalnessDataUrl) mapCount++;
    if (t.aoDataUrl) mapCount++;
    if (t.emissiveDataUrl) mapCount++;
    texBytes += px * Math.max(1, mapCount);
    if (t.size >= 4096) {
      warnings.push({
        severity: 'warning',
        title: `4K Texture Asset: "${t.name}"`,
        detail: '4096×4096 PBR maps consume significant VRAM. Consider 1024 or 2048 for mobile/web targets.',
      });
    }
  }
  const textureMemoryMB = Number((texBytes / (1024 * 1024)).toFixed(2));

  if (totalTrianglesLod0 > 50000) {
    warnings.push({
      severity: 'error',
      title: `High Total Polycount (${totalTrianglesLod0.toLocaleString()} tris)`,
      detail: 'Total prefab exceeds 50k triangles. Decimate or enable automatic LOD1/LOD2.',
    });
  }
  if (estimatedDrawCalls > 24) {
    warnings.push({
      severity: 'warning',
      title: `High Draw Call Count (${estimatedDrawCalls} draw calls)`,
      detail: `Asset has ${estimatedDrawCalls} separate meshes across ${batchKeys.size} materials. Join static parts sharing materials to reduce draw calls.`,
    });
  }
  if (visible.length > 0 && colliderCount === 0) {
    warnings.push({
      severity: 'info',
      title: 'No Physics Colliders Assigned',
      detail: 'Assign Box, Sphere, Capsule, or Convex Hull colliders if this prefab participates in LuminaEngine physics.',
    });
  }
  if (!lodConfig.enabled && totalTrianglesLod0 > 3000) {
    warnings.push({
      severity: 'info',
      title: 'LOD Generation Disabled',
      detail: 'Enable LOD0 / LOD1 / LOD2 to automatically reduce distant triangle load.',
    });
  }

  let score = 100;
  for (const w of warnings) {
    if (w.severity === 'error') score -= 22;
    else if (w.severity === 'warning') score -= 10;
    else score -= 3;
  }
  score = Math.max(10, Math.min(100, score));

  return {
    report: {
      visibleObjects: visible.length,
      totalTrianglesLod0,
      totalTrianglesLod1,
      totalTrianglesLod2,
      totalVerticesLod0,
      estimatedDrawCalls,
      uniqueMaterialBatches: batchKeys.size,
      vertexMemoryKB,
      textureMemoryMB,
      colliderCount,
      dynamicBodiesCount,
      warnings,
      budgetScore: score,
    },
    lodSets,
  };
}

