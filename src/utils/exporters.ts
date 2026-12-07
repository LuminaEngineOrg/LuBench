import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import type {
  PrefabMetadata,
  SceneObject,
  ShaderAsset,
  TextureAsset,
} from '../store/useStudioStore';
import {
  computeConvexHull,
  computeMeshBounds,
  generateLodChainForObject,
  type LodConfig,
} from './lodAndPhysics';
import {
  buildThreeRiggedSceneAndClip,
  type AnimationClipData,
  type SkeletonBone,
} from './animationEngine';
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

export async function exportAnimatedGLB(
  projectName: string,
  targetObj: SceneObject,
  allObjects: SceneObject[],
  textures: TextureAsset[],
  bones: SkeletonBone[],
  clip: AnimationClipData,
  saveDirectory?: string,
  directSave = true
): Promise<string> {
  const evaluated = evaluateModifierStack(targetObj, allObjects);
  const matParams: THREE.MeshStandardMaterialParameters = {
    color: new THREE.Color(targetObj.material.color),
    roughness: targetObj.material.roughness,
    metalness: targetObj.material.metalness,
    side: THREE.DoubleSide,
  };
  if (targetObj.material.textureId) {
    const tex = textures.find((t) => t.id === targetObj.material.textureId);
    if (tex?.albedoDataUrl) {
      const map = new THREE.TextureLoader().load(tex.albedoDataUrl);
      map.colorSpace = THREE.SRGBColorSpace;
      matParams.map = map;
    }
  }
  const material = new THREE.MeshStandardMaterial(matParams);
  const { root, threeClip } = buildThreeRiggedSceneAndClip({
    objectName: targetObj.name,
    meshData: evaluated,
    material,
    bones,
    clip,
  });

  const exporter = new GLTFExporter();
  return await new Promise<string>((resolve, reject) => {
    exporter.parse(
      root,
      async (result) => {
        try {
          if (result instanceof ArrayBuffer) {
            const saved = await saveBinaryFile(
              `${projectName}_${clip.name}.glb`,
              new Uint8Array(result),
              'model/gltf-binary',
              saveDirectory,
              directSave
            );
            resolve(saved);
          } else {
            const saved = await saveTextFile(
              `${projectName}_${clip.name}.gltf`,
              JSON.stringify(result, null, 2),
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
      { binary: true, animations: [threeClip] }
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
  shaders: ShaderAsset[],
  prefabMeta?: PrefabMetadata,
  lodConfig?: LodConfig
) {
  const effectiveLod: LodConfig = lodConfig ?? {
    enabled: false,
    lod1Ratio: 0.5,
    lod2Ratio: 0.22,
    lod1Distance: 15,
    lod2Distance: 35,
  };

  return {
    format: 'luasset',
    version: '2.0',
    engineTarget: 'LuminaEngine >=1.5.0',
    createdAt: new Date().toISOString(),
    name: projectName,
    metadata: prefabMeta ?? {
      category: 'Props',
      version: '1.0.0',
      author: '',
      tags: [],
      notes: '',
    },
    lodConfig: effectiveLod,
    objects: objects.map((o) => {
      const lodSet = generateLodChainForObject(o, objects, effectiveLod);
      const bounds = computeMeshBounds(lodSet.levels[0].mesh);
      const convexHull =
        o.collider.type === 'convex_hull' ? computeConvexHull(lodSet.levels[0].mesh) : undefined;
      return {
        ...o,
        evaluatedMesh: lodSet.levels[0].mesh,
        lods: effectiveLod.enabled
          ? lodSet.levels.map((lvl) => ({
              level: lvl.level,
              distance: lvl.distance,
              triangles: lvl.triangles,
              mesh: lvl.mesh,
            }))
          : undefined,
        physics: {
          colliderType: o.collider.type,
          isTrigger: Boolean(o.collider.isTrigger),
          offset: o.collider.offset ?? { x: 0, y: 0, z: 0 },
          bounds,
          capsule:
            o.collider.type === 'capsule'
              ? {
                  radius: o.collider.capsuleRadius ?? bounds.capsuleRadius,
                  height: o.collider.capsuleHeight ?? bounds.capsuleHeight,
                }
              : undefined,
          convexHull: convexHull
            ? {
                vertexCount: convexHull.vertexCount,
                triangleCount: convexHull.triangleCount,
                positions: convexHull.positions,
              }
            : undefined,
          rigidBody: {
            bodyType: o.collider.bodyType,
            mass: o.collider.mass ?? 1.0,
            useGravity: o.collider.useGravity ?? true,
            friction: o.collider.friction ?? 0.35,
            restitution: o.collider.restitution ?? 0.15,
            linearDamping: o.collider.linearDamping ?? 0.05,
          },
        },
        tags: o.tags ?? [],
        customProps: o.customProps ?? {},
      };
    }),
    textures: textures.map((t) => ({
      id: t.id,
      name: t.name,
      pattern: t.pattern,
      size: t.size,
      maps: {
        albedo: t.albedoDataUrl,
        normal: t.normalDataUrl,
        roughness: t.roughnessDataUrl,
        metalness: t.metalnessDataUrl,
        ao: t.aoDataUrl,
        height: t.heightDataUrl,
        emissive: t.emissiveDataUrl,
      },
    })),
    shaders,
  };
}

export function buildLuminaPrefabManifest(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  shaders: ShaderAsset[],
  prefabMeta: PrefabMetadata,
  lodConfig: LodConfig
) {
  const base = buildLuminaAssetManifest(
    projectName,
    objects.filter((o) => o.visible),
    textures,
    shaders,
    prefabMeta,
    lodConfig
  );
  return {
    ...base,
    format: 'luprefab',
    version: '1.0',
  };
}

export async function exportLuminaAssetJson(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  shaders: ShaderAsset[],
  saveDirectory?: string,
  directSave = true,
  prefabMeta?: PrefabMetadata,
  lodConfig?: LodConfig
): Promise<string> {
  const manifest = buildLuminaAssetManifest(
    projectName,
    objects,
    textures,
    shaders,
    prefabMeta,
    lodConfig
  );
  const text = JSON.stringify(manifest, null, 2);
  return await saveTextFile(`${projectName}.luasset.json`, text, saveDirectory, directSave);
}

export async function exportLuminaPrefabJson(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  shaders: ShaderAsset[],
  prefabMeta: PrefabMetadata,
  lodConfig: LodConfig,
  saveDirectory?: string,
  directSave = true
): Promise<string> {
  const manifest = buildLuminaPrefabManifest(
    projectName,
    objects,
    textures,
    shaders,
    prefabMeta,
    lodConfig
  );
  const text = JSON.stringify(manifest, null, 2);
  return await saveTextFile(`${projectName}.luprefab.json`, text, saveDirectory, directSave);
}

export function buildLiveLinkPayload(
  projectName: string,
  objects: SceneObject[],
  textures: TextureAsset[],
  shaders: ShaderAsset[],
  prefabMeta: PrefabMetadata,
  lodConfig: LodConfig
) {
  return {
    type: 'asset_update',
    timestamp: Date.now(),
    prefab: buildLuminaPrefabManifest(
      projectName,
      objects,
      textures,
      shaders,
      prefabMeta,
      { ...lodConfig, enabled: false } // Fast real-time LOD0 sync over WebSocket
    ),
  };
}

export function generateLuminaLiveLinkClientCode(port: number): string {
  return `// LuBench Live Link Client for LuminaEngine v1.5+
// Drop into your LuminaEngine game to hot-reload models, PBR textures, shaders & colliders live!
import * as THREE from 'three';
import { GameObject, BoxCollider, SphereCollider, RigidBody } from '@lumina-engine/core';

export function connectLuBenchLiveLink(engine, url = 'ws://127.0.0.1:${port}') {
  const liveObjects = new Map();
  const texLoader = new THREE.TextureLoader();
  const ws = new WebSocket(url);

  ws.addEventListener('open', () => {
    console.log('[LuBench LiveLink] Connected to', url);
    ws.send(JSON.stringify({ type: 'request_sync' }));
  });

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type !== 'asset_update' || !msg.prefab) return;

    const { objects = [], textures = [], shaders = [] } = msg.prefab;
    const texById = new Map(textures.map((t) => [t.id, t]));
    const shdById = new Map(shaders.map((s) => [s.id, s]));
    const seen = new Set();

    for (const item of objects) {
      seen.add(item.id);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(item.evaluatedMesh.positions, 3));
      if (item.evaluatedMesh.uvs?.length) {
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(item.evaluatedMesh.uvs, 2));
      }
      geo.computeVertexNormals();

      let mat;
      const sh = item.material.shaderId ? shdById.get(item.material.shaderId) : null;
      if (sh) {
        mat = new THREE.ShaderMaterial({
          vertexShader: sh.vertexShader,
          fragmentShader: sh.fragmentShader,
          transparent: true,
          uniforms: {
            uTime: { value: 0 },
            uColorA: { value: new THREE.Color(sh.uniforms.colorA) },
            uColorB: { value: new THREE.Color(sh.uniforms.colorB) },
            uSpeed: { value: sh.uniforms.speed },
            uIntensity: { value: sh.uniforms.intensity },
          },
        });
      } else {
        const tex = item.material.textureId ? texById.get(item.material.textureId) : null;
        mat = new THREE.MeshStandardMaterial({
          color: item.material.color,
          roughness: item.material.roughness,
          metalness: item.material.metalness,
          emissive: item.material.emissive,
          emissiveIntensity: item.material.emissiveIntensity,
          map: tex?.maps?.albedo ? texLoader.load(tex.maps.albedo) : null,
          normalMap: tex?.maps?.normal ? texLoader.load(tex.maps.normal) : null,
          roughnessMap: tex?.maps?.roughness ? texLoader.load(tex.maps.roughness) : null,
        });
      }

      let entry = liveObjects.get(item.id);
      if (!entry) {
        const go = new GameObject(item.name);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        go.transform.add(mesh);
        if (item.physics?.colliderType === 'box') {
          go.addComponent(BoxCollider, new THREE.Vector3(item.scale.x, item.scale.y, item.scale.z));
          go.addComponent(RigidBody, item.physics.rigidBody);
        } else if (item.physics?.colliderType === 'sphere') {
          go.addComponent(SphereCollider, item.physics.bounds.boundingSphereRadius);
          go.addComponent(RigidBody, item.physics.rigidBody);
        }
        engine.addGameObject(go);
        entry = { go, mesh };
        liveObjects.set(item.id, entry);
      } else {
        entry.mesh.geometry.dispose();
        entry.mesh.geometry = geo;
        entry.mesh.material.dispose();
        entry.mesh.material = mat;
      }

      entry.go.transform.position.set(item.position.x, item.position.y, item.position.z);
      entry.go.transform.rotation.set(
        THREE.MathUtils.degToRad(item.rotation.x),
        THREE.MathUtils.degToRad(item.rotation.y),
        THREE.MathUtils.degToRad(item.rotation.z)
      );
      entry.go.transform.scale.set(item.scale.x, item.scale.y, item.scale.z);
      entry.go.userData = { tags: item.tags, customProps: item.customProps };
    }

    for (const [id, entry] of liveObjects.entries()) {
      if (!seen.has(id)) {
        engine.removeGameObject?.(entry.go);
        liveObjects.delete(id);
      }
    }
  });

  return ws;
}`;
}

export function generateLuminaSnippet(
  projectName: string,
  objects: SceneObject[],
  lodConfig?: LodConfig
): string {
  const lines = [
    `// Auto-generated by LuBench v1.0.0 for LuminaEngine v1.5.1+`,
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
    const bounds = computeMeshBounds(evaluated);
    const triCount = Math.floor(evaluated.positions.length / 9);
    const rb = {
      bodyType: obj.collider.bodyType,
      mass: obj.collider.mass ?? 1,
      useGravity: obj.collider.useGravity ?? true,
      friction: obj.collider.friction ?? 0.35,
      restitution: obj.collider.restitution ?? 0.15,
    };

    lines.push(`  {`);
    lines.push(
      `    // ${obj.name} (${triCount} tris, collider: ${obj.collider.type}, joint: ${obj.joint?.type ?? 'none'})`
    );
    lines.push(`    const go = new GameObject('${varName}');`);
    if (obj.tags?.length || (obj.customProps && Object.keys(obj.customProps).length > 0)) {
      lines.push(
        `    go.userData = { tags: ${JSON.stringify(obj.tags ?? [])}, props: ${JSON.stringify(obj.customProps ?? {})} };`
      );
    }
    lines.push(`    const mat = new THREE.MeshStandardMaterial({`);
    lines.push(
      `      color: '${obj.material.color}', roughness: ${obj.material.roughness}, metalness: ${obj.material.metalness}`
    );
    lines.push(`    });`);
    if (lodConfig?.enabled) {
      lines.push(`    const lod = new THREE.LOD();`);
      lines.push(
        `    lod.addLevel(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat), 0); // LOD0 from ${projectName}.luprefab.json`
      );
      lines.push(
        `    lod.addLevel(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat), ${lodConfig.lod1Distance}); // LOD1 (${Math.round(lodConfig.lod1Ratio * 100)}%)`
      );
      lines.push(
        `    lod.addLevel(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat), ${lodConfig.lod2Distance}); // LOD2 (${Math.round(lodConfig.lod2Ratio * 100)}%)`
      );
      lines.push(`    go.transform.add(lod);`);
    } else {
      lines.push(
        `    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); // Load ${projectName}.glb / ${projectName}.luprefab.json`
      );
      lines.push(`    mesh.castShadow = true; mesh.receiveShadow = true;`);
      lines.push(`    go.transform.add(mesh);`);
    }
    lines.push(
      `    go.transform.position.set(${obj.position.x.toFixed(2)}, ${obj.position.y.toFixed(2)}, ${obj.position.z.toFixed(2)});`
    );
    lines.push(
      `    go.transform.scale.set(${obj.scale.x.toFixed(2)}, ${obj.scale.y.toFixed(2)}, ${obj.scale.z.toFixed(2)});`
    );
    const hasNoJoint = !obj.joint || obj.joint.type === 'none';
    if (obj.collider.type === 'box' && hasNoJoint) {
      lines.push(
        `    go.addComponent(BoxCollider, new THREE.Vector3(${(bounds.size.x * obj.scale.x).toFixed(2)}, ${(bounds.size.y * obj.scale.y).toFixed(2)}, ${(bounds.size.z * obj.scale.z).toFixed(2)}));`
      );
      lines.push(`    go.addComponent(RigidBody, ${JSON.stringify(rb)});`);
    } else if (obj.collider.type === 'sphere' && hasNoJoint) {
      const r = bounds.boundingSphereRadius * Math.max(obj.scale.x, obj.scale.y, obj.scale.z);
      lines.push(`    go.addComponent(SphereCollider, ${r.toFixed(2)});`);
      lines.push(`    go.addComponent(RigidBody, ${JSON.stringify(rb)});`);
    } else if (obj.collider.type === 'capsule' && hasNoJoint) {
      const cr = obj.collider.capsuleRadius ?? bounds.capsuleRadius;
      const ch = obj.collider.capsuleHeight ?? bounds.capsuleHeight;
      lines.push(
        `    // Capsule Collider (radius=${cr.toFixed(2)}, height=${ch.toFixed(2)}) — approximated with BoxCollider in LuminaEngine v1.5`
      );
      lines.push(
        `    go.addComponent(BoxCollider, new THREE.Vector3(${(cr * 2).toFixed(2)}, ${ch.toFixed(2)}, ${(cr * 2).toFixed(2)}));`
      );
      lines.push(`    go.addComponent(RigidBody, ${JSON.stringify(rb)});`);
    } else if (obj.collider.type === 'convex_hull' && hasNoJoint) {
      lines.push(
        `    // Convex Hull Collider exported inside ${projectName}.luprefab.json (physics.convexHull.positions)`
      );
      lines.push(
        `    go.addComponent(BoxCollider, new THREE.Vector3(${(bounds.size.x * obj.scale.x).toFixed(2)}, ${(bounds.size.y * obj.scale.y).toFixed(2)}, ${(bounds.size.z * obj.scale.z).toFixed(2)}));`
      );
      lines.push(`    go.addComponent(RigidBody, ${JSON.stringify(rb)});`);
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
