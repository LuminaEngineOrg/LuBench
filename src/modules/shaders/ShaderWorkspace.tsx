import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  BookmarkPlus,
  Code2,
  Copy,
  Download,
  GitBranch,
  Layers,
  Plus,
  RotateCw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useStudioStore, type PrimitiveType } from '../../store/useStudioStore';
import { SHADER_PRESETS } from '../../utils/shaderPresets';
import { SHADER_GRAPH_PRESETS } from '../../utils/shaderGraph';
import { validateGlslShaders } from '../../utils/glslDiagnostics';
import {
  EnvironmentManager,
  HDRI_PRESETS,
  resolveThreeToneMapping,
  TONE_MAPPING_OPTIONS,
  type HdriPresetId,
  type ToneMappingId,
} from '../../utils/environmentManager';
import type { MaterialLibraryItem } from '../../utils/materialLibrary';
import { createPrimitiveGeometry, downloadBlob } from '../../utils/exporters';
import { ResizableLayout } from '../../components/ResizableLayout';
import { ShaderGraphPanel } from './ShaderGraphPanel';
import { GlslCodeEditor } from './GlslCodeEditor';
import { MaterialAssetBrowser } from '../../components/MaterialAssetBrowser';
import { translate } from '../../utils/i18n';

type ShaderSubTab = 'graph' | 'code' | 'library';

export const ShaderWorkspace: React.FC = () => {
  const {
    language,
    shaders,
    textures,
    activeShaderId,
    selectShader,
    addShaderFromPreset,
    addShaderFromGraphPreset,
    duplicateShader,
    removeShader,
    updateShader,
    updateShaderUniforms,
    applyShaderToSelected,
    saveShaderToLibrary,
    setStatusMessage,
    // Shared Environment & Post-FX state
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
    lightIntensity,
    lightAngle,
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
  } = useStudioStore();

  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const active = shaders.find((s) => s.id === activeShaderId) ?? shaders[0];
  const [subTab, setSubTab] = useState<ShaderSubTab>(() =>
    active?.graph ? 'graph' : 'code'
  );
  const [previewShape, setPreviewShape] = useState<PrimitiveType>('sphere');
  const [autoRotate, setAutoRotate] = useState(true);
  const [codeTab, setCodeTab] = useState<'fragment' | 'vertex'>('fragment');

  const previewRef = useRef<HTMLDivElement | null>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const envMgrRef = useRef<EnvironmentManager | null>(null);
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const bloomEnabledRef = useRef(bloomEnabled);
  bloomEnabledRef.current = bloomEnabled;
  const hdriInputRef = useRef<HTMLInputElement | null>(null);

  // Live WebGL GLSL compilation diagnostics
  const compileReport = useMemo(() => {
    if (!active) return { ok: true, diagnostics: [] };
    return validateGlslShaders(active.vertexShader, active.fragmentShader);
  }, [active?.vertexShader, active?.fragmentShader]);

  // Resolve bound texture for uTex0
  const boundTexture = useMemo(() => {
    if (!active) return null;
    if (active.textureId) {
      return textures.find((t) => t.id === active.textureId) ?? textures[0] ?? null;
    }
    return textures[0] ?? null;
  }, [active?.textureId, textures]);

  // Initialize Preview WebGL Scene + HDRI + EffectComposer Bloom
  useEffect(() => {
    const container = previewRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      100
    );
    camera.position.set(0, 0.35, 2.55);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = resolveThreeToneMapping(useStudioStore.getState().toneMapping);
    renderer.toneMappingExposure = useStudioStore.getState().exposure;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const envMgr = new EnvironmentManager(renderer);
    envMgrRef.current = envMgr;

    const hemi = new THREE.HemisphereLight(0xdce8ff, 0x262c3a, 0.75);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const mesh = new THREE.Mesh(
      createPrimitiveGeometry('sphere', 4),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.2 })
    );
    scene.add(mesh);
    meshRef.current = mesh;

    // EffectComposer for real-time Bloom + ACES Output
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

    const ro = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
    });
    ro.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.1);
      const t = clock.elapsedTime;
      if (mesh.material instanceof THREE.ShaderMaterial && mesh.material.uniforms.uTime) {
        mesh.material.uniforms.uTime.value = t;
      }
      if (autoRotateRef.current) {
        mesh.rotation.y += dt * 0.42;
      }
      controls.update();
      if (bloomEnabledRef.current) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      envMgr.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Sync HDRI Environment, Tone Mapping & Bloom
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

  // Sync Preview Mesh Geometry
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const nextGeo = createPrimitiveGeometry(previewShape, 4);
    mesh.geometry.dispose();
    mesh.geometry = nextGeo;
  }, [previewShape]);

  // Sync Compiled Shader Material onto Preview Mesh (only when valid GLSL!)
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || !active) return;
    if (!compileReport.ok) return;

    let texObj: THREE.Texture | null = null;
    if (boundTexture?.albedoDataUrl) {
      const loader = new THREE.TextureLoader();
      texObj = loader.load(boundTexture.albedoDataUrl);
      texObj.wrapS = THREE.RepeatWrapping;
      texObj.wrapT = THREE.RepeatWrapping;
      texObj.colorSpace = THREE.SRGBColorSpace;
    }

    const rad = THREE.MathUtils.degToRad(lightAngle);
    const nextMat = new THREE.ShaderMaterial({
      vertexShader: active.vertexShader,
      fragmentShader: active.fragmentShader,
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new THREE.Color(active.uniforms.colorA) },
        uColorB: { value: new THREE.Color(active.uniforms.colorB) },
        uSpeed: { value: active.uniforms.speed },
        uIntensity: { value: active.uniforms.intensity },
        uTex0: { value: texObj },
        uLightDir: { value: new THREE.Vector3(Math.cos(rad), 0.9, Math.sin(rad)).normalize() },
        uLightColor: { value: new THREE.Color(0xffffff).multiplyScalar(lightIntensity) },
        uAmbientColor: { value: new THREE.Color(0xb8ccf0) },
        uEnvIntensity: { value: envIntensity },
      },
    });
    const oldMat = mesh.material as THREE.Material;
    mesh.material = nextMat;
    oldMat.dispose();

    return () => {
      if (texObj) texObj.dispose();
    };
  }, [
    active?.id,
    active?.vertexShader,
    active?.fragmentShader,
    active?.uniforms.colorA,
    active?.uniforms.colorB,
    active?.uniforms.speed,
    active?.uniforms.intensity,
    boundTexture?.albedoDataUrl,
    compileReport.ok,
    lightAngle,
    lightIntensity,
    envIntensity,
  ]);

  if (!active) return null;

  const exportShaderJson = () => {
    const payload = JSON.stringify(
      {
        format: 'lushader',
        version: '2.0',
        ...active,
      },
      null,
      2
    );
    downloadBlob(new Blob([payload], { type: 'application/json' }), `${active.name}.lushader.json`);
    setStatusMessage(`Exported ${active.name}.lushader.json`);
  };

  const handleCustomHdriUpload = (file: File | null | undefined) => {
    if (!file) return;
    const isHdr = file.name.toLowerCase().endsWith('.hdr');
    const url = URL.createObjectURL(file);
    setCustomHdri(url, isHdr, file.name);
  };

  const handleOpenLibraryShader = (item: MaterialLibraryItem) => {
    if (item.kind !== 'shader' || !item.shader) return;
    const st = useStudioStore.getState();
    const existing = st.shaders.find(
      (s) => s.name === item.name.replace(/\s+/g, '_') && s.fragmentShader === item.shader!.fragmentShader
    );
    if (existing) {
      selectShader(existing.id);
      setSubTab(existing.graph ? 'graph' : 'code');
      return;
    }
    const presetMatchIdx = SHADER_GRAPH_PRESETS.findIndex((p) => `lib_${p.id}` === item.id);
    if (presetMatchIdx >= 0) {
      addShaderFromGraphPreset(presetMatchIdx);
      setSubTab('graph');
    } else {
      addShaderFromPreset(0);
      const createdId = useStudioStore.getState().activeShaderId;
      updateShader(createdId, {
        name: item.name.replace(/\s+/g, '_'),
        vertexShader: item.shader.vertexShader,
        fragmentShader: item.shader.fragmentShader,
        uniforms: { ...item.shader.uniforms },
        graph: item.shader.graph ? JSON.parse(JSON.stringify(item.shader.graph)) : undefined,
        sourceMode: item.shader.sourceMode ?? (item.shader.graph ? 'graph' : 'code'),
        tags: [...item.tags],
      });
      setSubTab(item.shader.graph ? 'graph' : 'code');
    }
  };

  const leftContent = (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {shaders.map((sh) => (
          <div
            key={sh.id}
            className={`list-item ${sh.id === active.id ? 'selected' : ''}`}
            onClick={() => {
              selectShader(sh.id);
              if (subTab === 'graph' && !sh.graph) setSubTab('code');
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {sh.name}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span className="badge-pill" style={{ fontSize: 9.5, padding: '1px 5px' }}>
                {sh.graph && sh.sourceMode !== 'code' ? 'GRAPH' : 'GLSL'}
              </span>
              <button
                className="btn sm"
                style={{ padding: '2px 4px' }}
                onClick={(e) => {
                  e.stopPropagation();
                  duplicateShader(sh.id);
                }}
                title="Duplicate shader"
              >
                <Copy size={11} />
              </button>
              {shaders.length > 1 && (
                <button
                  className="btn sm danger"
                  style={{ padding: '2px 4px' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeShader(sh.id);
                  }}
                  title="Delete shader"
                >
                  <Trash2 size={11} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">Create From Template</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            <button
              className="btn sm primary"
              onClick={() => {
                addShaderFromGraphPreset(0);
                setSubTab('graph');
              }}
            >
              <GitBranch size={11} /> + Graph
            </button>
            <button
              className="btn sm"
              onClick={() => {
                addShaderFromPreset(0);
                setSubTab('code');
              }}
            >
              <Code2 size={11} /> + GLSL
            </button>
          </div>
          {SHADER_GRAPH_PRESETS.slice(0, 4).map((preset, idx) => (
            <button
              key={preset.id}
              className="btn sm"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                addShaderFromGraphPreset(idx);
                setSubTab('graph');
              }}
            >
              <Sparkles size={11} /> {preset.name.replace(/_/g, ' ')}
            </button>
          ))}
          {SHADER_PRESETS.map((preset, idx) => (
            <button
              key={preset.name}
              className="btn sm"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                addShaderFromPreset(idx);
                setSubTab('code');
              }}
            >
              <Code2 size={11} /> {preset.name.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">Shader Uniforms</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            type="text"
            value={active.name}
            onChange={(e) => updateShader(active.id, { name: e.target.value })}
          />
          <div className="field-row">
            <label>uColorA / uColorB</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="color"
                value={active.uniforms.colorA}
                onChange={(e) => updateShaderUniforms(active.id, { colorA: e.target.value })}
              />
              <input
                type="color"
                value={active.uniforms.colorB}
                onChange={(e) => updateShaderUniforms(active.id, { colorB: e.target.value })}
              />
            </div>
          </div>
          <div className="field-row">
            <label>uSpeed ({active.uniforms.speed.toFixed(1)})</label>
            <input
              type="range"
              min={0}
              max={5}
              step={0.1}
              value={active.uniforms.speed}
              onChange={(e) => updateShaderUniforms(active.id, { speed: Number(e.target.value) })}
            />
          </div>
          <div className="field-row">
            <label>uIntensity ({active.uniforms.intensity.toFixed(2)})</label>
            <input
              type="range"
              min={0.1}
              max={3.0}
              step={0.05}
              value={active.uniforms.intensity}
              onChange={(e) => updateShaderUniforms(active.id, { intensity: Number(e.target.value) })}
            />
          </div>
          <div className="field-row">
            <label>uTex0</label>
            <select
              style={{ width: 132 }}
              value={active.textureId ?? ''}
              onChange={(e) => updateShader(active.id, { textureId: e.target.value || null })}
            >
              <option value="">Default ({textures[0]?.name ?? 'None'})</option>
              {textures.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <button className="btn primary" onClick={() => applyShaderToSelected(active.id)}>
        <Wand2 size={14} /> Apply to Selected 3D Object
      </button>
      <button
        className="btn"
        onClick={() =>
          saveShaderToLibrary(active.id, active.name, [
            'custom',
            active.graph ? 'graph' : 'glsl',
          ])
        }
      >
        <BookmarkPlus size={14} /> Save to Material Library
      </button>
      <button className="btn" onClick={exportShaderJson}>
        <Download size={14} /> Export .lushader.json
      </button>
    </>
  );

  const centerContent = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg-panel)', minHeight: 0 }}>
      {/* Workspace Sub-Tab Bar */}
      <div className="subtab-bar">
        <button
          className={`subtab-btn ${subTab === 'graph' ? 'active' : ''}`}
          onClick={() => setSubTab('graph')}
        >
          <GitBranch size={13} /> {t('shaderGraph')}
        </button>
        <button
          className={`subtab-btn ${subTab === 'code' ? 'active' : ''}`}
          onClick={() => setSubTab('code')}
        >
          <Code2 size={13} /> {t('glslCodeIde')}
          {!compileReport.ok && (
            <span
              style={{
                background: 'var(--accent-danger)',
                color: '#fff',
                borderRadius: 99,
                padding: '0 5px',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              {compileReport.diagnostics.length}
            </span>
          )}
        </button>
        <button
          className={`subtab-btn ${subTab === 'library' ? 'active' : ''}`}
          onClick={() => setSubTab('library')}
        >
          <Layers size={13} /> {t('materialLibrary')}
        </button>
      </div>

      {/* Sub-Tab Body */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {subTab === 'graph' && (
          <ShaderGraphPanel shader={active} onSwitchToCode={() => setSubTab('code')} />
        )}

        {subTab === 'code' && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
            <div className="panel-header">
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  className={`btn sm ${codeTab === 'fragment' ? 'active' : ''}`}
                  onClick={() => setCodeTab('fragment')}
                >
                  Fragment GLSL
                </button>
                <button
                  className={`btn sm ${codeTab === 'vertex' ? 'active' : ''}`}
                  onClick={() => setCodeTab('vertex')}
                >
                  Vertex GLSL
                </button>
                {active.graph && (
                  <button
                    className="btn sm"
                    onClick={() => setSubTab('graph')}
                    title="Edit visually in Shader Graph"
                  >
                    <GitBranch size={11} /> Open Graph
                  </button>
                )}
              </div>
              <span style={{ fontSize: 11, color: compileReport.ok ? 'var(--accent-green)' : 'var(--accent-danger)' }}>
                {compileReport.ok ? 'Live WebGL OK' : `${compileReport.diagnostics.length} Error(s)`}
              </span>
            </div>

            <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
              <GlslCodeEditor
                stage={codeTab}
                value={codeTab === 'fragment' ? active.fragmentShader : active.vertexShader}
                diagnostics={compileReport.diagnostics}
                allDiagnosticsCount={compileReport.diagnostics.filter((d) => d.severity === 'error').length}
                onJumpStage={(st) => setCodeTab(st)}
                onChange={(nextCode) =>
                  updateShader(
                    active.id,
                    codeTab === 'fragment'
                      ? { fragmentShader: nextCode, sourceMode: 'code' }
                      : { vertexShader: nextCode, sourceMode: 'code' }
                  )
                }
              />
            </div>
          </div>
        )}

        {subTab === 'library' && (
          <MaterialAssetBrowser onOpenShaderInEditor={handleOpenLibraryShader} />
        )}
      </div>
    </div>
  );

  const rightContent = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10 }}>
      <div
        style={{
          position: 'relative',
          height: 265,
          flexShrink: 0,
          borderRadius: 8,
          overflow: 'hidden',
          border: '1px solid var(--border)',
        }}
      >
        <div ref={previewRef} className="viewport-wrap" />
        <button
          className={`btn sm ${autoRotate ? 'active' : ''}`}
          style={{ position: 'absolute', bottom: 8, right: 8, zIndex: 5 }}
          onClick={() => setAutoRotate((v) => !v)}
          title="Toggle preview turntable rotation"
        >
          <RotateCw size={11} /> Spin
        </button>
      </div>

      {/* Preview Environment, HDRI & Post-FX Controls */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <Sun size={12} /> Environment & Post-FX
        </div>

        <div className="field-row">
          <label>HDRI Map</label>
          <select
            style={{ width: 145 }}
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
            handleCustomHdriUpload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button className="btn sm" onClick={() => hdriInputRef.current?.click()}>
          <Upload size={11} /> Load Custom .HDR / Sky Image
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

        <div className="divider" />

        <div className="field-row">
          <label>Tone Map</label>
          <select
            style={{ width: 138 }}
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
          <label>Bloom Post-FX</label>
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
          </>
        )}
      </div>
    </div>
  );

  return (
    <ResizableLayout
      leftTitle={t('shaderLab')}
      leftHeaderExtra={
        <button
          className="btn sm primary"
          onClick={() => {
            addShaderFromGraphPreset(0);
            setSubTab('graph');
          }}
        >
          <Plus size={12} /> New
        </button>
      }
      leftContent={leftContent}
      centerContent={centerContent}
      rightTitle={t('pbrPreview')}
      rightHeaderExtra={
        <select
          style={{ width: 92, padding: '2px 5px', fontSize: 11 }}
          value={previewShape}
          onChange={(e) => setPreviewShape(e.target.value as PrimitiveType)}
        >
          <option value="sphere">Sphere</option>
          <option value="box">Cube</option>
          <option value="torus">Torus</option>
          <option value="icosahedron">Ico</option>
          <option value="plane">Plane</option>
        </select>
      }
      rightContent={rightContent}
    />
  );
};
