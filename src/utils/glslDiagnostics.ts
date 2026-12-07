export interface GlslDiagnostic {
  stage: 'vertex' | 'fragment';
  line: number; // 1-based line in user source
  severity: 'error' | 'warning';
  message: string;
}

export interface GlslCompileReport {
  ok: boolean;
  diagnostics: GlslDiagnostic[];
}

// Standard Three.js ShaderMaterial built-in prefix declarations so WebGL compiles
// user vertex/fragment shaders identically to Three.js and maps exact line numbers.
const THREE_VERTEX_PREFIX = `precision highp float;
precision highp int;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
`;

const THREE_FRAGMENT_PREFIX = `precision highp float;
precision highp int;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
`;

const VERTEX_PREFIX_LINES = THREE_VERTEX_PREFIX.split('\n').length - 1;
const FRAGMENT_PREFIX_LINES = THREE_FRAGMENT_PREFIX.split('\n').length - 1;

let sharedGl: WebGLRenderingContext | null = null;

function getDiagnosticGl(): WebGLRenderingContext | null {
  if (typeof document === 'undefined') return null;
  if (sharedGl && !sharedGl.isContextLost()) return sharedGl;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  sharedGl =
    (canvas.getContext('webgl2') as WebGLRenderingContext | null) ??
    (canvas.getContext('webgl') as WebGLRenderingContext | null);
  return sharedGl;
}

function parseInfoLog(
  log: string,
  stage: 'vertex' | 'fragment',
  prefixLineCount: number,
  maxLine: number
): GlslDiagnostic[] {
  const results: GlslDiagnostic[] = [];
  const rawLines = log.split(/\r?\n/);
  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    // Matches ANGLE / Chrome / Firefox WebGL formats:
    // ERROR: 0:15: 'foo' : undeclared identifier
    // WARNING: 0:22: ...
    const match = trimmed.match(/^(ERROR|WARNING)\s*:\s*\d+\s*:\s*(\d+)\s*:\s*(.*)$/i);
    if (match) {
      const severity = match[1].toLowerCase() === 'warning' ? 'warning' : 'error';
      const rawLine = parseInt(match[2], 10);
      const userLine = Math.max(1, Math.min(maxLine, rawLine - prefixLineCount));
      results.push({
        stage,
        line: userLine,
        severity,
        message: match[3].trim() || trimmed,
      });
    } else if (/error|syntax|undeclared|cannot/i.test(trimmed)) {
      results.push({
        stage,
        line: 1,
        severity: 'error',
        message: trimmed,
      });
    }
  }
  return results;
}

export function validateGlslShaders(
  vertexSource: string,
  fragmentSource: string
): GlslCompileReport {
  const gl = getDiagnosticGl();
  if (!gl) {
    return { ok: true, diagnostics: [] };
  }

  const diagnostics: GlslDiagnostic[] = [];
  const vertLines = Math.max(1, vertexSource.split('\n').length);
  const fragLines = Math.max(1, fragmentSource.split('\n').length);

  const vShader = gl.createShader(gl.VERTEX_SHADER);
  const fShader = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vShader || !fShader) {
    return { ok: true, diagnostics: [] };
  }

  // Strip user precision lines if they duplicate prefix, preserving exact line count with blank line
  const sanitizedVert = vertexSource.replace(/^\s*precision\s+\w+\s+\w+\s*;/gm, '');
  const sanitizedFrag = fragmentSource.replace(/^\s*precision\s+\w+\s+\w+\s*;/gm, '');

  gl.shaderSource(vShader, THREE_VERTEX_PREFIX + sanitizedVert);
  gl.compileShader(vShader);
  const vOk = gl.getShaderParameter(vShader, gl.COMPILE_STATUS);
  const vLog = gl.getShaderInfoLog(vShader) || '';
  if (!vOk || vLog.trim()) {
    diagnostics.push(...parseInfoLog(vLog, 'vertex', VERTEX_PREFIX_LINES, vertLines));
  }

  gl.shaderSource(fShader, THREE_FRAGMENT_PREFIX + sanitizedFrag);
  gl.compileShader(fShader);
  const fOk = gl.getShaderParameter(fShader, gl.COMPILE_STATUS);
  const fLog = gl.getShaderInfoLog(fShader) || '';
  if (!fOk || fLog.trim()) {
    diagnostics.push(...parseInfoLog(fLog, 'fragment', FRAGMENT_PREFIX_LINES, fragLines));
  }

  if (vOk && fOk) {
    const program = gl.createProgram();
    if (program) {
      gl.attachShader(program, vShader);
      gl.attachShader(program, fShader);
      gl.linkProgram(program);
      const linkOk = gl.getProgramParameter(program, gl.LINK_STATUS);
      const linkLog = gl.getProgramInfoLog(program) || '';
      if (!linkOk && linkLog.trim()) {
        diagnostics.push({
          stage: 'fragment',
          line: 1,
          severity: 'error',
          message: `Link error: ${linkLog.trim()}`,
        });
      }
      gl.deleteProgram(program);
    }
  }

  gl.deleteShader(vShader);
  gl.deleteShader(fShader);

  const hasError = diagnostics.some((d) => d.severity === 'error');
  return { ok: !hasError, diagnostics };
}

