import React, { useEffect, useRef, useState } from 'react';
import {
  Brush,
  Download,
  Flame,
  GitBranch,
  Grid,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useStudioStore, type TextureAsset } from '../../store/useStudioStore';
import {
  deriveNormalAndRoughnessFromCanvas,
  generateTextureMaps,
  type TexturePattern,
} from '../../utils/proceduralTextures';
import { ResizableLayout } from '../../components/ResizableLayout';
import { UVEditorPanel } from './UVEditorPanel';
import { TextureNodeGraphPanel } from './TextureNodeGraphPanel';
import { Texture3DPaintPanel } from './Texture3DPaintPanel';
import { TextureBakerPanel } from './TextureBakerPanel';

type TextureSubTab = 'uv' | 'graph' | 'paint3d' | 'baker' | 'library';

const PATTERNS: { value: TexturePattern; label: string }[] = [
  { value: 'scifi-grid', label: 'Sci-Fi Panel' },
  { value: 'bricks', label: 'Bricks' },
  { value: 'noise', label: 'FBM Noise' },
  { value: 'wood', label: 'Wood Planks' },
  { value: 'checker', label: 'Checkerboard' },
  { value: 'gradient', label: 'Gradient' },
];

const SUB_TABS: { id: TextureSubTab; label: string; icon: React.ReactNode }[] = [
  { id: 'uv', label: 'UV Editor', icon: <Grid size={13} /> },
  { id: 'graph', label: 'PBR Node Graph', icon: <GitBranch size={13} /> },
  { id: 'paint3d', label: '3D Texture Paint', icon: <Brush size={13} /> },
  { id: 'baker', label: 'Map Baker', icon: <Flame size={13} /> },
  { id: 'library', label: 'Maps Library', icon: <ImageIcon size={13} /> },
];

export const TextureWorkspace: React.FC = () => {
  const {
    textures,
    activeTextureId,
    selectTexture,
    addTexture,
    updateTexture,
    applyTextureToSelected,
    setStatusMessage,
  } = useStudioStore();

  const [subTab, setSubTab] = useState<TextureSubTab>('graph');
  const active = textures.find((t) => t.id === activeTextureId) ?? textures[0];
  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const regenTimerRef = useRef<number | null>(null);
  const [painting, setPainting] = useState(false);
  const [brushColor, setBrushColor] = useState('#ffffff');
  const [brushSize, setBrushSize] = useState(10);

  useEffect(() => {
    if (subTab !== 'library') return;
    const canvas = paintCanvasRef.current;
    if (!canvas || !active?.albedoDataUrl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      const renderSize = Math.min(512, active.size || 256);
      canvas.width = renderSize;
      canvas.height = renderSize;
      ctx.clearRect(0, 0, renderSize, renderSize);
      ctx.drawImage(img, 0, 0, renderSize, renderSize);
    };
    img.src = active.albedoDataUrl;
  }, [subTab, active?.id, active?.albedoDataUrl, active?.size]);

  const regenerate = (patch: Partial<TextureAsset>) => {
    if (!active) return;
    const merged = { ...active, ...patch };
    // Apply lightweight parameter state immediately so sliders never stutter
    updateTexture(active.id, patch);

    if (regenTimerRef.current !== null) {
      window.clearTimeout(regenTimerRef.current);
    }
    const targetId = active.id;
    regenTimerRef.current = window.setTimeout(() => {
      const maps = generateTextureMaps({
        pattern: merged.pattern,
        size: merged.size,
        colorA: merged.colorA,
        colorB: merged.colorB,
        scale: merged.scale,
        seed: merged.seed,
        normalStrength: merged.normalStrength,
      });
      updateTexture(targetId, maps);
      regenTimerRef.current = null;
    }, merged.size >= 512 ? 90 : 35);
  };

  const paintAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.fillStyle = brushColor;
    ctx.beginPath();
    ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const commitPaintStroke = () => {
    const canvas = paintCanvasRef.current;
    if (!canvas || !active) return;
    const albedoDataUrl = canvas.toDataURL('image/png');
    const derived = deriveNormalAndRoughnessFromCanvas(canvas, active.normalStrength);
    updateTexture(active.id, { albedoDataUrl, ...derived });
    setStatusMessage(`Updated PBR Normal/Roughness from painted "${active.name}"`);
  };

  const downloadMap = (dataUrl: string, suffix: string) => {
    if (!active || !dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${active.name}_${suffix}.png`;
    a.click();
  };

  const renderLibraryView = () => {
    if (!active) return null;

    const extraChannels: { label: string; suffix: string; url?: string }[] = [
      { label: 'Metalness Map', suffix: 'metalness', url: active.metalnessDataUrl },
      { label: 'Ambient Occlusion (AO)', suffix: 'ao', url: active.aoDataUrl },
      { label: 'Height / Displacement', suffix: 'height', url: active.heightDataUrl },
      { label: 'Emissive Map', suffix: 'emissive', url: active.emissiveDataUrl },
      { label: 'Curvature (Baked)', suffix: 'curvature', url: active.curvatureDataUrl },
      { label: 'World-Space Normal', suffix: 'world_normal', url: active.worldNormalDataUrl },
    ].filter((c) => Boolean(c.url));

    const leftContent = (
      <>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {textures.map((t) => (
            <div
              key={t.id}
              className={`list-item ${t.id === active.id ? 'selected' : ''}`}
              onClick={() => selectTexture(t.id)}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                {t.albedoDataUrl ? (
                  <img
                    src={t.albedoDataUrl}
                    alt={t.name}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 4,
                      objectFit: 'cover',
                      border: '1px solid var(--border)',
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 4,
                      background: t.colorA,
                      border: '1px solid var(--border)',
                      flexShrink: 0,
                    }}
                  />
                )}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.name}
                </span>
              </span>
              <span style={{ color: 'var(--text-muted)', fontSize: 11, flexShrink: 0 }}>{t.size}px</span>
            </div>
          ))}
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">Quick Procedural Generator</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              type="text"
              value={active.name}
              onChange={(e) => updateTexture(active.id, { name: e.target.value })}
            />
            <div className="field-row">
              <label>Pattern</label>
              <select
                style={{ width: 135 }}
                value={active.pattern}
                onChange={(e) => regenerate({ pattern: e.target.value as TexturePattern })}
              >
                {PATTERNS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-row">
              <label>Resolution</label>
              <select
                style={{ width: 135 }}
                value={active.size}
                onChange={(e) => regenerate({ size: Number(e.target.value) })}
              >
                <option value={128}>128 × 128</option>
                <option value={256}>256 × 256</option>
                <option value={512}>512 × 512</option>
                <option value={1024}>1024 × 1024</option>
              </select>
            </div>
            <div className="field-row">
              <label>Color A / B</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="color"
                  value={active.colorA}
                  onChange={(e) => regenerate({ colorA: e.target.value })}
                />
                <input
                  type="color"
                  value={active.colorB}
                  onChange={(e) => regenerate({ colorB: e.target.value })}
                />
              </div>
            </div>
            <div className="field-row">
              <label>Tiling ({active.scale})</label>
              <input
                type="range"
                min={1}
                max={16}
                step={1}
                value={active.scale}
                onChange={(e) => regenerate({ scale: Number(e.target.value) })}
              />
            </div>
            <div className="field-row">
              <label>Normal Depth ({active.normalStrength.toFixed(1)})</label>
              <input
                type="range"
                min={0.5}
                max={6}
                step={0.1}
                value={active.normalStrength}
                onChange={(e) => regenerate({ normalStrength: Number(e.target.value) })}
              />
            </div>
            <div className="field-row">
              <label>Seed</label>
              <input
                type="number"
                style={{ width: 90 }}
                value={active.seed}
                onChange={(e) => regenerate({ seed: Number(e.target.value) || 0 })}
              />
            </div>
          </div>
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">2D Brush Overpaint</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="field-row">
              <label>Brush Color</label>
              <input type="color" value={brushColor} onChange={(e) => setBrushColor(e.target.value)} />
            </div>
            <div className="field-row">
              <label>Size ({brushSize}px)</label>
              <input
                type="range"
                min={2}
                max={48}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <button className="btn primary" onClick={() => applyTextureToSelected(active.id)}>
          <Wand2 size={14} /> Apply to Selected 3D Object
        </button>
      </>
    );

    const centerContent = (
      <section className="panel-body" style={{ padding: 20, overflowY: 'auto' }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>PBR Texture Maps — {active.name} ({active.size}×{active.size})</strong>
              <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 2 }}>
                <Brush size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Paint directly on Albedo below, or use PBR Node Graph / 3D Paint / Map Baker tabs above.
              </div>
            </div>
            <button className="btn sm" onClick={() => regenerate({ seed: Math.floor(Math.random() * 999) })}>
              <Sparkles size={13} /> Randomize Seed
            </button>
          </div>

          <div className="map-grid">
            <div>
              <div className="field-row" style={{ marginBottom: 6 }}>
                <span className="section-title">Albedo (Paintable)</span>
                <button className="btn sm" onClick={() => downloadMap(active.albedoDataUrl, 'albedo')}>
                  <Download size={12} /> PNG
                </button>
              </div>
              <canvas
                ref={paintCanvasRef}
                className="map-preview-img"
                style={{ cursor: 'crosshair', touchAction: 'none' }}
                onPointerDown={(e) => {
                  setPainting(true);
                  paintAt(e);
                }}
                onPointerMove={(e) => {
                  if (painting) paintAt(e);
                }}
                onPointerUp={() => {
                  if (painting) {
                    setPainting(false);
                    commitPaintStroke();
                  }
                }}
                onPointerLeave={() => {
                  if (painting) {
                    setPainting(false);
                    commitPaintStroke();
                  }
                }}
              />
            </div>

            <div>
              <div className="field-row" style={{ marginBottom: 6 }}>
                <span className="section-title">Normal Map</span>
                {active.normalDataUrl && (
                  <button className="btn sm" onClick={() => downloadMap(active.normalDataUrl, 'normal')}>
                    <Download size={12} /> PNG
                  </button>
                )}
              </div>
              {active.normalDataUrl ? (
                <img src={active.normalDataUrl} alt="Normal Map" className="map-preview-img" />
              ) : (
                <div
                  className="map-preview-img"
                  style={{ display: 'grid', placeItems: 'center', color: 'var(--text-muted)', fontSize: 12 }}
                >
                  No Normal Map
                </div>
              )}
            </div>

            <div>
              <div className="field-row" style={{ marginBottom: 6 }}>
                <span className="section-title">Roughness Map</span>
                {active.roughnessDataUrl && (
                  <button className="btn sm" onClick={() => downloadMap(active.roughnessDataUrl, 'roughness')}>
                    <Download size={12} /> PNG
                  </button>
                )}
              </div>
              {active.roughnessDataUrl ? (
                <img src={active.roughnessDataUrl} alt="Roughness Map" className="map-preview-img" />
              ) : (
                <div
                  className="map-preview-img"
                  style={{ display: 'grid', placeItems: 'center', color: 'var(--text-muted)', fontSize: 12 }}
                >
                  No Roughness Map
                </div>
              )}
            </div>

            {extraChannels.map((ch) => (
              <div key={ch.suffix}>
                <div className="field-row" style={{ marginBottom: 6 }}>
                  <span className="section-title">{ch.label}</span>
                  <button className="btn sm" onClick={() => downloadMap(ch.url!, ch.suffix)}>
                    <Download size={12} /> PNG
                  </button>
                </div>
                <img src={ch.url} alt={ch.label} className="map-preview-img" />
              </div>
            ))}
          </div>
        </div>
      </section>
    );

    return (
      <ResizableLayout
        leftTitle="Texture Library"
        leftHeaderExtra={
          <button className="btn sm primary" onClick={addTexture}>
            <Plus size={12} /> New
          </button>
        }
        leftContent={leftContent}
        centerContent={centerContent}
      />
    );
  };

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateRows: '40px 1fr',
        width: '100%',
        height: '100%',
        flex: 1,
        minWidth: 0,
        minHeight: 0,
      }}
    >
      {/* Texture Studio v0.3.1 Sub-Navigation Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 14px',
          background: 'var(--bg-elevated)',
          borderBottom: '1px solid var(--border)',
          gap: 10,
          width: '100%',
          minWidth: 0,
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              className={`btn sm ${subTab === t.id ? 'primary' : ''}`}
              onClick={() => setSubTab(t.id)}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
        <div
          style={{
            fontSize: 11,
            color: 'var(--text-muted)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          Texture Studio v0.3.3 · UV Unwrap · PBR Node Graph (Worker 4K) · Layered 3D Paint · Map Baker
        </div>
      </div>

      <div style={{ width: '100%', height: '100%', minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex' }}>
        {subTab === 'uv' && <UVEditorPanel />}
        {subTab === 'graph' && <TextureNodeGraphPanel />}
        {subTab === 'paint3d' && <Texture3DPaintPanel />}
        {subTab === 'baker' && <TextureBakerPanel />}
        {subTab === 'library' && renderLibraryView()}
      </div>
    </div>
  );
};
