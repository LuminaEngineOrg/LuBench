import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  GitBranch,
  Maximize2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudioStore, type ShaderAsset } from '../../store/useStudioStore';
import {
  compileShaderGraph,
  PORT_TYPE_COLORS,
  SHADER_GRAPH_PRESETS,
  SHADER_NODE_DEFS,
  type ShaderGraphData,
  type ShaderGraphNode,
  type ShaderNodeCategory,
  type ShaderNodeType,
} from '../../utils/shaderGraph';

const NODE_WIDTH = 186;
const PORT_START_Y = 40;
const PORT_ROW_H = 22;

const CATEGORY_COLORS: Record<ShaderNodeCategory, string> = {
  Input: '#2563eb',
  Procedural: '#7c3aed',
  Math: '#0891b2',
  Vector: '#059669',
  Output: '#d97706',
};

const NODE_CATEGORIES: ShaderNodeCategory[] = ['Input', 'Procedural', 'Math', 'Vector', 'Output'];

interface ShaderGraphPanelProps {
  shader: ShaderAsset;
  onSwitchToCode: () => void;
}

export const ShaderGraphPanel: React.FC<ShaderGraphPanelProps> = ({
  shader,
  onSwitchToCode,
}) => {
  const { textures, updateShader, updateShaderUniforms, setStatusMessage } = useStudioStore();

  const graph: ShaderGraphData = useMemo(() => {
    if (shader.graph && shader.graph.nodes.length > 0) return shader.graph;
    return JSON.parse(JSON.stringify(SHADER_GRAPH_PRESETS[0].graph));
  }, [shader.id, shader.graph]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    () => graph.nodes[graph.nodes.length - 1]?.id ?? null
  );
  const [pendingFrom, setPendingFrom] = useState<{
    nodeId: string;
    port: string;
    x: number;
    y: number;
  } | null>(null);
  const [cursorGraphPos, setCursorGraphPos] = useState<{ x: number; y: number } | null>(null);
  const [pan, setPan] = useState({ x: 30, y: 30 });
  const [zoom, setZoom] = useState(0.92);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [nodeSearch, setNodeSearch] = useState('');

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    kind: 'node' | 'pan';
    nodeId?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const graphRef = useRef(graph);
  graphRef.current = graph;

  useEffect(() => {
    if (!selectedNodeId || !graph.nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(graph.nodes[graph.nodes.length - 1]?.id ?? null);
    }
  }, [shader.id, graph.nodes, selectedNodeId]);

  const commitGraph = (nextGraph: ShaderGraphData, compile = true) => {
    if (!compile) {
      updateShader(shader.id, { graph: nextGraph, sourceMode: 'graph' });
      return;
    }
    const compiled = compileShaderGraph(nextGraph);
    updateShader(shader.id, {
      graph: nextGraph,
      sourceMode: 'graph',
      vertexShader: compiled.vertexShader,
      fragmentShader: compiled.fragmentShader,
      textureId: compiled.textureId,
    });
  };

  // Dragging nodes & panning canvas
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (d) {
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (d.kind === 'pan') {
          setPan({ x: d.origX + dx, y: d.origY + dy });
        } else if (d.kind === 'node' && d.nodeId) {
          const nid = d.nodeId;
          const next: ShaderGraphData = {
            ...graphRef.current,
            nodes: graphRef.current.nodes.map((n) =>
              n.id === nid
                ? {
                    ...n,
                    x: Math.round(d.origX + dx / zoom),
                    y: Math.round(d.origY + dy / zoom),
                  }
                : n
            ),
          };
          // Position-only move: skip GLSL recompile for silky-smooth 60fps dragging
          updateShader(shader.id, { graph: next });
        }
      }

      if (pendingFrom && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        setCursorGraphPos({
          x: (e.clientX - rect.left - pan.x) / zoom,
          y: (e.clientY - rect.top - pan.y) / zoom,
        });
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
  }, [zoom, pan.x, pan.y, pendingFrom, shader.id, updateShader]);

  // Delete selected node with Delete/Backspace
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'Escape') {
        setPendingFrom(null);
        setAddMenuOpen(false);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeId) {
        const node = graphRef.current.nodes.find((n) => n.id === selectedNodeId);
        if (node && node.type !== 'pbr_output' && node.type !== 'unlit_output') {
          e.preventDefault();
          removeNode(selectedNodeId);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedNodeId]);

  const addNode = (type: ShaderNodeType) => {
    const def = SHADER_NODE_DEFS[type];
    const isOutput = type === 'pbr_output' || type === 'unlit_output';

    if (isOutput) {
      // Switch existing output node type while preserving compatible edges
      const existingOut = graph.nodes.find(
        (n) => n.type === 'pbr_output' || n.type === 'unlit_output'
      );
      if (existingOut) {
        if (existingOut.type === type) {
          setSelectedNodeId(existingOut.id);
          setAddMenuOpen(false);
          return;
        }
        const nextNodes = graph.nodes.map((n) =>
          n.id === existingOut.id
            ? { ...n, type, label: def.label, params: { ...def.defaultParams } }
            : n
        );
        const nextEdges = graph.edges
          .map((e) => {
            if (e.toNode !== existingOut.id) return e;
            if (type === 'pbr_output' && e.toPort === 'color') {
              return { ...e, toPort: 'baseColor' };
            }
            if (type === 'unlit_output' && e.toPort === 'baseColor') {
              return { ...e, toPort: 'color' };
            }
            const allowed = def.inputs.some((i) => i.id === e.toPort);
            return allowed ? e : null;
          })
          .filter((e): e is NonNullable<typeof e> => e !== null);
        commitGraph({ nodes: nextNodes, edges: nextEdges });
        setSelectedNodeId(existingOut.id);
        setAddMenuOpen(false);
        setStatusMessage(`Switched Shader Graph output to ${def.label}`);
        return;
      }
    }

    const id = `n_${type}_${Date.now().toString(36).slice(-4)}`;
    const newNode: ShaderGraphNode = {
      id,
      type,
      label: def.label,
      x: Math.round((-pan.x + 280) / zoom + (Math.random() - 0.5) * 60),
      y: Math.round((-pan.y + 180) / zoom + (Math.random() - 0.5) * 60),
      params: { ...def.defaultParams },
    };
    commitGraph({
      nodes: [...graph.nodes, newNode],
      edges: graph.edges,
    });
    setSelectedNodeId(id);
    setAddMenuOpen(false);
    setStatusMessage(`Added "${def.label}" node to Shader Graph`);
  };

  const removeNode = (nodeId: string) => {
    const node = graphRef.current.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    if (node.type === 'pbr_output' || node.type === 'unlit_output') {
      setStatusMessage('Cannot delete the Output node (switch between PBR / Unlit instead)');
      return;
    }
    const next: ShaderGraphData = {
      nodes: graphRef.current.nodes.filter((n) => n.id !== nodeId),
      edges: graphRef.current.edges.filter((e) => e.fromNode !== nodeId && e.toNode !== nodeId),
    };
    commitGraph(next);
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  };

  const updateNodeParam = (nodeId: string, key: string, value: number | string | boolean) => {
    const next: ShaderGraphData = {
      ...graph,
      nodes: graph.nodes.map((n) =>
        n.id === nodeId ? { ...n, params: { ...n.params, [key]: value } } : n
      ),
    };
    commitGraph(next);
  };

  const updateNodeLabel = (nodeId: string, label: string) => {
    const next: ShaderGraphData = {
      ...graph,
      nodes: graph.nodes.map((n) => (n.id === nodeId ? { ...n, label } : n)),
    };
    commitGraph(next, false);
  };

  const loadGraphPreset = (presetIdx: number) => {
    const preset = SHADER_GRAPH_PRESETS[presetIdx];
    if (!preset) return;
    const copy: ShaderGraphData = JSON.parse(JSON.stringify(preset.graph));
    const compiled = compileShaderGraph(copy);
    updateShader(shader.id, {
      graph: copy,
      sourceMode: 'graph',
      vertexShader: compiled.vertexShader,
      fragmentShader: compiled.fragmentShader,
      textureId: compiled.textureId,
      tags: [...preset.tags],
    });
    updateShaderUniforms(shader.id, preset.uniforms);
    setSelectedNodeId(copy.nodes[copy.nodes.length - 1]?.id ?? null);
    setPan({ x: 24, y: 24 });
    setZoom(0.88);
    setStatusMessage(`Loaded Shader Graph template: ${preset.name}`);
  };

  const getPortPosition = (node: ShaderGraphNode, portId: string, isOutput: boolean) => {
    const def = SHADER_NODE_DEFS[node.type];
    const list = isOutput ? def.outputs : def.inputs;
    const idx = Math.max(0, list.findIndex((p) => p.id === portId));
    const y = node.y + PORT_START_Y + idx * PORT_ROW_H;
    const x = isOutput ? node.x + NODE_WIDTH : node.x;
    return { x, y };
  };

  const handleOutputPortClick = (e: React.MouseEvent, node: ShaderGraphNode, portId: string) => {
    e.stopPropagation();
    const pos = getPortPosition(node, portId, true);
    setPendingFrom({ nodeId: node.id, port: portId, x: pos.x, y: pos.y });
    setCursorGraphPos(pos);
  };

  const handleInputPortClick = (e: React.MouseEvent, targetNode: ShaderGraphNode, portId: string) => {
    e.stopPropagation();
    if (pendingFrom) {
      if (pendingFrom.nodeId === targetNode.id) {
        setPendingFrom(null);
        return;
      }
      // Replace any existing wire into this input port
      const filtered = graph.edges.filter(
        (ed) => !(ed.toNode === targetNode.id && ed.toPort === portId)
      );
      const nextEdge = {
        id: `e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        fromNode: pendingFrom.nodeId,
        fromPort: pendingFrom.port,
        toNode: targetNode.id,
        toPort: portId,
      };
      commitGraph({ nodes: graph.nodes, edges: [...filtered, nextEdge] });
      setPendingFrom(null);
    } else {
      // Clicking a connected input port disconnects it
      const hasEdge = graph.edges.some(
        (ed) => ed.toNode === targetNode.id && ed.toPort === portId
      );
      if (hasEdge) {
        commitGraph({
          nodes: graph.nodes,
          edges: graph.edges.filter(
            (ed) => !(ed.toNode === targetNode.id && ed.toPort === portId)
          ),
        });
      }
    }
  };

  const removeEdge = (edgeId: string) => {
    commitGraph({
      nodes: graph.nodes,
      edges: graph.edges.filter((e) => e.id !== edgeId),
    });
  };

  const fitView = () => {
    setPan({ x: 24, y: 24 });
    setZoom(0.88);
  };

  const selectedNode = selectedNodeId
    ? graph.nodes.find((n) => n.id === selectedNodeId) ?? null
    : null;
  const outputNode = graph.nodes.find(
    (n) => n.type === 'pbr_output' || n.type === 'unlit_output'
  );
  const isPbrOutput = outputNode?.type === 'pbr_output';

  const filteredNodeDefs = useMemo(() => {
    const q = nodeSearch.trim().toLowerCase();
    return Object.values(SHADER_NODE_DEFS).filter(
      (d) =>
        !q ||
        d.label.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q)
    );
  }, [nodeSearch]);

  const bezierPath = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = Math.max(45, Math.abs(x2 - x1) * 0.5);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* Top Graph Toolbar */}
      <div
        className="panel-header"
        style={{ gap: 6, flexWrap: 'wrap', padding: '6px 10px', minHeight: 38 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <button
              className="btn sm primary"
              onClick={() => setAddMenuOpen((v) => !v)}
              title="Add Shader Node"
            >
              <Plus size={12} /> Add Node
            </button>
            {addMenuOpen && (
              <div className="sg-add-menu" onClick={(e) => e.stopPropagation()}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <Search size={12} style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    placeholder="Filter nodes..."
                    value={nodeSearch}
                    onChange={(e) => setNodeSearch(e.target.value)}
                    autoFocus
                    style={{ fontSize: 11, padding: '3px 6px' }}
                  />
                </div>
                <div style={{ maxHeight: 300, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {NODE_CATEGORIES.map((cat) => {
                    const items = filteredNodeDefs.filter((d) => d.category === cat);
                    if (items.length === 0) return null;
                    return (
                      <div key={cat}>
                        <div
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            color: CATEGORY_COLORS[cat],
                            marginBottom: 3,
                            letterSpacing: 0.5,
                          }}
                        >
                          {cat}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          {items.map((def) => (
                            <button
                              key={def.type}
                              className="sg-add-item"
                              onClick={() => addNode(def.type)}
                              title={def.description}
                            >
                              <span>{def.label}</span>
                              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                {def.outputs[0]?.type ?? 'surface'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <select
            style={{ width: 158, fontSize: 11, padding: '3px 6px' }}
            value=""
            onChange={(e) => {
              const idx = Number(e.target.value);
              if (!Number.isNaN(idx)) loadGraphPreset(idx);
            }}
            title="Load a Shader Graph template"
          >
            <option value="">Templates ({SHADER_GRAPH_PRESETS.length})...</option>
            {SHADER_GRAPH_PRESETS.map((pr, idx) => (
              <option key={pr.id} value={idx}>
                {pr.name.replace(/_/g, ' ')}
              </option>
            ))}
          </select>

          <button
            className={`btn sm ${isPbrOutput ? 'active' : ''}`}
            onClick={() => addNode(isPbrOutput ? 'unlit_output' : 'pbr_output')}
            title="Switch Output Node between Physically-Based (PBR) and Unlit"
          >
            <Sparkles size={12} /> {isPbrOutput ? 'PBR Output' : 'Unlit Output'}
          </button>

          {shader.sourceMode === 'code' && (
            <button
              className="btn sm"
              style={{ borderColor: 'var(--accent-warn)', color: 'var(--accent-warn)' }}
              onClick={() => {
                commitGraph(graph, true);
                setStatusMessage('Recompiled Shader Graph → GLSL');
              }}
              title="Recompile this graph and overwrite manual GLSL code edits"
            >
              <GitBranch size={12} /> Sync Graph → GLSL
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button
            className="btn sm"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
            title="Zoom Out"
          >
            <ZoomOut size={12} />
          </button>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', minWidth: 34, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            className="btn sm"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
            title="Zoom In"
          >
            <ZoomIn size={12} />
          </button>
          <button className="btn sm" onClick={fitView} title="Reset View">
            <Maximize2 size={12} />
          </button>
          <button className="btn sm" onClick={onSwitchToCode} title="Inspect & edit compiled GLSL">
            <Code2 size={12} /> View GLSL
          </button>
        </div>
      </div>

      {/* Main Split: Interactive Node Graph Canvas + Selected Node Inspector Strip */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        <div
          ref={canvasRef}
          className="sg-canvas"
          style={{
            backgroundPosition: `${pan.x}px ${pan.y}px`,
            backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          }}
          onPointerDown={(e) => {
            if (e.button === 0 || e.button === 1) {
              setAddMenuOpen(false);
              setPendingFrom(null);
              dragRef.current = {
                kind: 'pan',
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              };
            }
          }}
          onWheel={(e) => {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.08 : -0.08;
            setZoom((z) => Math.max(0.45, Math.min(1.6, Number((z + delta).toFixed(2)))));
          }}
        >
          {/* Hint Pill */}
          <div className="sg-canvas-hint">
            {pendingFrom
              ? 'Click any Input port to connect • Esc or click canvas to cancel'
              : 'Click Output → Input to link • Click connected Input or wire to unlink • Del removes node'}
          </div>

          {/* Transformed Graph Layer */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
              pointerEvents: 'none',
            }}
          >
            {/* SVG Edges */}
            <svg
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: 4000,
                height: 4000,
                overflow: 'visible',
                pointerEvents: 'none',
              }}
            >
              {graph.edges.map((edge) => {
                const fromN = graph.nodes.find((n) => n.id === edge.fromNode);
                const toN = graph.nodes.find((n) => n.id === edge.toNode);
                if (!fromN || !toN) return null;
                const p1 = getPortPosition(fromN, edge.fromPort, true);
                const p2 = getPortPosition(toN, edge.toPort, false);
                const portDef = SHADER_NODE_DEFS[fromN.type].outputs.find(
                  (o) => o.id === edge.fromPort
                );
                const stroke = portDef ? PORT_TYPE_COLORS[portDef.type] : '#4f8cff';
                const d = bezierPath(p1.x, p1.y, p2.x, p2.y);
                return (
                  <g key={edge.id} style={{ pointerEvents: 'stroke', cursor: 'pointer' }}>
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeEdge(edge.id);
                      }}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={2.4}
                      strokeOpacity={0.9}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeEdge(edge.id);
                      }}
                    />
                  </g>
                );
              })}

              {/* Pending live connection wire */}
              {pendingFrom && cursorGraphPos && (
                <path
                  d={bezierPath(pendingFrom.x, pendingFrom.y, cursorGraphPos.x, cursorGraphPos.y)}
                  fill="none"
                  stroke="#38e8ff"
                  strokeWidth={2.2}
                  strokeDasharray="6 4"
                />
              )}
            </svg>

            {/* Nodes */}
            {graph.nodes.map((node) => {
              const def = SHADER_NODE_DEFS[node.type];
              const isSelected = node.id === selectedNodeId;
              const rows = Math.max(def.inputs.length, def.outputs.length);
              const headerColor = CATEGORY_COLORS[def.category];

              return (
                <div
                  key={node.id}
                  className={`sg-node ${isSelected ? 'selected' : ''}`}
                  style={{
                    left: node.x,
                    top: node.y,
                    width: NODE_WIDTH,
                    pointerEvents: 'auto',
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedNodeId(node.id);
                    setAddMenuOpen(false);
                    dragRef.current = {
                      kind: 'node',
                      nodeId: node.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: node.x,
                      origY: node.y,
                    };
                  }}
                >
                  <div className="sg-node-header" style={{ borderTopColor: headerColor }}>
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: headerColor,
                        flexShrink: 0,
                      }}
                    />
                    <span className="sg-node-title">{node.label}</span>
                    {node.type !== 'pbr_output' && node.type !== 'unlit_output' && (
                      <button
                        className="sg-node-del"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeNode(node.id);
                        }}
                        title="Delete node"
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>

                  <div
                    className="sg-node-body"
                    style={{ height: Math.max(24, rows * PORT_ROW_H + 10) }}
                  >
                    {/* Inputs */}
                    {def.inputs.map((inp, idx) => {
                      const connected = graph.edges.some(
                        (ed) => ed.toNode === node.id && ed.toPort === inp.id
                      );
                      const color = PORT_TYPE_COLORS[inp.type];
                      return (
                        <div
                          key={inp.id}
                          className="sg-port-row input"
                          style={{ top: idx * PORT_ROW_H + 4 }}
                        >
                          <button
                            className={`sg-port-dot ${connected ? 'connected' : ''}`}
                            style={{
                              borderColor: color,
                              background: connected ? color : 'var(--bg-root)',
                            }}
                            title={`${inp.label} (${inp.type})${connected ? ' — click to disconnect' : ''}`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => handleInputPortClick(e, node, inp.id)}
                          />
                          <span className="sg-port-label">{inp.label}</span>
                        </div>
                      );
                    })}

                    {/* Outputs */}
                    {def.outputs.map((outp, idx) => {
                      const color = PORT_TYPE_COLORS[outp.type];
                      const activePending =
                        pendingFrom?.nodeId === node.id && pendingFrom?.port === outp.id;
                      return (
                        <div
                          key={outp.id}
                          className="sg-port-row output"
                          style={{ top: idx * PORT_ROW_H + 4 }}
                        >
                          <span className="sg-port-label">{outp.label}</span>
                          <button
                            className={`sg-port-dot ${activePending ? 'connected' : ''}`}
                            style={{
                              borderColor: color,
                              background: color,
                              boxShadow: activePending ? `0 0 8px ${color}` : undefined,
                            }}
                            title={`${outp.label} (${outp.type}) — click to connect`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => handleOutputPortClick(e, node, outp.id)}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Selected Node Inspector Strip */}
        {selectedNode && (
          <div className="sg-inspector">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span
                className="badge-pill"
                style={{
                  borderColor: CATEGORY_COLORS[SHADER_NODE_DEFS[selectedNode.type].category],
                }}
              >
                {SHADER_NODE_DEFS[selectedNode.type].category}
              </span>
              <input
                type="text"
                value={selectedNode.label}
                onChange={(e) => updateNodeLabel(selectedNode.id, e.target.value)}
                style={{ width: 150, fontSize: 12, fontWeight: 600 }}
              />
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {SHADER_NODE_DEFS[selectedNode.type].description}
              </span>
            </div>

            <div className="sg-inspector-params">
              {Object.entries(selectedNode.params).map(([key, val]) => {
                // Special dropdowns
                if (selectedNode.type === 'math' && key === 'op') {
                  return (
                    <label key={key} className="sg-param-field">
                      <span>Operation</span>
                      <select
                        value={String(val)}
                        onChange={(e) => updateNodeParam(selectedNode.id, key, e.target.value)}
                      >
                        {['add', 'sub', 'mul', 'div', 'pow', 'min', 'max', 'mod', 'step', 'sin', 'cos', 'abs', 'fract', 'floor', 'sqrt', 'oneMinus'].map((op) => (
                          <option key={op} value={op}>{op}</option>
                        ))}
                      </select>
                    </label>
                  );
                }
                if (selectedNode.type === 'vec_math' && key === 'op') {
                  return (
                    <label key={key} className="sg-param-field">
                      <span>Op</span>
                      <select
                        value={String(val)}
                        onChange={(e) => updateNodeParam(selectedNode.id, key, e.target.value)}
                      >
                        {['add', 'sub', 'mul', 'dot', 'cross', 'normalize', 'distance', 'reflect'].map((op) => (
                          <option key={op} value={op}>{op}</option>
                        ))}
                      </select>
                    </label>
                  );
                }
                if (selectedNode.type === 'noise' && key === 'mode') {
                  return (
                    <label key={key} className="sg-param-field">
                      <span>Type</span>
                      <select
                        value={String(val)}
                        onChange={(e) => updateNodeParam(selectedNode.id, key, e.target.value)}
                      >
                        <option value="fbm">FBM</option>
                        <option value="value">Value</option>
                        <option value="voronoi">Voronoi</option>
                        <option value="cellular">Cellular Edges</option>
                        <option value="wave">Wave</option>
                      </select>
                    </label>
                  );
                }
                if (selectedNode.type === 'checker' && key === 'mode') {
                  return (
                    <label key={key} className="sg-param-field">
                      <span>Pattern</span>
                      <select
                        value={String(val)}
                        onChange={(e) => updateNodeParam(selectedNode.id, key, e.target.value)}
                      >
                        <option value="scanlines">Scanlines</option>
                        <option value="grid">Sci-Fi Grid</option>
                        <option value="checker">Checker</option>
                      </select>
                    </label>
                  );
                }
                if (selectedNode.type === 'uniform_color' && key === 'slot') {
                  return (
                    <label key={key} className="sg-param-field">
                      <span>Uniform</span>
                      <select
                        value={String(val)}
                        onChange={(e) => updateNodeParam(selectedNode.id, key, e.target.value)}
                      >
                        <option value="uColorA">uColorA</option>
                        <option value="uColorB">uColorB</option>
                      </select>
                    </label>
                  );
                }
                if (selectedNode.type === 'uniform_float' && key === 'slot') {
                  return (
                    <label key={key} className="sg-param-field">
                      <span>Uniform</span>
                      <select
                        value={String(val)}
                        onChange={(e) => updateNodeParam(selectedNode.id, key, e.target.value)}
                      >
                        <option value="uIntensity">uIntensity</option>
                        <option value="uSpeed">uSpeed</option>
                      </select>
                    </label>
                  );
                }
                if (selectedNode.type === 'texture_sample' && key === 'textureId') {
                  return (
                    <label key={key} className="sg-param-field">
                      <span>Texture</span>
                      <select
                        value={String(val)}
                        onChange={(e) => updateNodeParam(selectedNode.id, key, e.target.value)}
                      >
                        <option value="">(Active Project Texture)</option>
                        {textures.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }

                if (typeof val === 'boolean') {
                  return (
                    <label key={key} className="sg-param-field row">
                      <input
                        type="checkbox"
                        checked={val}
                        onChange={(e) => updateNodeParam(selectedNode.id, key, e.target.checked)}
                      />
                      <span>{key}</span>
                    </label>
                  );
                }

                if (typeof val === 'string' && val.startsWith('#')) {
                  return (
                    <label key={key} className="sg-param-field">
                      <span>{key}</span>
                      <input
                        type="color"
                        value={val}
                        onChange={(e) => updateNodeParam(selectedNode.id, key, e.target.value)}
                      />
                    </label>
                  );
                }

                if (typeof val === 'number') {
                  return (
                    <label key={key} className="sg-param-field">
                      <span>{key}</span>
                      <input
                        type="number"
                        step={0.05}
                        value={val}
                        onChange={(e) =>
                          updateNodeParam(selectedNode.id, key, Number(e.target.value))
                        }
                        style={{ width: 76 }}
                      />
                    </label>
                  );
                }

                return null;
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

