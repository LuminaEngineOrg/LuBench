export interface ShaderPreset {
  name: string;
  vertexShader: string;
  fragmentShader: string;
  uniforms: {
    colorA: string;
    colorB: string;
    speed: number;
    intensity: number;
  };
}

const DEFAULT_VERTEX = `varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;

void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mvPos.xyz;
  gl_Position = projectionMatrix * mvPos;
}`;

export const SHADER_PRESETS: ShaderPreset[] = [
  {
    name: 'Hologram_Scan',
    vertexShader: DEFAULT_VERTEX,
    fragmentShader: `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uIntensity;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;

void main() {
  vec3 viewDir = normalize(vViewPos);
  float fresnel = pow(1.0 - abs(dot(normalize(vNormal), viewDir)), 2.2);
  float scan = sin(vUv.y * 45.0 - uTime * uSpeed * 5.0) * 0.5 + 0.5;
  float pulse = 0.75 + 0.25 * sin(uTime * uSpeed * 2.0);
  vec3 col = mix(uColorA, uColorB, fresnel) * (0.65 + scan * 0.45 * uIntensity) * pulse;
  gl_FragColor = vec4(col, 0.92);
}`,
    uniforms: {
      colorA: '#0a2540',
      colorB: '#38e8ff',
      speed: 1.2,
      intensity: 1.1,
    },
  },
  {
    name: 'Plasma_Wave',
    vertexShader: `uniform float uTime;
uniform float uSpeed;
uniform float uIntensity;

varying vec2 vUv;
varying vec3 vNormal;

void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vec3 displaced = position + normal * (sin(position.y * 5.0 + uTime * uSpeed * 2.5) * 0.05 * uIntensity);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}`,
    fragmentShader: `uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSpeed;
uniform float uIntensity;

varying vec2 vUv;
varying vec3 vNormal;

void main() {
  float t = uTime * uSpeed;
  float wave = sin(vUv.x * 10.0 + t) + cos(vUv.y * 10.0 - t * 1.3);
  wave = (wave * 0.25 + 0.5) * uIntensity;
  vec3 col = mix(uColorA, uColorB, clamp(wave, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`,
    uniforms: {
      colorA: '#5118ff',
      colorB: '#ff52a8',
      speed: 1.0,
      intensity: 1.0,
    },
  },
  {
    name: 'Toon_Rim',
    vertexShader: DEFAULT_VERTEX,
    fragmentShader: `uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uIntensity;

varying vec3 vNormal;
varying vec3 vViewPos;

void main() {
  vec3 n = normalize(vNormal);
  vec3 lightDir = normalize(vec3(0.6, 0.85, 0.5));
  float ndl = dot(n, lightDir);
  float band = ndl > 0.55 ? 1.0 : (ndl > 0.1 ? 0.62 : 0.28);

  vec3 viewDir = normalize(vViewPos);
  float rim = smoothstep(0.6, 0.95, 1.0 - max(dot(n, viewDir), 0.0));

  vec3 col = uColorA * band + uColorB * rim * uIntensity;
  gl_FragColor = vec4(col, 1.0);
}`,
    uniforms: {
      colorA: '#ff7849',
      colorB: '#fff0b3',
      speed: 1.0,
      intensity: 0.75,
    },
  },
];

