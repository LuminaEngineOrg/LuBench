import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Box,
  Eraser,
  FlipHorizontal2,
  Grid,
  Paintbrush,
  Pipette,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  bakeVoxelPaletteTexture,
  greedyMeshVoxels,
  parseVoxelKey,
  VOXEL_PALETTES,
} from '../../utils/voxelEngine';
import { editableMeshToGeometry } from '../../utils/meshEditor';
import { EnvironmentManager } from '../../utils/environmentManager';
import { ResizableLayout } from '../../components/ResizableLayout';
import { translate } from '../../utils/i18n';

type VoxelTool = 'place' | 'erase' | 'paint' | 'eyedropper';

export const VoxelWorkspace: React.FC = () => {
  const {
    language,
    voxels,
    voxelSize,
    clearVoxels,
    loadVoxelPreset,
    setVoxelSize,
    createTextureFromMaps,
    addCustomMeshObject,
    setActiveTab,
    setStatusMessage,
  } = useStudioStore();

  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const [tool, setTool] = useState<VoxelTool>('place');
  const [activeColor, setActiveColor] = useState('#4f8cff');
  const [mirrorX, setMirrorX] = useState(true);
  const [showGreedyWire, setShowGreedyWire] = useState(false);
  const [assetName, setAssetName] = useState('Voxel_Asset');

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const voxelGroupRef = useRef<THREE.Group | null>(null);
  const greedyWireRef = useRef<THREE.LineSegments | null>(null);
  const groundPlaneRef = useRef<THREE.Mesh | null>(null);

  const toolRef = useRef(tool);
  toolRef.current = tool;
  const colorRef = useRef(activeColor);
  colorRef.current = activeColor;
  const mirrorXRef = useRef(mirrorX);
  mirrorXRef.current = mirrorX;
  const voxelSizeRef = useRef(voxelSize);
  voxelSizeRef.current = voxelSize;

  const greedy = useMemo(() => greedyMeshVoxels(voxels, voxelSize), [voxels, voxelSize]);

  // Initialize Voxel 3D Viewport
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      48,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      200
    );
    camera.position.set(4.5, 4.2, 5.2);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);

    const envMgr = new EnvironmentManager(renderer);
    scene.environment = envMgr.getPresetEnvironment('studio_softbox');

    scene.add(new THREE.HemisphereLight(0xe4eeff, 0x242a38, 0.85));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(8, 12, 7);
    scene.add(key);

    const grid = new THREE.GridHelper(24 * 0.22, 24, 0x4f8cff, 0x262c3a);
    scene.add(grid);

    const groundGeo = new THREE.PlaneGeometry(40, 40);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMesh = new THREE.Mesh(
      groundGeo,
      new THREE.MeshBasicMaterial({ visible: false })
    );
    scene.add(groundMesh);
    groundPlaneRef.current = groundMesh;

    const voxelGroup = new THREE.Group();
    scene.add(voxelGroup);
    voxelGroupRef.current = voxelGroup;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 1.4, 0);

    // Pointer click (distinguish click vs orbit drag)
    let downX = 0;
    let downY = 0;
    const onDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;

      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      const rc = new THREE.Raycaster();
      rc.setFromCamera(ndc, camera);

      const vMeshes = voxelGroup.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
      const vHits = rc.intersectObjects(vMeshes, false);
      const activeT = e.altKey ? 'erase' : toolRef.current;
      const vs = voxelSizeRef.current;
      const st = useStudioStore.getState();

      if (vHits.length > 0) {
        const hit = vHits[0];
        const coords = hit.object.userData.voxelCoords as [number, number, number] | undefined;
        const col = hit.object.userData.voxelColor as string | undefined;
        if (!coords) return;
        const [vx, vy, vz] = coords;

        if (activeT === 'eyedropper' && col) {
          setActiveColor(col);
          setTool('place');
          return;
        }
        if (activeT === 'erase') {
          st.removeVoxel(vx, vy, vz);
          if (mirrorXRef.current && vx !== 0) st.removeVoxel(-vx, vy, vz);
          return;
        }
        if (activeT === 'paint') {
          st.setVoxel(vx, vy, vz, colorRef.current);
          if (mirrorXRef.current) st.setVoxel(-vx, vy, vz, colorRef.current);
          return;
        }
        if (activeT === 'place' && hit.face) {
          const n = hit.face.normal;
          const nx = vx + Math.round(n.x);
          const ny = Math.max(0, vy + Math.round(n.y));
          const nz = vz + Math.round(n.z);
          st.setVoxel(nx, ny, nz, colorRef.current);
          if (mirrorXRef.current) st.setVoxel(-nx, ny, nz, colorRef.current);
          return;
        }
      } else if (activeT === 'place' && groundPlaneRef.current) {
        const gHits = rc.intersectObject(groundPlaneRef.current, false);
        if (gHits.length > 0) {
          const p = gHits[0].point;
          const gx = Math.round(p.x / vs);
          const gz = Math.round(p.z / vs);
          st.setVoxel(gx, 0, gz, colorRef.current);
          if (mirrorXRef.current) st.setVoxel(-gx, 0, gz, colorRef.current);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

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
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      envMgr.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild voxel meshes & optional greedy wireframe overlay
  useEffect(() => {
    const group = voxelGroupRef.current;
    const scene = sceneRef.current;
    if (!group || !scene) return;

    while (group.children.length > 0) {
      const c = group.children[0];
      group.remove(c);
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose();
        (c.material as THREE.Material).dispose();
      }
    }

    const boxGeo = new THREE.BoxGeometry(voxelSize, voxelSize, voxelSize);
    for (const [k, hex] of Object.entries(voxels)) {
      const [x, y, z] = parseVoxelKey(k);
      const mesh = new THREE.Mesh(
        boxGeo.clone(),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: 0.55,
          metalness: 0.08,
        })
      );
      mesh.position.set(x * voxelSize, (y + 0.5) * voxelSize, z * voxelSize);
      mesh.userData.voxelCoords = [x, y, z];
      mesh.userData.voxelColor = hex;
      group.add(mesh);
    }
    boxGeo.dispose();

    if (greedyWireRef.current) {
      scene.remove(greedyWireRef.current);
      greedyWireRef.current.geometry.dispose();
      (greedyWireRef.current.material as THREE.Material).dispose();
      greedyWireRef.current = null;
    }

    if (showGreedyWire && greedy.mesh.positions.length >= 9) {
      const gGeo = editableMeshToGeometry(greedy.mesh);
      const wire = new THREE.LineSegments(
        new THREE.WireframeGeometry(gGeo),
        new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.9 })
      );
      gGeo.dispose();
      scene.add(wire);
      greedyWireRef.current = wire;
    }
  }, [voxels, voxelSize, showGreedyWire, greedy]);

  const handleBakeAndSendToModeler = () => {
    if (greedy.mesh.positions.length < 9) {
      setStatusMessage('Add some voxels first before baking');
      return;
    }
    const bakedMaps = bakeVoxelPaletteTexture(greedy.paletteColors, 256);
    const tex = createTextureFromMaps(`${assetName}_Palette`, 256, bakedMaps, null);
    addCustomMeshObject({
      name: assetName.trim() || 'Voxel_Asset',
      positions: greedy.mesh.positions,
      uvs: greedy.mesh.uvs,
      position: { x: 0, y: 0, z: 0 },
      material: {
        color: '#ffffff',
        roughness: 0.58,
        metalness: 0.08,
        flatShading: true,
        textureId: tex.id,
        shaderId: null,
      },
      collider: { type: 'box', bodyType: 'dynamic' },
    });
    setActiveTab('modeler');
    setStatusMessage(
      `Greedy-meshed "${assetName}" (${greedy.greedyTriangles} tris, -${greedy.reductionPercent}%) + baked ${greedy.paletteColors.length}-color palette → 3D Modeler`
    );
  };

  const leftContent = (
    <>
      <div>
        <div className="section-title">Voxel Tools</div>
        <div className="tool-grid">
          <button className={`btn sm ${tool === 'place' ? 'primary' : ''}`} onClick={() => setTool('place')}>
            <Plus size={12} /> Place
          </button>
          <button className={`btn sm ${tool === 'erase' ? 'primary' : ''}`} onClick={() => setTool('erase')}>
            <Eraser size={12} /> Erase
          </button>
          <button className={`btn sm ${tool === 'paint' ? 'primary' : ''}`} onClick={() => setTool('paint')}>
            <Paintbrush size={12} /> Paint
          </button>
          <button className={`btn sm ${tool === 'eyedropper' ? 'primary' : ''}`} onClick={() => setTool('eyedropper')}>
            <Pipette size={12} /> Pick
          </button>
        </div>
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">Symmetry & Grid</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div className="field-row">
            <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <FlipHorizontal2 size={12} /> X Mirror
            </label>
            <input type="checkbox" checked={mirrorX} onChange={(e) => setMirrorX(e.target.checked)} />
          </div>
          <div className="field-row">
            <label>Voxel Size ({voxelSize.toFixed(2)}m)</label>
            <input
              type="range"
              min={0.1}
              max={0.5}
              step={0.02}
              value={voxelSize}
              onChange={(e) => setVoxelSize(Number(e.target.value))}
            />
          </div>
          <div className="field-row">
            <label>Greedy Wireframe</label>
            <input
              type="checkbox"
              checked={showGreedyWire}
              onChange={(e) => setShowGreedyWire(e.target.checked)}
            />
          </div>
        </div>
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">Color & Palettes</div>
        <div className="field-row" style={{ marginBottom: 8 }}>
          <label>Active Color</label>
          <input type="color" value={activeColor} onChange={(e) => setActiveColor(e.target.value)} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {VOXEL_PALETTES.map((pal) => (
            <div key={pal.name}>
              <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 4 }}>{pal.name}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 4 }}>
                {pal.colors.map((hex) => (
                  <button
                    key={hex}
                    style={{
                      height: 20,
                      borderRadius: 4,
                      border: activeColor.toLowerCase() === hex.toLowerCase() ? '2px solid #fff' : '1px solid var(--border)',
                      background: hex,
                      cursor: 'pointer',
                    }}
                    onClick={() => setActiveColor(hex)}
                    title={hex}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">Starter Models</div>
        <div className="tool-grid">
          <button className="btn sm" onClick={() => loadVoxelPreset('robot')}>
            <Box size={11} /> Robot
          </button>
          <button className="btn sm" onClick={() => loadVoxelPreset('tower')}>
            <Grid size={11} /> Tower
          </button>
          <button className="btn sm" onClick={() => loadVoxelPreset('car')}>
            <Sparkles size={11} /> Car
          </button>
          <button className="btn sm danger" onClick={clearVoxels}>
            <Trash2 size={11} /> Clear
          </button>
        </div>
      </div>
    </>
  );

  const centerContent = (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={mountRef} className="viewport-wrap" />
      <div className="viewport-hud">
        <span>
          Voxels: <strong>{greedy.voxelCount}</strong>
        </span>
        <span>
          Greedy Tris: <strong style={{ color: 'var(--accent-green)' }}>{greedy.greedyTriangles}</strong>
        </span>
        <span>
          Saved: <strong>-{greedy.reductionPercent}%</strong> vs raw ({greedy.rawTriangles}t)
        </span>
        <span style={{ color: 'var(--text-muted)' }}>LMB: Act • Alt+Click: Erase • Drag: Orbit</span>
      </div>
    </div>
  );

  const rightContent = (
    <>
      <div>
        <div className="section-title">Greedy Meshing & Baking</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            type="text"
            value={assetName}
            onChange={(e) => setAssetName(e.target.value)}
            placeholder="Output mesh name"
          />
          <div className="stat-card">
            <span className="section-title">Raw Voxel Triangles</span>
            <strong style={{ fontSize: 16 }}>{greedy.rawTriangles.toLocaleString()}</strong>
          </div>
          <div className="stat-card">
            <span className="section-title">Greedy-Meshed Triangles</span>
            <strong style={{ fontSize: 18, color: 'var(--accent-green)' }}>
              {greedy.greedyTriangles.toLocaleString()} (-{greedy.reductionPercent}%)
            </strong>
          </div>
          <div className="stat-card">
            <span className="section-title">Baked Palette Colors ({greedy.paletteColors.length})</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
              {greedy.paletteColors.map((hex) => (
                <span
                  key={hex}
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 4,
                    background: hex,
                    border: '1px solid var(--border-strong)',
                  }}
                  title={hex}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <button className="btn primary" onClick={handleBakeAndSendToModeler}>
        <Send size={14} /> Bake Palette & Send to 3D Modeler
      </button>
    </>
  );

  return (
    <ResizableLayout
      leftTitle={t('voxelWorkbench')}
      leftContent={leftContent}
      centerContent={centerContent}
      rightTitle={t('greedyMesher')}
      rightContent={rightContent}
    />
  );
};
