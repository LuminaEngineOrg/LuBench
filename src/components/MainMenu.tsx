import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Car,
  Clock,
  FolderOpen,
  Moon,
  Plus,
  Save,
  Settings,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import {
  isTauriRuntime,
  listFilesInDir,
  openWorkspaceFolder,
  pickSaveFolder,
  readTextFromDisk,
} from '../utils/tauriBridge';
import { saveTextFile } from '../utils/exporters';

interface DiskProjectInfo {
  path: string;
  fileName: string;
}

export const MainMenu: React.FC = () => {
  const {
    theme,
    toggleTheme,
    projectName,
    objects,
    savedProjects,
    saveDirectory,
    directSaveToFolder,
    mcpRunning,
    mcpPort,
    liveLinkRunning,
    liveLinkPort,
    liveLinkClients,
    setWorkspaceFolder,
    createNewBlankProject,
    spawnBuiltinModel,
    saveCurrentProject,
    openSavedProject,
    deleteSavedProject,
    loadProjectJson,
    setShowMainMenu,
    setSettingsOpen,
    setStatusMessage,
  } = useStudioStore();

  const [newName, setNewName] = useState('');
  const [diskProjects, setDiskProjects] = useState<DiskProjectInfo[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isTauriRuntime() || !saveDirectory) {
      setDiskProjects([]);
      return;
    }
    listFilesInDir(saveDirectory, '.lubench.json')
      .then((paths) => {
        setDiskProjects(
          paths.map((p) => ({
            path: p,
            fileName: p.split(/[\\/]/).pop() ?? p,
          }))
        );
      })
      .catch(() => setDiskProjects([]));
  }, [saveDirectory, savedProjects.length]);

  const handleSaveCurrentToAll = async () => {
    const entry = saveCurrentProject();
    if (saveDirectory && directSaveToFolder) {
      try {
        await saveTextFile(
          `${entry.name}.lubench.json`,
          entry.dataJson,
          saveDirectory,
          directSaveToFolder
        );
      } catch {
        // Saved in localStorage regardless
      }
    }
  };

  const handleImportProjectFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      loadProjectJson(await file.text());
      setShowMainMenu(false);
    } catch (err) {
      setStatusMessage(`Failed to load project: ${String(err)}`);
    }
  };

  const handleOpenDiskProject = async (path: string) => {
    try {
      const txt = await readTextFromDisk(path);
      loadProjectJson(txt);
      setShowMainMenu(false);
    } catch (err) {
      setStatusMessage(`Failed to open ${path}: ${String(err)}`);
    }
  };

  const handleOpenWorkspaceDir = async () => {
    if (!isTauriRuntime()) {
      fileInputRef.current?.click();
      return;
    }
    const picked = await pickSaveFolder();
    if (!picked) return;
    try {
      const res = await openWorkspaceFolder(picked);
      setWorkspaceFolder(res.folderPath);
      loadProjectJson(res.projectJson);
      setShowMainMenu(false);
    } catch (err) {
      setStatusMessage(`Failed to open workspace: ${String(err)}`);
    }
  };

  const currentTris = objects.reduce(
    (sum, o) => sum + (o.customMesh ? Math.floor(o.customMesh.positions.length / 9) : 0),
    0
  );

  return (
    <div className="main-menu-screen">
      <header className="topbar">
        <div className="brand">
          <div className="brand-badge">LB</div>
          <span>LuBench Studio</span>
          <span className="badge-pill">v0.5.0</span>
        </div>

        <div className="topbar-right">
          <span
            className="badge-pill"
            title={`LuminaEngine Live Link: ws://127.0.0.1:${liveLinkPort} (${liveLinkClients} clients)`}
          >
            <span className={`status-dot ${liveLinkRunning ? 'on' : 'off'}`} />
            LiveLink {liveLinkRunning ? `:${liveLinkPort}` : 'OFF'}
          </span>
          <span className="badge-pill" title={`MCP Endpoint: http://127.0.0.1:${mcpPort}/mcp`}>
            <span className={`status-dot ${mcpRunning ? 'on' : 'off'}`} />
            MCP {mcpRunning ? `:${mcpPort}` : 'OFF'}
          </span>
          <button className="btn sm" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <button className="btn sm" onClick={() => setSettingsOpen(true)}>
            <Settings size={13} /> Settings
          </button>
        </div>
      </header>

      <div className="main-menu-body">
        {/* Hero */}
        <section className="menu-hero">
          <div>
            <h1 style={{ margin: 0, fontSize: 24, letterSpacing: '-0.3px' }}>
              Welcome to LuBench
            </h1>
            <p style={{ margin: '6px 0 0', color: 'var(--text-muted)', fontSize: 13 }}>
              3D Modeling, PBR Texture Studio, GLSL Shader Lab & Asset Packager for LuminaEngine.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" onClick={() => setShowMainMenu(false)}>
              <ArrowRight size={14} /> Continue "{projectName}"
            </button>
            <button className="btn" onClick={handleSaveCurrentToAll}>
              <Save size={14} /> Save Current
            </button>
          </div>
        </section>

        {/* Primary Action Cards */}
        <section className="menu-actions-grid">
          <div className="menu-action-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
              <Box size={16} /> New Blank Object
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: 12, flex: 1 }}>
              Starts a clean empty scene with a single default unstyled 1×1×1 Cube (no texture or shader).
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                placeholder="Project name (optional)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    createNewBlankProject(newName);
                    setNewName('');
                  }
                }}
              />
              <button
                className="btn primary"
                style={{ flexShrink: 0 }}
                onClick={() => {
                  createNewBlankProject(newName);
                  setNewName('');
                }}
              >
                <Plus size={14} /> Create
              </button>
            </div>
          </div>

          <div className="menu-action-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
              <ArrowRight size={16} /> Active Workspace
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: 12, flex: 1 }}>
              Currently loaded: <strong style={{ color: 'var(--text-main)' }}>{projectName}</strong> (
              {objects.length} objects, {currentTris} triangles).
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn primary" style={{ flex: 1 }} onClick={() => setShowMainMenu(false)}>
                Open Workspace
              </button>
              <button className="btn" onClick={handleSaveCurrentToAll} title="Save current scene to Saves">
                <Save size={13} /> Save
              </button>
            </div>
          </div>

          <div className="menu-action-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
              <Car size={16} /> Lumina GT Coupe (Library)
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: 12, flex: 1 }}>
              Standard built-in rigged Sports Coupe (43 parts, V8 engine, cabin interior, opening doors/hood/trunk & steering).
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="btn primary"
                style={{ flex: 1 }}
                onClick={() => spawnBuiltinModel('lumina-gt-coupe', true)}
              >
                <Car size={13} /> Open Car Project
              </button>
            </div>
          </div>

          <div className="menu-action-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
              <FolderOpen size={16} /> Open .lubench Workspace
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: 12, flex: 1 }}>
              Open a structured <code>.lubench</code> project folder with rolling backups or load a standalone <code>.lubench.json</code> file.
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn primary" style={{ flex: 1 }} onClick={handleOpenWorkspaceDir}>
                <FolderOpen size={13} /> Open Folder
              </button>
              <button className="btn" onClick={() => fileInputRef.current?.click()} title="Import .lubench.json file">
                <Upload size={13} /> File
              </button>
              <button className="btn" onClick={() => setSettingsOpen(true)}>
                <Settings size={13} />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.lubench.json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleImportProjectFile(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </section>

        {/* Saved Projects List */}
        <section>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div className="section-title" style={{ margin: 0, fontSize: 12 }}>
              Saved Projects ({savedProjects.length})
            </div>
            {saveDirectory && (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                Save Folder: {saveDirectory}
              </span>
            )}
          </div>

          {savedProjects.length === 0 ? (
            <div className="card" style={{ color: 'var(--text-muted)', alignItems: 'center', padding: 28 }}>
              No saved projects yet. Click <strong>Save Current</strong> or press the Save button in the TopBar to store snapshots here.
            </div>
          ) : (
            <div className="saves-grid">
              {savedProjects.map((proj) => (
                <div key={proj.id} className="save-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <strong style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {proj.name}
                    </strong>
                    <span className="badge-pill">{proj.objectCount} obj</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span>Triangles: {proj.triangleCount.toLocaleString()}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={11} /> {new Date(proj.updatedAt).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                    <button
                      className="btn sm primary"
                      style={{ flex: 1 }}
                      onClick={() => openSavedProject(proj.id)}
                    >
                      <ArrowRight size={12} /> Open
                    </button>
                    <button
                      className="btn sm danger"
                      title="Delete save"
                      onClick={() => deleteSavedProject(proj.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Projects found in Tauri Save Directory */}
        {diskProjects.length > 0 && (
          <section>
            <div className="section-title" style={{ marginBottom: 10, fontSize: 12 }}>
              Files in Save Folder ({diskProjects.length})
            </div>
            <div className="saves-grid">
              {diskProjects.map((dp) => (
                <div key={dp.path} className="save-card">
                  <strong style={{ fontSize: 13 }}>{dp.fileName}</strong>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                    {dp.path}
                  </span>
                  <button
                    className="btn sm primary"
                    onClick={() => handleOpenDiskProject(dp.path)}
                  >
                    <FolderOpen size={12} /> Load from Disk
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
