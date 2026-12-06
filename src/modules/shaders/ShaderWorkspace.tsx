import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Download, Plus, Sparkles, Wand2 } from 'lucide-react';
import { useStudioStore, type PrimitiveType } from '../../store/useStudioStore';
import { SHADER_PRESETS } from '../../utils/shaderPresets';
import { createPrimitiveGeometry, downloadBlob } from '../../utils/exporters';

export const ShaderWorkspace: React.FC = () => {
  const {
    shaders,
    activeShaderId,
    selectShader,
    addShaderFromPreset,
    updateShader,
    updateShaderUniforms,
    applyShaderToSelected,
  } = useStudioStore();

  const active = shaders.find((s) => s.id === activeShaderId) ?? shaders[0];
  const [previewShape, setPreviewShape] = useState<PrimitiveType>('sphere');
  const [codeTab, setCodeTab] = useState<'fragment' | 'vertex'>('fragment');
  const previewRef = useRef<HTMLDivElement | null>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);

  useEffect(() => {
    const container = previewRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      100
    );
    camera.position.set(0, 0.4, 2.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const mesh = new THREE.Mesh(
      createPrimitiveGeometry('sphere'),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    scene.add(mesh);
    meshRef.current = mesh;

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const t = clock.getElapsedTime();
      if (mesh.material instanceof THREE.ShaderMaterial && mesh.material.uniforms.uTime) {
        mesh.material.uniforms.uTime.value = t;
      }
      mesh.rotation.y = t * 0.35;
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || !active) return;
    const nextGeo = createPrimitiveGeometry(previewShape);
    mesh.geometry.dispose();
    mesh.geometry = nextGeo;
  }, [previewShape]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || !active) return;

    const nextMat = new THREE.ShaderMaterial({
      vertexShader: active.vertexShader,
      fragmentShader: active.fragmentShader,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new THREE.Color(active.uniforms.colorA) },
        uColorB: { value: new THREE.Color(active.uniforms.colorB) },
        uSpeed: { value: active.uniforms.speed },
        uIntensity: { value: active.uniforms.intensity },
      },
    });
    (mesh.material as THREE.Material).dispose();
    mesh.material = nextMat;
  }, [
    active?.id,
    active?.vertexShader,
    active?.fragmentShader,
    active?.uniforms.colorA,
    active?.uniforms.colorB,
    active?.uniforms.speed,
    active?.uniforms.intensity,
  ]);

  if (!active) return null;

  const exportShaderJson = () => {
    const payload = JSON.stringify(
      {
        format: 'lushader',
        version: '1.0',
        ...active,
      },
      null,
      2
    );
    downloadBlob(new Blob([payload], { type: 'application/json' }), `${active.name}.lushader.json`);
  };

  return (
    <div className="split-3">
      {/* Left: Shader List & Uniforms */}
      <aside className="panel">
        <div className="panel-header">
          <span>Shader Lab</span>
          <button className="btn sm primary" onClick={() => addShaderFromPreset(0)}>
            <Plus size={12} /> New
          </button>
        </div>
        <div className="panel-body">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {shaders.map((sh) => (
              <div
                key={sh.id}
                className={`list-item ${sh.id === active.id ? 'selected' : ''}`}
                onClick={() => selectShader(sh.id)}
              >
                <span>{sh.name}</span>
              </div>
            ))}
          </div>

          <div>
            <div className="section-title">Presets</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {SHADER_PRESETS.map((preset, idx) => (
                <button key={preset.name} className="btn sm" onClick={() => addShaderFromPreset(idx)}>
                  <Sparkles size={12} /> {preset.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="section-title">Uniforms</div>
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
                  max={2.5}
                  step={0.05}
                  value={active.uniforms.intensity}
                  onChange={(e) => updateShaderUniforms(active.id, { intensity: Number(e.target.value) })}
                />
              </div>
            </div>
          </div>

          <button className="btn primary" onClick={() => applyShaderToSelected(active.id)}>
            <Wand2 size={14} /> Apply to Selected 3D Object
          </button>
          <button className="btn" onClick={exportShaderJson}>
            <Download size={14} /> Export .lushader.json
          </button>
        </div>
      </aside>

      {/* Center: GLSL Editor */}
      <section className="panel" style={{ borderRight: '1px solid var(--border)' }}>
        <div className="panel-header">
          <div style={{ display: 'flex', gap: 6 }}>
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
          </div>
          <span>Live WebGL</span>
        </div>
        <div style={{ padding: 12, flex: 1, display: 'flex' }}>
          <textarea
            className="code-editor"
            spellCheck={false}
            value={codeTab === 'fragment' ? active.fragmentShader : active.vertexShader}
            onChange={(e) =>
              updateShader(
                active.id,
                codeTab === 'fragment'
                  ? { fragmentShader: e.target.value }
                  : { vertexShader: e.target.value }
              )
            }
          />
        </div>
      </section>

      {/* Right: Live Shader Preview */}
      <aside className="panel right">
        <div className="panel-header">
          <span>Preview</span>
          <select
            style={{ width: 100 }}
            value={previewShape}
            onChange={(e) => setPreviewShape(e.target.value as PrimitiveType)}
          >
            <option value="sphere">Sphere</option>
            <option value="box">Cube</option>
            <option value="torus">Torus</option>
            <option value="icosahedron">Icosahedron</option>
          </select>
        </div>
        <div ref={previewRef} className="viewport-wrap" style={{ flex: 1 }} />
      </aside>
    </div>
  );
};

