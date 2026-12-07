import React, { useEffect, useRef } from 'react';
import {
  Box,
  Boxes,
  Film,
  Home,
  Image as ImageIcon,
  Moon,
  Package,
  Puzzle,
  Radio,
  Redo2,
  Save,
  Settings,
  Sparkles,
  Sun,
  Undo2,
} from 'lucide-react';
import {
  useStudioStore,
  type CustomMeshCreateInput,
  type JointType,
  type LightingPresetId,
  type ObjectJoint,
  type PrimitiveType,
  type StudioTab,
} from './store/useStudioStore';
import { ModelerWorkspace } from './modules/modeler/ModelerWorkspace';
import { TextureWorkspace } from './modules/textures/TextureWorkspace';
import { ShaderWorkspace } from './modules/shaders/ShaderWorkspace';
import { AnimationWorkspace } from './modules/animation/AnimationWorkspace';
import { VoxelWorkspace } from './modules/voxel/VoxelWorkspace';
import { PluginsWorkspace } from './modules/plugins/PluginsWorkspace';
import { AssetHubWorkspace } from './modules/assets/AssetHubWorkspace';
import { SettingsModal } from './components/SettingsModal';
import { MainMenu } from './components/MainMenu';
import {
  broadcastLiveLinkUpdate,
  getLiveLinkStatus,
  getMcpStatus,
  isTauriRuntime,
  listenLiveLinkStatus,
  listenMcpCommands,
  saveWorkspaceFolder,
  submitMcpCapture,
  syncMcpSceneState,
} from './utils/tauriBridge';
import {
  buildLiveLinkPayload,
  buildLuminaPrefabManifest,
  saveTextFile,
} from './utils/exporters';
import { translate, type TranslationKey } from './utils/i18n';

const TABS: { id: StudioTab; labelKey: TranslationKey; icon: React.ReactNode }[] = [
  { id: 'modeler', labelKey: 'tabModeler', icon: <Box size={14} /> },
  { id: 'textures', labelKey: 'tabTextures', icon: <ImageIcon size={14} /> },
  { id: 'shaders', labelKey: 'tabShaders', icon: <Sparkles size={14} /> },
  { id: 'animation', labelKey: 'tabAnimation', icon: <Film size={14} /> },
  { id: 'voxel', labelKey: 'tabVoxel', icon: <Boxes size={14} /> },
  { id: 'plugins', labelKey: 'tabPlugins', icon: <Puzzle size={14} /> },
  { id: 'assets', labelKey: 'tabAssets', icon: <Package size={14} /> },
];

export const App: React.FC = () => {
  const {
    showMainMenu,
    setShowMainMenu,
    activeTab,
    theme,
    language,
    setActiveTab,
    toggleTheme,
    projectName,
    setProjectName,
    statusMessage,
    objects,
    textures,
    shaders,
    undoStack,
    redoStack,
    undo,
    redo,
    mcpRunning,
    setMcpRunning,
    setMcpPort,
    liveLinkRunning,
    liveLinkPort,
    liveLinkClients,
    liveLinkAutoSync,
    setLiveLinkPort,
    setLiveLinkStatusState,
    appendLiveLinkLog,
    prefabMeta,
    lodConfig,
    workspaceFolder,
    autosaveEnabled,
    autosaveIntervalSec,
    createLocalBackup,
    setLastAutosaveAt,
    setSettingsOpen,
    saveCurrentProject,
    saveDirectory,
    directSaveToFolder,
  } = useStudioStore();

  const liveLinkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Query initial MCP & Live Link auto-start status from Tauri Rust backend
  useEffect(() => {
    getMcpStatus()
      .then((info) => {
        setMcpRunning(info.running);
        if (info.port) setMcpPort(info.port);
      })
      .catch(() => {});

    getLiveLinkStatus()
      .then((info) => {
        setLiveLinkStatusState(info.running, info.clientCount, info.broadcastCount);
        if (info.port) setLiveLinkPort(info.port);
      })
      .catch(() => {});

    let cancelled = false;
    let unlistenLl: (() => void) | null = null;
    listenLiveLinkStatus((status) => {
      if (cancelled) return;
      useStudioStore
        .getState()
        .setLiveLinkStatusState(status.running, status.clientCount, status.broadcastCount);
    })
      .then((fn) => {
        if (cancelled) {
          if (fn) fn();
        } else {
          unlistenLl = fn;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unlistenLl) unlistenLl();
    };
  }, [setMcpRunning, setMcpPort, setLiveLinkPort, setLiveLinkStatusState]);

  // Live Link Auto-Sync: debounced real-time broadcast to connected LuminaEngine clients
  useEffect(() => {
    if (!liveLinkRunning || !liveLinkAutoSync) return;
    if (liveLinkTimerRef.current !== null) {
      window.clearTimeout(liveLinkTimerRef.current);
    }
    liveLinkTimerRef.current = window.setTimeout(() => {
      const st = useStudioStore.getState();
      if (!st.liveLinkRunning || !st.liveLinkAutoSync) return;
      const payload = buildLiveLinkPayload(
        st.projectName,
        st.objects,
        st.textures,
        st.shaders,
        st.prefabMeta,
        st.lodConfig
      );
      broadcastLiveLinkUpdate(payload)
        .then((delivered) => {
          if (delivered > 0) {
            appendLiveLinkLog(
              `Auto-synced "${st.projectName}" (${st.objects.length} objs) → ${delivered} client(s)`
            );
          }
        })
        .catch(() => {});
    }, 280);
    return () => {
      if (liveLinkTimerRef.current !== null) {
        window.clearTimeout(liveLinkTimerRef.current);
      }
    };
  }, [
    liveLinkRunning,
    liveLinkAutoSync,
    projectName,
    objects,
    textures,
    shaders,
    prefabMeta,
    lodConfig,
    appendLiveLinkLog,
  ]);

  // Periodic Autosave & Rolling Backups (.lubench workspace folder + local fallback)
  useEffect(() => {
    if (!autosaveEnabled) return;
    const ms = Math.max(15, autosaveIntervalSec) * 1000;
    const id = window.setInterval(async () => {
      const st = useStudioStore.getState();
      if (st.showMainMenu) return;
      const entry = st.createLocalBackup();
      if (isTauriRuntime() && st.workspaceFolder) {
        try {
          const prefabJson = JSON.stringify(
            buildLuminaPrefabManifest(
              st.projectName,
              st.objects,
              st.textures,
              st.shaders,
              st.prefabMeta,
              st.lodConfig
            ),
            null,
            2
          );
          await saveWorkspaceFolder({
            folderPath: st.workspaceFolder,
            projectJson: entry.dataJson,
            prefabJson,
            createBackup: true,
            maxBackups: st.maxBackups,
          });
          setLastAutosaveAt(new Date().toISOString());
        } catch {
          // Local backup already created
        }
      }
    }, ms);
    return () => window.clearInterval(id);
  }, [autosaveEnabled, autosaveIntervalSec, setLastAutosaveAt]);

  // Sync compact scene snapshot to Rust MCP server whenever scene changes
  useEffect(() => {
    syncMcpSceneState({
      projectName,
      objectCount: objects.length,
      objects: objects.map((o) => ({
        id: o.id,
        name: o.name,
        primitive: o.primitive,
        visible: o.visible,
        triangles: o.customMesh ? Math.floor(o.customMesh.positions.length / 9) : 0,
        modifiers: o.modifiers.map((m) => m.type),
        position: o.position,
        scale: o.scale,
      })),
      textures: textures.map((t) => ({ id: t.id, name: t.name, size: t.size })),
      shaders: shaders.map((s) => ({ id: s.id, name: s.name })),
    });
  }, [projectName, objects, textures, shaders]);

  // Subscribe to MCP tool commands emitted by the local Tauri MCP server (StrictMode-safe!)
  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;
    listenMcpCommands(({ tool, arguments: args }) => {
      if (cancelled) return;
      const st = useStudioStore.getState();

      if (tool === 'clear_scene') {
        st.clearScene(typeof args.projectName === 'string' ? args.projectName : undefined);
      } else if (tool === 'create_mesh_object' && Array.isArray(args.positions)) {
        st.addCustomMeshObject(args as unknown as CustomMeshCreateInput);
      } else if (tool === 'add_primitive' && typeof args.primitive === 'string') {
        st.addObject(args.primitive as PrimitiveType);
        const createdId = useStudioStore.getState().selectedObjectId;
        if (createdId) {
          if (typeof args.name === 'string') {
            useStudioStore.getState().updateObject(createdId, { name: args.name });
          }
          if (typeof args.segments === 'number') {
            useStudioStore.getState().setObjectSegments(createdId, args.segments);
          }
          if (args.position && typeof args.position === 'object') {
            const p = args.position as { x?: number; y?: number; z?: number };
            useStudioStore.getState().updateObject(createdId, {
              position: { x: p.x ?? 0, y: p.y ?? 0, z: p.z ?? 0 },
            });
          }
          if (args.rotation && typeof args.rotation === 'object') {
            const r = args.rotation as { x?: number; y?: number; z?: number };
            useStudioStore.getState().updateObject(createdId, {
              rotation: { x: r.x ?? 0, y: r.y ?? 0, z: r.z ?? 0 },
            });
          }
          if (args.scale && typeof args.scale === 'object') {
            const sc = args.scale as { x?: number; y?: number; z?: number };
            useStudioStore.getState().updateObject(createdId, {
              scale: { x: sc.x ?? 1, y: sc.y ?? 1, z: sc.z ?? 1 },
            });
          }
          if (args.material && typeof args.material === 'object') {
            useStudioStore
              .getState()
              .updateObjectMaterial(createdId, args.material as Record<string, unknown>);
          }
        }
      } else if (tool === 'set_lighting' && typeof args.preset === 'string') {
        st.setLightingPreset(args.preset as LightingPresetId);
      } else if (tool === 'join_selected_objects') {
        st.joinObjects(st.selectedObjectIds, false);
      } else if (tool === 'save_project') {
        const entry = st.saveCurrentProject(
          typeof args.name === 'string' ? args.name : undefined
        );
        if (st.saveDirectory && st.directSaveToFolder) {
          saveTextFile(
            `${entry.name}.lubench.json`,
            entry.dataJson,
            st.saveDirectory,
            st.directSaveToFolder
          ).catch(() => {});
        }
      } else if (tool === 'open_workspace') {
        st.setShowMainMenu(Boolean(args.showMenu));
      } else if (tool === 'set_joint' && typeof args.objectName === 'string') {
        const curObjects = useStudioStore.getState().objects;
        const targetObj = curObjects.find((o) => o.name === args.objectName);
        if (targetObj) {
          const parentObj =
            typeof args.parentName === 'string'
              ? curObjects.find((o) => o.name === args.parentName)
              : null;
          const linkedObj =
            typeof args.linkedSourceName === 'string'
              ? curObjects.find((o) => o.name === args.linkedSourceName)
              : null;
          const patch: Partial<ObjectJoint> = {
            type: (args.type as JointType) ?? 'weld',
          };
          if (args.parentName !== undefined) patch.parentId = parentObj?.id ?? null;
          if (args.linkedSourceName !== undefined) patch.linkedSourceId = linkedObj?.id ?? null;
          if (args.anchor && typeof args.anchor === 'object') {
            const a = args.anchor as { x?: number; y?: number; z?: number };
            patch.anchor = { x: a.x ?? 0, y: a.y ?? 0, z: a.z ?? 0 };
          }
          if (args.axis && typeof args.axis === 'object') {
            const ax = args.axis as { x?: number; y?: number; z?: number };
            patch.axis = { x: ax.x ?? 0, y: ax.y ?? 1, z: ax.z ?? 0 };
          }
          if (args.steerAxis && typeof args.steerAxis === 'object') {
            const sa = args.steerAxis as { x?: number; y?: number; z?: number };
            patch.steerAxis = { x: sa.x ?? 0, y: sa.y ?? 1, z: sa.z ?? 0 };
          }
          if (typeof args.minLimit === 'number') patch.minLimit = args.minLimit;
          if (typeof args.maxLimit === 'number') patch.maxLimit = args.maxLimit;
          if (typeof args.currentValue === 'number') patch.currentValue = args.currentValue;
          if (typeof args.spinSpeed === 'number') patch.spinSpeed = args.spinSpeed;
          if (typeof args.steerAngle === 'number') patch.steerAngle = args.steerAngle;
          if (typeof args.stiffness === 'number') patch.stiffness = args.stiffness;
          if (typeof args.linkRatio === 'number') patch.linkRatio = args.linkRatio;
          useStudioStore.getState().updateObjectJoint(targetObj.id, patch);
        }
      } else if (tool === 'set_camera') {
        const ctrl = (window as unknown as Record<string, unknown>).__lubenchViewport as
          | {
              setCamera: (pos: number[], target: number[]) => void;
              capture: (opts: {
                position?: number[];
                target?: number[];
                hideObjects?: string[];
              }) => string;
            }
          | undefined;
        if (ctrl && Array.isArray(args.position) && Array.isArray(args.target)) {
          ctrl.setCamera(args.position as number[], args.target as number[]);
        }
      } else if (tool === 'capture_viewport') {
        const reqId = typeof args.requestId === 'number' ? args.requestId : 0;
        const ctrl = (window as unknown as Record<string, unknown>).__lubenchViewport as
          | {
              setCamera: (pos: number[], target: number[]) => void;
              capture: (opts: {
                position?: number[];
                target?: number[];
                hideObjects?: string[];
              }) => string;
            }
          | undefined;
        if (ctrl && reqId > 0) {
          const dataUrl = ctrl.capture({
            position: Array.isArray(args.position) ? (args.position as number[]) : undefined,
            target: Array.isArray(args.target) ? (args.target as number[]) : undefined,
            hideObjects: Array.isArray(args.hideObjects) ? (args.hideObjects as string[]) : undefined,
          });
          submitMcpCapture(reqId, dataUrl).catch(() => {});
        }
      }
    })
      .then((fn) => {
        if (cancelled) {
          if (fn) fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);

  // Global Studio Undo/Redo across non-Modeler tabs
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const st = useStudioStore.getState();
      if (st.showMainMenu || st.activeTab === 'modeler') return;
      const target = ev.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.code === 'KeyZ') {
        ev.preventDefault();
        if (ev.shiftKey) st.redo();
        else st.undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleQuickSave = async () => {
    const entry = saveCurrentProject();
    createLocalBackup();
    const st = useStudioStore.getState();
    if (isTauriRuntime() && st.workspaceFolder) {
      try {
        const prefabJson = JSON.stringify(
          buildLuminaPrefabManifest(
            st.projectName,
            st.objects,
            st.textures,
            st.shaders,
            st.prefabMeta,
            st.lodConfig
          ),
          null,
          2
        );
        await saveWorkspaceFolder({
          folderPath: st.workspaceFolder,
          projectJson: entry.dataJson,
          prefabJson,
          createBackup: true,
          maxBackups: st.maxBackups,
        });
        st.setStatusMessage(`Saved workspace & backup → ${st.workspaceFolder}`);
        return;
      } catch {
        // Fallback below
      }
    }
    if (saveDirectory && directSaveToFolder) {
      try {
        await saveTextFile(
          `${entry.name}.lubench.json`,
          entry.dataJson,
          saveDirectory,
          directSaveToFolder
        );
      } catch {
        // Already saved to localStorage
      }
    }
  };

  // Global Ctrl+S Save shortcut
  useEffect(() => {
    const onSaveKey = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.code === 'KeyS') {
        ev.preventDefault();
        handleQuickSave();
      }
    };
    window.addEventListener('keydown', onSaveKey);
    return () => window.removeEventListener('keydown', onSaveKey);
  }, [workspaceFolder, saveDirectory, directSaveToFolder]);

  const t = (key: TranslationKey) => translate(language, key);

  if (showMainMenu) {
    return (
      <>
        <MainMenu />
        <SettingsModal />
      </>
    );
  }

  return (
    <div className="studio-shell">
      <header className="topbar">
        <div className="brand">
          <button
            className="btn sm"
            onClick={() => setShowMainMenu(true)}
            title="Return to Main Menu"
          >
            <Home size={13} /> {t('menu')}
          </button>
          <div className="brand-badge">LB</div>
          <input
            className="project-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            title="Project / Asset Name"
          />
          <button className="btn sm" onClick={handleQuickSave} title={t('save')}>
            <Save size={13} /> {t('save')}
          </button>
        </div>

        <nav className="tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.icon}
              {t(tab.labelKey)}
            </button>
          ))}
        </nav>

        <div className="topbar-right">
          <button
            className="btn sm"
            disabled={undoStack.length === 0}
            onClick={undo}
            title={
              undoStack.length > 0
                ? `Undo: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)`
                : 'Undo (Ctrl+Z)'
            }
          >
            <Undo2 size={13} />
          </button>
          <button
            className="btn sm"
            disabled={redoStack.length === 0}
            onClick={redo}
            title={
              redoStack.length > 0
                ? `Redo: ${redoStack[redoStack.length - 1].label} (Ctrl+Shift+Z)`
                : 'Redo (Ctrl+Shift+Z)'
            }
          >
            <Redo2 size={13} />
          </button>
          <button
            className="btn sm"
            onClick={toggleTheme}
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>
          <button
            className="btn sm"
            onClick={() => setActiveTab('assets')}
            title={`LuminaEngine Live Link (ws://127.0.0.1:${liveLinkPort}) — ${liveLinkClients} connected`}
          >
            <Radio size={13} />
            <span className={`status-dot ${liveLinkRunning ? 'on' : 'off'}`} />
            {liveLinkClients > 0 && <span style={{ fontSize: 10.5 }}>{liveLinkClients}</span>}
          </button>
          <button
            className="btn sm"
            onClick={() => setSettingsOpen(true)}
            title="Settings, Save Folder, MCP Server & Primitives"
          >
            <Settings size={13} />
            {mcpRunning && <span className="status-dot on" />}
          </button>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>v1.0.3</span>
        </div>
      </header>

      <main className="workspace-area">
        {activeTab === 'modeler' && <ModelerWorkspace />}
        {activeTab === 'textures' && <TextureWorkspace />}
        {activeTab === 'shaders' && <ShaderWorkspace />}
        {activeTab === 'animation' && <AnimationWorkspace />}
        {activeTab === 'voxel' && <VoxelWorkspace />}
        {activeTab === 'plugins' && <PluginsWorkspace />}
        {activeTab === 'assets' && <AssetHubWorkspace />}
      </main>

      <footer className="statusbar">
        <span>{statusMessage}</span>
        <span>
          {t('statusObjects')}: {objects.length} • {t('statusFly')}: [RMB+WASD] • {t('statusIsolate')}: [/] • {t('statusJoin')}: [Ctrl+J] • {t('statusXray')}: [Alt+Z] • {t('statusBox')}: [B]
        </span>
      </footer>

      <SettingsModal />
    </div>
  );
};

export default App;
