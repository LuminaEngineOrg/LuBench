export type ShaderPortType = 'float' | 'vec2' | 'vec3' | 'vec4';

export type ShaderNodeCategory = 'Input' | 'Procedural' | 'Math' | 'Vector' | 'Output';

export type ShaderNodeType =
  | 'time'
  | 'uv'
  | 'color'
  | 'float'
  | 'uniform_color'
  | 'uniform_float'
  | 'normal_world'
  | 'texture_sample'
  | 'fresnel'
  | 'noise'
  | 'checker'
  | 'gradient'
  | 'math'
  | 'mix'
  | 'smoothstep'
  | 'remap'
  | 'combine'
  | 'split'
  | 'vec_math'
  | 'uv_transform'
  | 'pbr_output'
  | 'unlit_output';

export interface ShaderPortDef {
  id: string;
  label: string;
  type: ShaderPortType;
  defaultVal?: string;
}

export interface ShaderNodeDef {
  type: ShaderNodeType;
  label: string;
  category: ShaderNodeCategory;
  inputs: ShaderPortDef[];
  outputs: ShaderPortDef[];
  defaultParams: Record<string, number | string | boolean>;
  description: string;
}

export interface ShaderGraphNode {
  id: string;
  type: ShaderNodeType;
  label: string;
  x: number;
  y: number;
  params: Record<string, number | string | boolean>;
}

export interface ShaderGraphEdge {
  id: string;
  fromNode: string;
  fromPort: string;
  toNode: string;
  toPort: string;
}

export interface ShaderGraphData {
  nodes: ShaderGraphNode[];
  edges: ShaderGraphEdge[];
}

export interface CompiledShaderResult {
  vertexShader: string;
  fragmentShader: string;
  outputMode: 'pbr' | 'unlit';
  transparent: boolean;
  textureId: string | null;
  usesTexture: boolean;
  warnings: string[];
}

export const PORT_TYPE_COLORS: Record<ShaderPortType, string> = {
  float: '#67e8f9',
  vec2: '#4ade80',
  vec3: '#fbbf24',
  vec4: '#c084fc',
};

export const SHADER_NODE_DEFS: Record<ShaderNodeType, ShaderNodeDef> = {
  time: {
    type: 'time',
    label: 'Time',
    category: 'Input',
    inputs: [],
    outputs: [
      { id: 'time', label: 'Time', type: 'float' },
      { id: 'sin', label: 'Sin(t)', type: 'float' },
      { id: 'cos', label: 'Cos(t)', type: 'float' },
    ],
    defaultParams: { scale: 1.0, useSpeed: true },
    description: 'Elapsed shader time (uTime) with optional uSpeed multiplier',
  },
  uv: {
    type: 'uv',
    label: 'UV Coords',
    category: 'Input',
    inputs: [],
    outputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    defaultParams: { tileX: 1, tileY: 1, offsetX: 0, offsetY: 0 },
    description: 'Mesh texture coordinates with tiling and offset',
  },
  color: {
    type: 'color',
    label: 'Color',
    category: 'Input',
    inputs: [],
    outputs: [{ id: 'color', label: 'RGB', type: 'vec3' }],
    defaultParams: { color: '#4f8cff' },
    description: 'Constant RGB color value',
  },
  float: {
    type: 'float',
    label: 'Float',
    category: 'Input',
    inputs: [],
    outputs: [{ id: 'value', label: 'Value', type: 'float' }],
    defaultParams: { value: 0.5 },
    description: 'Constant scalar float value',
  },
  uniform_color: {
    type: 'uniform_color',
    label: 'Uniform Color',
    category: 'Input',
    inputs: [],
    outputs: [{ id: 'color', label: 'RGB', type: 'vec3' }],
    defaultParams: { slot: 'uColorA' },
    description: 'Exposes live inspector uColorA or uColorB uniform',
  },
  uniform_float: {
    type: 'uniform_float',
    label: 'Uniform Float',
    category: 'Input',
    inputs: [],
    outputs: [{ id: 'value', label: 'Value', type: 'float' }],
    defaultParams: { slot: 'uIntensity' },
    description: 'Exposes live inspector uIntensity or uSpeed uniform',
  },
  normal_world: {
    type: 'normal_world',
    label: 'Geometry Info',
    category: 'Input',
    inputs: [],
    outputs: [
      { id: 'normal', label: 'World Normal', type: 'vec3' },
      { id: 'viewDir', label: 'View Dir', type: 'vec3' },
      { id: 'worldPos', label: 'World Pos', type: 'vec3' },
    ],
    defaultParams: {},
    description: 'World-space surface normal, view direction, and world position',
  },
  texture_sample: {
    type: 'texture_sample',
    label: 'Texture Sample',
    category: 'Input',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2', defaultVal: 'vUv' }],
    outputs: [
      { id: 'rgb', label: 'RGB', type: 'vec3' },
      { id: 'alpha', label: 'Alpha', type: 'float' },
      { id: 'r', label: 'R', type: 'float' },
      { id: 'g', label: 'G', type: 'float' },
      { id: 'b', label: 'B', type: 'float' },
    ],
    defaultParams: { textureId: '', tile: 1.0 },
    description: 'Samples a project texture (uTex0) at given UV coordinates',
  },
  fresnel: {
    type: 'fresnel',
    label: 'Fresnel',
    category: 'Procedural',
    inputs: [
      { id: 'power', label: 'Power', type: 'float' },
      { id: 'normal', label: 'Normal', type: 'vec3' },
    ],
    outputs: [{ id: 'out', label: 'Factor', type: 'float' }],
    defaultParams: { power: 2.5, bias: 0.0, invert: false },
    description: 'Grazing-angle Fresnel rim falloff',
  },
  noise: {
    type: 'noise',
    label: 'Procedural Noise',
    category: 'Procedural',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2', defaultVal: 'vUv' },
      { id: 'scale', label: 'Scale', type: 'float' },
      { id: 'offset', label: 'Offset', type: 'vec2' },
    ],
    outputs: [{ id: 'out', label: 'Value', type: 'float' }],
    defaultParams: { mode: 'fbm', scale: 5.0, octaves: 4, contrast: 1.0 },
    description: 'Value, FBM, Voronoi, Cellular, or Sine Wave procedural noise',
  },
  checker: {
    type: 'checker',
    label: 'Pattern / Grid',
    category: 'Procedural',
    inputs: [{ id: 'uv', label: 'UV', type: 'vec2', defaultVal: 'vUv' }],
    outputs: [{ id: 'out', label: 'Mask', type: 'float' }],
    defaultParams: { mode: 'scanlines', scale: 32.0, thickness: 0.25 },
    description: 'Scanlines, checkerboard, or sci-fi grid mask',
  },
  gradient: {
    type: 'gradient',
    label: 'Color Ramp',
    category: 'Procedural',
    inputs: [{ id: 't', label: 'Factor', type: 'float', defaultVal: 'vUv.y' }],
    outputs: [{ id: 'color', label: 'Color', type: 'vec3' }],
    defaultParams: { colorA: '#0b1d45', colorB: '#38bdf8', colorC: '#f472b6', midPoint: 0.5 },
    description: '3-stop smooth gradient mapping 0..1 scalar to RGB',
  },
  math: {
    type: 'math',
    label: 'Math',
    category: 'Math',
    inputs: [
      { id: 'a', label: 'A', type: 'float' },
      { id: 'b', label: 'B', type: 'float' },
    ],
    outputs: [{ id: 'out', label: 'Result', type: 'float' }],
    defaultParams: { op: 'mul', a: 1.0, b: 1.0, clampOut: false },
    description: 'Scalar math operations (add, sub, mul, div, pow, sin, abs, step, etc.)',
  },
  mix: {
    type: 'mix',
    label: 'Mix / Lerp',
    category: 'Math',
    inputs: [
      { id: 'a', label: 'A', type: 'vec3' },
      { id: 'b', label: 'B', type: 'vec3' },
      { id: 't', label: 'Factor', type: 'float' },
    ],
    outputs: [{ id: 'out', label: 'Out', type: 'vec3' }],
    defaultParams: { colorA: '#1e293b', colorB: '#38e8ff', factor: 0.5 },
    description: 'Linearly interpolates between A and B using Factor',
  },
  smoothstep: {
    type: 'smoothstep',
    label: 'Smoothstep',
    category: 'Math',
    inputs: [{ id: 'x', label: 'In', type: 'float' }],
    outputs: [{ id: 'out', label: 'Out', type: 'float' }],
    defaultParams: { edge0: 0.2, edge1: 0.8 },
    description: 'Smooth Hermite interpolation between Edge0 and Edge1',
  },
  remap: {
    type: 'remap',
    label: 'Remap',
    category: 'Math',
    inputs: [{ id: 'x', label: 'In', type: 'float' }],
    outputs: [{ id: 'out', label: 'Out', type: 'float' }],
    defaultParams: { inMin: 0.0, inMax: 1.0, outMin: 0.0, outMax: 1.0, clampOut: true },
    description: 'Remaps input range [inMin, inMax] to [outMin, outMax]',
  },
  combine: {
    type: 'combine',
    label: 'Combine XYZ',
    category: 'Vector',
    inputs: [
      { id: 'x', label: 'X', type: 'float' },
      { id: 'y', label: 'Y', type: 'float' },
      { id: 'z', label: 'Z', type: 'float' },
    ],
    outputs: [
      { id: 'vec3', label: 'Vec3', type: 'vec3' },
      { id: 'vec2', label: 'Vec2 (XY)', type: 'vec2' },
    ],
    defaultParams: { x: 0.0, y: 0.0, z: 0.0 },
    description: 'Combines scalar channels into a Vec3 or Vec2',
  },
  split: {
    type: 'split',
    label: 'Split XYZ',
    category: 'Vector',
    inputs: [{ id: 'vec', label: 'Vec', type: 'vec3' }],
    outputs: [
      { id: 'x', label: 'X / R', type: 'float' },
      { id: 'y', label: 'Y / G', type: 'float' },
      { id: 'z', label: 'Z / B', type: 'float' },
    ],
    defaultParams: {},
    description: 'Splits a Vec3 or Vec2 into individual float channels',
  },
  vec_math: {
    type: 'vec_math',
    label: 'Vector Math',
    category: 'Vector',
    inputs: [
      { id: 'a', label: 'A', type: 'vec3' },
      { id: 'b', label: 'B', type: 'vec3' },
    ],
    outputs: [
      { id: 'vec', label: 'Vec3', type: 'vec3' },
      { id: 'val', label: 'Scalar', type: 'float' },
    ],
    defaultParams: { op: 'mul', ax: 0, ay: 1, az: 0, bx: 1, by: 1, bz: 1 },
    description: 'Vector add, mul, scale, dot, cross, normalize, length, reflect',
  },
  uv_transform: {
    type: 'uv_transform',
    label: 'UV Pan / Rotate',
    category: 'Vector',
    inputs: [
      { id: 'uv', label: 'UV', type: 'vec2', defaultVal: 'vUv' },
      { id: 'time', label: 'Time', type: 'float' },
    ],
    outputs: [{ id: 'uv', label: 'UV', type: 'vec2' }],
    defaultParams: { scrollX: 0.15, scrollY: 0.05, rotation: 0.0, scale: 1.0 },
    description: 'Scrolls, rotates, and scales UV coordinates over time',
  },
  pbr_output: {
    type: 'pbr_output',
    label: 'PBR Output',
    category: 'Output',
    inputs: [
      { id: 'baseColor', label: 'Base Color', type: 'vec3' },
      { id: 'metallic', label: 'Metallic', type: 'float' },
      { id: 'roughness', label: 'Roughness', type: 'float' },
      { id: 'emissive', label: 'Emissive', type: 'vec3' },
      { id: 'ao', label: 'AO', type: 'float' },
      { id: 'alpha', label: 'Alpha', type: 'float' },
      { id: 'vertexOffset', label: 'Vertex Offset', type: 'vec3' },
    ],
    outputs: [],
    defaultParams: {
      baseColor: '#cbd5e1',
      metallic: 0.15,
      roughness: 0.35,
      emissive: '#000000',
      emissiveStrength: 1.0,
      ao: 1.0,
      alpha: 1.0,
      alphaClip: 0.0,
    },
    description: 'Physically-based Cook-Torrance GGX PBR Surface Output',
  },
  unlit_output: {
    type: 'unlit_output',
    label: 'Unlit Output',
    category: 'Output',
    inputs: [
      { id: 'color', label: 'Color', type: 'vec3' },
      { id: 'alpha', label: 'Alpha', type: 'float' },
      { id: 'vertexOffset', label: 'Vertex Offset', type: 'vec3' },
    ],
    outputs: [],
    defaultParams: {
      color: '#38e8ff',
      alpha: 1.0,
      alphaClip: 0.0,
    },
    description: 'Direct unlit emissive / stylized surface output',
  },
};

function fmtFloat(v: number): string {
  if (!Number.isFinite(v)) return '0.0';
  const s = Number(v.toFixed(4)).toString();
  return s.includes('.') ? s : `${s}.0`;
}

function hexToGlslVec3(hex: string): string {
  const clean = (hex || '#ffffff').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return `vec3(${fmtFloat(r)}, ${fmtFloat(g)}, ${fmtFloat(b)})`;
}

function coerceGlsl(expr: string, from: ShaderPortType, to: ShaderPortType): string {
  if (from === to) return expr;
  if (to === 'float') {
    if (from === 'vec2') return `(${expr}).x`;
    if (from === 'vec3') return `dot(${expr}, vec3(0.299, 0.587, 0.114))`;
    if (from === 'vec4') return `dot((${expr}).rgb, vec3(0.299, 0.587, 0.114))`;
  }
  if (to === 'vec2') {
    if (from === 'float') return `vec2(${expr})`;
    if (from === 'vec3') return `(${expr}).xy`;
    if (from === 'vec4') return `(${expr}).xy`;
  }
  if (to === 'vec3') {
    if (from === 'float') return `vec3(${expr})`;
    if (from === 'vec2') return `vec3(${expr}, 0.0)`;
    if (from === 'vec4') return `(${expr}).rgb`;
  }
  if (to === 'vec4') {
    if (from === 'float') return `vec4(vec3(${expr}), 1.0)`;
    if (from === 'vec2') return `vec4(${expr}, 0.0, 1.0)`;
    if (from === 'vec3') return `vec4(${expr}, 1.0)`;
  }
  return expr;
}

const GLSL_NOISE_HELPERS = `
float lb_hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 lb_hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float lb_valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = lb_hash21(i);
  float b = lb_hash21(i + vec2(1.0, 0.0));
  float c = lb_hash21(i + vec2(0.0, 1.0));
  float d = lb_hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float lb_fbm(vec2 p, int octaves) {
  float val = 0.0;
  float amp = 0.5;
  float freq = 1.0;
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    val += amp * lb_valueNoise(p * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

float lb_voronoi(vec2 p, bool edgeMode) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float md1 = 8.0;
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = lb_hash22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md1) {
        md2 = md1;
        md1 = d;
      } else if (d < md2) {
        md2 = d;
      }
    }
  }
  float d1 = sqrt(md1);
  float d2 = sqrt(md2);
  return edgeMode ? clamp(1.0 - smoothstep(0.0, 0.14, d2 - d1), 0.0, 1.0) : clamp(d1, 0.0, 1.0);
}
`;

const GLSL_PBR_HELPERS = `
// Cook-Torrance GGX + Hemisphere IBL PBR Lighting
const float LB_PI = 3.14159265359;

float lb_distGGX(vec3 N, vec3 H, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float NdotH = max(dot(N, H), 0.0);
  float denom = (NdotH * NdotH * (a2 - 1.0) + 1.0);
  return a2 / max(LB_PI * denom * denom, 0.0001);
}

float lb_geomSchlickGGX(float NdotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
}

float lb_geomSmith(vec3 N, vec3 V, vec3 L, float roughness) {
  return lb_geomSchlickGGX(max(dot(N, V), 0.0), roughness)
       * lb_geomSchlickGGX(max(dot(N, L), 0.0), roughness);
}

vec3 lb_fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 lb_evalPBR(vec3 baseColor, float metallic, float roughness, vec3 emissive, float ao, vec3 N, vec3 V) {
  float rough = clamp(roughness, 0.045, 1.0);
  float metal = clamp(metallic, 0.0, 1.0);
  vec3 F0 = mix(vec3(0.04), baseColor, metal);

  // Key directional light
  vec3 L1 = normalize(uLightDir);
  vec3 H1 = normalize(V + L1);
  float NdotL1 = max(dot(N, L1), 0.0);
  float NdotV = max(dot(N, V), 0.001);

  float NDF = lb_distGGX(N, H1, rough);
  float G = lb_geomSmith(N, V, L1, rough);
  vec3 F = lb_fresnelSchlick(max(dot(H1, V), 0.0), F0);
  vec3 spec1 = (NDF * G * F) / max(4.0 * NdotV * NdotL1, 0.001);
  vec3 kD1 = (vec3(1.0) - F) * (1.0 - metal);
  vec3 Lo = (kD1 * baseColor / LB_PI + spec1) * uLightColor * NdotL1;

  // Rim / Fill directional light
  vec3 L2 = normalize(vec3(-uLightDir.x, 0.45, -uLightDir.z));
  vec3 H2 = normalize(V + L2);
  float NdotL2 = max(dot(N, L2), 0.0);
  float NDF2 = lb_distGGX(N, H2, rough);
  float G2 = lb_geomSmith(N, V, L2, rough);
  vec3 F2 = lb_fresnelSchlick(max(dot(H2, V), 0.0), F0);
  vec3 spec2 = (NDF2 * G2 * F2) / max(4.0 * NdotV * NdotL2, 0.001);
  vec3 kD2 = (vec3(1.0) - F2) * (1.0 - metal);
  Lo += (kD2 * baseColor / LB_PI + spec2) * (uAmbientColor * 0.65) * NdotL2;

  // Procedural Hemisphere + Specular IBL reflection
  vec3 R = reflect(-V, N);
  float hemiT = N.y * 0.5 + 0.5;
  vec3 envDiffuse = mix(vec3(0.10, 0.12, 0.16), uAmbientColor * 1.15, hemiT);
  float reflT = R.y * 0.5 + 0.5;
  vec3 envSpecColor = mix(vec3(0.14, 0.17, 0.24), vec3(1.05, 1.08, 1.14), smoothstep(0.35, 0.9, reflT));
  // Softbox specular highlight in reflection
  float softbox = smoothstep(0.65, 0.96, max(dot(R, normalize(vec3(0.45, 0.85, 0.35))), 0.0));
  envSpecColor += vec3(1.4) * softbox * (1.0 - rough * 0.7);
  vec3 Fenv = lb_fresnelSchlick(NdotV, F0);
  vec3 kDenv = (vec3(1.0) - Fenv) * (1.0 - metal);
  vec3 ambient = (kDenv * baseColor * envDiffuse + Fenv * envSpecColor * (1.0 - rough * 0.65)) * ao * uEnvIntensity;

  return ambient + Lo + emissive;
}
`;

interface CompileContext {
  stage: 'fragment' | 'vertex';
  nodesById: Map<string, ShaderGraphNode>;
  edgesByTarget: Map<string, ShaderGraphEdge>;
  lines: string[];
  emitted: Set<string>;
  visiting: Set<string>;
  portVars: Map<string, { varName: string; type: ShaderPortType }>;
  needsNoise: boolean;
  needsTexture: boolean;
  textureId: string | null;
  warnings: string[];
}

function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_]/g, '_');
}

function resolveInput(
  ctx: CompileContext,
  nodeId: string,
  portId: string,
  expectedType: ShaderPortType,
  fallbackExpr: string
): string {
  const edge = ctx.edgesByTarget.get(`${nodeId}:${portId}`);
  if (!edge) return fallbackExpr;
  emitNode(ctx, edge.fromNode);
  const src = ctx.portVars.get(`${edge.fromNode}:${edge.fromPort}`);
  if (!src) return fallbackExpr;
  return coerceGlsl(src.varName, src.type, expectedType);
}

function emitNode(ctx: CompileContext, nodeId: string) {
  if (ctx.emitted.has(nodeId)) return;
  if (ctx.visiting.has(nodeId)) {
    ctx.warnings.push(`Cycle detected at node "${nodeId}" — ignored cyclic link.`);
    return;
  }
  const node = ctx.nodesById.get(nodeId);
  if (!node) return;

  ctx.visiting.add(nodeId);
  const v = `n_${safeId(node.id)}`;
  const p = node.params;
  const uvExprDefault = ctx.stage === 'vertex' ? 'uv' : 'vUv';
  const normalExprDefault = ctx.stage === 'vertex' ? 'normalize(normal)' : 'normalize(vWorldNormal)';
  const viewDirDefault = ctx.stage === 'vertex' ? 'vec3(0.0, 0.0, 1.0)' : 'normalize(cameraPosition - vWorldPos)';
  const worldPosDefault = ctx.stage === 'vertex' ? '(modelMatrix * vec4(position, 1.0)).xyz' : 'vWorldPos';

  switch (node.type) {
    case 'time': {
      const scale = Number(p.scale ?? 1.0);
      const useSpeed = Boolean(p.useSpeed ?? true);
      const tExpr = useSpeed ? `uTime * uSpeed * ${fmtFloat(scale)}` : `uTime * ${fmtFloat(scale)}`;
      ctx.lines.push(`  float ${v}_time = ${tExpr};`);
      ctx.lines.push(`  float ${v}_sin = sin(${v}_time) * 0.5 + 0.5;`);
      ctx.lines.push(`  float ${v}_cos = cos(${v}_time) * 0.5 + 0.5;`);
      ctx.portVars.set(`${nodeId}:time`, { varName: `${v}_time`, type: 'float' });
      ctx.portVars.set(`${nodeId}:sin`, { varName: `${v}_sin`, type: 'float' });
      ctx.portVars.set(`${nodeId}:cos`, { varName: `${v}_cos`, type: 'float' });
      break;
    }

    case 'uv': {
      const tx = fmtFloat(Number(p.tileX ?? 1));
      const ty = fmtFloat(Number(p.tileY ?? 1));
      const ox = fmtFloat(Number(p.offsetX ?? 0));
      const oy = fmtFloat(Number(p.offsetY ?? 0));
      ctx.lines.push(`  vec2 ${v}_uv = ${uvExprDefault} * vec2(${tx}, ${ty}) + vec2(${ox}, ${oy});`);
      ctx.portVars.set(`${nodeId}:uv`, { varName: `${v}_uv`, type: 'vec2' });
      break;
    }

    case 'color': {
      ctx.lines.push(`  vec3 ${v}_color = ${hexToGlslVec3(String(p.color ?? '#ffffff'))};`);
      ctx.portVars.set(`${nodeId}:color`, { varName: `${v}_color`, type: 'vec3' });
      break;
    }

    case 'float': {
      ctx.lines.push(`  float ${v}_value = ${fmtFloat(Number(p.value ?? 0.5))};`);
      ctx.portVars.set(`${nodeId}:value`, { varName: `${v}_value`, type: 'float' });
      break;
    }

    case 'uniform_color': {
      const slot = String(p.slot) === 'uColorB' ? 'uColorB' : 'uColorA';
      ctx.lines.push(`  vec3 ${v}_color = ${slot};`);
      ctx.portVars.set(`${nodeId}:color`, { varName: `${v}_color`, type: 'vec3' });
      break;
    }

    case 'uniform_float': {
      const slot = String(p.slot) === 'uSpeed' ? 'uSpeed' : 'uIntensity';
      ctx.lines.push(`  float ${v}_value = ${slot};`);
      ctx.portVars.set(`${nodeId}:value`, { varName: `${v}_value`, type: 'float' });
      break;
    }

    case 'normal_world': {
      ctx.lines.push(`  vec3 ${v}_normal = ${normalExprDefault};`);
      ctx.lines.push(`  vec3 ${v}_viewDir = ${viewDirDefault};`);
      ctx.lines.push(`  vec3 ${v}_worldPos = ${worldPosDefault};`);
      ctx.portVars.set(`${nodeId}:normal`, { varName: `${v}_normal`, type: 'vec3' });
      ctx.portVars.set(`${nodeId}:viewDir`, { varName: `${v}_viewDir`, type: 'vec3' });
      ctx.portVars.set(`${nodeId}:worldPos`, { varName: `${v}_worldPos`, type: 'vec3' });
      break;
    }

    case 'texture_sample': {
      const uv = resolveInput(ctx, nodeId, 'uv', 'vec2', uvExprDefault);
      const tile = fmtFloat(Number(p.tile ?? 1.0));
      if (ctx.stage === 'fragment') {
        ctx.needsTexture = true;
        if (!ctx.textureId && typeof p.textureId === 'string' && p.textureId.length > 0) {
          ctx.textureId = p.textureId;
        }
        ctx.lines.push(`  vec4 ${v}_tex = texture2D(uTex0, (${uv}) * ${tile});`);
      } else {
        ctx.lines.push(`  vec4 ${v}_tex = vec4(1.0);`);
      }
      ctx.portVars.set(`${nodeId}:rgb`, { varName: `${v}_tex.rgb`, type: 'vec3' });
      ctx.portVars.set(`${nodeId}:alpha`, { varName: `${v}_tex.a`, type: 'float' });
      ctx.portVars.set(`${nodeId}:r`, { varName: `${v}_tex.r`, type: 'float' });
      ctx.portVars.set(`${nodeId}:g`, { varName: `${v}_tex.g`, type: 'float' });
      ctx.portVars.set(`${nodeId}:b`, { varName: `${v}_tex.b`, type: 'float' });
      break;
    }

    case 'fresnel': {
      const power = resolveInput(ctx, nodeId, 'power', 'float', fmtFloat(Number(p.power ?? 2.5)));
      const nrm = resolveInput(ctx, nodeId, 'normal', 'vec3', normalExprDefault);
      const bias = fmtFloat(Number(p.bias ?? 0.0));
      const invert = Boolean(p.invert ?? false);
      ctx.lines.push(
        `  float ${v}_raw = clamp(pow(1.0 - abs(dot(normalize(${nrm}), ${viewDirDefault})), max(${power}, 0.05)) + ${bias}, 0.0, 1.0);`
      );
      ctx.lines.push(`  float ${v}_out = ${invert ? `1.0 - ${v}_raw` : `${v}_raw`};`);
      ctx.portVars.set(`${nodeId}:out`, { varName: `${v}_out`, type: 'float' });
      break;
    }

    case 'noise': {
      ctx.needsNoise = true;
      const uv = resolveInput(ctx, nodeId, 'uv', 'vec2', uvExprDefault);
      const scale = resolveInput(ctx, nodeId, 'scale', 'float', fmtFloat(Number(p.scale ?? 5.0)));
      const offset = resolveInput(ctx, nodeId, 'offset', 'vec2', 'vec2(0.0)');
      const mode = String(p.mode ?? 'fbm');
      const octaves = Math.max(1, Math.min(6, Math.round(Number(p.octaves ?? 4))));
      const contrast = fmtFloat(Number(p.contrast ?? 1.0));
      const coord = `((${uv}) * (${scale}) + (${offset}))`;
      let expr = `lb_fbm(${coord}, ${octaves})`;
      if (mode === 'value') expr = `lb_valueNoise(${coord})`;
      else if (mode === 'voronoi') expr = `lb_voronoi(${coord}, false)`;
      else if (mode === 'cellular') expr = `lb_voronoi(${coord}, true)`;
      else if (mode === 'wave') expr = `(sin(${coord}.x * 3.14159 + cos(${coord}.y * 3.14159)) * 0.5 + 0.5)`;
      ctx.lines.push(`  float ${v}_out = clamp((${expr} - 0.5) * ${contrast} + 0.5, 0.0, 1.0);`);
      ctx.portVars.set(`${nodeId}:out`, { varName: `${v}_out`, type: 'float' });
      break;
    }

    case 'checker': {
      const uv = resolveInput(ctx, nodeId, 'uv', 'vec2', uvExprDefault);
      const mode = String(p.mode ?? 'scanlines');
      const scale = fmtFloat(Number(p.scale ?? 32.0));
      const thick = fmtFloat(Number(p.thickness ?? 0.25));
      if (mode === 'checker') {
        ctx.lines.push(
          `  vec2 ${v}_c = floor((${uv}) * ${scale}); float ${v}_out = mod(${v}_c.x + ${v}_c.y, 2.0);`
        );
      } else if (mode === 'grid') {
        ctx.lines.push(
          `  vec2 ${v}_g = abs(fract((${uv}) * ${scale} - 0.5) - 0.5) * 2.0; float ${v}_out = step(1.0 - ${thick}, max(${v}_g.x, ${v}_g.y));`
        );
      } else {
        ctx.lines.push(
          `  float ${v}_out = smoothstep(0.5 - ${thick}, 0.5 + ${thick}, sin((${uv}).y * ${scale} * 3.14159) * 0.5 + 0.5);`
        );
      }
      ctx.portVars.set(`${nodeId}:out`, { varName: `${v}_out`, type: 'float' });
      break;
    }

    case 'gradient': {
      const t = resolveInput(ctx, nodeId, 't', 'float', `${uvExprDefault}.y`);
      const colA = hexToGlslVec3(String(p.colorA ?? '#0b1d45'));
      const colB = hexToGlslVec3(String(p.colorB ?? '#38bdf8'));
      const colC = hexToGlslVec3(String(p.colorC ?? '#f472b6'));
      const mid = fmtFloat(Math.max(0.05, Math.min(0.95, Number(p.midPoint ?? 0.5))));
      ctx.lines.push(`  float ${v}_t = clamp(${t}, 0.0, 1.0);`);
      ctx.lines.push(
        `  vec3 ${v}_color = ${v}_t < ${mid} ? mix(${colA}, ${colB}, ${v}_t / ${mid}) : mix(${colB}, ${colC}, (${v}_t - ${mid}) / (1.0 - ${mid}));`
      );
      ctx.portVars.set(`${nodeId}:color`, { varName: `${v}_color`, type: 'vec3' });
      break;
    }

    case 'math': {
      const a = resolveInput(ctx, nodeId, 'a', 'float', fmtFloat(Number(p.a ?? 1.0)));
      const b = resolveInput(ctx, nodeId, 'b', 'float', fmtFloat(Number(p.b ?? 1.0)));
      const op = String(p.op ?? 'mul');
      const clampOut = Boolean(p.clampOut ?? false);
      let expr = `(${a}) * (${b})`;
      switch (op) {
        case 'add': expr = `(${a}) + (${b})`; break;
        case 'sub': expr = `(${a}) - (${b})`; break;
        case 'mul': expr = `(${a}) * (${b})`; break;
        case 'div': expr = `(${a}) / max(abs(${b}), 0.0001)`; break;
        case 'pow': expr = `pow(max(${a}, 0.0), ${b})`; break;
        case 'min': expr = `min(${a}, ${b})`; break;
        case 'max': expr = `max(${a}, ${b})`; break;
        case 'mod': expr = `mod(${a}, max(abs(${b}), 0.0001))`; break;
        case 'step': expr = `step(${b}, ${a})`; break;
        case 'sin': expr = `sin(${a})`; break;
        case 'cos': expr = `cos(${a})`; break;
        case 'abs': expr = `abs(${a})`; break;
        case 'fract': expr = `fract(${a})`; break;
        case 'floor': expr = `floor(${a})`; break;
        case 'sqrt': expr = `sqrt(max(${a}, 0.0))`; break;
        case 'oneMinus': expr = `1.0 - (${a})`; break;
      }
      ctx.lines.push(`  float ${v}_out = ${clampOut ? `clamp(${expr}, 0.0, 1.0)` : expr};`);
      ctx.portVars.set(`${nodeId}:out`, { varName: `${v}_out`, type: 'float' });
      break;
    }

    case 'mix': {
      const a = resolveInput(ctx, nodeId, 'a', 'vec3', hexToGlslVec3(String(p.colorA ?? '#1e293b')));
      const b = resolveInput(ctx, nodeId, 'b', 'vec3', hexToGlslVec3(String(p.colorB ?? '#38e8ff')));
      const t = resolveInput(ctx, nodeId, 't', 'float', fmtFloat(Number(p.factor ?? 0.5)));
      ctx.lines.push(`  vec3 ${v}_out = mix(${a}, ${b}, clamp(${t}, 0.0, 1.0));`);
      ctx.portVars.set(`${nodeId}:out`, { varName: `${v}_out`, type: 'vec3' });
      break;
    }

    case 'smoothstep': {
      const x = resolveInput(ctx, nodeId, 'x', 'float', '0.5');
      const e0 = fmtFloat(Number(p.edge0 ?? 0.2));
      const e1 = fmtFloat(Number(p.edge1 ?? 0.8));
      ctx.lines.push(`  float ${v}_out = smoothstep(${e0}, ${e1}, ${x});`);
      ctx.portVars.set(`${nodeId}:out`, { varName: `${v}_out`, type: 'float' });
      break;
    }

    case 'remap': {
      const x = resolveInput(ctx, nodeId, 'x', 'float', '0.5');
      const inMin = fmtFloat(Number(p.inMin ?? 0));
      const inMax = fmtFloat(Number(p.inMax ?? 1));
      const outMin = fmtFloat(Number(p.outMin ?? 0));
      const outMax = fmtFloat(Number(p.outMax ?? 1));
      const clampOut = Boolean(p.clampOut ?? true);
      ctx.lines.push(`  float ${v}_n = ((${x}) - ${inMin}) / max(${inMax} - ${inMin}, 0.0001);`);
      ctx.lines.push(
        `  float ${v}_out = ${clampOut ? `mix(${outMin}, ${outMax}, clamp(${v}_n, 0.0, 1.0))` : `mix(${outMin}, ${outMax}, ${v}_n)`};`
      );
      ctx.portVars.set(`${nodeId}:out`, { varName: `${v}_out`, type: 'float' });
      break;
    }

    case 'combine': {
      const x = resolveInput(ctx, nodeId, 'x', 'float', fmtFloat(Number(p.x ?? 0)));
      const y = resolveInput(ctx, nodeId, 'y', 'float', fmtFloat(Number(p.y ?? 0)));
      const z = resolveInput(ctx, nodeId, 'z', 'float', fmtFloat(Number(p.z ?? 0)));
      ctx.lines.push(`  vec3 ${v}_vec3 = vec3(${x}, ${y}, ${z});`);
      ctx.portVars.set(`${nodeId}:vec3`, { varName: `${v}_vec3`, type: 'vec3' });
      ctx.portVars.set(`${nodeId}:vec2`, { varName: `${v}_vec3.xy`, type: 'vec2' });
      break;
    }

    case 'split': {
      const vec = resolveInput(ctx, nodeId, 'vec', 'vec3', 'vec3(0.0)');
      ctx.lines.push(`  vec3 ${v}_v = ${vec};`);
      ctx.portVars.set(`${nodeId}:x`, { varName: `${v}_v.x`, type: 'float' });
      ctx.portVars.set(`${nodeId}:y`, { varName: `${v}_v.y`, type: 'float' });
      ctx.portVars.set(`${nodeId}:z`, { varName: `${v}_v.z`, type: 'float' });
      break;
    }

    case 'vec_math': {
      const defA = `vec3(${fmtFloat(Number(p.ax ?? 0))}, ${fmtFloat(Number(p.ay ?? 1))}, ${fmtFloat(Number(p.az ?? 0))})`;
      const defB = `vec3(${fmtFloat(Number(p.bx ?? 1))}, ${fmtFloat(Number(p.by ?? 1))}, ${fmtFloat(Number(p.bz ?? 1))})`;
      const a = resolveInput(ctx, nodeId, 'a', 'vec3', defA);
      const b = resolveInput(ctx, nodeId, 'b', 'vec3', defB);
      const op = String(p.op ?? 'mul');
      let vecExpr = `(${a}) * (${b})`;
      let valExpr = `length(${v}_vec)`;
      switch (op) {
        case 'add': vecExpr = `(${a}) + (${b})`; break;
        case 'sub': vecExpr = `(${a}) - (${b})`; break;
        case 'mul': vecExpr = `(${a}) * (${b})`; break;
        case 'normalize': vecExpr = `normalize(${a})`; break;
        case 'cross': vecExpr = `cross(${a}, ${b})`; break;
        case 'reflect': vecExpr = `reflect(${a}, normalize(${b}))`; break;
        case 'dot':
          vecExpr = `vec3(dot(${a}, ${b}))`;
          valExpr = `dot(${a}, ${b})`;
          break;
        case 'distance':
          vecExpr = `vec3(distance(${a}, ${b}))`;
          valExpr = `distance(${a}, ${b})`;
          break;
      }
      ctx.lines.push(`  vec3 ${v}_vec = ${vecExpr};`);
      ctx.lines.push(`  float ${v}_val = ${valExpr};`);
      ctx.portVars.set(`${nodeId}:vec`, { varName: `${v}_vec`, type: 'vec3' });
      ctx.portVars.set(`${nodeId}:val`, { varName: `${v}_val`, type: 'float' });
      break;
    }

    case 'uv_transform': {
      const uv = resolveInput(ctx, nodeId, 'uv', 'vec2', uvExprDefault);
      const t = resolveInput(ctx, nodeId, 'time', 'float', 'uTime * uSpeed');
      const sx = fmtFloat(Number(p.scrollX ?? 0.15));
      const sy = fmtFloat(Number(p.scrollY ?? 0.05));
      const rot = fmtFloat((Number(p.rotation ?? 0) * Math.PI) / 180);
      const sc = fmtFloat(Number(p.scale ?? 1.0));
      ctx.lines.push(`  vec2 ${v}_c = (${uv} - 0.5) * ${sc};`);
      ctx.lines.push(`  float ${v}_ca = cos(${rot}); float ${v}_sa = sin(${rot});`);
      ctx.lines.push(
        `  vec2 ${v}_uv = vec2(${v}_c.x * ${v}_ca - ${v}_c.y * ${v}_sa, ${v}_c.x * ${v}_sa + ${v}_c.y * ${v}_ca) + 0.5 + vec2(${sx}, ${sy}) * (${t});`
      );
      ctx.portVars.set(`${nodeId}:uv`, { varName: `${v}_uv`, type: 'vec2' });
      break;
    }

    default:
      break;
  }

  ctx.visiting.delete(nodeId);
  ctx.emitted.add(nodeId);
}

export function compileShaderGraph(graph: ShaderGraphData): CompiledShaderResult {
  const nodesById = new Map<string, ShaderGraphNode>();
  for (const n of graph.nodes) nodesById.set(n.id, n);

  const edgesByTarget = new Map<string, ShaderGraphEdge>();
  for (const e of graph.edges) {
    edgesByTarget.set(`${e.toNode}:${e.toPort}`, e);
  }

  const outNode =
    graph.nodes.find((n) => n.type === 'pbr_output') ??
    graph.nodes.find((n) => n.type === 'unlit_output') ??
    null;

  const warnings: string[] = [];
  if (!outNode) {
    warnings.push('No PBR Output or Unlit Output node found in graph.');
    return {
      vertexShader: `varying vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}`,
      fragmentShader: `varying vec2 vUv;\nvoid main() {\n  gl_FragColor = vec4(vUv, 0.5, 1.0);\n}`,
      outputMode: 'unlit',
      transparent: false,
      textureId: null,
      usesTexture: false,
      warnings,
    };
  }

  const isPbr = outNode.type === 'pbr_output';

  // --- Compile Vertex Shader (optional vertexOffset subgraph) ---
  const vertCtx: CompileContext = {
    stage: 'vertex',
    nodesById,
    edgesByTarget,
    lines: [],
    emitted: new Set(),
    visiting: new Set(),
    portVars: new Map(),
    needsNoise: false,
    needsTexture: false,
    textureId: null,
    warnings,
  };

  const hasVertexOffset = edgesByTarget.has(`${outNode.id}:vertexOffset`);
  let vertexOffsetExpr = 'vec3(0.0)';
  if (hasVertexOffset) {
    vertexOffsetExpr = resolveInput(vertCtx, outNode.id, 'vertexOffset', 'vec3', 'vec3(0.0)');
  }

  const vertLines: string[] = [
    '// Compiled by LuBench Shader Graph v0.4 (Three.js / LuminaEngine compatible)',
    'uniform float uTime;',
    'uniform float uSpeed;',
    'uniform float uIntensity;',
    'uniform vec3 uColorA;',
    'uniform vec3 uColorB;',
    '',
    'varying vec2 vUv;',
    'varying vec3 vNormal;',
    'varying vec3 vWorldNormal;',
    'varying vec3 vWorldPos;',
    'varying vec3 vViewPos;',
  ];
  if (vertCtx.needsNoise) {
    vertLines.push(GLSL_NOISE_HELPERS);
  }
  vertLines.push('void main() {');
  vertLines.push('  vUv = uv;');
  vertLines.push(...vertCtx.lines);
  vertLines.push(`  vec3 displacedPos = position + (${vertexOffsetExpr});`);
  vertLines.push('  vec4 worldPos = modelMatrix * vec4(displacedPos, 1.0);');
  vertLines.push('  vWorldPos = worldPos.xyz;');
  vertLines.push('  vWorldNormal = normalize(mat3(modelMatrix) * normal);');
  vertLines.push('  vNormal = normalize(normalMatrix * normal);');
  vertLines.push('  vec4 mvPos = viewMatrix * worldPos;');
  vertLines.push('  vViewPos = -mvPos.xyz;');
  vertLines.push('  gl_Position = projectionMatrix * mvPos;');
  vertLines.push('}');

  // --- Compile Fragment Shader ---
  const fragCtx: CompileContext = {
    stage: 'fragment',
    nodesById,
    edgesByTarget,
    lines: [],
    emitted: new Set(),
    visiting: new Set(),
    portVars: new Map(),
    needsNoise: false,
    needsTexture: false,
    textureId: null,
    warnings,
  };

  const p = outNode.params;
  let fragFinalBlock = '';
  let transparent = false;

  if (isPbr) {
    const baseColor = resolveInput(
      fragCtx,
      outNode.id,
      'baseColor',
      'vec3',
      hexToGlslVec3(String(p.baseColor ?? '#cbd5e1'))
    );
    const metallic = resolveInput(
      fragCtx,
      outNode.id,
      'metallic',
      'float',
      fmtFloat(Number(p.metallic ?? 0.15))
    );
    const roughness = resolveInput(
      fragCtx,
      outNode.id,
      'roughness',
      'float',
      fmtFloat(Number(p.roughness ?? 0.35))
    );
    const emissive = resolveInput(
      fragCtx,
      outNode.id,
      'emissive',
      'vec3',
      hexToGlslVec3(String(p.emissive ?? '#000000'))
    );
    const emissiveStrength = fmtFloat(Number(p.emissiveStrength ?? 1.0));
    const ao = resolveInput(fragCtx, outNode.id, 'ao', 'float', fmtFloat(Number(p.ao ?? 1.0)));
    const alpha = resolveInput(
      fragCtx,
      outNode.id,
      'alpha',
      'float',
      fmtFloat(Number(p.alpha ?? 1.0))
    );
    const alphaClip = Number(p.alphaClip ?? 0.0);
    transparent = edgesByTarget.has(`${outNode.id}:alpha`) || Number(p.alpha ?? 1.0) < 0.99;

    fragFinalBlock = [
      `  vec3 sgBaseColor = ${baseColor};`,
      `  float sgMetallic = ${metallic};`,
      `  float sgRoughness = ${roughness};`,
      `  vec3 sgEmissive = (${emissive}) * ${emissiveStrength};`,
      `  float sgAo = clamp(${ao}, 0.0, 1.0);`,
      `  float sgAlpha = clamp(${alpha}, 0.0, 1.0);`,
      ...(alphaClip > 0.001 ? [`  if (sgAlpha < ${fmtFloat(alphaClip)}) discard;`] : []),
      `  vec3 N = normalize(vWorldNormal);`,
      `  if (!gl_FrontFacing) N = -N;`,
      `  vec3 V = normalize(cameraPosition - vWorldPos);`,
      `  vec3 finalRgb = lb_evalPBR(sgBaseColor, sgMetallic, sgRoughness, sgEmissive, sgAo, N, V);`,
      `  gl_FragColor = vec4(finalRgb, sgAlpha);`,
    ].join('\n');
  } else {
    const color = resolveInput(
      fragCtx,
      outNode.id,
      'color',
      'vec3',
      hexToGlslVec3(String(p.color ?? '#38e8ff'))
    );
    const alpha = resolveInput(
      fragCtx,
      outNode.id,
      'alpha',
      'float',
      fmtFloat(Number(p.alpha ?? 1.0))
    );
    const alphaClip = Number(p.alphaClip ?? 0.0);
    transparent = edgesByTarget.has(`${outNode.id}:alpha`) || Number(p.alpha ?? 1.0) < 0.99;

    fragFinalBlock = [
      `  vec3 sgColor = ${color};`,
      `  float sgAlpha = clamp(${alpha}, 0.0, 1.0);`,
      ...(alphaClip > 0.001 ? [`  if (sgAlpha < ${fmtFloat(alphaClip)}) discard;`] : []),
      `  gl_FragColor = vec4(sgColor, sgAlpha);`,
    ].join('\n');
  }

  const fragLines: string[] = [
    '// Compiled by LuBench Shader Graph v0.4 (Three.js / LuminaEngine compatible)',
    'uniform float uTime;',
    'uniform vec3 uColorA;',
    'uniform vec3 uColorB;',
    'uniform float uSpeed;',
    'uniform float uIntensity;',
    ...(fragCtx.needsTexture ? ['uniform sampler2D uTex0;'] : []),
    ...(isPbr
      ? [
          'uniform vec3 uLightDir;',
          'uniform vec3 uLightColor;',
          'uniform vec3 uAmbientColor;',
          'uniform float uEnvIntensity;',
        ]
      : []),
    '',
    'varying vec2 vUv;',
    'varying vec3 vNormal;',
    'varying vec3 vWorldNormal;',
    'varying vec3 vWorldPos;',
    'varying vec3 vViewPos;',
  ];

  if (fragCtx.needsNoise) {
    fragLines.push(GLSL_NOISE_HELPERS);
  }
  if (isPbr) {
    fragLines.push(GLSL_PBR_HELPERS);
  }

  fragLines.push('void main() {');
  fragLines.push(...fragCtx.lines);
  fragLines.push(fragFinalBlock);
  fragLines.push('}');

  return {
    vertexShader: vertLines.join('\n'),
    fragmentShader: fragLines.join('\n'),
    outputMode: isPbr ? 'pbr' : 'unlit',
    transparent,
    textureId: fragCtx.textureId,
    usesTexture: fragCtx.needsTexture,
    warnings,
  };
}

export interface ShaderGraphPreset {
  id: string;
  name: string;
  description: string;
  tags: string[];
  uniforms: {
    colorA: string;
    colorB: string;
    speed: number;
    intensity: number;
  };
  graph: ShaderGraphData;
}

export const SHADER_GRAPH_PRESETS: ShaderGraphPreset[] = [
  {
    id: 'sg_hologram',
    name: 'Hologram_Graph',
    description: 'Animated Fresnel hologram with scrolling sci-fi scanlines',
    tags: ['scifi', 'animated', 'vfx', 'unlit'],
    uniforms: { colorA: '#08203e', colorB: '#38f2ff', speed: 1.2, intensity: 1.35 },
    graph: {
      nodes: [
        { id: 'n_uv', type: 'uv', label: 'UV Coords', x: 30, y: 40, params: { tileX: 1, tileY: 1, offsetX: 0, offsetY: 0 } },
        { id: 'n_time', type: 'time', label: 'Time', x: 30, y: 170, params: { scale: 0.4, useSpeed: true } },
        { id: 'n_pan', type: 'uv_transform', label: 'UV Pan', x: 250, y: 70, params: { scrollX: 0, scrollY: -0.35, rotation: 0, scale: 1 } },
        { id: 'n_scan', type: 'checker', label: 'Scanlines', x: 470, y: 60, params: { mode: 'scanlines', scale: 36, thickness: 0.25 } },
        { id: 'n_fres', type: 'fresnel', label: 'Fresnel', x: 250, y: 240, params: { power: 2.3, bias: 0.05, invert: false } },
        { id: 'n_colA', type: 'uniform_color', label: 'uColorA', x: 250, y: 375, params: { slot: 'uColorA' } },
        { id: 'n_colB', type: 'uniform_color', label: 'uColorB', x: 250, y: 465, params: { slot: 'uColorB' } },
        { id: 'n_mix', type: 'mix', label: 'Rim Mix', x: 480, y: 310, params: { colorA: '#08203e', colorB: '#38f2ff', factor: 0.5 } },
        { id: 'n_boost', type: 'math', label: 'Scan Boost', x: 690, y: 120, params: { op: 'add', a: 0.55, b: 0.65, clampOut: false } },
        { id: 'n_mul', type: 'vec_math', label: 'Apply Scan', x: 710, y: 290, params: { op: 'mul', ax: 1, ay: 1, az: 1, bx: 1, by: 1, bz: 1 } },
        { id: 'n_out', type: 'unlit_output', label: 'Unlit Output', x: 940, y: 240, params: { color: '#38f2ff', alpha: 0.88, alphaClip: 0 } },
      ],
      edges: [
        { id: 'e1', fromNode: 'n_uv', fromPort: 'uv', toNode: 'n_pan', toPort: 'uv' },
        { id: 'e2', fromNode: 'n_time', fromPort: 'time', toNode: 'n_pan', toPort: 'time' },
        { id: 'e3', fromNode: 'n_pan', fromPort: 'uv', toNode: 'n_scan', toPort: 'uv' },
        { id: 'e4', fromNode: 'n_colA', fromPort: 'color', toNode: 'n_mix', toPort: 'a' },
        { id: 'e5', fromNode: 'n_colB', fromPort: 'color', toNode: 'n_mix', toPort: 'b' },
        { id: 'e6', fromNode: 'n_fres', fromPort: 'out', toNode: 'n_mix', toPort: 't' },
        { id: 'e7', fromNode: 'n_scan', fromPort: 'out', toNode: 'n_boost', toPort: 'a' },
        { id: 'e8', fromNode: 'n_mix', fromPort: 'out', toNode: 'n_mul', toPort: 'a' },
        { id: 'e9', fromNode: 'n_boost', fromPort: 'out', toNode: 'n_mul', toPort: 'b' },
        { id: 'e10', fromNode: 'n_mul', fromPort: 'vec', toNode: 'n_out', toPort: 'color' },
      ],
    },
  },
  {
    id: 'sg_energy_shield',
    name: 'Energy_Shield',
    description: 'Hex/cellular Voronoi force-field with glowing Fresnel rim',
    tags: ['scifi', 'vfx', 'animated', 'unlit'],
    uniforms: { colorA: '#0b2545', colorB: '#00f5d4', speed: 1.0, intensity: 1.5 },
    graph: {
      nodes: [
        { id: 'n_uv', type: 'uv', label: 'UV Coords', x: 30, y: 50, params: { tileX: 2, tileY: 2, offsetX: 0, offsetY: 0 } },
        { id: 'n_time', type: 'time', label: 'Time', x: 30, y: 185, params: { scale: 0.35, useSpeed: true } },
        { id: 'n_pan', type: 'uv_transform', label: 'UV Pan', x: 240, y: 80, params: { scrollX: 0.12, scrollY: 0.22, rotation: 15, scale: 1.0 } },
        { id: 'n_cell', type: 'noise', label: 'Cellular Grid', x: 460, y: 80, params: { mode: 'cellular', scale: 5.5, octaves: 3, contrast: 1.3 } },
        { id: 'n_fres', type: 'fresnel', label: 'Shield Rim', x: 460, y: 260, params: { power: 2.0, bias: 0.08, invert: false } },
        { id: 'n_add', type: 'math', label: 'Rim + Cells', x: 685, y: 170, params: { op: 'max', a: 0, b: 0, clampOut: true } },
        { id: 'n_ramp', type: 'gradient', label: 'Energy Ramp', x: 685, y: 320, params: { colorA: '#051937', colorB: '#00b4d8', colorC: '#90f1ef', midPoint: 0.55 } },
        { id: 'n_out', type: 'unlit_output', label: 'Unlit Output', x: 920, y: 220, params: { color: '#00f5d4', alpha: 0.85, alphaClip: 0 } },
      ],
      edges: [
        { id: 'e1', fromNode: 'n_uv', fromPort: 'uv', toNode: 'n_pan', toPort: 'uv' },
        { id: 'e2', fromNode: 'n_time', fromPort: 'time', toNode: 'n_pan', toPort: 'time' },
        { id: 'e3', fromNode: 'n_pan', fromPort: 'uv', toNode: 'n_cell', toPort: 'uv' },
        { id: 'e4', fromNode: 'n_cell', fromPort: 'out', toNode: 'n_add', toPort: 'a' },
        { id: 'e5', fromNode: 'n_fres', fromPort: 'out', toNode: 'n_add', toPort: 'b' },
        { id: 'e6', fromNode: 'n_add', fromPort: 'out', toNode: 'n_ramp', toPort: 't' },
        { id: 'e7', fromNode: 'n_ramp', fromPort: 'color', toNode: 'n_out', toPort: 'color' },
        { id: 'e8', fromNode: 'n_add', fromPort: 'out', toNode: 'n_out', toPort: 'alpha' },
      ],
    },
  },
  {
    id: 'sg_iridescent_pbr',
    name: 'PBR_Iridescent_Metal',
    description: 'Physically-based pearlescent car/chameleon metal driven by Fresnel',
    tags: ['pbr', 'metal', 'car'],
    uniforms: { colorA: '#2b2d83', colorB: '#ff4ecd', speed: 1.0, intensity: 1.0 },
    graph: {
      nodes: [
        { id: 'n_fres', type: 'fresnel', label: 'View Fresnel', x: 80, y: 90, params: { power: 1.8, bias: 0.0, invert: false } },
        { id: 'n_ramp', type: 'gradient', label: 'Chameleon Coat', x: 330, y: 80, params: { colorA: '#1d4ed8', colorB: '#a855f7', colorC: '#22d3ee', midPoint: 0.5 } },
        { id: 'n_metal', type: 'float', label: 'Metallic', x: 330, y: 245, params: { value: 0.92 } },
        { id: 'n_rough', type: 'float', label: 'Roughness', x: 330, y: 345, params: { value: 0.16 } },
        { id: 'n_pbr', type: 'pbr_output', label: 'PBR Output', x: 640, y: 140, params: { baseColor: '#ffffff', metallic: 0.92, roughness: 0.16, emissive: '#000000', emissiveStrength: 0.35, ao: 1.0, alpha: 1.0, alphaClip: 0 } },
      ],
      edges: [
        { id: 'e1', fromNode: 'n_fres', fromPort: 'out', toNode: 'n_ramp', toPort: 't' },
        { id: 'e2', fromNode: 'n_ramp', fromPort: 'color', toNode: 'n_pbr', toPort: 'baseColor' },
        { id: 'e3', fromNode: 'n_metal', fromPort: 'value', toNode: 'n_pbr', toPort: 'metallic' },
        { id: 'e4', fromNode: 'n_rough', fromPort: 'value', toNode: 'n_pbr', toPort: 'roughness' },
      ],
    },
  },
  {
    id: 'sg_mossy_rock',
    name: 'PBR_Mossy_Stone',
    description: 'World-space top-facing moss blended over procedural FBM rock',
    tags: ['pbr', 'organic', 'architectural'],
    uniforms: { colorA: '#5c636e', colorB: '#3e7a38', speed: 1.0, intensity: 1.0 },
    graph: {
      nodes: [
        { id: 'n_geo', type: 'normal_world', label: 'World Normal', x: 40, y: 60, params: {} },
        { id: 'n_split', type: 'split', label: 'Normal Y (Up)', x: 250, y: 60, params: {} },
        { id: 'n_noise', type: 'noise', label: 'FBM Rock', x: 250, y: 220, params: { mode: 'fbm', scale: 7.0, octaves: 5, contrast: 1.4 } },
        { id: 'n_maskMul', type: 'math', label: 'Up * Noise', x: 470, y: 120, params: { op: 'mul', a: 1, b: 1, clampOut: true } },
        { id: 'n_smooth', type: 'smoothstep', label: 'Moss Mask', x: 670, y: 120, params: { edge0: 0.22, edge1: 0.58 } },
        { id: 'n_stone', type: 'color', label: 'Stone Color', x: 470, y: 280, params: { color: '#5b616b' } },
        { id: 'n_moss', type: 'color', label: 'Moss Color', x: 470, y: 380, params: { color: '#3b7335' } },
        { id: 'n_mix', type: 'mix', label: 'Blend Albedo', x: 700, y: 280, params: { colorA: '#5b616b', colorB: '#3b7335', factor: 0.5 } },
        { id: 'n_rough', type: 'remap', label: 'Roughness Map', x: 690, y: 430, params: { inMin: 0, inMax: 1, outMin: 0.55, outMax: 0.92, clampOut: true } },
        { id: 'n_pbr', type: 'pbr_output', label: 'PBR Output', x: 940, y: 230, params: { baseColor: '#666666', metallic: 0.02, roughness: 0.78, emissive: '#000000', emissiveStrength: 1.0, ao: 1.0, alpha: 1.0, alphaClip: 0 } },
      ],
      edges: [
        { id: 'e1', fromNode: 'n_geo', fromPort: 'normal', toNode: 'n_split', toPort: 'vec' },
        { id: 'e2', fromNode: 'n_split', fromPort: 'y', toNode: 'n_maskMul', toPort: 'a' },
        { id: 'e3', fromNode: 'n_noise', fromPort: 'out', toNode: 'n_maskMul', toPort: 'b' },
        { id: 'e4', fromNode: 'n_maskMul', fromPort: 'out', toNode: 'n_smooth', toPort: 'x' },
        { id: 'e5', fromNode: 'n_stone', fromPort: 'color', toNode: 'n_mix', toPort: 'a' },
        { id: 'e6', fromNode: 'n_moss', fromPort: 'color', toNode: 'n_mix', toPort: 'b' },
        { id: 'e7', fromNode: 'n_smooth', fromPort: 'out', toNode: 'n_mix', toPort: 't' },
        { id: 'e8', fromNode: 'n_noise', fromPort: 'out', toNode: 'n_rough', toPort: 'x' },
        { id: 'e9', fromNode: 'n_mix', fromPort: 'out', toNode: 'n_pbr', toPort: 'baseColor' },
        { id: 'e10', fromNode: 'n_rough', fromPort: 'out', toNode: 'n_pbr', toPort: 'roughness' },
      ],
    },
  },
  {
    id: 'sg_ocean_wave',
    name: 'PBR_Ocean_Wave',
    description: 'Animated vertex displacement waves with glossy Fresnel water PBR',
    tags: ['pbr', 'animated', 'organic'],
    uniforms: { colorA: '#083b66', colorB: '#48cae4', speed: 1.2, intensity: 1.0 },
    graph: {
      nodes: [
        { id: 'n_uv', type: 'uv', label: 'UV Coords', x: 30, y: 60, params: { tileX: 2, tileY: 2, offsetX: 0, offsetY: 0 } },
        { id: 'n_time', type: 'time', label: 'Time', x: 30, y: 190, params: { scale: 0.45, useSpeed: true } },
        { id: 'n_pan', type: 'uv_transform', label: 'Wave Scroll', x: 240, y: 80, params: { scrollX: 0.25, scrollY: 0.12, rotation: 0, scale: 1 } },
        { id: 'n_wave', type: 'noise', label: 'Wave Height', x: 450, y: 80, params: { mode: 'wave', scale: 4.0, octaves: 3, contrast: 1.0 } },
        { id: 'n_amp', type: 'math', label: 'Wave Amp', x: 650, y: 80, params: { op: 'mul', a: 1, b: 0.08, clampOut: false } },
        { id: 'n_disp', type: 'combine', label: 'Y Offset', x: 840, y: 80, params: { x: 0, y: 0, z: 0 } },
        { id: 'n_fres', type: 'fresnel', label: 'Water Fresnel', x: 450, y: 270, params: { power: 2.6, bias: 0.04, invert: false } },
        { id: 'n_col', type: 'gradient', label: 'Water Depth', x: 670, y: 270, params: { colorA: '#042a4a', colorB: '#0077b6', colorC: '#90e0ef', midPoint: 0.55 } },
        { id: 'n_pbr', type: 'pbr_output', label: 'PBR Output', x: 1050, y: 200, params: { baseColor: '#0077b6', metallic: 0.1, roughness: 0.1, emissive: '#000000', emissiveStrength: 1.0, ao: 1.0, alpha: 0.94, alphaClip: 0 } },
      ],
      edges: [
        { id: 'e1', fromNode: 'n_uv', fromPort: 'uv', toNode: 'n_pan', toPort: 'uv' },
        { id: 'e2', fromNode: 'n_time', fromPort: 'time', toNode: 'n_pan', toPort: 'time' },
        { id: 'e3', fromNode: 'n_pan', fromPort: 'uv', toNode: 'n_wave', toPort: 'uv' },
        { id: 'e4', fromNode: 'n_wave', fromPort: 'out', toNode: 'n_amp', toPort: 'a' },
        { id: 'e5', fromNode: 'n_amp', fromPort: 'out', toNode: 'n_disp', toPort: 'y' },
        { id: 'e6', fromNode: 'n_fres', fromPort: 'out', toNode: 'n_col', toPort: 't' },
        { id: 'e7', fromNode: 'n_col', fromPort: 'color', toNode: 'n_pbr', toPort: 'baseColor' },
        { id: 'e8', fromNode: 'n_disp', fromPort: 'vec3', toNode: 'n_pbr', toPort: 'vertexOffset' },
      ],
    },
  },
  {
    id: 'sg_dissolve_burn',
    name: 'Dissolve_Burn',
    description: 'Animated FBM noise dissolve with glowing ember burn edge',
    tags: ['vfx', 'animated', 'emissive', 'unlit'],
    uniforms: { colorA: '#1c1917', colorB: '#ff6b00', speed: 0.8, intensity: 1.8 },
    graph: {
      nodes: [
        { id: 'n_noise', type: 'noise', label: 'FBM Noise', x: 60, y: 70, params: { mode: 'fbm', scale: 5.5, octaves: 4, contrast: 1.25 } },
        { id: 'n_time', type: 'time', label: 'Pulse Time', x: 60, y: 240, params: { scale: 0.7, useSpeed: true } },
        { id: 'n_sub', type: 'math', label: 'Noise - Threshold', x: 300, y: 150, params: { op: 'sub', a: 1, b: 0.5, clampOut: false } },
        { id: 'n_edge', type: 'smoothstep', label: 'Ember Band', x: 520, y: 90, params: { edge0: 0.0, edge1: 0.14 } },
        { id: 'n_ramp', type: 'gradient', label: 'Burn Gradient', x: 740, y: 90, params: { colorA: '#ffdd00', colorB: '#ff4800', colorC: '#242429', midPoint: 0.4 } },
        { id: 'n_alpha', type: 'smoothstep', label: 'Alpha Cut', x: 520, y: 250, params: { edge0: 0.0, edge1: 0.03 } },
        { id: 'n_out', type: 'unlit_output', label: 'Unlit Output', x: 980, y: 170, params: { color: '#ff6b00', alpha: 1.0, alphaClip: 0.05 } },
      ],
      edges: [
        { id: 'e1', fromNode: 'n_noise', fromPort: 'out', toNode: 'n_sub', toPort: 'a' },
        { id: 'e2', fromNode: 'n_time', fromPort: 'sin', toNode: 'n_sub', toPort: 'b' },
        { id: 'e3', fromNode: 'n_sub', fromPort: 'out', toNode: 'n_edge', toPort: 'x' },
        { id: 'e4', fromNode: 'n_edge', fromPort: 'out', toNode: 'n_ramp', toPort: 't' },
        { id: 'e5', fromNode: 'n_sub', fromPort: 'out', toNode: 'n_alpha', toPort: 'x' },
        { id: 'e6', fromNode: 'n_ramp', fromPort: 'color', toNode: 'n_out', toPort: 'color' },
        { id: 'e7', fromNode: 'n_alpha', fromPort: 'out', toNode: 'n_out', toPort: 'alpha' },
      ],
    },
  },
];

