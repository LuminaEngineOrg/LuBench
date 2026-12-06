import React from 'react';
import * as THREE from 'three';
import { Link2, RotateCcw } from 'lucide-react';
import {
  useStudioStore,
  type JointType,
  type SceneObject,
} from '../../store/useStudioStore';
import { DEFAULT_JOINT } from '../../utils/rigEvaluator';
import { buildGeometryForObject } from '../../utils/exporters';

interface Props {
  object: SceneObject;
}

const JOINT_OPTIONS: { value: JointType; label: string }[] = [
  { value: 'none', label: 'None (Independent)' },
  { value: 'weld', label: 'Weld / Fixed (Сварка)' },
  { value: 'hinge', label: 'Hinge / Pivot (Петля)' },
  { value: 'wheel', label: 'Wheel (Axle + Steer)' },
  { value: 'lever', label: 'Lever (Рычаг)' },
  { value: 'slider', label: 'Slider (Рельса)' },
  { value: 'spring', label: 'Spring (Пружина)' },
];

export const JointRigPanel: React.FC<Props> = ({ object }) => {
  const { objects, updateObjectJoint, setStatusMessage } = useStudioStore();
  const j = object.joint ?? DEFAULT_JOINT;
  const otherObjects = objects.filter((o) => o.id !== object.id);

  const computeMeshAnchor = (mode: 'center' | 'front' | 'rear' | 'top') => {
    const geo = buildGeometryForObject(object, objects);
    geo.computeBoundingBox();
    const box = geo.boundingBox ?? new THREE.Box3();
    const pt = new THREE.Vector3();
    box.getCenter(pt);
    if (mode === 'front') pt.z = box.max.z;
    if (mode === 'rear') pt.z = box.min.z;
    if (mode === 'top') pt.y = box.max.y;
    geo.dispose();

    // Transform local box point to world position
    const worldPt = pt
      .multiply(new THREE.Vector3(object.scale.x, object.scale.y, object.scale.z))
      .applyEuler(
        new THREE.Euler(
          THREE.MathUtils.degToRad(object.rotation.x),
          THREE.MathUtils.degToRad(object.rotation.y),
          THREE.MathUtils.degToRad(object.rotation.z)
        )
      )
      .add(new THREE.Vector3(object.position.x, object.position.y, object.position.z));

    updateObjectJoint(object.id, {
      anchor: {
        x: Number(worldPt.x.toFixed(3)),
        y: Number(worldPt.y.toFixed(3)),
        z: Number(worldPt.z.toFixed(3)),
      },
    });
    setStatusMessage(`Snapped joint anchor to ${mode} of "${object.name}"`);
  };

  return (
    <div className="card" style={{ padding: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="section-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 5 }}>
          <Link2 size={12} /> Mechanics & Joints
        </span>
        {j.type !== 'none' && (
          <button
            className="btn icon-only"
            title="Reset joint value to 0"
            onClick={() => updateObjectJoint(object.id, { currentValue: 0, steerAngle: 0 })}
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>

      <div className="field-row">
        <label>Joint Type</label>
        <select
          style={{ width: 155 }}
          value={j.type}
          onChange={(e) => {
            const nextType = e.target.value as JointType;
            const patch: Partial<typeof j> = { type: nextType, currentValue: 0 };
            if (nextType === 'wheel') {
              patch.axis = { x: 1, y: 0, z: 0 };
              patch.steerAxis = { x: 0, y: 1, z: 0 };
              patch.minLimit = -35;
              patch.maxLimit = 35;
              patch.spinSpeed = 240;
            } else if (nextType === 'hinge') {
              patch.minLimit = 0;
              patch.maxLimit = 65;
            } else if (nextType === 'lever') {
              patch.minLimit = -30;
              patch.maxLimit = 30;
            } else if (nextType === 'slider' || nextType === 'spring') {
              patch.minLimit = -0.3;
              patch.maxLimit = 0.3;
            }
            updateObjectJoint(object.id, patch);
          }}
        >
          {JOINT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {j.type !== 'none' && (
        <>
          <div className="field-row">
            <label>Attached Parent</label>
            <select
              style={{ width: 155 }}
              value={j.parentId ?? ''}
              onChange={(e) => updateObjectJoint(object.id, { parentId: e.target.value || null })}
            >
              <option value="">World (Root)</option>
              {otherObjects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>

          {j.type !== 'weld' && (
            <>
              <div>
                <div className="field-row" style={{ marginBottom: 4 }}>
                  <span className="section-title" style={{ margin: 0 }}>
                    Pivot Anchor (X/Y/Z)
                  </span>
                  <div style={{ display: 'flex', gap: 3 }}>
                    <button className="btn sm" onClick={() => computeMeshAnchor('center')}>
                      Ctr
                    </button>
                    <button className="btn sm" onClick={() => computeMeshAnchor('front')}>
                      +Z
                    </button>
                    <button className="btn sm" onClick={() => computeMeshAnchor('rear')}>
                      -Z
                    </button>
                  </div>
                </div>
                <div className="vec3-grid">
                  {(['x', 'y', 'z'] as const).map((ax) => (
                    <input
                      key={ax}
                      type="number"
                      step={0.05}
                      value={j.anchor[ax]}
                      onChange={(e) =>
                        updateObjectJoint(object.id, {
                          anchor: { ...j.anchor, [ax]: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="field-row" style={{ marginBottom: 4 }}>
                  <span className="section-title" style={{ margin: 0 }}>
                    Axis (X/Y/Z)
                  </span>
                  <div style={{ display: 'flex', gap: 3 }}>
                    <button
                      className="btn sm"
                      onClick={() => updateObjectJoint(object.id, { axis: { x: 1, y: 0, z: 0 } })}
                    >
                      X
                    </button>
                    <button
                      className="btn sm"
                      onClick={() => updateObjectJoint(object.id, { axis: { x: 0, y: 1, z: 0 } })}
                    >
                      Y
                    </button>
                    <button
                      className="btn sm"
                      onClick={() => updateObjectJoint(object.id, { axis: { x: 0, y: 0, z: 1 } })}
                    >
                      Z
                    </button>
                  </div>
                </div>
                <div className="vec3-grid">
                  {(['x', 'y', 'z'] as const).map((ax) => (
                    <input
                      key={ax}
                      type="number"
                      step={0.1}
                      value={j.axis[ax]}
                      onChange={(e) =>
                        updateObjectJoint(object.id, {
                          axis: { ...j.axis, [ax]: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="field-row">
                <label>Limits (Min / Max)</label>
                <div style={{ display: 'flex', gap: 5, width: 145 }}>
                  <input
                    type="number"
                    step={j.type === 'slider' || j.type === 'spring' ? 0.05 : 5}
                    value={j.minLimit}
                    onChange={(e) =>
                      updateObjectJoint(object.id, { minLimit: Number(e.target.value) || 0 })
                    }
                  />
                  <input
                    type="number"
                    step={j.type === 'slider' || j.type === 'spring' ? 0.05 : 5}
                    value={j.maxLimit}
                    onChange={(e) =>
                      updateObjectJoint(object.id, { maxLimit: Number(e.target.value) || 0 })
                    }
                  />
                </div>
              </div>

              {j.type === 'wheel' ? (
                <>
                  <div className="field-row">
                    <label>Steer ({j.steerAngle.toFixed(0)}°)</label>
                    <input
                      type="range"
                      min={j.minLimit}
                      max={j.maxLimit}
                      step={1}
                      value={j.steerAngle}
                      onChange={(e) =>
                        updateObjectJoint(object.id, { steerAngle: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field-row">
                    <label>Spin Speed ({j.spinSpeed}°/s)</label>
                    <input
                      type="range"
                      min={-720}
                      max={720}
                      step={15}
                      value={j.spinSpeed}
                      onChange={(e) =>
                        updateObjectJoint(object.id, { spinSpeed: Number(e.target.value) })
                      }
                    />
                  </div>
                </>
              ) : (
                <div className="field-row">
                  <label>
                    Test ({j.currentValue.toFixed(j.type === 'slider' || j.type === 'spring' ? 2 : 0)}
                    {j.type === 'slider' || j.type === 'spring' ? 'm' : '°'})
                  </label>
                  <input
                    type="range"
                    min={Math.min(j.minLimit, j.maxLimit)}
                    max={Math.max(j.minLimit, j.maxLimit)}
                    step={j.type === 'slider' || j.type === 'spring' ? 0.01 : 1}
                    value={j.currentValue}
                    onChange={(e) =>
                      updateObjectJoint(object.id, { currentValue: Number(e.target.value) })
                    }
                  />
                </div>
              )}

              <div className="field-row">
                <label>Driven By</label>
                <select
                  style={{ width: 155 }}
                  value={j.linkedSourceId ?? ''}
                  onChange={(e) =>
                    updateObjectJoint(object.id, { linkedSourceId: e.target.value || null })
                  }
                >
                  <option value="">Manual</option>
                  {otherObjects
                    .filter((o) => o.joint && o.joint.type !== 'none' && o.joint.type !== 'weld')
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.joint.type})
                      </option>
                    ))}
                </select>
              </div>

              {j.linkedSourceId && (
                <div className="field-row">
                  <label>Link Ratio ({j.linkRatio.toFixed(2)})</label>
                  <input
                    type="number"
                    style={{ width: 95 }}
                    step={0.05}
                    value={j.linkRatio}
                    onChange={(e) =>
                      updateObjectJoint(object.id, { linkRatio: Number(e.target.value) || 0 })
                    }
                  />
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
