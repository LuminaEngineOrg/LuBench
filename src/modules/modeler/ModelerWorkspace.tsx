import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Box,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Grid3x3,
  Layers,
  Maximize2,
  MousePointer,
  Move,
  Paintbrush,
  Pentagon,
  Redo2,
  RotateCw,
  Scissors,
  SquareDashed,
  Sun,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  useStudioStore,
  type LightingPresetId,
  type PrimitiveType,
  type SceneObject,
  type ShaderAsset,
  type TextureAsset,
} from '../../store/useStudioStore';
import { buildGeometryForObject } from '../../utils/exporters';
import {
  createEditableMeshFromPrimitive,
  deleteFaces,
  extrudeFaces,
  getCoplanarFaceGroup,
  getMeshStats,
  getSelectedFaceUVTriangles,
  insetFaces,
  punchHoleInFaces,
  scaleFaces,
  simplifyMesh,
  sliceMeshByPlane,
  subdivideMesh,
  type EditableMeshData,
} from '../../utils/meshEditor';
import { deriveNormalAndRoughnessFromCanvas } from '../../utils/proceduralTextures';
import { ResizableLayout } from '../../components/ResizableLayout';

const PRIMITIVES: { type: PrimitiveType; label: string }[] = [
  { type: 'box', label: 'Cube' },
  { type: 'sphere', label: 'Sphere' },
  { type: 'cylinder', label: 'Cylinder' },
  { type: 'cone', label: 'Cone' },
  { type: 'torus', label: 'Torus' },
  { type: 'icosahedron', label: 'Ico' },
  { type: 'plane', label: 'Plane' },
];

const LIGHTING_CONFIGS: Record<
  LightingPresetId,
  {
    label: string;
    hemiSky: number;
    hemiGround: number;
    keyColor: number;
    rimColor: number;
    rimIntensity: number;
    keyY: number;
  }
> = {
  studio: {
    label: 'Studio',
    hemiSky: 0xdce8ff,
    hemiGround: 0x262c3a,
    keyColor: 0xffffff,
    rimColor: 0x6ba6ff,
    rimIntensity: 0.5,
    keyY: 12,
  },
  daylight: {
    label: 'Daylight',
    hemiSky: 0xbfe4ff,
    hemiGround: 0x6e6a5e,
    keyColor: 0xfff8e6,
    rimColor: 0x9bd0ff,
    rimIntensity: 0.35,
    keyY: 16,
  },
  sunset: {
    label: 'Sunset',
    hemiSky: 0xffa66b,
    hemiGround: 0x2a1f3d,
    keyColor: 0xff7b3b,
    rimColor: 0xa26bff,
    rimIntensity: 0.65,
    keyY: 5,
  },
  cyber: {
    label: 'Neon Cyber',
    hemiSky: 0x20355c,
    hemiGround: 0x160c24,
    keyColor: 0x00f0ff,
    rimColor: 0xff2ec4,
    rimIntensity: 1.25,
    keyY: 9,
  },
  noir: {
    label: 'Dramatic Noir',
    hemiSky: 0x4b5568,
    hemiGround: 0x0a0c10,
    keyColor: 0xf4f7ff,
    rimColor: 0x3b4860,
    rimIntensity: 0.25,
    keyY: 14,
  },
  flat: {
    label: 'Flat / Albedo',
    hemiSky: 0xffffff,
    hemiGround: 0xffffff,
    keyColor: 0xffffff,
    rimColor: 0xffffff,
    rimIntensity: 0.1,
    keyY: 10,
  },
};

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
        side: THREE.DoubleSide,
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
    side: THREE.DoubleSide,
  };

  if (obj.material.textureId) {
    const tex = textures.find((t) => t.id === obj.material.textureId);
    const getCachedTex = (key: string, dataUrl: string, srgb: boolean) => {
      if (!dataUrl) return undefined;
      const cacheKey = `${key}:${dataUrl.length}:${dataUrl.slice(-20)}`;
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
    theme,
    objects,
    undoStack,
    redoStack,
    selectedObjectId,
    editorMode,
    transformMode,
    showGrid,
    showAxes,
    selectedFaceIndices,
    selectCoplanarFaces,
    paintColor,
    paintSize,
    paintOpacity,
    paintOnlySelectedFace,
    lightingPreset,
    lightIntensity,
    ambientIntensity,
    lightAngle,
    shadowsEnabled,
    textures,
    shaders,
    setEditorMode,
    setTransformMode,
    toggleGrid,
    toggleAxes,
    setSelectedFaceIndices,
    setSelectCoplanarFaces,
    setPaintColor,
    setPaintSize,
    setPaintOpacity,
    setPaintOnlySelectedFace,
    setLightingPreset,
    setLightIntensity,
    setAmbientIntensity,
    setLightAngle,
    setShadowsEnabled,
    undo,
    redo,
    selectObject,
    addObject,
    duplicateObject,
    removeObject,
    updateObject,
    updateObjectMesh,
    setObjectSegments,
    updateObjectMaterial,
    updateObjectCollider,
    ensurePaintTextureForObject,
    updateTexture,
    setStatusMessage,
  } = useStudioStore();

  // Local modeling tool controls
  const [extrudeDepth, setExtrudeDepth] = useState(0.35);
  const [insetRatio, setInsetRatio] = useState(0.28);
  const [sliceAxis, setSliceAxis] = useState<'x' | 'y' | 'z'>('y');
  const [sliceOffset, setSliceOffset] = useState(0);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const meshMapRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const textureCacheRef = useRef<Map<string, THREE.Texture>>(new Map());
  const transformControlsRef = useRef<TransformControls | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);
  const highlightMeshRef = useRef<THREE.Mesh | null>(null);

  // Lights refs
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);

  // Live 3D paint session ref (keeps smooth 60fps canvas updates while dragging)
  const paintSessionRef = useRef<{
    active: boolean;
    textureId: string;
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    canvasTex: THREE.CanvasTexture;
    uvClipTris: Array<[[number, number], [number, number], [number, number]]> | null;
  } | null>(null);

  const selectedObj = objects.find((o) => o.id === selectedObjectId) ?? null;

  const getActiveEditableMesh = (obj: SceneObject): EditableMeshData =>
    obj.customMesh ?? createEditableMeshFromPrimitive(obj.primitive, obj.segments);

  const selectedMeshStats = selectedObj ? getMeshStats(getActiveEditableMesh(selectedObj)) : null;

  // --- Mesh Edit Operations ---
  const handleExtrude = (sign: 1 | -1) => {
    if (!selectedObj || selectedFaceIndices.length === 0) {
      setStatusMessage('Select at least one face in Edit Mode first');
      return;
    }
    const base = getActiveEditableMesh(selectedObj);
    const { mesh, newSelection } = extrudeFaces(base, selectedFaceIndices, extrudeDepth * sign);
    updateObjectMesh(
      selectedObj.id,
      mesh,
      newSelection,
      `${sign > 0 ? 'Extruded' : 'Indented'} ${selectedFaceIndices.length} tris by ${extrudeDepth.toFixed(2)}`
    );
  };

  const handleInset = () => {
    if (!selectedObj || selectedFaceIndices.length === 0) {
      setStatusMessage('Select at least one face first');
      return;
    }
    const base = getActiveEditableMesh(selectedObj);
    const { mesh, newSelection } = insetFaces(base, selectedFaceIndices, insetRatio);
    updateObjectMesh(selectedObj.id, mesh, newSelection, `Inset face (${Math.round(insetRatio * 100)}%)`);
  };

  const handlePunchHole = () => {
    if (!selectedObj || selectedFaceIndices.length === 0) {
      setStatusMessage('Select at least one face to punch a hole');
      return;
    }
    const base = getActiveEditableMesh(selectedObj);
    const mesh = punchHoleInFaces(base, selectedFaceIndices, insetRatio);
    updateObjectMesh(selectedObj.id, mesh, [], 'Punched framed hole in selected face');
  };

  const handleDeleteFaces = () => {
    if (!selectedObj || selectedFaceIndices.length === 0) {
      setStatusMessage('Select at least one face to delete');
      return;
    }
    const base = getActiveEditableMesh(selectedObj);
    const mesh = deleteFaces(base, selectedFaceIndices);
    updateObjectMesh(selectedObj.id, mesh, [], `Deleted ${selectedFaceIndices.length} triangle(s)`);
  };

  const handleSubdivide = () => {
    if (!selectedObj) return;
    const base = getActiveEditableMesh(selectedObj);
    const mesh = subdivideMesh(base, selectedFaceIndices);
    const nextStats = getMeshStats(mesh);
    updateObjectMesh(
      selectedObj.id,
      mesh,
      [],
      `Subdivided ${selectedFaceIndices.length > 0 ? 'selected face(s)' : 'mesh'} → ${nextStats.triangles} tris`
    );
  };

  const handleSimplify = () => {
    if (!selectedObj) return;
    const base = getActiveEditableMesh(selectedObj);
    const mesh = simplifyMesh(base, 0.22);
    const nextStats = getMeshStats(mesh);
    updateObjectMesh(selectedObj.id, mesh, [], `Simplified mesh → ${nextStats.triangles} tris`);
  };

  const handleScaleFace = (factor: number) => {
    if (!selectedObj || selectedFaceIndices.length === 0) return;
    const base = getActiveEditableMesh(selectedObj);
    const mesh = scaleFaces(base, selectedFaceIndices, factor);
    updateObjectMesh(selectedObj.id, mesh, selectedFaceIndices, `Scaled selected face (${factor}×)`);
  };

  const handleSlice = (discardHalf: boolean) => {
    if (!selectedObj) return;
    const base = getActiveEditableMesh(selectedObj);
    const mesh = sliceMeshByPlane(base, sliceAxis, sliceOffset, discardHalf);
    const nextStats = getMeshStats(mesh);
    updateObjectMesh(
      selectedObj.id,
      mesh,
      [],
      `${discardHalf ? 'Trimmed' : 'Sliced'} along ${sliceAxis.toUpperCase()}=${sliceOffset.toFixed(2)} → ${nextStats.triangles} tris`
    );
  };

  const handleFillSelectedFace = () => {
    if (!selectedObj) return;
    const tex = ensurePaintTextureForObject(selectedObj.id);
    if (!tex) return;
    const editable = getActiveEditableMesh(selectedObj);
    const canvas = document.createElement('canvas');
    canvas.width = tex.size;
    canvas.height = tex.size;
    const ctx = canvas.getContext('2d')!;

    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const tris =
        paintOnlySelectedFace && selectedFaceIndices.length > 0
          ? getSelectedFaceUVTriangles(editable, selectedFaceIndices)
          : null;

      ctx.save();
      ctx.globalAlpha = paintOpacity;
      ctx.fillStyle = paintColor;
      if (tris && tris.length > 0) {
        ctx.beginPath();
        for (const [a, b, c] of tris) {
          ctx.moveTo(a[0] * canvas.width, (1 - a[1]) * canvas.height);
          ctx.lineTo(b[0] * canvas.width, (1 - b[1]) * canvas.height);
          ctx.lineTo(c[0] * canvas.width, (1 - c[1]) * canvas.height);
          ctx.closePath();
        }
        ctx.fill();
      } else {
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.restore();

      const albedoDataUrl = canvas.toDataURL('image/png');
      const derived = deriveNormalAndRoughnessFromCanvas(canvas, tex.normalStrength);
      updateTexture(tex.id, { albedoDataUrl, ...derived });
      setStatusMessage(
        tris ? `Filled selected face with ${paintColor}` : `Filled entire texture with ${paintColor}`
      );
    };
    img.src = tex.albedoDataUrl;
  };

  // --- Initialize Three.js Viewport ---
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
    rendererRef.current = renderer;

    // Lights
    const hemi = new THREE.HemisphereLight(0xdce8ff, 0x262c3a, 0.75);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(8, 12, 8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight(0x6ba6ff, 0.5);
    rimLight.position.set(-8, 6, -8);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    const grid = new THREE.GridHelper(24, 24, 0x3b455a, 0x222733);
    scene.add(grid);
    gridRef.current = grid;

    const axes = new THREE.AxesHelper(2.5);
    scene.add(axes);
    axesRef.current = axes;

    // Face selection highlight overlay mesh
    const highlightMat = new THREE.MeshBasicMaterial({
      color: 0xff9f1c,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const highlightMesh = new THREE.Mesh(new THREE.BufferGeometry(), highlightMat);
    highlightMesh.visible = false;
    highlightMesh.renderOrder = 10;
    scene.add(highlightMesh);
    highlightMeshRef.current = highlightMesh;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: null as unknown as THREE.MOUSE,
    };
    orbitRef.current = orbit;

    // Unity-style Flythrough Camera state (Hold RMB + WASD / Q / E / Shift + Scroll speed)
    const fly = {
      active: false,
      lastX: 0,
      lastY: 0,
      yaw: 0,
      pitch: 0,
      speed: 6.0,
      orbitDist: 8.0,
      keys: new Set<string>(),
    };
    const flyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const flyForward = new THREE.Vector3();
    const flyRight = new THREE.Vector3();
    const flyMove = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);

    const onContextMenu = (ev: MouseEvent) => ev.preventDefault();
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const tControls = new TransformControls(camera, renderer.domElement);
    tControls.addEventListener('dragging-changed', (e) => {
      if (!fly.active) orbit.enabled = !e.value;
    });
    tControls.addEventListener('mouseDown', () => {
      useStudioStore.getState().pushUndoSnapshot();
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

    // --- Raycasting for Object Selection, Face Selection, and 3D Face Painting ---
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const getHitOnMeshes = (ev: PointerEvent, targetMesh?: THREE.Mesh | null) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const list = targetMesh
        ? [targetMesh]
        : Array.from(meshMapRef.current.values()).filter((m) => m.visible);
      const hits = raycaster.intersectObjects(list, false);
      return hits[0] ?? null;
    };

    const drawBrushDab = (uv: THREE.Vector2) => {
      const session = paintSessionRef.current;
      if (!session) return;
      const { canvas, ctx, canvasTex, uvClipTris } = session;
      const st = useStudioStore.getState();

      const px = uv.x * canvas.width;
      const py = (1 - uv.y) * canvas.height;

      ctx.save();
      if (uvClipTris && uvClipTris.length > 0) {
        ctx.beginPath();
        for (const [a, b, c] of uvClipTris) {
          ctx.moveTo(a[0] * canvas.width, (1 - a[1]) * canvas.height);
          ctx.lineTo(b[0] * canvas.width, (1 - b[1]) * canvas.height);
          ctx.lineTo(c[0] * canvas.width, (1 - c[1]) * canvas.height);
          ctx.closePath();
        }
        ctx.clip();
      }
      ctx.globalAlpha = st.paintOpacity;
      ctx.fillStyle = st.paintColor;
      ctx.beginPath();
      ctx.arc(px, py, st.paintSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      canvasTex.needsUpdate = true;
    };

    const beginPaintStroke = (obj: SceneObject, mesh: THREE.Mesh, hit: THREE.Intersection) => {
      const st = useStudioStore.getState();
      const tex = st.ensurePaintTextureForObject(obj.id);
      if (!tex || !hit.uv) return;

      const editable = obj.customMesh ?? createEditableMeshFromPrimitive(obj.primitive, obj.segments);
      let activeFaces = st.selectedFaceIndices;

      // Auto-select the clicked face if "Lock to Selected Face" is ON and no face is selected
      if (st.paintOnlySelectedFace && activeFaces.length === 0 && hit.faceIndex !== undefined && hit.faceIndex !== null) {
        activeFaces = getCoplanarFaceGroup(editable, hit.faceIndex, st.selectCoplanarFaces);
        st.setSelectedFaceIndices(activeFaces);
      }

      const uvClipTris =
        st.paintOnlySelectedFace && activeFaces.length > 0
          ? getSelectedFaceUVTriangles(editable, activeFaces)
          : null;

      const canvas = document.createElement('canvas');
      canvas.width = tex.size;
      canvas.height = tex.size;
      const ctx = canvas.getContext('2d')!;

      const canvasTex = new THREE.CanvasTexture(canvas);
      canvasTex.colorSpace = THREE.SRGBColorSpace;
      canvasTex.wrapS = THREE.RepeatWrapping;
      canvasTex.wrapT = THREE.RepeatWrapping;

      paintSessionRef.current = {
        active: true,
        textureId: tex.id,
        canvas,
        ctx,
        canvasTex,
        uvClipTris,
      };
      orbit.enabled = false;

      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        if (mesh.material instanceof THREE.MeshStandardMaterial) {
          mesh.material.map = canvasTex;
          mesh.material.needsUpdate = true;
        }
        if (hit.uv) drawBrushDab(hit.uv);
      };
      img.src = tex.albedoDataUrl;
    };

    const stopFlyMode = () => {
      if (!fly.active) return;
      fly.active = false;
      flyForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      orbit.target.copy(camera.position).addScaledVector(flyForward, fly.orbitDist);
      orbit.enabled = true;
      orbit.update();
      renderer.domElement.style.cursor = '';
    };

    const onPointerDown = (ev: PointerEvent) => {
      // Unity Flythrough: Hold Right Mouse Button
      if (ev.button === 2) {
        ev.preventDefault();
        fly.active = true;
        fly.lastX = ev.clientX;
        fly.lastY = ev.clientY;
        flyEuler.setFromQuaternion(camera.quaternion, 'YXZ');
        fly.yaw = flyEuler.y;
        fly.pitch = flyEuler.x;
        fly.orbitDist = Math.max(1.5, camera.position.distanceTo(orbit.target));
        orbit.enabled = false;
        renderer.domElement.style.cursor = 'grabbing';
        useStudioStore
          .getState()
          .setStatusMessage(
            `Fly Mode (${fly.speed.toFixed(1)} u/s): WASD move • Q/E down/up • Shift boost • Scroll speed`
          );
        return;
      }

      if (ev.button !== 0 || tControls.dragging || fly.active) return;
      const st = useStudioStore.getState();

      if (st.editorMode === 'object') {
        const hit = getHitOnMeshes(ev);
        if (hit) {
          const hitId = hit.object.userData.studioId as string | undefined;
          if (hitId) st.selectObject(hitId);
        }
        return;
      }

      const currentObj = st.objects.find((o) => o.id === st.selectedObjectId);
      const currentMesh = st.selectedObjectId ? meshMapRef.current.get(st.selectedObjectId) : null;
      if (!currentObj || !currentMesh) return;

      const hit = getHitOnMeshes(ev, currentMesh);
      if (!hit || hit.faceIndex === undefined || hit.faceIndex === null) return;

      const editable =
        currentObj.customMesh ?? createEditableMeshFromPrimitive(currentObj.primitive, currentObj.segments);

      if (st.editorMode === 'edit' || (st.editorMode === 'paint' && ev.shiftKey)) {
        const group = getCoplanarFaceGroup(editable, hit.faceIndex, st.selectCoplanarFaces);
        if (ev.shiftKey && st.editorMode === 'edit') {
          const merged = new Set(st.selectedFaceIndices);
          const allSelected = group.every((i) => merged.has(i));
          for (const i of group) {
            if (allSelected) merged.delete(i);
            else merged.add(i);
          }
          st.setSelectedFaceIndices(Array.from(merged));
        } else {
          st.setSelectedFaceIndices(group);
        }
        return;
      }

      if (st.editorMode === 'paint') {
        beginPaintStroke(currentObj, currentMesh, hit);
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (fly.active) {
        const dx = ev.clientX - fly.lastX;
        const dy = ev.clientY - fly.lastY;
        fly.lastX = ev.clientX;
        fly.lastY = ev.clientY;

        const sensitivity = 0.0032;
        fly.yaw -= dx * sensitivity;
        fly.pitch = Math.max(
          -Math.PI / 2 + 0.02,
          Math.min(Math.PI / 2 - 0.02, fly.pitch - dy * sensitivity)
        );
        flyEuler.set(fly.pitch, fly.yaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(flyEuler);
        return;
      }

      const session = paintSessionRef.current;
      if (!session || !session.active) return;
      const st = useStudioStore.getState();
      const currentMesh = st.selectedObjectId ? meshMapRef.current.get(st.selectedObjectId) : null;
      if (!currentMesh) return;
      const hit = getHitOnMeshes(ev, currentMesh);
      if (!hit || !hit.uv) return;
      drawBrushDab(hit.uv);
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (ev.button === 2 && fly.active) {
        stopFlyMode();
      }

      const session = paintSessionRef.current;
      if (!session || !session.active) return;
      session.active = false;
      if (!fly.active) orbit.enabled = true;

      const st = useStudioStore.getState();
      const tex = st.textures.find((t) => t.id === session.textureId);
      const albedoDataUrl = session.canvas.toDataURL('image/png');
      const derived = deriveNormalAndRoughnessFromCanvas(session.canvas, tex?.normalStrength ?? 2.0);
      st.updateTexture(session.textureId, { albedoDataUrl, ...derived });
      session.canvasTex.dispose();
      paintSessionRef.current = null;
    };

    const onWheel = (ev: WheelEvent) => {
      if (!fly.active) return;
      ev.preventDefault();
      ev.stopPropagation();
      fly.speed = Math.max(0.5, Math.min(40, fly.speed * (ev.deltaY < 0 ? 1.15 : 0.87)));
      useStudioStore
        .getState()
        .setStatusMessage(`Fly Speed: ${fly.speed.toFixed(1)} u/s (Scroll while holding RMB)`);
    };

    const onWindowBlur = () => {
      fly.keys.clear();
      stopFlyMode();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('blur', onWindowBlur);

    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      fly.keys.add(ev.code);

      if (fly.active) {
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space'].includes(ev.code)) {
          ev.preventDefault();
        }
        return;
      }

      if ((ev.ctrlKey || ev.metaKey) && ev.code === 'KeyZ') {
        ev.preventDefault();
        if (ev.shiftKey) useStudioStore.getState().redo();
        else useStudioStore.getState().undo();
        return;
      }
      // Unity Focus Selected Object (F)
      if (ev.code === 'KeyF') {
        const st = useStudioStore.getState();
        const sel = st.objects.find((o) => o.id === st.selectedObjectId);
        if (sel) {
          const targetPos = new THREE.Vector3(sel.position.x, sel.position.y, sel.position.z);
          const dir = camera.position.clone().sub(orbit.target);
          if (dir.lengthSq() < 0.01) dir.set(1, 0.7, 1);
          const radius = Math.max(sel.scale.x, sel.scale.y, sel.scale.z, 1) * 3.2;
          dir.normalize().multiplyScalar(radius);
          orbit.target.copy(targetPos);
          camera.position.copy(targetPos).add(dir);
          orbit.update();
          st.setStatusMessage(`Focused camera on ${sel.name}`);
        }
        return;
      }
      if (ev.key === '1') useStudioStore.getState().setEditorMode('object');
      if (ev.key === '2') useStudioStore.getState().setEditorMode('edit');
      if (ev.key === '3') useStudioStore.getState().setEditorMode('paint');
      if (ev.code === 'KeyG') useStudioStore.getState().setTransformMode('translate');
      if (ev.code === 'KeyR') useStudioStore.getState().setTransformMode('rotate');
      if (ev.code === 'KeyS') useStudioStore.getState().setTransformMode('scale');
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      fly.keys.delete(ev.code);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let elapsed = 0;
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.1);
      elapsed += dt;

      if (fly.active) {
        flyForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
        flyRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
        flyMove.set(0, 0, 0);

        if (fly.keys.has('KeyW')) flyMove.add(flyForward);
        if (fly.keys.has('KeyS')) flyMove.sub(flyForward);
        if (fly.keys.has('KeyD')) flyMove.add(flyRight);
        if (fly.keys.has('KeyA')) flyMove.sub(flyRight);
        if (fly.keys.has('KeyE') || fly.keys.has('Space')) flyMove.add(worldUp);
        if (fly.keys.has('KeyQ') || fly.keys.has('KeyC')) flyMove.sub(worldUp);

        if (flyMove.lengthSq() > 0) {
          flyMove.normalize();
          const boost = fly.keys.has('ShiftLeft') || fly.keys.has('ShiftRight') ? 2.6 : 1.0;
          camera.position.addScaledVector(flyMove, fly.speed * boost * dt);
        }
      } else {
        orbit.update();
      }

      for (const mesh of meshMapRef.current.values()) {
        if (mesh.material instanceof THREE.ShaderMaterial && mesh.material.uniforms.uTime) {
          mesh.material.uniforms.uTime.value = elapsed;
        }
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      tControls.dispose();
      orbit.dispose();
      highlightMesh.geometry.dispose();
      highlightMat.dispose();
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

  // --- Sync Lighting & Theme-Adaptive Grid ---
  useEffect(() => {
    const cfg = LIGHTING_CONFIGS[lightingPreset];
    const rad = THREE.MathUtils.degToRad(lightAngle);
    const radius = 12;

    if (hemiLightRef.current) {
      hemiLightRef.current.color.setHex(cfg.hemiSky);
      hemiLightRef.current.groundColor.setHex(cfg.hemiGround);
      hemiLightRef.current.intensity = ambientIntensity;
    }
    if (keyLightRef.current) {
      keyLightRef.current.color.setHex(cfg.keyColor);
      keyLightRef.current.intensity = lightIntensity;
      keyLightRef.current.position.set(Math.cos(rad) * radius, cfg.keyY, Math.sin(rad) * radius);
      keyLightRef.current.castShadow = shadowsEnabled;
    }
    if (rimLightRef.current) {
      rimLightRef.current.color.setHex(cfg.rimColor);
      rimLightRef.current.intensity = cfg.rimIntensity;
      rimLightRef.current.position.set(-Math.cos(rad) * radius, 6, -Math.sin(rad) * radius);
    }
    if (rendererRef.current) {
      rendererRef.current.shadowMap.enabled = shadowsEnabled;
    }
  }, [lightingPreset, lightIntensity, ambientIntensity, lightAngle, shadowsEnabled]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (gridRef.current) {
      scene.remove(gridRef.current);
      gridRef.current.geometry.dispose();
      (gridRef.current.material as THREE.Material).dispose();
    }
    const centerColor = theme === 'light' ? 0x7c8aa3 : 0x3b455a;
    const gridColor = theme === 'light' ? 0xb8c3d6 : 0x222733;
    const nextGrid = new THREE.GridHelper(24, 24, centerColor, gridColor);
    nextGrid.visible = showGrid;
    scene.add(nextGrid);
    gridRef.current = nextGrid;
  }, [theme, showGrid]);

  useEffect(() => {
    if (axesRef.current) axesRef.current.visible = showAxes;
  }, [showAxes]);

  // --- Sync Scene Meshes, Materials, and Gizmos ---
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
      const nextGeo = buildGeometryForObject(obj);
      const nextMat = createMaterialForObject(obj, textures, shaders, textureCacheRef.current);

      if (!mesh) {
        mesh = new THREE.Mesh(nextGeo, nextMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.studioId = obj.id;
        scene.add(mesh);
        meshMapRef.current.set(obj.id, mesh);
      } else {
        mesh.geometry.dispose();
        mesh.geometry = nextGeo;
        (mesh.material as THREE.Material).dispose();
        mesh.material = nextMat;
      }

      if (
        paintSessionRef.current?.active &&
        obj.id === selectedObjectId &&
        mesh.material instanceof THREE.MeshStandardMaterial
      ) {
        mesh.material.map = paintSessionRef.current.canvasTex;
        mesh.material.needsUpdate = true;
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
    if (selectedMesh && selectedMesh.visible && editorMode === 'object') {
      tControls.attach(selectedMesh);
    } else {
      tControls.detach();
    }
  }, [objects, selectedObjectId, textures, shaders, editorMode]);

  // --- Sync Face Selection Highlight Mesh ---
  useEffect(() => {
    const hl = highlightMeshRef.current;
    if (!hl) return;

    if (
      !selectedObj ||
      !selectedObj.visible ||
      selectedFaceIndices.length === 0 ||
      editorMode === 'object'
    ) {
      hl.visible = false;
      return;
    }

    const editable = getActiveEditableMesh(selectedObj);
    const triCount = Math.floor(editable.positions.length / 9);
    const hlPositions: number[] = [];

    for (const idx of selectedFaceIndices) {
      if (idx < 0 || idx >= triCount) continue;
      const b = idx * 9;
      for (let k = 0; k < 9; k++) {
        hlPositions.push(editable.positions[b + k]);
      }
    }

    if (hlPositions.length === 0) {
      hl.visible = false;
      return;
    }

    hl.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(hlPositions, 3));
    hl.geometry = geo;
    hl.position.set(selectedObj.position.x, selectedObj.position.y, selectedObj.position.z);
    hl.rotation.set(
      THREE.MathUtils.degToRad(selectedObj.rotation.x),
      THREE.MathUtils.degToRad(selectedObj.rotation.y),
      THREE.MathUtils.degToRad(selectedObj.rotation.z)
    );
    hl.scale.set(selectedObj.scale.x, selectedObj.scale.y, selectedObj.scale.z);
    (hl.material as THREE.MeshBasicMaterial).color.setHex(
      editorMode === 'paint' ? 0x38e8ff : 0xff9f1c
    );
    hl.visible = true;
  }, [selectedObj, selectedFaceIndices, editorMode]);

  useEffect(() => {
    if (transformControlsRef.current) {
      transformControlsRef.current.setMode(transformMode);
    }
  }, [transformMode]);

  // --- Panel Contents ---
  const leftContent = (
    <>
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

      <div className="divider" />

      <div>
        <div className="section-title">Objects ({objects.length})</div>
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
              <div style={{ display: 'flex', gap: 3 }}>
                <button
                  className="btn icon-only"
                  title="Toggle Visibility"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateObject(obj.id, { visible: !obj.visible });
                  }}
                >
                  {obj.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                </button>
                <button
                  className="btn icon-only"
                  title="Duplicate"
                  onClick={(e) => {
                    e.stopPropagation();
                    duplicateObject(obj.id);
                  }}
                >
                  <Copy size={12} />
                </button>
                <button
                  className="btn icon-only danger"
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

      <div className="divider" />

      <div>
        <div className="section-title">Lighting Studio</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="field-row">
            <label>Preset</label>
            <select
              style={{ width: 135 }}
              value={lightingPreset}
              onChange={(e) => setLightingPreset(e.target.value as LightingPresetId)}
            >
              {(Object.keys(LIGHTING_CONFIGS) as LightingPresetId[]).map((id) => (
                <option key={id} value={id}>
                  {LIGHTING_CONFIGS[id].label}
                </option>
              ))}
            </select>
          </div>
          <div className="field-row">
            <label>Key Light ({lightIntensity.toFixed(2)})</label>
            <input
              type="range"
              min={0}
              max={3}
              step={0.05}
              value={lightIntensity}
              onChange={(e) => setLightIntensity(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Ambient ({ambientIntensity.toFixed(2)})</label>
            <input
              type="range"
              min={0}
              max={2.5}
              step={0.05}
              value={ambientIntensity}
              onChange={(e) => setAmbientIntensity(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Angle ({lightAngle}°)</label>
            <input
              type="range"
              min={0}
              max={360}
              step={5}
              value={lightAngle}
              onChange={(e) => setLightAngle(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Cast Shadows</label>
            <input
              type="checkbox"
              checked={shadowsEnabled}
              onChange={(e) => setShadowsEnabled(e.target.checked)}
            />
          </div>
        </div>
      </div>
    </>
  );

  const centerContent = (
    <section className="viewport-wrap">
      <div className="viewport-toolbar">
        {/* Mode Switcher */}
        <div className="toolbar-group">
          <button
            className={`btn sm ${editorMode === 'object' ? 'primary' : ''}`}
            onClick={() => setEditorMode('object')}
            title="Object Mode (1)"
          >
            <MousePointer size={13} /> Object
          </button>
          <button
            className={`btn sm ${editorMode === 'edit' ? 'primary' : ''}`}
            onClick={() => setEditorMode('edit')}
            title="Polygon Edit Mode (2)"
          >
            <Pentagon size={13} /> Edit Mesh
          </button>
          <button
            className={`btn sm ${editorMode === 'paint' ? 'primary' : ''}`}
            onClick={() => setEditorMode('paint')}
            title="3D Face Paint Mode (3)"
          >
            <Paintbrush size={13} /> Face Paint
          </button>
        </div>

        {/* Transform / Undo / Viewport toggles */}
        <div className="toolbar-group">
          {editorMode === 'object' && (
            <>
              <button
                className={`btn sm ${transformMode === 'translate' ? 'active' : ''}`}
                onClick={() => setTransformMode('translate')}
                title="Move (G)"
              >
                <Move size={13} />
              </button>
              <button
                className={`btn sm ${transformMode === 'rotate' ? 'active' : ''}`}
                onClick={() => setTransformMode('rotate')}
                title="Rotate (R)"
              >
                <RotateCw size={13} />
              </button>
              <button
                className={`btn sm ${transformMode === 'scale' ? 'active' : ''}`}
                onClick={() => setTransformMode('scale')}
                title="Scale (S)"
              >
                <Maximize2 size={13} />
              </button>
            </>
          )}
          <button
            className="btn sm"
            disabled={undoStack.length === 0}
            onClick={undo}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={13} />
          </button>
          <button
            className="btn sm"
            disabled={redoStack.length === 0}
            onClick={redo}
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 size={13} />
          </button>
          <button className={`btn sm ${showGrid ? 'active' : ''}`} onClick={toggleGrid} title="Grid">
            <Grid3x3 size={13} />
          </button>
          <button className={`btn sm ${showAxes ? 'active' : ''}`} onClick={toggleAxes} title="Axes">
            <Compass size={13} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, paddingLeft: 4 }}>
            <Sun size={13} style={{ color: 'var(--text-muted)' }} />
            <select
              style={{ width: 108, padding: '3px 5px', fontSize: 11 }}
              value={lightingPreset}
              onChange={(e) => setLightingPreset(e.target.value as LightingPresetId)}
              title="Lighting Preset"
            >
              {(Object.keys(LIGHTING_CONFIGS) as LightingPresetId[]).map((id) => (
                <option key={id} value={id}>
                  {LIGHTING_CONFIGS[id].label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Bottom HUD Stats */}
      {selectedObj && selectedMeshStats && (
        <div className="viewport-hud">
          <span>
            Mesh: <strong>{selectedObj.name}</strong>
          </span>
          <span>
            Tris: <strong>{selectedMeshStats.triangles}</strong>
          </span>
          <span>
            Verts: <strong>{selectedMeshStats.vertices}</strong>
          </span>
          {selectedFaceIndices.length > 0 && (
            <span>
              Selected Faces: <strong>{selectedFaceIndices.length}</strong>
            </span>
          )}
        </div>
      )}

      <div
        ref={mountRef}
        style={{
          width: '100%',
          height: '100%',
          cursor: editorMode === 'paint' ? 'crosshair' : 'default',
        }}
      />
    </section>
  );

  const rightContent = !selectedObj ? (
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

      {/* EDIT MESH TOOLS (shown prominently in Edit Mode, or always accessible) */}
      {editorMode === 'edit' && (
        <>
          <div className="card" style={{ padding: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="section-title" style={{ margin: 0 }}>
                Polygon Modeling
              </span>
              <span className="badge-pill">{selectedMeshStats?.triangles ?? 0} tris</span>
            </div>

            <div className="field-row">
              <label>Select Coplanar Quad</label>
              <input
                type="checkbox"
                checked={selectCoplanarFaces}
                onChange={(e) => setSelectCoplanarFaces(e.target.checked)}
              />
            </div>

            <div className="field-row">
              <label>Base Segments ({selectedObj.segments})</label>
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                value={selectedObj.segments}
                onChange={(e) => setObjectSegments(selectedObj.id, Number(e.target.value))}
              />
            </div>

            <div className="tool-grid">
              <button className="btn sm" onClick={handleSubdivide} title="Subdivide selected faces or whole mesh (4x)">
                <Layers size={12} /> Subdivide ×4
              </button>
              <button className="btn sm" onClick={handleSimplify} title="Reduce polygon count">
                Simplify −
              </button>
            </div>

            <div className="divider" />

            <div className="field-row">
              <label>Extrude Depth ({extrudeDepth.toFixed(2)})</label>
              <input
                type="range"
                min={0.05}
                max={1.5}
                step={0.05}
                value={extrudeDepth}
                onChange={(e) => setExtrudeDepth(Number(e.target.value))}
              />
            </div>
            <div className="tool-grid">
              <button className="btn sm primary" onClick={() => handleExtrude(1)}>
                <ArrowUpFromLine size={12} /> Extrude +
              </button>
              <button className="btn sm primary" onClick={() => handleExtrude(-1)}>
                <ArrowDownToLine size={12} /> Indent −
              </button>
            </div>

            <div className="field-row">
              <label>Inset / Hole ({Math.round(insetRatio * 100)}%)</label>
              <input
                type="range"
                min={0.1}
                max={0.75}
                step={0.05}
                value={insetRatio}
                onChange={(e) => setInsetRatio(Number(e.target.value))}
              />
            </div>
            <div className="tool-grid">
              <button className="btn sm" onClick={handleInset}>
                <SquareDashed size={12} /> Inset
              </button>
              <button className="btn sm danger" onClick={handlePunchHole}>
                Punch Hole
              </button>
              <button className="btn sm" onClick={() => handleScaleFace(0.8)}>
                Taper −
              </button>
              <button className="btn sm" onClick={() => handleScaleFace(1.25)}>
                Flare +
              </button>
            </div>

            <button className="btn sm danger" onClick={handleDeleteFaces}>
              <Trash2 size={12} /> Delete Selected Face(s)
            </button>

            <div className="divider" />
            <div className="section-title" style={{ margin: 0 }}>
              Knife / Plane Slice
            </div>
            <div className="field-row">
              <label>Axis / Offset</label>
              <div style={{ display: 'flex', gap: 5, width: 145 }}>
                <select
                  style={{ width: 55 }}
                  value={sliceAxis}
                  onChange={(e) => setSliceAxis(e.target.value as 'x' | 'y' | 'z')}
                >
                  <option value="x">X</option>
                  <option value="y">Y</option>
                  <option value="z">Z</option>
                </select>
                <input
                  type="number"
                  step={0.1}
                  value={sliceOffset}
                  onChange={(e) => setSliceOffset(Number(e.target.value) || 0)}
                />
              </div>
            </div>
            <div className="tool-grid">
              <button className="btn sm" onClick={() => handleSlice(false)}>
                <Scissors size={12} /> Bisect Cut
              </button>
              <button className="btn sm danger" onClick={() => handleSlice(true)}>
                <Scissors size={12} /> Trim Half
              </button>
            </div>
          </div>
        </>
      )}

      {/* 3D FACE PAINT TOOLS */}
      {editorMode === 'paint' && (
        <div className="card" style={{ padding: 10 }}>
          <div className="section-title" style={{ margin: 0 }}>
            3D Face Painting
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Drag LMB on mesh to paint. <b>Shift+Click</b> picks another face. Hold <b>RMB + WASD</b> to fly.
          </div>
          <div className="field-row">
            <label>Brush Color</label>
            <input type="color" value={paintColor} onChange={(e) => setPaintColor(e.target.value)} />
          </div>
          <div className="field-row">
            <label>Brush Size ({paintSize}px)</label>
            <input
              type="range"
              min={2}
              max={72}
              value={paintSize}
              onChange={(e) => setPaintSize(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Opacity ({Math.round(paintOpacity * 100)}%)</label>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={paintOpacity}
              onChange={(e) => setPaintOpacity(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Lock to Selected Face</label>
            <input
              type="checkbox"
              checked={paintOnlySelectedFace}
              onChange={(e) => setPaintOnlySelectedFace(e.target.checked)}
            />
          </div>
          <div className="tool-grid">
            <button className="btn sm primary" onClick={handleFillSelectedFace}>
              <Paintbrush size={12} /> Fill {paintOnlySelectedFace ? 'Face' : 'All'}
            </button>
            <button
              className="btn sm"
              onClick={() => {
                setSelectedFaceIndices([]);
                setStatusMessage('Face lock cleared — click any face to pick & paint');
              }}
            >
              Pick New Face
            </button>
          </div>
        </div>
      )}

      {/* Transform Controls */}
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
                  scale: {
                    ...selectedObj.scale,
                    [axis]: Math.max(0.05, Number(e.target.value) || 0.05),
                  },
                })
              }
            />
          ))}
        </div>
      </div>

      <div className="divider" />

      {/* PBR Material & Shaders */}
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
              style={{ width: 140 }}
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
              style={{ width: 140 }}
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
          <div className="field-row">
            <label>Flat Shading</label>
            <input
              type="checkbox"
              checked={selectedObj.material.flatShading}
              onChange={(e) =>
                updateObjectMaterial(selectedObj.id, { flatShading: e.target.checked })
              }
            />
          </div>
        </div>
      </div>

      <div className="divider" />

      {/* Physics */}
      <div>
        <div className="section-title">LuminaEngine Physics</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="field-row">
            <label>Collider</label>
            <select
              style={{ width: 140 }}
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
              style={{ width: 140 }}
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
  );

  return (
    <ResizableLayout
      leftTitle="Scene & Lights"
      leftContent={leftContent}
      centerContent={centerContent}
      rightTitle="Inspector"
      rightHeaderExtra={
        selectedObj ? <span className="badge-pill">{selectedObj.primitive}</span> : null
      }
      rightContent={rightContent}
    />
  );
};
