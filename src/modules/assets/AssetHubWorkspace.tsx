import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Check,
  Code2,
  Copy,
  Download,
  FolderOpen,
  Gauge,
  Info,
  Layers,
  Package,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Shield,
  Sparkles,
  Square,
  Tag,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  useStudioStore,
  type ColliderType,
  type RigidBodyType,
} from '../../store/useStudioStore';
import {
  buildLiveLinkPayload,
  buildLuminaPrefabManifest,
  exportLuminaAssetJson,
  exportLuminaPrefabJson,
  exportSceneAsGLB,
  exportSceneAsOBJ,
  generateLuminaLiveLinkClientCode,
  generateLuminaSnippet,
  saveTextFile,
} from '../../utils/exporters';
import { editableMeshToGeometry } from '../../utils/meshEditor';
import {
  analyzeAssetPerformance,
  computeConvexHull,
  computeMeshBounds,
} from '../../utils/lodAndPhysics';
import {
  broadcastLiveLinkUpdate,
  getLiveLinkStatus,
  isTauriRuntime,
  listWorkspaceBackups,
  openWorkspaceFolder,
  pickOpenProjectFile,
  pickSaveFolder,
  pickSaveProjectFile,
  readTextFromDisk,
  saveWorkspaceFolder,
  startLiveLinkServer,
  stopLiveLinkServer,
  writeTextToDisk,
  type WorkspaceBackupInfo,
} from '../../utils/tauriBridge';
import { EnvironmentManager } from '../../utils/environmentManager';
import { ResizableLayout } from '../../components/ResizableLayout';
import { translate } from '../../utils/i18n';

type AssetSubTab = 'prefab' | 'lod' | 'livelink' | 'workspace';

export const AssetHubWorkspace: React.FC = () => {
  const {
    language,
    projectName,
    objects,
    textures,
    shaders,
    selectedObjectId,
    selectObject,
    saveDirectory,
    directSaveToFolder,
    prefabMeta,
    lodConfig,
    liveLinkPort,
    liveLinkRunning,
    liveLinkClients,
    liveLinkAutoSync,
    liveLinkBroadcastCount,
    liveLinkLog,
    workspaceFolder,
    autosaveEnabled,
    autosaveIntervalSec,
    maxBackups,
    lastAutosaveAt,
    localBackups,
    updatePrefabMeta,
    updateLodConfig,
    updateObjectCollider,
    updateObjectTags,
    setObjectCustomProp,
    removeObjectCustomProp,
    optimizeObjectMesh,
    optimizeAllMeshes,
    setLiveLinkPort,
    setLiveLinkStatusState,
    setLiveLinkAutoSync,
    appendLiveLinkLog,
    setWorkspaceFolder,
    setAutosaveEnabled,
    setAutosaveIntervalSec,
    setMaxBackups,
    setLastAutosaveAt,
    createLocalBackup,
    restoreLocalBackup,
    serializeProject,
    loadProjectJson,
    setStatusMessage,
  } = useStudioStore();

  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const [subTab, setSubTab] = useState<AssetSubTab>('prefab');
  const [previewLod, setPreviewLod] = useState<0 | 1 | 2>(0);
  const [previewWireframe, setPreviewWireframe] = useState(false);
  const [previewColliders, setPreviewColliders] = useState(true);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const [liveLinkError, setLiveLinkError] = useState<string | null>(null);
  const [diskBackups, setDiskBackups] = useState<WorkspaceBackupInfo[]>([]);

  // New custom property form state
  const [newPropKey, setNewPropKey] = useState('');
  const [newPropType, setNewPropType] = useState<'string' | 'number' | 'boolean'>('string');
  const [newPropVal, setNewPropVal] = useState('');

  const previewMountRef = useRef<HTMLDivElement | null>(null);
  const previewSceneRef = useRef<THREE.Scene | null>(null);
  const previewGroupRef = useRef<THREE.Group | null>(null);

  const selectedObj = objects.find((o) => o.id === selectedObjectId) ?? objects[0] ?? null;

  // Compute LOD sets + Performance Budget Report
  const { report, lodSets } = useMemo(
    () => analyzeAssetPerformance(objects, textures, lodConfig),
    [objects, textures, lodConfig]
  );

  const snippet = useMemo(
    () => generateLuminaSnippet(projectName, objects, lodConfig),
    [projectName, objects, lodConfig]
  );

  const liveLinkClientCode = useMemo(
    () => generateLuminaLiveLinkClientCode(liveLinkPort),
    [liveLinkPort]
  );

  const selectedLodSet = selectedObj
    ? lodSets.find((l) => l.objectId === selectedObj.id) ?? null
    : null;

  const selectedConvexInfo = useMemo(() => {
    if (!selectedObj || selectedObj.collider.type !== 'convex_hull' || !selectedLodSet) return null;
    return computeConvexHull(selectedLodSet.levels[0].mesh);
  }, [selectedObj?.id, selectedObj?.collider.type, selectedLodSet]);

  // Refresh disk backups when workspace folder changes or tab opens
  useEffect(() => {
    if (!isTauriRuntime() || !workspaceFolder) {
      setDiskBackups([]);
      return;
    }
    listWorkspaceBackups(workspaceFolder)
      .then(setDiskBackups)
      .catch(() => setDiskBackups([]));
  }, [workspaceFolder, lastAutosaveAt, subTab]);

  // Query Live Link status when opening Live Link tab
  useEffect(() => {
    if (subTab !== 'livelink') return;
    getLiveLinkStatus()
      .then((st) => {
        setLiveLinkStatusState(st.running, st.clientCount, st.broadcastCount);
      })
      .catch(() => {});
  }, [subTab, setLiveLinkStatusState]);

  // --- Interactive 3D Prefab + LOD + Collider Preview Viewport ---
  useEffect(() => {
    if (subTab !== 'prefab') return;
    const container = previewMountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    previewSceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      48,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      200
    );
    camera.position.set(4.2, 2.9, 5.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    const envMgr = new EnvironmentManager(renderer);
    scene.environment = envMgr.getPresetEnvironment('studio_softbox');

    scene.add(new THREE.HemisphereLight(0xdce8ff, 0x262c3a, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 1.45);
    key.position.set(6, 9, 6);
    scene.add(key);

    const grid = new THREE.GridHelper(16, 16, 0x3b455a, 0x222733);
    scene.add(grid);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);
    previewGroupRef.current = rootGroup;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const ro = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      envMgr.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      previewGroupRef.current = null;
      previewSceneRef.current = null;
    };
  }, [subTab]);

  // Populate 3D Prefab Preview with chosen LOD level + Collider Wireframes
  useEffect(() => {
    const group = previewGroupRef.current;
    if (!group || subTab !== 'prefab') return;

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }

    for (const obj of objects) {
      if (!obj.visible) continue;
      const set = lodSets.find((l) => l.objectId === obj.id);
      if (!set) continue;
      const lodMesh = set.levels[previewLod].mesh;
      const geo = editableMeshToGeometry(lodMesh);
      const isSelected = selectedObj?.id === obj.id;
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(obj.material.color),
        roughness: obj.material.roughness,
        metalness: obj.material.metalness,
        wireframe: previewWireframe,
        transparent: obj.material.opacity < 1,
        opacity: obj.material.opacity,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(obj.position.x, obj.position.y, obj.position.z);
      mesh.rotation.set(
        THREE.MathUtils.degToRad(obj.rotation.x),
        THREE.MathUtils.degToRad(obj.rotation.y),
        THREE.MathUtils.degToRad(obj.rotation.z)
      );
      mesh.scale.set(obj.scale.x, obj.scale.y, obj.scale.z);
      group.add(mesh);

      if (previewColliders && obj.collider.type !== 'none') {
        const bounds = computeMeshBounds(set.levels[0].mesh);
        const off = obj.collider.offset ?? { x: 0, y: 0, z: 0 };
        let cGeo: THREE.BufferGeometry | null = null;
        if (obj.collider.type === 'box') {
          cGeo = new THREE.BoxGeometry(bounds.size.x, bounds.size.y, bounds.size.z);
          cGeo.translate(bounds.center.x, bounds.center.y, bounds.center.z);
        } else if (obj.collider.type === 'sphere') {
          cGeo = new THREE.SphereGeometry(bounds.boundingSphereRadius, 18, 12);
          cGeo.translate(bounds.center.x, bounds.center.y, bounds.center.z);
        } else if (obj.collider.type === 'capsule') {
          const r = obj.collider.capsuleRadius ?? bounds.capsuleRadius;
          const h = obj.collider.capsuleHeight ?? bounds.capsuleHeight;
          cGeo = new THREE.CapsuleGeometry(r, Math.max(0.01, h - r * 2), 6, 14);
          cGeo.translate(bounds.center.x, bounds.center.y, bounds.center.z);
        } else if (obj.collider.type === 'convex_hull') {
          const hull = computeConvexHull(set.levels[0].mesh);
          if (hull.positions.length >= 9) {
            cGeo = new THREE.BufferGeometry();
            cGeo.setAttribute('position', new THREE.Float32BufferAttribute(hull.positions, 3));
          }
        }
        if (cGeo) {
          const edges = new THREE.EdgesGeometry(cGeo, 15);
          cGeo.dispose();
          const line = new THREE.LineSegments(
            edges,
            new THREE.LineBasicMaterial({
              color: isSelected
                ? 0xffb703
                : obj.collider.isTrigger
                  ? 0xf5b942
                  : 0x3ddc97,
              transparent: true,
              opacity: isSelected ? 1.0 : 0.78,
            })
          );
          line.position.set(
            obj.position.x + off.x,
            obj.position.y + off.y,
            obj.position.z + off.z
          );
          line.rotation.copy(mesh.rotation);
          line.scale.copy(mesh.scale);
          group.add(line);
        }
      }
    }
  }, [subTab, objects, lodSets, previewLod, previewWireframe, previewColliders, selectedObj?.id]);

  // --- Export Handlers ---
  const handleExportPrefab = async () => {
    try {
      const saved = await exportLuminaPrefabJson(
        projectName,
        objects,
        textures,
        shaders,
        prefabMeta,
        lodConfig,
        saveDirectory,
        directSaveToFolder
      );
      setStatusMessage(`Exported LuminaEngine Prefab → ${saved}`);
    } catch (err) {
      setStatusMessage(`Prefab export failed: ${String(err)}`);
    }
  };

  const handleExportLuAsset = async () => {
    try {
      const saved = await exportLuminaAssetJson(
        projectName,
        objects,
        textures,
        shaders,
        saveDirectory,
        directSaveToFolder,
        prefabMeta,
        lodConfig
      );
      setStatusMessage(`Exported LuminaEngine Asset → ${saved}`);
    } catch (err) {
      setStatusMessage(`Export failed: ${String(err)}`);
    }
  };

  const handleExportGLB = async () => {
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

  const handleExportOBJ = async () => {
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

  // --- Live Link Handlers ---
  const handleToggleLiveLink = async () => {
    setLiveLinkError(null);
    try {
      if (liveLinkRunning) {
        const st = await stopLiveLinkServer();
        setLiveLinkStatusState(st.running, st.clientCount, st.broadcastCount);
        appendLiveLinkLog('Stopped Live Link WebSocket server');
        setStatusMessage('Live Link server stopped');
      } else {
        const st = await startLiveLinkServer(liveLinkPort);
        setLiveLinkStatusState(st.running, st.clientCount, st.broadcastCount);
        appendLiveLinkLog(`Listening on ${st.endpoint}`);
        setStatusMessage(`Live Link WebSocket listening at ${st.endpoint}`);
      }
    } catch (err) {
      setLiveLinkError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleManualPushLiveLink = async () => {
    const payload = buildLiveLinkPayload(
      projectName,
      objects,
      textures,
      shaders,
      prefabMeta,
      lodConfig
    );
    const delivered = await broadcastLiveLinkUpdate(payload);
    appendLiveLinkLog(
      `Manual push "${projectName}" (${report.totalTrianglesLod0} tris) → ${delivered} client(s)`
    );
    setStatusMessage(`Live Link pushed to ${delivered} connected LuminaEngine client(s)`);
  };

  // --- Workspace & Native Dialog Handlers ---
  const handlePickWorkspaceFolder = async () => {
    const folder = await pickSaveFolder();
    if (folder) {
      setWorkspaceFolder(folder);
    } else if (!isTauriRuntime()) {
      setStatusMessage('Native folder dialogs require Tauri desktop mode (enter path manually in web mode)');
    }
  };

  const handleSaveWorkspaceNow = async () => {
    const entry = createLocalBackup();
    if (isTauriRuntime()) {
      let folder = workspaceFolder;
      if (!folder) {
        const picked = await pickSaveFolder();
        if (!picked) return;
        setWorkspaceFolder(picked);
        folder = picked;
      }
      try {
        const prefabJson = JSON.stringify(
          buildLuminaPrefabManifest(projectName, objects, textures, shaders, prefabMeta, lodConfig),
          null,
          2
        );
        const res = await saveWorkspaceFolder({
          folderPath: folder,
          projectJson: entry.dataJson,
          prefabJson,
          createBackup: true,
          maxBackups,
        });
        setDiskBackups(res.backups);
        setLastAutosaveAt(new Date().toISOString());
        setStatusMessage(`Saved .lubench Workspace + Prefab + Backup → ${res.folderPath}`);
      } catch (err) {
        setStatusMessage(`Workspace save failed: ${String(err)}`);
      }
    } else {
      setStatusMessage(`Saved local snapshot backup "${entry.projectName}"`);
    }
  };

  const handleOpenWorkspaceFolder = async () => {
    if (!isTauriRuntime()) {
      setStatusMessage('Native workspace folder open requires Tauri desktop runtime');
      return;
    }
    const picked = await pickSaveFolder();
    if (!picked) return;
    try {
      const res = await openWorkspaceFolder(picked);
      setWorkspaceFolder(res.folderPath);
      setDiskBackups(res.backups);
      loadProjectJson(res.projectJson);
      setStatusMessage(`Opened .lubench Workspace → ${res.folderPath}`);
    } catch (err) {
      setStatusMessage(`Open workspace failed: ${String(err)}`);
    }
  };

  const handleNativeOpenFile = async () => {
    if (!isTauriRuntime()) return;
    const path = await pickOpenProjectFile();
    if (!path) return;
    try {
      const text = await readTextFromDisk(path);
      loadProjectJson(text);
    } catch (err) {
      setStatusMessage(`Failed to open file: ${String(err)}`);
    }
  };

  const handleNativeSaveAsFile = async () => {
    if (!isTauriRuntime()) return;
    const path = await pickSaveProjectFile(`${projectName}.lubench.json`);
    if (!path) return;
    try {
      const saved = await writeTextToDisk(path, serializeProject());
      setStatusMessage(`Saved project file → ${saved}`);
    } catch (err) {
      setStatusMessage(`Save As failed: ${String(err)}`);
    }
  };

  const handleRestoreDiskBackup = async (backup: WorkspaceBackupInfo) => {
    try {
      const text = await readTextFromDisk(backup.path);
      loadProjectJson(text);
      setStatusMessage(`Restored workspace backup: ${backup.fileName}`);
    } catch (err) {
      setStatusMessage(`Restore failed: ${String(err)}`);
    }
  };

  const handleAddCustomProp = () => {
    if (!selectedObj || !newPropKey.trim()) return;
    let parsed: string | number | boolean = newPropVal;
    if (newPropType === 'number') parsed = Number(newPropVal) || 0;
    if (newPropType === 'boolean') parsed = newPropVal.toLowerCase() === 'true' || newPropVal === '1';
    setObjectCustomProp(selectedObj.id, newPropKey.trim(), parsed);
    setNewPropKey('');
    setNewPropVal('');
  };

  const assignBoxCollidersAll = () => {
    for (const o of objects) {
      if (o.visible && o.collider.type === 'none') {
        updateObjectCollider(o.id, { type: 'box' });
      }
    }
    setStatusMessage('Assigned BoxCollider to all visible objects without colliders');
  };

  // --- Sub-tab 1: Prefab & Physics Editor Layout ---
  const prefabLeft = (
    <>
      <div>
        <div className="section-title">Prefab Metadata</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div className="field-row">
            <label>Category</label>
            <select
              style={{ width: 132 }}
              value={prefabMeta.category}
              onChange={(e) => updatePrefabMeta({ category: e.target.value })}
            >
              <option value="Props">Props</option>
              <option value="Vehicles">Vehicles</option>
              <option value="Characters">Characters</option>
              <option value="Architecture">Architecture</option>
              <option value="Weapons">Weapons</option>
              <option value="Environment">Environment</option>
            </select>
          </div>
          <div className="field-row">
            <label>Version</label>
            <input
              type="text"
              style={{ width: 110 }}
              value={prefabMeta.version}
              onChange={(e) => updatePrefabMeta({ version: e.target.value })}
            />
          </div>
          <div className="field-row">
            <label>Author</label>
            <input
              type="text"
              style={{ width: 132 }}
              placeholder="Optional"
              value={prefabMeta.author}
              onChange={(e) => updatePrefabMeta({ author: e.target.value })}
            />
          </div>
          <label style={{ fontSize: 11, color: 'var(--text-muted)' }}>Prefab Tags (comma)</label>
          <input
            type="text"
            value={prefabMeta.tags.join(', ')}
            onChange={(e) =>
              updatePrefabMeta({
                tags: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
          <label style={{ fontSize: 11, color: 'var(--text-muted)' }}>Notes</label>
          <input
            type="text"
            placeholder="Prefab usage notes..."
            value={prefabMeta.notes}
            onChange={(e) => updatePrefabMeta({ notes: e.target.value })}
          />
        </div>
      </div>

      <div className="divider" />

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span className="section-title" style={{ margin: 0 }}>
            Prefab Parts ({objects.length})
          </span>
          <button className="btn sm" onClick={assignBoxCollidersAll} title="Auto-add BoxCollider to parts">
            <Shield size={11} /> Auto-Box
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {objects.map((o) => {
            const lod = lodSets.find((l) => l.objectId === o.id);
            return (
              <div
                key={o.id}
                className={`list-item ${selectedObj?.id === o.id ? 'selected' : ''}`}
                onClick={() => selectObject(o.id)}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {o.name}
                </span>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {lod ? `${lod.levels[0].triangles}t` : ''}
                  </span>
                  <span
                    className="badge-pill"
                    style={{
                      fontSize: 9.5,
                      padding: '1px 5px',
                      color:
                        o.collider.type === 'none'
                          ? 'var(--text-muted)'
                          : 'var(--accent-green)',
                    }}
                  >
                    {o.collider.type === 'convex_hull' ? 'hull' : o.collider.type}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="divider" />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button className="btn primary" onClick={handleExportPrefab}>
          <Package size={14} /> Export .luprefab.json
        </button>
        <button className="btn" onClick={handleExportLuAsset}>
          <Download size={14} /> Export .luasset.json
        </button>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
          <button className="btn sm" onClick={handleExportGLB}>
            <Download size={12} /> .GLB
          </button>
          <button className="btn sm" onClick={handleExportOBJ}>
            <Download size={12} /> .OBJ
          </button>
        </div>
      </div>
    </>
  );

  const prefabCenter = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div className="panel-header" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Preview LOD:</span>
          {([0, 1, 2] as const).map((lvl) => {
            const tris =
              lvl === 0
                ? report.totalTrianglesLod0
                : lvl === 1
                  ? report.totalTrianglesLod1
                  : report.totalTrianglesLod2;
            return (
              <button
                key={lvl}
                className={`btn sm ${previewLod === lvl ? 'primary' : ''}`}
                onClick={() => setPreviewLod(lvl)}
              >
                LOD{lvl} ({tris.toLocaleString()}t)
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            className={`btn sm ${previewColliders ? 'active' : ''}`}
            onClick={() => setPreviewColliders((v) => !v)}
          >
            <Shield size={12} /> Colliders
          </button>
          <button
            className={`btn sm ${previewWireframe ? 'active' : ''}`}
            onClick={() => setPreviewWireframe((v) => !v)}
          >
            Wireframe
          </button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <div ref={previewMountRef} className="viewport-wrap" />
        <div className="viewport-hud">
          <span>
            Prefab: <strong>{projectName}</strong>
          </span>
          <span>
            Draw Calls: <strong>{report.estimatedDrawCalls}</strong>
          </span>
          <span>
            Colliders: <strong>{report.colliderCount}</strong>
          </span>
          <span>
            Budget: <strong style={{ color: report.budgetScore >= 75 ? 'var(--accent-green)' : 'var(--accent-warn)' }}>{report.budgetScore}/100</strong>
          </span>
        </div>
      </div>
    </div>
  );

  const prefabRight = !selectedObj ? (
    <div style={{ color: 'var(--text-muted)' }}>Select a prefab part to configure physics & tags.</div>
  ) : (
    <>
      <div>
        <div className="section-title">Collider — {selectedObj.name}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="field-row">
            <label>Shape</label>
            <select
              style={{ width: 145 }}
              value={selectedObj.collider.type}
              onChange={(e) =>
                updateObjectCollider(selectedObj.id, {
                  type: e.target.value as ColliderType,
                })
              }
            >
              <option value="none">None</option>
              <option value="box">Box Collider</option>
              <option value="sphere">Sphere Collider</option>
              <option value="capsule">Capsule Collider</option>
              <option value="convex_hull">Convex Hull</option>
            </select>
          </div>

          {selectedObj.collider.type === 'capsule' && (
            <>
              <div className="field-row">
                <label>Radius ({(selectedObj.collider.capsuleRadius ?? 0.45).toFixed(2)})</label>
                <input
                  type="range"
                  min={0.05}
                  max={3}
                  step={0.05}
                  value={selectedObj.collider.capsuleRadius ?? 0.45}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, {
                      capsuleRadius: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="field-row">
                <label>Height ({(selectedObj.collider.capsuleHeight ?? 1.4).toFixed(2)})</label>
                <input
                  type="range"
                  min={0.2}
                  max={6}
                  step={0.05}
                  value={selectedObj.collider.capsuleHeight ?? 1.4}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, {
                      capsuleHeight: Number(e.target.value),
                    })
                  }
                />
              </div>
            </>
          )}

          {selectedObj.collider.type === 'convex_hull' && selectedConvexInfo && (
            <div className="stat-card" style={{ padding: 7 }}>
              <span style={{ fontSize: 11, color: 'var(--accent-green)', fontWeight: 600 }}>
                Convex Hull Computed
              </span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {selectedConvexInfo.vertexCount} hull verts • {selectedConvexInfo.triangleCount} faces
              </span>
            </div>
          )}

          {selectedObj.collider.type !== 'none' && (
            <>
              <div className="field-row">
                <label>Is Trigger (Sensor)</label>
                <input
                  type="checkbox"
                  checked={Boolean(selectedObj.collider.isTrigger)}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, { isTrigger: e.target.checked })
                  }
                />
              </div>

              <div className="divider" />
              <div className="section-title">RigidBody (LuminaEngine)</div>

              <div className="field-row">
                <label>Body Type</label>
                <select
                  style={{ width: 135 }}
                  value={selectedObj.collider.bodyType}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, {
                      bodyType: e.target.value as RigidBodyType,
                    })
                  }
                >
                  <option value="dynamic">Dynamic</option>
                  <option value="static">Static</option>
                  <option value="kinematic">Kinematic</option>
                </select>
              </div>
              <div className="field-row">
                <label>Mass (kg)</label>
                <input
                  type="number"
                  step={0.5}
                  min={0.05}
                  style={{ width: 90 }}
                  value={selectedObj.collider.mass ?? 1}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, {
                      mass: Math.max(0.05, Number(e.target.value)),
                    })
                  }
                />
              </div>
              <div className="field-row">
                <label>Friction ({(selectedObj.collider.friction ?? 0.35).toFixed(2)})</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={selectedObj.collider.friction ?? 0.35}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, { friction: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <label>Restitution ({(selectedObj.collider.restitution ?? 0.15).toFixed(2)})</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={selectedObj.collider.restitution ?? 0.15}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, { restitution: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <label>Damping ({(selectedObj.collider.linearDamping ?? 0.05).toFixed(2)})</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={selectedObj.collider.linearDamping ?? 0.05}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, { linearDamping: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field-row">
                <label>Use Gravity</label>
                <input
                  type="checkbox"
                  checked={selectedObj.collider.useGravity ?? true}
                  onChange={(e) =>
                    updateObjectCollider(selectedObj.id, { useGravity: e.target.checked })
                  }
                />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="divider" />

      {/* Per-Object Tags & Custom Properties */}
      <div>
        <div className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <Tag size={12} /> Object Tags & Properties
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <input
            type="text"
            placeholder="Tags: player, interactable, metal..."
            value={(selectedObj.tags ?? []).join(', ')}
            onChange={(e) =>
              updateObjectTags(
                selectedObj.id,
                e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
              )
            }
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {Object.entries(selectedObj.customProps ?? {}).map(([k, v]) => (
              <div key={k} className="list-item" style={{ padding: '4px 7px' }}>
                <span style={{ fontSize: 11.5 }}>
                  <strong>{k}</strong>: {String(v)}
                </span>
                <button
                  className="btn sm danger"
                  style={{ padding: '1px 5px' }}
                  onClick={() => removeObjectCustomProp(selectedObj.id, k)}
                >
                  <Trash2 size={10} />
                </button>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 68px', gap: 4 }}>
            <input
              type="text"
              placeholder="key (e.g. health)"
              value={newPropKey}
              onChange={(e) => setNewPropKey(e.target.value)}
            />
            <select
              value={newPropType}
              onChange={(e) => setNewPropType(e.target.value as 'string' | 'number' | 'boolean')}
            >
              <option value="string">Str</option>
              <option value="number">Num</option>
              <option value="boolean">Bool</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <input
              type="text"
              placeholder={newPropType === 'boolean' ? 'true / false' : 'value'}
              value={newPropVal}
              onChange={(e) => setNewPropVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddCustomProp();
              }}
            />
            <button className="btn sm primary" onClick={handleAddCustomProp}>
              <Plus size={12} /> Add
            </button>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minHeight: 0 }}>
      {/* Top Sub-Tab Navigation */}
      <div className="subtab-bar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          <button
            className={`subtab-btn ${subTab === 'prefab' ? 'active' : ''}`}
            onClick={() => setSubTab('prefab')}
          >
            <Package size={13} /> {t('prefabAndPhysics')}
          </button>
          <button
            className={`subtab-btn ${subTab === 'lod' ? 'active' : ''}`}
            onClick={() => setSubTab('lod')}
          >
            <Gauge size={13} /> {t('lodAndOptimizer')}
            {report.warnings.some((w) => w.severity === 'error' || w.severity === 'warning') && (
              <span
                style={{
                  background: 'var(--accent-warn)',
                  color: '#000',
                  borderRadius: 99,
                  padding: '0 5px',
                  fontSize: 10,
                  fontWeight: 700,
                }}
              >
                {report.warnings.length}
              </span>
            )}
          </button>
          <button
            className={`subtab-btn ${subTab === 'livelink' ? 'active' : ''}`}
            onClick={() => setSubTab('livelink')}
          >
            <Radio size={13} /> {t('liveLinkTab')}
            <span className={`status-dot ${liveLinkRunning ? 'on' : 'off'}`} />
          </button>
          <button
            className={`subtab-btn ${subTab === 'workspace' ? 'active' : ''}`}
            onClick={() => setSubTab('workspace')}
          >
            <Archive size={13} /> {t('workspaceAndCode')}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button className="btn sm" onClick={handleSaveWorkspaceNow}>
            <Save size={12} /> Save Workspace
          </button>
          <button className="btn sm primary" onClick={handleExportPrefab}>
            <Download size={12} /> Export .luprefab
          </button>
        </div>
      </div>

      {/* TAB 1: PREFAB & PHYSICS EDITOR */}
      {subTab === 'prefab' && (
        <div style={{ flex: 1, minHeight: 0 }}>
          <ResizableLayout
            leftTitle="Prefab Builder"
            leftContent={prefabLeft}
            centerContent={prefabCenter}
            rightTitle="Collider & Properties"
            rightContent={prefabRight}
          />
        </div>
      )}

      {/* TAB 2: LOD GENERATOR & MESH OPTIMIZER */}
      {subTab === 'lod' && (
        <div className="panel-body" style={{ flex: 1, padding: 20, maxWidth: 1180, margin: '0 auto', width: '100%' }}>
          {/* Performance Budget Overview */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
            <div className="stat-card">
              <span className="section-title">Asset Health</span>
              <strong
                style={{
                  fontSize: 22,
                  color:
                    report.budgetScore >= 80
                      ? 'var(--accent-green)'
                      : report.budgetScore >= 55
                        ? 'var(--accent-warn)'
                        : 'var(--accent-danger)',
                }}
              >
                {report.budgetScore}/100
              </strong>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                {report.warnings.length} alert(s)
              </span>
            </div>
            <div className="stat-card">
              <span className="section-title">Triangles (LOD0)</span>
              <strong style={{ fontSize: 20 }}>{report.totalTrianglesLod0.toLocaleString()}</strong>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                {report.totalVerticesLod0.toLocaleString()} vertices
              </span>
            </div>
            <div className="stat-card">
              <span className="section-title">LOD1 / LOD2 Tris</span>
              <strong style={{ fontSize: 17 }}>
                {report.totalTrianglesLod1.toLocaleString()} / {report.totalTrianglesLod2.toLocaleString()}
              </strong>
              <span style={{ fontSize: 10.5, color: 'var(--accent-green)' }}>
                {report.totalTrianglesLod0 > 0
                  ? `-${Math.round((1 - report.totalTrianglesLod2 / report.totalTrianglesLod0) * 100)}% at LOD2`
                  : '0%'}
              </span>
            </div>
            <div className="stat-card">
              <span className="section-title">Draw Calls / Batches</span>
              <strong style={{ fontSize: 20 }}>
                {report.estimatedDrawCalls}{' '}
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  ({report.uniqueMaterialBatches} mats)
                </span>
              </strong>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                {report.visibleObjects} visible mesh(es)
              </span>
            </div>
            <div className="stat-card">
              <span className="section-title">GPU Memory Est.</span>
              <strong style={{ fontSize: 18 }}>
                {report.vertexMemoryKB} KB + {report.textureMemoryMB} MB
              </strong>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                Vertex Buffers + Textures
              </span>
            </div>
          </div>

          {/* LOD Configuration & Global Optimizer */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Layers size={16} style={{ color: 'var(--accent)' }} />
                <strong>Automatic LOD Chain (LOD0 → LOD1 → LOD2)</strong>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, marginLeft: 8 }}>
                  <input
                    type="checkbox"
                    checked={lodConfig.enabled}
                    onChange={(e) => updateLodConfig({ enabled: e.target.checked })}
                  />
                  Enable LOD Export
                </label>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn sm" onClick={() => optimizeAllMeshes()}>
                  <Zap size={12} /> Clean & Weld All Meshes
                </button>
                <button className="btn sm primary" onClick={() => optimizeAllMeshes(0.65)}>
                  <Sparkles size={12} /> Optimize All (-35% Tris)
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, marginTop: 6 }}>
              <div className="field-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                <label>LOD1 Target Ratio ({Math.round(lodConfig.lod1Ratio * 100)}%)</label>
                <input
                  type="range"
                  min={0.25}
                  max={0.85}
                  step={0.05}
                  value={lodConfig.lod1Ratio}
                  onChange={(e) => updateLodConfig({ lod1Ratio: Number(e.target.value) })}
                />
              </div>
              <div className="field-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                <label>LOD1 Switch Distance ({lodConfig.lod1Distance}m)</label>
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={1}
                  value={lodConfig.lod1Distance}
                  onChange={(e) => updateLodConfig({ lod1Distance: Number(e.target.value) })}
                />
              </div>
              <div className="field-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                <label>LOD2 Target Ratio ({Math.round(lodConfig.lod2Ratio * 100)}%)</label>
                <input
                  type="range"
                  min={0.08}
                  max={0.5}
                  step={0.02}
                  value={lodConfig.lod2Ratio}
                  onChange={(e) => updateLodConfig({ lod2Ratio: Number(e.target.value) })}
                />
              </div>
              <div className="field-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                <label>LOD2 Switch Distance ({lodConfig.lod2Distance}m)</label>
                <input
                  type="range"
                  min={15}
                  max={120}
                  step={5}
                  value={lodConfig.lod2Distance}
                  onChange={(e) => updateLodConfig({ lod2Distance: Number(e.target.value) })}
                />
              </div>
            </div>
          </div>

          {/* Warnings & Recommendations */}
          <div className="card">
            <strong style={{ fontSize: 13 }}>Performance Diagnostics & Warnings</strong>
            {report.warnings.length === 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--accent-green)', fontSize: 12 }}>
                <Check size={14} /> Asset is well within game performance budgets for LuminaEngine!
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {report.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="stat-card"
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      borderLeft: `3px solid ${
                        w.severity === 'error'
                          ? 'var(--accent-danger)'
                          : w.severity === 'warning'
                            ? 'var(--accent-warn)'
                            : 'var(--accent)'
                      }`,
                    }}
                  >
                    {w.severity === 'error' ? (
                      <AlertCircle size={15} style={{ color: 'var(--accent-danger)', flexShrink: 0 }} />
                    ) : w.severity === 'warning' ? (
                      <AlertTriangle size={15} style={{ color: 'var(--accent-warn)', flexShrink: 0 }} />
                    ) : (
                      <Info size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 12 }}>{w.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{w.detail}</div>
                    </div>
                    {w.objectId && (
                      <button
                        className="btn sm"
                        onClick={() => optimizeObjectMesh(w.objectId!, 0.55)}
                      >
                        <Zap size={11} /> Optimize
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Per-Object LOD Breakdown Table */}
          <div className="card">
            <strong style={{ fontSize: 13 }}>Per-Mesh LOD Breakdown</strong>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {lodSets.map((set) => {
                const t0 = set.levels[0].triangles;
                const t1 = set.levels[1].triangles;
                const t2 = set.levels[2].triangles;
                return (
                  <div key={set.objectId} className="list-item" style={{ padding: '7px 10px' }}>
                    <span style={{ fontWeight: 600, minWidth: 160 }}>{set.objectName}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      LOD0: <strong style={{ color: 'var(--text-main)' }}>{t0}</strong> → LOD1:{' '}
                      <strong style={{ color: 'var(--accent-active-text)' }}>{t1}</strong> → LOD2:{' '}
                      <strong style={{ color: 'var(--accent-green)' }}>{t2}</strong> tris
                    </span>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button
                        className="btn sm"
                        onClick={() => optimizeObjectMesh(set.objectId)}
                        title="Weld duplicate vertices & remove degenerate triangles"
                      >
                        Clean
                      </button>
                      <button
                        className="btn sm"
                        onClick={() => optimizeObjectMesh(set.objectId, 0.5)}
                        title="Bake 50% decimated geometry"
                      >
                        Decimate 50%
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: LIVE LINK WEBSOCKET SERVER */}
      {subTab === 'livelink' && (
        <div className="panel-body" style={{ flex: 1, padding: 20, maxWidth: 1120, margin: '0 auto', width: '100%' }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Radio size={18} style={{ color: liveLinkRunning ? 'var(--accent-green)' : 'var(--text-muted)' }} />
                  LuminaEngine Live Link (WebSocket Server)
                </h2>
                <p style={{ margin: '5px 0 0', color: 'var(--text-muted)', fontSize: 12 }}>
                  Embedded RFC 6455 WebSocket server in Rust — edits to meshes, PBR textures, shaders & colliders stream live into a running LuminaEngine game.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="badge-pill">
                  <span className={`status-dot ${liveLinkRunning ? 'on' : 'off'}`} />
                  {liveLinkRunning ? `ONLINE :${liveLinkPort}` : 'STOPPED'}
                </span>
                <span className="badge-pill">Clients: {liveLinkClients}</span>
                <span className="badge-pill">Pushes: {liveLinkBroadcastCount}</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
              <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Port:</label>
              <input
                type="number"
                style={{ width: 90 }}
                disabled={liveLinkRunning}
                value={liveLinkPort}
                onChange={(e) => setLiveLinkPort(Number(e.target.value))}
              />
              <button
                className={`btn sm ${liveLinkRunning ? 'danger' : 'primary'}`}
                onClick={handleToggleLiveLink}
              >
                {liveLinkRunning ? <Square size={12} /> : <Play size={12} />}
                {liveLinkRunning ? 'Stop Server' : 'Start Live Link'}
              </button>
              <button
                className="btn sm primary"
                disabled={!liveLinkRunning}
                onClick={handleManualPushLiveLink}
              >
                <Send size={12} /> Push Asset Now
              </button>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, marginLeft: 8 }}>
                <input
                  type="checkbox"
                  checked={liveLinkAutoSync}
                  onChange={(e) => setLiveLinkAutoSync(e.target.checked)}
                />
                Auto-Sync on Edit (280ms debounce)
              </label>
            </div>

            {liveLinkError && (
              <div style={{ color: 'var(--accent-danger)', fontSize: 12, marginTop: 6 }}>
                {liveLinkError}
              </div>
            )}

            {!isTauriRuntime() && (
              <div style={{ fontSize: 11.5, color: 'var(--accent-warn)', marginTop: 6 }}>
                Note: Live Link WebSocket server runs inside the Tauri Rust desktop backend (`npm run tauri dev`). In browser-only dev mode you can still copy/export the LuminaEngine client SDK below.
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 14, flex: 1 }}>
            <div className="card" style={{ minHeight: 360 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Code2 size={15} />
                  <strong>LuminaLiveLink.js — Drop-in Game Client</strong>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="btn sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(liveLinkClientCode);
                      setCopiedLiveLink(true);
                      setTimeout(() => setCopiedLiveLink(false), 1800);
                    }}
                  >
                    {copiedLiveLink ? <Check size={12} /> : <Copy size={12} />}
                    {copiedLiveLink ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    className="btn sm primary"
                    onClick={async () => {
                      const saved = await saveTextFile(
                        'LuminaLiveLink.js',
                        liveLinkClientCode,
                        saveDirectory,
                        directSaveToFolder
                      );
                      setStatusMessage(`Exported Live Link client → ${saved}`);
                    }}
                  >
                    <Download size={12} /> Save .js
                  </button>
                </div>
              </div>
              <textarea
                className="code-editor"
                readOnly
                value={liveLinkClientCode}
                style={{ minHeight: 330 }}
              />
            </div>

            <div className="card">
              <strong style={{ fontSize: 12.5 }}>Sync Activity Log</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 330, overflowY: 'auto' }}>
                {liveLinkLog.length === 0 ? (
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    No broadcasts yet. Connect a LuminaEngine client to <code>ws://127.0.0.1:{liveLinkPort}</code>.
                  </span>
                ) : (
                  liveLinkLog.map((item, idx) => (
                    <div key={idx} className="stat-card" style={{ padding: '6px 8px' }}>
                      <span style={{ fontSize: 10, color: 'var(--accent-active-text)' }}>{item.ts}</span>
                      <span style={{ fontSize: 11 }}>{item.message}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: .LUBENCH WORKSPACE, AUTOSAVE, BACKUPS & CODE */}
      {subTab === 'workspace' && (
        <div className="panel-body" style={{ flex: 1, padding: 20, maxWidth: 1140, margin: '0 auto', width: '100%' }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Archive size={18} style={{ color: 'var(--accent)' }} />
                  LuBench Workspace (.lubench) & Rolling Backups
                </h2>
                <p style={{ margin: '5px 0 0', color: 'var(--text-muted)', fontSize: 12 }}>
                  Save & open structured project folders (`project.lubench.json` + `prefab.luprefab.json` + `backups/`) via native OS dialogs with automatic rolling backups.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn sm primary" onClick={handleSaveWorkspaceNow}>
                  <Save size={12} /> Save Workspace + Backup
                </button>
                <button className="btn sm" onClick={handleOpenWorkspaceFolder}>
                  <FolderOpen size={12} /> Open Folder...
                </button>
                {isTauriRuntime() && (
                  <>
                    <button className="btn sm" onClick={handleNativeOpenFile}>
                      Open File...
                    </button>
                    <button className="btn sm" onClick={handleNativeSaveAsFile}>
                      Save As...
                    </button>
                  </>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
              <input
                type="text"
                style={{ flex: 1 }}
                placeholder="Choose a .lubench workspace folder..."
                value={workspaceFolder}
                onChange={(e) => setWorkspaceFolder(e.target.value)}
              />
              <button className="btn sm" onClick={handlePickWorkspaceFolder}>
                <FolderOpen size={12} /> Browse...
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginTop: 10 }}>
              <label className="stat-card" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12 }}>Autosave</span>
                <input
                  type="checkbox"
                  checked={autosaveEnabled}
                  onChange={(e) => setAutosaveEnabled(e.target.checked)}
                />
              </label>
              <div className="stat-card">
                <span className="section-title">Interval ({autosaveIntervalSec}s)</span>
                <input
                  type="range"
                  min={15}
                  max={300}
                  step={15}
                  value={autosaveIntervalSec}
                  onChange={(e) => setAutosaveIntervalSec(Number(e.target.value))}
                />
              </div>
              <div className="stat-card">
                <span className="section-title">Max Rolling Backups</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={maxBackups}
                  onChange={(e) => setMaxBackups(Number(e.target.value))}
                />
              </div>
              <div className="stat-card">
                <span className="section-title">Last Autosave</span>
                <strong style={{ fontSize: 13 }}>
                  {lastAutosaveAt ? new Date(lastAutosaveAt).toLocaleTimeString() : 'Not yet'}
                </strong>
                <button
                  className="btn sm"
                  style={{ marginTop: 4 }}
                  onClick={() => createLocalBackup('Created manual backup snapshot')}
                >
                  <RefreshCw size={11} /> Backup Now
                </button>
              </div>
            </div>
          </div>

          {/* Rolling Backups List */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="card">
              <strong style={{ fontSize: 13 }}>
                Disk Workspace Backups ({diskBackups.length})
              </strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 200, overflowY: 'auto' }}>
                {diskBackups.length === 0 ? (
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {workspaceFolder
                      ? 'No disk backups yet — click "Save Workspace + Backup" above.'
                      : 'Select a workspace folder in Tauri desktop mode to store rolling disk backups.'}
                  </span>
                ) : (
                  diskBackups.map((b) => (
                    <div key={b.path} className="list-item">
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 600 }}>{b.fileName}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                          {Math.round(b.sizeBytes / 1024)} KB •{' '}
                          {b.modifiedMs ? new Date(b.modifiedMs).toLocaleString() : ''}
                        </div>
                      </div>
                      <button className="btn sm" onClick={() => handleRestoreDiskBackup(b)}>
                        <RotateCcw size={11} /> Restore
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="card">
              <strong style={{ fontSize: 13 }}>
                Local Rolling Snapshots ({localBackups.length})
              </strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 200, overflowY: 'auto' }}>
                {localBackups.length === 0 ? (
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    No local snapshots yet — autosave or press Ctrl+S to record one.
                  </span>
                ) : (
                  localBackups.map((b) => (
                    <div key={b.id} className="list-item">
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 600 }}>{b.projectName}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                          {b.objectCount} objects • {new Date(b.timestamp).toLocaleString()}
                        </div>
                      </div>
                      <button className="btn sm" onClick={() => restoreLocalBackup(b.id)}>
                        <RotateCcw size={11} /> Restore
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Generated LuminaEngine Integration Snippet */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Code2 size={16} />
                <strong>Generated LuminaEngine Prefab & Physics Integration Code</strong>
              </div>
              <button
                className="btn sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(snippet);
                  setCopiedSnippet(true);
                  setStatusMessage('Copied LuminaEngine prefab snippet to clipboard');
                  setTimeout(() => setCopiedSnippet(false), 1800);
                }}
              >
                {copiedSnippet ? <Check size={13} /> : <Copy size={13} />}
                {copiedSnippet ? 'Copied' : 'Copy Code'}
              </button>
            </div>
            <textarea className="code-editor" readOnly value={snippet} style={{ minHeight: 240 }} />
          </div>
        </div>
      )}
    </div>
  );
};
