import React, { useEffect, useRef, useState } from 'react';
import { Brush, Download, Plus, Sparkles, Wand2 } from 'lucide-react';
import { useStudioStore, type TextureAsset } from '../../store/useStudioStore';
import {
  deriveNormalAndRoughnessFromCanvas,
  generateTextureMaps,
  type TexturePattern,
} from '../../utils/proceduralTextures';

const PATTERNS: { value: TexturePattern; label: string }[] = [
  { value: 'scifi-grid', label: 'Sci-Fi Panel' },
  { value: 'bricks', label: 'Bricks' },
  { value: 'noise', label: 'FBM Noise' },
  { value: 'wood', label: 'Wood Planks' },
  { value: 'checker', label: 'Checkerboard' },
  { value: 'gradient', label: 'Gradient' },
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

  const active = textures.find((t) => t.id === activeTextureId) ?? textures[0];
  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [painting, setPainting] = useState(false);
  const [brushColor, setBrushColor] = useState('#ffffff');
  const [brushSize, setBrushSize] = useState(10);

  // Sync active albedo image onto the interactive paint canvas
  useEffect(() => {
    const canvas = paintCanvasRef.current;
    if (!canvas || !active?.albedoDataUrl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = active.size;
      canvas.height = active.size;
      ctx.clearRect(0, 0, active.size, active.size);
      ctx.drawImage(img, 0, 0, active.size, active.size);
    };
    img.src = active.albedoDataUrl;
  }, [active?.id, active?.albedoDataUrl, active?.size]);

  if (!active) return null;

  const regenerate = (patch: Partial<TextureAsset>) => {
    const merged = { ...active, ...patch };
    const maps = generateTextureMaps({
      pattern: merged.pattern,
      size: merged.size,
      colorA: merged.colorA,
      colorB: merged.colorB,
      scale: merged.scale,
      seed: merged.seed,
      normalStrength: merged.normalStrength,
    });
    updateTexture(active.id, { ...patch, ...maps });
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
    if (!canvas) return;
    const albedoDataUrl = canvas.toDataURL('image/png');
    const derived = deriveNormalAndRoughnessFromCanvas(canvas, active.normalStrength);
    updateTexture(active.id, { albedoDataUrl, ...derived });
    setStatusMessage(`Updated PBR Normal/Roughness from painted "${active.name}"`);
  };

  const downloadMap = (dataUrl: string, suffix: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${active.name}_${suffix}.png`;
    a.click();
  };

  return (
    <div className="split-2">
      {/* Left Panel: Texture Library & Parameters */}
      <aside className="panel">
        <div className="panel-header">
          <span>Texture Library</span>
          <button className="btn sm primary" onClick={addTexture}>
            <Plus size={12} /> New
          </button>
        </div>
        <div className="panel-body">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {textures.map((t) => (
              <div
                key={t.id}
                className={`list-item ${t.id === active.id ? 'selected' : ''}`}
                onClick={() => selectTexture(t.id)}
              >
                <span>{t.name}</span>
                <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{t.size}px</span>
              </div>
            ))}
          </div>

          <div>
            <div className="section-title">Generator Parameters</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                type="text"
                value={active.name}
                onChange={(e) => updateTexture(active.id, { name: e.target.value })}
              />
              <div className="field-row">
                <label>Pattern</label>
                <select
                  style={{ width: 140 }}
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
                  style={{ width: 140 }}
                  value={active.size}
                  onChange={(e) => regenerate({ size: Number(e.target.value) })}
                >
                  <option value={128}>128 × 128</option>
                  <option value={256}>256 × 256</option>
                  <option value={512}>512 × 512</option>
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

          <div>
            <div className="section-title">Brush Overpaint</div>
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
        </div>
      </aside>

      {/* Right Area: Interactive Albedo Canvas + Auto PBR Maps */}
      <section className="panel-body" style={{ flex: 1, padding: 20 }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>PBR Texture Maps — {active.name}</strong>
              <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 2 }}>
                <Brush size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Paint directly on the Albedo canvas to auto-rebuild Normal and Roughness maps.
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
                <span className="section-title">Normal Map (Sobel)</span>
                <button className="btn sm" onClick={() => downloadMap(active.normalDataUrl, 'normal')}>
                  <Download size={12} /> PNG
                </button>
              </div>
              <img src={active.normalDataUrl} alt="Normal Map" className="map-preview-img" />
            </div>

            <div>
              <div className="field-row" style={{ marginBottom: 6 }}>
                <span className="section-title">Roughness Map</span>
                <button className="btn sm" onClick={() => downloadMap(active.roughnessDataUrl, 'roughness')}>
                  <Download size={12} /> PNG
                </button>
              </div>
              <img src={active.roughnessDataUrl} alt="Roughness Map" className="map-preview-img" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

