import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Grid2x2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { ResizableLayout } from '../../components/ResizableLayout';
import {
  evaluateTextureGraphRaw,
  getGraphContentSignature,
  rgbaBufferToDataUrl,
  TEXTURE_GRAPH_PRESETS,
  TEXTURE_NODE_DEFS,
  TextureGraphCache,
  type RawChannelBuffers,
  type TextureGraphData,
  type TextureGraphNode,
  type TextureNodeType,
} from '../../utils/textureGraph';
import type {
  GraphWorkerMessage,
  GraphWorkerRequest,
} from '../../utils/textureGraphWorker';

const NODE_WIDTH = 178;
const PORT_START_Y = 44;
const PORT_ROW_H = 22;

type ChannelKey = 'albedo' | 'normal' | 'roughness' | 'metalness' | 'ao' | 'height' | 'emissive';

const CHANNELS: { key: ChannelKey; label: string }[] = [
  { key: 'albedo', label: 'Albedo' },
  { key: 'normal', label: 'Normal' },
  { key: 'roughness', label: 'Roughness' },
  { key: 'metalness', label: 'Metalness' },
  { key: 'ao', label: 'AO' },
  { key: 'height', label: 'Height' },
  { key: 'emissive', label: 'Emissive' },
];

/**
 * Lightweight zero-PNG-encode Canvas preview component (paints Uint8ClampedArray in <0.1ms).
 */
const RgbaCanvas: React.FC<{
  rgba: Uint8ClampedArray | undefined;
  size: number;
  tile2x2?: boolean;
  style?: React.CSSProperties;
}> = React.memo(({ rgba, size, tile2x2 = false, style }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !rgba || size <= 0 || rgba.length !== size * size * 4) return;
    const targetW = tile2x2 ? size * 2 : size;
    if (canvas.width !== targetW || canvas.height !== targetW) {
      canvas.width = targetW;
      canvas.height = targetW;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(size, size);
    img.data.set(rgba);

    if (!tile2x2) {
      ctx.putImageData(img, 0, 0);
    } else {
      ctx.putImageData(img, 0, 0);
      ctx.putImageData(img, size, 0);
      ctx.putImageData(img, 0, size);
      ctx.putImageData(img, size, size);
    }
  }, [rgba, size, tile2x2]);

  return <canvas ref={ref} style={style} />;
});

export const TextureNodeGraphPanel: React.FC = () => {
  const {
    selectedObjectId,
    activeTextureId,
    textures,
    updateTexture,
    createTextureFromMaps,
    setStatusMessage,
  } = useStudioStore();

  const [graph, setGraph] = useState<TextureGraphData>(() =>
    JSON.parse(JSON.stringify(TEXTURE_GRAPH_PRESETS[0].graph))
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string>('n_brick');
  const [pendingFrom, setPendingFrom] = useState<{ nodeId: string; port: string } | null>(null);
  const [previewChannel, setPreviewChannel] = useState<ChannelKey>('albedo');
  const [tile2x2, setTile2x2] = useState(false);
  const [exportRes, setExportRes] = useState(1024);

  // Instant frame-0 64px preview (~2ms) so previews are NEVER blank even before Worker responds!
  const [previewData, setPreviewData] = useState<RawChannelBuffers>(() =>
    evaluateTextureGraphRaw(TEXTURE_GRAPH_PRESETS[0].graph, 64, true)
  );
  const [bakingRes, setBakingRes] = useState(false);
  const [bakeProgress, setBakeProgress] = useState<{ percent: number; label: string } | null>(null);

  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [zoom, setZoom] = useState(0.92);
  const dragRef = useRef<{
    kind: 'node' | 'pan';
    nodeId?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Persistent Web Worker + StrictMode-safe job coalescing + automatic main-thread fallback
  const workerRef = useRef<Worker | null>(null);
  const workerFailedRef = useRef(false);
  const fallbackCacheRef = useRef<TextureGraphCache>(new TextureGraphCache(64));
  const jobIdRef = useRef(0);
  const previewBusyRef = useRef(false);
  const queuedPreviewRef = useRef<{ graph: TextureGraphData; size: number } | null>(null);
  const refineTimerRef = useRef<number | null>(null);
  const bakeResolverRef = useRef<{
    jobId: number;
    resolve: (res: RawChannelBuffers) => void;
    reject: (err: Error) => void;
  } | null>(null);

  const graphRef = useRef(graph);
  graphRef.current = graph;

  // Content-only signature: dragging nodes / panning / renaming NEVER triggers re-evaluation!
  const contentSignature = useMemo(() => getGraphContentSignature(graph), [graph]);

  const runFallbackPreview = (g: TextureGraphData, size: number) => {
    const res = evaluateTextureGraphRaw(g, size, true, fallbackCacheRef.current);
    setPreviewData(res);
  };

  const dispatchPreviewJob = (g: TextureGraphData, size: number) => {
    const w = workerRef.current;
    if (!w || workerFailedRef.current) {
      runFallbackPreview(g, size);
      return;
    }
    if (previewBusyRef.current) {
      queuedPreviewRef.current = { graph: g, size };
      return;
    }
    previewBusyRef.current = true;
    const req: GraphWorkerRequest = {
      jobId: ++jobIdRef.current,
      kind: 'preview',
      graph: g,
      size,
      includeThumbs: true,
    };
    try {
      w.postMessage(req);
    } catch {
      previewBusyRef.current = false;
      workerFailedRef.current = true;
      runFallbackPreview(g, size);
    }
  };

  // Initialize dedicated Web Worker cleanly (100% React 18 StrictMode-safe!)
  useEffect(() => {
    previewBusyRef.current = false;
    queuedPreviewRef.current = null;
    workerFailedRef.current = false;

    let worker: Worker | null = null;
    try {
      worker = new Worker(
        new URL('../../utils/textureGraphWorker.ts', import.meta.url),
        { type: 'module' }
      );
      workerRef.current = worker;

      worker.onmessage = (ev: MessageEvent<GraphWorkerMessage>) => {
        const msg = ev.data;
        if (msg.type === 'progress') {
          setBakeProgress({ percent: msg.percent, label: msg.label });
          return;
        }
        if (msg.type === 'result') {
          if (msg.kind === 'preview') {
            setPreviewData(msg.result);
            previewBusyRef.current = false;
            if (queuedPreviewRef.current) {
              const next = queuedPreviewRef.current;
              queuedPreviewRef.current = null;
              dispatchPreviewJob(next.graph, next.size);
            }
          } else if (msg.kind === 'bake') {
            if (bakeResolverRef.current && bakeResolverRef.current.jobId === msg.jobId) {
              bakeResolverRef.current.resolve(msg.result);
              bakeResolverRef.current = null;
            }
          }
        }
      };

      worker.onerror = () => {
        previewBusyRef.current = false;
        workerFailedRef.current = true;
        runFallbackPreview(graphRef.current, 128);
        if (bakeResolverRef.current) {
          bakeResolverRef.current.reject(new Error('Worker fallback triggered'));
          bakeResolverRef.current = null;
        }
      };
    } catch {
      workerFailedRef.current = true;
      workerRef.current = null;
    }

    // Kick off initial fast preview + crisp 256px refinement
    dispatchPreviewJob(graphRef.current, 112);
    refineTimerRef.current = window.setTimeout(() => {
      dispatchPreviewJob(graphRef.current, 256);
    }, 100);

    return () => {
      if (refineTimerRef.current !== null) {
        window.clearTimeout(refineTimerRef.current);
        refineTimerRef.current = null;
      }
      previewBusyRef.current = false;
      queuedPreviewRef.current = null;
      if (worker) worker.terminate();
      workerRef.current = null;
    };
  }, []);

  // Re-evaluate ONLY when topology or node params change (fast 112px live + crisp 256px settle!)
  useEffect(() => {
    if (refineTimerRef.current !== null) {
      window.clearTimeout(refineTimerRef.current);
      refineTimerRef.current = null;
    }
    const snapshot = graphRef.current;
    dispatchPreviewJob(snapshot, 112);
    refineTimerRef.current = window.setTimeout(() => {
      dispatchPreviewJob(graphRef.current, 256);
    }, 140);
  }, [contentSignature]);

  const selectedNode = selectedNodeId
    ? graph.nodes.find((n) => n.id === selectedNodeId) ?? null
    : null;
  const activeTex = textures.find((t) => t.id === activeTextureId) ?? textures[0] ?? null;

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (d.kind === 'pan') {
        setPan({ x: d.origX + dx, y: d.origY + dy });
      } else if (d.kind === 'node' && d.nodeId) {
        const nid = d.nodeId;
        setGraph((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === nid ? { ...n, x: Math.round(d.origX + dx / zoom), y: Math.round(d.origY + dy / zoom) } : n
          ),
        }));
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [zoom]);

  const addNode = (type: TextureNodeType) => {
    const def = TEXTURE_NODE_DEFS[type];
    const id = `n_${type}_${Date.now().toString(36).slice(-4)}`;
    const newNode: TextureGraphNode = {
      id,
      type,
      label: def.label,
      x: Math.round((-pan.x + 260) / zoom + (Math.random() - 0.5) * 60),
      y: Math.round((-pan.y + 180) / zoom + (Math.random() - 0.5) * 60),
      params: { ...def.defaultParams },
    };
    setGraph((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
    setSelectedNodeId(id);
  };

  const deleteSelectedNode = () => {
    if (!selectedNode || selectedNode.type === 'output') return;
    setGraph((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => n.id !== selectedNode.id),
      edges: prev.edges.filter(
        (e) => e.fromNodeId !== selectedNode.id && e.toNodeId !== selectedNode.id
      ),
    }));
    setSelectedNodeId(graph.nodes[0]?.id ?? '');
  };

  const updateNodeParam = (nodeId: string, key: string, value: number | string | boolean) => {
    setGraph((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) =>
        n.id === nodeId ? { ...n, params: { ...n.params, [key]: value } } : n
      ),
    }));
  };

  const handleInputPortClick = (toNodeId: string, toPort: string) => {
    if (pendingFrom) {
      if (pendingFrom.nodeId === toNodeId) {
        setPendingFrom(null);
        return;
      }
      setGraph((prev) => {
        const filtered = prev.edges.filter(
          (e) => !(e.toNodeId === toNodeId && e.toPort === toPort)
        );
        return {
          ...prev,
          edges: [
            ...filtered,
            {
              id: `e_${Date.now().toString(36)}`,
              fromNodeId: pendingFrom.nodeId,
              fromPort: pendingFrom.port,
              toNodeId,
              toPort,
            },
          ],
        };
      });
      setPendingFrom(null);
    } else {
      setGraph((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => !(e.toNodeId === toNodeId && e.toPort === toPort)),
      }));
    }
  };

  const getPortCoords = (node: TextureGraphNode, kind: 'in' | 'out', portId: string) => {
    const def = TEXTURE_NODE_DEFS[node.type];
    const list = kind === 'in' ? def.inputs : def.outputs;
    const idx = Math.max(0, list.findIndex((p) => p.id === portId));
    return {
      x: kind === 'in' ? node.x : node.x + NODE_WIDTH,
      y: node.y + PORT_START_Y + idx * PORT_ROW_H + 8,
    };
  };

  const bakeAtResolution = async (mode: 'update' | 'new' | 'apply') => {
    if (bakingRes) return;
    setBakingRes(true);
    setBakeProgress({ percent: 4, label: `Starting ${exportRes}×${exportRes} bake...` });
    setStatusMessage(`Evaluating procedural PBR graph at ${exportRes}×${exportRes}...`);

    try {
      let raw: RawChannelBuffers;
      if (workerRef.current && !workerFailedRef.current) {
        raw = await new Promise<RawChannelBuffers>((resolve, reject) => {
          const jid = ++jobIdRef.current;
          bakeResolverRef.current = { jobId: jid, resolve, reject };
          const req: GraphWorkerRequest = {
            jobId: jid,
            kind: 'bake',
            graph: graphRef.current,
            size: exportRes,
            includeThumbs: false,
          };
          workerRef.current!.postMessage(req);
        });
      } else {
        await new Promise((r) => setTimeout(r, 20));
        raw = evaluateTextureGraphRaw(graphRef.current, exportRes, false);
      }

      setBakeProgress({ percent: 96, label: 'Encoding PNG channels...' });
      await new Promise((r) => setTimeout(r, 15));

      const maps = {
        albedoDataUrl: rgbaBufferToDataUrl(raw.albedo, exportRes),
        normalDataUrl: rgbaBufferToDataUrl(raw.normal, exportRes),
        roughnessDataUrl: rgbaBufferToDataUrl(raw.roughness, exportRes),
        metalnessDataUrl: rgbaBufferToDataUrl(raw.metalness, exportRes),
        aoDataUrl: rgbaBufferToDataUrl(raw.ao, exportRes),
        heightDataUrl: rgbaBufferToDataUrl(raw.height, exportRes),
        emissiveDataUrl: rgbaBufferToDataUrl(raw.emissive, exportRes),
      };

      if (mode === 'update' && activeTex) {
        updateTexture(activeTex.id, { size: exportRes, ...maps }, true);
        setStatusMessage(`Updated "${activeTex.name}" (${exportRes}×${exportRes}) in ${raw.elapsedMs}ms`);
      } else {
        createTextureFromMaps(
          graph.name || 'Procedural_PBR',
          exportRes,
          maps,
          mode === 'apply' ? selectedObjectId : null
        );
      }
    } catch (err) {
      setStatusMessage(`Bake failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBakingRes(false);
      setBakeProgress(null);
    }
  };

  const activePreviewRgba = previewData ? previewData[previewChannel] : undefined;

  const downloadActiveChannel = () => {
    if (!previewData || !activePreviewRgba) return;
    const url = rgbaBufferToDataUrl(activePreviewRgba, previewData.size);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${graph.name}_${previewChannel}.png`;
    a.click();
  };

  const renderParamControl = (node: TextureGraphNode, key: string, val: number | string | boolean) => {
    if (typeof val === 'boolean') {
      return (
        <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <input
            type="checkbox"
            checked={val}
            onChange={(e) => updateNodeParam(node.id, key, e.target.checked)}
          />
          {key}
        </label>
      );
    }
    if (typeof val === 'string' && val.startsWith('#')) {
      return (
        <div key={key} className="field-row">
          <label>{key}</label>
          <input
            type="color"
            value={val}
            onChange={(e) => updateNodeParam(node.id, key, e.target.value)}
          />
        </div>
      );
    }
    if (key === 'mode') {
      const options =
        node.type === 'blend'
          ? ['mix', 'multiply', 'screen', 'overlay', 'add', 'subtract', 'min', 'max']
          : node.type === 'voronoi'
          ? ['edge', 'f1', 'f2', 'cell']
          : node.type === 'slopeBlur'
          ? ['min', 'max', 'blur']
          : ['stripes', 'linear', 'radial', 'checker'];
      return (
        <div key={key} className="field-row">
          <label>mode</label>
          <select
            style={{ width: 125 }}
            value={String(val)}
            onChange={(e) => updateNodeParam(node.id, key, e.target.value)}
          >
            {options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      );
    }

    const num = Number(val);
    let min = 0, max = 1, step = 0.02;
    if (key === 'scale' || key === 'rows' || key === 'cols' || key === 'repeat') {
      min = 1; max = 24; step = 1;
    } else if (key === 'octaves') {
      min = 1; max = 7; step = 1;
    } else if (key === 'seed') {
      min = 1; max = 200; step = 1;
    } else if (key === 'angle') {
      min = 0; max = 360; step = 5;
    } else if (key === 'radius' || key === 'samples') {
      min = 1; max = 14; step = 1;
    } else if (key === 'strength' || key === 'power' || key === 'gamma') {
      min = 0.2; max = 6; step = 0.1;
    } else if (key === 'intensity') {
      min = 0.005; max = node.type === 'ao' ? 3 : 0.25; step = node.type === 'ao' ? 0.05 : 0.005;
    } else if (key === 'mortar' || key === 'bevel') {
      min = 0.005; max = 0.3; step = 0.005;
    }

    return (
      <div key={key} className="field-row">
        <label>
          {key} ({Number.isInteger(step) ? num : num.toFixed(2)})
        </label>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={num}
          onChange={(e) => updateNodeParam(node.id, key, Number(e.target.value))}
        />
      </div>
    );
  };

  const leftContent = (
    <>
      <div>
        <div className="section-title">Graph Presets</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
          {TEXTURE_GRAPH_PRESETS.map((pr) => (
            <button
              key={pr.id}
              className="btn sm"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                const cloned: TextureGraphData = JSON.parse(JSON.stringify(pr.graph));
                setGraph(cloned);
                setSelectedNodeId(cloned.nodes[0]?.id ?? '');
                setPendingFrom(null);
                setStatusMessage(`Loaded Procedural Texture Graph preset "${pr.label}"`);
              }}
            >
              <Sparkles size={12} /> {pr.label}
            </button>
          ))}
        </div>
      </div>

      <div className="divider" />

      {(['Generator', 'Filter', 'PBR'] as const).map((cat) => (
        <div key={cat}>
          <div className="section-title">Add {cat} Node</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 5 }}>
            {Object.values(TEXTURE_NODE_DEFS)
              .filter((d) => d.category === cat)
              .map((d) => (
                <button
                  key={d.type}
                  className="btn sm"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => addNode(d.type)}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 99,
                      background: d.color,
                      display: 'inline-block',
                      flexShrink: 0,
                    }}
                  />
                  <Plus size={11} /> {d.label}
                </button>
              ))}
          </div>
        </div>
      ))}
    </>
  );

  const centerContent = (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: 'var(--bg-root)',
        backgroundImage:
          'radial-gradient(circle, rgba(128,145,175,0.22) 1px, transparent 1px)',
        backgroundSize: `${Math.max(12, Math.round(22 * zoom))}px ${Math.max(12, Math.round(22 * zoom))}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
      onContextMenu={(e) => e.preventDefault()}
      onAuxClick={(e) => {
        if (e.button === 1) e.preventDefault();
      }}
      onPointerDownCapture={(e) => {
        // Middle mouse button (wheel press) or Right mouse button ALWAYS pans the graph anywhere!
        if (e.button === 1 || e.button === 2) {
          e.preventDefault();
          e.stopPropagation();
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          dragRef.current = {
            kind: 'pan',
            startX: e.clientX,
            startY: e.clientY,
            origX: pan.x,
            origY: pan.y,
          };
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // Clicking empty canvas clears node focus & blurs focused inputs, and drags to pan!
        setSelectedNodeId('');
        setPendingFrom(null);
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        dragRef.current = {
          kind: 'pan',
          startX: e.clientX,
          startY: e.clientY,
          origX: pan.x,
          origY: pan.y,
        };
      }}
      onWheel={(e) => {
        e.preventDefault();
        setZoom((z) => Math.max(0.35, Math.min(2.0, z * (e.deltaY > 0 ? 0.92 : 1.08))));
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
          pointerEvents: 'none',
        }}
      >
        {/* Bezier Wires SVG */}
        <svg
          style={{
            position: 'absolute',
            inset: -2000,
            width: 6000,
            height: 6000,
            pointerEvents: 'none',
            overflow: 'visible',
          }}
        >
          <g transform="translate(2000, 2000)">
            {graph.edges.map((edge) => {
              const fromN = graph.nodes.find((n) => n.id === edge.fromNodeId);
              const toN = graph.nodes.find((n) => n.id === edge.toNodeId);
              if (!fromN || !toN) return null;
              const a = getPortCoords(fromN, 'out', edge.fromPort);
              const b = getPortCoords(toN, 'in', edge.toPort);
              const dx = Math.max(45, Math.abs(b.x - a.x) * 0.55);
              const d = `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
              const strokeColor = TEXTURE_NODE_DEFS[fromN.type].color;
              return (
                <path
                  key={edge.id}
                  d={d}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={2.4}
                  strokeOpacity={0.85}
                />
              );
            })}
          </g>
        </svg>

        {/* Draggable Node Cards (zero texture re-eval on drag!) */}
        {graph.nodes.map((node) => {
          const def = TEXTURE_NODE_DEFS[node.type];
          const isSel = node.id === selectedNodeId;
          const thumbRgba = previewData?.nodeThumbs[node.id];
          const rows = Math.max(def.inputs.length, def.outputs.length);
          return (
            <div
              key={node.id}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                setSelectedNodeId(node.id);
                dragRef.current = {
                  kind: 'node',
                  nodeId: node.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: node.x,
                  origY: node.y,
                };
              }}
              style={{
                position: 'absolute',
                left: node.x,
                top: node.y,
                width: NODE_WIDTH,
                borderRadius: 8,
                background: 'var(--bg-panel)',
                border: `1.5px solid ${isSel ? 'var(--accent)' : 'var(--border-strong)'}`,
                boxShadow: isSel ? '0 0 0 2px var(--accent-soft), var(--shadow-float)' : 'var(--shadow-float)',
                overflow: 'visible',
                cursor: 'grab',
                pointerEvents: 'auto',
              }}
            >
              {/* Header */}
              <div
                style={{
                  padding: '6px 9px',
                  borderRadius: '7px 7px 0 0',
                  background: def.color,
                  color: '#ffffff',
                  fontWeight: 600,
                  fontSize: 11,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {node.label}
                </span>
                <span style={{ opacity: 0.78, fontSize: 10 }}>{def.category}</span>
              </div>

              {/* Ports Area */}
              <div style={{ position: 'relative', minHeight: Math.max(26, rows * PORT_ROW_H + 14), padding: '10px 0 6px' }}>
                {def.inputs.map((inp, idx) => {
                  const connected = graph.edges.some(
                    (e) => e.toNodeId === node.id && e.toPort === inp.id
                  );
                  return (
                    <div
                      key={inp.id}
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 10 + idx * PORT_ROW_H,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        height: 16,
                      }}
                    >
                      <button
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleInputPortClick(node.id, inp.id);
                        }}
                        title={
                          pendingFrom
                            ? `Connect to ${inp.label}`
                            : connected
                            ? `Click to disconnect ${inp.label}`
                            : `Input: ${inp.label}`
                        }
                        style={{
                          width: 12,
                          height: 12,
                          marginLeft: -6,
                          borderRadius: 99,
                          border: '2px solid var(--bg-panel)',
                          background: pendingFrom
                            ? '#f59e0b'
                            : connected
                            ? '#3ddc97'
                            : 'var(--border-strong)',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      />
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{inp.label}</span>
                    </div>
                  );
                })}

                {def.outputs.map((outp, idx) => {
                  const isPending =
                    pendingFrom?.nodeId === node.id && pendingFrom.port === outp.id;
                  return (
                    <div
                      key={outp.id}
                      style={{
                        position: 'absolute',
                        right: 0,
                        top: 10 + idx * PORT_ROW_H,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        height: 16,
                      }}
                    >
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{outp.label}</span>
                      <button
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPendingFrom(
                            isPending ? null : { nodeId: node.id, port: outp.id }
                          );
                        }}
                        title={`Connect from ${outp.label}`}
                        style={{
                          width: 12,
                          height: 12,
                          marginRight: -6,
                          borderRadius: 99,
                          border: '2px solid var(--bg-panel)',
                          background: isPending ? '#f59e0b' : def.color,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Zero-lag Square 1:1 Canvas Thumbnail */}
              {thumbRgba && previewData && (
                <div style={{ padding: '4px 10px 10px', display: 'flex', justifyContent: 'center' }}>
                  <RgbaCanvas
                    rgba={thumbRgba}
                    size={previewData.thumbSize}
                    style={{
                      width: 118,
                      height: 118,
                      aspectRatio: '1',
                      borderRadius: 5,
                      border: '1px solid var(--border)',
                      display: 'block',
                      pointerEvents: 'none',
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Floating Zoom, Eval Speed & Wiring Hint */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          display: 'flex',
          gap: 6,
          alignItems: 'center',
          padding: '5px 8px',
          borderRadius: 8,
          background: 'var(--bg-toolbar)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <button className="btn sm" onClick={() => setZoom((z) => Math.min(2, z * 1.15))}>
          <ZoomIn size={13} />
        </button>
        <button className="btn sm" onClick={() => setZoom((z) => Math.max(0.35, z * 0.85))}>
          <ZoomOut size={13} />
        </button>
        <button
          className="btn sm"
          onClick={() => {
            setPan({ x: 24, y: 24 });
            setZoom(0.92);
          }}
        >
          <RefreshCw size={13} />
        </button>
        {previewData && (
          <span
            style={{
              fontSize: 10.5,
              padding: '2px 6px',
              borderRadius: 99,
              background: 'var(--accent-soft)',
              color: 'var(--accent-active-text)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {previewData.elapsedMs}ms · {previewData.size}px
          </span>
        )}
        <span style={{ fontSize: 11, color: pendingFrom ? 'var(--accent-warn)' : 'var(--text-muted)', marginLeft: 2 }}>
          {pendingFrom
            ? 'Click any Input port to connect wire...'
            : 'Output dot → Input dot to wire · Click Input dot to unplug'}
        </span>
      </div>
    </div>
  );

  const rightContent = (
    <>
      <div>
        <div className="field-row" style={{ marginBottom: 6 }}>
          <span className="section-title">PBR Channel Preview</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              className={`btn sm ${tile2x2 ? 'primary' : ''}`}
              onClick={() => setTile2x2((v) => !v)}
              title="Seamless 2×2 Tiling Check"
            >
              <Grid2x2 size={12} /> 2×2
            </button>
            <button className="btn sm" onClick={downloadActiveChannel} title="Download Channel PNG">
              <Download size={12} />
            </button>
          </div>
        </div>

        <div
          style={{
            width: '100%',
            aspectRatio: '1',
            borderRadius: 8,
            border: '1px solid var(--border)',
            overflow: 'hidden',
            background: 'var(--bg-input)',
          }}
        >
          <RgbaCanvas
            rgba={activePreviewRgba}
            size={previewData?.size ?? 128}
            tile2x2={tile2x2}
            style={{ width: '100%', height: '100%', display: 'block' }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
          {CHANNELS.map((c) => (
            <button
              key={c.key}
              className={`btn sm ${previewChannel === c.key ? 'primary' : ''}`}
              onClick={() => setPreviewChannel(c.key)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="divider" />

      {selectedNode ? (
        <div>
          <div className="field-row" style={{ marginBottom: 6 }}>
            <span className="section-title">Node: {selectedNode.label}</span>
            {selectedNode.type !== 'output' && (
              <button className="btn sm danger" onClick={deleteSelectedNode} title="Delete Node">
                <Trash2 size={12} />
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              type="text"
              value={selectedNode.label}
              onChange={(e) => {
                const lbl = e.target.value;
                setGraph((prev) => ({
                  ...prev,
                  nodes: prev.nodes.map((n) => (n.id === selectedNode.id ? { ...n, label: lbl } : n)),
                }));
              }}
            />
            {Object.entries(selectedNode.params).map(([k, v]) =>
              renderParamControl(selectedNode, k, v)
            )}
            {Object.keys(selectedNode.params).length === 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Connect generator/filter nodes into any of the 7 PBR channels (Albedo, Normal, Roughness, Metalness, AO, Height, Emissive).
              </div>
            )}
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          No node selected. Click any node to edit parameters, or drag canvas / middle-mouse to pan.
        </div>
      )}

      <div className="divider" />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="section-title">Bake & Export (Up to 4K Seamless)</div>
        <input
          type="text"
          value={graph.name}
          onChange={(e) => setGraph((prev) => ({ ...prev, name: e.target.value }))}
          placeholder="Material Name"
        />
        <div className="field-row">
          <label>Output Size</label>
          <select
            style={{ width: 135 }}
            value={exportRes}
            onChange={(e) => setExportRes(Number(e.target.value))}
          >
            <option value={256}>256 × 256</option>
            <option value={512}>512 × 512</option>
            <option value={1024}>1024 × 1024 (1K)</option>
            <option value={2048}>2048 × 2048 (2K)</option>
            <option value={4096}>4096 × 4096 (4K)</option>
          </select>
        </div>

        {bakeProgress && (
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
                  width: `${bakeProgress.percent}%`,
                  height: '100%',
                  background: 'var(--accent)',
                  transition: 'width 0.12s ease',
                }}
              />
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
              {bakeProgress.label} ({bakeProgress.percent}%)
            </div>
          </div>
        )}

        <button
          className="btn primary"
          disabled={bakingRes}
          onClick={() => bakeAtResolution('apply')}
        >
          <Wand2 size={14} /> {bakingRes ? 'Baking in Worker...' : `Bake ${exportRes}px & Apply to 3D`}
        </button>
        <button
          className="btn"
          disabled={bakingRes || !activeTex}
          onClick={() => bakeAtResolution('update')}
        >
          Update Active Texture ({activeTex?.name})
        </button>
        <button className="btn" disabled={bakingRes} onClick={() => bakeAtResolution('new')}>
          Save as New PBR Texture Asset
        </button>
      </div>
    </>
  );

  return (
    <ResizableLayout
      leftTitle="Node Palette"
      leftContent={leftContent}
      centerContent={centerContent}
      rightTitle="PBR Preview & Inspector"
      rightContent={rightContent}
    />
  );
};
