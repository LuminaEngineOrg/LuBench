import * as THREE from 'three';
import type { PrimitiveType } from '../store/useStudioStore';

export interface EditableMeshData {
  positions: number[]; // non-indexed triangles: 9 floats per triangle
  uvs: number[];       // non-indexed triangles: 6 floats per triangle
}

export interface MeshStats {
  triangles: number;
  vertices: number;
}

export function getMeshStats(data: EditableMeshData): MeshStats {
  const vertices = Math.floor(data.positions.length / 3);
  return {
    triangles: Math.floor(vertices / 3),
    vertices,
  };
}

export function createPrimitiveGeometry(
  primitive: PrimitiveType,
  segments = 1
): THREE.BufferGeometry {
  const s = Math.max(1, Math.min(32, Math.round(segments)));
  switch (primitive) {
    case 'sphere':
      return new THREE.SphereGeometry(0.65, Math.max(8, s * 8), Math.max(6, s * 6));
    case 'cylinder':
      return new THREE.CylinderGeometry(0.55, 0.55, 1.2, Math.max(6, s * 8), s);
    case 'cone':
      return new THREE.ConeGeometry(0.65, 1.3, Math.max(6, s * 8), s);
    case 'torus':
      return new THREE.TorusGeometry(0.55, 0.22, Math.max(8, s * 6), Math.max(12, s * 10));
    case 'plane':
      return new THREE.PlaneGeometry(1.5, 1.5, s, s);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(0.7, Math.min(4, Math.max(0, s - 1)));
    case 'box':
    default:
      return new THREE.BoxGeometry(1, 1, 1, s, s, s);
  }
}

export function geometryToEditableMesh(geo: THREE.BufferGeometry): EditableMeshData {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  const posAttr = nonIndexed.getAttribute('position');
  const uvAttr = nonIndexed.getAttribute('uv');

  const positions = Array.from(posAttr.array as ArrayLike<number>);
  let uvs: number[];
  if (uvAttr) {
    uvs = Array.from(uvAttr.array as ArrayLike<number>);
  } else {
    const count = posAttr.count;
    uvs = new Array(count * 2).fill(0);
    for (let i = 0; i < count; i += 3) {
      uvs[i * 2] = 0; uvs[i * 2 + 1] = 0;
      uvs[(i + 1) * 2] = 1; uvs[(i + 1) * 2 + 1] = 0;
      uvs[(i + 2) * 2] = 0.5; uvs[(i + 2) * 2 + 1] = 1;
    }
  }
  nonIndexed.dispose();
  return { positions, uvs };
}

export function editableMeshToGeometry(data: EditableMeshData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));

  // Compute smooth crease-aware vertex normals (averages coincident vertices within ~50 deg crease angle)
  const triCount = Math.floor(data.positions.length / 9);
  const faceNormals: THREE.Vector3[] = new Array(triCount);
  const vertToFaces = new Map<string, number[]>();

  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();

  for (let i = 0; i < triCount; i++) {
    const b = i * 9;
    va.set(data.positions[b], data.positions[b + 1], data.positions[b + 2]);
    vb.set(data.positions[b + 3], data.positions[b + 4], data.positions[b + 5]);
    vc.set(data.positions[b + 6], data.positions[b + 7], data.positions[b + 8]);

    ab.subVectors(vb, va);
    ac.subVectors(vc, va);
    const fn = new THREE.Vector3().crossVectors(ab, ac);
    if (fn.lengthSq() > 1e-12) fn.normalize();
    else fn.set(0, 1, 0);
    faceNormals[i] = fn;

    for (let k = 0; k < 3; k++) {
      const idx = b + k * 3;
      const key = `${Math.round(data.positions[idx] * 2000)},${Math.round(data.positions[idx + 1] * 2000)},${Math.round(data.positions[idx + 2] * 2000)}`;
      let arr = vertToFaces.get(key);
      if (!arr) {
        arr = [];
        vertToFaces.set(key, arr);
      }
      arr.push(i);
    }
  }

  const normals = new Float32Array(data.positions.length);
  const creaseCos = Math.cos(THREE.MathUtils.degToRad(52));
  const acc = new THREE.Vector3();

  for (let i = 0; i < triCount; i++) {
    const fn = faceNormals[i];
    const b = i * 9;
    for (let k = 0; k < 3; k++) {
      const idx = b + k * 3;
      const key = `${Math.round(data.positions[idx] * 2000)},${Math.round(data.positions[idx + 1] * 2000)},${Math.round(data.positions[idx + 2] * 2000)}`;
      const adjacent = vertToFaces.get(key);
      acc.copy(fn);
      if (adjacent && adjacent.length > 1) {
        for (let j = 0; j < adjacent.length; j++) {
          const otherIdx = adjacent[j];
          if (otherIdx === i) continue;
          const ofn = faceNormals[otherIdx];
          if (fn.dot(ofn) >= creaseCos) {
            acc.add(ofn);
          }
        }
      }
      if (acc.lengthSq() > 1e-12) acc.normalize();
      normals[idx] = acc.x;
      normals[idx + 1] = acc.y;
      normals[idx + 2] = acc.z;
    }
  }

  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function createEditableMeshFromPrimitive(
  primitive: PrimitiveType,
  segments = 1
): EditableMeshData {
  const geo = createPrimitiveGeometry(primitive, segments);
  const data = geometryToEditableMesh(geo);
  geo.dispose();
  return data;
}

// --- Internal helpers ---

function getTriVerts(data: EditableMeshData, triIdx: number): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const b = triIdx * 9;
  return [
    new THREE.Vector3(data.positions[b], data.positions[b + 1], data.positions[b + 2]),
    new THREE.Vector3(data.positions[b + 3], data.positions[b + 4], data.positions[b + 5]),
    new THREE.Vector3(data.positions[b + 6], data.positions[b + 7], data.positions[b + 8]),
  ];
}

function getTriUVs(data: EditableMeshData, triIdx: number): [THREE.Vector2, THREE.Vector2, THREE.Vector2] {
  const b = triIdx * 6;
  return [
    new THREE.Vector2(data.uvs[b], data.uvs[b + 1]),
    new THREE.Vector2(data.uvs[b + 2], data.uvs[b + 3]),
    new THREE.Vector2(data.uvs[b + 4], data.uvs[b + 5]),
  ];
}

function getTriNormal(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): THREE.Vector3 {
  const ab = new THREE.Vector3().subVectors(b, a);
  const ac = new THREE.Vector3().subVectors(c, a);
  return new THREE.Vector3().crossVectors(ab, ac).normalize();
}

function posKey(v: THREE.Vector3): string {
  return `${Math.round(v.x * 10000)},${Math.round(v.y * 10000)},${Math.round(v.z * 10000)}`;
}

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function pushTri(
  positions: number[],
  uvs: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  uva: THREE.Vector2,
  uvb: THREE.Vector2,
  uvc: THREE.Vector2
) {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  uvs.push(uva.x, uva.y, uvb.x, uvb.y, uvc.x, uvc.y);
}

/**
 * Given a clicked triangle index, finds coplanar connected neighbor triangles
 * (e.g. both triangles of a quad face on a cube/cylinder/plane).
 */
export function getCoplanarFaceGroup(
  data: EditableMeshData,
  seedTriIdx: number,
  selectCoplanar = true
): number[] {
  const triCount = Math.floor(data.positions.length / 9);
  if (seedTriIdx < 0 || seedTriIdx >= triCount) return [];
  if (!selectCoplanar) return [seedTriIdx];

  const [sa, sb, sc] = getTriVerts(data, seedTriIdx);
  const seedNormal = getTriNormal(sa, sb, sc);
  const seedPlaneD = seedNormal.dot(sa);

  // Map undirected edge -> triangle indices
  const edgeToTris = new Map<string, number[]>();
  const triKeys: [string, string, string][] = [];

  for (let i = 0; i < triCount; i++) {
    const [a, b, c] = getTriVerts(data, i);
    const ka = posKey(a), kb = posKey(b), kc = posKey(c);
    triKeys.push([ka, kb, kc]);
    const edges = [edgeKey(ka, kb), edgeKey(kb, kc), edgeKey(kc, ka)];
    for (const ek of edges) {
      let list = edgeToTris.get(ek);
      if (!list) {
        list = [];
        edgeToTris.set(ek, list);
      }
      list.push(i);
    }
  }

  const visited = new Set<number>([seedTriIdx]);
  const queue = [seedTriIdx];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const [ka, kb, kc] = triKeys[cur];
    const edges = [edgeKey(ka, kb), edgeKey(kb, kc), edgeKey(kc, ka)];

    for (const ek of edges) {
      const neighbors = edgeToTris.get(ek) ?? [];
      for (const nIdx of neighbors) {
        if (visited.has(nIdx)) continue;
        const [na, nb, nc] = getTriVerts(data, nIdx);
        const nNormal = getTriNormal(na, nb, nc);
        const planeDist = Math.abs(nNormal.dot(na) - seedPlaneD);
        if (nNormal.dot(seedNormal) > 0.998 && planeDist < 0.005) {
          visited.add(nIdx);
          queue.push(nIdx);
        }
      }
    }
  }

  return Array.from(visited).sort((a, b) => a - b);
}

/**
 * Returns the UV triangles for the selected face indices (for clipped face painting).
 */
export function getSelectedFaceUVTriangles(
  data: EditableMeshData,
  faceIndices: number[]
): Array<[[number, number], [number, number], [number, number]]> {
  const result: Array<[[number, number], [number, number], [number, number]]> = [];
  const triCount = Math.floor(data.positions.length / 9);
  for (const idx of faceIndices) {
    if (idx < 0 || idx >= triCount) continue;
    const [uva, uvb, uvc] = getTriUVs(data, idx);
    result.push([
      [uva.x, uva.y],
      [uvb.x, uvb.y],
      [uvc.x, uvc.y],
    ]);
  }
  return result;
}

/**
 * Computes average normal & centroid of selected triangles.
 */
function getSelectionFrame(data: EditableMeshData, selectedSet: Set<number>) {
  const normal = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  let count = 0;

  for (const idx of selectedSet) {
    const [a, b, c] = getTriVerts(data, idx);
    normal.add(getTriNormal(a, b, c));
    centroid.add(a).add(b).add(c);
    count += 3;
  }

  if (normal.lengthSq() > 0) normal.normalize();
  if (count > 0) centroid.divideScalar(count);
  return { normal, centroid };
}

/**
 * Finds directed boundary edges of a selected triangle set (edges used once inside selection).
 */
function findBoundaryEdges(data: EditableMeshData, selectedSet: Set<number>) {
  interface DirectedEdge {
    a: THREE.Vector3;
    b: THREE.Vector3;
    uva: THREE.Vector2;
    uvb: THREE.Vector2;
  }
  const counts = new Map<string, { count: number; edge: DirectedEdge }>();

  for (const idx of selectedSet) {
    const [a, b, c] = getTriVerts(data, idx);
    const [uva, uvb, uvc] = getTriUVs(data, idx);
    const pairs: DirectedEdge[] = [
      { a, b, uva, uvb },
      { a: b, b: c, uva: uvb, uvb: uvc },
      { a: c, b: a, uva: uvc, uvb: uva },
    ];
    for (const pair of pairs) {
      const ek = edgeKey(posKey(pair.a), posKey(pair.b));
      const existing = counts.get(ek);
      if (existing) {
        existing.count++;
      } else {
        counts.set(ek, { count: 1, edge: pair });
      }
    }
  }

  const boundary: DirectedEdge[] = [];
  for (const entry of counts.values()) {
    if (entry.count === 1) boundary.push(entry.edge);
  }
  return boundary;
}

/**
 * Extrude (amount > 0) or Push/Indent inward (amount < 0) the selected faces along their normal,
 * building clean side walls around the selection boundary.
 */
export function extrudeFaces(
  data: EditableMeshData,
  faceIndices: number[],
  amount: number
): { mesh: EditableMeshData; newSelection: number[] } {
  const triCount = Math.floor(data.positions.length / 9);
  const selected = new Set(faceIndices.filter((i) => i >= 0 && i < triCount));
  if (selected.size === 0 || Math.abs(amount) < 1e-5) {
    return { mesh: data, newSelection: faceIndices };
  }

  const { normal } = getSelectionFrame(data, selected);
  const offset = normal.clone().multiplyScalar(amount);
  const boundary = findBoundaryEdges(data, selected);

  const positions: number[] = [];
  const uvs: number[] = [];
  const newSelection: number[] = [];

  for (let i = 0; i < triCount; i++) {
    const [a, b, c] = getTriVerts(data, i);
    const [uva, uvb, uvc] = getTriUVs(data, i);
    if (selected.has(i)) {
      const nextIdx = positions.length / 9;
      pushTri(
        positions,
        uvs,
        a.clone().add(offset),
        b.clone().add(offset),
        c.clone().add(offset),
        uva,
        uvb,
        uvc
      );
      newSelection.push(nextIdx);
    } else {
      pushTri(positions, uvs, a, b, c, uva, uvb, uvc);
    }
  }

  // Generate side-wall quads along each boundary edge
  for (const edge of boundary) {
    const a0 = edge.a;
    const b0 = edge.b;
    const a1 = edge.a.clone().add(offset);
    const b1 = edge.b.clone().add(offset);

    const uv00 = new THREE.Vector2(0, 0);
    const uv10 = new THREE.Vector2(1, 0);
    const uv11 = new THREE.Vector2(1, 1);
    const uv01 = new THREE.Vector2(0, 1);

    // Preserve outward winding regardless of extrude vs indent
    if (amount >= 0) {
      pushTri(positions, uvs, a0, b0, b1, uv00, uv10, uv11);
      pushTri(positions, uvs, a0, b1, a1, uv00, uv11, uv01);
    } else {
      pushTri(positions, uvs, a0, b1, b0, uv00, uv11, uv10);
      pushTri(positions, uvs, a0, a1, b1, uv00, uv01, uv11);
    }
  }

  return { mesh: { positions, uvs }, newSelection };
}

/**
 * Insets selected face(s) toward their centroid, creating a border frame of quads
 * and returning the newly created inner faces as the new selection.
 */
export function insetFaces(
  data: EditableMeshData,
  faceIndices: number[],
  insetRatio = 0.28
): { mesh: EditableMeshData; newSelection: number[] } {
  const triCount = Math.floor(data.positions.length / 9);
  const selected = new Set(faceIndices.filter((i) => i >= 0 && i < triCount));
  const ratio = Math.min(0.85, Math.max(0.05, insetRatio));
  if (selected.size === 0) return { mesh: data, newSelection: faceIndices };

  const { centroid } = getSelectionFrame(data, selected);
  const boundary = findBoundaryEdges(data, selected);

  // Average UV centroid
  const uvCenter = new THREE.Vector2();
  let uvCount = 0;
  for (const idx of selected) {
    const [uva, uvb, uvc] = getTriUVs(data, idx);
    uvCenter.add(uva).add(uvb).add(uvc);
    uvCount += 3;
  }
  if (uvCount > 0) uvCenter.divideScalar(uvCount);

  const shrinkPos = (v: THREE.Vector3) => v.clone().lerp(centroid, ratio);
  const shrinkUv = (uv: THREE.Vector2) => uv.clone().lerp(uvCenter, ratio);

  const positions: number[] = [];
  const uvs: number[] = [];
  const newSelection: number[] = [];

  for (let i = 0; i < triCount; i++) {
    const [a, b, c] = getTriVerts(data, i);
    const [uva, uvb, uvc] = getTriUVs(data, i);
    if (selected.has(i)) {
      const nextIdx = positions.length / 9;
      pushTri(
        positions,
        uvs,
        shrinkPos(a),
        shrinkPos(b),
        shrinkPos(c),
        shrinkUv(uva),
        shrinkUv(uvb),
        shrinkUv(uvc)
      );
      newSelection.push(nextIdx);
    } else {
      pushTri(positions, uvs, a, b, c, uva, uvb, uvc);
    }
  }

  // Border frame quads between outer boundary and shrunken inner boundary
  for (const edge of boundary) {
    const a0 = edge.a;
    const b0 = edge.b;
    const a1 = shrinkPos(edge.a);
    const b1 = shrinkPos(edge.b);
    const ua0 = edge.uva;
    const ub0 = edge.uvb;
    const ua1 = shrinkUv(edge.uva);
    const ub1 = shrinkUv(edge.uvb);

    pushTri(positions, uvs, a0, b0, b1, ua0, ub0, ub1);
    pushTri(positions, uvs, a0, b1, a1, ua0, ub1, ua1);
  }

  return { mesh: { positions, uvs }, newSelection };
}

/**
 * Deletes selected face(s), creating an opening/hole in the mesh.
 */
export function deleteFaces(
  data: EditableMeshData,
  faceIndices: number[]
): EditableMeshData {
  const triCount = Math.floor(data.positions.length / 9);
  const selected = new Set(faceIndices);
  if (selected.size === 0 || selected.size >= triCount) return data;

  const positions: number[] = [];
  const uvs: number[] = [];

  for (let i = 0; i < triCount; i++) {
    if (selected.has(i)) continue;
    const [a, b, c] = getTriVerts(data, i);
    const [uva, uvb, uvc] = getTriUVs(data, i);
    pushTri(positions, uvs, a, b, c, uva, uvb, uvc);
  }
  return { positions, uvs };
}

/**
 * Punches a framed hole into selected face(s): Inset + Delete inner face.
 */
export function punchHoleInFaces(
  data: EditableMeshData,
  faceIndices: number[],
  holeRatio = 0.32
): EditableMeshData {
  const { mesh, newSelection } = insetFaces(data, faceIndices, holeRatio);
  return deleteFaces(mesh, newSelection);
}

/**
 * Subdivides either selected faces (if non-empty) or the entire mesh (1 triangle -> 4 triangles).
 */
export function subdivideMesh(
  data: EditableMeshData,
  faceIndices: number[] = []
): EditableMeshData {
  const triCount = Math.floor(data.positions.length / 9);
  const all = faceIndices.length === 0;
  const selected = new Set(faceIndices);

  const positions: number[] = [];
  const uvs: number[] = [];

  for (let i = 0; i < triCount; i++) {
    const [a, b, c] = getTriVerts(data, i);
    const [uva, uvb, uvc] = getTriUVs(data, i);
    if (!all && !selected.has(i)) {
      pushTri(positions, uvs, a, b, c, uva, uvb, uvc);
      continue;
    }

    const ab = a.clone().add(b).multiplyScalar(0.5);
    const bc = b.clone().add(c).multiplyScalar(0.5);
    const ca = c.clone().add(a).multiplyScalar(0.5);

    const uvab = uva.clone().add(uvb).multiplyScalar(0.5);
    const uvbc = uvb.clone().add(uvc).multiplyScalar(0.5);
    const uvca = uvc.clone().add(uva).multiplyScalar(0.5);

    pushTri(positions, uvs, a, ab, ca, uva, uvab, uvca);
    pushTri(positions, uvs, ab, b, bc, uvab, uvb, uvbc);
    pushTri(positions, uvs, ca, bc, c, uvca, uvbc, uvc);
    pushTri(positions, uvs, ab, bc, ca, uvab, uvbc, uvca);
  }

  return { positions, uvs };
}

/**
 * Scales selected faces around their centroid (great for beveling/tapering tips).
 */
export function scaleFaces(
  data: EditableMeshData,
  faceIndices: number[],
  factor: number
): EditableMeshData {
  const triCount = Math.floor(data.positions.length / 9);
  const selected = new Set(faceIndices.filter((i) => i >= 0 && i < triCount));
  if (selected.size === 0) return data;

  const { centroid } = getSelectionFrame(data, selected);
  const affectedKeys = new Set<string>();
  for (const idx of selected) {
    const [a, b, c] = getTriVerts(data, idx);
    affectedKeys.add(posKey(a));
    affectedKeys.add(posKey(b));
    affectedKeys.add(posKey(c));
  }

  const nextPos = [...data.positions];
  for (let i = 0; i < nextPos.length; i += 3) {
    const v = new THREE.Vector3(nextPos[i], nextPos[i + 1], nextPos[i + 2]);
    if (affectedKeys.has(posKey(v))) {
      v.sub(centroid).multiplyScalar(factor).add(centroid);
      nextPos[i] = v.x;
      nextPos[i + 1] = v.y;
      nextPos[i + 2] = v.z;
    }
  }

  return { positions: nextPos, uvs: [...data.uvs] };
}

/**
 * Knife / Plane Slice across the entire mesh along axis ('x' | 'y' | 'z') at coordinate `planeOffset`.
 * Splits every triangle intersecting the plane into clean sub-triangles (and optionally discards one half).
 */
export function sliceMeshByPlane(
  data: EditableMeshData,
  axis: 'x' | 'y' | 'z',
  planeOffset = 0,
  discardNegativeSide = false
): EditableMeshData {
  const triCount = Math.floor(data.positions.length / 9);
  const positions: number[] = [];
  const uvs: number[] = [];

  const getCoord = (v: THREE.Vector3) => v[axis] - planeOffset;

  const lerpVert = (
    v1: THREE.Vector3,
    uv1: THREE.Vector2,
    d1: number,
    v2: THREE.Vector3,
    uv2: THREE.Vector2,
    d2: number
  ) => {
    const t = d1 / (d1 - d2);
    return {
      v: v1.clone().lerp(v2, t),
      uv: uv1.clone().lerp(uv2, t),
    };
  };

  for (let i = 0; i < triCount; i++) {
    const verts = getTriVerts(data, i);
    const triUvs = getTriUVs(data, i);
    const dists = verts.map(getCoord);

    const posIdx: number[] = [];
    const negIdx: number[] = [];
    for (let k = 0; k < 3; k++) {
      if (dists[k] >= 0) posIdx.push(k);
      else negIdx.push(k);
    }

    if (negIdx.length === 0) {
      pushTri(positions, uvs, verts[0], verts[1], verts[2], triUvs[0], triUvs[1], triUvs[2]);
      continue;
    }
    if (posIdx.length === 0) {
      if (!discardNegativeSide) {
        pushTri(positions, uvs, verts[0], verts[1], verts[2], triUvs[0], triUvs[1], triUvs[2]);
      }
      continue;
    }

    // 1 vertex on one side, 2 on the other -> split into 3 triangles
    const loneOnPos = posIdx.length === 1;
    const i0 = loneOnPos ? posIdx[0] : negIdx[0];
    const i1 = (i0 + 1) % 3;
    const i2 = (i0 + 2) % 3;

    const p01 = lerpVert(verts[i0], triUvs[i0], dists[i0], verts[i1], triUvs[i1], dists[i1]);
    const p02 = lerpVert(verts[i0], triUvs[i0], dists[i0], verts[i2], triUvs[i2], dists[i2]);

    // Lone side triangle
    if (loneOnPos || !discardNegativeSide) {
      pushTri(positions, uvs, verts[i0], p01.v, p02.v, triUvs[i0], p01.uv, p02.uv);
    }
    // Two-vertex side quad (2 triangles)
    if (!loneOnPos || !discardNegativeSide) {
      pushTri(positions, uvs, p01.v, verts[i1], verts[i2], p01.uv, triUvs[i1], triUvs[2]);
      pushTri(positions, uvs, p01.v, verts[i2], p02.v, p01.uv, triUvs[2], p02.uv);
    }
  }

  return { positions, uvs };
}

/**
 * Simplifies / reduces polygon count via vertex-grid welding and degenerate triangle pruning.
 */
export function simplifyMesh(data: EditableMeshData, gridCellSize = 0.22): EditableMeshData {
  const triCount = Math.floor(data.positions.length / 9);
  const cell = Math.max(0.04, gridCellSize);
  const snap = (v: THREE.Vector3) =>
    new THREE.Vector3(
      Math.round(v.x / cell) * cell,
      Math.round(v.y / cell) * cell,
      Math.round(v.z / cell) * cell
    );

  const positions: number[] = [];
  const uvs: number[] = [];

  for (let i = 0; i < triCount; i++) {
    const [a, b, c] = getTriVerts(data, i);
    const [uva, uvb, uvc] = getTriUVs(data, i);
    const sa = snap(a);
    const sb = snap(b);
    const sc = snap(c);

    // Drop collapsed / degenerate triangles
    const area2 = new THREE.Vector3()
      .crossVectors(sb.clone().sub(sa), sc.clone().sub(sa))
      .lengthSq();
    if (area2 < 1e-7) continue;

    pushTri(positions, uvs, sa, sb, sc, uva, uvb, uvc);
  }

  if (positions.length === 0) return data;
  return { positions, uvs };
}

// --- Stage 1: Vertex / Edge / Loop Select / Bevel / Merge / Loop Cut / Transform ---

export interface UniqueVertex {
  key: string;
  position: THREE.Vector3;
}

export interface UniqueEdge {
  key: string;
  keyA: string;
  keyB: string;
  a: THREE.Vector3;
  b: THREE.Vector3;
}

export function extractUniqueVertices(data: EditableMeshData): UniqueVertex[] {
  const map = new Map<string, THREE.Vector3>();
  for (let i = 0; i < data.positions.length; i += 3) {
    const v = new THREE.Vector3(data.positions[i], data.positions[i + 1], data.positions[i + 2]);
    const k = posKey(v);
    if (!map.has(k)) map.set(k, v);
  }
  return Array.from(map.entries()).map(([key, position]) => ({ key, position }));
}

export function extractUniqueEdges(data: EditableMeshData): UniqueEdge[] {
  const map = new Map<string, UniqueEdge>();
  const triCount = Math.floor(data.positions.length / 9);
  for (let i = 0; i < triCount; i++) {
    const [a, b, c] = getTriVerts(data, i);
    const pairs: [THREE.Vector3, THREE.Vector3][] = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [p, q] of pairs) {
      const kp = posKey(p);
      const kq = posKey(q);
      if (kp === kq) continue;
      const ek = edgeKey(kp, kq);
      if (!map.has(ek)) {
        map.set(ek, { key: ek, keyA: kp, keyB: kq, a: p.clone(), b: q.clone() });
      }
    }
  }
  return Array.from(map.values());
}

/**
 * Traces an edge loop starting from `seedEdgeKey` by stepping through shared vertices
 * and choosing the outgoing edge most aligned with the current edge direction.
 */
export function getEdgeLoop(data: EditableMeshData, seedEdgeKey: string): string[] {
  const edges = extractUniqueEdges(data);
  const byKey = new Map(edges.map((e) => [e.key, e]));
  const seed = byKey.get(seedEdgeKey);
  if (!seed) return [];

  const vertToEdges = new Map<string, UniqueEdge[]>();
  for (const e of edges) {
    if (!vertToEdges.has(e.keyA)) vertToEdges.set(e.keyA, []);
    if (!vertToEdges.has(e.keyB)) vertToEdges.set(e.keyB, []);
    vertToEdges.get(e.keyA)!.push(e);
    vertToEdges.get(e.keyB)!.push(e);
  }

  const visited = new Set<string>([seed.key]);

  const walk = (startVertKey: string, initialDir: THREE.Vector3) => {
    let curVertKey = startVertKey;
    let curDir = initialDir.clone().normalize();

    for (let step = 0; step < 64; step++) {
      const incident = vertToEdges.get(curVertKey) ?? [];
      let best: { edge: UniqueEdge; nextVert: string; dir: THREE.Vector3; score: number } | null = null;

      for (const e of incident) {
        if (visited.has(e.key)) continue;
        const fromA = e.keyA === curVertKey;
        const pStart = fromA ? e.a : e.b;
        const pEnd = fromA ? e.b : e.a;
        const nextVert = fromA ? e.keyB : e.keyA;
        const dir = new THREE.Vector3().subVectors(pEnd, pStart).normalize();
        const score = dir.dot(curDir);
        if (score > 0.72 && (!best || score > best.score)) {
          best = { edge: e, nextVert, dir, score };
        }
      }

      if (!best) break;
      visited.add(best.edge.key);
      curVertKey = best.nextVert;
      curDir = best.dir;
    }
  };

  const dirAB = new THREE.Vector3().subVectors(seed.b, seed.a).normalize();
  walk(seed.keyB, dirAB);
  walk(seed.keyA, dirAB.clone().negate());

  return Array.from(visited);
}

/**
 * Collects all unique vertex keys belonging to the current sub-element selection.
 */
export function collectSelectedVertexKeys(
  data: EditableMeshData,
  subMode: 'vertex' | 'edge' | 'face',
  vertexKeys: string[],
  edgeKeys: string[],
  faceIndices: number[]
): Set<string> {
  const result = new Set<string>();
  if (subMode === 'vertex') {
    for (const k of vertexKeys) result.add(k);
    return result;
  }
  if (subMode === 'edge') {
    for (const ek of edgeKeys) {
      const [a, b] = ek.split('|');
      if (a) result.add(a);
      if (b) result.add(b);
    }
    return result;
  }
  const triCount = Math.floor(data.positions.length / 9);
  for (const idx of faceIndices) {
    if (idx < 0 || idx >= triCount) continue;
    const [a, b, c] = getTriVerts(data, idx);
    result.add(posKey(a));
    result.add(posKey(b));
    result.add(posKey(c));
  }
  return result;
}

export function getSelectionCentroid(
  data: EditableMeshData,
  selectedVertexKeys: Set<string>
): THREE.Vector3 | null {
  if (selectedVertexKeys.size === 0) return null;
  const unique = extractUniqueVertices(data);
  const center = new THREE.Vector3();
  let count = 0;
  for (const v of unique) {
    if (selectedVertexKeys.has(v.key)) {
      center.add(v.position);
      count++;
    }
  }
  return count > 0 ? center.divideScalar(count) : null;
}

/**
 * Translates all vertices matching `vertexKeys` by `delta` (in mesh local space)
 * and returns the updated mesh plus remapped vertex keys AND remapped edge keys.
 */
export function translateVertices(
  data: EditableMeshData,
  vertexKeys: Set<string>,
  delta: THREE.Vector3,
  selectedEdgeKeys: string[] = []
): { mesh: EditableMeshData; nextVertexKeys: string[]; nextEdgeKeys: string[] } {
  if (vertexKeys.size === 0) {
    return { mesh: data, nextVertexKeys: Array.from(vertexKeys), nextEdgeKeys: selectedEdgeKeys };
  }

  const nextPos = [...data.positions];
  const remap = new Map<string, string>();

  for (let i = 0; i < nextPos.length; i += 3) {
    const v = new THREE.Vector3(nextPos[i], nextPos[i + 1], nextPos[i + 2]);
    const k = posKey(v);
    if (vertexKeys.has(k)) {
      v.add(delta);
      nextPos[i] = v.x;
      nextPos[i + 1] = v.y;
      nextPos[i + 2] = v.z;
      remap.set(k, posKey(v));
    }
  }

  const nextVertexKeys = Array.from(new Set(Array.from(vertexKeys).map((k) => remap.get(k) ?? k)));
  const nextEdgeKeys = Array.from(
    new Set(
      selectedEdgeKeys
        .map((ek) => {
          const [ka, kb] = ek.split('|');
          if (!ka || !kb) return ek;
          const na = remap.get(ka) ?? ka;
          const nb = remap.get(kb) ?? kb;
          return edgeKey(na, nb);
        })
        .filter(Boolean)
    )
  );

  return {
    mesh: { positions: nextPos, uvs: [...data.uvs] },
    nextVertexKeys,
    nextEdgeKeys,
  };
}

/**
 * Merges selected vertices into their average centroid and removes collapsed triangles.
 */
export function mergeVerticesAtCenter(
  data: EditableMeshData,
  vertexKeys: Set<string>
): EditableMeshData {
  if (vertexKeys.size < 2) return data;
  const center = getSelectionCentroid(data, vertexKeys);
  if (!center) return data;

  const triCount = Math.floor(data.positions.length / 9);
  const positions: number[] = [];
  const uvs: number[] = [];

  for (let i = 0; i < triCount; i++) {
    const [a, b, c] = getTriVerts(data, i);
    const [uva, uvb, uvc] = getTriUVs(data, i);
    const na = vertexKeys.has(posKey(a)) ? center.clone() : a;
    const nb = vertexKeys.has(posKey(b)) ? center.clone() : b;
    const nc = vertexKeys.has(posKey(c)) ? center.clone() : c;

    const area2 = new THREE.Vector3()
      .crossVectors(nb.clone().sub(na), nc.clone().sub(na))
      .lengthSq();
    if (area2 < 1e-8) continue;

    pushTri(positions, uvs, na, nb, nc, uva, uvb, uvc);
  }

  return positions.length > 0 ? { positions, uvs } : data;
}

/**
 * Removes all triangles touching any vertex in `vertexKeys`.
 */
export function deleteVertices(
  data: EditableMeshData,
  vertexKeys: Set<string>
): EditableMeshData {
  if (vertexKeys.size === 0) return data;
  const triCount = Math.floor(data.positions.length / 9);
  const positions: number[] = [];
  const uvs: number[] = [];

  for (let i = 0; i < triCount; i++) {
    const [a, b, c] = getTriVerts(data, i);
    const [uva, uvb, uvc] = getTriUVs(data, i);
    if (vertexKeys.has(posKey(a)) || vertexKeys.has(posKey(b)) || vertexKeys.has(posKey(c))) {
      continue;
    }
    pushTri(positions, uvs, a, b, c, uva, uvb, uvc);
  }

  return positions.length > 0 ? { positions, uvs } : data;
}

/**
 * Bevels selected faces (extrudes slightly + tapers/insets to create a crisp chamfered bevel).
 */
export function bevelFaces(
  data: EditableMeshData,
  faceIndices: number[],
  width = 0.2,
  height = 0.12
): { mesh: EditableMeshData; newSelection: number[] } {
  const { mesh: extruded, newSelection } = extrudeFaces(data, faceIndices, height);
  const scaled = scaleFaces(extruded, newSelection, Math.max(0.2, 1 - width));
  return { mesh: scaled, newSelection };
}

/**
 * Arbitrary plane slice (used for Loop Cut perpendicular to any selected edge).
 */
export function sliceMeshByArbitraryPlane(
  data: EditableMeshData,
  planeNormal: THREE.Vector3,
  planePoint: THREE.Vector3
): EditableMeshData {
  const n = planeNormal.clone().normalize();
  const triCount = Math.floor(data.positions.length / 9);
  const positions: number[] = [];
  const uvs: number[] = [];

  const signedDist = (v: THREE.Vector3) => v.clone().sub(planePoint).dot(n);

  const lerpVert = (
    v1: THREE.Vector3,
    uv1: THREE.Vector2,
    d1: number,
    v2: THREE.Vector3,
    uv2: THREE.Vector2,
    d2: number
  ) => {
    const t = d1 / (d1 - d2);
    return {
      v: v1.clone().lerp(v2, t),
      uv: uv1.clone().lerp(uv2, t),
    };
  };

  for (let i = 0; i < triCount; i++) {
    const verts = getTriVerts(data, i);
    const triUvs = getTriUVs(data, i);
    const dists = verts.map(signedDist);

    const posIdx: number[] = [];
    const negIdx: number[] = [];
    for (let k = 0; k < 3; k++) {
      if (dists[k] >= 0) posIdx.push(k);
      else negIdx.push(k);
    }

    if (posIdx.length === 0 || negIdx.length === 0) {
      pushTri(positions, uvs, verts[0], verts[1], verts[2], triUvs[0], triUvs[1], triUvs[2]);
      continue;
    }

    const loneOnPos = posIdx.length === 1;
    const i0 = loneOnPos ? posIdx[0] : negIdx[0];
    const i1 = (i0 + 1) % 3;
    const i2 = (i0 + 2) % 3;

    const p01 = lerpVert(verts[i0], triUvs[i0], dists[i0], verts[i1], triUvs[i1], dists[i1]);
    const p02 = lerpVert(verts[i0], triUvs[i0], dists[i0], verts[i2], triUvs[i2], dists[i2]);

    pushTri(positions, uvs, verts[i0], p01.v, p02.v, triUvs[i0], p01.uv, p02.uv);
    pushTri(positions, uvs, p01.v, verts[i1], verts[i2], p01.uv, triUvs[i1], triUvs[2]);
    pushTri(positions, uvs, p01.v, verts[i2], p02.v, p01.uv, triUvs[2], p02.uv);
  }

  return { positions, uvs };
}

/**
 * Loop Cut perpendicular to the midpoint of a selected edge.
 */
export function loopCutAtEdge(data: EditableMeshData, edgeKeyStr: string): EditableMeshData {
  const edge = extractUniqueEdges(data).find((e) => e.key === edgeKeyStr);
  if (!edge) return data;
  const dir = new THREE.Vector3().subVectors(edge.b, edge.a);
  if (dir.lengthSq() < 1e-8) return data;
  const mid = edge.a.clone().add(edge.b).multiplyScalar(0.5);
  return sliceMeshByArbitraryPlane(data, dir.normalize(), mid);
}

/**
 * Joins multiple meshes into a single EditableMeshData in the active host's local space.
 */
export function joinEditableMeshes(
  parts: Array<{ mesh: EditableMeshData; relativeMatrix?: THREE.Matrix4 }>
): EditableMeshData {
  const positions: number[] = [];
  const uvs: number[] = [];
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();

  for (const part of parts) {
    const { mesh, relativeMatrix } = part;
    const triCount = Math.floor(mesh.positions.length / 9);
    const flipWinding = relativeMatrix ? relativeMatrix.determinant() < 0 : false;

    for (let i = 0; i < triCount; i++) {
      const bp = i * 9;
      const bu = i * 6;
      va.set(mesh.positions[bp], mesh.positions[bp + 1], mesh.positions[bp + 2]);
      vb.set(mesh.positions[bp + 3], mesh.positions[bp + 4], mesh.positions[bp + 5]);
      vc.set(mesh.positions[bp + 6], mesh.positions[bp + 7], mesh.positions[bp + 8]);
      if (relativeMatrix) {
        va.applyMatrix4(relativeMatrix);
        vb.applyMatrix4(relativeMatrix);
        vc.applyMatrix4(relativeMatrix);
      }

      if (flipWinding) {
        positions.push(va.x, va.y, va.z, vc.x, vc.y, vc.z, vb.x, vb.y, vb.z);
        uvs.push(
          mesh.uvs[bu], mesh.uvs[bu + 1],
          mesh.uvs[bu + 4], mesh.uvs[bu + 5],
          mesh.uvs[bu + 2], mesh.uvs[bu + 3]
        );
      } else {
        positions.push(va.x, va.y, va.z, vb.x, vb.y, vb.z, vc.x, vc.y, vc.z);
        uvs.push(
          mesh.uvs[bu], mesh.uvs[bu + 1],
          mesh.uvs[bu + 2], mesh.uvs[bu + 3],
          mesh.uvs[bu + 4], mesh.uvs[bu + 5]
        );
      }
    }
  }

  return { positions, uvs };
}

/**
 * Separates disconnected mesh shells (connected components sharing vertex positions)
 * into individual EditableMeshData items.
 */
export function separateLooseParts(data: EditableMeshData): EditableMeshData[] {
  const triCount = Math.floor(data.positions.length / 9);
  if (triCount === 0) return [];

  const vertToTris = new Map<string, number[]>();
  const triVertKeys: [string, string, string][] = [];

  for (let i = 0; i < triCount; i++) {
    const [a, b, c] = getTriVerts(data, i);
    const keys: [string, string, string] = [posKey(a), posKey(b), posKey(c)];
    triVertKeys.push(keys);
    for (const k of keys) {
      let arr = vertToTris.get(k);
      if (!arr) {
        arr = [];
        vertToTris.set(k, arr);
      }
      arr.push(i);
    }
  }

  const visited = new Uint8Array(triCount);
  const parts: EditableMeshData[] = [];

  for (let seed = 0; seed < triCount; seed++) {
    if (visited[seed]) continue;
    const queue = [seed];
    visited[seed] = 1;
    const positions: number[] = [];
    const uvs: number[] = [];

    while (queue.length > 0) {
      const cur = queue.pop()!;
      const bp = cur * 9;
      const bu = cur * 6;
      for (let k = 0; k < 9; k++) positions.push(data.positions[bp + k]);
      for (let k = 0; k < 6; k++) uvs.push(data.uvs[bu + k]);

      for (const vk of triVertKeys[cur]) {
        const neighbors = vertToTris.get(vk) ?? [];
        for (const nIdx of neighbors) {
          if (!visited[nIdx]) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }
    }

    parts.push({ positions, uvs });
  }

  return parts;
}

