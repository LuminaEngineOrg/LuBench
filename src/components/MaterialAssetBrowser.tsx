import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  GripVertical,
  Layers,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import {
  BUILTIN_MATERIAL_LIBRARY,
  MATERIAL_DRAG_MIME,
  renderLibraryThumbnail,
  type MaterialLibraryItem,
} from '../utils/materialLibrary';

interface MaterialAssetBrowserProps {
  compact?: boolean;
  onClose?: () => void;
  onOpenShaderInEditor?: (item: MaterialLibraryItem) => void;
}

type FilterKind = 'all' | 'pbr' | 'shader' | 'custom';

const MaterialCard: React.FC<{
  item: MaterialLibraryItem;
  compact?: boolean;
  onApply: () => void;
  onOpenEditor?: () => void;
  onDelete?: () => void;
}> = React.memo(({ item, compact, onApply, onOpenEditor, onDelete }) => {
  const thumb = useMemo(() => renderLibraryThumbnail(item), [item]);

  return (
    <div
      className={`mat-card ${compact ? 'compact' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(MATERIAL_DRAG_MIME, JSON.stringify(item));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onDoubleClick={onApply}
      title={`${item.name} — ${item.description}\nDrag onto any 3D object or double-click to apply`}
    >
      <div className="mat-card-thumb-wrap">
        {thumb ? (
          <img src={thumb} alt={item.name} className="mat-card-thumb" draggable={false} />
        ) : (
          <div
            className="mat-card-thumb"
            style={{ background: item.pbr?.color ?? item.shader?.uniforms.colorB ?? '#4f8cff' }}
          />
        )}
        <span className={`mat-kind-badge ${item.kind}`}>
          {item.kind === 'shader' ? (item.shader?.graph ? 'GRAPH' : 'GLSL') : 'PBR'}
        </span>
        <span className="mat-drag-grip" title="Drag onto a 3D mesh">
          <GripVertical size={12} />
        </span>
      </div>

      <div className="mat-card-info">
        <div className="mat-card-title">{item.name}</div>
        {!compact && <div className="mat-card-desc">{item.description}</div>}
        <div className="mat-card-tags">
          {item.tags.slice(0, compact ? 2 : 3).map((t) => (
            <span key={t} className="mat-tag">
              #{t}
            </span>
          ))}
        </div>
      </div>

      <div className="mat-card-actions">
        <button className="btn sm primary" onClick={onApply} style={{ flex: 1 }}>
          <Wand2 size={11} /> Apply
        </button>
        {onOpenEditor && item.kind === 'shader' && (
          <button
            className="btn sm"
            onClick={onOpenEditor}
            title="Import & edit this shader in Shader Lab"
          >
            <Sparkles size={11} />
          </button>
        )}
        {onDelete && !item.builtin && (
          <button
            className="btn sm danger"
            onClick={onDelete}
            title="Remove from custom library"
          >
            <Trash2 size={11} />
          </button>
        )}
      </div>
    </div>
  );
});

export const MaterialAssetBrowser: React.FC<MaterialAssetBrowserProps> = ({
  compact = false,
  onClose,
  onOpenShaderInEditor,
}) => {
  const {
    objects,
    selectedObjectId,
    shaders,
    activeShaderId,
    customMaterialLibrary,
    applyLibraryItemToObject,
    saveObjectMaterialToLibrary,
    saveShaderToLibrary,
    removeCustomLibraryItem,
    setStatusMessage,
  } = useStudioStore();

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<FilterKind>('all');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [savePopoverOpen, setSavePopoverOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveTags, setSaveTags] = useState('custom, pbr');
  const [saveSource, setSaveSource] = useState<'object' | 'shader'>('object');

  const allItems = useMemo<MaterialLibraryItem[]>(
    () => [...customMaterialLibrary, ...BUILTIN_MATERIAL_LIBRARY],
    [customMaterialLibrary]
  );

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allItems) {
      for (const t of item.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, compact ? 10 : 16)
      .map(([tag]) => tag);
  }, [allItems, compact]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (kindFilter === 'pbr' && item.kind !== 'pbr') return false;
      if (kindFilter === 'shader' && item.kind !== 'shader') return false;
      if (kindFilter === 'custom' && item.builtin) return false;
      if (activeTag && !item.tags.includes(activeTag)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [allItems, kindFilter, activeTag, search]);

  const selectedObj = objects.find((o) => o.id === selectedObjectId) ?? null;
  const activeShader = shaders.find((s) => s.id === activeShaderId) ?? shaders[0] ?? null;

  const openSaveDialog = (source: 'object' | 'shader') => {
    setSaveSource(source);
    if (source === 'object' && selectedObj) {
      setSaveName(`${selectedObj.name} Mat`);
      setSaveTags(selectedObj.material.shaderId ? 'custom, shader' : 'custom, pbr');
    } else if (activeShader) {
      setSaveName(activeShader.name);
      setSaveTags(activeShader.graph ? 'custom, shader, graph' : 'custom, glsl');
    }
    setSavePopoverOpen(true);
  };

  const confirmSave = () => {
    const tagsArr = saveTags
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (saveSource === 'object') {
      if (!selectedObj) {
        setStatusMessage('Select a 3D object to save its material');
        return;
      }
      saveObjectMaterialToLibrary(selectedObj.id, saveName, tagsArr);
    } else {
      if (!activeShader) return;
      saveShaderToLibrary(activeShader.id, saveName, tagsArr);
    }
    setSavePopoverOpen(false);
  };

  return (
    <div className={`mat-browser ${compact ? 'compact' : ''}`}>
      {/* Header / Search / Kind Filters */}
      <div className="mat-browser-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
            <Layers size={14} style={{ color: 'var(--accent)' }} />
            Material & Shader Browser
          </strong>
          <div style={{ display: 'flex', gap: 3 }}>
            {(['all', 'pbr', 'shader', 'custom'] as FilterKind[]).map((k) => (
              <button
                key={k}
                className={`btn sm ${kindFilter === k ? 'active' : ''}`}
                onClick={() => setKindFilter(k)}
              >
                {k === 'all'
                  ? `All (${allItems.length})`
                  : k === 'pbr'
                    ? 'PBR'
                    : k === 'shader'
                      ? 'Shaders'
                      : `Saved (${customMaterialLibrary.length})`}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div className="mat-search-box">
            <Search size={12} style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Search materials, shaders, tags..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                className="mat-search-clear"
                onClick={() => setSearch('')}
                title="Clear search"
              >
                <X size={11} />
              </button>
            )}
          </div>

          <button
            className="btn sm"
            onClick={() => openSaveDialog(compact ? 'object' : 'shader')}
            title="Save current material or shader to local library"
          >
            <BookmarkPlus size={12} /> Save Current
          </button>

          {onClose && (
            <button className="btn sm" onClick={onClose} title="Close Material Browser">
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Inline Save Bar */}
      {savePopoverOpen && (
        <div className="mat-save-bar">
          <select
            style={{ width: 140, fontSize: 11 }}
            value={saveSource}
            onChange={(e) => setSaveSource(e.target.value as 'object' | 'shader')}
          >
            <option value="object">
              From Selected 3D ({selectedObj?.name ?? 'None'})
            </option>
            <option value="shader">
              From Active Shader ({activeShader?.name ?? 'None'})
            </option>
          </select>
          <input
            type="text"
            placeholder="Material / Shader Name"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            style={{ width: 170, fontSize: 11 }}
          />
          <input
            type="text"
            placeholder="Tags (comma-separated)"
            value={saveTags}
            onChange={(e) => setSaveTags(e.target.value)}
            style={{ flex: 1, minWidth: 140, fontSize: 11 }}
          />
          <button className="btn sm primary" onClick={confirmSave}>
            Save
          </button>
          <button className="btn sm" onClick={() => setSavePopoverOpen(false)}>
            Cancel
          </button>
        </div>
      )}

      {/* Tag Pills Strip */}
      <div className="mat-tags-strip">
        <Tag size={11} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        <button
          className={`mat-tag-pill ${activeTag === null ? 'active' : ''}`}
          onClick={() => setActiveTag(null)}
        >
          All Tags
        </button>
        {allTags.map((tag) => (
          <button
            key={tag}
            className={`mat-tag-pill ${activeTag === tag ? 'active' : ''}`}
            onClick={() => setActiveTag(activeTag === tag ? null : tag)}
          >
            #{tag}
          </button>
        ))}
        <span style={{ marginLeft: 'auto', fontSize: 10.5, color: 'var(--text-muted)' }}>
          Drag onto any 3D object or double-click to apply
        </span>
      </div>

      {/* Thumbnail Grid */}
      <div className={`mat-grid ${compact ? 'compact' : ''}`}>
        {filteredItems.map((item) => (
          <MaterialCard
            key={item.id}
            item={item}
            compact={compact}
            onApply={() => applyLibraryItemToObject(item)}
            onOpenEditor={onOpenShaderInEditor ? () => onOpenShaderInEditor(item) : undefined}
            onDelete={!item.builtin ? () => removeCustomLibraryItem(item.id) : undefined}
          />
        ))}
        {filteredItems.length === 0 && (
          <div
            style={{
              gridColumn: '1 / -1',
              textAlign: 'center',
              padding: 28,
              color: 'var(--text-muted)',
              fontSize: 12,
            }}
          >
            No materials or shaders match your filter.
          </div>
        )}
      </div>
    </div>
  );
};

