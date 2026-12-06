import React, { useEffect } from 'react';
import {
  Box,
  Home,
  Image as ImageIcon,
  Moon,
  Package,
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
import { AssetHubWorkspace } from './modules/assets/AssetHubWorkspace';
import { SettingsModal } from './components/SettingsModal';
import { MainMenu } from './components/MainMenu';
import {
  getMcpStatus,
  listenMcpCommands,
  submitMcpCapture,
  syncMcpSceneState,
} from './utils/tauriBridge';
import { saveTextFile } from './utils/exporters';

const TABS: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
  { id: 'modeler', label: '3D Modeler', icon: <Box size={14} /> },
  { id: 'textures', label: 'Textures', icon: <ImageIcon size={14} /> },
  { id: 'shaders', label: 'Shaders', icon: <Sparkles size={14} /> },
  { id: 'assets', label: 'Assets & Export', icon: <Package size={14} /> },
];

export const App: React.FC = () => {
  const {
    showMainMenu,
    setShowMainMenu,
    activeTab,
    theme,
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
    setSettingsOpen,
    saveCurrentProject,
    saveDirectory,
    directSaveToFolder,
  } = useStudioStore();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Query initial MCP auto-start status from Tauri Rust backend
  useEffect(() => {
    getMcpStatus()
      .then((info) => {
        setMcpRunning(info.running);
        if (info.port) setMcpPort(info.port);
      })
      .catch(() => {});
  }, [setMcpRunning, setMcpPort]);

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
            <Home size={13} /> Menu
          </button>
          <div className="brand-badge">LB</div>
          <input
            className="project-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            title="Project / Asset Name"
          />
          <button className="btn sm" onClick={handleQuickSave} title="Save Project">
            <Save size={13} /> Save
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
              {tab.label}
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
            onClick={() => setSettingsOpen(true)}
            title="Settings, Save Folder, MCP Server & Primitives"
          >
            <Settings size={13} />
            {mcpRunning && <span className="status-dot on" />}
          </button>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>v0.3.0</span>
        </div>
      </header>

      <main className="workspace-area">
        {activeTab === 'modeler' && <ModelerWorkspace />}
        {activeTab === 'textures' && <TextureWorkspace />}
        {activeTab === 'shaders' && <ShaderWorkspace />}
        {activeTab === 'assets' && <AssetHubWorkspace />}
      </main>

      <footer className="statusbar">
        <span>{statusMessage}</span>
        <span>
          Objects: {objects.length} • Fly: [RMB+WASD] • Isolate: [/] • Join: [Ctrl+J] • X-Ray: [Alt+Z] • Box: [B]
        </span>
      </footer>

      <SettingsModal />
    </div>
  );
};

export default App;
