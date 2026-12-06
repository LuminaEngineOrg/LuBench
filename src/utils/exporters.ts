import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import type { PrimitiveType, SceneObject, ShaderAsset, TextureAsset } from '../store/useStudioStore';

export function createPrimitiveGeometry(primitive: PrimitiveType): THREE.BufferGeometry {
  switch (primitive) {
    case 'sphere':
      return new THREE.SphereGeometry(0.65, 32, 24);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.55, 0.55, 1.2, 28);
    case 'cone':
      return new THREE.ConeGeometry(0.65, 1.3, 28);
    case 'torus':
      return new THREE.TorusGeometry(0.55, 0.22, 20, 40);
    case 'plane':
      return new THREE.PlaneGeometry(1.5, 1.5, 1, 1);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(0.7, 0);
    case 'box':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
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
    const geo = createPrimitiveGeometry(obj.primitive);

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
  textures: TextureAsset[]
): Promise<void> {
  const group = buildExportGroup(objects, textures);
  const exporter = new GLTFExporter();

  await new Promise<void>((resolve, reject) => {
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          downloadBlob(new Blob([result], { type: 'model/gltf-binary' }), `${projectName}.glb`);
          resolve();
        } else {
          const json = JSON.stringify(result, null, 2);
          downloadBlob(new Blob([json], { type: 'application/json' }), `${projectName}.gltf`);
          resolve();
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

export function exportSceneAsOBJ(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[]
) {
  const group = buildExportGroup(objects, textures);
  const exporter = new OBJExporter();
  const objText = exporter.parse(group);
  downloadBlob(new Blob([objText], { type: 'text/plain;charset=utf-8' }), `${projectName}.obj`);
}

export function buildLuminaAssetManifest(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  shaders: ShaderAsset[]
) {
  return {
    format: 'luasset',
    version: '1.0',
    engineTarget: 'LuminaEngine >=1.5.0',
    createdAt: new Date().toISOString(),
    name: projectName,
    objects,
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

export function exportLuminaAssetJson(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  shaders: ShaderAsset[]
) {
  const manifest = buildLuminaAssetManifest(projectName, objects, textures, shaders);
  const text = JSON.stringify(manifest, null, 2);
  downloadBlob(new Blob([text], { type: 'application/json' }), `${projectName}.luasset.json`);
}

export function generateLuminaSnippet(projectName: string, objects: SceneObject[]): string {
  const lines = [
    `// Auto-generated by LuBench v0.1.0 for LuminaEngine v1.5+`,
    `import * as THREE from 'three';`,
    `import { GameObject, BoxCollider, SphereCollider, RigidBody } from '@lumina-engine/core';`,
    ``,
    `export function spawn_${projectName.replace(/[^a-zA-Z0-9_]/g, '_')}(engine) {`,
    `  const spawned = [];`,
  ];

  for (const obj of objects) {
    if (!obj.visible) continue;
    const varName = obj.name.replace(/[^a-zA-Z0-9_]/g, '_');
    const geoExpr =
      obj.primitive === 'sphere'
        ? `new THREE.SphereGeometry(0.65, 32, 24)`
        : obj.primitive === 'cylinder'
          ? `new THREE.CylinderGeometry(0.55, 0.55, 1.2, 28)`
          : obj.primitive === 'cone'
            ? `new THREE.ConeGeometry(0.65, 1.3, 28)`
            : obj.primitive === 'torus'
              ? `new THREE.TorusGeometry(0.55, 0.22, 20, 40)`
              : obj.primitive === 'plane'
                ? `new THREE.PlaneGeometry(1.5, 1.5)`
                : obj.primitive === 'icosahedron'
                  ? `new THREE.IcosahedronGeometry(0.7, 0)`
                  : `new THREE.BoxGeometry(1, 1, 1)`;

    lines.push(`  {`);
    lines.push(`    const go = new GameObject('${varName}');`);
    lines.push(`    const mesh = new THREE.Mesh(${geoExpr}, new THREE.MeshStandardMaterial({`);
    lines.push(`      color: '${obj.material.color}', roughness: ${obj.material.roughness}, metalness: ${obj.material.metalness}`);
    lines.push(`    }));`);
    lines.push(`    mesh.castShadow = true; mesh.receiveShadow = true;`);
    lines.push(`    go.transform.add(mesh);`);
    lines.push(`    go.transform.position.set(${obj.position.x.toFixed(2)}, ${obj.position.y.toFixed(2)}, ${obj.position.z.toFixed(2)});`);
    lines.push(`    go.transform.scale.set(${obj.scale.x.toFixed(2)}, ${obj.scale.y.toFixed(2)}, ${obj.scale.z.toFixed(2)});`);
    if (obj.collider.type === 'box') {
      lines.push(`    go.addComponent(BoxCollider, new THREE.Vector3(${obj.scale.x.toFixed(2)}, ${obj.scale.y.toFixed(2)}, ${obj.scale.z.toFixed(2)}));`);
      lines.push(`    go.addComponent(RigidBody, { bodyType: '${obj.collider.bodyType}' });`);
    } else if (obj.collider.type === 'sphere') {
      lines.push(`    go.addComponent(SphereCollider, ${(0.65 * Math.max(obj.scale.x, obj.scale.y, obj.scale.z)).toFixed(2)});`);
      lines.push(`    go.addComponent(RigidBody, { bodyType: '${obj.collider.bodyType}' });`);
    }
    lines.push(`    engine.addGameObject(go);`);
    lines.push(`    spawned.push(go);`);
    lines.push(`  }`);
  }

  lines.push(`  return spawned;`, `}`);
  return lines.join('\n');
}

