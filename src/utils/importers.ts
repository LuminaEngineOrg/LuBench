import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { geometryToEditableMesh, type EditableMeshData } from './meshEditor';

export interface ImportedMeshEntry {
  name: string;
  mesh: EditableMeshData;
  color: string;
  roughness: number;
  metalness: number;
}

function extractColorHex(mat: THREE.Material | THREE.Material[] | undefined): {
  color: string;
  roughness: number;
  metalness: number;
} {
  const m = Array.isArray(mat) ? mat[0] : mat;
  if (m && 'color' in m && m.color instanceof THREE.Color) {
    return {
      color: `#${m.color.getHexString()}`,
      roughness: 'roughness' in m && typeof m.roughness === 'number' ? m.roughness : 0.5,
      metalness: 'metalness' in m && typeof m.metalness === 'number' ? m.metalness : 0.1,
    };
  }
  return { color: '#b0bcd4', roughness: 0.5, metalness: 0.1 };
}

function collectMeshesFromRoot(root: THREE.Object3D, fallbackName: string): ImportedMeshEntry[] {
  root.updateMatrixWorld(true);

  // Compute overall bounding box to normalize huge/tiny imported models into studio scale (~2.5 units)
  const overallBox = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  overallBox.getSize(size);
  overallBox.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scaleFactor = maxDim > 8 || maxDim < 0.2 ? 2.5 / maxDim : 1.0;

  const normalizeMat = new THREE.Matrix4()
    .makeScale(scaleFactor, scaleFactor, scaleFactor)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -overallBox.min.y, -center.z));

  const results: ImportedMeshEntry[] = [];
  let idx = 1;

  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.geometry) return;
    const clonedGeo = child.geometry.clone();
    const fullMat = normalizeMat.clone().multiply(child.matrixWorld);
    clonedGeo.applyMatrix4(fullMat);
    const editable = geometryToEditableMesh(clonedGeo);
    clonedGeo.dispose();

    if (editable.positions.length < 9) return;
    const matInfo = extractColorHex(child.material);
    results.push({
      name: child.name || `${fallbackName}_${idx++}`,
      mesh: editable,
      ...matInfo,
    });
  });

  return results;
}

/**
 * Imports a .glb, .gltf, .obj, or .fbx File into editable LuBench meshes.
 */
export async function importModelFile(file: File): Promise<ImportedMeshEntry[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const baseName = file.name.replace(/\.[^.]+$/, '');

  if (ext === 'glb' || ext === 'gltf') {
    const buffer = await file.arrayBuffer();
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buffer, '', (res) => resolve(res), (err) => reject(err));
    });
    return collectMeshesFromRoot(gltf.scene, baseName);
  }

  if (ext === 'obj') {
    const text = await file.text();
    const loader = new OBJLoader();
    const obj = loader.parse(text);
    return collectMeshesFromRoot(obj, baseName);
  }

  if (ext === 'fbx') {
    const buffer = await file.arrayBuffer();
    const loader = new FBXLoader();
    const fbx = loader.parse(buffer, '');
    return collectMeshesFromRoot(fbx, baseName);
  }

  throw new Error(`Unsupported 3D model format: .${ext} (supported: .glb, .gltf, .obj, .fbx)`);
}

