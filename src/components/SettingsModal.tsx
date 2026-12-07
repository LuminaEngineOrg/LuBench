import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Car,
  Check,
  Copy,
  Download,
  FolderOpen,
  Play,
  Plus,
  Save,
  Server,
  Settings,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStudioStore, type CustomPrimitiveAsset } from '../store/useStudioStore';
import {
  checkForUpdates,
  getMcpStatus,
  isTauriRuntime,
  listFilesInDir,
  pickSaveFolder,
  readTextFromDisk,
  startMcpServer,
  stopMcpServer,
  type UpdateCheckResult,
} from '../utils/tauriBridge';
import { BUILTIN_LIBRARY_MODELS } from '../utils/builtinCarLibrary';
import { saveTextFile } from '../utils/exporters';
import {
  LANGUAGE_OPTIONS,
  translate,
  type StudioLanguage,
} from '../utils/i18n';

type SettingsSection = 'general' | 'mcp' | 'primitives';

export const SettingsModal: React.FC = () => {
  const {
    settingsOpen,
    setSettingsOpen,
    theme,
    setTheme,
    language,
    setLanguage,
    projectName,
    saveDirectory,
    setSaveDirectory,
    directSaveToFolder,
    setDirectSaveToFolder,
    mcpPort,
    setMcpPort,
    mcpRunning,
    setMcpRunning,
    xrayMode,
    toggleXrayMode,
    defaultFlySpeed,
    setDefaultFlySpeed,
    selectedObjectId,
    objects,
    customPrimitives,
    saveObjectAsPrimitive,
    loadCustomPrimitive,
    unloadCustomPrimitive,
    spawnCustomPrimitive,
    spawnBuiltinModel,
    serializeProject,
    loadProjectJson,
    setStatusMessage,
  } = useStudioStore();

  const [section, setSection] = useState<SettingsSection>('general');
  const [primName, setPrimName] = useState('');
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  const primFileRef = useRef<HTMLInputElement | null>(null);
  const projectFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    getMcpStatus()
      .then((info) => {
        setMcpRunning(info.running);
        if (info.port) setMcpPort(info.port);
      })
      .catch(() => {});
  }, [settingsOpen, setMcpPort, setMcpRunning]);

  if (!settingsOpen) return null;

  const selectedObj = objects.find((o) => o.id === selectedObjectId) ?? null;
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);

  const handleBrowseFolder = async () => {
    try {
      const picked = await pickSaveFolder();
      if (picked) setSaveDirectory(picked);
      else if (!isTauriRuntime()) {
        setStatusMessage('Native folder dialog works in Tauri desktop app — enter path manually in web mode');
      }
    } catch (err) {
      setStatusMessage(`Folder picker failed: ${String(err)}`);
    }
  };

  const handleToggleMcp = async () => {
    setMcpError(null);
    try {
      if (mcpRunning) {
        const st = await stopMcpServer();
        setMcpRunning(st.running);
        setStatusMessage('LuBench MCP server stopped');
      } else {
        const st = await startMcpServer(mcpPort);
        setMcpRunning(st.running);
        setStatusMessage(`LuBench MCP server running at ${st.endpoint}`);
      }
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : String(err));
    }
  };

  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        lubench: {
          serverUrl: `http://127.0.0.1:${mcpPort}/mcp`,
        },
      },
    },
    null,
    2
  );

  const copyMcpConfig = async () => {
    await navigator.clipboard.writeText(mcpConfigSnippet);
    setCopiedConfig(true);
    setTimeout(() => setCopiedConfig(false), 1800);
  };

  const handleSaveSelectedPrimitive = async () => {
    if (!selectedObj) {
      setStatusMessage('Select a 3D object first to save it as a primitive');
      return;
    }
    const asset = saveObjectAsPrimitive(selectedObj.id, primName || selectedObj.name);
    if (!asset) return;
    setPrimName('');

    const payload = JSON.stringify({ format: 'luprim', version: '1.0', ...asset }, null, 2);
    const safeName = asset.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    try {
      const savedPath = await saveTextFile(
        `${safeName}.luprim.json`,
        payload,
        saveDirectory,
        directSaveToFolder
      );
      setStatusMessage(`Saved primitive "${asset.name}" → ${savedPath}`);
    } catch (err) {
      setStatusMessage(`Saved in library, disk write error: ${String(err)}`);
    }
  };

  const handleExportPrimitiveFile = async (asset: CustomPrimitiveAsset) => {
    const payload = JSON.stringify({ format: 'luprim', version: '1.0', ...asset }, null, 2);
    const safeName = asset.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const saved = await saveTextFile(
      `${safeName}.luprim.json`,
      payload,
      saveDirectory,
      directSaveToFolder
    );
    setStatusMessage(`Exported primitive → ${saved}`);
  };

  const handleLoadPrimitiveFiles = async (files: FileList | null) => {
    if (!files) return;
    for (const file of Array.from(files)) {
      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed.mesh?.positions) throw new Error('Missing mesh.positions');
        loadCustomPrimitive({
          id: parsed.id ?? 'prim',
          name: parsed.name ?? file.name.replace(/\.luprim\.json$/i, ''),
          createdAt: parsed.createdAt ?? new Date().toISOString(),
          mesh: parsed.mesh,
          material: parsed.material,
          collider: parsed.collider ?? { type: 'box', bodyType: 'dynamic' },
          scale: parsed.scale ?? { x: 1, y: 1, z: 1 },
        });
      } catch (err) {
        setStatusMessage(`Failed to load primitive ${file.name}: ${String(err)}`);
      }
    }
  };

  const handleScanFolderPrimitives = async () => {
    if (!saveDirectory) {
      setStatusMessage('Choose a Save Directory in General settings first');
      return;
    }
    try {
      const files = await listFilesInDir(saveDirectory, '.luprim.json');
      let loaded = 0;
      for (const f of files) {
        const txt = await readTextFromDisk(f);
        const parsed = JSON.parse(txt);
        if (parsed.mesh?.positions) {
          loadCustomPrimitive({
            id: parsed.id ?? 'prim',
            name: parsed.name ?? 'Primitive',
            createdAt: parsed.createdAt ?? new Date().toISOString(),
            mesh: parsed.mesh,
            material: parsed.material,
            collider: parsed.collider ?? { type: 'box', bodyType: 'dynamic' },
            scale: parsed.scale ?? { x: 1, y: 1, z: 1 },
          });
          loaded++;
        }
      }
      setStatusMessage(
        loaded > 0
          ? `Loaded ${loaded} custom primitive(s) from ${saveDirectory}`
          : `No .luprim.json files found in ${saveDirectory}`
      );
    } catch (err) {
      setStatusMessage(`Folder scan failed: ${String(err)}`);
    }
  };

  const handleSaveProject = async () => {
    try {
      const json = serializeProject();
      const saved = await saveTextFile(
        `${projectName}.lubench.json`,
        json,
        saveDirectory,
        directSaveToFolder
      );
      setStatusMessage(`Saved project → ${saved}`);
    } catch (err) {
      setStatusMessage(`Project save failed: ${String(err)}`);
    }
  };

  const handleLoadProjectFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      loadProjectJson(await file.text());
    } catch (err) {
      setStatusMessage(`Failed to load project: ${String(err)}`);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Settings size={16} /> {t('settingsTitle')}
          </div>
          <button className="btn icon-only" onClick={() => setSettingsOpen(false)} title="Close">
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          <aside className="modal-sidebar">
            <button
              className={`btn ${section === 'general' ? 'primary' : ''}`}
              style={{ justifyContent: 'flex-start' }}
              onClick={() => setSection('general')}
            >
              <FolderOpen size={14} /> {t('settingsGeneral')}
            </button>
            <button
              className={`btn ${section === 'mcp' ? 'primary' : ''}`}
              style={{ justifyContent: 'flex-start' }}
              onClick={() => setSection('mcp')}
            >
              <Server size={14} /> {t('settingsMcp')}
              <span className={`status-dot ${mcpRunning ? 'on' : 'off'}`} style={{ marginLeft: 'auto' }} />
            </button>
            <button
              className={`btn ${section === 'primitives' ? 'primary' : ''}`}
              style={{ justifyContent: 'flex-start' }}
              onClick={() => setSection('primitives')}
            >
              <Box size={14} /> {t('settingsPrimitives')} ({customPrimitives.length})
            </button>
          </aside>

          <section className="modal-content">
            {section === 'general' && (
              <>
                <div className="card">
                  <div className="section-title" style={{ margin: 0 }}>
                    {t('saveFolderTitle')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {t('saveFolderDesc')}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      placeholder="e.g. E:\PRJCT\LuminaAssets"
                      value={saveDirectory}
                      onChange={(e) => setSaveDirectory(e.target.value)}
                    />
                    <button className="btn primary" style={{ flexShrink: 0 }} onClick={handleBrowseFolder}>
                      <FolderOpen size={13} /> {t('browse')}
                    </button>
                  </div>
                  <div className="field-row">
                    <label>{t('directSaveLabel')}</label>
                    <input
                      type="checkbox"
                      checked={directSaveToFolder}
                      onChange={(e) => setDirectSaveToFolder(e.target.checked)}
                    />
                  </div>
                </div>

                <div className="card">
                  <div className="section-title" style={{ margin: 0 }}>
                    {t('projectWorkspaceTitle')}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn primary" onClick={handleSaveProject}>
                      <Save size={13} /> {t('saveFullProject')}
                    </button>
                    <button className="btn" onClick={() => projectFileRef.current?.click()}>
                      <Upload size={13} /> {t('loadProject')}
                    </button>
                    <input
                      ref={projectFileRef}
                      type="file"
                      accept=".json,.lubench.json"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        handleLoadProjectFile(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>

                <div className="card">
                  <div className="section-title" style={{ margin: 0 }}>
                    {t('editorPreferencesTitle')}
                  </div>
                  <div className="field-row">
                    <label>{t('languageLabel')}</label>
                    <select
                      style={{ width: 155 }}
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as StudioLanguage)}
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field-row">
                    <label>{t('uiThemeLabel')}</label>
                    <select
                      style={{ width: 155 }}
                      value={theme}
                      onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
                    >
                      <option value="dark">{t('darkStudio')}</option>
                      <option value="light">{t('lightStudio')}</option>
                    </select>
                  </div>
                </div>

                <div className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div className="section-title" style={{ margin: 0 }}>
                        LuBench v1.0.3 — {t('updaterTitle')}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                        {t('updaterChannel')}
                      </div>
                    </div>
                    <button
                      className="btn sm primary"
                      disabled={checkingUpdate}
                      onClick={async () => {
                        setCheckingUpdate(true);
                        setUpdateMsg(null);
                        try {
                          const info = await checkForUpdates('1.0.3');
                          setUpdateInfo(info);
                          setUpdateMsg(
                            info.updateAvailable
                              ? `New version v${info.latestVersion} available!`
                              : `You are running the latest version (v${info.currentVersion}).`
                          );
                        } catch (err) {
                          setUpdateMsg(err instanceof Error ? err.message : String(err));
                        } finally {
                          setCheckingUpdate(false);
                        }
                      }}
                    >
                      <Download size={12} /> {checkingUpdate ? t('checkingUpdates') : t('checkUpdates')}
                    </button>
                  </div>
                  {updateMsg && (
                    <div style={{ fontSize: 11.5, color: updateInfo?.updateAvailable ? 'var(--accent-green)' : 'var(--text-muted)' }}>
                      {updateMsg}
                      {updateInfo?.updateAvailable && (
                        <a
                          href={updateInfo.releaseUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ marginLeft: 8, color: 'var(--accent-active-text)' }}
                        >
                          Open Release →
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div className="card">
                  <div className="section-title" style={{ margin: 0 }}>
                    {t('viewportNavTitle')}
                  </div>
                  <div className="field-row">
                    <label>{t('xrayModeLabel')}</label>
                    <input type="checkbox" checked={xrayMode} onChange={toggleXrayMode} />
                  </div>
                  <div className="field-row">
                    <label>Default Fly Speed ({defaultFlySpeed.toFixed(1)} u/s)</label>
                    <input
                      type="range"
                      min={1}
                      max={25}
                      step={0.5}
                      value={defaultFlySpeed}
                      onChange={(e) => setDefaultFlySpeed(Number(e.target.value))}
                    />
                  </div>
                </div>
              </>
            )}

            {section === 'mcp' && (
              <>
                <div className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className={`status-dot ${mcpRunning ? 'on' : 'off'}`} />
                      <strong>LuBench Local MCP Server</strong>
                    </div>
                    <span className="badge-pill">{mcpRunning ? 'RUNNING' : 'STOPPED'}</span>
                  </div>

                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Allows AI agents (Antigravity, Claude, Cursor) to inspect the active 3D scene, add primitives, change lighting, and join meshes over local JSON-RPC HTTP.
                  </div>

                  <div className="field-row">
                    <label>Local Port (127.0.0.1)</label>
                    <input
                      type="number"
                      style={{ width: 110 }}
                      disabled={mcpRunning}
                      value={mcpPort}
                      onChange={(e) => setMcpPort(Number(e.target.value) || 47821)}
                    />
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className={`btn ${mcpRunning ? 'danger' : 'primary'}`}
                      onClick={handleToggleMcp}
                    >
                      {mcpRunning ? <Square size={13} /> : <Play size={13} />}
                      {mcpRunning ? 'Stop MCP Server' : 'Start MCP Server'}
                    </button>
                  </div>

                  {mcpError && (
                    <div style={{ fontSize: 12, color: 'var(--accent-danger)' }}>{mcpError}</div>
                  )}
                </div>

                <div className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="section-title" style={{ margin: 0 }}>
                      Client MCP Config JSON
                    </span>
                    <button className="btn sm" onClick={copyMcpConfig}>
                      {copiedConfig ? <Check size={12} /> : <Copy size={12} />}
                      {copiedConfig ? 'Copied' : 'Copy JSON'}
                    </button>
                  </div>
                  <textarea
                    className="code-editor"
                    readOnly
                    value={mcpConfigSnippet}
                    style={{ minHeight: 120 }}
                  />
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Exposed MCP tools: <code>get_scene_info</code>, <code>clear_scene</code>,{' '}
                    <code>create_mesh_object</code>, <code>add_primitive</code>,{' '}
                    <code>set_lighting</code>, <code>join_selected_objects</code>,{' '}
                    <code>save_project</code>, <code>open_workspace</code>.
                  </div>
                </div>
              </>
            )}

            {section === 'primitives' && (
              <>
                <div className="card">
                  <div className="section-title" style={{ margin: 0 }}>
                    Standard Built-in Library ({BUILTIN_LIBRARY_MODELS.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {BUILTIN_LIBRARY_MODELS.map((model) => (
                      <div
                        key={model.id}
                        className="stat-card"
                        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
                      >
                        <div>
                          <strong style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <Car size={13} /> {model.name}
                          </strong>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {model.partsCount} parts · {model.jointsCount} mechanical joints · {model.category}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button
                            className="btn sm primary"
                            onClick={() => {
                              spawnBuiltinModel(model.id, false);
                              setSettingsOpen(false);
                            }}
                          >
                            <Plus size={12} /> Spawn
                          </button>
                          <button
                            className="btn sm"
                            onClick={() => {
                              spawnBuiltinModel(model.id, true);
                              setSettingsOpen(false);
                            }}
                            title="Replace current scene with this model"
                          >
                            New Scene
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="card">
                  <div className="section-title" style={{ margin: 0 }}>
                    Save / Load Custom Primitives (`.luprim.json`)
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      placeholder={selectedObj ? `Save "${selectedObj.name}" as...` : 'Select an object first'}
                      value={primName}
                      onChange={(e) => setPrimName(e.target.value)}
                    />
                    <button
                      className="btn primary"
                      style={{ flexShrink: 0 }}
                      disabled={!selectedObj}
                      onClick={handleSaveSelectedPrimitive}
                    >
                      <Save size={13} /> Save Selected
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn sm" onClick={() => primFileRef.current?.click()}>
                      <Upload size={12} /> Load .luprim.json File
                    </button>
                    {isTauriRuntime() && (
                      <button className="btn sm" onClick={handleScanFolderPrimitives}>
                        <FolderOpen size={12} /> Load All From Save Folder
                      </button>
                    )}
                    <input
                      ref={primFileRef}
                      type="file"
                      accept=".json,.luprim.json"
                      multiple
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        handleLoadPrimitiveFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>

                <div className="card">
                  <div className="section-title" style={{ margin: 0 }}>
                    Loaded Custom Primitives ({customPrimitives.length})
                  </div>
                  {customPrimitives.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      No custom primitives loaded yet. Select any edited 3D object and click "Save Selected", or load a `.luprim.json` file.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {customPrimitives.map((prim) => (
                        <div key={prim.id} className="stat-card" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div>
                            <strong style={{ fontSize: 12 }}>{prim.name}</strong>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {Math.floor(prim.mesh.positions.length / 9)} triangles
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 5 }}>
                            <button
                              className="btn sm primary"
                              onClick={() => {
                                spawnCustomPrimitive(prim.id);
                                setSettingsOpen(false);
                              }}
                            >
                              <Plus size={12} /> Spawn
                            </button>
                            <button
                              className="btn sm"
                              title="Export .luprim.json"
                              onClick={() => handleExportPrimitiveFile(prim)}
                            >
                              <Download size={12} />
                            </button>
                            <button
                              className="btn sm danger"
                              title="Unload from library"
                              onClick={() => unloadCustomPrimitive(prim.id)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

