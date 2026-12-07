import * as THREE from 'three';
import {
  useStudioStore,
  type ObjectMaterial,
  type PrimitiveType,
  type SceneObject,
  type Vec3Tuple,
} from '../store/useStudioStore';
import { downloadBlob } from './exporters';

export interface StudioPlugin {
  id: string;
  name: string;
  kind: 'generator' | 'prop' | 'exporter';
  description: string;
  author: string;
  enabled: boolean;
  builtin?: boolean;
  code: string;
}

export interface RegisteredCustomExporter {
  pluginId: string;
  name: string;
  extension: string;
  run: (objects: SceneObject[], projectName: string) => string;
}

export interface PluginExecutionResult {
  ok: boolean;
  durationMs: number;
  logs: string[];
  error?: string;
}

const customExporters = new Map<string, RegisteredCustomExporter>();

export function getRegisteredCustomExporters(): RegisteredCustomExporter[] {
  return Array.from(customExporters.values());
}

function geometryToArrays(geo: THREE.BufferGeometry): { positions: number[]; uvs: number[] } {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const posAttr = nonIdx.getAttribute('position') as THREE.BufferAttribute;
  const uvAttr = nonIdx.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const positions = Array.from(posAttr.array as Float32Array);
  const uvs = uvAttr
    ? Array.from(uvAttr.array as Float32Array)
    : new Array(Math.floor(positions.length / 3) * 2).fill(0);
  if (nonIdx !== geo) nonIdx.dispose();
  return { positions, uvs };
}

export const BUILTIN_PLUGINS: StudioPlugin[] = [
  {
    id: 'plg_scifi_crate',
    name: 'Sci-Fi Supply Crate Generator',
    kind: 'generator',
    description: 'Generates a beveled multi-part metallic supply crate with glowing latches',
    author: 'LuBench Core',
    enabled: true,
    builtin: true,
    code: `// LuBench Geometry Generator Plugin
// Available: api.builders.{box, cylinder, lathe, terrain}, api.createMesh, api.addPrimitive, api.log
const body = api.builders.box(1.4, 1.0, 1.4);
api.createMesh('SciFi_Crate_Body', body.positions, body.uvs, {
  position: { x: 0, y: 0.5, z: 0 },
  material: { color: '#2b3446', roughness: 0.35, metalness: 0.78 }
});

const lid = api.builders.box(1.48, 0.16, 1.48);
api.createMesh('SciFi_Crate_Lid', lid.positions, lid.uvs, {
  position: { x: 0, y: 1.05, z: 0 },
  material: { color: '#475569', roughness: 0.28, metalness: 0.85 }
});

for (const sx of [-0.52, 0.52]) {
  const latch = api.builders.box(0.18, 0.24, 1.54);
  api.createMesh('Crate_Latch_' + (sx > 0 ? 'R' : 'L'), latch.positions, latch.uvs, {
    position: { x: sx, y: 0.92, z: 0 },
    material: { color: '#00e5ff', roughness: 0.2, metalness: 0.2, emissive: '#00e5ff', emissiveIntensity: 1.8 }
  });
}
api.log('Generated 4-part Sci-Fi Supply Crate with glowing latches!');`,
  },
  {
    id: 'plg_pine_tree',
    name: 'Low-Poly Pine Tree Prop',
    kind: 'prop',
    description: 'Generates a stylized multi-tier low-poly pine tree ready for forests',
    author: 'LuBench Core',
    enabled: true,
    builtin: true,
    code: `// Procedural Low-Poly Pine Tree Generator
const trunk = api.builders.cylinder(0.16, 0.24, 1.2, 7);
api.createMesh('Pine_Trunk', trunk.positions, trunk.uvs, {
  position: { x: 0, y: 0.6, z: 0 },
  material: { color: '#6b4226', roughness: 0.88, metalness: 0.0, flatShading: true }
});

const tiers = [
  { y: 1.35, r: 1.15, h: 1.2, col: '#245c36' },
  { y: 2.15, r: 0.9, h: 1.1, col: '#2d7244' },
  { y: 2.85, r: 0.62, h: 0.95, col: '#388e54' }
];

tiers.forEach((t, i) => {
  const cone = api.builders.cylinder(0.02, t.r, t.h, 7);
  api.createMesh('Pine_Canopy_' + (i + 1), cone.positions, cone.uvs, {
    position: { x: 0, y: t.y, z: 0 },
    rotation: { x: 0, y: i * 25, z: 0 },
    material: { color: t.col, roughness: 0.82, metalness: 0.0, flatShading: true }
  });
});
api.log('Spawned stylized 4-part Low-Poly Pine Tree!');`,
  },
  {
    id: 'plg_terrain',
    name: 'Procedural Terrain Heightfield',
    kind: 'generator',
    description: 'Creates a displaced low-poly canyon/hills terrain mesh via custom height function',
    author: 'LuBench Core',
    enabled: true,
    builtin: true,
    code: `// Procedural Heightfield Terrain Mesh
const terrain = api.builders.terrain(10, 24, (x, z) => {
  const ridge = Math.sin(x * 0.65) * Math.cos(z * 0.55) * 0.9;
  const detail = Math.sin((x + z) * 1.4) * 0.22;
  const bowl = Math.max(0, Math.hypot(x, z) - 1.5) * 0.12;
  return ridge + detail + bowl;
});

api.createMesh('Procedural_Terrain', terrain.positions, terrain.uvs, {
  position: { x: 0, y: 0, z: 0 },
  material: { color: '#4d7c58', roughness: 0.86, metalness: 0.04, flatShading: true },
  collider: { type: 'box', bodyType: 'static' }
});
api.log('Created 24x24 procedural terrain (' + Math.floor(terrain.positions.length / 9) + ' tris)');`,
  },
  {
    id: 'plg_spiral_stairs',
    name: 'Parametric Spiral Staircase',
    kind: 'prop',
    description: 'Builds a 14-step architectural spiral staircase around a central steel pillar',
    author: 'LuBench Core',
    enabled: true,
    builtin: true,
    code: `// Parametric Spiral Staircase
const steps = 14;
const pillar = api.builders.cylinder(0.22, 0.22, steps * 0.24 + 0.6, 12);
api.createMesh('Stair_Pillar', pillar.positions, pillar.uvs, {
  position: { x: 0, y: (steps * 0.24) / 2, z: 0 },
  material: { color: '#475569', roughness: 0.35, metalness: 0.82 }
});

for (let i = 0; i < steps; i++) {
  const angle = i * 24;
  const rad = (angle * Math.PI) / 180;
  const r = 0.85;
  const tread = api.builders.box(1.25, 0.1, 0.42);
  api.createMesh('Stair_Step_' + (i + 1), tread.positions, tread.uvs, {
    position: { x: Math.cos(rad) * r, y: i * 0.24 + 0.12, z: Math.sin(rad) * r },
    rotation: { x: 0, y: -angle, z: 0 },
    material: { color: '#a67449', roughness: 0.65, metalness: 0.05 }
  });
}
api.log('Built ' + steps + '-step spiral staircase!');`,
  },
  {
    id: 'plg_custom_exporter',
    name: 'Compact Engine Manifest Exporter',
    kind: 'exporter',
    description: 'Registers a custom lightweight .compact.json scene exporter for game engines',
    author: 'LuBench Core',
    enabled: true,
    builtin: true,
    code: `// Custom Exporter Plugin — registers an exporter in the Plugins & Export panel
api.registerExporter('Compact Engine JSON', '.compact.json', (objects, projectName) => {
  const manifest = {
    project: projectName,
    exportedAt: new Date().toISOString(),
    entities: objects.filter(o => o.visible).map(o => ({
      name: o.name,
      pos: [o.position.x, o.position.y, o.position.z],
      rot: [o.rotation.x, o.rotation.y, o.rotation.z],
      scale: [o.scale.x, o.scale.y, o.scale.z],
      color: o.material.color,
      collider: o.collider.type,
      tags: o.tags || []
    }))
  };
  return JSON.stringify(manifest, null, 2);
});
api.log('Registered custom exporter: "Compact Engine JSON (.compact.json)"');`,
  },
];

const STORAGE_KEY = 'lubench_user_plugins_v1';

export function readUserPlugins(): StudioPlugin[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistUserPlugins(list: StudioPlugin[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota
  }
}

export function executeStudioPlugin(plugin: StudioPlugin): PluginExecutionResult {
  const logs: string[] = [];
  const t0 = performance.now();

  const api = {
    log: (...args: unknown[]) => {
      logs.push(
        args
          .map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a)))
          .join(' ')
      );
    },
    notify: (msg: string) => {
      useStudioStore.getState().setStatusMessage(`[Plugin: ${plugin.name}] ${msg}`);
    },
    getObjects: () => useStudioStore.getState().objects,
    getSelectedObject: () => {
      const st = useStudioStore.getState();
      return st.objects.find((o) => o.id === st.selectedObjectId) ?? null;
    },
    clearScene: (projectName?: string) => {
      useStudioStore.getState().clearScene(projectName);
    },
    addPrimitive: (
      type: PrimitiveType,
      opts?: {
        name?: string;
        position?: Partial<Vec3Tuple>;
        rotation?: Partial<Vec3Tuple>;
        scale?: Partial<Vec3Tuple>;
        material?: Partial<ObjectMaterial>;
      }
    ) => {
      const st = useStudioStore.getState();
      st.addObject(type);
      const createdId = useStudioStore.getState().selectedObjectId;
      if (createdId && opts) {
        if (opts.name) useStudioStore.getState().updateObject(createdId, { name: opts.name });
        if (opts.position) {
          useStudioStore.getState().updateObject(createdId, {
            position: { x: opts.position.x ?? 0, y: opts.position.y ?? 0, z: opts.position.z ?? 0 },
          });
        }
        if (opts.rotation) {
          useStudioStore.getState().updateObject(createdId, {
            rotation: { x: opts.rotation.x ?? 0, y: opts.rotation.y ?? 0, z: opts.rotation.z ?? 0 },
          });
        }
        if (opts.scale) {
          useStudioStore.getState().updateObject(createdId, {
            scale: { x: opts.scale.x ?? 1, y: opts.scale.y ?? 1, z: opts.scale.z ?? 1 },
          });
        }
        if (opts.material) {
          useStudioStore.getState().updateObjectMaterial(createdId, opts.material);
        }
      }
      return createdId;
    },
    createMesh: (
      name: string,
      positions: number[],
      uvs?: number[],
      opts?: {
        position?: Partial<Vec3Tuple>;
        rotation?: Partial<Vec3Tuple>;
        scale?: Partial<Vec3Tuple>;
        material?: Partial<ObjectMaterial>;
        collider?: { type?: 'none' | 'box' | 'sphere' | 'capsule' | 'convex_hull'; bodyType?: 'static' | 'dynamic' | 'kinematic' };
      }
    ) => {
      useStudioStore.getState().addCustomMeshObject({
        name,
        positions,
        uvs,
        position: opts?.position,
        rotation: opts?.rotation,
        scale: opts?.scale,
        material: opts?.material,
        collider: opts?.collider,
      });
    },
    updateMaterial: (objectId: string, patch: Partial<ObjectMaterial>) => {
      useStudioStore.getState().updateObjectMaterial(objectId, patch);
    },
    setTransform: (
      objectId: string,
      position?: Partial<Vec3Tuple>,
      rotation?: Partial<Vec3Tuple>,
      scale?: Partial<Vec3Tuple>
    ) => {
      const obj = useStudioStore.getState().objects.find((o) => o.id === objectId);
      if (!obj) return;
      useStudioStore.getState().updateObject(objectId, {
        ...(position ? { position: { ...obj.position, ...position } } : {}),
        ...(rotation ? { rotation: { ...obj.rotation, ...rotation } } : {}),
        ...(scale ? { scale: { ...obj.scale, ...scale } } : {}),
      });
    },
    builders: {
      box: (w = 1, h = 1, d = 1) => {
        const g = new THREE.BoxGeometry(w, h, d);
        const res = geometryToArrays(g);
        g.dispose();
        return res;
      },
      cylinder: (rTop = 0.5, rBot = 0.5, h = 1, segs = 12) => {
        const g = new THREE.CylinderGeometry(rTop, rBot, h, Math.max(3, segs));
        const res = geometryToArrays(g);
        g.dispose();
        return res;
      },
      sphere: (r = 0.5, segs = 16) => {
        const g = new THREE.SphereGeometry(r, segs, Math.max(6, Math.floor(segs * 0.75)));
        const res = geometryToArrays(g);
        g.dispose();
        return res;
      },
      lathe: (profile: Array<[number, number]>, segs = 16) => {
        const pts = profile.map(([x, y]) => new THREE.Vector2(x, y));
        const g = new THREE.LatheGeometry(pts, Math.max(3, segs));
        const res = geometryToArrays(g);
        g.dispose();
        return res;
      },
      terrain: (
        size = 8,
        segments = 20,
        heightFn: (x: number, z: number) => number = () => 0
      ) => {
        const g = new THREE.PlaneGeometry(size, size, segments, segments);
        g.rotateX(-Math.PI / 2);
        const attr = g.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i++) {
          const x = attr.getX(i);
          const z = attr.getZ(i);
          attr.setY(i, heightFn(x, z));
        }
        g.computeVertexNormals();
        const res = geometryToArrays(g);
        g.dispose();
        return res;
      },
    },
    registerExporter: (
      name: string,
      extension: string,
      run: (objects: SceneObject[], projectName: string) => string
    ) => {
      customExporters.set(`${plugin.id}:${name}`, {
        pluginId: plugin.id,
        name,
        extension: extension.startsWith('.') ? extension : `.${extension}`,
        run,
      });
    },
    downloadFile: (filename: string, content: string) => {
      downloadBlob(new Blob([content], { type: 'text/plain;charset=utf-8' }), filename);
    },
  };

  try {
    const fn = new Function('api', 'THREE', `"use strict";\n${plugin.code}`);
    fn(api, THREE);
    const durationMs = Math.round((performance.now() - t0) * 10) / 10;
    useStudioStore
      .getState()
      .setStatusMessage(`Ran plugin "${plugin.name}" in ${durationMs}ms`);
    return { ok: true, durationMs, logs };
  } catch (err) {
    const durationMs = Math.round((performance.now() - t0) * 10) / 10;
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, durationMs, logs, error: message };
  }
}

