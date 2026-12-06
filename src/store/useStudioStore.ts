import { create } from 'zustand';
import * as THREE from 'three';
import { SHADER_PRESETS } from '../utils/shaderPresets';
import {
  deriveNormalAndRoughnessFromCanvas,
  generateTextureMaps,
  type TexturePattern,
} from '../utils/proceduralTextures';
import {
  createEditableMeshFromPrimitive,
  joinEditableMeshes,
  separateLooseParts,
  type EditableMeshData,
} from '../utils/meshEditor';
import {
  evaluateModifierStack,
  type MeshModifier,
  type ModifierType,
} from '../utils/modifiers';
import { evaluateBooleanCSG } from '../utils/csg';
import { DEFAULT_JOINT, wouldCreateJointCycle } from '../utils/rigEvaluator';
import {
  buildLuminaGTCoupeObjects,
  type BuiltinModelId,
} from '../utils/builtinCarLibrary';
import type { ImportedMeshEntry } from '../utils/importers';

export type StudioTab = 'modeler' | 'textures' | 'shaders' | 'assets';
export type StudioTheme = 'dark' | 'light';
export type EditorMode = 'object' | 'edit' | 'paint';
export type EditSubMode = 'vertex' | 'edge' | 'face';
export type PrimitiveType = 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'plane' | 'icosahedron';
export type TransformMode = 'translate' | 'rotate' | 'scale';
export type TransformSpace = 'world' | 'local';
export type ColliderType = 'none' | 'box' | 'sphere';
export type JointType = 'none' | 'weld' | 'hinge' | 'wheel' | 'slider' | 'lever' | 'spring';
export type LightingPresetId = 'studio' | 'daylight' | 'sunset' | 'cyber' | 'noir' | 'flat';

export interface ObjectJoint {
  type: JointType;
  parentId: string | null;
  anchor: Vec3Tuple;
  axis: Vec3Tuple;
  steerAxis?: Vec3Tuple;
  minLimit: number;
  maxLimit: number;
  currentValue: number;
  spinSpeed: number;
  steerAngle: number;
  stiffness: number;
  linkedSourceId: string | null;
  linkRatio: number;
}

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface ObjectMaterial {
  color: string;
  roughness: number;
  metalness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
  wireframe: boolean;
  flatShading: boolean;
  textureId: string | null;
  shaderId: string | null;
}

export interface ObjectCollider {
  type: ColliderType;
  bodyType: 'static' | 'dynamic';
}

export interface SceneObject {
  id: string;
  name: string;
  primitive: PrimitiveType;
  segments: number;
  customMesh: EditableMeshData | null;
  modifiers: MeshModifier[];
  visible: boolean;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: Vec3Tuple;
  material: ObjectMaterial;
  collider: ObjectCollider;
  joint: ObjectJoint;
}

export interface CustomPrimitiveAsset {
  id: string;
  name: string;
  createdAt: string;
  mesh: EditableMeshData;
  material: ObjectMaterial;
  collider: ObjectCollider;
  scale: Vec3Tuple;
}

export interface TextureAsset {
  id: string;
  name: string;
  pattern: TexturePattern;
  size: number;
  colorA: string;
  colorB: string;
  scale: number;
  seed: number;
  normalStrength: number;
  albedoDataUrl: string;
  normalDataUrl: string;
  roughnessDataUrl: string;
  metalnessDataUrl?: string;
  aoDataUrl?: string;
  heightDataUrl?: string;
  emissiveDataUrl?: string;
  curvatureDataUrl?: string;
  worldNormalDataUrl?: string;
}

export interface ShaderUniformsState {
  colorA: string;
  colorB: string;
  speed: number;
  intensity: number;
}

export interface ShaderAsset {
  id: string;
  name: string;
  vertexShader: string;
  fragmentShader: string;
  uniforms: ShaderUniformsState;
}

export interface HistoryEntry {
  label: string;
  objects: SceneObject[];
  textures: TextureAsset[];
  shaders: ShaderAsset[];
}

export interface SavedProjectEntry {
  id: string;
  name: string;
  updatedAt: string;
  objectCount: number;
  triangleCount: number;
  dataJson: string;
}

export interface CustomMeshCreateInput {
  name: string;
  positions: number[];
  uvs?: number[];
  position?: Partial<Vec3Tuple>;
  rotation?: Partial<Vec3Tuple>;
  scale?: Partial<Vec3Tuple>;
  material?: Partial<ObjectMaterial>;
  collider?: Partial<ObjectCollider>;
}

interface StudioState {
  showMainMenu: boolean;
  savedProjects: SavedProjectEntry[];
  activeTab: StudioTab;
  theme: StudioTheme;
  projectName: string;

  // Settings & MCP
  settingsOpen: boolean;
  saveDirectory: string;
  directSaveToFolder: boolean;
  mcpPort: number;
  mcpRunning: boolean;
  xrayMode: boolean;
  defaultFlySpeed: number;

  // Panel sizing & collapsing
  leftPanelWidth: number;
  rightPanelWidth: number;
  leftPanelCollapsed: boolean;
  rightPanelCollapsed: boolean;

  // Scene & editor modes
  objects: SceneObject[];
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  selectedObjectId: string | null;
  selectedObjectIds: string[];
  isolatedObjectId: string | null;
  editorMode: EditorMode;
  editSubMode: EditSubMode;
  transformMode: TransformMode;
  transformSpace: TransformSpace;
  showGrid: boolean;
  showAxes: boolean;
  showJoints: boolean;
  rigTestMode: boolean;
  rigPlaying: boolean;
  statusMessage: string;

  // Edit mode sub-element selections
  selectedVertexKeys: string[];
  selectedEdgeKeys: string[];
  selectedFaceIndices: number[];
  selectCoplanarFaces: boolean;
  boxSelectActive: boolean;

  // Snapping
  gridSnapEnabled: boolean;
  gridSnapStep: number;
  angleSnapDegrees: number;
  vertexSnapEnabled: boolean;

  // 3D Face Paint state
  paintColor: string;
  paintSize: number;
  paintOpacity: number;
  paintOnlySelectedFace: boolean;

  // Lighting controls
  lightingPreset: LightingPresetId;
  lightIntensity: number;
  ambientIntensity: number;
  lightAngle: number;
  shadowsEnabled: boolean;

  // Libraries
  customPrimitives: CustomPrimitiveAsset[];
  textures: TextureAsset[];
  activeTextureId: string;
  shaders: ShaderAsset[];
  activeShaderId: string;

  // Actions
  setShowMainMenu: (show: boolean) => void;
  createNewBlankProject: (name?: string) => void;
  saveCurrentProject: (customName?: string) => SavedProjectEntry;
  openSavedProject: (id: string) => void;
  deleteSavedProject: (id: string) => void;
  clearScene: (projectName?: string) => void;
  addCustomMeshObject: (input: CustomMeshCreateInput) => void;

  setActiveTab: (tab: StudioTab) => void;
  setTheme: (theme: StudioTheme) => void;
  toggleTheme: () => void;
  setProjectName: (name: string) => void;

  setSettingsOpen: (open: boolean) => void;
  setSaveDirectory: (dir: string) => void;
  setDirectSaveToFolder: (v: boolean) => void;
  setMcpPort: (port: number) => void;
  setMcpRunning: (running: boolean) => void;
  toggleXrayMode: () => void;
  setDefaultFlySpeed: (speed: number) => void;

  setLeftPanelWidth: (w: number) => void;
  setRightPanelWidth: (w: number) => void;
  toggleLeftPanel: () => void;
  toggleRightPanel: () => void;

  setEditorMode: (mode: EditorMode) => void;
  setEditSubMode: (sub: EditSubMode) => void;
  setTransformMode: (mode: TransformMode) => void;
  setTransformSpace: (space: TransformSpace) => void;
  toggleGrid: () => void;
  toggleAxes: () => void;
  toggleShowJoints: () => void;
  toggleRigTestMode: () => void;
  toggleRigPlaying: () => void;
  resetAllJoints: () => void;
  setStatusMessage: (msg: string) => void;

  setSelectedVertexKeys: (keys: string[]) => void;
  setSelectedEdgeKeys: (keys: string[]) => void;
  setSelectedFaceIndices: (indices: number[]) => void;
  clearSubSelection: () => void;
  setSelectCoplanarFaces: (v: boolean) => void;
  setBoxSelectActive: (v: boolean) => void;

  setGridSnapEnabled: (v: boolean) => void;
  setGridSnapStep: (step: number) => void;
  setAngleSnapDegrees: (deg: number) => void;
  setVertexSnapEnabled: (v: boolean) => void;

  setPaintColor: (c: string) => void;
  setPaintSize: (s: number) => void;
  setPaintOpacity: (o: number) => void;
  setPaintOnlySelectedFace: (v: boolean) => void;

  setLightingPreset: (preset: LightingPresetId) => void;
  setLightIntensity: (v: number) => void;
  setAmbientIntensity: (v: number) => void;
  setLightAngle: (v: number) => void;
  setShadowsEnabled: (v: boolean) => void;

  pushUndoSnapshot: (label?: string) => void;
  undo: () => void;
  redo: () => void;

  selectObject: (id: string | null, additive?: boolean) => void;
  toggleIsolateObject: (id?: string | null) => void;
  addObject: (primitive: PrimitiveType) => void;
  importMeshes: (entries: ImportedMeshEntry[], sourceName: string) => void;
  duplicateObject: (id: string) => void;
  removeObject: (id: string) => void;
  joinObjects: (ids: string[], useBooleanUnion?: boolean) => void;
  separateSelectedObject: () => void;
  updateObject: (id: string, patch: Partial<SceneObject>) => void;
  updateObjectMesh: (
    id: string,
    mesh: EditableMeshData,
    opts?: {
      vertexKeys?: string[];
      edgeKeys?: string[];
      faceIndices?: number[];
      message?: string;
      skipHistory?: boolean;
      historyLabel?: string;
    }
  ) => void;
  setObjectSegments: (id: string, segments: number) => void;
  updateObjectUVs: (id: string, uvs: number[], label?: string) => void;
  updateObjectMaterial: (id: string, patch: Partial<ObjectMaterial>) => void;
  updateObjectCollider: (id: string, patch: Partial<ObjectCollider>) => void;
  updateObjectJoint: (id: string, patch: Partial<ObjectJoint>) => void;
  weldObjectsToActive: (ids: string[]) => void;

  // Custom Primitives & Standard Library
  saveObjectAsPrimitive: (objectId: string, customName?: string) => CustomPrimitiveAsset | null;
  loadCustomPrimitive: (asset: CustomPrimitiveAsset) => void;
  unloadCustomPrimitive: (primitiveId: string) => void;
  spawnCustomPrimitive: (primitiveId: string) => void;
  spawnBuiltinModel: (modelId: BuiltinModelId, replaceScene?: boolean) => void;

  // Full Project Save / Load
  serializeProject: () => string;
  loadProjectJson: (jsonText: string) => void;

  // Modifiers
  addModifier: (objectId: string, type: ModifierType) => void;
  updateModifier: (objectId: string, modId: string, patch: Record<string, unknown>) => void;
  removeModifier: (objectId: string, modId: string) => void;
  moveModifier: (objectId: string, modId: string, dir: -1 | 1) => void;
  applyModifier: (objectId: string, modId: string) => void;

  selectTexture: (id: string) => void;
  addTexture: () => void;
  createTextureFromMaps: (
    name: string,
    size: number,
    maps: Partial<TextureAsset>,
    applyToObjectId?: string | null
  ) => TextureAsset;
  ensurePaintTextureForObject: (objectId: string) => TextureAsset | null;
  updateTexture: (id: string, patch: Partial<TextureAsset>, recordHistory?: boolean) => void;
  applyTextureToSelected: (textureId: string) => void;

  selectShader: (id: string) => void;
  addShaderFromPreset: (presetIndex: number) => void;
  updateShader: (id: string, patch: Partial<ShaderAsset>) => void;
  updateShaderUniforms: (id: string, patch: Partial<ShaderUniformsState>) => void;
  applyShaderToSelected: (shaderId: string) => void;
}

let uidCounter = 10;
const nextId = (prefix: string) => `${prefix}_${++uidCounter}`;

function readStorage(key: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return window.localStorage.getItem(key) ?? fallback;
}

function readStoredPrimitives(): CustomPrimitiveAsset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem('lubench_custom_primitives');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistPrimitives(list: CustomPrimitiveAsset[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem('lubench_custom_primitives', JSON.stringify(list));
  } catch {
    // Ignore quota overflow for very large custom meshes
  }
}

function readSavedProjects(): SavedProjectEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem('lubench_saved_projects');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSavedProjects(list: SavedProjectEntry[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem('lubench_saved_projects', JSON.stringify(list));
  } catch {
    // If localStorage hits quota with huge meshes, keep the most recent projects
    try {
      window.localStorage.setItem('lubench_saved_projects', JSON.stringify(list.slice(0, 6)));
    } catch {
      // Ignore
    }
  }
}

function applyThemeToDom(theme: StudioTheme) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  if (typeof window !== 'undefined') {
    window.localStorage.setItem('lubench_theme', theme);
  }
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

function cloneObjectsSnapshot(objects: SceneObject[]): SceneObject[] {
  return objects.map((o) => ({
    ...o,
    position: { ...o.position },
    rotation: { ...o.rotation },
    scale: { ...o.scale },
    material: { ...o.material },
    collider: { ...o.collider },
    joint: o.joint
      ? {
          ...o.joint,
          anchor: { ...o.joint.anchor },
          axis: { ...o.joint.axis },
          steerAxis: o.joint.steerAxis ? { ...o.joint.steerAxis } : { x: 0, y: 1, z: 0 },
        }
      : { ...DEFAULT_JOINT },
    modifiers: o.modifiers.map((m) => ({ ...m })),
    customMesh: o.customMesh
      ? { positions: [...o.customMesh.positions], uvs: [...o.customMesh.uvs] }
      : null,
  }));
}

function cloneHistoryEntry(
  label: string,
  state: Pick<StudioState, 'objects' | 'textures' | 'shaders'>
): HistoryEntry {
  return {
    label,
    objects: cloneObjectsSnapshot(state.objects),
    textures: state.textures.map((t) => ({ ...t })),
    shaders: state.shaders.map((s) => ({ ...s, uniforms: { ...s.uniforms } })),
  };
}

function createSolidTextureDataUrl(color: string, size = 512) {
  if (typeof document === 'undefined') {
    return { albedoDataUrl: '', normalDataUrl: '', roughnessDataUrl: '' };
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  const derived = deriveNormalAndRoughnessFromCanvas(canvas, 2.0);
  return { albedoDataUrl: canvas.toDataURL('image/png'), ...derived };
}

const initialTheme: StudioTheme = readStorage('lubench_theme', 'dark') === 'light' ? 'light' : 'dark';
applyThemeToDom(initialTheme);

const initialMaps = generateTextureMaps({
  pattern: 'scifi-grid',
  size: 256,
  colorA: '#2a3548',
  colorB: '#58b4ff',
  scale: 6,
  seed: 42,
  normalStrength: 2.5,
});

const initialTexture: TextureAsset = {
  id: 'tex_1',
  name: 'SciFi_Panel',
  pattern: 'scifi-grid',
  size: 256,
  colorA: '#2a3548',
  colorB: '#58b4ff',
  scale: 6,
  seed: 42,
  normalStrength: 2.5,
  ...initialMaps,
};

const initialShaders: ShaderAsset[] = SHADER_PRESETS.map((preset, idx) => ({
  id: `shd_${idx + 1}`,
  name: preset.name,
  vertexShader: preset.vertexShader,
  fragmentShader: preset.fragmentShader,
  uniforms: { ...preset.uniforms },
}));

const initialObjects: SceneObject[] = [
  {
    id: 'obj_1',
    name: 'Core_Cube',
    primitive: 'box',
    segments: 1,
    customMesh: createEditableMeshFromPrimitive('box', 1),
    modifiers: [],
    visible: true,
    position: { x: 0, y: 0.75, z: 0 },
    rotation: { x: 0, y: 24, z: 0 },
    scale: { x: 1.5, y: 1.5, z: 1.5 },
    material: {
      color: '#4f8cff',
      roughness: 0.35,
      metalness: 0.25,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
      wireframe: false,
      flatShading: false,
      textureId: 'tex_1',
      shaderId: null,
    },
    collider: { type: 'box', bodyType: 'dynamic' },
    joint: { ...DEFAULT_JOINT },
  },
  {
    id: 'obj_2',
    name: 'Energy_Orb',
    primitive: 'sphere',
    segments: 3,
    customMesh: createEditableMeshFromPrimitive('sphere', 3),
    modifiers: [],
    visible: true,
    position: { x: 2.4, y: 1.0, z: -0.6 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 0.9, y: 0.9, z: 0.9 },
    material: {
      color: '#00e5ff',
      roughness: 0.2,
      metalness: 0.1,
      emissive: '#00aaff',
      emissiveIntensity: 0.2,
      opacity: 1,
      wireframe: false,
      flatShading: false,
      textureId: null,
      shaderId: 'shd_1',
    },
    collider: { type: 'sphere', bodyType: 'dynamic' },
    joint: { ...DEFAULT_JOINT },
  },
  {
    id: 'obj_3',
    name: 'Pedestal_Floor',
    primitive: 'cylinder',
    segments: 3,
    customMesh: createEditableMeshFromPrimitive('cylinder', 3),
    modifiers: [],
    visible: true,
    position: { x: 0, y: -0.15, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 4.5, y: 0.3, z: 4.5 },
    material: {
      color: '#3c4454',
      roughness: 0.75,
      metalness: 0.15,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
      wireframe: false,
      flatShading: false,
      textureId: null,
      shaderId: null,
    },
    collider: { type: 'box', bodyType: 'static' },
    joint: { ...DEFAULT_JOINT },
  },
];

export const useStudioStore = create<StudioState>((set, get) => ({
  showMainMenu: true,
  savedProjects: readSavedProjects(),
  activeTab: 'modeler',
  theme: initialTheme,
  projectName: 'LuminaAsset_01',

  settingsOpen: false,
  saveDirectory: readStorage('lubench_save_dir', ''),
  directSaveToFolder: readStorage('lubench_direct_save', 'true') === 'true',
  mcpPort: Number(readStorage('lubench_mcp_port', '47821')) || 47821,
  mcpRunning: false,
  xrayMode: false,
  defaultFlySpeed: Number(readStorage('lubench_fly_speed', '6')) || 6,

  leftPanelWidth: 265,
  rightPanelWidth: 310,
  leftPanelCollapsed: false,
  rightPanelCollapsed: false,

  objects: initialObjects,
  undoStack: [],
  redoStack: [],
  selectedObjectId: 'obj_1',
  selectedObjectIds: ['obj_1'],
  isolatedObjectId: null,
  editorMode: 'object',
  editSubMode: 'face',
  transformMode: 'translate',
  transformSpace: 'world',
  showGrid: true,
  showAxes: true,
  showJoints: true,
  rigTestMode: false,
  rigPlaying: false,
  statusMessage: 'Ready — LuBench v0.2.3 (Joints, Welds, Hinges, Wheels, Levers & Live Rig Test)',

  selectedVertexKeys: [],
  selectedEdgeKeys: [],
  selectedFaceIndices: [],
  selectCoplanarFaces: true,
  boxSelectActive: false,

  gridSnapEnabled: false,
  gridSnapStep: 0.25,
  angleSnapDegrees: 15,
  vertexSnapEnabled: false,

  paintColor: '#ff5277',
  paintSize: 16,
  paintOpacity: 1.0,
  paintOnlySelectedFace: true,

  lightingPreset: 'studio',
  lightIntensity: 1.35,
  ambientIntensity: 0.75,
  lightAngle: 45,
  shadowsEnabled: true,

  customPrimitives: readStoredPrimitives(),
  textures: [initialTexture],
  activeTextureId: initialTexture.id,
  shaders: initialShaders,
  activeShaderId: initialShaders[0].id,

  setShowMainMenu: (showMainMenu) => set({ showMainMenu }),

  createNewBlankProject: (name) => {
    const blankCube: SceneObject = {
      id: nextId('obj'),
      name: 'Cube',
      primitive: 'box',
      segments: 1,
      customMesh: createEditableMeshFromPrimitive('box', 1),
      modifiers: [],
      visible: true,
      position: { x: 0, y: 0.5, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      material: {
        color: '#b8bec8',
        roughness: 0.72,
        metalness: 0.0,
        emissive: '#000000',
        emissiveIntensity: 0,
        opacity: 1,
        wireframe: false,
        flatShading: false,
        textureId: null,
        shaderId: null,
      },
      collider: { type: 'box', bodyType: 'dynamic' },
      joint: { ...DEFAULT_JOINT },
    };
    const nextName = name?.trim() || `NewObject_${get().savedProjects.length + 1}`;
    set({
      showMainMenu: false,
      activeTab: 'modeler',
      projectName: nextName,
      objects: [blankCube],
      selectedObjectId: blankCube.id,
      selectedObjectIds: [blankCube.id],
      isolatedObjectId: null,
      editorMode: 'object',
      undoStack: [],
      redoStack: [],
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Created blank scene "${nextName}" with default unstyled Cube`,
    });
  },

  saveCurrentProject: (customName) => {
    const st = get();
    const finalName = customName?.trim() || st.projectName || 'Untitled';
    if (finalName !== st.projectName) {
      set({ projectName: finalName });
    }
    const dataJson = get().serializeProject();
    const triangleCount = st.objects.reduce(
      (sum, o) => sum + (o.customMesh ? Math.floor(o.customMesh.positions.length / 9) : 0),
      0
    );
    const existing = st.savedProjects.find((p) => p.name === finalName);
    const entry: SavedProjectEntry = {
      id: existing?.id ?? nextId('proj'),
      name: finalName,
      updatedAt: new Date().toISOString(),
      objectCount: st.objects.length,
      triangleCount,
      dataJson,
    };
    const nextList = [entry, ...st.savedProjects.filter((p) => p.id !== entry.id)];
    persistSavedProjects(nextList);
    set({
      savedProjects: nextList,
      statusMessage: `Saved project "${finalName}" (${entry.objectCount} objects, ${triangleCount} tris)`,
    });
    return entry;
  },

  openSavedProject: (id) => {
    const entry = get().savedProjects.find((p) => p.id === id);
    if (!entry) return;
    get().loadProjectJson(entry.dataJson);
    set({ showMainMenu: false, activeTab: 'modeler' });
  },

  deleteSavedProject: (id) => {
    const nextList = get().savedProjects.filter((p) => p.id !== id);
    persistSavedProjects(nextList);
    set({ savedProjects: nextList, statusMessage: 'Deleted saved project' });
  },

  clearScene: (projectName) =>
    set((s) => ({
      showMainMenu: false,
      activeTab: 'modeler',
      projectName: projectName?.trim() || s.projectName,
      objects: [],
      selectedObjectId: null,
      selectedObjectIds: [],
      isolatedObjectId: null,
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Cleared scene${projectName ? ` for "${projectName}"` : ''}`,
    })),

  addCustomMeshObject: (input) => {
    const vertCount = Math.floor(input.positions.length / 3);
    if (vertCount < 3) return;
    let uvs = input.uvs;
    if (!uvs || uvs.length < vertCount * 2) {
      uvs = new Array(vertCount * 2).fill(0);
      for (let i = 0; i < vertCount; i += 3) {
        uvs[i * 2] = 0; uvs[i * 2 + 1] = 0;
        uvs[(i + 1) * 2] = 1; uvs[(i + 1) * 2 + 1] = 0;
        uvs[(i + 2) * 2] = 0.5; uvs[(i + 2) * 2 + 1] = 1;
      }
    }
    const id = nextId('obj');
    const obj: SceneObject = {
      id,
      name: input.name || 'CustomMesh',
      primitive: 'box',
      segments: 1,
      customMesh: { positions: input.positions, uvs },
      modifiers: [],
      visible: true,
      position: {
        x: input.position?.x ?? 0,
        y: input.position?.y ?? 0,
        z: input.position?.z ?? 0,
      },
      rotation: {
        x: input.rotation?.x ?? 0,
        y: input.rotation?.y ?? 0,
        z: input.rotation?.z ?? 0,
      },
      scale: {
        x: input.scale?.x ?? 1,
        y: input.scale?.y ?? 1,
        z: input.scale?.z ?? 1,
      },
      material: {
        color: input.material?.color ?? '#b8bec8',
        roughness: input.material?.roughness ?? 0.45,
        metalness: input.material?.metalness ?? 0.2,
        emissive: input.material?.emissive ?? '#000000',
        emissiveIntensity: input.material?.emissiveIntensity ?? 0,
        opacity: input.material?.opacity ?? 1,
        wireframe: input.material?.wireframe ?? false,
        flatShading: input.material?.flatShading ?? false,
        textureId: input.material?.textureId ?? null,
        shaderId: input.material?.shaderId ?? null,
      },
      collider: {
        type: input.collider?.type ?? 'box',
        bodyType: input.collider?.bodyType ?? 'dynamic',
      },
      joint: { ...DEFAULT_JOINT },
    };

    set((s) => {
      const existing = s.objects.find((o) => o.name === obj.name);
      const nextObjects = existing
        ? s.objects.map((o) => (o.id === existing.id ? { ...obj, id: existing.id } : o))
        : [...s.objects, obj];
      const activeId = existing ? existing.id : id;
      return {
        showMainMenu: false,
        objects: nextObjects,
        selectedObjectId: activeId,
        selectedObjectIds: [activeId],
        statusMessage: `MCP created "${obj.name}" (${Math.floor(vertCount / 3)} tris)`,
      };
    });
  },

  setActiveTab: (activeTab) => set({ activeTab }),
  setTheme: (theme) => {
    applyThemeToDom(theme);
    set({ theme, statusMessage: `Switched to ${theme} theme` });
  },
  toggleTheme: () => {
    const next: StudioTheme = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeToDom(next);
    set({ theme: next, statusMessage: `Switched to ${next} theme` });
  },
  setProjectName: (projectName) => set({ projectName }),

  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setSaveDirectory: (saveDirectory) => {
    if (typeof window !== 'undefined') window.localStorage.setItem('lubench_save_dir', saveDirectory);
    set({ saveDirectory, statusMessage: saveDirectory ? `Save folder: ${saveDirectory}` : 'Cleared save folder' });
  },
  setDirectSaveToFolder: (directSaveToFolder) => {
    if (typeof window !== 'undefined') window.localStorage.setItem('lubench_direct_save', String(directSaveToFolder));
    set({ directSaveToFolder });
  },
  setMcpPort: (mcpPort) => {
    const port = Math.max(1024, Math.min(65535, Math.round(mcpPort)));
    if (typeof window !== 'undefined') window.localStorage.setItem('lubench_mcp_port', String(port));
    set({ mcpPort: port });
  },
  setMcpRunning: (mcpRunning) => set({ mcpRunning }),
  toggleXrayMode: () =>
    set((s) => ({
      xrayMode: !s.xrayMode,
      statusMessage: !s.xrayMode
        ? 'X-Ray ON: showing & picking through backfaces'
        : 'X-Ray OFF: showing only visible front vertices/edges',
    })),
  setDefaultFlySpeed: (defaultFlySpeed) => {
    const clamped = Math.max(1, Math.min(30, defaultFlySpeed));
    if (typeof window !== 'undefined') window.localStorage.setItem('lubench_fly_speed', String(clamped));
    set({ defaultFlySpeed: clamped });
  },

  setLeftPanelWidth: (w) => set({ leftPanelWidth: Math.max(0, Math.round(w)) }),
  setRightPanelWidth: (w) => set({ rightPanelWidth: Math.max(0, Math.round(w)) }),
  toggleLeftPanel: () => set((s) => ({ leftPanelCollapsed: !s.leftPanelCollapsed })),
  toggleRightPanel: () => set((s) => ({ rightPanelCollapsed: !s.rightPanelCollapsed })),

  setEditorMode: (editorMode) =>
    set({
      editorMode,
      boxSelectActive: false,
      statusMessage:
        editorMode === 'edit'
          ? 'Edit Mode: visible-only Vertex/Edge/Face picking • Box Select [B] • Loop [Alt+Click]'
          : editorMode === 'paint'
            ? '3D Paint Mode: drag LMB on mesh to paint on selected face'
            : 'Object Mode: Move [G], Rotate [R], Scale [S] • Isolate [/] • Join [Ctrl+J]',
    }),

  setEditSubMode: (editSubMode) =>
    set({
      editSubMode,
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Edit Sub-mode: ${editSubMode.toUpperCase()}`,
    }),

  setTransformMode: (transformMode) => set({ transformMode }),
  setTransformSpace: (transformSpace) =>
    set({ transformSpace, statusMessage: `Transform Space: ${transformSpace.toUpperCase()}` }),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleAxes: () => set((s) => ({ showAxes: !s.showAxes })),
  toggleShowJoints: () => set((s) => ({ showJoints: !s.showJoints })),
  toggleRigTestMode: () =>
    set((s) => ({
      rigTestMode: !s.rigTestMode,
      rigPlaying: !s.rigTestMode ? s.rigPlaying : false,
      statusMessage: !s.rigTestMode
        ? 'Rig Test Mode ON: test doors, hood, trunk, steering, wheels & levers live'
        : 'Rig Test Mode OFF',
    })),
  toggleRigPlaying: () => set((s) => ({ rigPlaying: !s.rigPlaying, rigTestMode: true })),
  resetAllJoints: () =>
    set((s) => ({
      rigPlaying: false,
      objects: s.objects.map((o) => ({
        ...o,
        joint: { ...o.joint, currentValue: 0, steerAngle: 0 },
      })),
      statusMessage: 'Reset all joints & hinges to rest pose',
    })),
  setStatusMessage: (statusMessage) => set({ statusMessage }),

  setSelectedVertexKeys: (selectedVertexKeys) => set({ selectedVertexKeys }),
  setSelectedEdgeKeys: (selectedEdgeKeys) => set({ selectedEdgeKeys }),
  setSelectedFaceIndices: (selectedFaceIndices) => set({ selectedFaceIndices }),
  clearSubSelection: () =>
    set({ selectedVertexKeys: [], selectedEdgeKeys: [], selectedFaceIndices: [] }),
  setSelectCoplanarFaces: (selectCoplanarFaces) => set({ selectCoplanarFaces }),
  setBoxSelectActive: (boxSelectActive) =>
    set({
      boxSelectActive,
      statusMessage: boxSelectActive
        ? 'Box Select [B]: drag a marquee rectangle to select visible elements'
        : 'Box Select off',
    }),

  setGridSnapEnabled: (gridSnapEnabled) =>
    set({ gridSnapEnabled, statusMessage: `Grid Snap ${gridSnapEnabled ? 'ON' : 'OFF'}` }),
  setGridSnapStep: (gridSnapStep) => set({ gridSnapStep }),
  setAngleSnapDegrees: (angleSnapDegrees) => set({ angleSnapDegrees }),
  setVertexSnapEnabled: (vertexSnapEnabled) =>
    set({ vertexSnapEnabled, statusMessage: `Vertex Snap ${vertexSnapEnabled ? 'ON' : 'OFF'}` }),

  setPaintColor: (paintColor) => set({ paintColor }),
  setPaintSize: (paintSize) => set({ paintSize }),
  setPaintOpacity: (paintOpacity) => set({ paintOpacity }),
  setPaintOnlySelectedFace: (paintOnlySelectedFace) => set({ paintOnlySelectedFace }),

  setLightingPreset: (lightingPreset) => {
    const defaults: Record<LightingPresetId, { key: number; amb: number; angle: number }> = {
      studio: { key: 1.35, amb: 0.75, angle: 45 },
      daylight: { key: 1.8, amb: 1.0, angle: 30 },
      sunset: { key: 1.65, amb: 0.65, angle: 120 },
      cyber: { key: 1.4, amb: 0.45, angle: 210 },
      noir: { key: 2.1, amb: 0.2, angle: 315 },
      flat: { key: 0.25, amb: 2.0, angle: 0 },
    };
    const d = defaults[lightingPreset];
    set({
      lightingPreset,
      lightIntensity: d.key,
      ambientIntensity: d.amb,
      lightAngle: d.angle,
      statusMessage: `Lighting preset: ${lightingPreset}`,
    });
  },
  setLightIntensity: (lightIntensity) => set({ lightIntensity }),
  setAmbientIntensity: (ambientIntensity) => set({ ambientIntensity }),
  setLightAngle: (lightAngle) => set({ lightAngle }),
  setShadowsEnabled: (shadowsEnabled) => set({ shadowsEnabled }),

  pushUndoSnapshot: (label = 'Edit') =>
    set((s) => ({
      undoStack: [...s.undoStack.slice(-29), cloneHistoryEntry(label, s)],
      redoStack: [],
    })),

  undo: () =>
    set((s) => {
      if (s.undoStack.length === 0) return s;
      const previous = s.undoStack[s.undoStack.length - 1];
      return {
        objects: previous.objects,
        textures: previous.textures,
        shaders: previous.shaders,
        undoStack: s.undoStack.slice(0, -1),
        redoStack: [...s.redoStack.slice(-29), cloneHistoryEntry(previous.label, s)],
        selectedVertexKeys: [],
        selectedEdgeKeys: [],
        selectedFaceIndices: [],
        statusMessage: `Undo: ${previous.label}`,
      };
    }),

  redo: () =>
    set((s) => {
      if (s.redoStack.length === 0) return s;
      const next = s.redoStack[s.redoStack.length - 1];
      return {
        objects: next.objects,
        textures: next.textures,
        shaders: next.shaders,
        redoStack: s.redoStack.slice(0, -1),
        undoStack: [...s.undoStack.slice(-29), cloneHistoryEntry(next.label, s)],
        selectedVertexKeys: [],
        selectedEdgeKeys: [],
        selectedFaceIndices: [],
        statusMessage: `Redo: ${next.label}`,
      };
    }),

  selectObject: (id, additive = false) =>
    set((s) => {
      if (!id) {
        return {
          selectedObjectId: null,
          selectedObjectIds: [],
          selectedVertexKeys: [],
          selectedEdgeKeys: [],
          selectedFaceIndices: [],
        };
      }
      if (additive) {
        const exists = s.selectedObjectIds.includes(id);
        const nextIds = exists
          ? s.selectedObjectIds.filter((x) => x !== id)
          : [...s.selectedObjectIds, id];
        const nextActive = nextIds.includes(id) ? id : (nextIds[nextIds.length - 1] ?? null);
        return {
          selectedObjectId: nextActive,
          selectedObjectIds: nextIds,
          selectedVertexKeys: [],
          selectedEdgeKeys: [],
          selectedFaceIndices: [],
        };
      }
      return {
        selectedObjectId: id,
        selectedObjectIds: [id],
        selectedVertexKeys: [],
        selectedEdgeKeys: [],
        selectedFaceIndices: [],
      };
    }),

  toggleIsolateObject: (id) =>
    set((s) => {
      const target = id !== undefined ? id : s.selectedObjectId;
      if (!target || s.isolatedObjectId === target) {
        return { isolatedObjectId: null, statusMessage: 'Exited Isolate Mode (showing all objects)' };
      }
      const obj = s.objects.find((o) => o.id === target);
      return {
        isolatedObjectId: target,
        selectedObjectId: target,
        selectedObjectIds: [target],
        statusMessage: `Isolated "${obj?.name ?? target}" — press [/] to exit`,
      };
    }),

  addObject: (primitive) => {
    get().pushUndoSnapshot(`Add ${primitive}`);
    const id = nextId('obj');
    const count = get().objects.length + 1;
    const label = primitive.charAt(0).toUpperCase() + primitive.slice(1);
    const defaultSegs = primitive === 'box' || primitive === 'plane' ? 1 : 2;
    const newObj: SceneObject = {
      id,
      name: `${label}_${count}`,
      primitive,
      segments: defaultSegs,
      customMesh: createEditableMeshFromPrimitive(primitive, defaultSegs),
      modifiers: [],
      visible: true,
      position: { x: (Math.random() - 0.5) * 2.5, y: 1, z: (Math.random() - 0.5) * 2.5 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      material: {
        color: '#8aa4ff',
        roughness: 0.45,
        metalness: 0.15,
        emissive: '#000000',
        emissiveIntensity: 0,
        opacity: 1,
        wireframe: false,
        flatShading: false,
        textureId: null,
        shaderId: null,
      },
      collider: {
        type: primitive === 'sphere' ? 'sphere' : 'box',
        bodyType: 'dynamic',
      },
      joint: { ...DEFAULT_JOINT },
    };
    set((s) => ({
      objects: [...s.objects, newObj],
      selectedObjectId: id,
      selectedObjectIds: [id],
      isolatedObjectId: null,
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Added ${newObj.name}`,
    }));
  },

  importMeshes: (entries, sourceName) => {
    if (entries.length === 0) return;
    get().pushUndoSnapshot(`Import ${sourceName}`);
    const created: SceneObject[] = entries.map((entry) => ({
      id: nextId('obj'),
      name: entry.name,
      primitive: 'box',
      segments: 1,
      customMesh: entry.mesh,
      modifiers: [],
      visible: true,
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      material: {
        color: entry.color,
        roughness: entry.roughness,
        metalness: entry.metalness,
        emissive: '#000000',
        emissiveIntensity: 0,
        opacity: 1,
        wireframe: false,
        flatShading: false,
        textureId: null,
        shaderId: null,
      },
      collider: { type: 'box', bodyType: 'dynamic' },
      joint: { ...DEFAULT_JOINT },
    }));

    const totalTris = entries.reduce((acc, e) => acc + Math.floor(e.mesh.positions.length / 9), 0);
    set((s) => ({
      objects: [...s.objects, ...created],
      selectedObjectId: created[0].id,
      selectedObjectIds: created.map((c) => c.id),
      isolatedObjectId: null,
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Imported "${sourceName}" (${created.length} mesh(es), ${totalTris} tris)`,
    }));
  },

  duplicateObject: (id) => {
    const src = get().objects.find((o) => o.id === id);
    if (!src) return;
    get().pushUndoSnapshot(`Duplicate ${src.name}`);
    const copyId = nextId('obj');
    const copy: SceneObject = {
      ...src,
      id: copyId,
      name: `${src.name}_Copy`,
      position: { x: src.position.x + 1.2, y: src.position.y, z: src.position.z },
      rotation: { ...src.rotation },
      scale: { ...src.scale },
      material: { ...src.material },
      collider: { ...src.collider },
      joint: { ...DEFAULT_JOINT },
      modifiers: src.modifiers.map((m) => ({ ...m, id: nextId('mod') })),
      customMesh: src.customMesh
        ? { positions: [...src.customMesh.positions], uvs: [...src.customMesh.uvs] }
        : null,
    };
    set((s) => ({
      objects: [...s.objects, copy],
      selectedObjectId: copyId,
      selectedObjectIds: [copyId],
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Duplicated ${src.name}`,
    }));
  },

  removeObject: (id) => {
    get().pushUndoSnapshot('Delete object');
    set((s) => {
      const next = s.objects.filter((o) => o.id !== id);
      const selectedObjectId =
        s.selectedObjectId === id ? (next[0]?.id ?? null) : s.selectedObjectId;
      return {
        objects: next,
        selectedObjectId,
        selectedObjectIds: selectedObjectId ? [selectedObjectId] : [],
        isolatedObjectId: s.isolatedObjectId === id ? null : s.isolatedObjectId,
        selectedVertexKeys: [],
        selectedEdgeKeys: [],
        selectedFaceIndices: [],
        statusMessage: 'Object removed',
      };
    });
  },

  // --- Join / Weld multiple objects into one single editable mesh ---
  joinObjects: (ids, useBooleanUnion = false) => {
    const st = get();
    const uniqueIds = Array.from(new Set(ids)).filter((id) => st.objects.some((o) => o.id === id));
    if (uniqueIds.length < 2) {
      set({ statusMessage: 'Select at least 2 objects (Ctrl+Click in Outliner) to join' });
      return;
    }

    const hostId = uniqueIds.includes(st.selectedObjectId ?? '')
      ? (st.selectedObjectId as string)
      : uniqueIds[0];
    const host = st.objects.find((o) => o.id === hostId)!;
    const others = uniqueIds
      .filter((id) => id !== hostId)
      .map((id) => st.objects.find((o) => o.id === id)!)
      .filter(Boolean);

    get().pushUndoSnapshot(useBooleanUnion ? 'Boolean Union Weld' : 'Join objects');

    const hostInv = objectWorldMatrix(host).invert();
    let mergedMesh = evaluateModifierStack(host, st.objects);

    if (useBooleanUnion) {
      for (const other of others) {
        const otherMesh = evaluateModifierStack(other, st.objects);
        const rel = hostInv.clone().multiply(objectWorldMatrix(other));
        mergedMesh = evaluateBooleanCSG(mergedMesh, otherMesh, 'union', rel);
      }
    } else {
      const parts: Array<{ mesh: EditableMeshData; relativeMatrix?: THREE.Matrix4 }> = [
        { mesh: mergedMesh },
      ];
      for (const other of others) {
        parts.push({
          mesh: evaluateModifierStack(other, st.objects),
          relativeMatrix: hostInv.clone().multiply(objectWorldMatrix(other)),
        });
      }
      mergedMesh = joinEditableMeshes(parts);
    }

    const removeSet = new Set(others.map((o) => o.id));
    set((s) => ({
      objects: s.objects
        .filter((o) => !removeSet.has(o.id))
        .map((o) => (o.id === hostId ? { ...o, customMesh: mergedMesh, modifiers: [] } : o)),
      selectedObjectId: hostId,
      selectedObjectIds: [hostId],
      isolatedObjectId: null,
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `${useBooleanUnion ? 'Welded (CSG Union)' : 'Joined'} ${uniqueIds.length} objects into "${host.name}" (${Math.floor(mergedMesh.positions.length / 9)} tris)`,
    }));
  },

  separateSelectedObject: () => {
    const st = get();
    const host = st.objects.find((o) => o.id === st.selectedObjectId);
    if (!host) return;
    const evaluated = evaluateModifierStack(host, st.objects);
    const parts = separateLooseParts(evaluated);
    if (parts.length <= 1) {
      set({ statusMessage: `"${host.name}" is already a single connected mesh` });
      return;
    }

    get().pushUndoSnapshot(`Separate ${host.name}`);
    const newObjs: SceneObject[] = parts.map((mesh, idx) => ({
      ...host,
      id: idx === 0 ? host.id : nextId('obj'),
      name: `${host.name}_Part${idx + 1}`,
      customMesh: mesh,
      modifiers: [],
      position: { ...host.position },
      rotation: { ...host.rotation },
      scale: { ...host.scale },
      material: { ...host.material },
      collider: { ...host.collider },
    }));

    set((s) => ({
      objects: s.objects.flatMap((o) => (o.id === host.id ? newObjs : [o])),
      selectedObjectId: newObjs[0].id,
      selectedObjectIds: newObjs.map((o) => o.id),
      isolatedObjectId: null,
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Separated "${host.name}" into ${newObjs.length} objects`,
    }));
  },

  updateObject: (id, patch) =>
    set((s) => ({
      objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    })),

  updateObjectMesh: (id, mesh, opts) => {
    if (!opts?.skipHistory) {
      get().pushUndoSnapshot(opts?.historyLabel ?? 'Mesh edit');
    }
    set((s) => ({
      objects: s.objects.map((o) => (o.id === id ? { ...o, customMesh: mesh } : o)),
      selectedVertexKeys: opts?.vertexKeys ?? s.selectedVertexKeys,
      selectedEdgeKeys: opts?.edgeKeys ?? s.selectedEdgeKeys,
      selectedFaceIndices: opts?.faceIndices ?? s.selectedFaceIndices,
      statusMessage: opts?.message ?? s.statusMessage,
    }));
  },

  setObjectSegments: (id, segments) => {
    const target = get().objects.find((o) => o.id === id);
    if (!target) return;
    get().pushUndoSnapshot('Change segments');
    const clamped = Math.max(1, Math.min(16, Math.round(segments)));
    const rebuilt = createEditableMeshFromPrimitive(target.primitive, clamped);
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === id ? { ...o, segments: clamped, customMesh: rebuilt } : o
      ),
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Rebuilt ${target.name} (segments: ${clamped}, ${Math.floor(rebuilt.positions.length / 9)} tris)`,
    }));
  },

  updateObjectMaterial: (id, patch) =>
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === id ? { ...o, material: { ...o.material, ...patch } } : o
      ),
    })),

  updateObjectCollider: (id, patch) =>
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === id ? { ...o, collider: { ...o.collider, ...patch } } : o
      ),
    })),

  updateObjectJoint: (id, patch) =>
    set((s) => {
      if (
        patch.parentId !== undefined &&
        wouldCreateJointCycle(s.objects, id, patch.parentId)
      ) {
        return { statusMessage: 'Cannot create circular parent-child joint loop' };
      }
      return {
        objects: s.objects.map((o) =>
          o.id === id
            ? {
                ...o,
                joint: {
                  ...(o.joint ?? DEFAULT_JOINT),
                  ...patch,
                  anchor: patch.anchor ? { ...patch.anchor } : { ...(o.joint?.anchor ?? DEFAULT_JOINT.anchor) },
                  axis: patch.axis ? { ...patch.axis } : { ...(o.joint?.axis ?? DEFAULT_JOINT.axis) },
                  steerAxis: patch.steerAxis
                    ? { ...patch.steerAxis }
                    : { ...(o.joint?.steerAxis ?? { x: 0, y: 1, z: 0 }) },
                },
              }
            : o
        ),
      };
    }),

  weldObjectsToActive: (ids) => {
    const st = get();
    const unique = Array.from(new Set(ids)).filter((x) => st.objects.some((o) => o.id === x));
    if (unique.length < 2) {
      set({ statusMessage: 'Select 2+ objects (Ctrl+Click) to weld children to the active parent' });
      return;
    }
    const parentId = unique.includes(st.selectedObjectId ?? '')
      ? (st.selectedObjectId as string)
      : unique[0];
    const parentObj = st.objects.find((o) => o.id === parentId)!;
    const childIds = unique.filter((x) => x !== parentId);

    get().pushUndoSnapshot(`Weld to ${parentObj.name}`);
    set((s) => ({
      objects: s.objects.map((o) => {
        if (!childIds.includes(o.id)) return o;
        if (wouldCreateJointCycle(s.objects, o.id, parentId)) return o;
        return {
          ...o,
          joint: {
            ...(o.joint ?? DEFAULT_JOINT),
            type: 'weld',
            parentId,
          },
        };
      }),
      statusMessage: `Welded ${childIds.length} part(s) rigidly to "${parentObj.name}"`,
    }));
  },

  // --- Custom Primitives Library ---
  saveObjectAsPrimitive: (objectId, customName) => {
    const st = get();
    const obj = st.objects.find((o) => o.id === objectId);
    if (!obj) return null;
    const baked = evaluateModifierStack(obj, st.objects);
    const asset: CustomPrimitiveAsset = {
      id: nextId('prim'),
      name: customName?.trim() || obj.name,
      createdAt: new Date().toISOString(),
      mesh: { positions: [...baked.positions], uvs: [...baked.uvs] },
      material: { ...obj.material },
      collider: { ...obj.collider },
      scale: { ...obj.scale },
    };
    const nextList = [...st.customPrimitives, asset];
    persistPrimitives(nextList);
    set({
      customPrimitives: nextList,
      statusMessage: `Saved "${asset.name}" to Custom Primitives library`,
    });
    return asset;
  },

  loadCustomPrimitive: (asset) => {
    const st = get();
    const normalized: CustomPrimitiveAsset = {
      ...asset,
      id: nextId('prim'),
    };
    const nextList = [...st.customPrimitives, normalized];
    persistPrimitives(nextList);
    set({
      customPrimitives: nextList,
      statusMessage: `Loaded custom primitive "${normalized.name}"`,
    });
  },

  unloadCustomPrimitive: (primitiveId) => {
    const nextList = get().customPrimitives.filter((p) => p.id !== primitiveId);
    persistPrimitives(nextList);
    set({
      customPrimitives: nextList,
      statusMessage: 'Unloaded custom primitive from library',
    });
  },

  spawnCustomPrimitive: (primitiveId) => {
    const asset = get().customPrimitives.find((p) => p.id === primitiveId);
    if (!asset) return;
    get().pushUndoSnapshot(`Spawn ${asset.name}`);
    const id = nextId('obj');
    const newObj: SceneObject = {
      id,
      name: asset.name,
      primitive: 'box',
      segments: 1,
      customMesh: { positions: [...asset.mesh.positions], uvs: [...asset.mesh.uvs] },
      modifiers: [],
      visible: true,
      position: { x: 0, y: 1, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { ...asset.scale },
      material: { ...asset.material },
      collider: { ...asset.collider },
      joint: { ...DEFAULT_JOINT },
    };
    set((s) => ({
      objects: [...s.objects, newObj],
      selectedObjectId: id,
      selectedObjectIds: [id],
      isolatedObjectId: null,
      statusMessage: `Spawned custom primitive "${asset.name}"`,
    }));
  },

  spawnBuiltinModel: (modelId, replaceScene = false) => {
    if (modelId !== 'lumina-gt-coupe') return;
    get().pushUndoSnapshot(replaceScene ? 'Load Lumina GT Coupe' : 'Spawn Lumina GT Coupe');
    const carObjects = buildLuminaGTCoupeObjects(nextId);
    const rootId = carObjects[0]?.id ?? null;
    const totalTris = carObjects.reduce(
      (sum, o) => sum + (o.customMesh ? Math.floor(o.customMesh.positions.length / 9) : 0),
      0
    );

    if (replaceScene) {
      set({
        projectName: 'Lumina_GT_Coupe',
        showMainMenu: false,
        activeTab: 'modeler',
        editorMode: 'object',
        objects: carObjects,
        selectedObjectId: rootId,
        selectedObjectIds: rootId ? [rootId] : [],
        isolatedObjectId: null,
        selectedVertexKeys: [],
        selectedEdgeKeys: [],
        selectedFaceIndices: [],
        statusMessage: `Loaded Standard Library model "Lumina GT Coupe" (${carObjects.length} parts, ${totalTris.toLocaleString()} tris, 42 joints)`,
      });
    } else {
      set((s) => ({
        showMainMenu: false,
        activeTab: 'modeler',
        editorMode: 'object',
        objects: [...s.objects, ...carObjects],
        selectedObjectId: rootId,
        selectedObjectIds: rootId ? [rootId] : [],
        isolatedObjectId: null,
        statusMessage: `Spawned "Lumina GT Coupe" (${carObjects.length} parts, 42 rigged joints) from Standard Library`,
      }));
    }
  },

  serializeProject: () => {
    const st = get();
    return JSON.stringify(
      {
        format: 'lubench-project',
        version: '0.2.1',
        projectName: st.projectName,
        objects: st.objects,
        textures: st.textures,
        shaders: st.shaders,
        customPrimitives: st.customPrimitives,
      },
      null,
      2
    );
  },

  loadProjectJson: (jsonText) => {
    const parsed = JSON.parse(jsonText);
    if (!Array.isArray(parsed.objects)) {
      throw new Error('Invalid .lubench.json file (missing objects array)');
    }
    get().pushUndoSnapshot('Load project');
    const loadedObjects: SceneObject[] = parsed.objects.map((o: SceneObject) => ({
      ...o,
      modifiers: Array.isArray(o.modifiers) ? o.modifiers : [],
      joint: o.joint ? { ...DEFAULT_JOINT, ...o.joint } : { ...DEFAULT_JOINT },
    }));
    const loadedTextures: TextureAsset[] = Array.isArray(parsed.textures)
      ? parsed.textures
      : get().textures;
    const loadedShaders: ShaderAsset[] = Array.isArray(parsed.shaders)
      ? parsed.shaders
      : get().shaders;
    set({
      projectName: typeof parsed.projectName === 'string' ? parsed.projectName : 'LoadedProject',
      objects: loadedObjects,
      textures: loadedTextures,
      shaders: loadedShaders,
      selectedObjectId: loadedObjects[0]?.id ?? null,
      selectedObjectIds: loadedObjects[0] ? [loadedObjects[0].id] : [],
      isolatedObjectId: null,
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Loaded project "${parsed.projectName ?? 'Project'}" (${loadedObjects.length} objects)`,
    });
  },

  // --- Non-destructive Modifier Stack ---
  addModifier: (objectId, type) => {
    const st = get();
    const otherObj = st.objects.find((o) => o.id !== objectId);
    let mod: MeshModifier;
    const id = nextId('mod');

    switch (type) {
      case 'mirror':
        mod = { id, type: 'mirror', enabled: true, axis: 'x', offset: 0 };
        break;
      case 'array':
        mod = { id, type: 'array', enabled: true, count: 3, offsetX: 1.5, offsetY: 0, offsetZ: 0, rotateY: 0 };
        break;
      case 'subsurf':
        mod = { id, type: 'subsurf', enabled: true, levels: 1, smoothFactor: 0.75 };
        break;
      case 'decimate':
        mod = { id, type: 'decimate', enabled: true, cellSize: 0.2 };
        break;
      case 'boolean':
        mod = {
          id,
          type: 'boolean',
          enabled: true,
          operation: 'subtract',
          targetObjectId: otherObj?.id ?? '',
        };
        break;
    }

    get().pushUndoSnapshot(`Add ${type} modifier`);
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === objectId ? { ...o, modifiers: [...o.modifiers, mod] } : o
      ),
      statusMessage: `Added ${type.toUpperCase()} modifier`,
    }));
  },

  updateModifier: (objectId, modId, patch) =>
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === objectId
          ? {
              ...o,
              modifiers: o.modifiers.map((m) =>
                m.id === modId ? ({ ...m, ...patch } as MeshModifier) : m
              ),
            }
          : o
      ),
    })),

  removeModifier: (objectId, modId) => {
    get().pushUndoSnapshot('Remove modifier');
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === objectId ? { ...o, modifiers: o.modifiers.filter((m) => m.id !== modId) } : o
      ),
      statusMessage: 'Modifier removed',
    }));
  },

  moveModifier: (objectId, modId, dir) =>
    set((s) => ({
      objects: s.objects.map((o) => {
        if (o.id !== objectId) return o;
        const idx = o.modifiers.findIndex((m) => m.id === modId);
        const target = idx + dir;
        if (idx < 0 || target < 0 || target >= o.modifiers.length) return o;
        const copy = [...o.modifiers];
        const [item] = copy.splice(idx, 1);
        copy.splice(target, 0, item);
        return { ...o, modifiers: copy };
      }),
    })),

  applyModifier: (objectId, modId) => {
    const st = get();
    const obj = st.objects.find((o) => o.id === objectId);
    if (!obj) return;
    const modIndex = obj.modifiers.findIndex((m) => m.id === modId);
    if (modIndex === -1) return;

    get().pushUndoSnapshot(`Apply ${obj.modifiers[modIndex].type} modifier`);
    const partialHost: SceneObject = {
      ...obj,
      modifiers: obj.modifiers.slice(0, modIndex + 1),
    };
    const baked = evaluateModifierStack(partialHost, st.objects);
    const remaining = obj.modifiers.slice(modIndex + 1);

    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === objectId ? { ...o, customMesh: baked, modifiers: remaining } : o
      ),
      selectedVertexKeys: [],
      selectedEdgeKeys: [],
      selectedFaceIndices: [],
      statusMessage: `Applied modifier → ${Math.floor(baked.positions.length / 9)} tris`,
    }));
  },

  selectTexture: (activeTextureId) => set({ activeTextureId }),

  addTexture: () => {
    get().pushUndoSnapshot('Add texture');
    const id = nextId('tex');
    const idx = get().textures.length + 1;
    const maps = generateTextureMaps({
      pattern: 'bricks',
      size: 256,
      colorA: '#8b4533',
      colorB: '#3b3532',
      scale: 5,
      seed: idx * 17,
      normalStrength: 2.5,
    });
    const tex: TextureAsset = {
      id,
      name: `Texture_${idx}`,
      pattern: 'bricks',
      size: 256,
      colorA: '#8b4533',
      colorB: '#3b3532',
      scale: 5,
      seed: idx * 17,
      normalStrength: 2.5,
      ...maps,
    };
    set((s) => ({
      textures: [...s.textures, tex],
      activeTextureId: id,
      statusMessage: `Created ${tex.name}`,
    }));
  },

  createTextureFromMaps: (name, size, maps, applyToObjectId = null) => {
    get().pushUndoSnapshot(`Create PBR texture "${name}"`);
    const id = nextId('tex');
    const tex: TextureAsset = {
      id,
      name,
      pattern: 'noise',
      size,
      colorA: '#ffffff',
      colorB: '#808080',
      scale: 4,
      seed: 1,
      normalStrength: 2.5,
      albedoDataUrl: maps.albedoDataUrl ?? '',
      normalDataUrl: maps.normalDataUrl ?? '',
      roughnessDataUrl: maps.roughnessDataUrl ?? '',
      metalnessDataUrl: maps.metalnessDataUrl,
      aoDataUrl: maps.aoDataUrl,
      heightDataUrl: maps.heightDataUrl,
      emissiveDataUrl: maps.emissiveDataUrl,
      curvatureDataUrl: maps.curvatureDataUrl,
      worldNormalDataUrl: maps.worldNormalDataUrl,
    };
    set((s) => ({
      textures: [...s.textures, tex],
      activeTextureId: id,
      objects: applyToObjectId
        ? s.objects.map((o) =>
            o.id === applyToObjectId
              ? {
                  ...o,
                  material: {
                    ...o.material,
                    textureId: id,
                    shaderId: null,
                    color: '#ffffff',
                    ...(maps.emissiveDataUrl
                      ? { emissive: '#ffffff', emissiveIntensity: Math.max(o.material.emissiveIntensity, 0.9) }
                      : {}),
                  },
                }
              : o
          )
        : s.objects,
      statusMessage: applyToObjectId
        ? `Baked "${name}" (${size}×${size}) & applied to object`
        : `Created PBR texture "${name}" (${size}×${size})`,
    }));
    return tex;
  },

  updateObjectUVs: (id, uvs, label = 'Update UVs') => {
    const obj = get().objects.find((o) => o.id === id);
    if (!obj) return;
    get().pushUndoSnapshot(label);
    const baseMesh = obj.customMesh
      ? { positions: [...obj.customMesh.positions], uvs: [...uvs] }
      : {
          positions: createEditableMeshFromPrimitive(obj.primitive, obj.segments).positions,
          uvs: [...uvs],
        };
    set((s) => ({
      objects: s.objects.map((o) => (o.id === id ? { ...o, customMesh: baseMesh } : o)),
      statusMessage: `${label} on "${obj.name}"`,
    }));
  },

  ensurePaintTextureForObject: (objectId) => {
    const obj = get().objects.find((o) => o.id === objectId);
    if (!obj) return null;
    if (obj.material.textureId) {
      const existing = get().textures.find((t) => t.id === obj.material.textureId);
      if (existing) {
        if (obj.material.shaderId) {
          get().updateObjectMaterial(objectId, { shaderId: null });
        }
        return existing;
      }
    }
    get().pushUndoSnapshot('Create paint canvas');
    const id = nextId('tex');
    const maps = createSolidTextureDataUrl(obj.material.color, 512);
    const tex: TextureAsset = {
      id,
      name: `${obj.name}_Paint`,
      pattern: 'gradient',
      size: 512,
      colorA: obj.material.color,
      colorB: obj.material.color,
      scale: 1,
      seed: 1,
      normalStrength: 2.0,
      ...maps,
    };
    set((s) => ({
      textures: [...s.textures, tex],
      activeTextureId: id,
      objects: s.objects.map((o) =>
        o.id === objectId
          ? { ...o, material: { ...o.material, textureId: id, shaderId: null, color: '#ffffff' } }
          : o
      ),
      statusMessage: `Created paint canvas "${tex.name}" (512×512) for ${obj.name}`,
    }));
    return tex;
  },

  updateTexture: (id, patch, recordHistory = false) => {
    if (recordHistory) get().pushUndoSnapshot('Edit texture');
    set((s) => ({
      textures: s.textures.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  },

  applyTextureToSelected: (textureId) => {
    const targetId = get().selectedObjectId;
    if (!targetId) {
      set({ statusMessage: 'Select a 3D object in Modeler first' });
      return;
    }
    get().pushUndoSnapshot('Apply texture');
    const tex = get().textures.find((t) => t.id === textureId);
    get().updateObjectMaterial(targetId, { textureId, shaderId: null });
    set({
      statusMessage: `Applied texture "${tex?.name ?? textureId}" to selected object`,
    });
  },

  selectShader: (activeShaderId) => set({ activeShaderId }),

  addShaderFromPreset: (presetIndex) => {
    get().pushUndoSnapshot('Add shader');
    const preset = SHADER_PRESETS[presetIndex] ?? SHADER_PRESETS[0];
    const id = nextId('shd');
    const shader: ShaderAsset = {
      id,
      name: `${preset.name}_${get().shaders.length + 1}`,
      vertexShader: preset.vertexShader,
      fragmentShader: preset.fragmentShader,
      uniforms: { ...preset.uniforms },
    };
    set((s) => ({
      shaders: [...s.shaders, shader],
      activeShaderId: id,
      statusMessage: `Created shader ${shader.name}`,
    }));
  },

  updateShader: (id, patch) =>
    set((s) => ({
      shaders: s.shaders.map((sh) => (sh.id === id ? { ...sh, ...patch } : sh)),
    })),

  updateShaderUniforms: (id, patch) =>
    set((s) => ({
      shaders: s.shaders.map((sh) =>
        sh.id === id ? { ...sh, uniforms: { ...sh.uniforms, ...patch } } : sh
      ),
    })),

  applyShaderToSelected: (shaderId) => {
    const targetId = get().selectedObjectId;
    if (!targetId) {
      set({ statusMessage: 'Select a 3D object in Modeler first' });
      return;
    }
    get().pushUndoSnapshot('Apply shader');
    const sh = get().shaders.find((s) => s.id === shaderId);
    get().updateObjectMaterial(targetId, { shaderId });
    set({
      statusMessage: `Applied shader "${sh?.name ?? shaderId}" to selected object`,
    });
  },
}));
