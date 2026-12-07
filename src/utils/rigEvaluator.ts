import * as THREE from 'three';
import type { ObjectJoint, SceneObject, Vec3Tuple } from '../store/useStudioStore';

export const DEFAULT_JOINT: ObjectJoint = {
  type: 'none',
  parentId: null,
  anchor: { x: 0, y: 0, z: 0 },
  axis: { x: 0, y: 1, z: 0 },
  steerAxis: { x: 0, y: 1, z: 0 },
  minLimit: -60,
  maxLimit: 60,
  currentValue: 0,
  spinSpeed: 0,
  steerAngle: 0,
  stiffness: 0.5,
  linkedSourceId: null,
  linkRatio: 1,
};

export function createBaseMatrix(obj: SceneObject): THREE.Matrix4 {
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

function makePivotRotationMatrix(anchor: Vec3Tuple, axisVec: Vec3Tuple, angleRad: number): THREE.Matrix4 {
  const axis = new THREE.Vector3(axisVec.x, axisVec.y, axisVec.z);
  if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0);
  else axis.normalize();

  const t1 = new THREE.Matrix4().makeTranslation(anchor.x, anchor.y, anchor.z);
  const r = new THREE.Matrix4().makeRotationAxis(axis, angleRad);
  const t2 = new THREE.Matrix4().makeTranslation(-anchor.x, -anchor.y, -anchor.z);
  return t1.multiply(r).multiply(t2);
}

function makeTranslationAlongAxis(axisVec: Vec3Tuple, distance: number): THREE.Matrix4 {
  const axis = new THREE.Vector3(axisVec.x, axisVec.y, axisVec.z);
  if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0);
  else axis.normalize();
  return new THREE.Matrix4().makeTranslation(
    axis.x * distance,
    axis.y * distance,
    axis.z * distance
  );
}

export function collectDescendantIds(objects: SceneObject[], rootId: string): string[] {
  const result: string[] = [];
  const childrenMap = new Map<string, string[]>();
  for (const o of objects) {
    const pid = o.joint && o.joint.type !== 'none' ? o.joint.parentId : null;
    if (pid && pid !== o.id) {
      const list = childrenMap.get(pid);
      if (list) list.push(o.id);
      else childrenMap.set(pid, [o.id]);
    }
  }
  const visited = new Set<string>([rootId]);
  const stack = [...(childrenMap.get(rootId) ?? [])];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    result.push(cur);
    const kids = childrenMap.get(cur);
    if (kids) {
      for (const k of kids) stack.push(k);
    }
  }
  return result;
}

export interface EvaluatedRigResult {
  worldMatrices: Map<string, THREE.Matrix4>;
  deltaMatrices: Map<string, THREE.Matrix4>;
  effectiveAnchors: Map<string, THREE.Vector3>;
}

/**
 * Evaluates all parent-child welds, hinges, wheels, sliders, levers, and springs
 * in topological order (safely preventing circular parent loops).
 *
 * Returns each object's final world matrix so welded parts (like door glass, mirror, handle)
 * stay rigidly locked to moving parent parts (like an opening door or lifted trunk).
 */
export function evaluateRigTransforms(
  objects: SceneObject[],
  simTimeSec = 0,
  simPlaying = false
): EvaluatedRigResult {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const baseMats = new Map<string, THREE.Matrix4>();
  const worldMatrices = new Map<string, THREE.Matrix4>();
  const deltaMatrices = new Map<string, THREE.Matrix4>();
  const effectiveAnchors = new Map<string, THREE.Vector3>();

  for (const obj of objects) {
    baseMats.set(obj.id, createBaseMatrix(obj));
  }

  // Helper to resolve linked driver value (e.g., steering wheel driving front wheels)
  const getDriverValue = (obj: SceneObject): number => {
    const j = obj.joint;
    if (!j || !j.linkedSourceId) return 0;
    const src = byId.get(j.linkedSourceId);
    if (!src || !src.joint) return 0;
    return src.joint.currentValue * (j.linkRatio ?? 1);
  };

  const visiting = new Set<string>();
  const resolved = new Set<string>();

  const resolve = (id: string) => {
    if (resolved.has(id)) return;
    const obj = byId.get(id);
    if (!obj) return;

    // Cycle guard
    if (visiting.has(id)) {
      const bm = baseMats.get(id)!;
      worldMatrices.set(id, bm.clone());
      deltaMatrices.set(id, new THREE.Matrix4());
      resolved.add(id);
      return;
    }

    visiting.add(id);
    const j = obj.joint;

    // Resolve parent first so we inherit its delta motion (including parent base transform!)
    let parentDelta = new THREE.Matrix4();
    const hasValidParent =
      Boolean(j && j.type !== 'none' && j.parentId && byId.has(j.parentId) && j.parentId !== id);
    if (hasValidParent && j.parentId) {
      resolve(j.parentId);
      parentDelta = deltaMatrices.get(j.parentId) ?? new THREE.Matrix4();
    }

    // Compute this object's own local joint motion matrix
    let localJointDelta = new THREE.Matrix4();
    if (j && j.type !== 'none') {
      const driverVal = getDriverValue(obj);

      if (j.type === 'hinge' || j.type === 'lever') {
        const rawDeg = j.currentValue + driverVal;
        const clamped = Math.max(j.minLimit, Math.min(j.maxLimit, rawDeg));
        localJointDelta = makePivotRotationMatrix(
          j.anchor,
          j.axis,
          THREE.MathUtils.degToRad(clamped)
        );
      } else if (j.type === 'wheel') {
        const spinDeg = j.currentValue + (simPlaying ? j.spinSpeed * simTimeSec : 0);
        const steerDeg = Math.max(
          j.minLimit,
          Math.min(j.maxLimit, j.steerAngle + driverVal)
        );
        const spinMat = makePivotRotationMatrix(
          j.anchor,
          j.axis,
          THREE.MathUtils.degToRad(spinDeg)
        );
        const steerMat = makePivotRotationMatrix(
          j.anchor,
          j.steerAxis ?? { x: 0, y: 1, z: 0 },
          THREE.MathUtils.degToRad(steerDeg)
        );
        // Apply spin first, then steer around the wheel's steering kingpin axis
        localJointDelta = steerMat.multiply(spinMat);
      } else if (j.type === 'slider') {
        const rawDist = j.currentValue + driverVal;
        const clamped = Math.max(j.minLimit, Math.min(j.maxLimit, rawDist));
        localJointDelta = makeTranslationAlongAxis(j.axis, clamped);
      } else if (j.type === 'spring') {
        const osc = simPlaying
          ? Math.sin(simTimeSec * (2 + j.stiffness * 6)) * (j.maxLimit - j.minLimit) * 0.25
          : 0;
        const clamped = Math.max(j.minLimit, Math.min(j.maxLimit, j.currentValue + driverVal + osc));
        localJointDelta = makeTranslationAlongAxis(j.axis, clamped);
      }
      // 'weld': localJointDelta stays Identity -> moves 100% rigidly with parentDelta!
    }

    if (!hasValidParent) {
      // Root object: propagate its world transform + optional root joint to children
      const rootBase = baseMats.get(id)!;
      const finalWorld = rootBase.clone().multiply(localJointDelta);
      deltaMatrices.set(id, finalWorld.clone());
      worldMatrices.set(id, finalWorld);
      if (j && j.type !== 'none') {
        const anchorWorld = new THREE.Vector3(j.anchor.x, j.anchor.y, j.anchor.z).applyMatrix4(rootBase);
        effectiveAnchors.set(id, anchorWorld);
      }
      visiting.delete(id);
      resolved.add(id);
      return;
    }

    // Child object: Total delta = ParentDelta * LocalJointDelta
    const totalDelta = parentDelta.clone().multiply(localJointDelta);
    const finalWorld = totalDelta.clone().multiply(baseMats.get(id)!);

    deltaMatrices.set(id, totalDelta);
    worldMatrices.set(id, finalWorld);

    if (j && j.type !== 'none') {
      const anchorWorld = new THREE.Vector3(j.anchor.x, j.anchor.y, j.anchor.z).applyMatrix4(
        parentDelta
      );
      effectiveAnchors.set(id, anchorWorld);
    }

    visiting.delete(id);
    resolved.add(id);
  };

  for (const obj of objects) {
    resolve(obj.id);
  }

  return { worldMatrices, deltaMatrices, effectiveAnchors };
}

/**
 * Checks if assigning `candidateParentId` to `objectId` would create a cycle.
 */
export function wouldCreateJointCycle(
  objects: SceneObject[],
  objectId: string,
  candidateParentId: string | null
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === objectId) return true;
  const byId = new Map(objects.map((o) => [o.id, o]));
  let cur: string | null = candidateParentId;
  const seen = new Set<string>();
  while (cur) {
    if (cur === objectId) return true;
    if (seen.has(cur)) break;
    seen.add(cur);
    cur = byId.get(cur)?.joint?.parentId ?? null;
  }
  return false;
}
