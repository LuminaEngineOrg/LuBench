import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Bone,
  Download,
  Film,
  KeyRound,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  buildThreeRiggedSceneAndClip,
  createBonePreset,
  sampleBoneRotations,
  sampleMorphWeight,
  sampleShaderUniforms,
  sampleTransformTrack,
  type MorphMode,
} from '../../utils/animationEngine';
import { evaluateModifierStack } from '../../utils/modifiers';
import { exportAnimatedGLB } from '../../utils/exporters';
import { EnvironmentManager } from '../../utils/environmentManager';
import { ResizableLayout } from '../../components/ResizableLayout';
import { translate } from '../../utils/i18n';

export const AnimationWorkspace: React.FC = () => {
  const {
    language,
    projectName,
    objects,
    textures,
    shaders,
    skeletonBones,
    animationClips,
    activeClipId,
    saveDirectory,
    directSaveToFolder,
    setSkeletonBones,
    addSkeletonBone,
    updateSkeletonBone,
    removeSkeletonBone,
    selectAnimationClip,
    addAnimationClip,
    updateAnimationClip,
    removeAnimationClip,
    setStatusMessage,
  } = useStudioStore();

  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const clip = animationClips.find((c) => c.id === activeClipId) ?? animationClips[0];
  const targetObj =
    objects.find((o) => o.id === clip?.targetObjectId) ?? objects[0] ?? null;

  const [selectedBoneId, setSelectedBoneId] = useState<string | null>(
    () => skeletonBones[0]?.id ?? null
  );
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showBones, setShowBones] = useState(true);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const riggedRef = useRef<{
    root: THREE.Group;
    skinnedMesh: THREE.SkinnedMesh;
    boneById: Map<string, THREE.Bone>;
    helper: THREE.SkeletonHelper;
  } | null>(null);

  const playingRef = useRef(playing);
  playingRef.current = playing;
  const playheadRef = useRef(playhead);
  playheadRef.current = playhead;
  const clipRef = useRef(clip);
  clipRef.current = clip;

  const selectedBone = skeletonBones.find((b) => b.id === selectedBoneId) ?? skeletonBones[0] ?? null;
  const targetShader = targetObj?.material.shaderId
    ? shaders.find((s) => s.id === targetObj.material.shaderId) ?? null
    : shaders[0] ?? null;

  const handleTogglePlay = () => {
    if (!playingRef.current && clipRef.current) {
      const dur = Math.max(0.2, clipRef.current.duration);
      if (playheadRef.current >= dur - 0.01) {
        playheadRef.current = 0;
        setPlayhead(0);
      }
    }
    setPlaying((v) => !v);
  };

  const handleResetPlayhead = () => {
    playingRef.current = false;
    playheadRef.current = 0;
    setPlaying(false);
    setPlayhead(0);
  };

  // Spacebar toggles Play/Pause in Animation workspace
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (ev.code === 'Space') {
        ev.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const evaluatedMesh = useMemo(() => {
    if (!targetObj) return null;
    return evaluateModifierStack(targetObj, objects);
  }, [targetObj, objects]);

  // Initialize 3D Animation Viewport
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
    camera.position.set(3.8, 2.4, 4.6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);

    const envMgr = new EnvironmentManager(renderer);
    scene.environment = envMgr.getPresetEnvironment('studio_softbox');

    scene.add(new THREE.HemisphereLight(0xdce8ff, 0x262c3a, 0.8));
    const key = new THREE.DirectionalLight(0xffffff, 1.45);
    key.position.set(5, 8, 6);
    scene.add(key);
    scene.add(new THREE.GridHelper(16, 16, 0x3b455a, 0x222733));

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0.8, 0);

    const ro = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.1);
      if (playingRef.current && clipRef.current) {
        const dur = Math.max(0.2, clipRef.current.duration);
        let nextT = playheadRef.current + dt;
        if (nextT >= dur) {
          nextT = clipRef.current.loop ? nextT % dur : dur;
          if (!clipRef.current.loop) setPlaying(false);
        }
        playheadRef.current = nextT;
        setPlayhead(nextT);
      }
      const rig = riggedRef.current;
      if (rig && rig.skinnedMesh.material instanceof THREE.ShaderMaterial && rig.skinnedMesh.material.uniforms.uTime) {
        rig.skinnedMesh.material.uniforms.uTime.value = clock.elapsedTime;
      }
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
      sceneRef.current = null;
    };
  }, []);

  // Build SkinnedMesh + SkeletonHelper whenever mesh, bones, or morph mode changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !targetObj || !evaluatedMesh || !clip) return;

    if (riggedRef.current) {
      scene.remove(riggedRef.current.root);
      scene.remove(riggedRef.current.helper);
      riggedRef.current.skinnedMesh.geometry.dispose();
      (riggedRef.current.skinnedMesh.material as THREE.Material).dispose();
      riggedRef.current = null;
    }

    let mat: THREE.Material;
    if (targetObj.material.shaderId) {
      const sh = shaders.find((s) => s.id === targetObj.material.shaderId);
      if (sh) {
        mat = new THREE.ShaderMaterial({
          vertexShader: sh.vertexShader,
          fragmentShader: sh.fragmentShader,
          transparent: true,
          side: THREE.DoubleSide,
          uniforms: {
            uTime: { value: 0 },
            uColorA: { value: new THREE.Color(sh.uniforms.colorA) },
            uColorB: { value: new THREE.Color(sh.uniforms.colorB) },
            uSpeed: { value: sh.uniforms.speed },
            uIntensity: { value: sh.uniforms.intensity },
          },
        });
      } else {
        mat = new THREE.MeshStandardMaterial({
          color: targetObj.material.color,
          roughness: targetObj.material.roughness,
          metalness: targetObj.material.metalness,
        });
      }
    } else {
      mat = new THREE.MeshStandardMaterial({
        color: targetObj.material.color,
        roughness: targetObj.material.roughness,
        metalness: targetObj.material.metalness,
        side: THREE.DoubleSide,
      });
    }

    const { root, skinnedMesh, threeBones } = buildThreeRiggedSceneAndClip({
      objectName: targetObj.name,
      meshData: evaluatedMesh,
      material: mat,
      bones: skeletonBones,
      clip,
    });

    const boneById = new Map<string, THREE.Bone>();
    skeletonBones.forEach((b, idx) => {
      if (threeBones[idx]) boneById.set(b.id, threeBones[idx]);
    });

    const helper = new THREE.SkeletonHelper(skinnedMesh);
    helper.visible = showBones;

    scene.add(root);
    scene.add(helper);
    riggedRef.current = { root, skinnedMesh, boneById, helper };
  }, [targetObj?.id, targetObj?.material.color, targetObj?.material.shaderId, evaluatedMesh, skeletonBones, clip?.morphMode, shaders]);

  // Apply playhead pose (Transform + Bone Rotations + Morph Target + Shader Uniforms)
  useEffect(() => {
    const rig = riggedRef.current;
    if (!rig || !clip) return;
    rig.helper.visible = showBones;

    const tr = sampleTransformTrack(clip.transformKeys, playhead);
    if (tr) {
      rig.skinnedMesh.position.set(tr.position.x, tr.position.y, tr.position.z);
      rig.skinnedMesh.rotation.set(
        THREE.MathUtils.degToRad(tr.rotation.x),
        THREE.MathUtils.degToRad(tr.rotation.y),
        THREE.MathUtils.degToRad(tr.rotation.z)
      );
      rig.skinnedMesh.scale.set(tr.scale.x, tr.scale.y, tr.scale.z);
    } else if (targetObj) {
      rig.skinnedMesh.position.set(targetObj.position.x, targetObj.position.y, targetObj.position.z);
      rig.skinnedMesh.scale.set(targetObj.scale.x, targetObj.scale.y, targetObj.scale.z);
    }

    const boneRots = sampleBoneRotations(skeletonBones, clip.boneKeys, playhead);
    for (const [bId, rot] of boneRots.entries()) {
      const tb = rig.boneById.get(bId);
      if (tb) {
        tb.rotation.set(
          THREE.MathUtils.degToRad(rot.x),
          THREE.MathUtils.degToRad(rot.y),
          THREE.MathUtils.degToRad(rot.z)
        );
      }
    }

    if (rig.skinnedMesh.morphTargetInfluences && rig.skinnedMesh.morphTargetInfluences.length > 0) {
      rig.skinnedMesh.morphTargetInfluences[0] = sampleMorphWeight(clip.morphKeys, playhead);
    }

    if (targetShader && rig.skinnedMesh.material instanceof THREE.ShaderMaterial) {
      const u = sampleShaderUniforms(clip.shaderKeys, targetShader.id, playhead);
      if (u) {
        if (rig.skinnedMesh.material.uniforms.uSpeed) rig.skinnedMesh.material.uniforms.uSpeed.value = u.speed;
        if (rig.skinnedMesh.material.uniforms.uIntensity) rig.skinnedMesh.material.uniforms.uIntensity.value = u.intensity;
        if (rig.skinnedMesh.material.uniforms.uColorA) rig.skinnedMesh.material.uniforms.uColorA.value.set(u.colorA);
        if (rig.skinnedMesh.material.uniforms.uColorB) rig.skinnedMesh.material.uniforms.uColorB.value.set(u.colorB);
      }
    }
  }, [playhead, clip, skeletonBones, showBones, targetObj, targetShader]);

  if (!clip) return null;

  const currentTransform = sampleTransformTrack(clip.transformKeys, playhead) ?? {
    position: targetObj?.position ?? { x: 0, y: 0.75, z: 0 },
    rotation: targetObj?.rotation ?? { x: 0, y: 0, z: 0 },
    scale: targetObj?.scale ?? { x: 1, y: 1, z: 1 },
  };
  const currentMorph = sampleMorphWeight(clip.morphKeys, playhead);
  const currentBoneRot =
    (selectedBone ? sampleBoneRotations(skeletonBones, clip.boneKeys, playhead).get(selectedBone.id) : null) ??
    { x: 0, y: 0, z: 0 };

  const upsertTransformKey = (patch?: Partial<typeof currentTransform>) => {
    const t = Number(playhead.toFixed(2));
    const nextVal = {
      position: patch?.position ?? currentTransform.position,
      rotation: patch?.rotation ?? currentTransform.rotation,
      scale: patch?.scale ?? currentTransform.scale,
    };
    const filtered = clip.transformKeys.filter((k) => Math.abs(k.time - t) > 0.03);
    updateAnimationClip(clip.id, {
      transformKeys: [
        ...filtered,
        { id: `tk_${Date.now().toString(36)}`, time: t, easing: 'easeInOut', ...nextVal },
      ],
    });
    setStatusMessage(`Keyed Transform at ${t.toFixed(2)}s`);
  };

  const upsertBoneKey = (rot?: { x: number; y: number; z: number }) => {
    if (!selectedBone) return;
    const t = Number(playhead.toFixed(2));
    const nextRot = rot ?? currentBoneRot;
    const filtered = clip.boneKeys.filter(
      (k) => !(k.boneId === selectedBone.id && Math.abs(k.time - t) <= 0.03)
    );
    updateAnimationClip(clip.id, {
      boneKeys: [
        ...filtered,
        {
          id: `bk_${Date.now().toString(36)}`,
          boneId: selectedBone.id,
          time: t,
          easing: 'easeInOut',
          rotation: nextRot,
        },
      ],
    });
    updateSkeletonBone(selectedBone.id, { rotation: nextRot });
  };

  const upsertMorphKey = (weight?: number) => {
    const t = Number(playhead.toFixed(2));
    const w = weight ?? currentMorph;
    const filtered = clip.morphKeys.filter((k) => Math.abs(k.time - t) > 0.03);
    updateAnimationClip(clip.id, {
      morphKeys: [
        ...filtered,
        { id: `mk_${Date.now().toString(36)}`, time: t, easing: 'easeInOut', weight: w },
      ],
    });
  };

  const upsertShaderKey = () => {
    if (!targetShader) return;
    const t = Number(playhead.toFixed(2));
    const filtered = clip.shaderKeys.filter(
      (k) => !(k.shaderId === targetShader.id && Math.abs(k.time - t) <= 0.03)
    );
    updateAnimationClip(clip.id, {
      shaderKeys: [
        ...filtered,
        {
          id: `sk_${Date.now().toString(36)}`,
          shaderId: targetShader.id,
          time: t,
          easing: 'easeInOut',
          speed: targetShader.uniforms.speed,
          intensity: targetShader.uniforms.intensity,
          colorA: targetShader.uniforms.colorA,
          colorB: targetShader.uniforms.colorB,
        },
      ],
    });
    setStatusMessage(`Keyed Shader "${targetShader.name}" uniforms at ${t.toFixed(2)}s`);
  };

  const handleExportAnimatedGlb = async () => {
    if (!targetObj) return;
    try {
      const saved = await exportAnimatedGLB(
        projectName,
        targetObj,
        objects,
        textures,
        skeletonBones,
        clip,
        saveDirectory,
        directSaveToFolder
      );
      setStatusMessage(`Exported Animated glTF Clip → ${saved}`);
    } catch (err) {
      setStatusMessage(`Animated GLB export failed: ${String(err)}`);
    }
  };

  const leftContent = (
    <>
      <div>
        <div className="section-title">Animation Clips</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {animationClips.map((c) => (
            <div
              key={c.id}
              className={`list-item ${c.id === clip.id ? 'selected' : ''}`}
              onClick={() => {
                selectAnimationClip(c.id);
                setPlayhead(0);
              }}
            >
              <span>{c.name}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{c.duration}s</span>
                {animationClips.length > 1 && (
                  <button
                    className="btn sm danger"
                    style={{ padding: '1px 4px' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeAnimationClip(c.id);
                    }}
                  >
                    <Trash2 size={10} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">Clip Settings</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <input
            type="text"
            value={clip.name}
            onChange={(e) => updateAnimationClip(clip.id, { name: e.target.value })}
          />
          <div className="field-row">
            <label>Target Mesh</label>
            <select
              style={{ width: 132 }}
              value={targetObj?.id ?? ''}
              onChange={(e) => updateAnimationClip(clip.id, { targetObjectId: e.target.value })}
            >
              {objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field-row">
            <label>Duration (s)</label>
            <input
              type="number"
              min={0.5}
              max={30}
              step={0.5}
              style={{ width: 82 }}
              value={clip.duration}
              onChange={(e) =>
                updateAnimationClip(clip.id, { duration: Math.max(0.5, Number(e.target.value)) })
              }
            />
          </div>
          <div className="field-row">
            <label>Loop Playback</label>
            <input
              type="checkbox"
              checked={clip.loop}
              onChange={(e) => updateAnimationClip(clip.id, { loop: e.target.checked })}
            />
          </div>
        </div>
      </div>

      <div className="divider" />

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span className="section-title" style={{ margin: 0 }}>
            Skeleton ({skeletonBones.length} Bones)
          </span>
          <button
            className="btn sm"
            onClick={() => addSkeletonBone(selectedBone?.id ?? null)}
            title="Add Child Bone"
          >
            <Plus size={11} /> Bone
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, marginBottom: 7 }}>
          <button className="btn sm" onClick={() => setSkeletonBones(createBonePreset('humanoid'))}>
            Humanoid
          </button>
          <button className="btn sm" onClick={() => setSkeletonBones(createBonePreset('arm'))}>
            Arm
          </button>
          <button className="btn sm" onClick={() => setSkeletonBones(createBonePreset('tentacle'))}>
            3-Bone
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {skeletonBones.map((b) => (
            <div
              key={b.id}
              className={`list-item ${selectedBone?.id === b.id ? 'selected' : ''}`}
              onClick={() => setSelectedBoneId(b.id)}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Bone size={11} style={{ color: 'var(--accent-warn)' }} />
                {b.name}
              </span>
              {skeletonBones.length > 1 && (
                <button
                  className="btn sm danger"
                  style={{ padding: '1px 4px' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSkeletonBone(b.id);
                  }}
                >
                  <Trash2 size={10} />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="divider" />

      <button className="btn primary" onClick={handleExportAnimatedGlb}>
        <Download size={14} /> Export glTF Animation (.GLB)
      </button>
    </>
  );

  const centerContent = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* 3D Animated Viewport */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <div ref={mountRef} className="viewport-wrap" />
        <div className="viewport-toolbar" style={{ left: 10, right: 'auto' }}>
          <div className="toolbar-group">
            <button
              className={`btn sm ${playing ? 'danger' : 'primary'}`}
              onClick={(e) => {
                e.currentTarget.blur();
                handleTogglePlay();
              }}
              title="Play / Pause Animation (Space)"
            >
              {playing ? <Pause size={12} /> : <Play size={12} />}
              {playing ? t('pause') : t('play')}
            </button>
            <button
              className="btn sm"
              onClick={(e) => {
                e.currentTarget.blur();
                handleResetPlayhead();
              }}
              title="Reset Playhead to 0.00s"
            >
              <RotateCcw size={12} />
            </button>
            <button
              className={`btn sm ${showBones ? 'active' : ''}`}
              onClick={(e) => {
                e.currentTarget.blur();
                setShowBones((v) => !v);
              }}
              title="Toggle 3D Skeleton Visualization"
            >
              <Bone size={12} /> {t('skeleton')}
            </button>
            <span className="badge-pill">
              {playhead.toFixed(2)}s / {clip.duration.toFixed(2)}s ({clip.fps} FPS)
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Keyframe Timeline */}
      <div className="anim-timeline">
        <div className="anim-timeline-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Film size={13} style={{ color: 'var(--accent)' }} />
            <strong style={{ fontSize: 12 }}>Keyframe Timeline — {clip.name}</strong>
          </div>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={() => upsertTransformKey()}>
              <KeyRound size={11} /> + Transform
            </button>
            <button className="btn sm" onClick={() => upsertBoneKey()}>
              <KeyRound size={11} /> + Bone
            </button>
            <button className="btn sm" onClick={() => upsertMorphKey()}>
              <KeyRound size={11} /> + Morph
            </button>
            <button className="btn sm" disabled={!targetShader} onClick={upsertShaderKey}>
              <Sparkles size={11} /> + Shader
            </button>
          </div>
        </div>

        {/* Playhead Scrubber */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px', borderBottom: '1px solid var(--border)' }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', width: 88 }}>Playhead</span>
          <input
            type="range"
            style={{ flex: 1 }}
            min={0}
            max={clip.duration}
            step={0.02}
            value={playhead}
            onChange={(e) => {
              setPlaying(false);
              setPlayhead(Number(e.target.value));
            }}
          />
        </div>

        {/* Track Lanes */}
        {[
          { label: 'Transform', color: '#4f8cff', times: clip.transformKeys.map((k) => ({ id: k.id, time: k.time })) },
          { label: 'Bones (Rig)', color: '#f5b942', times: clip.boneKeys.map((k) => ({ id: k.id, time: k.time })) },
          { label: 'Morph Target', color: '#3ddc97', times: clip.morphKeys.map((k) => ({ id: k.id, time: k.time })) },
          { label: 'Shader Uniforms', color: '#c084fc', times: clip.shaderKeys.map((k) => ({ id: k.id, time: k.time })) },
        ].map((track) => (
          <div key={track.label} className="anim-track-row">
            <span className="anim-track-label">{track.label}</span>
            <div className="anim-track-lane">
              <div
                className="anim-playhead-line"
                style={{ left: `${Math.min(100, (playhead / Math.max(0.1, clip.duration)) * 100)}%` }}
              />
              {track.times.map((k) => (
                <button
                  key={k.id}
                  className="anim-key-diamond"
                  style={{
                    left: `${Math.min(100, (k.time / Math.max(0.1, clip.duration)) * 100)}%`,
                    background: track.color,
                  }}
                  title={`${track.label} keyframe @ ${k.time.toFixed(2)}s`}
                  onClick={() => {
                    setPlaying(false);
                    setPlayhead(k.time);
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const rightContent = (
    <>
      <div>
        <div className="section-title">Transform @ {playhead.toFixed(2)}s</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="field-row">
            <label>Pos Y ({currentTransform.position.y.toFixed(2)})</label>
            <input
              type="range"
              min={-2}
              max={4}
              step={0.05}
              value={currentTransform.position.y}
              onChange={(e) =>
                upsertTransformKey({
                  position: { ...currentTransform.position, y: Number(e.target.value) },
                })
              }
            />
          </div>
          <div className="field-row">
            <label>Rot Y ({Math.round(currentTransform.rotation.y)}°)</label>
            <input
              type="range"
              min={0}
              max={360}
              step={5}
              value={currentTransform.rotation.y}
              onChange={(e) =>
                upsertTransformKey({
                  rotation: { ...currentTransform.rotation, y: Number(e.target.value) },
                })
              }
            />
          </div>
          <div className="field-row">
            <label>Scale ({currentTransform.scale.x.toFixed(2)})</label>
            <input
              type="range"
              min={0.3}
              max={3}
              step={0.05}
              value={currentTransform.scale.x}
              onChange={(e) => {
                const s = Number(e.target.value);
                upsertTransformKey({ scale: { x: s, y: s, z: s } });
              }}
            />
          </div>
        </div>
      </div>

      <div className="divider" />

      {selectedBone && (
        <div>
          <div className="section-title">Bone Pose — {selectedBone.name}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input
              type="text"
              value={selectedBone.name}
              onChange={(e) => updateSkeletonBone(selectedBone.id, { name: e.target.value })}
            />
            {(['x', 'y', 'z'] as const).map((axis) => (
              <div key={axis} className="field-row">
                <label>
                  Rot {axis.toUpperCase()} ({Math.round(currentBoneRot[axis])}°)
                </label>
                <input
                  type="range"
                  min={-90}
                  max={90}
                  step={2}
                  value={currentBoneRot[axis]}
                  onChange={(e) =>
                    upsertBoneKey({ ...currentBoneRot, [axis]: Number(e.target.value) })
                  }
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="divider" />

      <div>
        <div className="section-title">Morph Target (Blendshape)</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div className="field-row">
            <label>Morph Mode</label>
            <select
              style={{ width: 132 }}
              value={clip.morphMode}
              onChange={(e) => updateAnimationClip(clip.id, { morphMode: e.target.value as MorphMode })}
            >
              <option value="none">None</option>
              <option value="squash">Squash & Stretch</option>
              <option value="inflate">Inflate</option>
              <option value="twist">Twist</option>
              <option value="wave">Wave Deform</option>
            </select>
          </div>
          {clip.morphMode !== 'none' && (
            <div className="field-row">
              <label>Weight ({currentMorph.toFixed(2)})</label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={currentMorph}
                onChange={(e) => upsertMorphKey(Number(e.target.value))}
              />
            </div>
          )}
        </div>
      </div>

      <div className="divider" />

      <div>
        <div className="section-title">Shader Uniform Keyframes</div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6 }}>
          {targetShader
            ? `Active shader: ${targetShader.name} (${clip.shaderKeys.length} key(s))`
            : 'Assign a shader to animate uSpeed, uIntensity & colors.'}
        </div>
        <button className="btn sm" disabled={!targetShader} onClick={upsertShaderKey}>
          <Sparkles size={12} /> Key Current Shader Uniforms
        </button>
      </div>
    </>
  );

  return (
    <ResizableLayout
      leftTitle={t('rigAndClips')}
      leftHeaderExtra={
        <button className="btn sm primary" onClick={() => addAnimationClip()}>
          <Plus size={12} /> Clip
        </button>
      }
      leftContent={leftContent}
      centerContent={centerContent}
      rightTitle={t('poseAndMorph')}
      rightContent={rightContent}
    />
  );
};

