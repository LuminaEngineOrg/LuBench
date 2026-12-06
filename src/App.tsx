import React, { useEffect } from 'react';
import { Box, Image as ImageIcon, Moon, Package, Sparkles, Sun } from 'lucide-react';
import { useStudioStore, type StudioTab } from './store/useStudioStore';
import { ModelerWorkspace } from './modules/modeler/ModelerWorkspace';
import { TextureWorkspace } from './modules/textures/TextureWorkspace';
import { ShaderWorkspace } from './modules/shaders/ShaderWorkspace';
import { AssetHubWorkspace } from './modules/assets/AssetHubWorkspace';

const TABS: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
  { id: 'modeler', label: '3D Modeler', icon: <Box size={14} /> },
  { id: 'textures', label: 'Textures', icon: <ImageIcon size={14} /> },
  { id: 'shaders', label: 'Shaders', icon: <Sparkles size={14} /> },
  { id: 'assets', label: 'Assets & Export', icon: <Package size={14} /> },
];

export const App: React.FC = () => {
  const {
    activeTab,
    theme,
    setActiveTab,
    toggleTheme,
    projectName,
    setProjectName,
    statusMessage,
    objects,
  } = useStudioStore();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  return (
    <div className="studio-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-badge">LB</div>
          <span>LuBench</span>
          <input
            className="project-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            title="Project / Asset Name"
          />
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
            onClick={toggleTheme}
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>v0.2.0</span>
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
          Objects: {objects.length} • Fly: [RMB + WASD/Q/E/Shift] • Focus: [F] • Modes: [1/2/3] • [G/R/S]
        </span>
      </footer>
    </div>
  );
};

export default App;
