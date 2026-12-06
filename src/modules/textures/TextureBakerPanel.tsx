import React, { useState } from 'react';
import { Download, Flame, Layers, Sparkles, Wand2 } from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { bakeObjectMaps, type BakeOutput } from '../../utils/textureBaker';

export const TextureBakerPanel: React.FC = () => {
  const {
    objects,
    selectedObjectId,
    selectObject,
    textures,
    activeTextureId,
    updateTexture,
    createTextureFromMaps,
    setStatusMessage,
  } = useStudioStore();

  const targetObj = objects.find((o) => o.id === selectedObjectId) ?? objects[0] ?? null;
  const activeTex = textures.find((t) => t.id === activeTextureId) ?? textures[0] ?? null;

  const [highPolyId, setHighPolyId] = useState<string>(
    objects.length > 1 ? objects[1].id : objects[0]?.id ?? ''
  );
  const [size, setSize] = useState(512);
  const [bakeAO, setBakeAO] = useState(true);
  const [bakeCurvature, setBakeCurvature] = useState(true);
  const [bakeWorldNormal, setBakeWorldNormal] = useState(true);
  const [bakeHighToLowNormal, setBakeHighToLowNormal] = useState(false);

  const [aoSamples, setAoSamples] = useState(16);
  const [aoDistance, setAoDistance] = useState(0.45);
  const [curvatureStrength, setCurvatureStrength] = useState(2.2);
  const [cageDistance, setCageDistance] = useState(0.2);
  const [padding, setPadding] = useState(6);

  const [baking, setBaking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [result, setResult] = useState<BakeOutput | null>(null);

  const runBake = async () => {
    if (!targetObj || baking) return;
    setBaking(true);
    setProgress(2);
    setStage('Initializing baker...');
    try {
      const highObj = bakeHighToLowNormal
        ? objects.find((o) => o.id === highPolyId) ?? null
        : null;

      const output = await bakeObjectMaps(targetObj, highObj, objects, {
        size,
        bakeAO,
        bakeCurvature,
        bakeWorldNormal,
        bakeHighToLowNormal,
        aoSamples,
        aoDistance,
        curvatureStrength,
        cageDistance,
        padding,
        onProgress: (pct, msg) => {
          setProgress(pct);
          setStage(msg);
        },
      });
      setResult(output);
      setStatusMessage(`Baked maps for "${targetObj.name}" (${size}×${size}) in ${output.elapsedMs}ms`);
    } catch (err) {
      setStatusMessage(`Bake failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBaking(false);
    }
  };

  const applyToActiveTexture = () => {
    if (!result || !activeTex) return;
    updateTexture(
      activeTex.id,
      {
        ...(result.aoDataUrl ? { aoDataUrl: result.aoDataUrl } : {}),
        ...(result.curvatureDataUrl ? { curvatureDataUrl: result.curvatureDataUrl } : {}),
        ...(result.worldNormalDataUrl ? { worldNormalDataUrl: result.worldNormalDataUrl } : {}),
        ...(result.tangentNormalDataUrl ? { normalDataUrl: result.tangentNormalDataUrl } : {}),
      },
      true
    );
    setStatusMessage(`Applied baked maps to texture "${activeTex.name}"`);
  };

  const createBakedPBRTexture = () => {
    if (!result || !targetObj) return;
    createTextureFromMaps(
      `${targetObj.name}_Baked`,
      size,
      {
        albedoDataUrl: result.aoDataUrl ?? result.curvatureDataUrl ?? '',
        normalDataUrl: result.tangentNormalDataUrl ?? result.worldNormalDataUrl ?? '',
        roughnessDataUrl: result.curvatureDataUrl ?? '',
        aoDataUrl: result.aoDataUrl,
        curvatureDataUrl: result.curvatureDataUrl,
        worldNormalDataUrl: result.worldNormalDataUrl,
      },
      targetObj.id
    );
  };

  const downloadPng = (url: string, suffix: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${targetObj?.name ?? 'baked'}_${suffix}_${size}.png`;
    a.click();
  };

  const bakedCards: { key: string; label: string; desc: string; url?: string }[] = [
    {
      key: 'ao',
      label: 'Ambient Occlusion (AO)',
      desc: 'BVH hemisphere raycast crevices & contact shadows',
      url: result?.aoDataUrl,
    },
    {
      key: 'curvature',
      label: 'Curvature Map',
      desc: 'Convex edge wear (bright) & concave cavities (dark)',
      url: result?.curvatureDataUrl,
    },
    {
      key: 'world_normal',
      label: 'World-Space Normal',
      desc: 'Interpolated 3D world-space surface normals (RGB)',
      url: result?.worldNormalDataUrl,
    },
    {
      key: 'high_to_low_normal',
      label: 'High → Low Tangent Normal',
      desc: 'Cage-raycasted tangent-space normal map from High-Poly mesh',
      url: result?.tangentNormalDataUrl,
    },
  ];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', height: '100%', minHeight: 0 }}>
      <aside
        style={{
          borderRight: '1px solid var(--border)',
          background: 'var(--bg-panel)',
          padding: 12,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div>
          <div className="section-title">Bake Targets</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
            <div className="field-row">
              <label>Low-Poly Target</label>
              <select
                style={{ width: 150 }}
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
            <div className="field-row">
              <label>High-Poly Source</label>
              <select
                style={{ width: 150 }}
                value={highPolyId}
                onChange={(e) => setHighPolyId(e.target.value)}
                disabled={!bakeHighToLowNormal}
              >
                {objects.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-row">
              <label>Resolution</label>
              <select
                style={{ width: 150 }}
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
              >
                <option value={256}>256 × 256 (Fast)</option>
                <option value={512}>512 × 512</option>
                <option value={1024}>1024 × 1024 (1K)</option>
                <option value={2048}>2048 × 2048 (2K)</option>
              </select>
            </div>
            <div className="field-row">
              <label>Edge Padding ({padding}px)</label>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={padding}
                onChange={(e) => setPadding(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">Maps to Bake</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 6, fontSize: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={bakeAO} onChange={(e) => setBakeAO(e.target.checked)} />
              Ambient Occlusion (Raytraced)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={bakeCurvature}
                onChange={(e) => setBakeCurvature(e.target.checked)}
              />
              Curvature (Edge Wear / Cavities)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={bakeWorldNormal}
                onChange={(e) => setBakeWorldNormal(e.target.checked)}
              />
              World-Space Normal
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={bakeHighToLowNormal}
                onChange={(e) => setBakeHighToLowNormal(e.target.checked)}
              />
              High-Poly → Low-Poly Normal Map
            </label>
          </div>
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">Raycaster Parameters</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
            <div className="field-row">
              <label>AO Rays ({aoSamples})</label>
              <input
                type="range"
                min={6}
                max={48}
                step={2}
                value={aoSamples}
                onChange={(e) => setAoSamples(Number(e.target.value))}
              />
            </div>
            <div className="field-row">
              <label>AO Range ({aoDistance.toFixed(2)})</label>
              <input
                type="range"
                min={0.1}
                max={1.5}
                step={0.05}
                value={aoDistance}
                onChange={(e) => setAoDistance(Number(e.target.value))}
              />
            </div>
            <div className="field-row">
              <label>Curvature Gain ({curvatureStrength.toFixed(1)})</label>
              <input
                type="range"
                min={0.5}
                max={6}
                step={0.1}
                value={curvatureStrength}
                onChange={(e) => setCurvatureStrength(Number(e.target.value))}
              />
            </div>
            <div className="field-row">
              <label>Cage Ray Dist ({cageDistance.toFixed(2)})</label>
              <input
                type="range"
                min={0.02}
                max={1.0}
                step={0.02}
                value={cageDistance}
                onChange={(e) => setCageDistance(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <button
          className="btn primary"
          onClick={runBake}
          disabled={baking || !targetObj || (!bakeAO && !bakeCurvature && !bakeWorldNormal && !bakeHighToLowNormal)}
        >
          <Flame size={14} /> {baking ? `Baking... ${progress}%` : 'Bake Selected Maps'}
        </button>

        {baking && (
          <div>
            <div
              style={{
                height: 6,
                borderRadius: 99,
                background: 'var(--bg-input)',
                overflow: 'hidden',
                border: '1px solid var(--border)',
              }}
            >
              <div
                style={{
                  width: `${progress}%`,
                  height: '100%',
                  background: 'var(--accent)',
                  transition: 'width 0.15s ease',
                }}
              />
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{stage}</div>
          </div>
        )}

        {result && (
          <>
            <div className="divider" />
            <button className="btn" onClick={applyToActiveTexture} disabled={!activeTex}>
              <Layers size={14} /> Inject into Active Texture ({activeTex?.name})
            </button>
            <button className="btn" onClick={createBakedPBRTexture}>
              <Wand2 size={14} /> Save as New PBR Asset & Apply
            </button>
          </>
        )}
      </aside>

      <section className="panel-body" style={{ padding: 20, overflowY: 'auto' }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <strong>Geometric Texture Baker — {targetObj?.name ?? 'No Object'}</strong>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                BVH-accelerated UV triangle rasterizer with edge dilation padding for zero-seam PBR maps.
              </div>
            </div>
            {result && (
              <span
                style={{
                  fontSize: 11,
                  padding: '4px 8px',
                  borderRadius: 99,
                  background: 'var(--accent-soft)',
                  color: 'var(--accent-active-text)',
                }}
              >
                <Sparkles size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Baked {size}×{size} in {result.elapsedMs}ms
              </span>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 16,
            }}
          >
            {bakedCards.map((c) => (
              <div
                key={c.key}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: 10,
                  background: 'var(--bg-elevated)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="field-row">
                  <span style={{ fontWeight: 600, fontSize: 12 }}>{c.label}</span>
                  {c.url && (
                    <button className="btn sm" onClick={() => downloadPng(c.url!, c.key)}>
                      <Download size={12} /> PNG
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.desc}</div>
                {c.url ? (
                  <img src={c.url} alt={c.label} className="map-preview-img" />
                ) : (
                  <div
                    style={{
                      aspectRatio: '1',
                      borderRadius: 6,
                      border: '1px dashed var(--border-strong)',
                      display: 'grid',
                      placeItems: 'center',
                      color: 'var(--text-muted)',
                      fontSize: 12,
                      background: 'var(--bg-input)',
                    }}
                  >
                    Not baked yet
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
