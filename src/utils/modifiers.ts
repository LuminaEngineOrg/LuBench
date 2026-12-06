import * as THREE from 'three';
import {
  createEditableMeshFromPrimitive,
  simplifyMesh,
  subdivideMesh,
  type EditableMeshData,
} from './meshEditor';
import { evaluateBooleanCSG, type BooleanOperation } from './csg';
import type { SceneObject } from '../store/useStudioStore';

export type ModifierType = 'mirror' | 'array' | 'subsurf' | 'decimate' | 'boolean';

export interface MirrorModifier {
  id: string;
  type: 'mirror';
  enabled: boolean;
  axis: 'x' | 'y' | 'z';
  offset: number;
}

export interface ArrayModifier {
  id: string;
  type: 'array';
  enabled: boolean;
  count: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotateY: number;
}

export interface SubsurfModifier {
  id: string;
  type: 'subsurf';
  enabled: boolean;
  levels: number;
  smoothFactor: number;
}

export interface DecimateModifier {
  id: string;
  type: 'decimate';
  enabled: boolean;
  cellSize: number;
}

export interface BooleanModifier {
  id: string;
  type: 'boolean';
  enabled: boolean;
  operation: BooleanOperation;
  targetObjectId: string;
}

export type MeshModifier =
  | MirrorModifier
  | ArrayModifier
  | SubsurfModifier
  | DecimateModifier
  | BooleanModifier;

function posKey(x: number, y: number, z: number): string {
  return `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;
}

function applyMirror(data: EditableMeshData, mod: MirrorModifier): EditableMeshData {
  const positions = [...data.positions];
  const uvs = [...data.uvs];
  const triCount = Math.floor(data.positions.length / 9);
  const axisIdx = mod.axis === 'x' ? 0 : mod.axis === 'y' ? 1 : 2;
  const pivot2 = mod.offset * 2;

  for (let i = 0; i < triCount; i++) {
    const bp = i * 9;
    const bu = i * 6;
    const v0 = [data.positions[bp], data.positions[bp + 1], data.positions[bp + 2]];
    const v1 = [data.positions[bp + 3], data.positions[bp + 4], data.positions[bp + 5]];
    const v2 = [data.positions[bp + 6], data.positions[bp + 7], data.positions[bp + 8]];

    v0[axisIdx] = pivot2 - v0[axisIdx];
    v1[axisIdx] = pivot2 - v1[axisIdx];
    v2[axisIdx] = pivot2 - v2[axisIdx];

    // Swap v1 & v2 winding so mirrored face normals point outward
    positions.push(v0[0], v0[1], v0[2], v2[0], v2[1], v2[2], v1[0], v1[1], v1[2]);
    uvs.push(
      data.uvs[bu], data.uvs[bu + 1],
      data.uvs[bu + 4], data.uvs[bu + 5],
      data.uvs[bu + 2], data.uvs[bu + 3]
    );
  }

  return { positions, uvs };
}

function applyArray(data: EditableMeshData, mod: ArrayModifier): EditableMeshData {
  const count = Math.max(1, Math.min(20, Math.round(mod.count)));
  const positions: number[] = [];
  const uvs: number[] = [];
  const v = new THREE.Vector3();
  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  for (let k = 0; k < count; k++) {
    euler.set(0, THREE.MathUtils.degToRad(mod.rotateY * k), 0);
    q.setFromEuler(euler);
    pos.set(mod.offsetX * k, mod.offsetY * k, mod.offsetZ * k);
    mat.compose(pos, q, one);

    for (let i = 0; i < data.positions.length; i += 3) {
      v.set(data.positions[i], data.positions[i + 1], data.positions[i + 2]).applyMatrix4(mat);
      positions.push(v.x, v.y, v.z);
    }
    for (let i = 0; i < data.uvs.length; i++) {
      uvs.push(data.uvs[i]);
    }
  }

  return { positions, uvs };
}

/**
 * Smooth Subdivision Surface (subdivide + Laplacian / Catmull-like vertex relaxation).
 */
function applySubsurf(data: EditableMeshData, mod: SubsurfModifier): EditableMeshData {
  const levels = Math.max(1, Math.min(3, Math.round(mod.levels)));
  const smooth = Math.min(1, Math.max(0, mod.smoothFactor));
  let cur = data;

  for (let lvl = 0; lvl < levels; lvl++) {
    // Safety cap to keep UI responsive
    if (cur.positions.length / 9 > 12000) break;
    cur = subdivideMesh(cur, []);

    if (smooth > 0) {
      // Build unique vertex adjacency for smooth vertex relaxation
      const neighbors = new Map<string, Set<string>>();
      const coords = new Map<string, THREE.Vector3>();
      const triCount = Math.floor(cur.positions.length / 9);

      const registerEdge = (k1: string, k2: string) => {
        if (k1 === k2) return;
        let s1 = neighbors.get(k1);
        if (!s1) { s1 = new Set(); neighbors.set(k1, s1); }
        s1.add(k2);
        let s2 = neighbors.get(k2);
        if (!s2) { s2 = new Set(); neighbors.set(k2, s2); }
        s2.add(k1);
      };

      for (let i = 0; i < triCount; i++) {
        const b = i * 9;
        const p0 = new THREE.Vector3(cur.positions[b], cur.positions[b + 1], cur.positions[b + 2]);
        const p1 = new THREE.Vector3(cur.positions[b + 3], cur.positions[b + 4], cur.positions[b + 5]);
        const p2 = new THREE.Vector3(cur.positions[b + 6], cur.positions[b + 7], cur.positions[b + 8]);
        const k0 = posKey(p0.x, p0.y, p0.z);
        const k1 = posKey(p1.x, p1.y, p1.z);
        const k2 = posKey(p2.x, p2.y, p2.z);
        if (!coords.has(k0)) coords.set(k0, p0);
        if (!coords.has(k1)) coords.set(k1, p1);
        if (!coords.has(k2)) coords.set(k2, p2);
        registerEdge(k0, k1);
        registerEdge(k1, k2);
        registerEdge(k2, k0);
      }

      const relaxed = new Map<string, THREE.Vector3>();
      for (const [key, v] of coords.entries()) {
        const adj = neighbors.get(key);
        if (!adj || adj.size === 0) {
          relaxed.set(key, v);
          continue;
        }
        const avg = new THREE.Vector3();
        for (const nk of adj) {
          const nv = coords.get(nk);
          if (nv) avg.add(nv);
        }
        avg.divideScalar(adj.size);
        relaxed.set(key, v.clone().lerp(avg, smooth * 0.65));
      }

      const nextPositions = [...cur.positions];
      for (let i = 0; i < nextPositions.length; i += 3) {
        const k = posKey(nextPositions[i], nextPositions[i + 1], nextPositions[i + 2]);
        const rv = relaxed.get(k);
        if (rv) {
          nextPositions[i] = rv.x;
          nextPositions[i + 1] = rv.y;
          nextPositions[i + 2] = rv.z;
        }
      }
      cur = { positions: nextPositions, uvs: cur.uvs };
    }
  }

  return cur;
}

function objectWorldMatrix(obj: SceneObject): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3(obj.position.x, obj.position.y, obj.position.z);
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      THREE.MathUtils.degToRad(obj.rotation.x),
      THREE.MathUtils.degToRad(obj.rotation.y),
      THREE.MathUtils.degToRad(obj.rotation.z)
    )
  );
  const scale = new THREE.Vector3(obj.scale.x, obj.scale.y, obj.scale.z);
  return m.compose(pos, quat, scale);
}

/**
 * Evaluates a SceneObject's full non-destructive modifier stack in order.
 */
export function evaluateModifierStack(
  host: SceneObject,
  allObjects: SceneObject[]
): EditableMeshData {
  let mesh: EditableMeshData =
    host.customMesh ?? createEditableMeshFromPrimitive(host.primitive, host.segments);

  if (!host.modifiers || host.modifiers.length === 0) return mesh;

  for (const mod of host.modifiers) {
    if (!mod.enabled) continue;

    switch (mod.type) {
      case 'mirror':
        mesh = applyMirror(mesh, mod);
        break;
      case 'array':
        mesh = applyArray(mesh, mod);
        break;
      case 'subsurf':
        mesh = applySubsurf(mesh, mod);
        break;
      case 'decimate':
        mesh = simplifyMesh(mesh, mod.cellSize);
        break;
      case 'boolean': {
        const target = allObjects.find((o) => o.id === mod.targetObjectId && o.id !== host.id);
        if (!target) break;
        const targetMesh =
          target.customMesh ?? createEditableMeshFromPrimitive(target.primitive, target.segments);
        const hostInv = objectWorldMatrix(host).invert();
        const relative = hostInv.multiply(objectWorldMatrix(target));
        mesh = evaluateBooleanCSG(mesh, targetMesh, mod.operation, relative);
        break;
      }
    }
  }

  return mesh;
}

