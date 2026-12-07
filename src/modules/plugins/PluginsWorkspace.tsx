import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  Play,
  Plus,
  Puzzle,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  BUILTIN_PLUGINS,
  executeStudioPlugin,
  getRegisteredCustomExporters,
  type PluginExecutionResult,
  type StudioPlugin,
} from '../../utils/pluginSystem';
import { downloadBlob } from '../../utils/exporters';
import { ResizableLayout } from '../../components/ResizableLayout';
import { translate } from '../../utils/i18n';

export const PluginsWorkspace: React.FC = () => {
  const {
    language,
    projectName,
    objects,
    userPlugins,
    addUserPlugin,
    updateUserPlugin,
    removeUserPlugin,
    setActiveTab,
    setStatusMessage,
  } = useStudioStore();

  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const allPlugins = useMemo<StudioPlugin[]>(
    () => [...userPlugins, ...BUILTIN_PLUGINS],
    [userPlugins]
  );

  const [selectedId, setSelectedId] = useState<string>(allPlugins[0]?.id ?? '');
  const [draftCode, setDraftCode] = useState<string>(allPlugins[0]?.code ?? '');
  const [lastResult, setLastResult] = useState<PluginExecutionResult | null>(null);
  const [exporterTick, setExporterTick] = useState(0);

  const active = allPlugins.find((p) => p.id === selectedId) ?? allPlugins[0] ?? null;
  const registeredExporters = useMemo(() => getRegisteredCustomExporters(), [exporterTick]);

  const selectPlugin = (p: StudioPlugin) => {
    setSelectedId(p.id);
    setDraftCode(p.code);
    setLastResult(null);
  };

  const handleNewPlugin = () => {
    const created = addUserPlugin({
      name: `Custom_Generator_${userPlugins.length + 1}`,
      kind: 'generator',
      description: 'Custom JS procedural generator script',
      author: 'User',
      enabled: true,
      code: `// Custom LuBench JS/TS Plugin
// Run to spawn procedural geometry into the 3D scene!
const base = api.builders.cylinder(0.6, 0.8, 1.4, 10);
api.createMesh('Custom_Pillar', base.positions, base.uvs, {
  position: { x: 0, y: 0.7, z: 0 },
  material: { color: '#38bdf8', roughness: 0.35, metalness: 0.65 }
});
api.log('Spawned Custom_Pillar!');`,
    });
    selectPlugin(created);
  };

  const handleRun = () => {
    if (!active) return;
    if (!active.builtin) {
      updateUserPlugin(active.id, { code: draftCode });
    }
    const res = executeStudioPlugin({ ...active, code: draftCode });
    setLastResult(res);
    setExporterTick((t) => t + 1);
  };

  const handleRunCustomExporter = (expName: string, extension: string, run: (objs: typeof objects, name: string) => string) => {
    try {
      const content = run(objects, projectName);
      downloadBlob(new Blob([content], { type: 'text/plain;charset=utf-8' }), `${projectName}${extension}`);
      setStatusMessage(`Exported via plugin "${expName}" → ${projectName}${extension}`);
    } catch (err) {
      setStatusMessage(`Exporter "${expName}" failed: ${String(err)}`);
    }
  };

  const leftContent = (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {allPlugins.map((p) => (
          <div
            key={p.id}
            className={`list-item ${active?.id === p.id ? 'selected' : ''}`}
            onClick={() => selectPlugin(p)}
          >
            <div style={{ overflow: 'hidden' }}>
              <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {p.name}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                {p.kind} • {p.builtin ? 'built-in' : 'custom'}
              </div>
            </div>
            {!p.builtin && (
              <button
                className="btn sm danger"
                style={{ padding: '2px 5px' }}
                onClick={(e) => {
                  e.stopPropagation();
                  removeUserPlugin(p.id);
                }}
              >
                <Trash2 size={10} />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">Registered Custom Exporters ({registeredExporters.length})</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {registeredExporters.length === 0 ? (
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Run an Exporter plugin to register custom export formats here.
            </span>
          ) : (
            registeredExporters.map((exp) => (
              <button
                key={`${exp.pluginId}_${exp.name}`}
                className="btn sm primary"
                onClick={() => handleRunCustomExporter(exp.name, exp.extension, exp.run)}
              >
                <Download size={11} /> {exp.name} ({exp.extension})
              </button>
            ))
          )}
        </div>
      </div>
    </>
  );

  const centerContent = active ? (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg-panel)', minHeight: 0 }}>
      <div className="panel-header" style={{ gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Code2 size={14} style={{ color: 'var(--accent)' }} />
          {active.builtin ? (
            <strong>{active.name}</strong>
          ) : (
            <input
              type="text"
              value={active.name}
              onChange={(e) => updateUserPlugin(active.id, { name: e.target.value })}
              style={{ width: 220, fontWeight: 600 }}
            />
          )}
          <span className="badge-pill">{active.kind.toUpperCase()}</span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn sm primary" onClick={handleRun}>
            <Play size={12} /> Run Script
          </button>
          <button className="btn sm" onClick={() => setActiveTab('modeler')}>
            View in 3D Modeler
          </button>
        </div>
      </div>

      <div style={{ padding: 10, flex: 1, minHeight: 0, display: 'flex' }}>
        <textarea
          className="code-editor"
          spellCheck={false}
          value={draftCode}
          onChange={(e) => {
            setDraftCode(e.target.value);
            if (!active.builtin) {
              updateUserPlugin(active.id, { code: e.target.value });
            }
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleRun();
            }
          }}
        />
      </div>

      {/* Console Output */}
      <div
        style={{
          height: 145,
          borderTop: '1px solid var(--border)',
          background: 'var(--bg-root)',
          padding: '8px 12px',
          overflowY: 'auto',
          fontFamily: 'var(--font-mono)',
          fontSize: 11.5,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5, color: 'var(--text-muted)' }}>
          <Terminal size={12} />
          <strong>Plugin Console</strong>
          {lastResult && (
            <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4 }}>
              {lastResult.ok ? (
                <CheckCircle2 size={12} style={{ color: 'var(--accent-green)' }} />
              ) : (
                <XCircle size={12} style={{ color: 'var(--accent-danger)' }} />
              )}
              {lastResult.ok ? `OK (${lastResult.durationMs}ms)` : `Error (${lastResult.durationMs}ms)`}
            </span>
          )}
        </div>
        {!lastResult ? (
          <div style={{ color: 'var(--text-muted)' }}>Click "Run Script" or press Ctrl+Enter to execute.</div>
        ) : (
          <>
            {lastResult.logs.map((line, i) => (
              <div key={i} style={{ color: 'var(--text-code)' }}>
                &gt; {line}
              </div>
            ))}
            {lastResult.error && (
              <div style={{ color: 'var(--accent-danger)', marginTop: 4 }}>{lastResult.error}</div>
            )}
          </>
        )}
      </div>
    </div>
  ) : null;

  const rightContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 11.5 }}>
      <div className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <Puzzle size={12} /> LuBench Plugin API Reference
      </div>
      <div className="stat-card">
        <strong>Geometry Builders</strong>
        <code>api.builders.box(w, h, d)</code>
        <code>api.builders.cylinder(rTop, rBot, h, segs)</code>
        <code>api.builders.sphere(radius, segs)</code>
        <code>api.builders.lathe([[x,y], ...], segs)</code>
        <code>api.builders.terrain(size, segs, (x,z)=&gt;y)</code>
      </div>
      <div className="stat-card">
        <strong>Scene & Mesh Creation</strong>
        <code>api.createMesh(name, positions, uvs, opts)</code>
        <code>api.addPrimitive(type, opts)</code>
        <code>api.getObjects() / api.getSelectedObject()</code>
        <code>api.updateMaterial(id, patch)</code>
        <code>api.setTransform(id, pos, rot, scale)</code>
      </div>
      <div className="stat-card">
        <strong>Custom Exporters</strong>
        <code>api.registerExporter(name, ext, fn)</code>
        <code>api.downloadFile(filename, content)</code>
        <code>api.log(...) / api.notify(msg)</code>
      </div>
    </div>
  );

  return (
    <ResizableLayout
      leftTitle={t('pluginsAndScripts')}
      leftHeaderExtra={
        <button className="btn sm primary" onClick={handleNewPlugin}>
          <Plus size={12} /> New
        </button>
      }
      leftContent={leftContent}
      centerContent={centerContent}
      rightTitle={t('scriptingApi')}
      rightContent={rightContent}
    />
  );
};

