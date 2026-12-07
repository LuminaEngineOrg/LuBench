import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Box,
  BoxSelect,
  Camera,
  Car,
  ChevronDown,
  ChevronRight,
  Combine,
  Compass,
  Copy,
  Dot,
  Eye,
  EyeOff,
  Focus,
  GitMerge,
  Globe,
  Grid3x3,
  Layers,
  Link2,
  Magnet,
  Maximize2,
  Minus,
  MousePointer,
  Move,
  Paintbrush,
  Pentagon,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  ScanEye,
  Scissors,
  Shield,
  Sparkles,
  Square,
  SquareDashed,
  Sun,
  Trash2,
  Undo2,
  Ungroup,
  Upload,
} from 'lucide-react';
import {
  useStudioStore,
  type ColliderType,
  type LightingPresetId,
  type PrimitiveType,
  type RigidBodyType,
  type SceneObject,
  type ShaderAsset,
  type TextureAsset,
} from '../../store/useStudioStore';
import { buildGeometryForObject } from '../../utils/exporters';
import { BUILTIN_LIBRARY_MODELS } from '../../utils/builtinCarLibrary';
import {
  bevelFaces,
  collectSelectedVertexKeys,
  createEditableMeshFromPrimitive,
  deleteFaces,
  deleteVertices,
  extractUniqueEdges,
  extractUniqueVertices,
  extrudeFaces,
  getCoplanarFaceGroup,
  getEdgeLoop,
  getMeshStats,
  getSelectedFaceUVTriangles,
  getSelectionCentroid,
  insetFaces,
  loopCutAtEdge,
  mergeVerticesAtCenter,
  punchHoleInFaces,
  scaleFaces,
  simplifyMesh,
  sliceMeshByPlane,
  subdivideMesh,
  translateVertices,
  type EditableMeshData,
} from '../../utils/meshEditor';
import { evaluateModifierStack } from '../../utils/modifiers';
import { importModelFile } from '../../utils/importers';
import { deriveNormalAndRoughnessFromCanvas } from '../../utils/proceduralTextures';
import { ResizableLayout } from '../../components/ResizableLayout';
import { MaterialAssetBrowser } from '../../components/MaterialAssetBrowser';
import { ModifierStackPanel } from './ModifierStackPanel';
import { JointRigPanel } from './JointRigPanel';
import { collectDescendantIds, evaluateRigTransforms } from '../../utils/rigEvaluator';
import { translate } from '../../utils/i18n';
import {
  EnvironmentManager,
  HDRI_PRESETS,
  resolveThreeToneMapping,
  TONE_MAPPING_OPTIONS,
  type HdriPresetId,
  type ToneMappingId,
} from '../../utils/environmentManager';
import {
  MATERIAL_DRAG_MIME,
  type MaterialLibraryItem,
} from '../../utils/materialLibrary';
import { computeConvexHull, computeMeshBounds } from '../../utils/lodAndPhysics';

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
      let boundTex: THREE.Texture | null = null;
      const targetTexId = sh.textureId || obj.material.textureId || textures[0]?.id || null;
      if (targetTexId) {
        const tex = textures.find((t) => t.id === targetTexId);
        if (tex?.albedoDataUrl) {
          const cacheKey = `${tex.id}_shd:${tex.albedoDataUrl.length}:${tex.albedoDataUrl.slice(-20)}`;
          let cached = textureCache.get(cacheKey);
          if (!cached) {
            cached = new THREE.TextureLoader().load(tex.albedoDataUrl);
            cached.wrapS = THREE.RepeatWrapping;
            cached.wrapT = THREE.RepeatWrapping;
            cached.colorSpace = THREE.SRGBColorSpace;
            textureCache.set(cacheKey, cached);
          }
          boundTex = cached;
        }
      }
      const st = useStudioStore.getState();
      const rad = THREE.MathUtils.degToRad(st.lightAngle);
      const cfg = LIGHTING_CONFIGS[st.lightingPreset];
      return new THREE.ShaderMaterial({
        vertexShader: sh.vertexShader,
        fragmentShader: sh.fragmentShader,
        transparent: true,
        side: THREE.DoubleSide,
        wireframe: obj.material.wireframe,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
        uniforms: {
          uTime: { value: 0 },
          uColorA: { value: new THREE.Color(sh.uniforms.colorA) },
          uColorB: { value: new THREE.Color(sh.uniforms.colorB) },
          uSpeed: { value: sh.uniforms.speed },
          uIntensity: { value: sh.uniforms.intensity },
          uTex0: { value: boundTex },
          uLightDir: { value: new THREE.Vector3(Math.cos(rad), 0.85, Math.sin(rad)).normalize() },
          uLightColor: { value: new THREE.Color(cfg.keyColor).multiplyScalar(st.lightIntensity) },
          uAmbientColor: { value: new THREE.Color(cfg.hemiSky).multiplyScalar(Math.max(0.3, st.ambientIntensity)) },
          uEnvIntensity: { value: st.envIntensity },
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
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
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
      if (tex.metalnessDataUrl) {
        params.metalnessMap = getCachedTex(`${tex.id}_m`, tex.metalnessDataUrl, false);
        if (params.metalness === 0) params.metalness = 1;
      }
      if (tex.aoDataUrl) {
        params.aoMap = getCachedTex(`${tex.id}_ao`, tex.aoDataUrl, false);
        params.aoMapIntensity = 0.85;
      }
      if (tex.heightDataUrl) {
        params.bumpMap = getCachedTex(`${tex.id}_h`, tex.heightDataUrl, false);
        params.bumpScale = 0.035;
      }
      if (tex.emissiveDataUrl) {
        params.emissiveMap = getCachedTex(`${tex.id}_e`, tex.emissiveDataUrl, true);
        if (obj.material.emissive === '#000000') {
          params.emissive = new THREE.Color('#ffffff');
        }
        if ((params.emissiveIntensity ?? 0) <= 0) {
          params.emissiveIntensity = 1.0;
        }
      }
    }
  }

  return new THREE.MeshStandardMaterial(params);
}

function pointToSegmentDist2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export const ModelerWorkspace: React.FC = () => {
  const {
    theme,
    language,
    objects,
    undoStack,
    redoStack,
    selectedObjectId,
    selectedObjectIds,
    collapsedObjectIds,
    isolatedObjectId,
    xrayMode,
    customPrimitives,
    editorMode,
    editSubMode,
    transformMode,
    transformSpace,
    showGrid,
    showAxes,
    showJoints,
    showColliders,
    rigTestMode,
    rigPlaying,
    selectedVertexKeys,
    selectedEdgeKeys,
    selectedFaceIndices,
    selectCoplanarFaces,
    boxSelectActive,
    gridSnapEnabled,
    gridSnapStep,
    angleSnapDegrees,
    vertexSnapEnabled,
    paintColor,
    paintSize,
    paintOpacity,
    paintOnlySelectedFace,
    lightingPreset,
    lightIntensity,
    ambientIntensity,
    lightAngle,
    shadowsEnabled,
    shadowCatcherEnabled,
    hdriPreset,
    customHdriUrl,
    customHdriIsHdr,
    customHdriName,
    envIntensity,
    envRotation,
    showEnvBackground,
    toneMapping,
    exposure,
    bloomEnabled,
    bloomStrength,
    bloomThreshold,
    bloomRadius,
    materialDrawerOpen,
    textures,
    shaders,
    setEditorMode,
    setEditSubMode,
    setTransformMode,
    setTransformSpace,
    toggleGrid,
    toggleAxes,
    toggleShowJoints,
    toggleShowColliders,
    toggleRigTestMode,
    toggleRigPlaying,
    resetAllJoints,
    toggleXrayMode,
    toggleIsolateObject,
    setSelectedEdgeKeys,
    setSelectedFaceIndices,
    setSelectCoplanarFaces,
    setBoxSelectActive,
    setGridSnapEnabled,
    setGridSnapStep,
    setAngleSnapDegrees,
    setVertexSnapEnabled,
    setPaintColor,
    setPaintSize,
    setPaintOpacity,
    setPaintOnlySelectedFace,
    setLightingPreset,
    setLightIntensity,
    setAmbientIntensity,
    setLightAngle,
    setShadowsEnabled,
    setShadowCatcherEnabled,
    setHdriPreset,
    setCustomHdri,
    setEnvIntensity,
    setEnvRotation,
    setShowEnvBackground,
    setToneMapping,
    setExposure,
    setBloomEnabled,
    setBloomStrength,
    setBloomThreshold,
    setBloomRadius,
    toggleMaterialDrawer,
    applyLibraryItemToObject,
    undo,
    redo,
    selectObject,
    toggleObjectCollapsed,
    expandAllObjects,
    collapseAllObjects,
    toggleObjectVisibility,
    reparentObject,
    addObject,
    importMeshes,
    duplicateObject,
    removeObject,
    joinObjects,
    separateSelectedObject,
    saveObjectAsPrimitive,
    spawnCustomPrimitive,
    spawnBuiltinModel,
    updateObject,
    updateObjectMesh,
    setObjectSegments,
    updateObjectMaterial,
    updateObjectCollider,
    updateObjectJoint,
    weldObjectsToActive,
    ensurePaintTextureForObject,
    updateTexture,
    setStatusMessage,
  } = useStudioStore();

  const [extrudeDepth, setExtrudeDepth] = useState(0.35);
  const [insetRatio, setInsetRatio] = useState(0.28);
  const [sliceAxis, setSliceAxis] = useState<'x' | 'y' | 'z'>('y');
  const [sliceOffset, setSliceOffset] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [materialDragOver, setMaterialDragOver] = useState(false);
  const [marqueeRect, setMarqueeRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hdriInputRef = useRef<HTMLInputElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const envMgrRef = useRef<EnvironmentManager | null>(null);
  const shadowCatcherRef = useRef<THREE.Mesh | null>(null);
  const bloomEnabledRef = useRef(bloomEnabled);
  bloomEnabledRef.current = bloomEnabled;
  const orbitRef = useRef<OrbitControls | null>(null);
  const meshMapRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const meshSigRef = useRef<Map<string, string>>(new Map());
  const textureCacheRef = useRef<Map<string, THREE.Texture>>(new Map());
  const transformControlsRef = useRef<TransformControls | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);
  const jointGizmosGroupRef = useRef<THREE.Group | null>(null);
  const colliderGizmosGroupRef = useRef<THREE.Group | null>(null);

  // Edit Mode visual overlays & sub-element pivot
  const highlightMeshRef = useRef<THREE.Mesh | null>(null);
  const allVerticesPointsRef = useRef<THREE.Points | null>(null);
  const selVerticesPointsRef = useRef<THREE.Points | null>(null);
  const allEdgesLinesRef = useRef<THREE.LineSegments | null>(null);
  const selEdgesLinesRef = useRef<THREE.LineSegments | null>(null);
  const subPivotRef = useRef<THREE.Object3D | null>(null);

  // Sub-element drag session
  const subDragRef = useRef<{
    active: boolean;
    objectId: string;
    baseMesh: EditableMeshData;
    vertexKeys: Set<string>;
    initialEdgeKeys: string[];
    startWorldPos: THREE.Vector3;
    invObjectMatrix: THREE.Matrix4;
  } | null>(null);

  // Lights refs
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);

  // Live 3D paint session ref
  const paintSessionRef = useRef<{
    active: boolean;
    ready: boolean;
    commitOnReady: boolean;
    objectId: string;
    textureId: string;
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    canvasTex: THREE.CanvasTexture;
    uvClipTris: Array<[[number, number], [number, number], [number, number]]> | null;
    pendingUVs: THREE.Vector2[];
    lastUV: THREE.Vector2 | null;
  } | null>(null);

  const selectedObj = objects.find((o) => o.id === selectedObjectId) ?? null;
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);

  const getBaseEditableMesh = (obj: SceneObject): EditableMeshData =>
    obj.customMesh ?? createEditableMeshFromPrimitive(obj.primitive, obj.segments);

  const selectedEvaluatedStats = selectedObj
    ? getMeshStats(evaluateModifierStack(selectedObj, objects))
    : null;

  // --- Model Importer ---
  const handleModelFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      try {
        setStatusMessage(`Importing ${file.name}...`);
        const entries = await importModelFile(file);
        if (entries.length === 0) {
          setStatusMessage(`No meshes found in ${file.name}`);
        } else {
          importMeshes(entries, file.name);
        }
      } catch (err) {
        setStatusMessage(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };

  // --- Mesh Edit Operations ---
  const handleExtrude = (sign: 1 | -1) => {
    if (!selectedObj || selectedFaceIndices.length === 0) {
      setStatusMessage('Select at least one face in Face mode first');
      return;
    }
    const base = getBaseEditableMesh(selectedObj);
    const { mesh, newSelection } = extrudeFaces(base, selectedFaceIndices, extrudeDepth * sign);
    updateObjectMesh(selectedObj.id, mesh, {
      faceIndices: newSelection,
      historyLabel: sign > 0 ? 'Extrude face' : 'Indent face',
      message: `${sign > 0 ? 'Extruded' : 'Indented'} ${selectedFaceIndices.length} tris by ${extrudeDepth.toFixed(2)}`,
    });
  };

  const handleInset = () => {
    if (!selectedObj || selectedFaceIndices.length === 0) {
      setStatusMessage('Select at least one face first');
      return;
    }
    const base = getBaseEditableMesh(selectedObj);
    const { mesh, newSelection } = insetFaces(base, selectedFaceIndices, insetRatio);
    updateObjectMesh(selectedObj.id, mesh, {
      faceIndices: newSelection,
      historyLabel: 'Inset face',
      message: `Inset face (${Math.round(insetRatio * 100)}%)`,
    });
  };

  const handleBevel = () => {
    if (!selectedObj || selectedFaceIndices.length === 0) {
      setStatusMessage('Select face(s) to bevel');
      return;
    }
    const base = getBaseEditableMesh(selectedObj);
    const { mesh, newSelection } = bevelFaces(base, selectedFaceIndices, insetRatio, extrudeDepth * 0.45);
    updateObjectMesh(selectedObj.id, mesh, {
      faceIndices: newSelection,
      historyLabel: 'Bevel face',
      message: `Beveled ${selectedFaceIndices.length} tris`,
    });
  };

  const handlePunchHole = () => {
    if (!selectedObj || selectedFaceIndices.length === 0) {
      setStatusMessage('Select face(s) to punch a hole');
      return;
    }
    const base = getBaseEditableMesh(selectedObj);
    const mesh = punchHoleInFaces(base, selectedFaceIndices, insetRatio);
    updateObjectMesh(selectedObj.id, mesh, {
      faceIndices: [],
      historyLabel: 'Punch hole',
      message: 'Punched framed hole in selected face',
    });
  };

  const handleDeleteSelection = () => {
    if (!selectedObj) return;
    const base = getBaseEditableMesh(selectedObj);
    if (editSubMode === 'face' && selectedFaceIndices.length > 0) {
      const mesh = deleteFaces(base, selectedFaceIndices);
      updateObjectMesh(selectedObj.id, mesh, {
        faceIndices: [],
        historyLabel: 'Delete faces',
        message: `Deleted ${selectedFaceIndices.length} triangle(s)`,
      });
      return;
    }
    const vKeys = collectSelectedVertexKeys(
      base,
      editSubMode,
      selectedVertexKeys,
      selectedEdgeKeys,
      selectedFaceIndices
    );
    if (vKeys.size === 0) {
      setStatusMessage('Select vertices, edges, or faces to delete');
      return;
    }
    const mesh = deleteVertices(base, vKeys);
    updateObjectMesh(selectedObj.id, mesh, {
      vertexKeys: [],
      edgeKeys: [],
      faceIndices: [],
      historyLabel: 'Delete vertices',
      message: `Deleted geometry touching ${vKeys.size} vertex(es)`,
    });
  };

  const handleMergeVertices = () => {
    if (!selectedObj) return;
    const base = getBaseEditableMesh(selectedObj);
    const vKeys = collectSelectedVertexKeys(
      base,
      editSubMode,
      selectedVertexKeys,
      selectedEdgeKeys,
      selectedFaceIndices
    );
    if (vKeys.size < 2) {
      setStatusMessage('Select at least 2 vertices (or an edge/face) to merge');
      return;
    }
    const mesh = mergeVerticesAtCenter(base, vKeys);
    updateObjectMesh(selectedObj.id, mesh, {
      vertexKeys: [],
      edgeKeys: [],
      faceIndices: [],
      historyLabel: 'Merge vertices',
      message: `Merged ${vKeys.size} vertices at center`,
    });
  };

  const handleLoopSelect = () => {
    if (!selectedObj || selectedEdgeKeys.length === 0) {
      setStatusMessage('Select an edge first to trace its loop');
      return;
    }
    const base = getBaseEditableMesh(selectedObj);
    const loop = getEdgeLoop(base, selectedEdgeKeys[0]);
    setSelectedEdgeKeys(loop);
    setStatusMessage(`Selected edge loop (${loop.length} edges)`);
  };

  const handleLoopCut = () => {
    if (!selectedObj) return;
    const base = getBaseEditableMesh(selectedObj);
    if (selectedEdgeKeys.length > 0) {
      const mesh = loopCutAtEdge(base, selectedEdgeKeys[0]);
      updateObjectMesh(selectedObj.id, mesh, {
        edgeKeys: [],
        historyLabel: 'Loop Cut',
        message: `Loop Cut perpendicular to edge → ${getMeshStats(mesh).triangles} tris`,
      });
    } else {
      const mesh = sliceMeshByPlane(base, sliceAxis, sliceOffset, false);
      updateObjectMesh(selectedObj.id, mesh, {
        vertexKeys: [],
        edgeKeys: [],
        faceIndices: [],
        historyLabel: 'Loop Cut',
        message: `Loop Cut along ${sliceAxis.toUpperCase()}=${sliceOffset.toFixed(2)} → ${getMeshStats(mesh).triangles} tris`,
      });
    }
  };

  const handleSubdivide = () => {
    if (!selectedObj) return;
    const base = getBaseEditableMesh(selectedObj);
    const mesh = subdivideMesh(base, editSubMode === 'face' ? selectedFaceIndices : []);
    updateObjectMesh(selectedObj.id, mesh, {
      vertexKeys: [],
      edgeKeys: [],
      faceIndices: [],
      historyLabel: 'Subdivide',
      message: `Subdivided → ${getMeshStats(mesh).triangles} tris`,
    });
  };

  const handleSimplify = () => {
    if (!selectedObj) return;
    const base = getBaseEditableMesh(selectedObj);
    const mesh = simplifyMesh(base, 0.22);
    updateObjectMesh(selectedObj.id, mesh, {
      vertexKeys: [],
      edgeKeys: [],
      faceIndices: [],
      historyLabel: 'Simplify',
      message: `Simplified → ${getMeshStats(mesh).triangles} tris`,
    });
  };

  const handleScaleFace = (factor: number) => {
    if (!selectedObj || selectedFaceIndices.length === 0) return;
    const base = getBaseEditableMesh(selectedObj);
    const mesh = scaleFaces(base, selectedFaceIndices, factor);
    updateObjectMesh(selectedObj.id, mesh, {
      faceIndices: selectedFaceIndices,
      historyLabel: 'Scale face',
      message: `Scaled selected face (${factor}×)`,
    });
  };

  const handleSlice = (discardHalf: boolean) => {
    if (!selectedObj) return;
    const base = getBaseEditableMesh(selectedObj);
    const mesh = sliceMeshByPlane(base, sliceAxis, sliceOffset, discardHalf);
    updateObjectMesh(selectedObj.id, mesh, {
      vertexKeys: [],
      edgeKeys: [],
      faceIndices: [],
      historyLabel: discardHalf ? 'Trim half' : 'Bisect slice',
      message: `${discardHalf ? 'Trimmed' : 'Sliced'} along ${sliceAxis.toUpperCase()}=${sliceOffset.toFixed(2)} → ${getMeshStats(mesh).triangles} tris`,
    });
  };

  const handleFillSelectedFace = () => {
    if (!selectedObj) return;
    const tex = ensurePaintTextureForObject(selectedObj.id);
    if (!tex) return;
    const editable = getBaseEditableMesh(selectedObj);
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
      updateTexture(tex.id, { albedoDataUrl, ...derived }, true);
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
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = resolveThreeToneMapping(useStudioStore.getState().toneMapping);
    renderer.toneMappingExposure = useStudioStore.getState().exposure;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const envMgr = new EnvironmentManager(renderer);
    envMgrRef.current = envMgr;

    // EffectComposer for optional real-time Bloom + Tone Mapping OutputPass
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(container.clientWidth, 1), Math.max(container.clientHeight, 1)),
      useStudioStore.getState().bloomStrength,
      useStudioStore.getState().bloomRadius,
      useStudioStore.getState().bloomThreshold
    );
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    composerRef.current = composer;
    bloomPassRef.current = bloomPass;

    // Soft Shadow Catcher ground plane (receives directional shadows cleanly)
    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.26 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = -0.004;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.visible = useStudioStore.getState().shadowCatcherEnabled;
    scene.add(shadowCatcher);
    shadowCatcherRef.current = shadowCatcher;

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

    const jointGizmos = new THREE.Group();
    jointGizmos.name = 'JointGizmosGroup';
    scene.add(jointGizmos);
    jointGizmosGroupRef.current = jointGizmos;

    const colliderGizmos = new THREE.Group();
    colliderGizmos.name = 'ColliderGizmosGroup';
    scene.add(colliderGizmos);
    colliderGizmosGroupRef.current = colliderGizmos;

    // Edit Mode Overlays: Face highlight, Vertices, Selected Vertices, Edges, Selected Edges
    const highlightMat = new THREE.MeshBasicMaterial({
      color: 0xff9f1c,
      transparent: true,
      opacity: 0.45,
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

    const allVertsMat = new THREE.PointsMaterial({
      color: 0x62a8ff,
      size: 7,
      sizeAttenuation: false,
      depthTest: true,
    });
    const allVertsPts = new THREE.Points(new THREE.BufferGeometry(), allVertsMat);
    allVertsPts.visible = false;
    allVertsPts.renderOrder = 15;
    scene.add(allVertsPts);
    allVerticesPointsRef.current = allVertsPts;

    const selVertsMat = new THREE.PointsMaterial({
      color: 0xff8c1a,
      size: 11,
      sizeAttenuation: false,
      depthTest: true,
    });
    const selVertsPts = new THREE.Points(new THREE.BufferGeometry(), selVertsMat);
    selVertsPts.visible = false;
    selVertsPts.renderOrder = 16;
    scene.add(selVertsPts);
    selVerticesPointsRef.current = selVertsPts;

    const allEdgesMat = new THREE.LineBasicMaterial({
      color: 0x4f8cff,
      transparent: true,
      opacity: 0.65,
      depthTest: true,
    });
    const allEdgesLines = new THREE.LineSegments(new THREE.BufferGeometry(), allEdgesMat);
    allEdgesLines.visible = false;
    allEdgesLines.renderOrder = 12;
    scene.add(allEdgesLines);
    allEdgesLinesRef.current = allEdgesLines;

    const selEdgesMat = new THREE.LineBasicMaterial({
      color: 0xff9f1c,
      depthTest: true,
    });
    const selEdgesLines = new THREE.LineSegments(new THREE.BufferGeometry(), selEdgesMat);
    selEdgesLines.visible = false;
    selEdgesLines.renderOrder = 17;
    scene.add(selEdgesLines);
    selEdgesLinesRef.current = selEdgesLines;

    const subPivot = new THREE.Object3D();
    subPivot.name = 'EditSubPivot';
    scene.add(subPivot);
    subPivotRef.current = subPivot;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: null as unknown as THREE.MOUSE,
    };
    orbitRef.current = orbit;

    // Expose camera & offscreen-safe PNG screenshot hook for Camera Presets & MCP capture_viewport
    const viewportApi = {
      setCamera: (pos: number[], target: number[]) => {
        if (pos.length >= 3) camera.position.set(pos[0], pos[1], pos[2]);
        if (target.length >= 3) orbit.target.set(target[0], target[1], target[2]);
        camera.lookAt(orbit.target);
        orbit.update();
      },
      capture: (opts: { position?: number[]; target?: number[]; hideObjects?: string[] }) => {
        const prevPos = camera.position.clone();
        const prevTarget = orbit.target.clone();
        const prevBg = scene.background;
        const hiddenBackups: Array<{ mesh: THREE.Mesh; wasVisible: boolean }> = [];
        const gizmoHelper = tControls.getHelper();
        const prevGizmoVis = gizmoHelper.visible;
        const prevJointsVis = jointGizmos.visible;

        try {
          if (opts.position && opts.position.length >= 3) {
            camera.position.set(opts.position[0], opts.position[1], opts.position[2]);
          }
          if (opts.target && opts.target.length >= 3) {
            orbit.target.set(opts.target[0], opts.target[1], opts.target[2]);
          }
          camera.lookAt(orbit.target);
          gizmoHelper.visible = false;
          jointGizmos.visible = false;

          if (opts.hideObjects && opts.hideObjects.length > 0) {
            const hideSet = new Set(opts.hideObjects);
            const st = useStudioStore.getState();
            for (const o of st.objects) {
              if (hideSet.has(o.name)) {
                const m = meshMapRef.current.get(o.id);
                if (m) {
                  hiddenBackups.push({ mesh: m, wasVisible: m.visible });
                  m.visible = false;
                }
              }
            }
          }

          const isLight = useStudioStore.getState().theme === 'light';
          scene.background = new THREE.Color(isLight ? 0xdbe2ee : 0x161a24);
          renderer.render(scene, camera);
          return renderer.domElement.toDataURL('image/png');
        } finally {
          scene.background = prevBg;
          gizmoHelper.visible = prevGizmoVis;
          jointGizmos.visible = prevJointsVis;
          for (const b of hiddenBackups) b.mesh.visible = b.wasVisible;
          if (opts.position || opts.target) {
            camera.position.copy(prevPos);
            orbit.target.copy(prevTarget);
            orbit.update();
          }
          renderer.render(scene, camera);
        }
      },
    };
    (window as unknown as Record<string, unknown>).__lubenchViewport = viewportApi;

    // Unity-style Flythrough Camera
    const fly = {
      active: false,
      lastX: 0,
      lastY: 0,
      yaw: 0,
      pitch: 0,
      speed: useStudioStore.getState().defaultFlySpeed,
      orbitDist: 8.0,
      keys: new Set<string>(),
    };
    const flyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const flyForward = new THREE.Vector3();
    const flyRight = new THREE.Vector3();
    const flyMove = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);

    // Box / Marquee selection state
    const marquee = {
      active: false,
      startX: 0,
      startY: 0,
      endX: 0,
      endY: 0,
      additive: false,
    };

    const onContextMenu = (ev: MouseEvent) => ev.preventDefault();
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    // Helper: Vertex Snap in world space to nearest vertex of other meshes
    const findNearestWorldVertex = (pos: THREE.Vector3, excludeObjId?: string): THREE.Vector3 | null => {
      let best: THREE.Vector3 | null = null;
      let bestDistSq = 0.45 * 0.45;
      const v = new THREE.Vector3();

      for (const [id, mesh] of meshMapRef.current.entries()) {
        if (id === excludeObjId || !mesh.visible) continue;
        const posAttr = mesh.geometry.getAttribute('position');
        if (!posAttr) continue;
        mesh.updateMatrixWorld();
        const step = posAttr.count > 600 ? Math.ceil(posAttr.count / 600) : 1;
        for (let i = 0; i < posAttr.count; i += step) {
          v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
          const dSq = v.distanceToSquared(pos);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = v.clone();
          }
        }
      }
      return best;
    };

    const tControls = new TransformControls(camera, renderer.domElement);
    tControls.addEventListener('dragging-changed', (e) => {
      if (!fly.active) orbit.enabled = !e.value;
      if (!e.value && subDragRef.current?.active) {
        subDragRef.current.active = false;
        subDragRef.current = null;
      }
    });

    tControls.addEventListener('mouseDown', () => {
      const st = useStudioStore.getState();
      if (tControls.object === subPivot && st.editorMode === 'edit' && st.selectedObjectId) {
        const obj = st.objects.find((o) => o.id === st.selectedObjectId);
        const mesh = meshMapRef.current.get(st.selectedObjectId);
        if (!obj || !mesh) return;
        const baseMesh = obj.customMesh ?? createEditableMeshFromPrimitive(obj.primitive, obj.segments);
        const vKeys = collectSelectedVertexKeys(
          baseMesh,
          st.editSubMode,
          st.selectedVertexKeys,
          st.selectedEdgeKeys,
          st.selectedFaceIndices
        );
        if (vKeys.size === 0) return;
        st.pushUndoSnapshot(`Move ${st.editSubMode}`);
        mesh.updateMatrixWorld();
        subDragRef.current = {
          active: true,
          objectId: obj.id,
          baseMesh: { positions: [...baseMesh.positions], uvs: [...baseMesh.uvs] },
          vertexKeys: vKeys,
          initialEdgeKeys: [...st.selectedEdgeKeys],
          startWorldPos: subPivot.position.clone(),
          invObjectMatrix: mesh.matrixWorld.clone().invert(),
        };
      } else {
        st.pushUndoSnapshot('Transform object');
      }
    });

    tControls.addEventListener('objectChange', () => {
      const attached = tControls.object;
      if (!attached) return;
      const st = useStudioStore.getState();

      // Live Sub-element Gizmo Drag in Edit Mode (preserves Vertex, Edge, AND Face selection!)
      if (attached === subPivot && subDragRef.current?.active) {
        const drag = subDragRef.current;
        const curWorld = subPivot.position.clone();
        if (st.vertexSnapEnabled) {
          const snapped = findNearestWorldVertex(curWorld, drag.objectId);
          if (snapped) {
            curWorld.copy(snapped);
            subPivot.position.copy(snapped);
          }
        }
        const localStart = drag.startWorldPos.clone().applyMatrix4(drag.invObjectMatrix);
        const localNow = curWorld.clone().applyMatrix4(drag.invObjectMatrix);
        const localDelta = localNow.sub(localStart);

        const { mesh, nextVertexKeys, nextEdgeKeys } = translateVertices(
          drag.baseMesh,
          drag.vertexKeys,
          localDelta,
          drag.initialEdgeKeys
        );
        st.updateObjectMesh(drag.objectId, mesh, {
          vertexKeys: st.editSubMode === 'vertex' ? nextVertexKeys : undefined,
          edgeKeys: st.editSubMode === 'edge' ? nextEdgeKeys : undefined,
          skipHistory: true,
        });
        return;
      }

      // Standard Object Transform
      const objId = attached.userData.studioId as string | undefined;
      if (!objId) return;

      if (st.vertexSnapEnabled && st.transformMode === 'translate') {
        const snapped = findNearestWorldVertex(attached.position, objId);
        if (snapped) attached.position.copy(snapped);
      }

      st.updateObject(objId, {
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

    // --- Raycasting, Occlusion & Screen Projection Helpers ---
    const raycaster = new THREE.Raycaster();
    const occlusionRay = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const isPointVisible = (worldPos: THREE.Vector3, targetMesh: THREE.Mesh): boolean => {
      if (useStudioStore.getState().xrayMode) return true;
      const dir = worldPos.clone().sub(camera.position);
      const dist = dir.length();
      if (dist < 1e-4) return true;
      dir.divideScalar(dist);
      occlusionRay.set(camera.position, dir);
      const hits = occlusionRay.intersectObject(targetMesh, false);
      if (hits.length === 0) return true;
      return hits[0].distance >= dist - 0.04;
    };

    const projectWorldToScreen = (worldPos: THREE.Vector3, rect: DOMRect) => {
      const ndc = worldPos.clone().project(camera);
      return {
        x: (ndc.x * 0.5 + 0.5) * rect.width,
        y: (-ndc.y * 0.5 + 0.5) * rect.height,
        inFront: ndc.z >= -1 && ndc.z <= 1,
      };
    };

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

    const paintCircleOnSession = (
      session: NonNullable<typeof paintSessionRef.current>,
      u: number,
      v: number
    ) => {
      const { canvas, ctx, uvClipTris } = session;
      const st = useStudioStore.getState();
      const px = (((u % 1) + 1) % 1) * canvas.width;
      const py = (1 - (((v % 1) + 1) % 1)) * canvas.height;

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
    };

    const drawBrushDab = (uv: THREE.Vector2) => {
      const session = paintSessionRef.current;
      if (!session) return;
      if (!session.ready) {
        session.pendingUVs.push(uv.clone());
        return;
      }

      const st = useStudioStore.getState();
      const prev = session.lastUV;
      if (prev) {
        const du = uv.x - prev.x;
        const dv = uv.y - prev.y;
        const distUV = Math.hypot(du, dv);
        // Smooth continuous interpolation along stroke (skip bridging across UV island seams > 0.22)
        if (distUV > 0 && distUV < 0.22) {
          const distPx = distUV * session.canvas.width;
          const stepPx = Math.max(1.5, st.paintSize * 0.25);
          const steps = Math.max(1, Math.ceil(distPx / stepPx));
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            paintCircleOnSession(session, prev.x + du * t, prev.y + dv * t);
          }
        } else {
          paintCircleOnSession(session, uv.x, uv.y);
        }
      } else {
        paintCircleOnSession(session, uv.x, uv.y);
      }

      session.lastUV = uv.clone();
      session.canvasTex.needsUpdate = true;
    };

    const commitPaintSession = (session: NonNullable<typeof paintSessionRef.current>) => {
      const st = useStudioStore.getState();
      const tex = st.textures.find((t) => t.id === session.textureId);
      const albedoDataUrl = session.canvas.toDataURL('image/png');
      const derived = deriveNormalAndRoughnessFromCanvas(session.canvas, tex?.normalStrength ?? 2.0);
      st.updateTexture(session.textureId, { albedoDataUrl, ...derived }, true);
      session.canvasTex.dispose();
      if (paintSessionRef.current === session) {
        paintSessionRef.current = null;
      }
    };

    const beginPaintStroke = (obj: SceneObject, hit: THREE.Intersection) => {
      const st = useStudioStore.getState();
      const tex = st.ensurePaintTextureForObject(obj.id);
      if (!tex || !hit.uv) return;

      const latestState = useStudioStore.getState();
      const editable = obj.customMesh ?? createEditableMeshFromPrimitive(obj.primitive, obj.segments);
      let activeFaces = latestState.selectedFaceIndices;

      if (
        latestState.paintOnlySelectedFace &&
        activeFaces.length === 0 &&
        hit.faceIndex !== undefined &&
        hit.faceIndex !== null
      ) {
        activeFaces = getCoplanarFaceGroup(editable, hit.faceIndex, latestState.selectCoplanarFaces);
        latestState.setSelectedFaceIndices(activeFaces);
      }

      const uvClipTris =
        latestState.paintOnlySelectedFace && activeFaces.length > 0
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

      const session = {
        active: true,
        ready: false,
        commitOnReady: false,
        objectId: obj.id,
        textureId: tex.id,
        canvas,
        ctx,
        canvasTex,
        uvClipTris,
        pendingUVs: [hit.uv.clone()],
        lastUV: null as THREE.Vector2 | null,
      };
      paintSessionRef.current = session;
      orbit.enabled = false;

      const bindLiveCanvas = () => {
        const liveMesh = meshMapRef.current.get(session.objectId);
        if (liveMesh && liveMesh.material instanceof THREE.MeshStandardMaterial) {
          liveMesh.material.map = canvasTex;
          liveMesh.material.needsUpdate = true;
        }
      };

      const finishInit = () => {
        session.ready = true;
        bindLiveCanvas();
        const queued = session.pendingUVs.splice(0);
        for (const uvPt of queued) {
          drawBrushDab(uvPt);
        }
        if (session.commitOnReady) {
          commitPaintSession(session);
        }
      };

      if (tex.albedoDataUrl) {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          finishInit();
        };
        img.onerror = () => {
          ctx.fillStyle = obj.material.color || '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          finishInit();
        };
        img.src = tex.albedoDataUrl;
      } else {
        ctx.fillStyle = obj.material.color || '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        finishInit();
      }
    };

    const stopFlyMode = () => {
      if (!fly.active) return;
      fly.active = false;
      fly.keys.clear();
      flyForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      orbit.target.copy(camera.position).addScaledVector(flyForward, fly.orbitDist);
      orbit.enabled = true;
      orbit.update();
      renderer.domElement.style.cursor = '';
    };

    const applyMarqueeSelection = () => {
      const st = useStudioStore.getState();
      const currentObj = st.objects.find((o) => o.id === st.selectedObjectId);
      const currentMesh = st.selectedObjectId ? meshMapRef.current.get(st.selectedObjectId) : null;
      if (!currentObj || !currentMesh) return;

      const rect = renderer.domElement.getBoundingClientRect();
      const minX = Math.min(marquee.startX, marquee.endX);
      const maxX = Math.max(marquee.startX, marquee.endX);
      const minY = Math.min(marquee.startY, marquee.endY);
      const maxY = Math.max(marquee.startY, marquee.endY);

      const editable =
        currentObj.customMesh ?? createEditableMeshFromPrimitive(currentObj.primitive, currentObj.segments);
      currentMesh.updateMatrixWorld();

      const inBox = (localPos: THREE.Vector3) => {
        const w = localPos.clone().applyMatrix4(currentMesh.matrixWorld);
        const s = projectWorldToScreen(w, rect);
        if (!s.inFront || s.x < minX || s.x > maxX || s.y < minY || s.y > maxY) return false;
        return isPointVisible(w, currentMesh);
      };

      if (st.editSubMode === 'vertex') {
        const verts = extractUniqueVertices(editable);
        const picked = verts.filter((v) => inBox(v.position)).map((v) => v.key);
        const next = marquee.additive
          ? Array.from(new Set([...st.selectedVertexKeys, ...picked]))
          : picked;
        st.setSelectedVertexKeys(next);
        st.setStatusMessage(`Box Selected ${next.length} vertex(es)`);
      } else if (st.editSubMode === 'edge') {
        const edges = extractUniqueEdges(editable);
        const picked = edges
          .filter((e) => inBox(e.a.clone().add(e.b).multiplyScalar(0.5)))
          .map((e) => e.key);
        const next = marquee.additive
          ? Array.from(new Set([...st.selectedEdgeKeys, ...picked]))
          : picked;
        st.setSelectedEdgeKeys(next);
        st.setStatusMessage(`Box Selected ${next.length} edge(s)`);
      } else {
        const triCount = Math.floor(editable.positions.length / 9);
        const picked: number[] = [];
        const c = new THREE.Vector3();
        for (let i = 0; i < triCount; i++) {
          const b = i * 9;
          c.set(
            (editable.positions[b] + editable.positions[b + 3] + editable.positions[b + 6]) / 3,
            (editable.positions[b + 1] + editable.positions[b + 4] + editable.positions[b + 7]) / 3,
            (editable.positions[b + 2] + editable.positions[b + 5] + editable.positions[b + 8]) / 3
          );
          if (inBox(c)) picked.push(i);
        }
        const next = marquee.additive
          ? Array.from(new Set([...st.selectedFaceIndices, ...picked]))
          : picked;
        st.setSelectedFaceIndices(next);
        st.setStatusMessage(`Box Selected ${next.length} triangle(s)`);
      }
    };

    const onPointerDown = (ev: PointerEvent) => {
      // Immediately clear focus from any UI button/slider/input/select whenever interacting with 3D viewport!
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
        document.activeElement.blur();
      }

      // Unity Flythrough: Hold RMB
      if (ev.button === 2) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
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

      // Guard: never let a gizmo click fall through to mesh faces behind the gizmo!
      if (ev.button !== 0 || tControls.dragging || tControls.axis !== null || fly.active) return;
      const st = useStudioStore.getState();

      // Box / Marquee Selection in Edit Mode
      if (st.editorMode === 'edit' && st.boxSelectActive) {
        const rect = renderer.domElement.getBoundingClientRect();
        marquee.active = true;
        marquee.startX = ev.clientX - rect.left;
        marquee.startY = ev.clientY - rect.top;
        marquee.endX = marquee.startX;
        marquee.endY = marquee.startY;
        marquee.additive = ev.shiftKey;
        orbit.enabled = false;
        setMarqueeRect({ left: marquee.startX, top: marquee.startY, width: 0, height: 0 });
        return;
      }

      if (st.editorMode === 'object') {
        const hit = getHitOnMeshes(ev);
        if (hit) {
          const hitId = hit.object.userData.studioId as string | undefined;
          if (hitId) st.selectObject(hitId, ev.ctrlKey || ev.metaKey);
        }
        return;
      }

      // 3D Paint Mode: ALWAYS raycast against ALL visible objects so clicks NEVER pass through occluding objects!
      if (st.editorMode === 'paint') {
        const hit = getHitOnMeshes(ev);
        if (!hit || hit.faceIndex === undefined || hit.faceIndex === null) return;
        const hitId = hit.object.userData.studioId as string | undefined;
        const hitObj = hitId ? st.objects.find((o) => o.id === hitId) : null;
        if (!hitObj) return;

        // Intercept BEFORE OrbitControls so dragging on the object paints smoothly instead of orbiting!
        ev.preventDefault();
        ev.stopImmediatePropagation();

        if (hitObj.id !== st.selectedObjectId) {
          st.selectObject(hitObj.id, false);
          st.setSelectedFaceIndices([]);
        }

        if (ev.shiftKey) {
          const hitEditable =
            hitObj.customMesh ?? createEditableMeshFromPrimitive(hitObj.primitive, hitObj.segments);
          const group = getCoplanarFaceGroup(hitEditable, hit.faceIndex, st.selectCoplanarFaces);
          st.setSelectedFaceIndices(group);
          return;
        }

        beginPaintStroke(hitObj, hit);
        return;
      }

      const currentObj = st.objects.find((o) => o.id === st.selectedObjectId);
      const currentMesh = st.selectedObjectId ? meshMapRef.current.get(st.selectedObjectId) : null;
      if (!currentObj || !currentMesh) return;

      const editable =
        currentObj.customMesh ?? createEditableMeshFromPrimitive(currentObj.primitive, currentObj.segments);
      const rect = renderer.domElement.getBoundingClientRect();
      const clickX = ev.clientX - rect.left;
      const clickY = ev.clientY - rect.top;

      // Edit Mode: Visible-Only Vertex Picking (respects occlusion unless X-Ray is ON)
      if (st.editorMode === 'edit' && st.editSubMode === 'vertex') {
        currentMesh.updateMatrixWorld();
        const verts = extractUniqueVertices(editable);
        let bestKey: string | null = null;
        let bestScore = Infinity;
        for (const v of verts) {
          const worldPos = v.position.clone().applyMatrix4(currentMesh.matrixWorld);
          const s = projectWorldToScreen(worldPos, rect);
          if (!s.inFront) continue;
          const d = Math.hypot(s.x - clickX, s.y - clickY);
          if (d >= 18) continue;
          if (!isPointVisible(worldPos, currentMesh)) continue;
          const camDist = camera.position.distanceTo(worldPos);
          const score = d + camDist * 0.15;
          if (score < bestScore) {
            bestScore = score;
            bestKey = v.key;
          }
        }
        if (bestKey) {
          if (ev.shiftKey) {
            const set = new Set(st.selectedVertexKeys);
            if (set.has(bestKey)) set.delete(bestKey);
            else set.add(bestKey);
            st.setSelectedVertexKeys(Array.from(set));
          } else {
            st.setSelectedVertexKeys([bestKey]);
          }
        }
        return;
      }

      // Edit Mode: Visible-Only Edge Picking (+ Alt+Click Loop Select)
      if (st.editorMode === 'edit' && st.editSubMode === 'edge') {
        currentMesh.updateMatrixWorld();
        const edges = extractUniqueEdges(editable);
        let bestKey: string | null = null;
        let bestScore = Infinity;
        for (const e of edges) {
          const wa = e.a.clone().applyMatrix4(currentMesh.matrixWorld);
          const wb = e.b.clone().applyMatrix4(currentMesh.matrixWorld);
          const sa = projectWorldToScreen(wa, rect);
          const sb = projectWorldToScreen(wb, rect);
          if (!sa.inFront || !sb.inFront) continue;
          const d = pointToSegmentDist2D(clickX, clickY, sa.x, sa.y, sb.x, sb.y);
          if (d >= 14) continue;
          const mid = wa.clone().add(wb).multiplyScalar(0.5);
          if (
            !isPointVisible(mid, currentMesh) &&
            !isPointVisible(wa, currentMesh) &&
            !isPointVisible(wb, currentMesh)
          ) {
            continue;
          }
          const camDist = camera.position.distanceTo(mid);
          const score = d + camDist * 0.15;
          if (score < bestScore) {
            bestScore = score;
            bestKey = e.key;
          }
        }
        if (bestKey) {
          const picked = ev.altKey ? getEdgeLoop(editable, bestKey) : [bestKey];
          if (ev.shiftKey) {
            const set = new Set(st.selectedEdgeKeys);
            const allIn = picked.every((k) => set.has(k));
            for (const k of picked) {
              if (allIn) set.delete(k);
              else set.add(k);
            }
            st.setSelectedEdgeKeys(Array.from(set));
          } else {
            st.setSelectedEdgeKeys(picked);
          }
          if (ev.altKey) st.setStatusMessage(`Loop Selected ${picked.length} edges`);
        }
        return;
      }

      // Edit Mode: Face Picking (respects front-most occlusion unless X-Ray is ON)
      const hit = st.xrayMode ? getHitOnMeshes(ev, currentMesh) : getHitOnMeshes(ev);
      if (!hit || hit.faceIndex === undefined || hit.faceIndex === null) return;
      if (!st.xrayMode && hit.object !== currentMesh) return;

      const group = getCoplanarFaceGroup(editable, hit.faceIndex, st.selectCoplanarFaces);
      if (ev.shiftKey) {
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

      if (marquee.active) {
        const rect = renderer.domElement.getBoundingClientRect();
        marquee.endX = ev.clientX - rect.left;
        marquee.endY = ev.clientY - rect.top;
        setMarqueeRect({
          left: Math.min(marquee.startX, marquee.endX),
          top: Math.min(marquee.startY, marquee.endY),
          width: Math.abs(marquee.endX - marquee.startX),
          height: Math.abs(marquee.endY - marquee.startY),
        });
        return;
      }

      const session = paintSessionRef.current;
      if (!session || !session.active) return;
      // Raycast against ALL visible objects so painting NEVER passes through occluding foreground meshes!
      const hit = getHitOnMeshes(ev);
      if (!hit || !hit.uv || hit.object.userData.studioId !== session.objectId) {
        session.lastUV = null;
        return;
      }
      drawBrushDab(hit.uv);
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (ev.button === 2 && fly.active) {
        stopFlyMode();
      }

      if (marquee.active) {
        marquee.active = false;
        setMarqueeRect(null);
        if (!fly.active) orbit.enabled = true;
        applyMarqueeSelection();
        useStudioStore.getState().setBoxSelectActive(false);
        return;
      }

      const session = paintSessionRef.current;
      if (!session || !session.active) return;
      session.active = false;
      session.lastUV = null;
      if (!fly.active) orbit.enabled = true;

      if (session.ready) {
        commitPaintSession(session);
      } else {
        session.commitOnReady = true;
      }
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

    // Capture phase so 3D Paint & Fly intercept BEFORE OrbitControls steals left-drag!
    renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('blur', onWindowBlur);

    const onKeyDown = (ev: KeyboardEvent) => {
      // While flying (RMB held), ALWAYS capture WASD/Q/E/Space/C/Shift regardless of UI focus!
      if (fly.active) {
        fly.keys.add(ev.code);
        if (
          ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'Space', 'ShiftLeft', 'ShiftRight'].includes(
            ev.code
          )
        ) {
          ev.preventDefault();
          ev.stopPropagation();
        }
        return;
      }

      const target = ev.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      // Prevent Space / Enter from accidentally re-clicking focused toolbar/library buttons (prevents clone storms!)
      if (
        (ev.code === 'Space' || ev.code === 'Enter') &&
        document.activeElement instanceof HTMLButtonElement
      ) {
        ev.preventDefault();
        document.activeElement.blur();
        return;
      }

      fly.keys.add(ev.code);

      if ((ev.ctrlKey || ev.metaKey) && ev.code === 'KeyZ') {
        ev.preventDefault();
        if (ev.shiftKey) useStudioStore.getState().redo();
        else useStudioStore.getState().undo();
        return;
      }

      const st = useStudioStore.getState();
      if (ev.altKey && ev.code === 'KeyZ') {
        ev.preventDefault();
        st.toggleXrayMode();
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.code === 'KeyJ') {
        ev.preventDefault();
        st.joinObjects(st.selectedObjectIds, false);
        return;
      }
      if (ev.code === 'Slash' || ev.code === 'NumpadDivide') {
        ev.preventDefault();
        st.toggleIsolateObject();
        return;
      }
      if (ev.code === 'KeyB' && st.editorMode === 'edit') {
        st.setBoxSelectActive(!st.boxSelectActive);
        return;
      }
      if (ev.code === 'KeyF') {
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
      if (ev.key === '1') st.setEditorMode('object');
      if (ev.key === '2') st.setEditorMode('edit');
      if (ev.key === '3') st.setEditorMode('paint');
      if (ev.code === 'KeyG') st.setTransformMode('translate');
      if (ev.code === 'KeyR') st.setTransformMode('rotate');
      if (ev.code === 'KeyS') st.setTransformMode('scale');
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      fly.keys.delete(ev.code);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let elapsed = 0;
    let rigSimTime = 0;
    let rafId = 0;
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.1);
      elapsed += dt;

      const liveState = useStudioStore.getState();
      if (liveState.rigPlaying) {
        rigSimTime += dt;
      }

      // Live evaluation of all Welds, Hinges, Wheels, Sliders, Levers & Springs!
      const rigResult = evaluateRigTransforms(liveState.objects, rigSimTime, liveState.rigPlaying);
      for (const [id, mesh] of meshMapRef.current.entries()) {
        if (tControls.dragging && tControls.object === mesh) continue;
        const m = rigResult.worldMatrices.get(id);
        if (m) {
          m.decompose(tmpPos, tmpQuat, tmpScale);
          mesh.position.copy(tmpPos);
          mesh.quaternion.copy(tmpQuat);
          mesh.scale.copy(tmpScale);
        }
      }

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
      if (bloomEnabledRef.current) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      tControls.dispose();
      orbit.dispose();
      highlightMesh.geometry.dispose();
      highlightMat.dispose();
      allVertsPts.geometry.dispose();
      allVertsMat.dispose();
      selVertsPts.geometry.dispose();
      selVertsMat.dispose();
      allEdgesLines.geometry.dispose();
      allEdgesMat.dispose();
      selEdgesLines.geometry.dispose();
      selEdgesMat.dispose();
      shadowCatcher.geometry.dispose();
      (shadowCatcher.material as THREE.Material).dispose();
      envMgr.dispose();
      composer.dispose();
      renderer.dispose();
      meshMapRef.current.forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      meshMapRef.current.clear();
      meshSigRef.current.clear();
      textureCacheRef.current.forEach((t) => t.dispose());
      textureCacheRef.current.clear();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // --- Sync Snapping & Transform Space ---
  useEffect(() => {
    const tc = transformControlsRef.current;
    if (!tc) return;
    tc.setSpace(transformSpace);
    tc.setTranslationSnap(gridSnapEnabled ? gridSnapStep : null);
    tc.setRotationSnap(gridSnapEnabled ? THREE.MathUtils.degToRad(angleSnapDegrees) : null);
    tc.setScaleSnap(gridSnapEnabled ? Math.max(0.05, gridSnapStep) : null);
  }, [transformSpace, gridSnapEnabled, gridSnapStep, angleSnapDegrees]);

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
    if (shadowCatcherRef.current) {
      shadowCatcherRef.current.visible = shadowsEnabled && shadowCatcherEnabled;
    }

    // Keep live ShaderMaterial lighting uniforms synchronized
    const lightDirVec = new THREE.Vector3(Math.cos(rad), 0.85, Math.sin(rad)).normalize();
    const keyCol = new THREE.Color(cfg.keyColor).multiplyScalar(lightIntensity);
    const ambCol = new THREE.Color(cfg.hemiSky).multiplyScalar(Math.max(0.3, ambientIntensity));
    for (const mesh of meshMapRef.current.values()) {
      if (mesh.material instanceof THREE.ShaderMaterial) {
        if (mesh.material.uniforms.uLightDir) mesh.material.uniforms.uLightDir.value.copy(lightDirVec);
        if (mesh.material.uniforms.uLightColor) mesh.material.uniforms.uLightColor.value.copy(keyCol);
        if (mesh.material.uniforms.uAmbientColor) mesh.material.uniforms.uAmbientColor.value.copy(ambCol);
        if (mesh.material.uniforms.uEnvIntensity) mesh.material.uniforms.uEnvIntensity.value = envIntensity;
      }
    }
  }, [lightingPreset, lightIntensity, ambientIntensity, lightAngle, shadowsEnabled, shadowCatcherEnabled, envIntensity]);

  // --- Sync HDRI Environment, Tone Mapping & Bloom Post-Processing ---
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    const envMgr = envMgrRef.current;
    if (!scene || !renderer || !envMgr) return;

    let cancelled = false;
    const applyEnvTex = (tex: THREE.Texture | null) => {
      if (cancelled) return;
      scene.environment = tex;
      scene.environmentIntensity = envIntensity;
      const rotRad = THREE.MathUtils.degToRad(envRotation);
      scene.environmentRotation.y = rotRad;
      scene.backgroundRotation.y = rotRad;
      if (showEnvBackground && tex) {
        scene.background = tex;
        scene.backgroundBlurriness = 0.25;
      } else {
        scene.background = null;
      }
    };

    if (hdriPreset === 'custom' && customHdriUrl) {
      envMgr
        .loadCustomHdri(customHdriUrl, customHdriIsHdr)
        .then(applyEnvTex)
        .catch(() => applyEnvTex(envMgr.getPresetEnvironment('studio_softbox')));
    } else {
      applyEnvTex(envMgr.getPresetEnvironment(hdriPreset));
    }

    renderer.toneMapping = resolveThreeToneMapping(toneMapping);
    renderer.toneMappingExposure = exposure;

    if (bloomPassRef.current) {
      bloomPassRef.current.strength = bloomStrength;
      bloomPassRef.current.threshold = bloomThreshold;
      bloomPassRef.current.radius = bloomRadius;
    }

    return () => {
      cancelled = true;
    };
  }, [
    hdriPreset,
    customHdriUrl,
    customHdriIsHdr,
    envIntensity,
    envRotation,
    showEnvBackground,
    toneMapping,
    exposure,
    bloomStrength,
    bloomThreshold,
    bloomRadius,
  ]);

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

  // --- Sync 3D Physics Collider Wireframe Gizmos (Box / Sphere / Capsule / Convex Hull) ---
  useEffect(() => {
    const group = colliderGizmosGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child instanceof THREE.LineSegments || child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }

    group.visible = showColliders;
    if (!showColliders) return;

    for (const obj of objects) {
      if (!obj.visible || obj.collider.type === 'none') continue;
      if (isolatedObjectId && isolatedObjectId !== obj.id) continue;

      const evaluated = evaluateModifierStack(obj, objects);
      const bounds = computeMeshBounds(evaluated);
      const off = obj.collider.offset ?? { x: 0, y: 0, z: 0 };

      let srcGeo: THREE.BufferGeometry | null = null;
      if (obj.collider.type === 'box') {
        srcGeo = new THREE.BoxGeometry(bounds.size.x, bounds.size.y, bounds.size.z);
        srcGeo.translate(bounds.center.x, bounds.center.y, bounds.center.z);
      } else if (obj.collider.type === 'sphere') {
        srcGeo = new THREE.SphereGeometry(bounds.boundingSphereRadius, 18, 12);
        srcGeo.translate(bounds.center.x, bounds.center.y, bounds.center.z);
      } else if (obj.collider.type === 'capsule') {
        const r = obj.collider.capsuleRadius ?? bounds.capsuleRadius;
        const h = obj.collider.capsuleHeight ?? bounds.capsuleHeight;
        srcGeo = new THREE.CapsuleGeometry(r, Math.max(0.01, h - r * 2), 6, 14);
        srcGeo.translate(bounds.center.x, bounds.center.y, bounds.center.z);
      } else if (obj.collider.type === 'convex_hull') {
        const hull = computeConvexHull(evaluated);
        if (hull.positions.length >= 9) {
          srcGeo = new THREE.BufferGeometry();
          srcGeo.setAttribute('position', new THREE.Float32BufferAttribute(hull.positions, 3));
        }
      }

      if (!srcGeo) continue;
      const edges = new THREE.EdgesGeometry(srcGeo, 15);
      srcGeo.dispose();
      const color = obj.collider.isTrigger
        ? 0xf5b942
        : obj.collider.bodyType === 'static'
          ? 0x38bdf8
          : 0x3ddc97;
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 })
      );
      line.position.set(
        obj.position.x + off.x,
        obj.position.y + off.y,
        obj.position.z + off.z
      );
      line.rotation.set(
        THREE.MathUtils.degToRad(obj.rotation.x),
        THREE.MathUtils.degToRad(obj.rotation.y),
        THREE.MathUtils.degToRad(obj.rotation.z)
      );
      line.scale.set(obj.scale.x, obj.scale.y, obj.scale.z);
      group.add(line);
    }
  }, [objects, showColliders, isolatedObjectId]);

  // --- Sync Scene Meshes (only rebuilds geometry/material when changed; never flickers on TestRig slider moves!) ---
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
        meshSigRef.current.delete(id);
      }
    }

    // Subtree-aware isolation: isolating a parent shows the parent AND all its children!
    const isolatedVisibleSet = isolatedObjectId
      ? new Set<string>([isolatedObjectId, ...collectDescendantIds(objects, isolatedObjectId)])
      : null;

    // Evaluate live rig transforms so freshly updated meshes start at exact rigged pose
    const rigNow = evaluateRigTransforms(objects, 0, false);
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3();

    for (const obj of objects) {
      let mesh = meshMapRef.current.get(obj.id);
      // In Edit Mode on the selected object, edit its base cage directly; otherwise evaluate modifier stack!
      const useModifiers = !(editorMode === 'edit' && obj.id === selectedObjectId);
      const texObj = obj.material.textureId
        ? textures.find((t) => t.id === obj.material.textureId)
        : null;
      const shdObj = obj.material.shaderId
        ? shaders.find((s) => s.id === obj.material.shaderId)
        : null;

      // Content signature excludes joint values so moving TestRig sliders NEVER rebuilds 43 meshes!
      const sig = [
        obj.primitive,
        obj.segments,
        useModifiers ? 'm1' : 'm0',
        obj.customMesh ? `${obj.customMesh.positions.length}:${obj.customMesh.positions[0] ?? 0}:${obj.customMesh.positions[obj.customMesh.positions.length - 1] ?? 0}` : 'prim',
        JSON.stringify(obj.modifiers),
        JSON.stringify(obj.material),
        texObj ? `${texObj.id}:${texObj.albedoDataUrl.length}:${texObj.normalDataUrl.length}` : '',
        shdObj ? `${shdObj.id}:${shdObj.vertexShader.length}:${shdObj.fragmentShader.length}:${JSON.stringify(shdObj.uniforms)}` : '',
      ].join('|');

      if (!mesh || meshSigRef.current.get(obj.id) !== sig) {
        const nextGeo = useModifiers
          ? buildGeometryForObject(obj, objects)
          : buildGeometryForObject({ ...obj, modifiers: [] }, objects);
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
        meshSigRef.current.set(obj.id, sig);
      }

      if (
        paintSessionRef.current?.active &&
        obj.id === paintSessionRef.current.objectId &&
        mesh.material instanceof THREE.MeshStandardMaterial
      ) {
        mesh.material.map = paintSessionRef.current.canvasTex;
        mesh.material.needsUpdate = true;
      }

      mesh.visible = obj.visible && (!isolatedVisibleSet || isolatedVisibleSet.has(obj.id));
      if (!tControls.dragging || tControls.object !== mesh) {
        const m = rigNow.worldMatrices.get(obj.id);
        if (m) {
          m.decompose(tmpP, tmpQ, tmpS);
          mesh.position.copy(tmpP);
          mesh.quaternion.copy(tmpQ);
          mesh.scale.copy(tmpS);
        } else {
          mesh.position.set(obj.position.x, obj.position.y, obj.position.z);
          mesh.rotation.set(
            THREE.MathUtils.degToRad(obj.rotation.x),
            THREE.MathUtils.degToRad(obj.rotation.y),
            THREE.MathUtils.degToRad(obj.rotation.z)
          );
          mesh.scale.set(obj.scale.x, obj.scale.y, obj.scale.z);
        }
      }
    }

    // Defensive sweep: remove any orphan studio meshes in THREE.Scene not tracked in meshMapRef
    for (let i = scene.children.length - 1; i >= 0; i--) {
      const child = scene.children[i];
      if (child instanceof THREE.Mesh && typeof child.userData?.studioId === 'string') {
        if (meshMapRef.current.get(child.userData.studioId) !== child) {
          scene.remove(child);
          child.geometry.dispose();
          (child.material as THREE.Material).dispose();
        }
      }
    }
  }, [objects, selectedObjectId, isolatedObjectId, textures, shaders, editorMode]);

  // --- Sync 3D Joint Gizmos (Anchors, Rotation/Slide Axes, Parent-Child Weld Connectors) ---
  useEffect(() => {
    const group = jointGizmosGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ('geometry' in obj && obj.geometry && typeof (obj.geometry as THREE.BufferGeometry).dispose === 'function') {
          (obj.geometry as THREE.BufferGeometry).dispose();
        }
        if ('material' in obj && obj.material) {
          const mat = obj.material as THREE.Material | THREE.Material[];
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
      });
    }

    group.visible = showJoints;
    if (!showJoints) return;

    const rig = evaluateRigTransforms(objects, 0, false);

    for (const obj of objects) {
      const j = obj.joint;
      if (!j || j.type === 'none' || !obj.visible) continue;
      if (isolatedObjectId && isolatedObjectId !== obj.id) continue;

      const anchor = rig.effectiveAnchors.get(obj.id) ?? new THREE.Vector3(j.anchor.x, j.anchor.y, j.anchor.z);
      const isSelected = obj.id === selectedObjectId;

      const color =
        j.type === 'weld'
          ? 0x94a3b8
          : j.type === 'wheel'
            ? 0x38e8ff
            : j.type === 'hinge' || j.type === 'lever'
              ? 0x3ddc97
              : 0xf5b942;

      if (j.type !== 'weld') {
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(isSelected ? 0.055 : 0.036, 12, 8),
          new THREE.MeshBasicMaterial({ color, depthTest: false })
        );
        sphere.position.copy(anchor);
        sphere.renderOrder = 22;
        group.add(sphere);

        const axisDir = new THREE.Vector3(j.axis.x, j.axis.y, j.axis.z);
        if (axisDir.lengthSq() > 1e-6) {
          axisDir.normalize();
          const arrow = new THREE.ArrowHelper(axisDir, anchor, isSelected ? 0.42 : 0.28, color, 0.09, 0.055);
          arrow.renderOrder = 22;
          group.add(arrow);
        }
      } else if (j.parentId) {
        // Subtle weld tether indicator only when child or parent is selected
        if (isSelected || j.parentId === selectedObjectId) {
          const parentAnchor =
            rig.effectiveAnchors.get(j.parentId) ??
            new THREE.Vector3(
              objects.find((o) => o.id === j.parentId)?.position.x ?? 0,
              objects.find((o) => o.id === j.parentId)?.position.y ?? 0,
              objects.find((o) => o.id === j.parentId)?.position.z ?? 0
            );
          const lineGeo = new THREE.BufferGeometry().setFromPoints([anchor, parentAnchor]);
          const line = new THREE.Line(
            lineGeo,
            new THREE.LineBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.75, depthTest: false })
          );
          line.renderOrder = 21;
          group.add(line);
        }
      }
    }
  }, [objects, showJoints, selectedObjectId, isolatedObjectId]);

  // --- Sync X-Ray Depth Test on Edit Overlays ---
  useEffect(() => {
    const dt = !xrayMode;
    if (allVerticesPointsRef.current) {
      (allVerticesPointsRef.current.material as THREE.PointsMaterial).depthTest = dt;
    }
    if (selVerticesPointsRef.current) {
      (selVerticesPointsRef.current.material as THREE.PointsMaterial).depthTest = dt;
    }
    if (allEdgesLinesRef.current) {
      (allEdgesLinesRef.current.material as THREE.LineBasicMaterial).depthTest = dt;
    }
    if (selEdgesLinesRef.current) {
      (selEdgesLinesRef.current.material as THREE.LineBasicMaterial).depthTest = dt;
    }
  }, [xrayMode]);

  // --- Sync Edit Overlays (Vertices / Edges / Faces) & Live Gizmo Attachment ---
  useEffect(() => {
    const hl = highlightMeshRef.current;
    const allVerts = allVerticesPointsRef.current;
    const selVerts = selVerticesPointsRef.current;
    const allEdges = allEdgesLinesRef.current;
    const selEdges = selEdgesLinesRef.current;
    const tControls = transformControlsRef.current;
    const subPivot = subPivotRef.current;
    if (!hl || !allVerts || !selVerts || !allEdges || !selEdges || !tControls || !subPivot) return;

    const selectedMesh = selectedObjectId ? meshMapRef.current.get(selectedObjectId) : null;

    if (!selectedObj || !selectedObj.visible || !selectedMesh) {
      hl.visible = false;
      allVerts.visible = false;
      selVerts.visible = false;
      allEdges.visible = false;
      selEdges.visible = false;
      tControls.detach();
      return;
    }

    const syncTransform = (target: THREE.Object3D) => {
      target.position.set(selectedObj.position.x, selectedObj.position.y, selectedObj.position.z);
      target.rotation.set(
        THREE.MathUtils.degToRad(selectedObj.rotation.x),
        THREE.MathUtils.degToRad(selectedObj.rotation.y),
        THREE.MathUtils.degToRad(selectedObj.rotation.z)
      );
      target.scale.set(selectedObj.scale.x, selectedObj.scale.y, selectedObj.scale.z);
    };

    if (editorMode === 'object') {
      hl.visible = false;
      allVerts.visible = false;
      selVerts.visible = false;
      allEdges.visible = false;
      selEdges.visible = false;
      tControls.setMode(transformMode);
      tControls.attach(selectedMesh);
      return;
    }

    const editable = getBaseEditableMesh(selectedObj);

    // Face highlight (used in Face Edit Mode & Paint Mode)
    const showFaces =
      (editorMode === 'edit' && editSubMode === 'face') || editorMode === 'paint';
    if (showFaces && selectedFaceIndices.length > 0) {
      const triCount = Math.floor(editable.positions.length / 9);
      const hlPos: number[] = [];
      for (const idx of selectedFaceIndices) {
        if (idx < 0 || idx >= triCount) continue;
        const b = idx * 9;
        for (let k = 0; k < 9; k++) hlPos.push(editable.positions[b + k]);
      }
      if (hlPos.length > 0) {
        hl.geometry.dispose();
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(hlPos, 3));
        hl.geometry = geo;
        syncTransform(hl);
        (hl.material as THREE.MeshBasicMaterial).color.setHex(
          editorMode === 'paint' ? 0x38e8ff : 0xff9f1c
        );
        hl.visible = true;
      } else {
        hl.visible = false;
      }
    } else {
      hl.visible = false;
    }

    // Vertex Overlay
    if (editorMode === 'edit' && editSubMode === 'vertex') {
      const verts = extractUniqueVertices(editable);
      const selSet = new Set(selectedVertexKeys);
      const allPos: number[] = [];
      const selPos: number[] = [];
      for (const v of verts) {
        allPos.push(v.position.x, v.position.y, v.position.z);
        if (selSet.has(v.key)) selPos.push(v.position.x, v.position.y, v.position.z);
      }
      allVerts.geometry.dispose();
      const gAll = new THREE.BufferGeometry();
      gAll.setAttribute('position', new THREE.Float32BufferAttribute(allPos, 3));
      allVerts.geometry = gAll;
      syncTransform(allVerts);
      allVerts.visible = true;

      selVerts.geometry.dispose();
      const gSel = new THREE.BufferGeometry();
      gSel.setAttribute('position', new THREE.Float32BufferAttribute(selPos, 3));
      selVerts.geometry = gSel;
      syncTransform(selVerts);
      selVerts.visible = selPos.length > 0;
    } else {
      allVerts.visible = false;
      selVerts.visible = false;
    }

    // Edge Overlay
    if (editorMode === 'edit' && editSubMode === 'edge') {
      const edges = extractUniqueEdges(editable);
      const selSet = new Set(selectedEdgeKeys);
      const allPos: number[] = [];
      const selPos: number[] = [];
      for (const e of edges) {
        allPos.push(e.a.x, e.a.y, e.a.z, e.b.x, e.b.y, e.b.z);
        if (selSet.has(e.key)) selPos.push(e.a.x, e.a.y, e.a.z, e.b.x, e.b.y, e.b.z);
      }
      allEdges.geometry.dispose();
      const gAll = new THREE.BufferGeometry();
      gAll.setAttribute('position', new THREE.Float32BufferAttribute(allPos, 3));
      allEdges.geometry = gAll;
      syncTransform(allEdges);
      allEdges.visible = true;

      selEdges.geometry.dispose();
      const gSel = new THREE.BufferGeometry();
      gSel.setAttribute('position', new THREE.Float32BufferAttribute(selPos, 3));
      selEdges.geometry = gSel;
      syncTransform(selEdges);
      selEdges.visible = selPos.length > 0;
    } else {
      allEdges.visible = false;
      selEdges.visible = false;
    }

    // Attach Live Translate Gizmo to Selected Vertex/Edge/Face Centroid in Edit Mode!
    if (editorMode === 'edit' && !boxSelectActive) {
      const vKeys = collectSelectedVertexKeys(
        editable,
        editSubMode,
        selectedVertexKeys,
        selectedEdgeKeys,
        selectedFaceIndices
      );
      const localCenter = getSelectionCentroid(editable, vKeys);
      if (localCenter) {
        selectedMesh.updateMatrixWorld();
        const worldCenter = localCenter.clone().applyMatrix4(selectedMesh.matrixWorld);
        if (!subDragRef.current?.active) {
          subPivot.position.copy(worldCenter);
        }
        tControls.setMode('translate');
        tControls.attach(subPivot);
        return;
      }
    }

    tControls.detach();
  }, [
    selectedObj,
    selectedObjectId,
    editorMode,
    editSubMode,
    transformMode,
    selectedVertexKeys,
    selectedEdgeKeys,
    selectedFaceIndices,
    boxSelectActive,
  ]);

  // --- Left Panel ---
  const leftContent = (
    <>
      <div>
        <div className="section-title">Add Primitive / Import</div>
        <div className="primitive-grid">
          {PRIMITIVES.map((p) => (
            <button key={p.type} className="btn sm" onClick={() => addObject(p.type)}>
              <Box size={12} />
              {p.label}
            </button>
          ))}
          <button
            className="btn sm primary"
            onClick={() => fileInputRef.current?.click()}
            title="Import .glb, .gltf, .obj, or .fbx"
          >
            <Upload size={12} /> Import 3D
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf,.obj,.fbx"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            handleModelFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">{t('standardLibrary')}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {BUILTIN_LIBRARY_MODELS.map((m) => (
            <div key={m.id} style={{ display: 'flex', gap: 4 }}>
              <button
                className="btn sm"
                style={{ justifyContent: 'space-between', flex: 1 }}
                title={`${m.description} — Click to spawn or focus existing instance`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  spawnBuiltinModel(m.id, false, false);
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Car size={13} />
                  {m.name}
                </span>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  {m.partsCount}p · Rig
                </span>
              </button>
              <button
                className="btn sm"
                title={`Add an additional offset copy of ${m.name}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  spawnBuiltinModel(m.id, false, true);
                }}
              >
                <Plus size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {customPrimitives.length > 0 && (
        <>
          <div className="divider" />
          <div>
            <div className="section-title">Custom Primitives ({customPrimitives.length})</div>
            <div className="primitive-grid">
              {customPrimitives.map((cp) => (
                <button
                  key={cp.id}
                  className="btn sm"
                  title={`Spawn "${cp.name}" (${Math.floor(cp.mesh.positions.length / 9)} tris)`}
                  onClick={() => spawnCustomPrimitive(cp.id)}
                >
                  <Box size={11} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {cp.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      <div className="divider" />

      <div>
        <div
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-lubench-object-id')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }
          }}
          onDrop={(e) => {
            const draggedId = e.dataTransfer.getData('application/x-lubench-object-id');
            if (draggedId) {
              e.preventDefault();
              reparentObject(draggedId, null);
            }
          }}
        >
          <div className="section-title" style={{ margin: 0 }}>
            {t('hierarchy')} ({objects.length})
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {selectedObjectIds.length > 1 && (
              <span className="badge-pill">{selectedObjectIds.length} sel</span>
            )}
            <button
              className="btn sm"
              style={{ padding: '1px 5px', fontSize: 10 }}
              onClick={expandAllObjects}
              title="Expand all hierarchy trees"
            >
              +
            </button>
            <button
              className="btn sm"
              style={{ padding: '1px 5px', fontSize: 10 }}
              onClick={collapseAllObjects}
              title="Collapse all hierarchy trees"
            >
              −
            </button>
          </div>
        </div>
        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 6 }}>
          Drag rows to parent/unparent • Ctrl+Click for Join/Weld.
        </div>
        <div className="outliner-tree">
          {(() => {
            const objById = new Map(objects.map((o) => [o.id, o]));
            const childrenByParent = new Map<string, SceneObject[]>();
            const roots: SceneObject[] = [];

            for (const obj of objects) {
              const pid =
                obj.joint && obj.joint.type !== 'none' && obj.joint.parentId && obj.joint.parentId !== obj.id && objById.has(obj.joint.parentId)
                  ? obj.joint.parentId
                  : null;
              if (pid) {
                const list = childrenByParent.get(pid);
                if (list) list.push(obj);
                else childrenByParent.set(pid, [obj]);
              } else {
                roots.push(obj);
              }
            }

            const rendered = new Set<string>();
            const renderNode = (obj: SceneObject, depth: number): React.ReactNode => {
              if (rendered.has(obj.id)) return null;
              rendered.add(obj.id);
              const children = childrenByParent.get(obj.id) ?? [];
              const hasChildren = children.length > 0;
              const isCollapsed = collapsedObjectIds.includes(obj.id);
              const descCount = hasChildren ? collectDescendantIds(objects, obj.id).length : 0;
              const isSelected = selectedObjectIds.includes(obj.id);
              const isIsolated = isolatedObjectId === obj.id;

              return (
                <React.Fragment key={obj.id}>
                  <div
                    className={`list-item tree-row ${isSelected ? 'selected' : ''}`}
                    style={{ paddingLeft: 6 + depth * 14 }}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-lubench-object-id', obj.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onClick={(e) => selectObject(obj.id, e.ctrlKey || e.metaKey)}
                    onDragOver={(e) => {
                      if (
                        e.dataTransfer.types.includes(MATERIAL_DRAG_MIME) ||
                        e.dataTransfer.types.includes('application/x-lubench-object-id')
                      ) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = e.dataTransfer.types.includes(MATERIAL_DRAG_MIME)
                          ? 'copy'
                          : 'move';
                      }
                    }}
                    onDrop={(e) => {
                      const draggedObjId = e.dataTransfer.getData('application/x-lubench-object-id');
                      if (draggedObjId && draggedObjId !== obj.id) {
                        e.preventDefault();
                        e.stopPropagation();
                        reparentObject(draggedObjId, obj.id);
                        return;
                      }
                      const raw = e.dataTransfer.getData(MATERIAL_DRAG_MIME);
                      if (!raw) return;
                      e.preventDefault();
                      e.stopPropagation();
                      try {
                        const item = JSON.parse(raw) as MaterialLibraryItem;
                        applyLibraryItemToObject(item, obj.id);
                      } catch {
                        // ignore malformed drop
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, flex: 1 }}>
                      {hasChildren ? (
                        <button
                          className="tree-chevron"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleObjectCollapsed(obj.id);
                          }}
                          title={isCollapsed ? `Expand (${descCount} children)` : 'Collapse'}
                        >
                          {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                        </button>
                      ) : (
                        <span style={{ width: 14, flexShrink: 0 }} />
                      )}
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          fontWeight: hasChildren ? 600 : 400,
                        }}
                        title={obj.name}
                      >
                        {isIsolated && <strong style={{ marginRight: 4 }}>[ISO]</strong>}
                        {obj.name}
                        {hasChildren && (
                          <span style={{ color: 'var(--accent-active-text)', fontSize: 10, marginLeft: 5 }}>
                            ({descCount})
                          </span>
                        )}
                        {obj.joint && obj.joint.type !== 'none' && (
                          <span style={{ color: 'var(--accent-green)', fontSize: 10, marginLeft: 4 }}>
                            [{obj.joint.type === 'weld' ? 'W' : obj.joint.type === 'wheel' ? 'Wh' : obj.joint.type.slice(0, 1).toUpperCase()}]
                          </span>
                        )}
                        {obj.modifiers.length > 0 && (
                          <span style={{ color: 'var(--text-muted)', fontSize: 10, marginLeft: 4 }}>
                            [{obj.modifiers.length}m]
                          </span>
                        )}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                      <button
                        className={`btn icon-only ${isIsolated ? 'primary' : ''}`}
                        title={hasChildren ? 'Isolate Group (/)' : 'Isolate Object (/)'}
                        onClick={(e) => {
                          e.stopPropagation();
                          e.currentTarget.blur();
                          toggleIsolateObject(obj.id);
                        }}
                      >
                        <Focus size={11} />
                      </button>
                      <button
                        className="btn icon-only"
                        title={hasChildren ? 'Toggle Group Visibility' : 'Toggle Visibility'}
                        onClick={(e) => {
                          e.stopPropagation();
                          e.currentTarget.blur();
                          toggleObjectVisibility(obj.id);
                        }}
                      >
                        {obj.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                      </button>
                      <button
                        className="btn icon-only"
                        title={hasChildren ? 'Duplicate Whole Group' : 'Duplicate'}
                        onClick={(e) => {
                          e.stopPropagation();
                          e.currentTarget.blur();
                          duplicateObject(obj.id);
                        }}
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        className="btn icon-only danger"
                        title={hasChildren ? 'Delete Group & Children' : 'Delete'}
                        onClick={(e) => {
                          e.stopPropagation();
                          e.currentTarget.blur();
                          removeObject(obj.id);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                  {hasChildren && !isCollapsed && children.map((child) => renderNode(child, depth + 1))}
                </React.Fragment>
              );
            };

            return roots.map((r) => renderNode(r, 0));
          })()}
        </div>

        <div className="tool-grid" style={{ marginTop: 8 }}>
          <button
            className="btn sm primary"
            disabled={selectedObjectIds.length < 2}
            onClick={() => weldObjectsToActive(selectedObjectIds)}
            title="Weld selected parts rigidly to active parent (keeps them separate & attached)"
          >
            <Link2 size={12} /> Weld ({selectedObjectIds.length})
          </button>
          <button
            className="btn sm"
            disabled={selectedObjectIds.length < 2}
            onClick={() => joinObjects(selectedObjectIds, false)}
            title="Join selected objects into 1 single editable mesh (Ctrl+J)"
          >
            <Combine size={12} /> Join
          </button>
          <button
            className="btn sm"
            disabled={selectedObjectIds.length < 2}
            onClick={() => joinObjects(selectedObjectIds, true)}
            title="Boolean CSG Union Weld selected objects"
          >
            <GitMerge size={12} /> CSG Weld
          </button>
          <button
            className="btn sm"
            disabled={!selectedObj}
            onClick={separateSelectedObject}
            title="Separate disconnected parts into separate objects"
          >
            <Ungroup size={12} /> Separate
          </button>
          <button
            className="btn sm"
            disabled={!selectedObj}
            onClick={() => {
              if (selectedObj) saveObjectAsPrimitive(selectedObj.id);
            }}
            title="Save selected object to Custom Primitives library"
          >
            <Save size={12} /> Save Prim
          </button>
          <button
            className={`btn sm ${rigTestMode ? 'primary' : ''}`}
            onClick={(e) => {
              e.currentTarget.blur();
              toggleRigTestMode();
            }}
            title="Open Live Rig / Mechanics Test Controls"
          >
            <Play size={12} /> Test Rig
          </button>
        </div>
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">Snapping & Grid</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div className="field-row">
            <label>Grid / Angle Snap</label>
            <input
              type="checkbox"
              checked={gridSnapEnabled}
              onChange={(e) => setGridSnapEnabled(e.target.checked)}
            />
          </div>
          <div className="field-row">
            <label>Grid Step</label>
            <select
              style={{ width: 95 }}
              value={gridSnapStep}
              onChange={(e) => setGridSnapStep(Number(e.target.value))}
            >
              <option value={0.1}>0.10</option>
              <option value={0.25}>0.25</option>
              <option value={0.5}>0.50</option>
              <option value={1}>1.00</option>
            </select>
          </div>
          <div className="field-row">
            <label>Angle Step</label>
            <select
              style={{ width: 95 }}
              value={angleSnapDegrees}
              onChange={(e) => setAngleSnapDegrees(Number(e.target.value))}
            >
              <option value={5}>5°</option>
              <option value={15}>15°</option>
              <option value={30}>30°</option>
              <option value={45}>45°</option>
              <option value={90}>90°</option>
            </select>
          </div>
          <div className="field-row">
            <label>Vertex Snap</label>
            <input
              type="checkbox"
              checked={vertexSnapEnabled}
              onChange={(e) => setVertexSnapEnabled(e.target.checked)}
            />
          </div>
        </div>
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">{t('lightingStudio')}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="field-row">
            <label>Preset</label>
            <select
              style={{ width: 130 }}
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
            <label>Key ({lightIntensity.toFixed(2)})</label>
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
          <div className="field-row">
            <label>Shadow Floor</label>
            <input
              type="checkbox"
              checked={shadowCatcherEnabled}
              onChange={(e) => setShadowCatcherEnabled(e.target.checked)}
            />
          </div>
        </div>
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">{t('hdriPostFx')}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div className="field-row">
            <label>HDRI Map</label>
            <select
              style={{ width: 132 }}
              value={hdriPreset}
              onChange={(e) => setHdriPreset(e.target.value as HdriPresetId)}
            >
              {HDRI_PRESETS.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.label}
                </option>
              ))}
              {customHdriUrl && (
                <option value="custom">Custom: {customHdriName || 'HDRI'}</option>
              )}
            </select>
          </div>
          <input
            ref={hdriInputRef}
            type="file"
            accept=".hdr,.png,.jpg,.jpeg,.webp"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                const isHdr = f.name.toLowerCase().endsWith('.hdr');
                setCustomHdri(URL.createObjectURL(f), isHdr, f.name);
              }
              e.target.value = '';
            }}
          />
          <button className="btn sm" onClick={() => hdriInputRef.current?.click()}>
            <Upload size={11} /> Load Custom .HDR
          </button>
          <div className="field-row">
            <label>IBL ({envIntensity.toFixed(2)})</label>
            <input
              type="range"
              min={0}
              max={2.5}
              step={0.05}
              value={envIntensity}
              onChange={(e) => setEnvIntensity(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>HDRI Rot ({envRotation}°)</label>
            <input
              type="range"
              min={0}
              max={360}
              step={5}
              value={envRotation}
              onChange={(e) => setEnvRotation(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Show Skybox</label>
            <input
              type="checkbox"
              checked={showEnvBackground}
              onChange={(e) => setShowEnvBackground(e.target.checked)}
            />
          </div>
          <div className="field-row">
            <label>Tone Map</label>
            <select
              style={{ width: 132 }}
              value={toneMapping}
              onChange={(e) => setToneMapping(e.target.value as ToneMappingId)}
            >
              {TONE_MAPPING_OPTIONS.map((tm) => (
                <option key={tm.id} value={tm.id}>
                  {tm.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field-row">
            <label>Exposure ({exposure.toFixed(2)})</label>
            <input
              type="range"
              min={0.3}
              max={2.5}
              step={0.05}
              value={exposure}
              onChange={(e) => setExposure(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Bloom Glow</label>
            <input
              type="checkbox"
              checked={bloomEnabled}
              onChange={(e) => setBloomEnabled(e.target.checked)}
            />
          </div>
          {bloomEnabled && (
            <>
              <div className="field-row">
                <label>Strength ({bloomStrength.toFixed(2)})</label>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={bloomStrength}
                  onChange={(e) => setBloomStrength(Number(e.target.value))}
                />
              </div>
              <div className="field-row">
                <label>Threshold ({bloomThreshold.toFixed(2)})</label>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={bloomThreshold}
                  onChange={(e) => setBloomThreshold(Number(e.target.value))}
                />
              </div>
              <div className="field-row">
                <label>Radius ({bloomRadius.toFixed(2)})</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={bloomRadius}
                  onChange={(e) => setBloomRadius(Number(e.target.value))}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );

  // --- Center Viewport (with collapsible bottom Material & Shader Browser) ---
  const centerContent = (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minHeight: 0 }}>
    <section
      className="viewport-wrap"
      style={{ flex: 1, minHeight: 0 }}
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes(MATERIAL_DRAG_MIME)) {
          e.dataTransfer.dropEffect = 'copy';
          setMaterialDragOver(true);
          setDragOver(false);
        } else {
          setDragOver(true);
          setMaterialDragOver(false);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setDragOver(false);
        setMaterialDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        setMaterialDragOver(false);
        const matRaw = e.dataTransfer.getData(MATERIAL_DRAG_MIME);
        if (matRaw) {
          try {
            const item = JSON.parse(matRaw) as MaterialLibraryItem;
            // Raycast exact 3D mesh under drop cursor!
            let targetId: string | null = null;
            const mount = mountRef.current;
            const cam = cameraRef.current;
            if (mount && cam) {
              const rect = mount.getBoundingClientRect();
              const ndc = new THREE.Vector2(
                ((e.clientX - rect.left) / rect.width) * 2 - 1,
                -((e.clientY - rect.top) / rect.height) * 2 + 1
              );
              const rc = new THREE.Raycaster();
              rc.setFromCamera(ndc, cam);
              const meshes = Array.from(meshMapRef.current.values()).filter((m) => m.visible);
              const hits = rc.intersectObjects(meshes, false);
              if (hits.length > 0) {
                targetId = (hits[0].object.userData?.studioId as string | undefined) ?? null;
              }
            }
            applyLibraryItemToObject(item, targetId);
          } catch {
            // ignore malformed material drag
          }
          return;
        }
        handleModelFiles(e.dataTransfer.files);
      }}
    >
      <div className="viewport-toolbar">
        {/* Main Mode + Edit Sub-modes */}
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
            title="Edit Mesh Mode (2)"
          >
            <Pentagon size={13} /> Edit
          </button>
          <button
            className={`btn sm ${editorMode === 'paint' ? 'primary' : ''}`}
            onClick={() => setEditorMode('paint')}
            title="3D Face Paint Mode (3)"
          >
            <Paintbrush size={13} /> Paint
          </button>

          {editorMode === 'edit' && (
            <>
              <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 2px' }} />
              <button
                className={`btn sm ${editSubMode === 'vertex' ? 'active' : ''}`}
                onClick={() => setEditSubMode('vertex')}
                title="Vertex Selection"
              >
                <Dot size={15} /> Vert
              </button>
              <button
                className={`btn sm ${editSubMode === 'edge' ? 'active' : ''}`}
                onClick={() => setEditSubMode('edge')}
                title="Edge Selection (Alt+Click = Loop)"
              >
                <Minus size={13} /> Edge
              </button>
              <button
                className={`btn sm ${editSubMode === 'face' ? 'active' : ''}`}
                onClick={() => setEditSubMode('face')}
                title="Face Selection"
              >
                <SquareDashed size={12} /> Face
              </button>
              <button
                className={`btn sm ${boxSelectActive ? 'primary' : ''}`}
                onClick={() => setBoxSelectActive(!boxSelectActive)}
                title="Box / Marquee Select (B)"
              >
                <BoxSelect size={13} />
              </button>
              <button
                className={`btn sm ${xrayMode ? 'active' : ''}`}
                onClick={toggleXrayMode}
                title="Toggle X-Ray (Alt+Z): OFF = visible front points only"
              >
                <ScanEye size={13} /> {xrayMode ? 'X-Ray' : 'Vis'}
              </button>
            </>
          )}

          <button
            className={`btn sm ${isolatedObjectId ? 'primary' : ''}`}
            disabled={!selectedObj && !isolatedObjectId}
            onClick={() => toggleIsolateObject()}
            title="Isolate Selected Object (/)"
          >
            <Focus size={13} /> {isolatedObjectId ? 'Exit Iso' : 'Isolate'}
          </button>

          <button
            className={`btn sm ${rigTestMode ? 'primary' : ''}`}
            onClick={(e) => {
              e.currentTarget.blur();
              toggleRigTestMode();
            }}
            title="Test Hinges, Doors, Hood, Steering & Wheels live"
          >
            <Play size={13} /> {rigTestMode ? 'Rig ON' : 'Test Rig'}
          </button>

          <button
            className={`btn sm ${showJoints ? 'active' : ''}`}
            onClick={toggleShowJoints}
            title="Show/Hide 3D Joint Pivots & Axes"
          >
            <Link2 size={13} />
          </button>

          <button
            className={`btn sm ${showColliders ? 'active' : ''}`}
            onClick={toggleShowColliders}
            title="Show/Hide 3D Physics Colliders (Box, Sphere, Capsule, Convex Hull)"
          >
            <Shield size={13} />
          </button>
        </div>

        {/* Transform / Snapping / Lighting */}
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
            className={`btn sm ${transformSpace === 'local' ? 'active' : ''}`}
            onClick={() => setTransformSpace(transformSpace === 'world' ? 'local' : 'world')}
            title="Toggle World / Local Transform Space"
          >
            <Globe size={12} /> {transformSpace === 'world' ? 'World' : 'Local'}
          </button>

          <button
            className={`btn sm ${gridSnapEnabled || vertexSnapEnabled ? 'active' : ''}`}
            onClick={() => setGridSnapEnabled(!gridSnapEnabled)}
            title="Toggle Grid Snapping"
          >
            <Magnet size={13} />
          </button>

          <button
            className="btn sm"
            disabled={undoStack.length === 0}
            onClick={undo}
            title={
              undoStack.length > 0
                ? `Undo: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)`
                : 'Undo (Ctrl+Z)'
            }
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

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, paddingLeft: 3 }}>
            <Camera size={13} style={{ color: 'var(--text-muted)' }} />
            <select
              style={{ width: 84, padding: '3px 5px', fontSize: 11 }}
              defaultValue="persp"
              onChange={(e) => {
                const api = (window as unknown as Record<string, unknown>).__lubenchViewport as
                  | { setCamera: (pos: number[], target: number[]) => void }
                  | undefined;
                if (!api) return;
                const presets: Record<string, { pos: number[]; target: number[] }> = {
                  persp: { pos: [3.8, 2.0, 3.9], target: [0, 0.55, 0] },
                  front: { pos: [0, 0.85, 4.6], target: [0, 0.55, 0] },
                  rear: { pos: [0, 0.95, -4.6], target: [0, 0.55, 0] },
                  side: { pos: [4.8, 0.85, 0], target: [0, 0.55, 0] },
                  top: { pos: [0, 5.8, 0.01], target: [0, 0.4, 0] },
                  engine: { pos: [1.3, 1.55, 2.55], target: [0, 0.55, 1.35] },
                  cabin: { pos: [-1.45, 1.35, -0.55], target: [0, 0.65, 0.35] },
                };
                const p = presets[e.target.value];
                if (p) api.setCamera(p.pos, p.target);
              }}
              title="Camera View Preset"
            >
              <option value="persp">Cam 3/4</option>
              <option value="front">Front</option>
              <option value="rear">Rear</option>
              <option value="side">Side</option>
              <option value="top">Top</option>
              <option value="engine">Engine</option>
              <option value="cabin">Cabin</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4, paddingLeft: 3 }}>
            <Sun size={13} style={{ color: 'var(--text-muted)' }} />
            <select
              style={{ width: 98, padding: '3px 5px', fontSize: 11 }}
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

          <button
            className={`btn sm ${bloomEnabled ? 'active' : ''}`}
            onClick={() => setBloomEnabled(!bloomEnabled)}
            title="Toggle ACES Bloom Post-Processing"
          >
            <Sparkles size={12} /> Bloom
          </button>

          <button
            className={`btn sm ${materialDrawerOpen ? 'primary' : ''}`}
            onClick={toggleMaterialDrawer}
            title="Toggle Material & Shader Asset Browser (drag onto any 3D object)"
          >
            <Layers size={12} /> Materials
          </button>
        </div>
      </div>

      {/* Marquee Box Overlay */}
      {marqueeRect && (
        <div
          className="marquee-box"
          style={{
            left: marqueeRect.left,
            top: marqueeRect.top,
            width: marqueeRect.width,
            height: marqueeRect.height,
          }}
        />
      )}

      {/* Drag & Drop 3D File / Material Overlay */}
      {dragOver && <div className="drop-overlay">Drop .GLB / .GLTF / .OBJ / .FBX to import into scene</div>}
      {materialDragOver && (
        <div
          style={{
            position: 'absolute',
            top: 56,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 40,
            pointerEvents: 'none',
            background: 'var(--accent)',
            color: '#fff',
            padding: '5px 14px',
            borderRadius: 99,
            fontSize: 12,
            fontWeight: 600,
            boxShadow: 'var(--shadow-float)',
          }}
        >
          Release over any 3D object to apply Material / Shader
        </div>
      )}

      {/* Floating Live Rig / Mechanics Test Deck */}
      {rigTestMode && (
        <div className="rig-deck">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Link2 size={13} /> Live Mechanics Test
            </strong>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                className={`btn sm ${rigPlaying ? 'danger' : 'primary'}`}
                onClick={toggleRigPlaying}
                title="Play/Stop Wheel Spin & Springs"
              >
                {rigPlaying ? <Square size={11} /> : <Play size={11} />}
                {rigPlaying ? 'Stop' : 'Drive'}
              </button>
              <button className="btn sm" onClick={resetAllJoints} title="Reset All Joints">
                <RotateCcw size={11} />
              </button>
            </div>
          </div>

          {objects.filter((o) => o.joint && o.joint.type !== 'none' && o.joint.type !== 'weld' && !o.joint.linkedSourceId).length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              No controllable joints yet. Select an object and set a Hinge, Wheel, Lever, Slider, or Spring in the Inspector.
            </div>
          ) : (
            objects
              .filter(
                (o) =>
                  o.joint &&
                  o.joint.type !== 'none' &&
                  o.joint.type !== 'weld' &&
                  !o.joint.linkedSourceId
              )
              .map((o) => {
                const j = o.joint;
                const isWheel = j.type === 'wheel';
                const val = isWheel ? j.steerAngle : j.currentValue;
                const unit = j.type === 'slider' || j.type === 'spring' ? 'm' : '°';
                return (
                  <div key={o.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div className="field-row">
                      <label style={{ fontSize: 11, color: 'var(--text-main)' }}>
                        {o.name}{' '}
                        <span style={{ color: 'var(--text-muted)' }}>({j.type})</span>
                      </label>
                      <span style={{ fontSize: 11, color: 'var(--accent-active-text)' }}>
                        {val.toFixed(unit === 'm' ? 2 : 0)}
                        {unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      style={{ width: '100%' }}
                      min={Math.min(j.minLimit, j.maxLimit)}
                      max={Math.max(j.minLimit, j.maxLimit)}
                      step={unit === 'm' ? 0.01 : 1}
                      value={val}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        updateObjectJoint(o.id, isWheel ? { steerAngle: v } : { currentValue: v });
                      }}
                    />
                  </div>
                );
              })
          )}
        </div>
      )}

      {/* Bottom HUD Stats */}
      {selectedObj && selectedEvaluatedStats && (
        <div className="viewport-hud">
          <span>
            Mesh: <strong>{selectedObj.name}</strong>
          </span>
          <span>
            Tris: <strong>{selectedEvaluatedStats.triangles}</strong>
          </span>
          <span>
            Verts: <strong>{selectedEvaluatedStats.vertices}</strong>
          </span>
          {editorMode === 'edit' && (
            <span>
              Sel:{' '}
              <strong>
                {editSubMode === 'vertex'
                  ? `${selectedVertexKeys.length}v`
                  : editSubMode === 'edge'
                    ? `${selectedEdgeKeys.length}e`
                    : `${selectedFaceIndices.length}f`}
              </strong>
            </span>
          )}
        </div>
      )}

      <div
        ref={mountRef}
        style={{
          width: '100%',
          height: '100%',
          cursor: boxSelectActive || editorMode === 'paint' ? 'crosshair' : 'default',
        }}
      />
    </section>

    {materialDrawerOpen && (
      <div className="mat-drawer">
        <MaterialAssetBrowser compact onClose={toggleMaterialDrawer} />
      </div>
    )}
    </div>
  );

  // --- Right Panel: Inspector ---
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

      {/* EDIT MESH TOOLS */}
      {editorMode === 'edit' && (
        <div className="card" style={{ padding: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="section-title" style={{ margin: 0 }}>
              Edit {editSubMode.toUpperCase()} Toolkit
            </span>
            <span className="badge-pill">{selectedEvaluatedStats?.triangles ?? 0} tris</span>
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {editSubMode === 'vertex' && 'Click or Box Select [B] vertices, drag gizmo to reshape.'}
            {editSubMode === 'edge' && 'Click edge or Alt+Click for Edge Loop. Drag gizmo to move.'}
            {editSubMode === 'face' && 'Click face (Shift+Click multi) or Box Select [B].'}
          </div>

          {editSubMode === 'face' && (
            <div className="field-row">
              <label>Coplanar Quad Select</label>
              <input
                type="checkbox"
                checked={selectCoplanarFaces}
                onChange={(e) => setSelectCoplanarFaces(e.target.checked)}
              />
            </div>
          )}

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
            <button className="btn sm" onClick={handleSubdivide}>
              <Layers size={12} /> Subdivide ×4
            </button>
            <button className="btn sm" onClick={handleSimplify}>
              Simplify −
            </button>
            <button className="btn sm" onClick={handleMergeVertices}>
              <GitMerge size={12} /> Merge Center
            </button>
            <button className="btn sm danger" onClick={handleDeleteSelection}>
              <Trash2 size={12} /> Delete Sel
            </button>
          </div>

          {editSubMode === 'edge' && (
            <div className="tool-grid">
              <button className="btn sm primary" onClick={handleLoopSelect}>
                Loop Select
              </button>
              <button className="btn sm primary" onClick={handleLoopCut}>
                <Scissors size={12} /> Loop Cut
              </button>
            </div>
          )}

          {editSubMode === 'face' && (
            <>
              <div className="divider" />
              <div className="field-row">
                <label>Depth ({extrudeDepth.toFixed(2)})</label>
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
                <label>Inset / Bevel ({Math.round(insetRatio * 100)}%)</label>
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
                <button className="btn sm" onClick={handleBevel}>
                  Bevel
                </button>
                <button className="btn sm" onClick={() => handleScaleFace(0.8)}>
                  Taper −
                </button>
                <button className="btn sm danger" onClick={handlePunchHole}>
                  Punch Hole
                </button>
              </div>
            </>
          )}

          <div className="divider" />
          <div className="section-title" style={{ margin: 0 }}>
            Knife / Loop Cut Plane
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
              <Scissors size={12} /> Loop / Bisect
            </button>
            <button className="btn sm danger" onClick={() => handleSlice(true)}>
              <Scissors size={12} /> Trim Half
            </button>
          </div>
        </div>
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

      {/* MECHANICAL JOINTS, WELDS & RIGGING */}
      <JointRigPanel object={selectedObj} />

      {/* NON-DESTRUCTIVE MODIFIER STACK */}
      <ModifierStackPanel object={selectedObj} />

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
              style={{ width: 145 }}
              value={selectedObj.collider.type}
              onChange={(e) =>
                updateObjectCollider(selectedObj.id, {
                  type: e.target.value as ColliderType,
                })
              }
            >
              <option value="none">None</option>
              <option value="box">BoxCollider</option>
              <option value="sphere">SphereCollider</option>
              <option value="capsule">CapsuleCollider</option>
              <option value="convex_hull">Convex Hull</option>
            </select>
          </div>
          {selectedObj.collider.type !== 'none' && (
            <>
              <div className="field-row">
                <label>RigidBody</label>
                <select
                  style={{ width: 145 }}
                  value={selectedObj.collider.bodyType}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, {
                      bodyType: e.target.value as RigidBodyType,
                    })
                  }
                >
                  <option value="dynamic">Dynamic</option>
                  <option value="static">Static</option>
                  <option value="kinematic">Kinematic</option>
                </select>
              </div>
              <div className="field-row">
                <label>Mass ({(selectedObj.collider.mass ?? 1).toFixed(1)} kg)</label>
                <input
                  type="number"
                  step={0.5}
                  min={0.05}
                  style={{ width: 85 }}
                  value={selectedObj.collider.mass ?? 1}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, {
                      mass: Math.max(0.05, Number(e.target.value)),
                    })
                  }
                />
              </div>
              <div className="field-row">
                <label>Friction ({(selectedObj.collider.friction ?? 0.35).toFixed(2)})</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={selectedObj.collider.friction ?? 0.35}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, { friction: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <label>Restitution ({(selectedObj.collider.restitution ?? 0.15).toFixed(2)})</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={selectedObj.collider.restitution ?? 0.15}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, { restitution: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <label>Use Gravity / Trigger</label>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <label style={{ fontSize: 11, display: 'flex', gap: 4, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={selectedObj.collider.useGravity ?? true}
                      onChange={(e) =>
                        updateObjectCollider(selectedObj.id, { useGravity: e.target.checked })
                      }
                    />
                    Grav
                  </label>
                  <label style={{ fontSize: 11, display: 'flex', gap: 4, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedObj.collider.isTrigger)}
                      onChange={(e) =>
                        updateObjectCollider(selectedObj.id, { isTrigger: e.target.checked })
                      }
                    />
                    Trigger
                  </label>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );

  return (
    <ResizableLayout
      leftTitle={t('sceneAndTools')}
      leftContent={leftContent}
      centerContent={centerContent}
      rightTitle={t('inspector')}
      rightHeaderExtra={
        selectedObj ? <span className="badge-pill">{selectedObj.primitive}</span> : null
      }
      rightContent={rightContent}
    />
  );
};
