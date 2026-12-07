import * as THREE from 'three';
import {
  compileShaderGraph,
  SHADER_GRAPH_PRESETS,
  type ShaderGraphData,
} from './shaderGraph';
import { SHADER_PRESETS } from './shaderPresets';
import { EnvironmentManager } from './environmentManager';
import type { TexturePattern } from './proceduralTextures';

export const MATERIAL_DRAG_MIME = 'application/x-lubench-material';

export type MaterialLibraryCategory =
  | 'Metal'
  | 'Automotive'
  | 'Natural'
  | 'Sci-Fi'
  | 'Shader'
  | 'Custom';

export interface PbrMaterialPayload {
  color: string;
  roughness: number;
  metalness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
  flatShading?: boolean;
  proceduralPattern?: {
    pattern: TexturePattern;
    colorA: string;
    colorB: string;
    scale: number;
    normalStrength: number;
  };
}

export interface ShaderLibraryPayload {
  vertexShader: string;
  fragmentShader: string;
  uniforms: {
    colorA: string;
    colorB: string;
    speed: number;
    intensity: number;
  };
  graph?: ShaderGraphData;
  sourceMode?: 'graph' | 'code';
}

export interface MaterialLibraryItem {
  id: string;
  name: string;
  kind: 'pbr' | 'shader';
  category: MaterialLibraryCategory;
  tags: string[];
  description: string;
  builtin?: boolean;
  pbr?: PbrMaterialPayload;
  shader?: ShaderLibraryPayload;
}

const BUILTIN_PBR_ITEMS: MaterialLibraryItem[] = [
  {
    id: 'lib_pbr_chrome',
    name: 'Polished Chrome',
    kind: 'pbr',
    category: 'Metal',
    tags: ['metal', 'pbr', 'reflective', 'car'],
    description: 'Mirror-finish bare chrome metal with ultra-low roughness',
    builtin: true,
    pbr: {
      color: '#e5ebf2',
      roughness: 0.06,
      metalness: 0.98,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
    },
  },
  {
    id: 'lib_pbr_brushed_steel',
    name: 'Brushed Steel',
    kind: 'pbr',
    category: 'Metal',
    tags: ['metal', 'pbr', 'industrial'],
    description: 'Satin machined steel for mechanical parts & chassis',
    builtin: true,
    pbr: {
      color: '#9aa4b2',
      roughness: 0.3,
      metalness: 0.9,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
    },
  },
  {
    id: 'lib_pbr_gold',
    name: 'Brushed Gold',
    kind: 'pbr',
    category: 'Metal',
    tags: ['metal', 'pbr', 'luxury'],
    description: 'Warm metallic gold with subtle satin micro-roughness',
    builtin: true,
    pbr: {
      color: '#e5b84b',
      roughness: 0.22,
      metalness: 0.96,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
    },
  },
  {
    id: 'lib_pbr_copper',
    name: 'Anodized Copper',
    kind: 'pbr',
    category: 'Metal',
    tags: ['metal', 'pbr', 'scifi'],
    description: 'Rich metallic copper alloy for coils, pipes & trim',
    builtin: true,
    pbr: {
      color: '#cf744c',
      roughness: 0.26,
      metalness: 0.94,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
    },
  },
  {
    id: 'lib_pbr_car_crimson',
    name: 'Crimson Metallic Paint',
    kind: 'pbr',
    category: 'Automotive',
    tags: ['car', 'pbr', 'glossy'],
    description: 'Deep glossy sports-car crimson clearcoat finish',
    builtin: true,
    pbr: {
      color: '#b8142c',
      roughness: 0.14,
      metalness: 0.58,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
    },
  },
  {
    id: 'lib_pbr_matte_stealth',
    name: 'Matte Stealth Graphite',
    kind: 'pbr',
    category: 'Automotive',
    tags: ['car', 'pbr', 'matte', 'scifi'],
    description: 'Low-sheen tactical dark graphite wrap',
    builtin: true,
    pbr: {
      color: '#252a34',
      roughness: 0.62,
      metalness: 0.35,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
    },
  },
  {
    id: 'lib_pbr_glass',
    name: 'Tinted Windshield Glass',
    kind: 'pbr',
    category: 'Automotive',
    tags: ['car', 'glass', 'pbr', 'transparent'],
    description: 'Smooth semi-transparent automotive & architectural glass',
    builtin: true,
    pbr: {
      color: '#88b8d8',
      roughness: 0.06,
      metalness: 0.15,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 0.36,
    },
  },
  {
    id: 'lib_pbr_rubber',
    name: 'Tire Rubber',
    kind: 'pbr',
    category: 'Automotive',
    tags: ['car', 'pbr', 'matte'],
    description: 'High-roughness vulcanized rubber for tires & seals',
    builtin: true,
    pbr: {
      color: '#1b1d22',
      roughness: 0.88,
      metalness: 0.04,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
    },
  },
  {
    id: 'lib_pbr_concrete',
    name: 'Raw Concrete',
    kind: 'pbr',
    category: 'Natural',
    tags: ['architectural', 'pbr', 'matte'],
    description: 'Procedural weathered architectural concrete with normal map',
    builtin: true,
    pbr: {
      color: '#cfd4dc',
      roughness: 0.84,
      metalness: 0.04,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
      proceduralPattern: {
        pattern: 'noise',
        colorA: '#7e848f',
        colorB: '#aeb4bf',
        scale: 7,
        normalStrength: 2.2,
      },
    },
  },
  {
    id: 'lib_pbr_oak_wood',
    name: 'Warm Oak Planks',
    kind: 'pbr',
    category: 'Natural',
    tags: ['organic', 'architectural', 'pbr'],
    description: 'Procedural grained oak wood planks with derived roughness',
    builtin: true,
    pbr: {
      color: '#ffffff',
      roughness: 0.65,
      metalness: 0.0,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
      proceduralPattern: {
        pattern: 'wood',
        colorA: '#5c3a21',
        colorB: '#a67449',
        scale: 5,
        normalStrength: 2.0,
      },
    },
  },
  {
    id: 'lib_pbr_bricks',
    name: 'Terracotta Bricks',
    kind: 'pbr',
    category: 'Natural',
    tags: ['architectural', 'pbr'],
    description: 'Procedural masonry brick wall with recessed mortar normal map',
    builtin: true,
    pbr: {
      color: '#ffffff',
      roughness: 0.78,
      metalness: 0.0,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
      proceduralPattern: {
        pattern: 'bricks',
        colorA: '#9a4332',
        colorB: '#c5b8a5',
        scale: 6,
        normalStrength: 3.0,
      },
    },
  },
  {
    id: 'lib_pbr_scifi_hull',
    name: 'Sci-Fi Armor Panel',
    kind: 'pbr',
    category: 'Sci-Fi',
    tags: ['scifi', 'metal', 'pbr'],
    description: 'Procedural metallic hull plating with panel seams',
    builtin: true,
    pbr: {
      color: '#ffffff',
      roughness: 0.36,
      metalness: 0.75,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
      proceduralPattern: {
        pattern: 'scifi-grid',
        colorA: '#232c3d',
        colorB: '#526585',
        scale: 5,
        normalStrength: 2.8,
      },
    },
  },
  {
    id: 'lib_pbr_neon_cyan',
    name: 'Neon Emissive Core',
    kind: 'pbr',
    category: 'Sci-Fi',
    tags: ['scifi', 'emissive', 'pbr', 'vfx'],
    description: 'High-intensity cyan emissive core — shines with Bloom enabled',
    builtin: true,
    pbr: {
      color: '#0e2a38',
      roughness: 0.2,
      metalness: 0.2,
      emissive: '#00e5ff',
      emissiveIntensity: 2.2,
      opacity: 1,
    },
  },
];

const BUILTIN_SHADER_ITEMS: MaterialLibraryItem[] = [
  ...SHADER_GRAPH_PRESETS.map((preset): MaterialLibraryItem => {
    const compiled = compileShaderGraph(preset.graph);
    return {
      id: `lib_${preset.id}`,
      name: preset.name.replace(/_/g, ' '),
      kind: 'shader',
      category: 'Shader',
      tags: [...preset.tags, 'graph'],
      description: preset.description,
      builtin: true,
      shader: {
        vertexShader: compiled.vertexShader,
        fragmentShader: compiled.fragmentShader,
        uniforms: { ...preset.uniforms },
        graph: JSON.parse(JSON.stringify(preset.graph)),
        sourceMode: 'graph',
      },
    };
  }),
  ...SHADER_PRESETS.map((preset, idx): MaterialLibraryItem => ({
    id: `lib_glsl_${idx}`,
    name: preset.name.replace(/_/g, ' '),
    kind: 'shader',
    category: 'Shader',
    tags: ['glsl', 'animated', idx === 2 ? 'toon' : 'vfx'],
    description: `Built-in GLSL shader preset (${preset.name})`,
    builtin: true,
    shader: {
      vertexShader: preset.vertexShader,
      fragmentShader: preset.fragmentShader,
      uniforms: { ...preset.uniforms },
      sourceMode: 'code',
    },
  })),
];

export const BUILTIN_MATERIAL_LIBRARY: MaterialLibraryItem[] = [
  ...BUILTIN_PBR_ITEMS,
  ...BUILTIN_SHADER_ITEMS,
];

const CUSTOM_LIBRARY_STORAGE_KEY = 'lubench_material_library_v1';

export function readCustomMaterialLibrary(): MaterialLibraryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistCustomMaterialLibrary(items: MaterialLibraryItem[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_LIBRARY_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

// --- Shared lightweight offscreen WebGL thumbnail renderer (single context, cached) ---

const thumbCache = new Map<string, string>();

let thumbCtx: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  mesh: THREE.Mesh;
  envMgr: EnvironmentManager;
} | null = null;

function ensureThumbRenderer() {
  if (thumbCtx) return thumbCtx;
  if (typeof document === 'undefined') return null;

  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(96, 96);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const scene = new THREE.Scene();
    const envMgr = new EnvironmentManager(renderer);
    scene.environment = envMgr.getPresetEnvironment('studio_softbox');

    const hemi = new THREE.HemisphereLight(0xdce8ff, 0x222634, 0.7);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(4, 5, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x74b9ff, 0.7);
    rim.position.set(-4, 2, -4);
    scene.add(rim);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 20);
    camera.position.set(0, 0.12, 2.75);
    camera.lookAt(0, 0, 0);

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.84, 32, 24),
      new THREE.MeshStandardMaterial({ color: 0xcccccc })
    );
    scene.add(mesh);

    thumbCtx = { renderer, scene, camera, mesh, envMgr };
    return thumbCtx;
  } catch {
    return null;
  }
}

export function renderLibraryThumbnail(item: MaterialLibraryItem): string {
  const sig = `${item.id}:${item.kind}:${
    item.pbr
      ? `${item.pbr.color}:${item.pbr.roughness}:${item.pbr.metalness}:${item.pbr.emissive}:${item.pbr.opacity}`
      : `${item.shader?.fragmentShader.length ?? 0}:${item.shader?.uniforms.colorA}:${item.shader?.uniforms.colorB}`
  }`;

  const cached = thumbCache.get(sig);
  if (cached) return cached;

  const ctx = ensureThumbRenderer();
  if (!ctx) return '';

  let mat: THREE.Material;
  if (item.kind === 'shader' && item.shader) {
    mat = new THREE.ShaderMaterial({
      vertexShader: item.shader.vertexShader,
      fragmentShader: item.shader.fragmentShader,
      transparent: true,
      uniforms: {
        uTime: { value: 1.6 },
        uColorA: { value: new THREE.Color(item.shader.uniforms.colorA) },
        uColorB: { value: new THREE.Color(item.shader.uniforms.colorB) },
        uSpeed: { value: item.shader.uniforms.speed },
        uIntensity: { value: item.shader.uniforms.intensity },
        uLightDir: { value: new THREE.Vector3(0.6, 0.8, 0.5).normalize() },
        uLightColor: { value: new THREE.Color(0xffffff).multiplyScalar(1.6) },
        uAmbientColor: { value: new THREE.Color(0xb8c8e8) },
        uEnvIntensity: { value: 1.0 },
      },
    });
  } else {
    const p = item.pbr ?? {
      color: '#a3b3cc',
      roughness: 0.4,
      metalness: 0.2,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
    };
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(p.color),
      roughness: p.roughness,
      metalness: p.metalness,
      emissive: new THREE.Color(p.emissive),
      emissiveIntensity: p.emissiveIntensity,
      opacity: p.opacity,
      transparent: p.opacity < 1,
      flatShading: Boolean(p.flatShading),
    });
  }

  const prevMat = ctx.mesh.material as THREE.Material;
  ctx.mesh.material = mat;
  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');
  prevMat.dispose();
  thumbCache.set(sig, url);
  return url;
}

