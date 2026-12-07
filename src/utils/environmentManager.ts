import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export type HdriPresetId =
  | 'studio_softbox'
  | 'daylight_sky'
  | 'sunset_golden'
  | 'neon_garage'
  | 'warehouse'
  | 'night_moon'
  | 'custom'
  | 'none';

export type ToneMappingId = 'aces' | 'agx' | 'neutral' | 'reinhard' | 'none';

export interface HdriPresetMeta {
  id: Exclude<HdriPresetId, 'custom'>;
  label: string;
  description: string;
  swatch: string;
  bgColor: string;
}

export const HDRI_PRESETS: HdriPresetMeta[] = [
  {
    id: 'studio_softbox',
    label: 'Studio Softbox',
    description: 'Neutral softbox panels for accurate PBR inspection',
    swatch: 'linear-gradient(135deg, #f8fafc 0%, #94a3b8 55%, #1e293b 100%)',
    bgColor: '#1b202b',
  },
  {
    id: 'daylight_sky',
    label: 'Outdoor Daylight',
    description: 'Clear azure sky with warm overhead sun and ground bounce',
    swatch: 'linear-gradient(180deg, #38bdf8 0%, #bae6fd 52%, #9a8c72 100%)',
    bgColor: '#7eb6e6',
  },
  {
    id: 'sunset_golden',
    label: 'Golden Sunset',
    description: 'Warm amber horizon with violet twilight zenith',
    swatch: 'linear-gradient(180deg, #3b2667 0%, #f97316 58%, #291829 100%)',
    bgColor: '#2d1c2e',
  },
  {
    id: 'neon_garage',
    label: 'Cyber Neon Garage',
    description: 'High-contrast cyan & magenta LED light tubes on dark bay',
    swatch: 'linear-gradient(135deg, #06b6d4 0%, #111827 50%, #ec4899 100%)',
    bgColor: '#0e111b',
  },
  {
    id: 'warehouse',
    label: 'Industrial Loft',
    description: 'Warm overhead skylights with cool concrete floor reflections',
    swatch: 'linear-gradient(180deg, #fde68a 0%, #475569 55%, #1f2937 100%)',
    bgColor: '#232730',
  },
  {
    id: 'night_moon',
    label: 'Moonlit Night',
    description: 'Deep indigo sky with crisp silver moonlight rim',
    swatch: 'linear-gradient(180deg, #0f172a 0%, #1e3a5f 55%, #090d16 100%)',
    bgColor: '#0b101d',
  },
  {
    id: 'none',
    label: 'None (Lights Only)',
    description: 'Disable image-based environment lighting',
    swatch: 'linear-gradient(135deg, #27272a 0%, #18181b 100%)',
    bgColor: '#151821',
  },
];

export const TONE_MAPPING_OPTIONS: { id: ToneMappingId; label: string; threeMode: THREE.ToneMapping }[] = [
  { id: 'aces', label: 'ACES Filmic', threeMode: THREE.ACESFilmicToneMapping },
  { id: 'agx', label: 'AgX', threeMode: THREE.AgXToneMapping },
  { id: 'neutral', label: 'PBR Neutral', threeMode: THREE.NeutralToneMapping },
  { id: 'reinhard', label: 'Reinhard', threeMode: THREE.ReinhardToneMapping },
  { id: 'none', label: 'None (Linear)', threeMode: THREE.NoToneMapping },
];

export function resolveThreeToneMapping(id: ToneMappingId): THREE.ToneMapping {
  return TONE_MAPPING_OPTIONS.find((t) => t.id === id)?.threeMode ?? THREE.ACESFilmicToneMapping;
}

/**
 * Generates an HDR-intensity procedural virtual environment scene and bakes it
 * into a PMREM cubemap texture using Three.js PMREMGenerator.
 * Works 100% offline with zero network dependencies while providing crisp
 * specular reflections & diffuse IBL for metallic / rough PBR materials.
 */
function buildProceduralEnvScene(preset: Exclude<HdriPresetId, 'custom' | 'none'>): THREE.Scene {
  const envScene = new THREE.Scene();

  const addPanel = (
    w: number,
    h: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
    colorHex: number,
    intensity: number
  ) => {
    const col = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
  };

  const addSkyDome = (topHex: number, horizonHex: number, bottomHex: number, brightness = 1.0) => {
    const skyGeo = new THREE.SphereGeometry(40, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: new THREE.Color(topHex).multiplyScalar(brightness) },
        uHorizon: { value: new THREE.Color(horizonHex).multiplyScalar(brightness) },
        uBottom: { value: new THREE.Color(bottomHex).multiplyScalar(brightness) },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uBottom;
        varying vec3 vWorldDir;
        void main() {
          float y = vWorldDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uTop, pow(clamp(y, 0.0, 1.0), 0.65))
            : mix(uHorizon, uBottom, pow(clamp(-y, 0.0, 1.0), 0.7));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));
  };

  const addSunDisc = (dir: [number, number, number], radius: number, colorHex: number, intensity: number) => {
    const v = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize().multiplyScalar(28);
    const col = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 16, 12),
      new THREE.MeshBasicMaterial({ color: col })
    );
    mesh.position.copy(v);
    envScene.add(mesh);
  };

  if (preset === 'studio_softbox') {
    addSkyDome(0x2d3544, 0x1b212c, 0x11141b, 1.0);
    // Overhead softbox
    addPanel(14, 14, [0, 14, 0], [0, 0, 0], 0xffffff, 3.6);
    // Warm key softbox (right front)
    addPanel(10, 8, [13, 6, 10], [0, 0, 0], 0xfff5e8, 4.4);
    // Cool fill softbox (left)
    addPanel(12, 8, [-14, 4, 4], [0, 0, 0], 0xd4e8ff, 2.5);
    // Crisp back rim strip
    addPanel(16, 3.5, [-2, 8, -14], [0, 0, 0], 0x8cc8ff, 3.2);
    // Floor subtle bounce
    addPanel(20, 20, [0, -10, 0], [0, 0, 0], 0x2f3747, 0.9);
  } else if (preset === 'daylight_sky') {
    addSkyDome(0x2878d8, 0xbfe2ff, 0x6f6759, 1.35);
    addSunDisc([0.55, 0.72, 0.42], 3.2, 0xfff6dc, 12.0);
    // Soft cloud patches
    addPanel(18, 7, [-12, 13, -6], [0, 0, 0], 0xeef7ff, 2.2);
    addPanel(14, 6, [8, 12, -14], [0, 0, 0], 0xf5faff, 1.9);
  } else if (preset === 'sunset_golden') {
    addSkyDome(0x261d4a, 0xf27b35, 0x261a24, 1.15);
    addSunDisc([0.88, 0.16, 0.44], 3.6, 0xff9a3c, 11.5);
    addPanel(18, 6, [15, 2.5, 8], [0, 0, 0], 0xff7636, 3.2);
    addPanel(16, 8, [-14, 7, -10], [0, 0, 0], 0x8a64d6, 1.8);
  } else if (preset === 'neon_garage') {
    addSkyDome(0x0b0e18, 0x101423, 0x070910, 0.9);
    // Overhead cyan LED tube array
    addPanel(18, 1.3, [0, 12, 4], [0, 0, 0], 0x00f0ff, 6.5);
    addPanel(18, 1.3, [0, 12, -4], [0, 0, 0], 0x00d4ff, 5.5);
    // Magenta side accent strip
    addPanel(16, 2.0, [-14, 4, 2], [0, 0, 0], 0xff28b8, 6.0);
    // Warm amber rear floor rim
    addPanel(14, 1.6, [14, 3.5, -5], [0, 0, 0], 0xffb347, 4.2);
    // Subtle neutral center fill
    addPanel(8, 5, [6, 9, 12], [0, 0, 0], 0xcbe8ff, 2.2);
  } else if (preset === 'warehouse') {
    addSkyDome(0x232832, 0x2c3038, 0x181b20, 1.0);
    // Three industrial skylights
    addPanel(7, 14, [-7, 14, 0], [-7, 0, 0], 0xfff1d6, 4.8);
    addPanel(7, 14, [7, 14, 0], [7, 0, 0], 0xfff1d6, 4.8);
    addPanel(10, 5, [0, 6, 16], [0, 0, 0], 0x9ec5ff, 3.0);
    addPanel(12, 4, [15, 5, -8], [0, 0, 0], 0xffcf96, 2.4);
  } else if (preset === 'night_moon') {
    addSkyDome(0x091021, 0x162542, 0x070a12, 1.0);
    addSunDisc([-0.45, 0.65, -0.6], 2.2, 0xb8d9ff, 7.5);
    addPanel(14, 6, [12, 5, 10], [0, 0, 0], 0x3b609e, 1.8);
    addPanel(10, 4, [-12, 2, 10], [0, 0, 0], 0x2a4575, 1.4);
  }

  return envScene;
}

function disposeEnvScene(envScene: THREE.Scene) {
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
}

export class EnvironmentManager {
  private pmrem: THREE.PMREMGenerator;
  private cache = new Map<string, THREE.WebGLRenderTarget>();
  private customTarget: THREE.WebGLRenderTarget | null = null;
  private customKey: string | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
  }

  getPresetEnvironment(preset: HdriPresetId): THREE.Texture | null {
    if (preset === 'none') return null;
    if (preset === 'custom') {
      return this.customTarget ? this.customTarget.texture : this.getPresetEnvironment('studio_softbox');
    }
    const existing = this.cache.get(preset);
    if (existing) return existing.texture;

    const envScene = buildProceduralEnvScene(preset);
    const rt = this.pmrem.fromScene(envScene, 0.025);
    disposeEnvScene(envScene);
    this.cache.set(preset, rt);
    return rt.texture;
  }

  async loadCustomHdri(sourceUrl: string, isHdrBinary: boolean): Promise<THREE.Texture> {
    if (this.customKey === sourceUrl && this.customTarget) {
      return this.customTarget.texture;
    }

    const rawTex = await new Promise<THREE.Texture>((resolve, reject) => {
      if (isHdrBinary) {
        const loader = new RGBELoader();
        loader.load(
          sourceUrl,
          (tex) => {
            tex.mapping = THREE.EquirectangularReflectionMapping;
            resolve(tex);
          },
          undefined,
          (err) => reject(err)
        );
      } else {
        const loader = new THREE.TextureLoader();
        loader.load(
          sourceUrl,
          (tex) => {
            tex.mapping = THREE.EquirectangularReflectionMapping;
            tex.colorSpace = THREE.SRGBColorSpace;
            resolve(tex);
          },
          undefined,
          (err) => reject(err)
        );
      }
    });

    const rt = this.pmrem.fromEquirectangular(rawTex);
    rawTex.dispose();

    if (this.customTarget) this.customTarget.dispose();
    this.customTarget = rt;
    this.customKey = sourceUrl;
    return rt.texture;
  }

  dispose() {
    for (const rt of this.cache.values()) {
      rt.dispose();
    }
    this.cache.clear();
    if (this.customTarget) {
      this.customTarget.dispose();
      this.customTarget = null;
    }
    this.pmrem.dispose();
  }
}

