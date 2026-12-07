import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import type { GlslDiagnostic } from '../../utils/glslDiagnostics';

interface AutocompleteItem {
  label: string;
  kind: 'uniform' | 'builtin' | 'func' | 'type' | 'keyword';
  detail: string;
  insertText?: string;
}

const GLSL_KEYWORDS = new Set([
  'void', 'return', 'if', 'else', 'for', 'while', 'do', 'break', 'continue', 'discard',
  'struct', 'const', 'in', 'out', 'inout', 'precision', 'highp', 'mediump', 'lowp', 'true', 'false',
]);

const GLSL_QUALIFIERS = new Set(['uniform', 'varying', 'attribute', 'layout']);

const GLSL_TYPES = new Set([
  'float', 'int', 'bool', 'vec2', 'vec3', 'vec4', 'ivec2', 'ivec3', 'ivec4',
  'bvec2', 'bvec3', 'bvec4', 'mat2', 'mat3', 'mat4', 'sampler2D', 'samplerCube',
]);

const GLSL_BUILTINS = new Set([
  'gl_Position', 'gl_FragColor', 'gl_FragCoord', 'gl_FrontFacing', 'gl_PointCoord', 'gl_PointSize',
  'position', 'normal', 'uv', 'modelViewMatrix', 'projectionMatrix', 'normalMatrix',
  'modelMatrix', 'viewMatrix', 'cameraPosition',
  'uTime', 'uColorA', 'uColorB', 'uSpeed', 'uIntensity', 'uTex0',
  'uLightDir', 'uLightColor', 'uAmbientColor', 'uEnvIntensity',
]);

const GLSL_FUNCS = new Set([
  'radians', 'degrees', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
  'pow', 'exp', 'log', 'exp2', 'log2', 'sqrt', 'inversesqrt',
  'abs', 'sign', 'floor', 'ceil', 'fract', 'mod', 'min', 'max', 'clamp',
  'mix', 'step', 'smoothstep', 'length', 'distance', 'dot', 'cross',
  'normalize', 'faceforward', 'reflect', 'refract', 'texture2D', 'textureCube',
  'dFdx', 'dFdy', 'fwidth',
]);

const STATIC_COMPLETIONS: AutocompleteItem[] = [
  // LuBench & Three.js standard uniforms / attributes
  { label: 'uTime', kind: 'uniform', detail: 'float — elapsed seconds' },
  { label: 'uColorA', kind: 'uniform', detail: 'vec3 — primary shader color' },
  { label: 'uColorB', kind: 'uniform', detail: 'vec3 — secondary shader color' },
  { label: 'uSpeed', kind: 'uniform', detail: 'float — animation speed' },
  { label: 'uIntensity', kind: 'uniform', detail: 'float — effect intensity' },
  { label: 'uTex0', kind: 'uniform', detail: 'sampler2D — bound project texture' },
  { label: 'uLightDir', kind: 'uniform', detail: 'vec3 — studio key light direction' },
  { label: 'uLightColor', kind: 'uniform', detail: 'vec3 — studio key light color' },
  { label: 'uAmbientColor', kind: 'uniform', detail: 'vec3 — studio ambient color' },
  { label: 'uEnvIntensity', kind: 'uniform', detail: 'float — HDRI environment intensity' },
  { label: 'position', kind: 'builtin', detail: 'attribute vec3 — vertex position' },
  { label: 'normal', kind: 'builtin', detail: 'attribute vec3 — vertex normal' },
  { label: 'uv', kind: 'builtin', detail: 'attribute vec2 — texture UV' },
  { label: 'modelMatrix', kind: 'builtin', detail: 'uniform mat4 — object -> world' },
  { label: 'modelViewMatrix', kind: 'builtin', detail: 'uniform mat4 — object -> view' },
  { label: 'projectionMatrix', kind: 'builtin', detail: 'uniform mat4 — view -> clip' },
  { label: 'viewMatrix', kind: 'builtin', detail: 'uniform mat4 — world -> view' },
  { label: 'normalMatrix', kind: 'builtin', detail: 'uniform mat3 — normal transform' },
  { label: 'cameraPosition', kind: 'builtin', detail: 'uniform vec3 — world camera pos' },
  { label: 'gl_Position', kind: 'builtin', detail: 'vec4 — clip-space vertex output' },
  { label: 'gl_FragColor', kind: 'builtin', detail: 'vec4 — fragment RGBA output' },
  { label: 'gl_FragCoord', kind: 'builtin', detail: 'vec4 — window-space fragment coords' },
  { label: 'gl_FrontFacing', kind: 'builtin', detail: 'bool — true if front-facing tri' },
  // Common GLSL Functions
  { label: 'mix', kind: 'func', detail: 'mix(x, y, a) — linear interpolation', insertText: 'mix(, , )' },
  { label: 'clamp', kind: 'func', detail: 'clamp(x, minVal, maxVal)', insertText: 'clamp(, 0.0, 1.0)' },
  { label: 'smoothstep', kind: 'func', detail: 'smoothstep(edge0, edge1, x)', insertText: 'smoothstep(0.0, 1.0, )' },
  { label: 'step', kind: 'func', detail: 'step(edge, x) — 0 if x < edge else 1', insertText: 'step(, )' },
  { label: 'normalize', kind: 'func', detail: 'normalize(v) — unit vector', insertText: 'normalize()' },
  { label: 'dot', kind: 'func', detail: 'dot(a, b) — dot product', insertText: 'dot(, )' },
  { label: 'cross', kind: 'func', detail: 'cross(a, b) — 3D cross product', insertText: 'cross(, )' },
  { label: 'reflect', kind: 'func', detail: 'reflect(I, N) — reflection vector', insertText: 'reflect(, )' },
  { label: 'pow', kind: 'func', detail: 'pow(x, y) — x raised to y', insertText: 'pow(, )' },
  { label: 'sin', kind: 'func', detail: 'sin(angle)', insertText: 'sin()' },
  { label: 'cos', kind: 'func', detail: 'cos(angle)', insertText: 'cos()' },
  { label: 'fract', kind: 'func', detail: 'fract(x) — fractional part', insertText: 'fract()' },
  { label: 'floor', kind: 'func', detail: 'floor(x)', insertText: 'floor()' },
  { label: 'abs', kind: 'func', detail: 'abs(x)', insertText: 'abs()' },
  { label: 'length', kind: 'func', detail: 'length(v) — vector magnitude', insertText: 'length()' },
  { label: 'distance', kind: 'func', detail: 'distance(p0, p1)', insertText: 'distance(, )' },
  { label: 'texture2D', kind: 'func', detail: 'texture2D(sampler, uv) -> vec4', insertText: 'texture2D(uTex0, vUv)' },
  // Types
  { label: 'vec2', kind: 'type', detail: '2D float vector' },
  { label: 'vec3', kind: 'type', detail: '3D float vector' },
  { label: 'vec4', kind: 'type', detail: '4D float vector' },
  { label: 'float', kind: 'type', detail: 'scalar floating-point' },
  { label: 'mat3', kind: 'type', detail: '3×3 matrix' },
  { label: 'mat4', kind: 'type', detail: '4×4 matrix' },
  { label: 'sampler2D', kind: 'type', detail: '2D texture sampler' },
  { label: 'uniform', kind: 'keyword', detail: 'shader uniform qualifier' },
  { label: 'varying', kind: 'keyword', detail: 'vertex-to-fragment varying' },
  { label: 'discard', kind: 'keyword', detail: 'discard current fragment' },
];

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightGlslLine(line: string): string {
  if (!line) return ' ';
  // Check preprocessor line
  if (/^\s*#/.test(line)) {
    return `<span class="glsl-pre">${escapeHtml(line)}</span>`;
  }

  let out = '';
  let i = 0;
  const n = line.length;

  while (i < n) {
    // Line comment
    if (line[i] === '/' && line[i + 1] === '/') {
      out += `<span class="glsl-comment">${escapeHtml(line.slice(i))}</span>`;
      break;
    }
    // Block comment on same line
    if (line[i] === '/' && line[i + 1] === '*') {
      const end = line.indexOf('*/', i + 2);
      const slice = end === -1 ? line.slice(i) : line.slice(i, end + 2);
      out += `<span class="glsl-comment">${escapeHtml(slice)}</span>`;
      i += slice.length;
      continue;
    }
    // Numbers
    if (/[0-9]/.test(line[i]) || (line[i] === '.' && /[0-9]/.test(line[i + 1] ?? ''))) {
      let j = i + 1;
      while (j < n && /[0-9.eE+-]/.test(line[j])) j++;
      out += `<span class="glsl-num">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }
    // Identifiers
    if (/[a-zA-Z_]/.test(line[i])) {
      let j = i + 1;
      while (j < n && /[a-zA-Z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (GLSL_QUALIFIERS.has(word)) {
        out += `<span class="glsl-qual">${word}</span>`;
      } else if (GLSL_KEYWORDS.has(word)) {
        out += `<span class="glsl-kw">${word}</span>`;
      } else if (GLSL_TYPES.has(word)) {
        out += `<span class="glsl-type">${word}</span>`;
      } else if (GLSL_BUILTINS.has(word)) {
        out += `<span class="glsl-builtin">${word}</span>`;
      } else if (GLSL_FUNCS.has(word)) {
        out += `<span class="glsl-fn">${word}</span>`;
      } else {
        out += escapeHtml(word);
      }
      i = j;
      continue;
    }

    out += escapeHtml(line[i]);
    i++;
  }

  return out;
}

interface GlslCodeEditorProps {
  value: string;
  stage: 'fragment' | 'vertex';
  diagnostics: GlslDiagnostic[];
  allDiagnosticsCount: number;
  onChange: (next: string) => void;
  onJumpStage?: (stage: 'fragment' | 'vertex') => void;
}

export const GlslCodeEditor: React.FC<GlslCodeEditorProps> = ({
  value,
  stage,
  diagnostics,
  allDiagnosticsCount,
  onChange,
  onJumpStage,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const [acOpen, setAcOpen] = useState(false);
  const [acPrefix, setAcPrefix] = useState('');
  const [acIndex, setAcIndex] = useState(0);
  const [acPos, setAcPos] = useState({ top: 36, left: 60 });
  const [activeLine, setActiveLine] = useState(1);

  const lines = useMemo(() => value.split('\n'), [value]);

  const stageDiagnostics = useMemo(
    () => diagnostics.filter((d) => d.stage === stage),
    [diagnostics, stage]
  );

  const errorLineMap = useMemo(() => {
    const map = new Map<number, GlslDiagnostic>();
    for (const d of stageDiagnostics) {
      if (!map.has(d.line) || d.severity === 'error') {
        map.set(d.line, d);
      }
    }
    return map;
  }, [stageDiagnostics]);

  // Extract local uniforms/varyings declared in current source for smart autocomplete
  const localCompletions = useMemo<AutocompleteItem[]>(() => {
    const found: AutocompleteItem[] = [];
    const seen = new Set(STATIC_COMPLETIONS.map((c) => c.label));
    const re = /\b(uniform|varying|attribute)\s+(\w+)\s+(\w+)\s*;/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(value)) !== null) {
      const name = m[3];
      if (!seen.has(name)) {
        seen.add(name);
        found.push({
          label: name,
          kind: m[1] === 'uniform' ? 'uniform' : 'builtin',
          detail: `${m[1]} ${m[2]} (declared)`,
        });
      }
    }
    return found;
  }, [value]);

  const acSuggestions = useMemo(() => {
    const pool = [...localCompletions, ...STATIC_COMPLETIONS];
    const q = acPrefix.toLowerCase();
    if (!q) return pool.slice(0, 12);
    return pool
      .filter((item) => item.label.toLowerCase().startsWith(q) || item.label.toLowerCase().includes(q))
      .sort((a, b) => {
        const as = a.label.toLowerCase().startsWith(q) ? 0 : 1;
        const bs = b.label.toLowerCase().startsWith(q) ? 0 : 1;
        return as - bs || a.label.localeCompare(b.label);
      })
      .slice(0, 10);
  }, [localCompletions, acPrefix]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const updateCaretInfo = (forceOpen = false) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, pos);
    const lineIdx = before.split('\n').length;
    setActiveLine(lineIdx);

    const lastNewline = before.lastIndexOf('\n');
    const col = pos - (lastNewline + 1);
    const linePrefix = before.slice(lastNewline + 1);
    const wordMatch = linePrefix.match(/([a-zA-Z_][a-zA-Z0-9_]*)$/);
    const prefix = wordMatch ? wordMatch[1] : '';

    if (forceOpen || prefix.length >= 2) {
      setAcPrefix(prefix);
      setAcIndex(0);
      setAcOpen(true);
      const lineHeight = 19.2;
      const charW = 7.4;
      setAcPos({
        top: Math.max(24, lineIdx * lineHeight - ta.scrollTop + 14),
        left: Math.min(340, Math.max(48, 48 + col * charW - ta.scrollLeft)),
      });
    } else {
      setAcOpen(false);
    }
  };

  const applyCompletion = (item: AutocompleteItem) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const before = value.slice(0, pos);
    const after = value.slice(pos);
    const start = pos - acPrefix.length;
    const text = item.insertText ?? item.label;
    const nextVal = before.slice(0, start) + text + after;
    onChange(nextVal);
    setAcOpen(false);

    const parenIdx = text.indexOf('(');
    const nextCursor = start + (parenIdx >= 0 ? parenIdx + 1 : text.length);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const jumpToLine = (lineNum: number, targetStage?: 'fragment' | 'vertex') => {
    if (targetStage && targetStage !== stage && onJumpStage) {
      onJumpStage(targetStage);
    }
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      const arr = ta.value.split('\n');
      const clamped = Math.max(1, Math.min(arr.length, lineNum));
      let offset = 0;
      for (let i = 0; i < clamped - 1; i++) offset += arr[i].length + 1;
      ta.focus();
      ta.setSelectionRange(offset, offset + (arr[clamped - 1]?.length ?? 0));
      ta.scrollTop = Math.max(0, (clamped - 4) * 19.2);
      setActiveLine(clamped);
      syncScroll();
    });
  };

  useEffect(() => {
    if (acSuggestions.length === 0) setAcOpen(false);
  }, [acSuggestions.length]);

  const highlightedHtml = useMemo(() => {
    return lines
      .map((ln, idx) => {
        const lineNo = idx + 1;
        const diag = errorLineMap.get(lineNo);
        const cls = diag
          ? 'glsl-code-line has-error'
          : lineNo === activeLine
            ? 'glsl-code-line is-active'
            : 'glsl-code-line';
        return `<div class="${cls}">${highlightGlslLine(ln)}</div>`;
      })
      .join('');
  }, [lines, errorLineMap, activeLine]);

  return (
    <div className="glsl-ide-wrap">
      <div className="glsl-ide-body">
        {/* Line Numbers Gutter */}
        <div ref={gutterRef} className="glsl-gutter">
          {lines.map((_, idx) => {
            const lineNo = idx + 1;
            const diag = errorLineMap.get(lineNo);
            return (
              <div
                key={lineNo}
                className={`glsl-gutter-line ${diag ? 'has-error' : ''} ${
                  lineNo === activeLine ? 'is-active' : ''
                }`}
                title={diag ? `Line ${lineNo}: ${diag.message}` : undefined}
              >
                {diag && <span className="glsl-gutter-dot" />}
                <span>{lineNo}</span>
              </div>
            );
          })}
        </div>

        {/* Overlay Syntax Highlight + Transparent Editable Textarea */}
        <div className="glsl-editor-stage">
          <pre
            ref={preRef}
            className="glsl-highlight-layer"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
          <textarea
            ref={textareaRef}
            className="glsl-input-layer"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            value={value}
            onScroll={syncScroll}
            onClick={() => updateCaretInfo(false)}
            onChange={(e) => {
              onChange(e.target.value);
              requestAnimationFrame(() => updateCaretInfo(false));
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.code === 'Space') {
                e.preventDefault();
                updateCaretInfo(true);
                return;
              }
              if (acOpen && acSuggestions.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setAcIndex((i) => (i + 1) % acSuggestions.length);
                  return;
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setAcIndex((i) => (i - 1 + acSuggestions.length) % acSuggestions.length);
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  applyCompletion(acSuggestions[acIndex] ?? acSuggestions[0]);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setAcOpen(false);
                  return;
                }
              }
              // Tab inserts 2 spaces
              if (e.key === 'Tab') {
                e.preventDefault();
                const ta = e.currentTarget;
                const start = ta.selectionStart;
                const end = ta.selectionEnd;
                const nextVal = value.slice(0, start) + '  ' + value.slice(end);
                onChange(nextVal);
                requestAnimationFrame(() => {
                  ta.setSelectionRange(start + 2, start + 2);
                });
              }
            }}
            onBlur={() => {
              // Slight delay so clicking autocomplete popover item fires first
              setTimeout(() => setAcOpen(false), 150);
            }}
          />

          {/* Autocomplete Popover */}
          {acOpen && acSuggestions.length > 0 && (
            <div
              className="glsl-autocomplete"
              style={{ top: acPos.top, left: acPos.left }}
              onMouseDown={(e) => e.preventDefault()}
            >
              {acSuggestions.map((item, idx) => (
                <button
                  key={`${item.kind}_${item.label}`}
                  className={`glsl-ac-item ${idx === acIndex ? 'selected' : ''}`}
                  onClick={() => applyCompletion(item)}
                >
                  <span className={`glsl-ac-badge ${item.kind}`}>{item.kind[0].toUpperCase()}</span>
                  <span className="glsl-ac-label">{item.label}</span>
                  <span className="glsl-ac-detail">{item.detail}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Diagnostics Status Bar */}
      <div className={`glsl-diag-bar ${allDiagnosticsCount > 0 ? 'has-error' : 'is-ok'}`}>
        {allDiagnosticsCount === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={13} style={{ color: 'var(--accent-green)' }} />
            <span>WebGL GLSL compiled cleanly</span>
            <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>
              <Sparkles size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
              Ctrl+Space for GLSL autocomplete
            </span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, width: '100%' }}>
            {diagnostics.slice(0, 4).map((d, i) => (
              <button
                key={`${d.stage}_${d.line}_${i}`}
                className="glsl-diag-item"
                onClick={() => jumpToLine(d.line, d.stage)}
              >
                <AlertCircle size={12} style={{ color: 'var(--accent-danger)', flexShrink: 0 }} />
                <strong>
                  [{d.stage.toUpperCase()} L{d.line}]
                </strong>
                <span>{d.message}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

