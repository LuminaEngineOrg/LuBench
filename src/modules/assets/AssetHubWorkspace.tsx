import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, FolderOpen, Package } from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  exportLuminaAssetJson,
  exportSceneAsGLB,
  exportSceneAsOBJ,
  generateLuminaSnippet,
} from '../../utils/exporters';

export const AssetHubWorkspace: React.FC = () => {
  const {
    projectName,
    objects,
    textures,
    shaders,
    saveDirectory,
    directSaveToFolder,
    setSettingsOpen,
    setStatusMessage,
  } = useStudioStore();
  const [copied, setCopied] = useState(false);

  const snippet = useMemo(() => generateLuminaSnippet(projectName, objects), [projectName, objects]);

  const totalTriangles = useMemo(
    () =>
      objects.reduce(
        (acc, o) => acc + (o.visible && o.customMesh ? Math.floor(o.customMesh.positions.length / 9) : 0),
        0
      ),
    [objects]
  );

  const handleGLB = async () => {
    try {
      const saved = await exportSceneAsGLB(
        projectName,
        objects,
        textures,
        saveDirectory,
        directSaveToFolder
      );
      setStatusMessage(`Exported GLB → ${saved}`);
    } catch (err) {
      setStatusMessage(`GLB export failed: ${String(err)}`);
    }
  };

  const handleOBJ = async () => {
    try {
      const saved = await exportSceneAsOBJ(
        projectName,
        objects,
        textures,
        saveDirectory,
        directSaveToFolder
      );
      setStatusMessage(`Exported OBJ → ${saved}`);
    } catch (err) {
      setStatusMessage(`OBJ export failed: ${String(err)}`);
    }
  };

  const handleLuAsset = async () => {
    try {
      const saved = await exportLuminaAssetJson(
        projectName,
        objects,
        textures,
        shaders,
        saveDirectory,
        directSaveToFolder
      );
      setStatusMessage(`Exported LuminaEngine Asset → ${saved}`);
    } catch (err) {
      setStatusMessage(`Export failed: ${String(err)}`);
    }
  };

  const copySnippet = async () => {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setStatusMessage('Copied LuminaEngine code snippet to clipboard');
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="panel-body" style={{ flex: 1, padding: 24, maxWidth: 1120, margin: '0 auto', width: '100%' }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              <Package size={18} style={{ verticalAlign: 'middle', marginRight: 8 }} />
              Asset Export Hub — {projectName}
            </h2>
            <p style={{ margin: '6px 0 0', color: 'var(--text-muted)' }}>
              {saveDirectory && directSaveToFolder
                ? `Direct Save Folder: ${saveDirectory}`
                : 'Package edited meshes, PBR textures, custom GLSL shaders, and physics colliders for LuminaEngine v1.5+.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => setSettingsOpen(true)}>
              <FolderOpen size={14} /> Save Folder
            </button>
            <button className="btn primary" onClick={handleLuAsset}>
              <Download size={14} /> Export .luasset.json
            </button>
            <button className="btn" onClick={handleGLB}>
              <Download size={14} /> Export .GLB
            </button>
            <button className="btn" onClick={handleOBJ}>
              <Download size={14} /> Export .OBJ
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 8 }}>
          <div className="stat-card">
            <span className="section-title">3D Objects / Tris</span>
            <strong style={{ fontSize: 18 }}>
              {objects.filter((o) => o.visible).length} / {totalTriangles}
            </strong>
          </div>
          <div className="stat-card">
            <span className="section-title">Colliders</span>
            <strong style={{ fontSize: 18 }}>{objects.filter((o) => o.collider.type !== 'none').length}</strong>
          </div>
          <div className="stat-card">
            <span className="section-title">PBR Textures</span>
            <strong style={{ fontSize: 18 }}>{textures.length}</strong>
          </div>
          <div className="stat-card">
            <span className="section-title">GLSL Shaders</span>
            <strong style={{ fontSize: 18 }}>{shaders.length}</strong>
          </div>
        </div>
      </div>

      <div className="card" style={{ flex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Code2 size={16} />
            <strong>Generated LuminaEngine Integration Code</strong>
          </div>
          <button className="btn sm" onClick={copySnippet}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy Code'}
          </button>
        </div>
        <textarea className="code-editor" readOnly value={snippet} style={{ minHeight: 340 }} />
      </div>
    </div>
  );
};
