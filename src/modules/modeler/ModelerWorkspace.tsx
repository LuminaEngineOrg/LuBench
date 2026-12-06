import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  Box,
  Copy,
  Eye,
  EyeOff,
  Grid3x3,
  Move,
  RotateCw,
  Maximize2,
  Trash2,
  Compass,
} from 'lucide-react';
import {
  useStudioStore,
  type PrimitiveType,
  type SceneObject,
  type ShaderAsset,
  type TextureAsset,
} from '../../store/useStudioStore';
import { createPrimitiveGeometry } from '../../utils/exporters';

const PRIMITIVES: { type: PrimitiveType; label: string }[] = [
  { type: 'box', label: 'Cube' },
  { type: 'sphere', label: 'Sphere' },
  { type: 'cylinder', label: 'Cylinder' },
  { type: 'cone', label: 'Cone' },
  { type: 'torus', label: 'Torus' },
  { type: 'icosahedron', label: 'Ico' },
  { type: 'plane', label: 'Plane' },
];

function createMaterialForObject(
  obj: SceneObject,
  textures: TextureAsset[],
  shaders: ShaderAsset[],
  textureCache: Map<string, THREE.Texture>
): THREE.Material {
  if (obj.material.shaderId) {
    const sh = shaders.find((s) => s.id === obj.material.shaderId);
    if (sh) {
      return new THREE.ShaderMaterial({
        vertexShader: sh.vertexShader,
        fragmentShader: sh.fragmentShader,
        transparent: true,
        wireframe: obj.material.wireframe,
        uniforms: {
          uTime: { value: 0 },
          uColorA: { value: new THREE.Color(sh.uniforms.colorA) },
          uColorB: { value: new THREE.Color(sh.uniforms.colorB) },
          uSpeed: { value: sh.uniforms.speed },
          uIntensity: { value: sh.uniforms.intensity },
        },
      });
    }
  }

  const params: THREE.MeshStandardMaterialParameters = {
    color: new THREE.Color(obj.material.color),
    roughness: obj.material.roughness,
    metalness: obj.material.metalness,
    emissive: new THREE.Color(obj.material.emissive),
    emissiveIntensity: obj.material.emissiveIntensity,
    opacity: obj.material.opacity,
    transparent: obj.material.opacity < 1,
    wireframe: obj.material.wireframe,
    flatShading: obj.material.flatShading,
    side: obj.primitive === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
  };

  if (obj.material.textureId) {
    const tex = textures.find((t) => t.id === obj.material.textureId);
    const getCachedTex = (key: string, dataUrl: string, srgb: boolean) => {
      if (!dataUrl) return undefined;
      const cacheKey = `${key}:${dataUrl.length}:${dataUrl.slice(-16)}`;
      let cached = textureCache.get(cacheKey);
      if (!cached) {
        const loader = new THREE.TextureLoader();
        cached = loader.load(dataUrl);
        cached.wrapS = THREE.RepeatWrapping;
        cached.wrapT = THREE.RepeatWrapping;
        if (srgb) cached.colorSpace = THREE.SRGBColorSpace;
        textureCache.set(cacheKey, cached);
      }
      return cached;
    };
    if (tex) {
      params.map = getCachedTex(`${tex.id}_a`, tex.albedoDataUrl, true);
      params.normalMap = getCachedTex(`${tex.id}_n`, tex.normalDataUrl, false);
      params.roughnessMap = getCachedTex(`${tex.id}_r`, tex.roughnessDataUrl, false);
    }
  }

  return new THREE.MeshStandardMaterial(params);
}

export const ModelerWorkspace: React.FC = () => {
  const {
    objects,
    selectedObjectId,
    transformMode,
    showGrid,
    showAxes,
    textures,
    shaders,
    selectObject,
    addObject,
    duplicateObject,
    removeObject,
    updateObject,
    updateObjectMaterial,
    updateObjectCollider,
    setTransformMode,
    toggleGrid,
    toggleAxes,
  } = useStudioStore();

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const meshMapRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const textureCacheRef = useRef<Map<string, THREE.Texture>>(new Map());
  const transformControlsRef = useRef<TransformControls | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);

  const selectedObj = objects.find((o) => o.id === selectedObjectId) ?? null;

  // Initialize Three.js viewport once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      500
    );
    camera.position.set(5.2, 3.8, 6.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    // Studio lighting
    const hemi = new THREE.HemisphereLight(0xdce8ff, 0x1d2230, 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(8, 14, 9);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6ba6ff, 0.45);
    rimLight.position.set(-8, 6, -8);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(24, 24, 0x3b455a, 0x222733);
    scene.add(grid);
    gridRef.current = grid;

    const axes = new THREE.AxesHelper(2.5);
    scene.add(axes);
    axesRef.current = axes;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;

    const tControls = new TransformControls(camera, renderer.domElement);
    tControls.addEventListener('dragging-changed', (e) => {
      orbit.enabled = !e.value;
    });
    tControls.addEventListener('objectChange', () => {
      const attached = tControls.object;
      if (!attached) return;
      const objId = attached.userData.studioId as string | undefined;
      if (!objId) return;
      useStudioStore.getState().updateObject(objId, {
        position: {
          x: Number(attached.position.x.toFixed(3)),
          y: Number(attached.position.y.toFixed(3)),
          z: Number(attached.position.z.toFixed(3)),
        },
        rotation: {
          x: Number(THREE.MathUtils.radToDeg(attached.rotation.x).toFixed(1)),
          y: Number(THREE.MathUtils.radToDeg(attached.rotation.y).toFixed(1)),
          z: Number(THREE.MathUtils.radToDeg(attached.rotation.z).toFixed(1)),
        },
        scale: {
          x: Number(attached.scale.x.toFixed(3)),
          y: Number(attached.scale.y.toFixed(3)),
          z: Number(attached.scale.z.toFixed(3)),
        },
      });
    });
    scene.add(tControls.getHelper());
    transformControlsRef.current = tControls;

    // Click to pick mesh via Raycaster
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0 || tControls.dragging) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const meshes = Array.from(meshMapRef.current.values()).filter((m) => m.visible);
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.studioId as string | undefined;
        if (hitId) useStudioStore.getState().selectObject(hitId);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (ev.key === 'g' || ev.key === 'G') useStudioStore.getState().setTransformMode('translate');
      if (ev.key === 'r' || ev.key === 'R') useStudioStore.getState().setTransformMode('rotate');
      if (ev.key === 's' || ev.key === 'S') useStudioStore.getState().setTransformMode('scale');
    };
    window.addEventListener('keydown', onKeyDown);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      for (const mesh of meshMapRef.current.values()) {
        if (mesh.material instanceof THREE.ShaderMaterial && mesh.material.uniforms.uTime) {
          mesh.material.uniforms.uTime.value = elapsed;
        }
      }
      orbit.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      tControls.dispose();
      orbit.dispose();
      renderer.dispose();
      meshMapRef.current.forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      meshMapRef.current.clear();
      textureCacheRef.current.forEach((t) => t.dispose());
      textureCacheRef.current.clear();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Sync scene objects, materials, and gizmo attachment
  useEffect(() => {
    const scene = sceneRef.current;
    const tControls = transformControlsRef.current;
    if (!scene || !tControls) return;

    const aliveIds = new Set(objects.map((o) => o.id));
    for (const [id, mesh] of meshMapRef.current.entries()) {
      if (!aliveIds.has(id)) {
        if (tControls.object === mesh) tControls.detach();
        scene.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        meshMapRef.current.delete(id);
      }
    }

    for (const obj of objects) {
      let mesh = meshMapRef.current.get(obj.id);
      if (!mesh) {
        const geo = createPrimitiveGeometry(obj.primitive);
        const mat = createMaterialForObject(obj, textures, shaders, textureCacheRef.current);
        mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.studioId = obj.id;
        scene.add(mesh);
        meshMapRef.current.set(obj.id, mesh);
      } else {
        const oldMat = mesh.material as THREE.Material;
        mesh.material = createMaterialForObject(obj, textures, shaders, textureCacheRef.current);
        oldMat.dispose();
      }

      mesh.visible = obj.visible;
      if (!tControls.dragging || tControls.object !== mesh) {
        mesh.position.set(obj.position.x, obj.position.y, obj.position.z);
        mesh.rotation.set(
          THREE.MathUtils.degToRad(obj.rotation.x),
          THREE.MathUtils.degToRad(obj.rotation.y),
          THREE.MathUtils.degToRad(obj.rotation.z)
        );
        mesh.scale.set(obj.scale.x, obj.scale.y, obj.scale.z);
      }
    }

    const selectedMesh = selectedObjectId ? meshMapRef.current.get(selectedObjectId) : null;
    if (selectedMesh && selectedMesh.visible) {
      tControls.attach(selectedMesh);
    } else {
      tControls.detach();
    }
  }, [objects, selectedObjectId, textures, shaders]);

  useEffect(() => {
    if (transformControlsRef.current) {
      transformControlsRef.current.setMode(transformMode);
    }
  }, [transformMode]);

  useEffect(() => {
    if (gridRef.current) gridRef.current.visible = showGrid;
    if (axesRef.current) axesRef.current.visible = showAxes;
  }, [showGrid, showAxes]);

  return (
    <div className="split-3">
      {/* Left Panel: Outliner & Add Primitives */}
      <aside className="panel">
        <div className="panel-header">
          <span>Scene Outliner</span>
          <span>{objects.length}</span>
        </div>
        <div className="panel-body">
          <div>
            <div className="section-title">Add Primitive</div>
            <div className="primitive-grid">
              {PRIMITIVES.map((p) => (
                <button key={p.type} className="btn sm" onClick={() => addObject(p.type)}>
                  <Box size={12} />
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="section-title">Objects</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {objects.map((obj) => (
                <div
                  key={obj.id}
                  className={`list-item ${obj.id === selectedObjectId ? 'selected' : ''}`}
                  onClick={() => selectObject(obj.id)}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {obj.name}
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      className="btn sm"
                      title="Toggle Visibility"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateObject(obj.id, { visible: !obj.visible });
                      }}
                    >
                      {obj.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                    </button>
                    <button
                      className="btn sm"
                      title="Duplicate"
                      onClick={(e) => {
                        e.stopPropagation();
                        duplicateObject(obj.id);
                      }}
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      className="btn sm danger"
                      title="Delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeObject(obj.id);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* Center: 3D Viewport */}
      <section className="viewport-wrap">
        <div className="viewport-toolbar">
          <button
            className={`btn sm ${transformMode === 'translate' ? 'active' : ''}`}
            onClick={() => setTransformMode('translate')}
            title="Move (G)"
          >
            <Move size={13} /> Move
          </button>
          <button
            className={`btn sm ${transformMode === 'rotate' ? 'active' : ''}`}
            onClick={() => setTransformMode('rotate')}
            title="Rotate (R)"
          >
            <RotateCw size={13} /> Rotate
          </button>
          <button
            className={`btn sm ${transformMode === 'scale' ? 'active' : ''}`}
            onClick={() => setTransformMode('scale')}
            title="Scale (S)"
          >
            <Maximize2 size={13} /> Scale
          </button>
          <button className={`btn sm ${showGrid ? 'active' : ''}`} onClick={toggleGrid} title="Toggle Grid">
            <Grid3x3 size={13} />
          </button>
          <button className={`btn sm ${showAxes ? 'active' : ''}`} onClick={toggleAxes} title="Toggle Axes">
            <Compass size={13} />
          </button>
        </div>
        <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
      </section>

      {/* Right Panel: Inspector */}
      <aside className="panel right">
        <div className="panel-header">
          <span>Inspector</span>
          <span>{selectedObj ? selectedObj.primitive.toUpperCase() : 'NONE'}</span>
        </div>
        <div className="panel-body">
          {!selectedObj ? (
            <div style={{ color: 'var(--text-muted)' }}>Select an object in the viewport or outliner.</div>
          ) : (
            <>
              <div>
                <div className="section-title">Object</div>
                <input
                  type="text"
                  value={selectedObj.name}
                  onChange={(e) => updateObject(selectedObj.id, { name: e.target.value })}
                />
              </div>

              <div>
                <div className="section-title">Position (X / Y / Z)</div>
                <div className="vec3-grid">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <input
                      key={axis}
                      type="number"
                      step={0.1}
                      value={selectedObj.position[axis]}
                      onChange={(e) =>
                        updateObject(selectedObj.id, {
                          position: { ...selectedObj.position, [axis]: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="section-title">Rotation Deg (X / Y / Z)</div>
                <div className="vec3-grid">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <input
                      key={axis}
                      type="number"
                      step={5}
                      value={selectedObj.rotation[axis]}
                      onChange={(e) =>
                        updateObject(selectedObj.id, {
                          rotation: { ...selectedObj.rotation, [axis]: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="section-title">Scale (X / Y / Z)</div>
                <div className="vec3-grid">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <input
                      key={axis}
                      type="number"
                      step={0.1}
                      value={selectedObj.scale[axis]}
                      onChange={(e) =>
                        updateObject(selectedObj.id, {
                          scale: { ...selectedObj.scale, [axis]: Math.max(0.05, Number(e.target.value) || 0.05) },
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="section-title">PBR Material & Shaders</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="field-row">
                    <label>Base Color</label>
                    <input
                      type="color"
                      value={selectedObj.material.color}
                      onChange={(e) => updateObjectMaterial(selectedObj.id, { color: e.target.value })}
                    />
                  </div>
                  <div className="field-row">
                    <label>Roughness ({selectedObj.material.roughness.toFixed(2)})</label>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={selectedObj.material.roughness}
                      onChange={(e) =>
                        updateObjectMaterial(selectedObj.id, { roughness: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field-row">
                    <label>Metalness ({selectedObj.material.metalness.toFixed(2)})</label>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={selectedObj.material.metalness}
                      onChange={(e) =>
                        updateObjectMaterial(selectedObj.id, { metalness: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field-row">
                    <label>Texture Map</label>
                    <select
                      style={{ width: 145 }}
                      value={selectedObj.material.textureId ?? ''}
                      onChange={(e) =>
                        updateObjectMaterial(selectedObj.id, {
                          textureId: e.target.value || null,
                          shaderId: e.target.value ? null : selectedObj.material.shaderId,
                        })
                      }
                    >
                      <option value="">None (Solid PBR)</option>
                      {textures.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field-row">
                    <label>Custom Shader</label>
                    <select
                      style={{ width: 145 }}
                      value={selectedObj.material.shaderId ?? ''}
                      onChange={(e) =>
                        updateObjectMaterial(selectedObj.id, { shaderId: e.target.value || null })
                      }
                    >
                      <option value="">Standard PBR</option>
                      {shaders.map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field-row">
                    <label>Wireframe</label>
                    <input
                      type="checkbox"
                      checked={selectedObj.material.wireframe}
                      onChange={(e) => updateObjectMaterial(selectedObj.id, { wireframe: e.target.checked })}
                    />
                  </div>
                </div>
              </div>

              <div>
                <div className="section-title">LuminaEngine Physics</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="field-row">
                    <label>Collider</label>
                    <select
                      style={{ width: 145 }}
                      value={selectedObj.collider.type}
                      onChange={(e) =>
                        updateObjectCollider(selectedObj.id, {
                          type: e.target.value as 'none' | 'box' | 'sphere',
                        })
                      }
                    >
                      <option value="none">None</option>
                      <option value="box">BoxCollider</option>
                      <option value="sphere">SphereCollider</option>
                    </select>
                  </div>
                  <div className="field-row">
                    <label>RigidBody</label>
                    <select
                      style={{ width: 145 }}
                      value={selectedObj.collider.bodyType}
                      onChange={(e) =>
                        updateObjectCollider(selectedObj.id, {
                          bodyType: e.target.value as 'static' | 'dynamic',
                        })
                      }
                    >
                      <option value="dynamic">Dynamic</option>
                      <option value="static">Static</option>
                    </select>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};

