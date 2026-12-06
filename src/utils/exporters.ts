import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import type { SceneObject, ShaderAsset, TextureAsset } from '../store/useStudioStore';
import {
  createPrimitiveGeometry,
  editableMeshToGeometry,
} from './meshEditor';
import { evaluateModifierStack } from './modifiers';
import { isTauriRuntime, joinPath, writeBinaryToDisk, writeTextToDisk } from './tauriBridge';

export { createPrimitiveGeometry };

export async function saveTextFile(
  filename: string,
  text: string,
  saveDirectory?: string,
  directSave = true
): Promise<string> {
  if (isTauriRuntime() && directSave && saveDirectory && saveDirectory.trim().length > 0) {
    const fullPath = joinPath(saveDirectory, filename);
    return await writeTextToDisk(fullPath, text);
  }
  downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
  return filename;
}

export async function saveBinaryFile(
  filename: string,
  bytes: Uint8Array,
  mime: string,
  saveDirectory?: string,
  directSave = true
): Promise<string> {
  if (isTauriRuntime() && directSave && saveDirectory && saveDirectory.trim().length > 0) {
    const fullPath = joinPath(saveDirectory, filename);
    return await writeBinaryToDisk(fullPath, bytes);
  }
  downloadBlob(new Blob([bytes.buffer as ArrayBuffer], { type: mime }), filename);
  return filename;
}

export function buildGeometryForObject(
  obj: SceneObject,
  allObjects: SceneObject[] = []
): THREE.BufferGeometry {
  if (obj.modifiers && obj.modifiers.length > 0) {
    const evaluated = evaluateModifierStack(obj, allObjects);
    if (evaluated.positions.length >= 9) {
      return editableMeshToGeometry(evaluated);
    }
  }
  if (obj.customMesh && obj.customMesh.positions.length >= 9) {
    return editableMeshToGeometry(obj.customMesh);
  }
  return createPrimitiveGeometry(obj.primitive, obj.segments);
}

export function buildExportGroup(
  objects: SceneObject[],
  textures: TextureAsset[]
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'LuBenchExportRoot';

  const loader = new THREE.TextureLoader();

  for (const obj of objects) {
    if (!obj.visible) continue;
    const geo = buildGeometryForObject(obj, objects);

    const matParams: THREE.MeshStandardMaterialParameters = {
      color: new THREE.Color(obj.material.color),
      roughness: obj.material.roughness,
      metalness: obj.material.metalness,
      emissive: new THREE.Color(obj.material.emissive),
      emissiveIntensity: obj.material.emissiveIntensity,
      opacity: obj.material.opacity,
      transparent: obj.material.opacity < 1,
      wireframe: obj.material.wireframe,
      flatShading: obj.material.flatShading,
      side: THREE.DoubleSide,
    };

    if (obj.material.textureId) {
      const tex = textures.find((t) => t.id === obj.material.textureId);
      if (tex?.albedoDataUrl) {
        const map = loader.load(tex.albedoDataUrl);
        map.colorSpace = THREE.SRGBColorSpace;
        matParams.map = map;
      }
      if (tex?.normalDataUrl) {
        matParams.normalMap = loader.load(tex.normalDataUrl);
      }
      if (tex?.roughnessDataUrl) {
        matParams.roughnessMap = loader.load(tex.roughnessDataUrl);
      }
      if (tex?.metalnessDataUrl) {
        matParams.metalnessMap = loader.load(tex.metalnessDataUrl);
        if (matParams.metalness === 0) matParams.metalness = 1;
      }
      if (tex?.aoDataUrl) {
        matParams.aoMap = loader.load(tex.aoDataUrl);
        matParams.aoMapIntensity = 0.85;
      }
      if (tex?.heightDataUrl) {
        matParams.bumpMap = loader.load(tex.heightDataUrl);
        matParams.bumpScale = 0.035;
      }
      if (tex?.emissiveDataUrl) {
        const emap = loader.load(tex.emissiveDataUrl);
        emap.colorSpace = THREE.SRGBColorSpace;
        matParams.emissiveMap = emap;
        if (obj.material.emissive === '#000000') {
          matParams.emissive = new THREE.Color('#ffffff');
        }
        if ((matParams.emissiveIntensity ?? 0) <= 0) {
          matParams.emissiveIntensity = 1.0;
        }
      }
    }

    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(matParams));
    mesh.name = obj.name;
    mesh.position.set(obj.position.x, obj.position.y, obj.position.z);
    mesh.rotation.set(
      THREE.MathUtils.degToRad(obj.rotation.x),
      THREE.MathUtils.degToRad(obj.rotation.y),
      THREE.MathUtils.degToRad(obj.rotation.z)
    );
    mesh.scale.set(obj.scale.x, obj.scale.y, obj.scale.z);
    mesh.userData = {
      luminaCollider: obj.collider,
      luminaShaderId: obj.material.shaderId,
    };
    group.add(mesh);
  }

  return group;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportSceneAsGLB(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  saveDirectory?: string,
  directSave = true
): Promise<string> {
  const group = buildExportGroup(objects, textures);
  const exporter = new GLTFExporter();

  return await new Promise<string>((resolve, reject) => {
    exporter.parse(
      group,
      async (result) => {
        try {
          if (result instanceof ArrayBuffer) {
            const saved = await saveBinaryFile(
              `${projectName}.glb`,
              new Uint8Array(result),
              'model/gltf-binary',
              saveDirectory,
              directSave
            );
            resolve(saved);
          } else {
            const json = JSON.stringify(result, null, 2);
            const saved = await saveTextFile(
              `${projectName}.gltf`,
              json,
              saveDirectory,
              directSave
            );
            resolve(saved);
          }
        } catch (err) {
          reject(err);
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

export async function exportSceneAsOBJ(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  saveDirectory?: string,
  directSave = true
): Promise<string> {
  const group = buildExportGroup(objects, textures);
  const exporter = new OBJExporter();
  const objText = exporter.parse(group);
  return await saveTextFile(`${projectName}.obj`, objText, saveDirectory, directSave);
}

export function buildLuminaAssetManifest(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  shaders: ShaderAsset[]
) {
  return {
    format: 'luasset',
    version: '1.2',
    engineTarget: 'LuminaEngine >=1.5.0',
    createdAt: new Date().toISOString(),
    name: projectName,
    objects: objects.map((o) => ({
      ...o,
      evaluatedMesh: evaluateModifierStack(o, objects),
    })),
    textures: textures.map((t) => ({
      id: t.id,
      name: t.name,
      pattern: t.pattern,
      size: t.size,
      maps: {
        albedo: t.albedoDataUrl,
        normal: t.normalDataUrl,
        roughness: t.roughnessDataUrl,
      },
    })),
    shaders,
  };
}

export async function exportLuminaAssetJson(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  shaders: ShaderAsset[],
  saveDirectory?: string,
  directSave = true
): Promise<string> {
  const manifest = buildLuminaAssetManifest(projectName, objects, textures, shaders);
  const text = JSON.stringify(manifest, null, 2);
  return await saveTextFile(`${projectName}.luasset.json`, text, saveDirectory, directSave);
}

export function generateLuminaSnippet(projectName: string, objects: SceneObject[]): string {
  const lines = [
    `// Auto-generated by LuBench v0.2.3 for LuminaEngine v1.5.1+`,
    `import * as THREE from 'three';`,
    `import { GameObject, BoxCollider, SphereCollider, RigidBody, Joint } from '@lumina-engine/core';`,
    ``,
    `export function spawn_${projectName.replace(/[^a-zA-Z0-9_]/g, '_')}(engine) {`,
    `  const byId = new Map();`,
    `  const spawned = [];`,
  ];

  for (const obj of objects) {
    if (!obj.visible) continue;
    const varName = obj.name.replace(/[^a-zA-Z0-9_]/g, '_');
    const evaluated = evaluateModifierStack(obj, objects);
    const triCount = Math.floor(evaluated.positions.length / 9);

    lines.push(`  {`);
    lines.push(`    // ${obj.name} (${triCount} tris, joint: ${obj.joint?.type ?? 'none'})`);
    lines.push(`    const go = new GameObject('${varName}');`);
    lines.push(`    const geo = new THREE.BoxGeometry(1, 1, 1); // Load ${projectName}.glb / ${projectName}.luasset.json`);
    lines.push(`    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({`);
    lines.push(`      color: '${obj.material.color}', roughness: ${obj.material.roughness}, metalness: ${obj.material.metalness}`);
    lines.push(`    }));`);
    lines.push(`    mesh.castShadow = true; mesh.receiveShadow = true;`);
    lines.push(`    go.transform.add(mesh);`);
    lines.push(`    go.transform.position.set(${obj.position.x.toFixed(2)}, ${obj.position.y.toFixed(2)}, ${obj.position.z.toFixed(2)});`);
    lines.push(`    go.transform.scale.set(${obj.scale.x.toFixed(2)}, ${obj.scale.y.toFixed(2)}, ${obj.scale.z.toFixed(2)});`);
    if (obj.collider.type === 'box' && (!obj.joint || obj.joint.type === 'none')) {
      lines.push(`    go.addComponent(BoxCollider, new THREE.Vector3(${obj.scale.x.toFixed(2)}, ${obj.scale.y.toFixed(2)}, ${obj.scale.z.toFixed(2)}));`);
      lines.push(`    go.addComponent(RigidBody, { bodyType: '${obj.collider.bodyType}' });`);
    } else if (obj.collider.type === 'sphere' && (!obj.joint || obj.joint.type === 'none')) {
      lines.push(`    go.addComponent(SphereCollider, ${(0.65 * Math.max(obj.scale.x, obj.scale.y, obj.scale.z)).toFixed(2)});`);
      lines.push(`    go.addComponent(RigidBody, { bodyType: '${obj.collider.bodyType}' });`);
    }
    lines.push(`    byId.set('${obj.id}', go);`);
    lines.push(`    spawned.push(go);`);
    lines.push(`  }`);
  }

  // Wire mechanical Joints (Welds, Hinges, Wheels, Levers, Sliders, Springs)
  lines.push(``);
  lines.push(`  // Mechanical Joints & Hierarchy (keeps parts attached during active physics)`);
  for (const obj of objects) {
    if (!obj.visible || !obj.joint || obj.joint.type === 'none') continue;
    const j = obj.joint;
    lines.push(
      `  byId.get('${obj.id}')?.addComponent(Joint, { type: '${j.type}', parent: ${j.parentId ? `byId.get('${j.parentId}')` : 'null'}, anchor: new THREE.Vector3(${j.anchor.x}, ${j.anchor.y}, ${j.anchor.z}), axis: new THREE.Vector3(${j.axis.x}, ${j.axis.y}, ${j.axis.z}), minLimit: ${j.minLimit}, maxLimit: ${j.maxLimit}, spinSpeed: ${j.spinSpeed} });`
    );
  }

  lines.push(``);
  lines.push(`  for (const go of spawned) engine.addGameObject(go);`);
  lines.push(`  return { spawned, byId };`, `}`);
  return lines.join('\n');
}
