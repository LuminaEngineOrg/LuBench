import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ArrowDown,
  ArrowUp,
  Brush,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal,
  Layers,
  PaintBucket,
  Pipette,
  Plus,
  Shield,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { ResizableLayout } from '../../components/ResizableLayout';
import { buildGeometryForObject } from '../../utils/exporters';
import { deriveNormalAndRoughnessFromCanvas } from '../../utils/proceduralTextures';

type BlendMode = 'source-over' | 'multiply' | 'screen' | 'overlay' | 'lighter' | 'darken' | 'lighten';
type PaintChannel = 'albedo' | 'roughness' | 'metalness' | 'emissive';

interface PaintLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  hasMask: boolean;
  albedoCanvas: HTMLCanvasElement;
  roughnessCanvas: HTMLCanvasElement;
  metalnessCanvas: HTMLCanvasElement;
  emissiveCanvas: HTMLCanvasElement;
  maskCanvas: HTMLCanvasElement;
}

const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'lighter', label: 'Add (Linear Dodge)' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
];

function makeCanvas(size: number, fill?: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  if (fill) {
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, size, size);
  }
  return c;
}

function createLayer(size: number, name: string, fillAlbedo?: string): PaintLayer {
  return {
    id: `lyr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    visible: true,
    opacity: 1,
    blendMode: 'source-over',
    hasMask: false,
    albedoCanvas: makeCanvas(size, fillAlbedo),
    roughnessCanvas: makeCanvas(size),
    metalnessCanvas: makeCanvas(size),
    emissiveCanvas: makeCanvas(size),
    maskCanvas: makeCanvas(size, '#ffffff'),
  };
}

export const Texture3DPaintPanel: React.FC = () => {
  const {
    objects,
    selectedObjectId,
    selectObject,
    textures,
    ensurePaintTextureForObject,
    updateTexture,
    setStatusMessage,
  } = useStudioStore();

  const targetObj = objects.find((o) => o.id === selectedObjectId) ?? objects[0] ?? null;

  const [texSize] = useState(512);
  const [layers, setLayers] = useState<PaintLayer[]>(() => [
    createLayer(512, 'Base Coat', '#8a95a8'),
    createLayer(512, 'Paint Layer 1'),
  ]);
  const [activeLayerId, setActiveLayerId] = useState<string>(() => layers[1]?.id ?? layers[0].id);
  const [editingMask, setEditingMask] = useState(false);

  const [channel, setChannel] = useState<PaintChannel>('albedo');
  const [brushColor, setBrushColor] = useState('#ff4f5e');
  const [brushScalar, setBrushScalar] = useState(0.25);
  const [brushSize, setBrushSize] = useState(22);
  const [brushHardness, setBrushHardness] = useState(0.65);
  const [brushOpacity, setBrushOpacity] = useState(0.9);
  const [tool, setTool] = useState<'brush' | 'eraser' | 'eyedropper'>('brush');
  const [symX, setSymX] = useState(true);
  const [symY, setSymY] = useState(false);
  const [symZ, setSymZ] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const paintingRef = useRef(false);
  const lastUVMapRef = useRef<Map<string, THREE.Vector2>>(new Map());

  // Composite output canvases driving live Three.js CanvasTextures
  const compAlbedoRef = useRef<HTMLCanvasElement>(makeCanvas(texSize, '#8a95a8'));
  const compRoughRef = useRef<HTMLCanvasElement>(makeCanvas(texSize, '#999999'));
  const compMetalRef = useRef<HTMLCanvasElement>(makeCanvas(texSize, '#000000'));
  const compEmissiveRef = useRef<HTMLCanvasElement>(makeCanvas(texSize, '#000000'));
  const tempMaskCompRef = useRef<HTMLCanvasElement>(makeCanvas(texSize));

  const texAlbedoRef = useRef<THREE.CanvasTexture | null>(null);
  const texRoughRef = useRef<THREE.CanvasTexture | null>(null);
  const texMetalRef = useRef<THREE.CanvasTexture | null>(null);
  const texEmissiveRef = useRef<THREE.CanvasTexture | null>(null);

  const layersRef = useRef(layers);
  layersRef.current = layers;
  const stateRef = useRef({
    activeLayerId,
    editingMask,
    channel,
    brushColor,
    brushScalar,
    brushSize,
    brushHardness,
    brushOpacity,
    tool,
    symX,
    symY,
    symZ,
    targetObjId: targetObj?.id ?? null,
  });
  stateRef.current = {
    activeLayerId,
    editingMask,
    channel,
    brushColor,
    brushScalar,
    brushSize,
    brushHardness,
    brushOpacity,
    tool,
    symX,
    symY,
    symZ,
    targetObjId: targetObj?.id ?? null,
  };

  // Load existing object texture into Base Coat layer when switching objects
  useEffect(() => {
    if (!targetObj) return;
    const base = createLayer(texSize, 'Base Coat', targetObj.material.color || '#cccccc');
    const paint = createLayer(texSize, 'Detail Layer');
    const existingTex = targetObj.material.textureId
      ? textures.find((t) => t.id === targetObj.material.textureId)
      : null;

    const loadInto = (url: string | undefined, canvas: HTMLCanvasElement, done?: () => void) => {
      if (!url) return;
      const img = new Image();
      img.onload = () => {
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        done?.();
      };
      img.src = url;
    };

    setLayers([base, paint]);
    setActiveLayerId(paint.id);
    setEditingMask(false);

    if (existingTex) {
      loadInto(existingTex.albedoDataUrl, base.albedoCanvas, () => compositeAllLayers());
      loadInto(existingTex.roughnessDataUrl, base.roughnessCanvas, () => compositeAllLayers());
      loadInto(existingTex.metalnessDataUrl, base.metalnessCanvas, () => compositeAllLayers());
      loadInto(existingTex.emissiveDataUrl, base.emissiveCanvas, () => compositeAllLayers());
    } else {
      setTimeout(() => compositeAllLayers(), 10);
    }
  }, [targetObj?.id]);

  const compositeChannel = (
    outCanvas: HTMLCanvasElement,
    baseFill: string,
    pick: (l: PaintLayer) => HTMLCanvasElement
  ) => {
    const ctx = outCanvas.getContext('2d')!;
    const w = outCanvas.width;
    const h = outCanvas.height;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = baseFill;
    ctx.fillRect(0, 0, w, h);

    const tmp = tempMaskCompRef.current;
    const tCtx = tmp.getContext('2d')!;

    for (const layer of layersRef.current) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const src = pick(layer);

      ctx.save();
      ctx.globalCompositeOperation = layer.blendMode;
      ctx.globalAlpha = layer.opacity;

      if (layer.hasMask) {
        // Apply grayscale mask (luminance -> alpha) onto temp buffer
        tCtx.globalCompositeOperation = 'source-over';
        tCtx.clearRect(0, 0, w, h);
        tCtx.drawImage(src, 0, 0, w, h);

        const srcImg = tCtx.getImageData(0, 0, w, h);
        const mCtx = layer.maskCanvas.getContext('2d')!;
        const maskImg = mCtx.getImageData(0, 0, w, h);
        for (let i = 0; i < srcImg.data.length; i += 4) {
          const mLum = maskImg.data[i] / 255;
          srcImg.data[i + 3] = Math.round(srcImg.data[i + 3] * mLum);
        }
        tCtx.putImageData(srcImg, 0, 0);
        ctx.drawImage(tmp, 0, 0, w, h);
      } else {
        ctx.drawImage(src, 0, 0, w, h);
      }
      ctx.restore();
    }
  };

  const compositeActiveChannelOnly = () => {
    const st = stateRef.current;
    if (st.editingMask) {
      compositeAllLayers();
      return;
    }
    if (st.channel === 'albedo') {
      compositeChannel(compAlbedoRef.current, '#ffffff', (l) => l.albedoCanvas);
      if (texAlbedoRef.current) texAlbedoRef.current.needsUpdate = true;
    } else if (st.channel === 'roughness') {
      compositeChannel(compRoughRef.current, '#888888', (l) => l.roughnessCanvas);
      if (texRoughRef.current) texRoughRef.current.needsUpdate = true;
    } else if (st.channel === 'metalness') {
      compositeChannel(compMetalRef.current, '#000000', (l) => l.metalnessCanvas);
      if (texMetalRef.current) texMetalRef.current.needsUpdate = true;
    } else {
      compositeChannel(compEmissiveRef.current, '#000000', (l) => l.emissiveCanvas);
      if (texEmissiveRef.current) texEmissiveRef.current.needsUpdate = true;
    }
  };

  const compositeAllLayers = () => {
    compositeChannel(compAlbedoRef.current, '#ffffff', (l) => l.albedoCanvas);
    compositeChannel(compRoughRef.current, '#888888', (l) => l.roughnessCanvas);
    compositeChannel(compMetalRef.current, '#000000', (l) => l.metalnessCanvas);
    compositeChannel(compEmissiveRef.current, '#000000', (l) => l.emissiveCanvas);

    if (texAlbedoRef.current) texAlbedoRef.current.needsUpdate = true;
    if (texRoughRef.current) texRoughRef.current.needsUpdate = true;
    if (texMetalRef.current) texMetalRef.current.needsUpdate = true;
    if (texEmissiveRef.current) texEmissiveRef.current.needsUpdate = true;
  };

  useEffect(() => {
    compositeAllLayers();
  }, [layers]);

  const commitToStore = () => {
    const objId = stateRef.current.targetObjId;
    if (!objId) return;
    const tex = ensurePaintTextureForObject(objId);
    if (!tex) return;
    const albedoDataUrl = compAlbedoRef.current.toDataURL('image/png');
    const roughnessDataUrl = compRoughRef.current.toDataURL('image/png');
    const metalnessDataUrl = compMetalRef.current.toDataURL('image/png');
    const emissiveDataUrl = compEmissiveRef.current.toDataURL('image/png');
    const derived = deriveNormalAndRoughnessFromCanvas(compAlbedoRef.current, tex.normalStrength);
    updateTexture(tex.id, {
      size: texSize,
      albedoDataUrl,
      normalDataUrl: derived.normalDataUrl,
      roughnessDataUrl,
      metalnessDataUrl,
      emissiveDataUrl,
    });
  };

  const stampSingleUV = (u: number, v: number) => {
    const st = stateRef.current;
    const layer = layersRef.current.find((l) => l.id === st.activeLayerId);
    if (!layer) return;

    const canvas =
      st.editingMask && layer.hasMask
        ? layer.maskCanvas
        : st.channel === 'albedo'
        ? layer.albedoCanvas
        : st.channel === 'roughness'
        ? layer.roughnessCanvas
        : st.channel === 'metalness'
        ? layer.metalnessCanvas
        : layer.emissiveCanvas;

    const ctx = canvas.getContext('2d')!;
    const px = (((u % 1) + 1) % 1) * canvas.width;
    const py = (1 - (((v % 1) + 1) % 1)) * canvas.height;

    if (st.tool === 'eyedropper') {
      const compCtx = compAlbedoRef.current.getContext('2d')!;
      const pix = compCtx.getImageData(
        Math.max(0, Math.min(canvas.width - 1, Math.round(px))),
        Math.max(0, Math.min(canvas.height - 1, Math.round(py))),
        1,
        1
      ).data;
      const hex = `#${[pix[0], pix[1], pix[2]]
        .map((val) => val.toString(16).padStart(2, '0'))
        .join('')}`;
      setBrushColor(hex);
      setTool('brush');
      setStatusMessage(`Picked color ${hex}`);
      return;
    }

    const r = Math.max(1, st.brushSize * 0.5);
    const innerR = r * Math.max(0.05, Math.min(0.98, st.brushHardness));

    let fillHex = st.brushColor;
    if (st.editingMask && layer.hasMask) {
      fillHex = st.tool === 'eraser' ? '#000000' : '#ffffff';
    } else if (st.channel === 'roughness' || st.channel === 'metalness') {
      const g = Math.round(Math.max(0, Math.min(1, st.brushScalar)) * 255);
      fillHex = `rgb(${g},${g},${g})`;
    }

    ctx.save();
    if (st.tool === 'eraser' && !(st.editingMask && layer.hasMask)) {
      ctx.globalCompositeOperation = 'destination-out';
      const grad = ctx.createRadialGradient(px, py, innerR, px, py, r);
      grad.addColorStop(0, `rgba(0,0,0,${st.brushOpacity})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = st.brushOpacity;
      const grad = ctx.createRadialGradient(px, py, innerR, px, py, r);
      grad.addColorStop(0, fillHex);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
    }
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const stampUV = (uv: THREE.Vector2, strokeKey = 'main') => {
    const st = stateRef.current;
    if (st.tool === 'eyedropper') {
      stampSingleUV(uv.x, uv.y);
      return;
    }
    const prev = lastUVMapRef.current.get(strokeKey);
    if (prev) {
      const du = uv.x - prev.x;
      const dv = uv.y - prev.y;
      const distUV = Math.hypot(du, dv);
      if (distUV > 0 && distUV < 0.22) {
        const distPx = distUV * texSize;
        const stepPx = Math.max(1.5, st.brushSize * 0.25);
        const steps = Math.max(1, Math.ceil(distPx / stepPx));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          stampSingleUV(prev.x + du * t, prev.y + dv * t);
        }
      } else {
        stampSingleUV(uv.x, uv.y);
      }
    } else {
      stampSingleUV(uv.x, uv.y);
    }
    lastUVMapRef.current.set(strokeKey, uv.clone());
  };

  // Three.js 3D Painting Viewport setup
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      45,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.05,
      200
    );
    camera.position.set(2.8, 2.1, 3.2);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    // Left click = paint! Right/Middle click = orbit & pan!
    controls.mouseButtons = {
      LEFT: null as unknown as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight('#d6e4ff', '#2a2e38', 1.0));
    const keyLight = new THREE.DirectionalLight('#ffffff', 2.0);
    keyLight.position.set(4, 6, 4);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#7ea8ff', 0.9);
    fillLight.position.set(-4, 2, -4);
    scene.add(fillLight);

    const grid = new THREE.GridHelper(8, 16, '#3a455a', '#232938');
    grid.position.y = -0.8;
    scene.add(grid);

    const texA = new THREE.CanvasTexture(compAlbedoRef.current);
    texA.colorSpace = THREE.SRGBColorSpace;
    const texR = new THREE.CanvasTexture(compRoughRef.current);
    const texM = new THREE.CanvasTexture(compMetalRef.current);
    const texE = new THREE.CanvasTexture(compEmissiveRef.current);
    texAlbedoRef.current = texA;
    texRoughRef.current = texR;
    texMetalRef.current = texM;
    texEmissiveRef.current = texE;

    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: texA,
      roughnessMap: texR,
      metalnessMap: texM,
      emissive: '#ffffff',
      emissiveMap: texE,
      emissiveIntensity: 1.0,
      roughness: 1.0,
      metalness: 1.0,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    meshRef.current = mesh;
    scene.add(mesh);

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const paintFromEvent = (ev: PointerEvent) => {
      if (!meshRef.current) return;
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObject(meshRef.current, false);
      if (hits.length === 0 || !hits[0].uv) {
        lastUVMapRef.current.clear();
        return;
      }

      const hit = hits[0];
      if (!hit.uv) return;
      stampUV(hit.uv, 'main');

      // 3D Symmetry mirroring (X / Y / Z) via mirrored local raycast!
      const st = stateRef.current;
      const symAxes: [number, number, number][] = [];
      if (st.symX) symAxes.push([-1, 1, 1]);
      if (st.symY) symAxes.push([1, -1, 1]);
      if (st.symZ) symAxes.push([1, 1, -1]);
      if (st.symX && st.symY) symAxes.push([-1, -1, 1]);
      if (st.symX && st.symZ) symAxes.push([-1, 1, -1]);

      if (symAxes.length > 0 && hit.face) {
        const localPt = meshRef.current.worldToLocal(hit.point.clone());
        const localNorm = hit.face.normal.clone().normalize();
        const invMat = meshRef.current.matrixWorld;

        for (const [sx, sy, sz] of symAxes) {
          const symKey = `${sx},${sy},${sz}`;
          const mp = new THREE.Vector3(localPt.x * sx, localPt.y * sy, localPt.z * sz);
          const mn = new THREE.Vector3(localNorm.x * sx, localNorm.y * sy, localNorm.z * sz).normalize();
          const originWorld = mp.clone().addScaledVector(mn, 0.25).applyMatrix4(invMat);
          const targetWorld = mp.clone().addScaledVector(mn, -0.25).applyMatrix4(invMat);
          const dirWorld = targetWorld.sub(originWorld).normalize();
          raycaster.set(originWorld, dirWorld);
          const symHits = raycaster.intersectObject(meshRef.current, false);
          if (symHits.length > 0 && symHits[0].uv) {
            stampUV(symHits[0].uv, symKey);
          } else {
            lastUVMapRef.current.delete(symKey);
          }
        }
      }

      compositeActiveChannelOnly();
    };

    renderer.domElement.style.touchAction = 'none';

    const onDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      try {
        renderer.domElement.setPointerCapture(ev.pointerId);
      } catch {
        // Ignore if unsupported
      }
      paintingRef.current = true;
      lastUVMapRef.current.clear();
      paintFromEvent(ev);
    };
    const onMove = (ev: PointerEvent) => {
      if (!paintingRef.current) return;
      paintFromEvent(ev);
    };
    const onUp = (ev: PointerEvent) => {
      if (paintingRef.current) {
        paintingRef.current = false;
        lastUVMapRef.current.clear();
        try {
          renderer.domElement.releasePointerCapture(ev.pointerId);
        } catch {
          // Ignore
        }
        commitToStore();
      }
    };

    renderer.domElement.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver(() => {
      if (!mount) return;
      const w = Math.max(100, mount.clientWidth);
      const h = Math.max(100, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      controls.dispose();
      texA.dispose();
      texR.dispose();
      texM.dispose();
      texE.dispose();
      mat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  // Sync target 3D object geometry into the painting viewport
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || !targetObj) return;
    const geo = buildGeometryForObject(targetObj, objects);
    geo.computeBoundingBox();
    const box = geo.boundingBox ?? new THREE.Box3();
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    geo.translate(-center.x, -center.y, -center.z);
    const maxDim = Math.max(0.1, size.x, size.y, size.z);
    const fitScale = 1.6 / maxDim;
    mesh.geometry.dispose();
    mesh.geometry = geo;
    mesh.scale.setScalar(fitScale);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [targetObj?.id, targetObj?.customMesh, targetObj?.primitive, targetObj?.segments, targetObj?.modifiers]);

  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0];

  const updateLayer = (id: string, patch: Partial<PaintLayer>) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const addNewLayer = () => {
    const l = createLayer(texSize, `Layer ${layers.length + 1}`);
    setLayers((prev) => [...prev, l]);
    setActiveLayerId(l.id);
    setEditingMask(false);
  };

  const duplicateActiveLayer = () => {
    if (!activeLayer) return;
    const copy = createLayer(texSize, `${activeLayer.name} Copy`);
    copy.opacity = activeLayer.opacity;
    copy.blendMode = activeLayer.blendMode;
    copy.hasMask = activeLayer.hasMask;
    copy.albedoCanvas.getContext('2d')!.drawImage(activeLayer.albedoCanvas, 0, 0);
    copy.roughnessCanvas.getContext('2d')!.drawImage(activeLayer.roughnessCanvas, 0, 0);
    copy.metalnessCanvas.getContext('2d')!.drawImage(activeLayer.metalnessCanvas, 0, 0);
    copy.emissiveCanvas.getContext('2d')!.drawImage(activeLayer.emissiveCanvas, 0, 0);
    copy.maskCanvas.getContext('2d')!.drawImage(activeLayer.maskCanvas, 0, 0);
    setLayers((prev) => [...prev, copy]);
    setActiveLayerId(copy.id);
  };

  const deleteLayer = (id: string) => {
    if (layers.length <= 1) return;
    const next = layers.filter((l) => l.id !== id);
    setLayers(next);
    if (activeLayerId === id) setActiveLayerId(next[next.length - 1].id);
  };

  const moveLayer = (id: string, dir: -1 | 1) => {
    const idx = layers.findIndex((l) => l.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= layers.length) return;
    const next = [...layers];
    [next[idx], next[target]] = [next[target], next[idx]];
    setLayers(next);
  };

  const fillActiveLayer = () => {
    if (!activeLayer) return;
    const canvas =
      editingMask && activeLayer.hasMask
        ? activeLayer.maskCanvas
        : channel === 'albedo'
        ? activeLayer.albedoCanvas
        : channel === 'roughness'
        ? activeLayer.roughnessCanvas
        : channel === 'metalness'
        ? activeLayer.metalnessCanvas
        : activeLayer.emissiveCanvas;
    const ctx = canvas.getContext('2d')!;
    if (editingMask && activeLayer.hasMask) {
      ctx.fillStyle = tool === 'eraser' ? '#000000' : '#ffffff';
    } else if (channel === 'roughness' || channel === 'metalness') {
      const g = Math.round(brushScalar * 255);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
    } else {
      ctx.fillStyle = brushColor;
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    compositeAllLayers();
    commitToStore();
  };

  const invertMask = () => {
    if (!activeLayer || !activeLayer.hasMask) return;
    const ctx = activeLayer.maskCanvas.getContext('2d')!;
    const img = ctx.getImageData(0, 0, texSize, texSize);
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = 255 - img.data[i];
      img.data[i + 1] = 255 - img.data[i + 1];
      img.data[i + 2] = 255 - img.data[i + 2];
    }
    ctx.putImageData(img, 0, 0);
    compositeAllLayers();
    commitToStore();
  };

  const leftContent = (
    <>
        <div>
          <div className="section-title">3D Paint Target</div>
          <select
            style={{ width: '100%', marginTop: 4 }}
            value={targetObj?.id ?? ''}
            onChange={(e) => selectObject(e.target.value)}
          >
            {objects.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">Tool & PBR Channel</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5, marginTop: 6 }}>
            <button
              className={`btn sm ${tool === 'brush' ? 'primary' : ''}`}
              onClick={() => setTool('brush')}
            >
              <Brush size={12} /> Brush
            </button>
            <button
              className={`btn sm ${tool === 'eraser' ? 'primary' : ''}`}
              onClick={() => setTool('eraser')}
            >
              <Eraser size={12} /> Erase
            </button>
            <button
              className={`btn sm ${tool === 'eyedropper' ? 'primary' : ''}`}
              onClick={() => setTool('eyedropper')}
            >
              <Pipette size={12} /> Pick
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginTop: 8 }}>
            {(['albedo', 'roughness', 'metalness', 'emissive'] as PaintChannel[]).map((ch) => (
              <button
                key={ch}
                className={`btn sm ${channel === ch && !editingMask ? 'primary' : ''}`}
                onClick={() => {
                  setChannel(ch);
                  setEditingMask(false);
                }}
              >
                {ch.charAt(0).toUpperCase() + ch.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="divider" />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="section-title">Brush Settings</div>
          {!editingMask && (channel === 'albedo' || channel === 'emissive') ? (
            <div className="field-row">
              <label>{channel === 'emissive' ? 'Glow Color' : 'Color'}</label>
              <input type="color" value={brushColor} onChange={(e) => setBrushColor(e.target.value)} />
            </div>
          ) : !editingMask ? (
            <div className="field-row">
              <label>
                {channel === 'roughness' ? 'Roughness' : 'Metalness'} ({brushScalar.toFixed(2)})
              </label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={brushScalar}
                onChange={(e) => setBrushScalar(Number(e.target.value))}
              />
            </div>
          ) : (
            <div style={{ fontSize: 11, color: 'var(--accent-warn)' }}>
              Editing Layer Mask: Brush = Reveal (White), Eraser = Hide (Black)
            </div>
          )}

          <div className="field-row">
            <label>Radius ({brushSize}px)</label>
            <input
              type="range"
              min={2}
              max={96}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Hardness ({Math.round(brushHardness * 100)}%)</label>
            <input
              type="range"
              min={0.05}
              max={0.98}
              step={0.05}
              value={brushHardness}
              onChange={(e) => setBrushHardness(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Flow ({Math.round(brushOpacity * 100)}%)</label>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={brushOpacity}
              onChange={(e) => setBrushOpacity(Number(e.target.value))}
            />
          </div>

          <button className="btn sm" onClick={fillActiveLayer}>
            <PaintBucket size={12} /> Fill Active {editingMask ? 'Mask' : 'Layer'}
          </button>
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">
            <FlipHorizontal size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            3D Mirror Symmetry
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <button className={`btn sm ${symX ? 'primary' : ''}`} onClick={() => setSymX((v) => !v)}>
              Mirror X
            </button>
            <button className={`btn sm ${symY ? 'primary' : ''}`} onClick={() => setSymY((v) => !v)}>
              Mirror Y
            </button>
            <button className={`btn sm ${symZ ? 'primary' : ''}`} onClick={() => setSymZ((v) => !v)}>
              Mirror Z
            </button>
          </div>
        </div>
    </>
  );

  const centerContent = (
      <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: 'var(--viewport-bg)' }}>
        <div
          ref={mountRef}
          style={{ width: '100%', height: '100%', cursor: 'crosshair' }}
          onContextMenu={(e) => e.preventDefault()}
        />
        <div
          style={{
            position: 'absolute',
            bottom: 12,
            left: 12,
            padding: '5px 10px',
            borderRadius: 6,
            background: 'var(--bg-toolbar)',
            border: '1px solid var(--border)',
            fontSize: 11,
            color: 'var(--text-muted)',
          }}
        >
          Left-Drag on 3D mesh to paint ({editingMask ? 'Layer Mask' : channel.toUpperCase()}) · Right-Drag to orbit · Middle-Drag to pan · Scroll to zoom
        </div>
      </div>
  );

  const rightContent = (
    <>
        <div className="field-row">
          <span className="section-title">
            <Layers size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Layers ({layers.length})
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn sm primary" onClick={addNewLayer} title="New Layer">
              <Plus size={12} />
            </button>
            <button className="btn sm" onClick={duplicateActiveLayer} title="Duplicate Layer">
              <Copy size={12} />
            </button>
          </div>
        </div>

        {/* Layer list (top-most layer displayed first) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {[...layers].reverse().map((lyr) => {
            const isSel = lyr.id === activeLayer?.id;
            return (
              <div
                key={lyr.id}
                onClick={() => {
                  setActiveLayerId(lyr.id);
                  if (!lyr.hasMask) setEditingMask(false);
                }}
                style={{
                  padding: '7px 8px',
                  borderRadius: 6,
                  border: `1px solid ${isSel ? 'var(--accent)' : 'var(--border)'}`,
                  background: isSel ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <button
                    className="btn sm"
                    style={{ padding: 3 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      updateLayer(lyr.id, { visible: !lyr.visible });
                    }}
                  >
                    {lyr.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                  </button>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {lyr.name}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                      {BLEND_MODES.find((b) => b.value === lyr.blendMode)?.label} ·{' '}
                      {Math.round(lyr.opacity * 100)}%
                      {lyr.hasMask ? ' · Mask' : ''}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 2 }}>
                  <button
                    className="btn sm"
                    style={{ padding: 3 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveLayer(lyr.id, 1);
                    }}
                  >
                    <ArrowUp size={11} />
                  </button>
                  <button
                    className="btn sm"
                    style={{ padding: 3 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveLayer(lyr.id, -1);
                    }}
                  >
                    <ArrowDown size={11} />
                  </button>
                  <button
                    className="btn sm danger"
                    style={{ padding: 3 }}
                    disabled={layers.length <= 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteLayer(lyr.id);
                    }}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="divider" />

        {activeLayer && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="section-title">Active Layer Properties</div>
            <input
              type="text"
              value={activeLayer.name}
              onChange={(e) => updateLayer(activeLayer.id, { name: e.target.value })}
            />
            <div className="field-row">
              <label>Blend Mode</label>
              <select
                style={{ width: 135 }}
                value={activeLayer.blendMode}
                onChange={(e) => {
                  updateLayer(activeLayer.id, { blendMode: e.target.value as BlendMode });
                  setTimeout(() => commitToStore(), 20);
                }}
              >
                {BLEND_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-row">
              <label>Opacity ({Math.round(activeLayer.opacity * 100)}%)</label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={activeLayer.opacity}
                onChange={(e) => updateLayer(activeLayer.id, { opacity: Number(e.target.value) })}
                onPointerUp={commitToStore}
              />
            </div>

            <div className="divider" />

            <div className="section-title">
              <Shield size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Layer Mask
            </div>
            {!activeLayer.hasMask ? (
              <button
                className="btn sm"
                onClick={() => {
                  updateLayer(activeLayer.id, { hasMask: true });
                  setEditingMask(true);
                }}
              >
                + Add Layer Mask
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                  <button
                    className={`btn sm ${!editingMask ? 'primary' : ''}`}
                    onClick={() => setEditingMask(false)}
                  >
                    Paint Content
                  </button>
                  <button
                    className={`btn sm ${editingMask ? 'primary' : ''}`}
                    onClick={() => setEditingMask(true)}
                  >
                    Paint Mask
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                  <button className="btn sm" onClick={invertMask}>
                    Invert Mask
                  </button>
                  <button
                    className="btn sm danger"
                    onClick={() => {
                      updateLayer(activeLayer.id, { hasMask: false });
                      setEditingMask(false);
                      setTimeout(() => commitToStore(), 20);
                    }}
                  >
                    Remove Mask
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
    </>
  );

  return (
    <ResizableLayout
      leftTitle="Brush & Symmetry"
      leftContent={leftContent}
      centerContent={centerContent}
      rightTitle="Layers & Masks"
      rightContent={rightContent}
    />
  );
};
