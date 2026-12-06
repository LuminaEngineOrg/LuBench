import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlipHorizontal2,
  FlipVertical2,
  Grid,
  Layers,
  Move,
  PackageCheck,
  RotateCw,
  Maximize2,
  Wand2,
  ZoomIn,
  ZoomOut,
  RefreshCw,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { ResizableLayout } from '../../components/ResizableLayout';
import { createEditableMeshFromPrimitive } from '../../utils/meshEditor';
import {
  extractUVIslands,
  generateUVCheckerDataUrl,
  packUVIslands,
  transformUVTriangles,
  unwrapBox,
  unwrapCylindrical,
  unwrapPlanar,
  unwrapSmartUV,
  type UVAxis,
  type UVIsland,
  type UVProjectionMethod,
} from '../../utils/uvEditor';

type UVTool = 'select' | 'move' | 'rotate' | 'scale';

export const UVEditorPanel: React.FC = () => {
  const {
    objects,
    selectedObjectId,
    selectObject,
    textures,
    activeTextureId,
    updateObjectUVs,
    createTextureFromMaps,
    setStatusMessage,
  } = useStudioStore();

  const targetObj = objects.find((o) => o.id === selectedObjectId) ?? objects[0] ?? null;
  const activeTex =
    textures.find((t) => t.id === targetObj?.material.textureId) ??
    textures.find((t) => t.id === activeTextureId) ??
    textures[0] ??
    null;

  const meshData = useMemo(() => {
    if (!targetObj) return null;
    if (targetObj.customMesh && targetObj.customMesh.positions.length >= 9) {
      return targetObj.customMesh;
    }
    return createEditableMeshFromPrimitive(targetObj.primitive, targetObj.segments);
  }, [targetObj]);

  const [workingUVs, setWorkingUVs] = useState<number[]>([]);
  const [selectedIslandIds, setSelectedIslandIds] = useState<number[]>([]);
  const [tool, setTool] = useState<UVTool>('move');
  const [projection, setProjection] = useState<UVProjectionMethod>('smart');
  const [axis, setAxis] = useState<UVAxis>('auto');
  const [angleLimit, setAngleLimit] = useState(66);
  const [packMargin, setPackMargin] = useState(0.014);
  const [allowRotatePack, setAllowRotatePack] = useState(true);
  const [bgMode, setBgMode] = useState<'checker' | 'texture' | 'dark'>('checker');
  const [showFill, setShowFill] = useState(true);
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [coveragePct, setCoveragePct] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    mode: 'pan' | 'transform';
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    startUVs: number[];
    selectedTris: number[];
    moved: boolean;
  } | null>(null);

  const checkerUrl = useMemo(() => generateUVCheckerDataUrl(512), []);

  useEffect(() => {
    if (meshData) {
      setWorkingUVs(meshData.uvs);
      setSelectedIslandIds([]);
      setCoveragePct(null);
    } else {
      setWorkingUVs([]);
    }
  }, [targetObj?.id, meshData]);

  const islands: UVIsland[] = useMemo(() => extractUVIslands(workingUVs), [workingUVs]);

  const selectedTris = useMemo(() => {
    if (selectedIslandIds.length === 0) return [];
    const setIds = new Set(selectedIslandIds);
    const tris: number[] = [];
    for (const isl of islands) {
      if (setIds.has(isl.id)) {
        for (let i = 0; i < isl.triIndices.length; i++) tris.push(isl.triIndices[i]);
      }
    }
    return tris;
  }, [islands, selectedIslandIds]);

  // Load background image (checker or active texture albedo)
  useEffect(() => {
    const src = bgMode === 'checker' ? checkerUrl : bgMode === 'texture' ? activeTex?.albedoDataUrl ?? '' : '';
    if (!src) {
      bgImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      bgImgRef.current = img;
      drawCanvas();
    };
    img.src = src;
  }, [bgMode, checkerUrl, activeTex?.albedoDataUrl]);

  const getViewportMapping = (cw: number, ch: number) => {
    const tileSize = Math.min(cw, ch) * 0.8 * zoom;
    const ox = (cw - tileSize) * 0.5 + pan.x;
    const oy = (ch - tileSize) * 0.5 + pan.y;
    return { tileSize, ox, oy };
  };

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width * dpr));
    const h = Math.max(200, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    const cw = rect.width;
    const ch = rect.height;

    // Background fill
    ctx.fillStyle = '#0f131b';
    ctx.fillRect(0, 0, cw, ch);

    const { tileSize, ox, oy } = getViewportMapping(cw, ch);

    // Subtle outer grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    const subStep = tileSize / 8;
    if (subStep >= 8) {
      const startX = ox % subStep;
      const startY = oy % subStep;
      ctx.beginPath();
      for (let x = startX; x < cw; x += subStep) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, ch);
      }
      for (let y = startY; y < ch; y += subStep) {
        ctx.moveTo(0, y);
        ctx.lineTo(cw, y);
      }
      ctx.stroke();
    }

    // [0..1] UV Tile background
    ctx.fillStyle = '#181e2a';
    ctx.fillRect(ox, oy, tileSize, tileSize);

    if (bgImgRef.current && bgMode !== 'dark') {
      ctx.save();
      ctx.globalAlpha = bgMode === 'checker' ? 0.55 : 0.8;
      ctx.drawImage(bgImgRef.current, ox, oy, tileSize, tileSize);
      ctx.restore();
    }

    // UV Tile border + U/V axis labels
    ctx.strokeStyle = '#4f8cff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ox, oy, tileSize, tileSize);
    ctx.fillStyle = '#8cb8ff';
    ctx.font = '11px monospace';
    ctx.fillText('0,1', ox + 4, oy + 13);
    ctx.fillText('1,1', ox + tileSize - 26, oy + 13);
    ctx.fillText('0,0', ox + 4, oy + tileSize - 5);
    ctx.fillText('1,0', ox + tileSize - 26, oy + tileSize - 5);

    const uToX = (u: number) => ox + u * tileSize;
    const vToY = (v: number) => oy + (1 - v) * tileSize;

    const selSet = new Set(selectedIslandIds);
    const triCount = Math.floor(workingUVs.length / 6);

    // Build quick tri->selected lookup
    const triSel = new Uint8Array(triCount);
    for (const isl of islands) {
      if (selSet.has(isl.id)) {
        for (let i = 0; i < isl.triIndices.length; i++) triSel[isl.triIndices[i]] = 1;
      }
    }

    // Draw unselected triangles
    if (showFill) {
      ctx.fillStyle = 'rgba(79, 140, 255, 0.16)';
      ctx.beginPath();
      for (let t = 0; t < triCount; t++) {
        if (triSel[t]) continue;
        const b = t * 6;
        ctx.moveTo(uToX(workingUVs[b]), vToY(workingUVs[b + 1]));
        ctx.lineTo(uToX(workingUVs[b + 2]), vToY(workingUVs[b + 3]));
        ctx.lineTo(uToX(workingUVs[b + 4]), vToY(workingUVs[b + 5]));
        ctx.closePath();
      }
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(200, 224, 255, 0.55)';
    ctx.lineWidth = triCount > 6000 ? 0.45 : 0.85;
    ctx.beginPath();
    for (let t = 0; t < triCount; t++) {
      if (triSel[t]) continue;
      const b = t * 6;
      ctx.moveTo(uToX(workingUVs[b]), vToY(workingUVs[b + 1]));
      ctx.lineTo(uToX(workingUVs[b + 2]), vToY(workingUVs[b + 3]));
      ctx.lineTo(uToX(workingUVs[b + 4]), vToY(workingUVs[b + 5]));
      ctx.closePath();
    }
    ctx.stroke();

    // Draw selected islands highlighted in bright orange/amber
    if (selectedIslandIds.length > 0) {
      if (showFill) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
        ctx.beginPath();
        for (let t = 0; t < triCount; t++) {
          if (!triSel[t]) continue;
          const b = t * 6;
          ctx.moveTo(uToX(workingUVs[b]), vToY(workingUVs[b + 1]));
          ctx.lineTo(uToX(workingUVs[b + 2]), vToY(workingUVs[b + 3]));
          ctx.lineTo(uToX(workingUVs[b + 4]), vToY(workingUVs[b + 5]));
          ctx.closePath();
        }
        ctx.fill();
      }
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = triCount > 6000 ? 0.8 : 1.3;
      ctx.beginPath();
      for (let t = 0; t < triCount; t++) {
        if (!triSel[t]) continue;
        const b = t * 6;
        ctx.moveTo(uToX(workingUVs[b]), vToY(workingUVs[b + 1]));
        ctx.lineTo(uToX(workingUVs[b + 2]), vToY(workingUVs[b + 3]));
        ctx.lineTo(uToX(workingUVs[b + 4]), vToY(workingUVs[b + 5]));
        ctx.closePath();
      }
      ctx.stroke();

      // Bounding box around selection
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (const isl of islands) {
        if (!selSet.has(isl.id)) continue;
        if (isl.minU < minU) minU = isl.minU;
        if (isl.maxU > maxU) maxU = isl.maxU;
        if (isl.minV < minV) minV = isl.minV;
        if (isl.maxV > maxV) maxV = isl.maxV;
      }
      if (Number.isFinite(minU)) {
        const bx = uToX(minU);
        const by = vToY(maxV);
        const bw = (maxU - minU) * tileSize;
        const bh = (maxV - minV) * tileSize;
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, bw, bh);
        ctx.restore();
      }
    }

    ctx.restore();
  };

  useEffect(() => {
    drawCanvas();
  }, [workingUVs, selectedIslandIds, bgMode, showFill, zoom, pan]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return;
    const ro = new ResizeObserver(() => drawCanvas());
    ro.observe(canvas.parentElement);
    return () => ro.disconnect();
  });

  const hitTestIsland = (clientX: number, clientY: number): number | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const { tileSize, ox, oy } = getViewportMapping(rect.width, rect.height);
    const u = (clientX - rect.left - ox) / tileSize;
    const v = 1 - (clientY - rect.top - oy) / tileSize;

    // Exact point-in-triangle test first
    for (const isl of islands) {
      if (u < isl.minU - 0.015 || u > isl.maxU + 0.015 || v < isl.minV - 0.015 || v > isl.maxV + 0.015) {
        continue;
      }
      for (let i = 0; i < isl.triIndices.length; i++) {
        const b = isl.triIndices[i] * 6;
        const u0 = workingUVs[b], v0 = workingUVs[b + 1];
        const u1 = workingUVs[b + 2], v1 = workingUVs[b + 3];
        const u2 = workingUVs[b + 4], v2 = workingUVs[b + 5];
        const d1 = (u - u1) * (v0 - v1) - (u0 - u1) * (v - v1);
        const d2 = (u - u2) * (v1 - v2) - (u1 - u2) * (v - v2);
        const d3 = (u - u0) * (v2 - v0) - (u2 - u0) * (v - v0);
        const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
        const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
        if (!(hasNeg && hasPos)) return isl.id;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.button === 1 || e.button === 2 || e.altKey) {
      dragRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startUVs: workingUVs,
        selectedTris: [],
        moved: false,
      };
      return;
    }

    const hitId = hitTestIsland(e.clientX, e.clientY);
    let nextSelected = selectedIslandIds;
    if (hitId !== null) {
      if (e.shiftKey) {
        nextSelected = selectedIslandIds.includes(hitId)
          ? selectedIslandIds.filter((id) => id !== hitId)
          : [...selectedIslandIds, hitId];
      } else if (!selectedIslandIds.includes(hitId)) {
        nextSelected = [hitId];
      }
      setSelectedIslandIds(nextSelected);
    } else if (!e.shiftKey) {
      nextSelected = [];
      setSelectedIslandIds([]);
    }

    if (tool !== 'select' && nextSelected.length > 0) {
      const idSet = new Set(nextSelected);
      const tris: number[] = [];
      for (const isl of islands) {
        if (idSet.has(isl.id)) {
          for (let i = 0; i < isl.triIndices.length; i++) tris.push(isl.triIndices[i]);
        }
      }
      dragRef.current = {
        mode: 'transform',
        startX: e.clientX,
        startY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startUVs: workingUVs,
        selectedTris: tris,
        moved: false,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag || !canvas) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 2) drag.moved = true;

    if (drag.mode === 'pan') {
      setPan({ x: drag.startPanX + dx, y: drag.startPanY + dy });
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const { tileSize } = getViewportMapping(rect.width, rect.height);

    if (tool === 'move') {
      const next = transformUVTriangles(drag.startUVs, drag.selectedTris, {
        du: dx / tileSize,
        dv: -dy / tileSize,
      });
      setWorkingUVs(next);
    } else if (tool === 'rotate') {
      const next = transformUVTriangles(drag.startUVs, drag.selectedTris, {
        rotateDeg: dx * 0.65,
      });
      setWorkingUVs(next);
    } else if (tool === 'scale') {
      const factor = Math.max(0.1, Math.min(4, 1 + (dx - dy) * 0.004));
      const next = transformUVTriangles(drag.startUVs, drag.selectedTris, {
        scaleU: factor,
        scaleV: factor,
      });
      setWorkingUVs(next);
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && drag.mode === 'transform' && drag.moved && targetObj) {
      updateObjectUVs(targetObj.id, workingUVs, `UV ${tool} islands`);
    }
  };

  const runUnwrap = () => {
    if (!targetObj || !meshData) return;
    if (projection === 'smart') {
      const res = unwrapSmartUV(meshData, angleLimit, packMargin);
      setWorkingUVs(res.uvs);
      setCoveragePct(res.coverage);
      updateObjectUVs(targetObj.id, res.uvs, `Smart UV Project (${res.islandCount} islands, ${res.coverage}% coverage)`);
    } else if (projection === 'box') {
      const res = unwrapBox(meshData, packMargin);
      setWorkingUVs(res.uvs);
      setCoveragePct(res.coverage);
      updateObjectUVs(targetObj.id, res.uvs, `Box UV Unwrap (${res.islandCount} islands, ${res.coverage}% coverage)`);
    } else if (projection === 'planar') {
      const uvs = unwrapPlanar(meshData, axis);
      setWorkingUVs(uvs);
      setCoveragePct(null);
      updateObjectUVs(targetObj.id, uvs, `Planar UV (${axis.toUpperCase()})`);
    } else {
      const uvs = unwrapCylindrical(meshData, axis);
      setWorkingUVs(uvs);
      setCoveragePct(null);
      updateObjectUVs(targetObj.id, uvs, `Cylindrical UV (${axis.toUpperCase()})`);
    }
  };

  const runPack = () => {
    if (!targetObj || workingUVs.length === 0) return;
    const res = packUVIslands(workingUVs, packMargin, allowRotatePack);
    setWorkingUVs(res.uvs);
    setCoveragePct(res.coverage);
    updateObjectUVs(targetObj.id, res.uvs, `Pack ${res.islandCount} UV Islands (${res.coverage}% coverage)`);
  };

  const applyQuickTransform = (delta: Parameters<typeof transformUVTriangles>[2], label: string) => {
    if (!targetObj) return;
    const tris =
      selectedTris.length > 0
        ? selectedTris
        : Array.from({ length: Math.floor(workingUVs.length / 6) }, (_, i) => i);
    const next = transformUVTriangles(workingUVs, tris, delta);
    setWorkingUVs(next);
    updateObjectUVs(targetObj.id, next, label);
  };

  const applyCheckerTo3D = () => {
    if (!targetObj) return;
    createTextureFromMaps(
      `${targetObj.name}_UVChecker`,
      512,
      { albedoDataUrl: checkerUrl },
      targetObj.id
    );
    setStatusMessage(`Applied UV Checker Grid to "${targetObj.name}" — switch to 3D Modeler or 3D Paint to inspect`);
  };

  const leftContent = (
    <>
        <div>
          <div className="section-title">Target 3D Object</div>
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
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
            Triangles: {Math.floor(workingUVs.length / 6)} · Islands: {islands.length}
            {coveragePct !== null ? ` · Coverage: ${coveragePct}%` : ''}
          </div>
          {islands.length === 1 && Math.floor(workingUVs.length / 6) >= 12 && (
            <div style={{ fontSize: 10.5, color: 'var(--accent-warn)', marginTop: 4 }}>
              Tip: Overlapping primitive UVs detected — click <strong>Unwrap Mesh UVs</strong> to split faces into separate islands.
            </div>
          )}
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">Auto UV Unwrap</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
            <div className="field-row">
              <label>Projection</label>
              <select
                style={{ width: 135 }}
                value={projection}
                onChange={(e) => setProjection(e.target.value as UVProjectionMethod)}
              >
                <option value="smart">Smart UV Project</option>
                <option value="box">Box Projection</option>
                <option value="planar">Planar Projection</option>
                <option value="cylindrical">Cylindrical</option>
              </select>
            </div>

            {(projection === 'planar' || projection === 'cylindrical') && (
              <div className="field-row">
                <label>Axis</label>
                <select
                  style={{ width: 135 }}
                  value={axis}
                  onChange={(e) => setAxis(e.target.value as UVAxis)}
                >
                  <option value="auto">Auto Best-Fit</option>
                  <option value="x">X Axis</option>
                  <option value="y">Y Axis</option>
                  <option value="z">Z Axis</option>
                </select>
              </div>
            )}

            {projection === 'smart' && (
              <div className="field-row">
                <label>Angle Limit ({angleLimit}°)</label>
                <input
                  type="range"
                  min={20}
                  max={85}
                  step={1}
                  value={angleLimit}
                  onChange={(e) => setAngleLimit(Number(e.target.value))}
                />
              </div>
            )}

            <button className="btn primary" onClick={runUnwrap} disabled={!targetObj}>
              <Wand2 size={14} /> Unwrap Mesh UVs
            </button>
          </div>
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">Island Packing (UV Pack)</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
            <div className="field-row">
              <label>Margin ({(packMargin * 100).toFixed(1)}%)</label>
              <input
                type="range"
                min={0.002}
                max={0.04}
                step={0.002}
                value={packMargin}
                onChange={(e) => setPackMargin(Number(e.target.value))}
              />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={allowRotatePack}
                onChange={(e) => setAllowRotatePack(e.target.checked)}
              />
              Auto-rotate islands for tighter pack
            </label>
            <button className="btn" onClick={runPack} disabled={!targetObj}>
              <PackageCheck size={14} /> Pack UV Islands
            </button>
          </div>
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">Island Transform ({selectedIslandIds.length} sel.)</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
            <button
              className="btn sm"
              onClick={() => setSelectedIslandIds(islands.map((i) => i.id))}
            >
              <Layers size={12} /> Select All
            </button>
            <button className="btn sm" onClick={() => setSelectedIslandIds([])}>
              Deselect
            </button>
            <button
              className="btn sm"
              onClick={() => applyQuickTransform({ rotateDeg: 90 }, 'Rotate UVs +90°')}
            >
              <RotateCw size={12} /> Rot +90°
            </button>
            <button
              className="btn sm"
              onClick={() => applyQuickTransform({ rotateDeg: -90 }, 'Rotate UVs -90°')}
            >
              Rot -90°
            </button>
            <button
              className="btn sm"
              onClick={() => applyQuickTransform({ scaleU: 1.15, scaleV: 1.15 }, 'Scale UVs +15%')}
            >
              Scale +15%
            </button>
            <button
              className="btn sm"
              onClick={() => applyQuickTransform({ scaleU: 0.85, scaleV: 0.85 }, 'Scale UVs -15%')}
            >
              Scale -15%
            </button>
            <button
              className="btn sm"
              onClick={() => applyQuickTransform({ flipU: true }, 'Flip UVs Horizontal')}
            >
              <FlipHorizontal2 size={12} /> Flip U
            </button>
            <button
              className="btn sm"
              onClick={() => applyQuickTransform({ flipV: true }, 'Flip UVs Vertical')}
            >
              <FlipVertical2 size={12} /> Flip V
            </button>
          </div>
        </div>

        <div className="divider" />

        <div>
          <div className="section-title">Viewport Display</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
            <div className="field-row">
              <label>Backdrop</label>
              <select
                style={{ width: 135 }}
                value={bgMode}
                onChange={(e) => setBgMode(e.target.value as 'checker' | 'texture' | 'dark')}
              >
                <option value="checker">UV Checker Grid</option>
                <option value="texture">Active Albedo</option>
                <option value="dark">Dark Grid Only</option>
              </select>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={showFill}
                onChange={(e) => setShowFill(e.target.checked)}
              />
              Show UV polygon fill
            </label>
            <button className="btn sm" onClick={applyCheckerTo3D} disabled={!targetObj}>
              <Grid size={12} /> Apply UV Checker to 3D Mesh
            </button>
          </div>
        </div>
    </>
  );

  const centerContent = (
      <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#0f131b' }}>
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block', cursor: tool === 'select' ? 'pointer' : 'grab' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onContextMenu={(e) => e.preventDefault()}
          onWheel={(e) => {
            e.preventDefault();
            setZoom((z) => Math.max(0.25, Math.min(8, z * (e.deltaY > 0 ? 0.9 : 1.1))));
          }}
        />

        {/* Floating UV Toolbar */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            display: 'flex',
            gap: 6,
            padding: '6px 8px',
            borderRadius: 8,
            background: 'var(--bg-toolbar)',
            border: '1px solid var(--border)',
            boxShadow: 'var(--shadow-float)',
            alignItems: 'center',
          }}
        >
          <button
            className={`btn sm ${tool === 'move' ? 'primary' : ''}`}
            onClick={() => setTool('move')}
            title="Move UV Islands (Drag)"
          >
            <Move size={13} /> Move
          </button>
          <button
            className={`btn sm ${tool === 'rotate' ? 'primary' : ''}`}
            onClick={() => setTool('rotate')}
            title="Rotate UV Islands (Drag horizontally)"
          >
            <RotateCw size={13} /> Rotate
          </button>
          <button
            className={`btn sm ${tool === 'scale' ? 'primary' : ''}`}
            onClick={() => setTool('scale')}
            title="Scale UV Islands (Drag)"
          >
            <Maximize2 size={13} /> Scale
          </button>
          <div style={{ width: 1, height: 18, background: 'var(--border)' }} />
          <button className="btn sm" onClick={() => setZoom((z) => Math.min(8, z * 1.2))}>
            <ZoomIn size={13} />
          </button>
          <button className="btn sm" onClick={() => setZoom((z) => Math.max(0.25, z * 0.8))}>
            <ZoomOut size={13} />
          </button>
          <button
            className="btn sm"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Reset View"
          >
            <RefreshCw size={13} />
          </button>
        </div>

        {/* Floating Help Hint */}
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
          Click island to select · Shift+Click multi-select · Drag to {tool} · Right-Drag / Alt+Drag to pan · Scroll to zoom
        </div>
      </div>
  );

  return (
    <ResizableLayout
      leftTitle="UV Unwrap & Tools"
      leftContent={leftContent}
      centerContent={centerContent}
    />
  );
};
