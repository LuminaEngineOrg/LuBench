import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, Plus, Trash2, Wrench } from 'lucide-react';
import { useStudioStore, type SceneObject } from '../../store/useStudioStore';
import type { ModifierType } from '../../utils/modifiers';
import type { BooleanOperation } from '../../utils/csg';

interface Props {
  object: SceneObject;
}

const MODIFIER_OPTIONS: { value: ModifierType; label: string }[] = [
  { value: 'mirror', label: 'Mirror (X/Y/Z)' },
  { value: 'array', label: 'Array' },
  { value: 'subsurf', label: 'Subdivision Surface' },
  { value: 'boolean', label: 'Boolean (CSG)' },
  { value: 'decimate', label: 'Decimate (Optimize)' },
];

export const ModifierStackPanel: React.FC<Props> = ({ object }) => {
  const {
    objects,
    addModifier,
    updateModifier,
    removeModifier,
    moveModifier,
    applyModifier,
  } = useStudioStore();

  const [newModType, setNewModType] = useState<ModifierType>('mirror');
  const otherObjects = objects.filter((o) => o.id !== object.id);

  return (
    <div className="card" style={{ padding: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="section-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 5 }}>
          <Wrench size={12} /> Modifiers ({object.modifiers.length})
        </span>
      </div>

      <div style={{ display: 'flex', gap: 5 }}>
        <select
          value={newModType}
          onChange={(e) => setNewModType(e.target.value as ModifierType)}
          style={{ flex: 1 }}
        >
          {MODIFIER_OPTIONS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <button className="btn sm primary" onClick={() => addModifier(object.id, newModType)}>
          <Plus size={12} /> Add
        </button>
      </div>

      {object.modifiers.length === 0 ? (
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Non-destructive stack: Mirror, Array, Subsurf, Boolean CSG, Decimate.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {object.modifiers.map((mod, idx) => (
            <div key={mod.id} className="stat-card" style={{ gap: 7 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 11.5, textTransform: 'uppercase' }}>{mod.type}</strong>
                <div style={{ display: 'flex', gap: 3 }}>
                  <button
                    className="btn icon-only"
                    title={mod.enabled ? 'Disable' : 'Enable'}
                    onClick={() => updateModifier(object.id, mod.id, { enabled: !mod.enabled })}
                  >
                    {mod.enabled ? <Eye size={11} /> : <EyeOff size={11} />}
                  </button>
                  <button
                    className="btn icon-only"
                    title="Move Up"
                    disabled={idx === 0}
                    onClick={() => moveModifier(object.id, mod.id, -1)}
                  >
                    <ArrowUp size={11} />
                  </button>
                  <button
                    className="btn icon-only"
                    title="Move Down"
                    disabled={idx === object.modifiers.length - 1}
                    onClick={() => moveModifier(object.id, mod.id, 1)}
                  >
                    <ArrowDown size={11} />
                  </button>
                  <button
                    className="btn icon-only"
                    title="Apply (Bake into Mesh)"
                    onClick={() => applyModifier(object.id, mod.id)}
                  >
                    <Check size={11} />
                  </button>
                  <button
                    className="btn icon-only danger"
                    title="Delete Modifier"
                    onClick={() => removeModifier(object.id, mod.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>

              {mod.type === 'mirror' && (
                <>
                  <div className="field-row">
                    <label>Axis</label>
                    <select
                      style={{ width: 90 }}
                      value={mod.axis}
                      onChange={(e) => updateModifier(object.id, mod.id, { axis: e.target.value })}
                    >
                      <option value="x">X</option>
                      <option value="y">Y</option>
                      <option value="z">Z</option>
                    </select>
                  </div>
                  <div className="field-row">
                    <label>Pivot ({mod.offset.toFixed(2)})</label>
                    <input
                      type="range"
                      min={-2}
                      max={2}
                      step={0.05}
                      value={mod.offset}
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, { offset: Number(e.target.value) })
                      }
                    />
                  </div>
                </>
              )}

              {mod.type === 'array' && (
                <>
                  <div className="field-row">
                    <label>Count ({mod.count})</label>
                    <input
                      type="range"
                      min={1}
                      max={16}
                      step={1}
                      value={mod.count}
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, { count: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="vec3-grid">
                    <input
                      type="number"
                      step={0.25}
                      value={mod.offsetX}
                      title="Offset X"
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, { offsetX: Number(e.target.value) || 0 })
                      }
                    />
                    <input
                      type="number"
                      step={0.25}
                      value={mod.offsetY}
                      title="Offset Y"
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, { offsetY: Number(e.target.value) || 0 })
                      }
                    />
                    <input
                      type="number"
                      step={0.25}
                      value={mod.offsetZ}
                      title="Offset Z"
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, { offsetZ: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field-row">
                    <label>Rot Y ({mod.rotateY}°)</label>
                    <input
                      type="range"
                      min={0}
                      max={180}
                      step={5}
                      value={mod.rotateY}
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, { rotateY: Number(e.target.value) })
                      }
                    />
                  </div>
                </>
              )}

              {mod.type === 'subsurf' && (
                <>
                  <div className="field-row">
                    <label>Levels ({mod.levels})</label>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={1}
                      value={mod.levels}
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, { levels: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field-row">
                    <label>Smooth ({Math.round(mod.smoothFactor * 100)}%)</label>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={mod.smoothFactor}
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, { smoothFactor: Number(e.target.value) })
                      }
                    />
                  </div>
                </>
              )}

              {mod.type === 'decimate' && (
                <div className="field-row">
                  <label>Strength ({mod.cellSize.toFixed(2)})</label>
                  <input
                    type="range"
                    min={0.05}
                    max={0.8}
                    step={0.03}
                    value={mod.cellSize}
                    onChange={(e) =>
                      updateModifier(object.id, mod.id, { cellSize: Number(e.target.value) })
                    }
                  />
                </div>
              )}

              {mod.type === 'boolean' && (
                <>
                  <div className="field-row">
                    <label>Operation</label>
                    <select
                      style={{ width: 120 }}
                      value={mod.operation}
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, {
                          operation: e.target.value as BooleanOperation,
                        })
                      }
                    >
                      <option value="subtract">Subtract (Cut)</option>
                      <option value="union">Union (Join)</option>
                      <option value="intersect">Intersect</option>
                    </select>
                  </div>
                  <div className="field-row">
                    <label>Target</label>
                    <select
                      style={{ width: 120 }}
                      value={mod.targetObjectId}
                      onChange={(e) =>
                        updateModifier(object.id, mod.id, { targetObjectId: e.target.value })
                      }
                    >
                      <option value="">Select Object</option>
                      {otherObjects.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

