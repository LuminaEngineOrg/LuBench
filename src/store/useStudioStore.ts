import { create } from 'zustand';
import { SHADER_PRESETS } from '../utils/shaderPresets';
import { generateTextureMaps, type TexturePattern } from '../utils/proceduralTextures';

export type StudioTab = 'modeler' | 'textures' | 'shaders' | 'assets';
export type PrimitiveType = 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'plane' | 'icosahedron';
export type TransformMode = 'translate' | 'rotate' | 'scale';
export type ColliderType = 'none' | 'box' | 'sphere';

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
  visible: boolean;
  position: Vec3Tuple;
  rotation: Vec3Tuple; // degrees in UI, radians in Three.js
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
  projectName: string;
  objects: SceneObject[];
  selectedObjectId: string | null;
  transformMode: TransformMode;
  showGrid: boolean;
  showAxes: boolean;
  statusMessage: string;

  textures: TextureAsset[];
  activeTextureId: string;

  shaders: ShaderAsset[];
  activeShaderId: string;

  setActiveTab: (tab: StudioTab) => void;
  setProjectName: (name: string) => void;
  setTransformMode: (mode: TransformMode) => void;
  toggleGrid: () => void;
  toggleAxes: () => void;
  setStatusMessage: (msg: string) => void;

  selectObject: (id: string | null) => void;
  addObject: (primitive: PrimitiveType) => void;
  duplicateObject: (id: string) => void;
  removeObject: (id: string) => void;
  updateObject: (id: string, patch: Partial<SceneObject>) => void;
  updateObjectMaterial: (id: string, patch: Partial<ObjectMaterial>) => void;
  updateObjectCollider: (id: string, patch: Partial<ObjectCollider>) => void;

  selectTexture: (id: string) => void;
  addTexture: () => void;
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
    visible: true,
    position: { x: 0, y: -0.15, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 4.5, y: 0.3, z: 4.5 },
    material: {
      color: '#2d333f',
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
  projectName: 'LuminaAsset_01',
  objects: initialObjects,
  selectedObjectId: 'obj_1',
  transformMode: 'translate',
  showGrid: true,
  showAxes: true,
  statusMessage: 'Ready — LuminaEngine v1.5+ compatible workspace',

  textures: [initialTexture],
  activeTextureId: initialTexture.id,

  shaders: initialShaders,
  activeShaderId: initialShaders[0].id,

  setActiveTab: (activeTab) => set({ activeTab }),
  setProjectName: (projectName) => set({ projectName }),
  setTransformMode: (transformMode) => set({ transformMode }),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleAxes: () => set((s) => ({ showAxes: !s.showAxes })),
  setStatusMessage: (statusMessage) => set({ statusMessage }),

  selectObject: (selectedObjectId) => set({ selectedObjectId }),

  addObject: (primitive) => {
    const id = nextId('obj');
    const count = get().objects.length + 1;
    const label = primitive.charAt(0).toUpperCase() + primitive.slice(1);
    const newObj: SceneObject = {
      id,
      name: `${label}_${count}`,
      primitive,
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
      statusMessage: `Added ${newObj.name}`,
    }));
  },

  duplicateObject: (id) => {
    const src = get().objects.find((o) => o.id === id);
    if (!src) return;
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
    };
    set((s) => ({
      objects: [...s.objects, copy],
      selectedObjectId: copyId,
      statusMessage: `Duplicated ${src.name}`,
    }));
  },

  removeObject: (id) =>
    set((s) => {
      const next = s.objects.filter((o) => o.id !== id);
      const selectedObjectId =
        s.selectedObjectId === id ? (next[0]?.id ?? null) : s.selectedObjectId;
      return { objects: next, selectedObjectId, statusMessage: 'Object removed' };
    }),

  updateObject: (id, patch) =>
    set((s) => ({
      objects: s.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    })),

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

