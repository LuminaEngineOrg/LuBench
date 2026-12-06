import { create } from 'zustand';
import { SHADER_PRESETS } from '../utils/shaderPresets';
import {
  deriveNormalAndRoughnessFromCanvas,
  generateTextureMaps,
  type TexturePattern,
} from '../utils/proceduralTextures';
import {
  createEditableMeshFromPrimitive,
  type EditableMeshData,
} from '../utils/meshEditor';

export type StudioTab = 'modeler' | 'textures' | 'shaders' | 'assets';
export type StudioTheme = 'dark' | 'light';
export type EditorMode = 'object' | 'edit' | 'paint';
export type PrimitiveType = 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'plane' | 'icosahedron';
export type TransformMode = 'translate' | 'rotate' | 'scale';
export type ColliderType = 'none' | 'box' | 'sphere';
export type LightingPresetId = 'studio' | 'daylight' | 'sunset' | 'cyber' | 'noir' | 'flat';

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
  visible: boolean;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: Vec3Tuple;
  material: ObjectMaterial;
  collider: ObjectCollider;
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

interface StudioState {
  activeTab: StudioTab;
  theme: StudioTheme;
  projectName: string;

  // Panel sizing & collapsing
  leftPanelWidth: number;
  rightPanelWidth: number;
  leftPanelCollapsed: boolean;
  rightPanelCollapsed: boolean;

  // Scene & editor modes
  objects: SceneObject[];
  undoStack: SceneObject[][];
  redoStack: SceneObject[][];
  selectedObjectId: string | null;
  editorMode: EditorMode;
  transformMode: TransformMode;
  showGrid: boolean;
  showAxes: boolean;
  statusMessage: string;

  // Edit mode selection
  selectedFaceIndices: number[];
  selectCoplanarFaces: boolean;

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
  textures: TextureAsset[];
  activeTextureId: string;
  shaders: ShaderAsset[];
  activeShaderId: string;

  // Actions
  setActiveTab: (tab: StudioTab) => void;
  setTheme: (theme: StudioTheme) => void;
  toggleTheme: () => void;
  setProjectName: (name: string) => void;

  setLeftPanelWidth: (w: number) => void;
  setRightPanelWidth: (w: number) => void;
  toggleLeftPanel: () => void;
  toggleRightPanel: () => void;

  setEditorMode: (mode: EditorMode) => void;
  setTransformMode: (mode: TransformMode) => void;
  toggleGrid: () => void;
  toggleAxes: () => void;
  setStatusMessage: (msg: string) => void;

  setSelectedFaceIndices: (indices: number[]) => void;
  setSelectCoplanarFaces: (v: boolean) => void;

  setPaintColor: (c: string) => void;
  setPaintSize: (s: number) => void;
  setPaintOpacity: (o: number) => void;
  setPaintOnlySelectedFace: (v: boolean) => void;

  setLightingPreset: (preset: LightingPresetId) => void;
  setLightIntensity: (v: number) => void;
  setAmbientIntensity: (v: number) => void;
  setLightAngle: (v: number) => void;
  setShadowsEnabled: (v: boolean) => void;

  pushUndoSnapshot: () => void;
  undo: () => void;
  redo: () => void;

  selectObject: (id: string | null) => void;
  addObject: (primitive: PrimitiveType) => void;
  duplicateObject: (id: string) => void;
  removeObject: (id: string) => void;
  updateObject: (id: string, patch: Partial<SceneObject>) => void;
  updateObjectMesh: (id: string, mesh: EditableMeshData, newSelection?: number[], message?: string) => void;
  setObjectSegments: (id: string, segments: number) => void;
  updateObjectMaterial: (id: string, patch: Partial<ObjectMaterial>) => void;
  updateObjectCollider: (id: string, patch: Partial<ObjectCollider>) => void;

  selectTexture: (id: string) => void;
  addTexture: () => void;
  ensurePaintTextureForObject: (objectId: string) => TextureAsset | null;
  updateTexture: (id: string, patch: Partial<TextureAsset>) => void;
  applyTextureToSelected: (textureId: string) => void;

  selectShader: (id: string) => void;
  addShaderFromPreset: (presetIndex: number) => void;
  updateShader: (id: string, patch: Partial<ShaderAsset>) => void;
  updateShaderUniforms: (id: string, patch: Partial<ShaderUniformsState>) => void;
  applyShaderToSelected: (shaderId: string) => void;
}

let uidCounter = 10;
const nextId = (prefix: string) => `${prefix}_${++uidCounter}`;

function getInitialTheme(): StudioTheme {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem('lubench_theme');
  return saved === 'light' ? 'light' : 'dark';
}

function applyThemeToDom(theme: StudioTheme) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  if (typeof window !== 'undefined') {
    window.localStorage.setItem('lubench_theme', theme);
  }
}

function cloneObjectsSnapshot(objects: SceneObject[]): SceneObject[] {
  return objects.map((o) => ({
    ...o,
    position: { ...o.position },
    rotation: { ...o.rotation },
    scale: { ...o.scale },
    material: { ...o.material },
    collider: { ...o.collider },
    customMesh: o.customMesh
      ? { positions: [...o.customMesh.positions], uvs: [...o.customMesh.uvs] }
      : null,
  }));
}

function createSolidTextureDataUrl(color: string, size = 512): {
  albedoDataUrl: string;
  normalDataUrl: string;
  roughnessDataUrl: string;
} {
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

const initialTheme = getInitialTheme();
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
  },
  {
    id: 'obj_2',
    name: 'Energy_Orb',
    primitive: 'sphere',
    segments: 3,
    customMesh: createEditableMeshFromPrimitive('sphere', 3),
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
  },
  {
    id: 'obj_3',
    name: 'Pedestal_Floor',
    primitive: 'cylinder',
    segments: 3,
    customMesh: createEditableMeshFromPrimitive('cylinder', 3),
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
  },
];

export const useStudioStore = create<StudioState>((set, get) => ({
  activeTab: 'modeler',
  theme: initialTheme,
  projectName: 'LuminaAsset_01',

  leftPanelWidth: 260,
  rightPanelWidth: 300,
  leftPanelCollapsed: false,
  rightPanelCollapsed: false,

  objects: initialObjects,
  undoStack: [],
  redoStack: [],
  selectedObjectId: 'obj_1',
  editorMode: 'object',
  transformMode: 'translate',
  showGrid: true,
  showAxes: true,
  statusMessage: 'Ready — Object / Edit / Face Paint modes available',

  selectedFaceIndices: [],
  selectCoplanarFaces: true,

  paintColor: '#ff5277',
  paintSize: 16,
  paintOpacity: 1.0,
  paintOnlySelectedFace: true,

  lightingPreset: 'studio',
  lightIntensity: 1.35,
  ambientIntensity: 0.75,
  lightAngle: 45,
  shadowsEnabled: true,

  textures: [initialTexture],
  activeTextureId: initialTexture.id,
  shaders: initialShaders,
  activeShaderId: initialShaders[0].id,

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

  setLeftPanelWidth: (w) => set({ leftPanelWidth: Math.min(480, Math.max(190, w)) }),
  setRightPanelWidth: (w) => set({ rightPanelWidth: Math.min(480, Math.max(210, w)) }),
  toggleLeftPanel: () => set((s) => ({ leftPanelCollapsed: !s.leftPanelCollapsed })),
  toggleRightPanel: () => set((s) => ({ rightPanelCollapsed: !s.rightPanelCollapsed })),

  setEditorMode: (editorMode) =>
    set({
      editorMode,
      statusMessage:
        editorMode === 'edit'
          ? 'Edit Mode: click faces to Extrude, Indent, Inset, Slice, or Punch Hole'
          : editorMode === 'paint'
            ? '3D Paint Mode: click/drag on mesh to paint directly on selected face'
            : 'Object Mode: Move [G], Rotate [R], Scale [S]',
    }),

  setTransformMode: (transformMode) => set({ transformMode }),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleAxes: () => set((s) => ({ showAxes: !s.showAxes })),
  setStatusMessage: (statusMessage) => set({ statusMessage }),

  setSelectedFaceIndices: (selectedFaceIndices) => set({ selectedFaceIndices }),
  setSelectCoplanarFaces: (selectCoplanarFaces) => set({ selectCoplanarFaces }),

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

  pushUndoSnapshot: () =>
    set((s) => ({
      undoStack: [...s.undoStack.slice(-24), cloneObjectsSnapshot(s.objects)],
      redoStack: [],
    })),

  undo: () =>
    set((s) => {
      if (s.undoStack.length === 0) return s;
      const previous = s.undoStack[s.undoStack.length - 1];
      return {
        objects: previous,
        undoStack: s.undoStack.slice(0, -1),
        redoStack: [...s.redoStack.slice(-24), cloneObjectsSnapshot(s.objects)],
        selectedFaceIndices: [],
        statusMessage: 'Undo',
      };
    }),

  redo: () =>
    set((s) => {
      if (s.redoStack.length === 0) return s;
      const next = s.redoStack[s.redoStack.length - 1];
      return {
        objects: next,
        redoStack: s.redoStack.slice(0, -1),
        undoStack: [...s.undoStack.slice(-24), cloneObjectsSnapshot(s.objects)],
        selectedFaceIndices: [],
        statusMessage: 'Redo',
      };
    }),

  selectObject: (selectedObjectId) => set({ selectedObjectId, selectedFaceIndices: [] }),

  addObject: (primitive) => {
    get().pushUndoSnapshot();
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
    };
    set((s) => ({
      objects: [...s.objects, newObj],
      selectedObjectId: id,
      selectedFaceIndices: [],
      statusMessage: `Added ${newObj.name}`,
    }));
  },

  duplicateObject: (id) => {
    const src = get().objects.find((o) => o.id === id);
    if (!src) return;
    get().pushUndoSnapshot();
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
      customMesh: src.customMesh
        ? { positions: [...src.customMesh.positions], uvs: [...src.customMesh.uvs] }
        : null,
    };
    set((s) => ({
      objects: [...s.objects, copy],
      selectedObjectId: copyId,
      selectedFaceIndices: [],
      statusMessage: `Duplicated ${src.name}`,
    }));
  },

  removeObject: (id) => {
    get().pushUndoSnapshot();
    set((s) => {
      const next = s.objects.filter((o) => o.id !== id);
      const selectedObjectId =
        s.selectedObjectId === id ? (next[0]?.id ?? null) : s.selectedObjectId;
      return { objects: next, selectedObjectId, selectedFaceIndices: [], statusMessage: 'Object removed' };
    });
  },

  updateObject: (id, patch) =>
    set((s) => ({
      objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    })),

  updateObjectMesh: (id, mesh, newSelection = [], message) => {
    get().pushUndoSnapshot();
    set((s) => ({
      objects: s.objects.map((o) => (o.id === id ? { ...o, customMesh: mesh } : o)),
      selectedFaceIndices: newSelection,
      statusMessage: message ?? s.statusMessage,
    }));
  },

  setObjectSegments: (id, segments) => {
    const target = get().objects.find((o) => o.id === id);
    if (!target) return;
    get().pushUndoSnapshot();
    const clamped = Math.max(1, Math.min(16, Math.round(segments)));
    const rebuilt = createEditableMeshFromPrimitive(target.primitive, clamped);
    set((s) => ({
      objects: s.objects.map((o) =>
        o.id === id ? { ...o, segments: clamped, customMesh: rebuilt } : o
      ),
      selectedFaceIndices: [],
      statusMessage: `Rebuilt ${target.name} geometry (segments: ${clamped}, ${Math.floor(rebuilt.positions.length / 9)} tris)`,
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

  selectTexture: (activeTextureId) => set({ activeTextureId }),

  addTexture: () => {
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

  updateTexture: (id, patch) =>
    set((s) => ({
      textures: s.textures.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    })),

  applyTextureToSelected: (textureId) => {
    const targetId = get().selectedObjectId;
    if (!targetId) {
      set({ statusMessage: 'Select a 3D object in Modeler first' });
      return;
    }
    const tex = get().textures.find((t) => t.id === textureId);
    get().updateObjectMaterial(targetId, { textureId, shaderId: null });
    set({
      statusMessage: `Applied texture "${tex?.name ?? textureId}" to selected object`,
    });
  },

  selectShader: (activeShaderId) => set({ activeShaderId }),

  addShaderFromPreset: (presetIndex) => {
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
    const sh = get().shaders.find((s) => s.id === shaderId);
    get().updateObjectMaterial(targetId, { shaderId });
    set({
      statusMessage: `Applied shader "${sh?.name ?? shaderId}" to selected object`,
    });
  },
}));
