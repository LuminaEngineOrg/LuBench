import * as THREE from 'three';
import type { EditableMeshData } from './meshEditor';
import type { Vec3Tuple } from '../store/useStudioStore';

export type KeyframeEasing = 'linear' | 'easeInOut' | 'step';
export type MorphMode = 'none' | 'inflate' | 'squash' | 'twist' | 'wave';

export interface SkeletonBone {
  id: string;
  name: string;
  parentId: string | null;
  head: Vec3Tuple;
  tail: Vec3Tuple;
  rotation: Vec3Tuple; // degrees
}

export interface TransformKeyframe {
  id: string;
  time: number; // seconds
  easing: KeyframeEasing;
  position: Vec3Tuple;
  rotation: Vec3Tuple; // degrees
  scale: Vec3Tuple;
}

export interface BoneKeyframe {
  id: string;
  boneId: string;
  time: number;
  easing: KeyframeEasing;
  rotation: Vec3Tuple; // degrees
}

export interface MorphKeyframe {
  id: string;
  time: number;
  easing: KeyframeEasing;
  weight: number; // 0..1
}

export interface ShaderUniformKeyframe {
  id: string;
  shaderId: string;
  time: number;
  easing: KeyframeEasing;
  speed: number;
  intensity: number;
  colorA: string;
  colorB: string;
}

export interface AnimationClipData {
  id: string;
  name: string;
  duration: number; // seconds
  fps: number;
  loop: boolean;
  targetObjectId: string | null;
  morphMode: MorphMode;
  transformKeys: TransformKeyframe[];
  boneKeys: BoneKeyframe[];
  morphKeys: MorphKeyframe[];
  shaderKeys: ShaderUniformKeyframe[];
}

export interface AutoSkinWeights {
  skinIndices: Uint16Array; // 4 bone indices per vertex
  skinWeights: Float32Array; // 4 normalized weights per vertex
}

export function createBonePreset(preset: 'humanoid' | 'tentacle' | 'arm'): SkeletonBone[] {
  if (preset === 'humanoid') {
    return [
      { id: 'b_root', name: 'Hips', parentId: null, head: { x: 0, y: 0.0, z: 0 }, tail: { x: 0, y: 0.45, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
      { id: 'b_spine', name: 'Spine', parentId: 'b_root', head: { x: 0, y: 0.45, z: 0 }, tail: { x: 0, y: 1.05, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
      { id: 'b_head', name: 'Head', parentId: 'b_spine', head: { x: 0, y: 1.05, z: 0 }, tail: { x: 0, y: 1.45, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
      { id: 'b_arm_l', name: 'Arm_L', parentId: 'b_spine', head: { x: 0.25, y: 0.95, z: 0 }, tail: { x: 0.9, y: 0.85, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
      { id: 'b_arm_r', name: 'Arm_R', parentId: 'b_spine', head: { x: -0.25, y: 0.95, z: 0 }, tail: { x: -0.9, y: 0.85, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
      { id: 'b_leg_l', name: 'Leg_L', parentId: 'b_root', head: { x: 0.22, y: 0.0, z: 0 }, tail: { x: 0.22, y: -0.75, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
      { id: 'b_leg_r', name: 'Leg_R', parentId: 'b_root', head: { x: -0.22, y: 0.0, z: 0 }, tail: { x: -0.22, y: -0.75, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
    ];
  }
  if (preset === 'arm') {
    return [
      { id: 'b_base', name: 'Base', parentId: null, head: { x: 0, y: 0, z: 0 }, tail: { x: 0, y: 0.55, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
      { id: 'b_upper', name: 'UpperArm', parentId: 'b_base', head: { x: 0, y: 0.55, z: 0 }, tail: { x: 0, y: 1.15, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
      { id: 'b_fore', name: 'ForeArm', parentId: 'b_upper', head: { x: 0, y: 1.15, z: 0 }, tail: { x: 0, y: 1.7, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
    ];
  }
  return [
    { id: 'b_seg1', name: 'Root', parentId: null, head: { x: 0, y: -0.45, z: 0 }, tail: { x: 0, y: 0.0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
    { id: 'b_seg2', name: 'Mid', parentId: 'b_seg1', head: { x: 0, y: 0.0, z: 0 }, tail: { x: 0, y: 0.45, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
    { id: 'b_seg3', name: 'Tip', parentId: 'b_seg2', head: { x: 0, y: 0.45, z: 0 }, tail: { x: 0, y: 0.9, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
  ];
}

export function createDefaultAnimationClip(targetObjectId: string | null): AnimationClipData {
  return {
    id: 'clip_1',
    name: 'Idle_Bounce',
    duration: 2.0,
    fps: 30,
    loop: true,
    targetObjectId,
    morphMode: 'squash',
    transformKeys: [
      {
        id: 'tk_1',
        time: 0,
        easing: 'easeInOut',
        position: { x: 0, y: 0.75, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1.5, y: 1.5, z: 1.5 },
      },
      {
        id: 'tk_2',
        time: 1.0,
        easing: 'easeInOut',
        position: { x: 0, y: 1.25, z: 0 },
        rotation: { x: 0, y: 180, z: 0 },
        scale: { x: 1.55, y: 1.55, z: 1.55 },
      },
      {
        id: 'tk_3',
        time: 2.0,
        easing: 'easeInOut',
        position: { x: 0, y: 0.75, z: 0 },
        rotation: { x: 0, y: 360, z: 0 },
        scale: { x: 1.5, y: 1.5, z: 1.5 },
      },
    ],
    boneKeys: [
      { id: 'bk_1', boneId: 'b_seg2', time: 0, easing: 'easeInOut', rotation: { x: 0, y: 0, z: -18 } },
      { id: 'bk_2', boneId: 'b_seg2', time: 1.0, easing: 'easeInOut', rotation: { x: 0, y: 0, z: 18 } },
      { id: 'bk_3', boneId: 'b_seg2', time: 2.0, easing: 'easeInOut', rotation: { x: 0, y: 0, z: -18 } },
      { id: 'bk_4', boneId: 'b_seg3', time: 0, easing: 'easeInOut', rotation: { x: 0, y: 0, z: -24 } },
      { id: 'bk_5', boneId: 'b_seg3', time: 1.0, easing: 'easeInOut', rotation: { x: 0, y: 0, z: 24 } },
      { id: 'bk_6', boneId: 'b_seg3', time: 2.0, easing: 'easeInOut', rotation: { x: 0, y: 0, z: -24 } },
    ],
    morphKeys: [
      { id: 'mk_1', time: 0, easing: 'easeInOut', weight: 0.0 },
      { id: 'mk_2', time: 1.0, easing: 'easeInOut', weight: 0.35 },
      { id: 'mk_3', time: 2.0, easing: 'easeInOut', weight: 0.0 },
    ],
    shaderKeys: [],
  };
}

function applyEasing(t: number, easing: KeyframeEasing): number {
  const x = Math.max(0, Math.min(1, t));
  if (easing === 'step') return x >= 1 ? 1 : 0;
  if (easing === 'easeInOut') return x * x * (3 - 2 * x);
  return x;
}

function lerpVec3(a: Vec3Tuple, b: Vec3Tuple, t: number): Vec3Tuple {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const cA = new THREE.Color(hexA);
  const cB = new THREE.Color(hexB);
  cA.lerp(cB, t);
  return `#${cA.getHexString()}`;
}

export function sampleTransformTrack(
  keys: TransformKeyframe[],
  time: number
): { position: Vec3Tuple; rotation: Vec3Tuple; scale: Vec3Tuple } | null {
  if (keys.length === 0) return null;
  const sorted = [...keys].sort((a, b) => a.time - b.time);
  if (time <= sorted[0].time) {
    return {
      position: { ...sorted[0].position },
      rotation: { ...sorted[0].rotation },
      scale: { ...sorted[0].scale },
    };
  }
  const last = sorted[sorted.length - 1];
  if (time >= last.time) {
    return {
      position: { ...last.position },
      rotation: { ...last.rotation },
      scale: { ...last.scale },
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (time >= k0.time && time <= k1.time) {
      const span = Math.max(1e-5, k1.time - k0.time);
      const t = applyEasing((time - k0.time) / span, k0.easing);
      return {
        position: lerpVec3(k0.position, k1.position, t),
        rotation: lerpVec3(k0.rotation, k1.rotation, t),
        scale: lerpVec3(k0.scale, k1.scale, t),
      };
    }
  }
  return null;
}

export function sampleBoneRotations(
  bones: SkeletonBone[],
  boneKeys: BoneKeyframe[],
  time: number
): Map<string, Vec3Tuple> {
  const out = new Map<string, Vec3Tuple>();
  for (const b of bones) {
    const bKeys = boneKeys.filter((k) => k.boneId === b.id).sort((a, c) => a.time - c.time);
    if (bKeys.length === 0) {
      out.set(b.id, { ...b.rotation });
      continue;
    }
    if (time <= bKeys[0].time) {
      out.set(b.id, { ...bKeys[0].rotation });
      continue;
    }
    const last = bKeys[bKeys.length - 1];
    if (time >= last.time) {
      out.set(b.id, { ...last.rotation });
      continue;
    }
    for (let i = 0; i < bKeys.length - 1; i++) {
      const k0 = bKeys[i];
      const k1 = bKeys[i + 1];
      if (time >= k0.time && time <= k1.time) {
        const t = applyEasing((time - k0.time) / Math.max(1e-5, k1.time - k0.time), k0.easing);
        out.set(b.id, lerpVec3(k0.rotation, k1.rotation, t));
        break;
      }
    }
  }
  return out;
}

export function sampleMorphWeight(keys: MorphKeyframe[], time: number): number {
  if (keys.length === 0) return 0;
  const sorted = [...keys].sort((a, b) => a.time - b.time);
  if (time <= sorted[0].time) return sorted[0].weight;
  const last = sorted[sorted.length - 1];
  if (time >= last.time) return last.weight;
  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (time >= k0.time && time <= k1.time) {
      const t = applyEasing((time - k0.time) / Math.max(1e-5, k1.time - k0.time), k0.easing);
      return k0.weight + (k1.weight - k0.weight) * t;
    }
  }
  return 0;
}

export function sampleShaderUniforms(
  keys: ShaderUniformKeyframe[],
  shaderId: string,
  time: number
): { speed: number; intensity: number; colorA: string; colorB: string } | null {
  const sKeys = keys.filter((k) => k.shaderId === shaderId).sort((a, b) => a.time - b.time);
  if (sKeys.length === 0) return null;
  if (time <= sKeys[0].time) {
    const k = sKeys[0];
    return { speed: k.speed, intensity: k.intensity, colorA: k.colorA, colorB: k.colorB };
  }
  const last = sKeys[sKeys.length - 1];
  if (time >= last.time) {
    return { speed: last.speed, intensity: last.intensity, colorA: last.colorA, colorB: last.colorB };
  }
  for (let i = 0; i < sKeys.length - 1; i++) {
    const k0 = sKeys[i];
    const k1 = sKeys[i + 1];
    if (time >= k0.time && time <= k1.time) {
      const t = applyEasing((time - k0.time) / Math.max(1e-5, k1.time - k0.time), k0.easing);
      return {
        speed: k0.speed + (k1.speed - k0.speed) * t,
        intensity: k0.intensity + (k1.intensity - k0.intensity) * t,
        colorA: lerpHexColor(k0.colorA, k1.colorA, t),
        colorB: lerpHexColor(k0.colorB, k1.colorB, t),
      };
    }
  }
  return null;
}

/**
 * Automatic Skinning (Envelope Distance-to-Bone-Segment Inverse-Power Weights):
 * Computes top-4 normalized bone indices & weights for every vertex in `mesh`.
 */
export function computeAutoSkinWeights(
  mesh: EditableMeshData,
  bones: SkeletonBone[],
  falloffPower = 3.2
): AutoSkinWeights {
  const vertCount = Math.floor(mesh.positions.length / 3);
  const skinIndices = new Uint16Array(vertCount * 4);
  const skinWeights = new Float32Array(vertCount * 4);

  if (bones.length === 0) {
    for (let v = 0; v < vertCount; v++) {
      skinWeights[v * 4] = 1;
    }
    return { skinIndices, skinWeights };
  }

  const p = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ap = new THREE.Vector3();

  for (let v = 0; v < vertCount; v++) {
    p.set(mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]);

    const influences: Array<{ idx: number; w: number }> = [];
    for (let bi = 0; bi < bones.length; bi++) {
      const bone = bones[bi];
      a.set(bone.head.x, bone.head.y, bone.head.z);
      b.set(bone.tail.x, bone.tail.y, bone.tail.z);
      ab.subVectors(b, a);
      ap.subVectors(p, a);
      const lenSq = Math.max(1e-6, ab.lengthSq());
      const proj = Math.max(0, Math.min(1, ap.dot(ab) / lenSq));
      const closestX = a.x + ab.x * proj;
      const closestY = a.y + ab.y * proj;
      const closestZ = a.z + ab.z * proj;
      const dist = Math.hypot(p.x - closestX, p.y - closestY, p.z - closestZ);
      const weight = 1 / Math.pow(dist + 0.045, falloffPower);
      influences.push({ idx: bi, w: weight });
    }

    influences.sort((x, y) => y.w - x.w);
    const top4 = influences.slice(0, 4);
    const sum = top4.reduce((acc, it) => acc + it.w, 0) || 1;

    for (let k = 0; k < 4; k++) {
      if (k < top4.length) {
        skinIndices[v * 4 + k] = top4[k].idx;
        skinWeights[v * 4 + k] = top4[k].w / sum;
      } else {
        skinIndices[v * 4 + k] = 0;
        skinWeights[v * 4 + k] = 0;
      }
    }
  }

  return { skinIndices, skinWeights };
}

/**
 * Generates a procedural morph target position array (for Inflate, Squash, Twist, Wave).
 */
export function buildMorphTargetPositions(
  basePositions: number[],
  mode: MorphMode
): Float32Array {
  const out = new Float32Array(basePositions.length);
  const vertCount = Math.floor(basePositions.length / 3);

  for (let i = 0; i < vertCount; i++) {
    const x = basePositions[i * 3];
    const y = basePositions[i * 3 + 1];
    const z = basePositions[i * 3 + 2];
    let nx = x;
    let ny = y;
    let nz = z;

    if (mode === 'inflate') {
      const len = Math.hypot(x, y, z) || 1;
      nx = x + (x / len) * 0.28;
      ny = y + (y / len) * 0.28;
      nz = z + (z / len) * 0.28;
    } else if (mode === 'squash') {
      nx = x * 1.28;
      ny = y * 0.72;
      nz = z * 1.28;
    } else if (mode === 'twist') {
      const ang = y * 1.35;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      nx = x * c - z * s;
      nz = x * s + z * c;
    } else if (mode === 'wave') {
      nx = x + Math.sin(y * 5.0) * 0.22;
      nz = z + Math.cos(y * 5.0) * 0.16;
    }

    out[i * 3] = nx;
    out[i * 3 + 1] = ny;
    out[i * 3 + 2] = nz;
  }
  return out;
}

/**
 * Builds a Three.js SkinnedMesh + Bone hierarchy + THREE.AnimationClip
 * ready for live playback AND direct glTF/GLB Animation Clip export!
 */
export function buildThreeRiggedSceneAndClip(opts: {
  objectName: string;
  meshData: EditableMeshData;
  material: THREE.Material;
  bones: SkeletonBone[];
  clip: AnimationClipData;
}): {
  root: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  threeBones: THREE.Bone[];
  threeClip: THREE.AnimationClip;
} {
  const { objectName, meshData, material, bones, clip } = opts;
  const root = new THREE.Group();
  root.name = `${objectName}_AnimatedRoot`;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(meshData.positions, 3));
  if (meshData.uvs.length > 0) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(meshData.uvs, 2));
  }
  geo.computeVertexNormals();

  // Attach morph target if enabled
  if (clip.morphMode !== 'none') {
    const morphPos = buildMorphTargetPositions(meshData.positions, clip.morphMode);
    geo.morphAttributes.position = [new THREE.Float32BufferAttribute(morphPos, 3)];
  }

  // Attach auto-skinning attributes
  const effectiveBones =
    bones.length > 0
      ? bones
      : [
          {
            id: 'b_default',
            name: 'RootBone',
            parentId: null,
            head: { x: 0, y: 0, z: 0 },
            tail: { x: 0, y: 0.5, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
          },
        ];

  const { skinIndices, skinWeights } = computeAutoSkinWeights(meshData, effectiveBones);
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  // Build hierarchical THREE.Bone tree
  const boneMap = new Map<string, THREE.Bone>();
  const threeBones: THREE.Bone[] = [];

  for (const b of effectiveBones) {
    const tb = new THREE.Bone();
    tb.name = b.name.replace(/[^a-zA-Z0-9_]/g, '_') || b.id;
    boneMap.set(b.id, tb);
    threeBones.push(tb);
  }

  const rootBones: THREE.Bone[] = [];
  for (const b of effectiveBones) {
    const tb = boneMap.get(b.id)!;
    const parentDef = b.parentId ? effectiveBones.find((p) => p.id === b.parentId) : null;
    if (parentDef && boneMap.has(parentDef.id)) {
      tb.position.set(
        b.head.x - parentDef.head.x,
        b.head.y - parentDef.head.y,
        b.head.z - parentDef.head.z
      );
      boneMap.get(parentDef.id)!.add(tb);
    } else {
      tb.position.set(b.head.x, b.head.y, b.head.z);
      rootBones.push(tb);
    }
  }

  const skinnedMesh = new THREE.SkinnedMesh(geo, material);
  skinnedMesh.name = objectName.replace(/[^a-zA-Z0-9_]/g, '_') || 'AnimatedMesh';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;

  for (const rb of rootBones) {
    skinnedMesh.add(rb);
  }
  const skeleton = new THREE.Skeleton(threeBones);
  skinnedMesh.bind(skeleton);
  root.add(skinnedMesh);

  // Build THREE.AnimationClip tracks (Transform + Bone Quaternions + Morph Weights)
  const tracks: THREE.KeyframeTrack[] = [];

  if (clip.transformKeys.length > 0) {
    const sorted = [...clip.transformKeys].sort((a, b) => a.time - b.time);
    const times = sorted.map((k) => k.time);
    const posVals: number[] = [];
    const rotVals: number[] = [];
    const sclVals: number[] = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();

    for (const k of sorted) {
      posVals.push(k.position.x, k.position.y, k.position.z);
      e.set(
        THREE.MathUtils.degToRad(k.rotation.x),
        THREE.MathUtils.degToRad(k.rotation.y),
        THREE.MathUtils.degToRad(k.rotation.z)
      );
      q.setFromEuler(e);
      rotVals.push(q.x, q.y, q.z, q.w);
      sclVals.push(k.scale.x, k.scale.y, k.scale.z);
    }

    tracks.push(new THREE.VectorKeyframeTrack(`${skinnedMesh.name}.position`, times, posVals));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${skinnedMesh.name}.quaternion`, times, rotVals));
    tracks.push(new THREE.VectorKeyframeTrack(`${skinnedMesh.name}.scale`, times, sclVals));
  }

  // Bone rotation tracks
  for (const b of effectiveBones) {
    const bKeys = clip.boneKeys
      .filter((k) => k.boneId === b.id)
      .sort((a, c) => a.time - c.time);
    if (bKeys.length === 0) continue;
    const tb = boneMap.get(b.id)!;
    const times = bKeys.map((k) => k.time);
    const quats: number[] = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const k of bKeys) {
      e.set(
        THREE.MathUtils.degToRad(k.rotation.x),
        THREE.MathUtils.degToRad(k.rotation.y),
        THREE.MathUtils.degToRad(k.rotation.z)
      );
      q.setFromEuler(e);
      quats.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${tb.name}.quaternion`, times, quats));
  }

  // Morph target influence track
  if (clip.morphMode !== 'none' && clip.morphKeys.length > 0) {
    const sorted = [...clip.morphKeys].sort((a, b) => a.time - b.time);
    const times = sorted.map((k) => k.time);
    const weights = sorted.map((k) => k.weight);
    tracks.push(
      new THREE.NumberKeyframeTrack(`${skinnedMesh.name}.morphTargetInfluences[0]`, times, weights)
    );
  }

  const threeClip = new THREE.AnimationClip(
    clip.name.replace(/[^a-zA-Z0-9_]/g, '_') || 'LuBenchClip',
    clip.duration,
    tracks
  );

  return { root, skinnedMesh, threeBones, threeClip };
}

