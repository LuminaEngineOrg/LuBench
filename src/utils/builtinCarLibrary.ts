import type { ObjectJoint, ObjectMaterial, SceneObject } from '../store/useStudioStore';
import { DEFAULT_JOINT } from './rigEvaluator';

export type BuiltinModelId = 'lumina-gt-coupe';

export interface BuiltinLibraryModelMeta {
  id: BuiltinModelId;
  name: string;
  category: string;
  partsCount: number;
  jointsCount: number;
  description: string;
}

export const BUILTIN_LIBRARY_MODELS: BuiltinLibraryModelMeta[] = [
  {
    id: 'lumina-gt-coupe',
    name: 'Lumina GT Coupe',
    category: 'Vehicle',
    partsCount: 43,
    jointsCount: 42,
    description:
      'Watertight sculpted sports coupe with V8 engine bay, cabin interior, framed door windows, opening doors/hood/trunk, steering linkage & spinning wheels.',
  },
];

type Vec3 = [number, number, number];
type Vec2 = [number, number];

class MeshBuilder {
  positions: number[] = [];
  uvs: number[] = [];

  tri(a: Vec3, b: Vec3, c: Vec3, uva: Vec2 = [0, 0], uvb: Vec2 = [1, 0], uvc: Vec2 = [0.5, 1]) {
    this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.uvs.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    this.tri(a, b, c, [u0, v0], [u1, v0], [u1, v1]);
    this.tri(a, c, d, [u0, v0], [u1, v1], [u0, v1]);
  }

  surfaceGrid(grid: Vec3[][], flip = false) {
    const rows = grid.length;
    const cols = grid[0].length;
    for (let r = 0; r < rows - 1; r++) {
      const v0 = r / (rows - 1);
      const v1 = (r + 1) / (rows - 1);
      for (let c = 0; c < cols - 1; c++) {
        const u0 = c / (cols - 1);
        const u1 = (c + 1) / (cols - 1);
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const cc = grid[r + 1][c + 1];
        const d = grid[r + 1][c];
        if (flip) this.quad(a, d, cc, b, u0, v0, u1, v1);
        else this.quad(a, b, cc, d, u0, v0, u1, v1);
      }
    }
  }

  thickSurface(grid: Vec3[][], thickness = 0.022, offsetDir: Vec3 = [0, -1, 0], flipOuter = false) {
    const rows = grid.length;
    const cols = grid[0].length;
    const inner: Vec3[][] = grid.map((row) =>
      row.map((p): Vec3 => [
        p[0] + offsetDir[0] * thickness,
        p[1] + offsetDir[1] * thickness,
        p[2] + offsetDir[2] * thickness,
      ])
    );
    this.surfaceGrid(grid, flipOuter);
    this.surfaceGrid(inner, !flipOuter);

    for (let c = 0; c < cols - 1; c++) {
      if (flipOuter) {
        this.quad(grid[0][c], grid[0][c + 1], inner[0][c + 1], inner[0][c]);
        this.quad(grid[rows - 1][c], inner[rows - 1][c], inner[rows - 1][c + 1], grid[rows - 1][c + 1]);
      } else {
        this.quad(grid[0][c], inner[0][c], inner[0][c + 1], grid[0][c + 1]);
        this.quad(grid[rows - 1][c], grid[rows - 1][c + 1], inner[rows - 1][c + 1], inner[rows - 1][c]);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      if (flipOuter) {
        this.quad(grid[r][0], inner[r][0], inner[r + 1][0], grid[r + 1][0]);
        this.quad(grid[r][cols - 1], grid[r + 1][cols - 1], inner[r + 1][cols - 1], inner[r][cols - 1]);
      } else {
        this.quad(grid[r][0], grid[r + 1][0], inner[r + 1][0], inner[r][0]);
        this.quad(grid[r][cols - 1], inner[r][cols - 1], inner[r + 1][cols - 1], grid[r + 1][cols - 1]);
      }
    }
  }

  loft(rings: Vec3[][], closedRing = false, capStart = false, capEnd = false) {
    const nRings = rings.length;
    if (nRings < 2) return;
    const nPts = rings[0].length;
    for (let r = 0; r < nRings - 1; r++) {
      const r0 = rings[r];
      const r1 = rings[r + 1];
      const limit = closedRing ? nPts : nPts - 1;
      for (let i = 0; i < limit; i++) {
        const j = (i + 1) % nPts;
        this.quad(r0[i], r0[j], r1[j], r1[i]);
      }
    }
    if (capStart && nPts >= 3) {
      const r0 = rings[0];
      const c: Vec3 = [
        r0.reduce((s, p) => s + p[0], 0) / nPts,
        r0.reduce((s, p) => s + p[1], 0) / nPts,
        r0.reduce((s, p) => s + p[2], 0) / nPts,
      ];
      for (let i = 0; i < nPts; i++) this.tri(c, r0[(i + 1) % nPts], r0[i]);
    }
    if (capEnd && nPts >= 3) {
      const rN = rings[nRings - 1];
      const c: Vec3 = [
        rN.reduce((s, p) => s + p[0], 0) / nPts,
        rN.reduce((s, p) => s + p[1], 0) / nPts,
        rN.reduce((s, p) => s + p[2], 0) / nPts,
      ];
      for (let i = 0; i < nPts; i++) this.tri(c, rN[i], rN[(i + 1) % nPts]);
    }
  }

  lathe(profile: Vec2[], segments = 28, axis: 'x' | 'y' | 'z' = 'x', center: Vec3 = [0, 0, 0], closedProfile = false) {
    const rings: Vec3[][] = [];
    for (let s = 0; s < segments; s++) {
      const ang = (s / segments) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      rings.push(
        profile.map(([ax, rad]): Vec3 => {
          if (axis === 'x') return [center[0] + ax, center[1] + rad * ca, center[2] + rad * sa];
          if (axis === 'y') return [center[0] + rad * ca, center[1] + ax, center[2] + rad * sa];
          return [center[0] + rad * ca, center[1] + rad * sa, center[2] + ax];
        })
      );
    }
    const nProf = profile.length;
    const pLim = closedProfile ? nProf : nProf - 1;
    for (let s = 0; s < segments; s++) {
      const r0 = rings[s];
      const r1 = rings[(s + 1) % segments];
      for (let i = 0; i < pLim; i++) {
        const j = (i + 1) % nProf;
        this.quad(r0[i], r0[j], r1[j], r1[i]);
      }
    }
  }

  tube(points: Vec3[], radius: number | ((t: number) => number) = 0.03, radialSegs = 12, cap = true) {
    if (points.length < 2) return;
    const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const norm = (v: Vec3): Vec3 => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const cross = (a: Vec3, b: Vec3): Vec3 => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    const rings: Vec3[][] = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const tangent =
        i === 0
          ? norm(sub(points[1], points[0]))
          : i === points.length - 1
          ? norm(sub(points[i], points[i - 1]))
          : norm(sub(points[i + 1], points[i - 1]));
      const upRef: Vec3 = Math.abs(tangent[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const side = norm(cross(tangent, upRef));
      const up = norm(cross(side, tangent));
      const r = typeof radius === 'function' ? radius(i / (points.length - 1)) : radius;
      const ring: Vec3[] = [];
      for (let k = 0; k < radialSegs; k++) {
        const ang = (k / radialSegs) * Math.PI * 2;
        const c = Math.cos(ang) * r;
        const s = Math.sin(ang) * r;
        ring.push([
          p[0] + side[0] * c + up[0] * s,
          p[1] + side[1] * c + up[1] * s,
          p[2] + side[2] * c + up[2] * s,
        ]);
      }
      rings.push(ring);
    }
    this.loft(rings, true, cap, cap);
  }

  ellipsoid(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, segU = 18, segV = 12) {
    const rings: Vec3[][] = [];
    for (let v = 1; v < segV; v++) {
      const phi = (v / segV) * Math.PI;
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      const ring: Vec3[] = [];
      for (let u = 0; u < segU; u++) {
        const th = (u / segU) * Math.PI * 2;
        ring.push([cx + rx * sp * Math.cos(th), cy + ry * cp, cz + rz * sp * Math.sin(th)]);
      }
      rings.push(ring);
    }
    this.loft(rings, true, false, false);
    const top: Vec3 = [cx, cy + ry, cz];
    const bot: Vec3 = [cx, cy - ry, cz];
    for (let u = 0; u < segU; u++) {
      const u2 = (u + 1) % segU;
      this.tri(top, rings[0][u2], rings[0][u]);
      this.tri(bot, rings[rings.length - 1][u], rings[rings.length - 1][u2]);
    }
  }

  roundedPrism(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rotX = 0, rotY = 0, rotZ = 0, bevel = 0.18) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const b = Math.min(hx, hy, hz) * bevel;
    const tx = (p: Vec3): Vec3 => {
      let [x, y, z] = p;
      if (rotX) { const c = Math.cos(rotX), s = Math.sin(rotX); [y, z] = [y * c - z * s, y * s + z * c]; }
      if (rotY) { const c = Math.cos(rotY), s = Math.sin(rotY); [x, z] = [x * c + z * s, -x * s + z * c]; }
      if (rotZ) { const c = Math.cos(rotZ), s = Math.sin(rotZ); [x, y] = [x * c - y * s, x * s + y * c]; }
      return [cx + x, cy + y, cz + z];
    };
    const makeRing = (zVal: number, inset: number): Vec3[] => {
      const x1 = hx - inset, y1 = hy - inset;
      const r = Math.max(0.002, b * 0.85);
      const pts: Vec3[] = [
        [x1 - r, -y1, zVal], [x1, -y1 + r, zVal],
        [x1, y1 - r, zVal], [x1 - r, y1, zVal],
        [-x1 + r, y1, zVal], [-x1, y1 - r, zVal],
        [-x1, -y1 + r, zVal], [-x1 + r, -y1, zVal],
      ];
      return pts.map(tx);
    };
    this.loft([makeRing(-hz, b), makeRing(-hz + b, 0), makeRing(hz - b, 0), makeRing(hz, b)], true, true, true);
  }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const Z_TAIL = -1.94;
const Z_TRUNK_FRONT = -1.42;
const Z_DOOR_REAR = -0.66;
const Z_DOOR_FRONT = 0.78;
const Z_NOSE = 1.96;
const Z_ROOF_FRONT = 0.22;
const Z_ROOF_REAR = -0.82;

const WHEEL_FRONT_Z = 1.34;
const WHEEL_REAR_Z = -1.28;
const WHEEL_TRACK_X = 0.81;
const WHEEL_R = 0.34;
const ARCH_R = 0.395;

function outerFlankX(z: number) {
  let w = 0.90;
  w += Math.exp(-Math.pow((z - WHEEL_FRONT_Z) / 0.40, 2)) * 0.055;
  w += Math.exp(-Math.pow((z - WHEEL_REAR_Z) / 0.44, 2)) * 0.075;
  if (z > 1.50) {
    const t = clamp((z - 1.50) / (Z_NOSE - 1.50), 0, 1);
    w -= 0.14 * t * t;
  }
  if (z < -1.50) {
    const t = clamp((-1.50 - z) / (-1.50 - Z_TAIL), 0, 1);
    w -= 0.11 * t * t;
  }
  return w;
}

function shoulderY(z: number) {
  if (z >= Z_DOOR_FRONT) {
    const t = clamp((z - Z_DOOR_FRONT) / (Z_NOSE - Z_DOOR_FRONT), 0, 1);
    const frontArch = Math.exp(-Math.pow((z - WHEEL_FRONT_Z) / 0.34, 2)) * 0.06;
    return lerp(0.84, 0.56, Math.pow(t, 1.25)) + frontArch;
  }
  if (z <= Z_DOOR_REAR) {
    const haunch = Math.exp(-Math.pow((z + 1.18) / 0.46, 2)) * 0.065;
    const t = clamp((Z_DOOR_REAR - z) / (Z_DOOR_REAR - Z_TAIL), 0, 1);
    return 0.84 + haunch - 0.055 * t * t;
  }
  return 0.84;
}

function lowerEdgeY(z: number, includeArches = true) {
  let y = 0.19;
  if (includeArches) {
    const df = Math.abs(z - WHEEL_FRONT_Z);
    if (df < ARCH_R) y = Math.max(y, WHEEL_R + Math.sqrt(Math.max(0, ARCH_R * ARCH_R - df * df)));
    const dr = Math.abs(z - WHEEL_REAR_Z);
    if (dr < ARCH_R) y = Math.max(y, WHEEL_R + Math.sqrt(Math.max(0, ARCH_R * ARCH_R - dr * dr)));
  }
  if (z > 1.72) y = Math.max(y, lerp(0.19, 0.22, clamp((z - 1.72) / (Z_NOSE - 1.72), 0, 1)));
  if (z < -1.70) y = Math.max(y, lerp(0.19, 0.25, clamp((-1.70 - z) / (-1.70 - Z_TAIL), 0, 1)));
  return y;
}

function flankX(z: number, ty: number) {
  const w = outerFlankX(z);
  const bulge = Math.sin(ty * Math.PI) * 0.045;
  const topTuck = Math.pow(ty, 2.0) * 0.085;
  const botTuck = Math.pow(1 - ty, 2.2) * 0.075;
  return w + bulge - topTuck - botTuck;
}

function shoulderOuterX(z: number) {
  return flankX(z, 1);
}

function innerDeckEdgeX(z: number) {
  if (z >= Z_DOOR_FRONT) {
    const t = clamp((z - Z_DOOR_FRONT) / (Z_NOSE - Z_DOOR_FRONT), 0, 1);
    return shoulderOuterX(z) - lerp(0.16, 0.12, t);
  }
  return shoulderOuterX(z) - 0.16;
}

function deckY(x: number, z: number) {
  const sX = Math.max(shoulderOuterX(z), 0.1);
  const u = clamp(Math.abs(x) / sX, 0, 1);
  const crownAmt = z >= Z_DOOR_FRONT
    ? lerp(0.075, 0.045, clamp((z - Z_DOOR_FRONT) / (Z_NOSE - Z_DOOR_FRONT), 0, 1))
    : 0.055;
  let y = shoulderY(z) + (1 - u * u) * crownAmt;
  if (z > Z_DOOR_FRONT && z < Z_NOSE) {
    const tz = (z - Z_DOOR_FRONT) / (Z_NOSE - Z_DOOR_FRONT);
    y += Math.exp(-Math.pow(u / 0.42, 2)) * Math.sin(tz * Math.PI) * 0.032;
  }
  return y;
}

function greenhouseHalfW(z: number, ty: number) {
  const baseW = shoulderOuterX(z) - 0.02;
  const roofW = 0.57 + Math.sin(clamp((z - Z_ROOF_REAR) / (Z_ROOF_FRONT - Z_ROOF_REAR), 0, 1) * Math.PI) * 0.025;
  return lerp(baseW, roofW, Math.pow(ty, 0.85));
}

function roofCrownY(x: number, z: number) {
  const tz = clamp((z - Z_ROOF_REAR) / (Z_ROOF_FRONT - Z_ROOF_REAR), 0, 1);
  const archZ = Math.sin(tz * Math.PI) * 0.045;
  const rw = Math.max(greenhouseHalfW(z, 1), 0.1);
  const u = clamp(Math.abs(x) / rw, 0, 1);
  return 1.24 + archZ + (1 - u * u) * 0.042;
}

function buildSculptedFenderOrQuarter(
  sideSign: number,
  zStart: number,
  zEnd: number,
  stepsZ: number,
  includeArches: boolean,
  includeTopCrown: boolean
) {
  const mb = new MeshBuilder();
  const rowsSide = 7;
  const rowsCrown = includeTopCrown ? 4 : 0;
  const grid: Vec3[][] = [];

  for (let iz = 0; iz <= stepsZ; iz++) {
    const z = lerp(zStart, zEnd, iz / stepsZ);
    const yBot = lowerEdgeY(z, includeArches);
    const yTop = shoulderY(z);
    const row: Vec3[] = [];
    for (let iy = 0; iy <= rowsSide; iy++) {
      const ty = iy / rowsSide;
      row.push([sideSign * flankX(z, ty), lerp(yBot, yTop, ty), z]);
    }
    if (includeTopCrown) {
      const xOuter = shoulderOuterX(z);
      const xInner = innerDeckEdgeX(z);
      for (let ic = 1; ic <= rowsCrown; ic++) {
        const absX = lerp(xOuter, xInner, ic / rowsCrown);
        row.push([sideSign * absX, deckY(absX, z), z]);
      }
    }
    grid.push(row);
  }

  mb.thickSurface(grid, 0.024, [-sideSign * 0.7, -0.45, 0], sideSign < 0);
  return mb;
}

function buildWheelArchLiner(mb: MeshBuilder, sideSign: number, axleZ: number) {
  const steps = 20;
  const grid: Vec3[][] = [];
  const innerX = sideSign * 0.56;

  for (let i = 0; i <= steps; i++) {
    const ang = (i / steps) * Math.PI;
    const z = axleZ + Math.cos(ang) * (ARCH_R - 0.004);
    const rawY = Math.max(0.19, WHEEL_R + Math.sin(ang) * (ARCH_R - 0.004));
    const ty = clamp((rawY - 0.19) / Math.max(0.1, shoulderY(z) - 0.19), 0, 1);
    const outerX = sideSign * (flankX(z, ty) - 0.014);
    const maxSafeY = Math.min(shoulderY(z) - 0.022, deckY(outerX, z) - 0.03);
    const y = Math.min(rawY, maxSafeY);
    const midX = lerp(outerX, innerX, 0.5);
    const midY = Math.min(y + 0.01, deckY(midX, z) - 0.032);
    const inY = Math.min(y, deckY(innerX, z) - 0.032);
    grid.push([[outerX, y, z], [midX, midY, z], [innerX, inY, z]]);
  }
  mb.surfaceGrid(grid, sideSign > 0);
  mb.surfaceGrid(grid, sideSign < 0);

  const center: Vec3 = [innerX, WHEEL_R, axleZ];
  for (let i = 0; i < steps; i++) {
    mb.tri(center, grid[i][2], grid[i + 1][2]);
    mb.tri(center, grid[i + 1][2], grid[i][2]);
  }
}

function buildWraparoundBumper(isFront: boolean) {
  const mb = new MeshBuilder();
  const zSeam = isFront ? Z_NOSE : Z_TAIL;
  const dirZ = isFront ? 1 : -1;
  const noseBulge = isFront ? 0.25 : 0.18;
  const yBotSeam = lowerEdgeY(zSeam, false);

  const colsX = 22;
  const rowsY = 8;
  const faceGrid: Vec3[][] = [];

  for (let r = 0; r <= rowsY; r++) {
    const ty = r / rowsY;
    const halfW = flankX(zSeam, ty);
    const row: Vec3[] = [];
    for (let c = 0; c <= colsX; c++) {
      const tx = (c / colsX) * 2 - 1;
      const x = tx * halfW;
      const y = lerp(yBotSeam, deckY(x, zSeam), ty);
      const planCurve = Math.pow(Math.cos(tx * Math.PI * 0.5), 0.72);
      const vertCurve = 0.65 + 0.35 * Math.sin(ty * Math.PI);
      const topBlend = lerp(1.0, 0.38, Math.pow(ty, 2.2));
      row.push([x, y, zSeam + dirZ * noseBulge * planCurve * vertCurve * topBlend]);
    }
    faceGrid.push(row);
  }

  mb.thickSurface(faceGrid, 0.032, [0, -0.1, -dirZ], !isFront);
  const topRow = faceGrid[rowsY];
  const seamRow: Vec3[] = topRow.map(([x]) => [x, deckY(x, zSeam), zSeam]);
  mb.thickSurface([seamRow, topRow], 0.022, [0, -1, 0], isFront);
  const botRow = faceGrid[0];
  const botSeamRow: Vec3[] = botRow.map(([x]) => [x, yBotSeam, zSeam]);
  mb.surfaceGrid([botSeamRow, botRow], !isFront);
  return mb;
}

interface RawCarPart {
  name: string;
  mb: MeshBuilder;
  material: Partial<ObjectMaterial>;
}

/**
 * Generates all 43 watertight parts and 42 mechanical joints for the Lumina GT Coupe standard library vehicle.
 */
export function buildLuminaGTCoupeObjects(nextId: (prefix: string) => string): SceneObject[] {
  const parts: RawCarPart[] = [];

  const paintMat: Partial<ObjectMaterial> = { color: '#cc1b24', roughness: 0.16, metalness: 0.52 };
  const carbonMat: Partial<ObjectMaterial> = { color: '#1a1e26', roughness: 0.42, metalness: 0.25 };
  const darkMetalMat: Partial<ObjectMaterial> = { color: '#282d37', roughness: 0.36, metalness: 0.72 };
  const chromeMat: Partial<ObjectMaterial> = { color: '#dce4ef', roughness: 0.14, metalness: 0.92 };
  const glassMat: Partial<ObjectMaterial> = { color: '#2b4a68', roughness: 0.06, metalness: 0.35, opacity: 0.46 };
  const leatherDark: Partial<ObjectMaterial> = { color: '#1d2027', roughness: 0.68, metalness: 0.05 };
  const leatherTan: Partial<ObjectMaterial> = { color: '#a85a2e', roughness: 0.6, metalness: 0.05 };

  // 1. Chassis & Wheel Wells
  {
    const mb = new MeshBuilder();
    mb.roundedPrism(0, 0.20, 0.0, 1.62, 0.06, 3.84, 0, 0, 0, 0.15);
    mb.roundedPrism(0, 0.31, 0.06, 0.28, 0.18, 1.62, 0, 0, 0, 0.32);
    mb.roundedPrism(0, 0.52, Z_DOOR_FRONT + 0.02, 1.56, 0.60, 0.05, 0.08, 0, 0, 0.1);
    mb.roundedPrism(0, 0.54, -0.92, 1.54, 0.56, 0.05, -0.08, 0, 0, 0.1);
    for (const s of [-1, 1]) {
      mb.roundedPrism(s * 0.85, 0.185, 0.05, 0.12, 0.075, 1.72, 0, 0, 0, 0.22);
      buildWheelArchLiner(mb, s, WHEEL_FRONT_Z);
      buildWheelArchLiner(mb, s, WHEEL_REAR_Z);
    }
    for (const fx of [-0.46, -0.18, 0.18, 0.46]) {
      mb.roundedPrism(fx, 0.22, -2.01, 0.028, 0.13, 0.28, -0.16, 0, 0, 0.2);
    }
    parts.push({ name: 'Car_Chassis_And_WheelWells', mb, material: carbonMat });
  }

  // 2 & 3. Fenders & Rear Quarters
  parts.push({ name: 'Car_Front_Fender_L', mb: buildSculptedFenderOrQuarter(-1, Z_DOOR_FRONT, Z_NOSE, 24, true, true), material: paintMat });
  parts.push({ name: 'Car_Front_Fender_R', mb: buildSculptedFenderOrQuarter(1, Z_DOOR_FRONT, Z_NOSE, 24, true, true), material: paintMat });
  parts.push({ name: 'Car_Rear_Quarter_L', mb: buildSculptedFenderOrQuarter(-1, Z_TAIL, Z_DOOR_REAR, 24, true, true), material: paintMat });
  parts.push({ name: 'Car_Rear_Quarter_R', mb: buildSculptedFenderOrQuarter(1, Z_TAIL, Z_DOOR_REAR, 24, true, true), material: paintMat });

  // 4. Front Bumper & Splitter
  parts.push({ name: 'Car_Front_Bumper', mb: buildWraparoundBumper(true), material: paintMat });
  {
    const mb = new MeshBuilder();
    const rings: Vec3[][] = [];
    for (let i = 0; i <= 18; i++) {
      const tx = (i / 18) * 2 - 1;
      const x = tx * flankX(Z_NOSE, 0);
      const zFront = Z_NOSE + 0.27 * Math.pow(Math.cos(tx * Math.PI * 0.5), 0.72);
      rings.push([[x, 0.165, zFront], [x, 0.195, zFront - 0.01], [x, 0.195, Z_NOSE - 0.04], [x, 0.165, Z_NOSE - 0.04]]);
    }
    mb.loft(rings, true, true, true);
    for (let s = 0; s < 4; s++) {
      const y = 0.25 + s * 0.042;
      const pts: Vec3[] = [];
      for (let i = 0; i <= 12; i++) {
        const tx = (i / 12) * 2 - 1;
        pts.push([tx * 0.48, y, Z_NOSE + 0.245 * Math.pow(Math.cos(tx * Math.PI * 0.5), 0.72) + 0.008]);
      }
      mb.tube(pts, 0.011, 8);
    }
    parts.push({ name: 'Car_Front_Grille_Splitter', mb, material: carbonMat });
  }

  // 5. Rear Bumper & Exhausts
  parts.push({ name: 'Car_Rear_Bumper', mb: buildWraparoundBumper(false), material: paintMat });
  {
    const mb = new MeshBuilder();
    for (const ex of [-0.54, -0.43, 0.43, 0.54]) {
      mb.tube([[ex, 0.24, -1.72], [ex, 0.24, -2.04], [ex, 0.245, -2.14]], 0.038, 14, true);
    }
    parts.push({ name: 'Car_Exhaust_Pipes', mb, material: chromeMat });
  }

  // 6. Sculpted Hood
  {
    const mb = new MeshBuilder();
    const grid: Vec3[][] = [];
    for (let iz = 0; iz <= 16; iz++) {
      const z = lerp(Z_DOOR_FRONT, Z_NOSE, iz / 16);
      const halfW = innerDeckEdgeX(z) + 0.004;
      const row: Vec3[] = [];
      for (let ix = 0; ix <= 16; ix++) {
        const x = ((ix / 16) * 2 - 1) * halfW;
        row.push([x, deckY(x, z), z]);
      }
      grid.push(row);
    }
    mb.thickSurface(grid, 0.022, [0, -1, 0], false);
    parts.push({ name: 'Car_Hood', mb, material: paintMat });
  }

  // 7. Doors with Top Windowsill Ledge
  for (const [label, s] of [['L', -1], ['R', 1]] as const) {
    const doorMb = buildSculptedFenderOrQuarter(s, Z_DOOR_REAR, Z_DOOR_FRONT, 16, false, false);
    const sillGrid: Vec3[][] = [];
    for (let iz = 0; iz <= 16; iz++) {
      const z = lerp(Z_DOOR_REAR, Z_DOOR_FRONT, iz / 16);
      const yTop = shoulderY(z);
      sillGrid.push([
        [s * shoulderOuterX(z), yTop, z],
        [s * (shoulderOuterX(z) - 0.055), yTop + 0.004, z],
      ]);
    }
    doorMb.thickSurface(sillGrid, 0.022, [0, -1, 0], s < 0);
    parts.push({ name: `Car_Door_${label}`, mb: doorMb, material: paintMat });
  }

  // 8. Door Trim (Mirrors, Handles, Weatherstrip & Window Sash Frame)
  for (const [label, s] of [['L', -1], ['R', 1]] as const) {
    const mb = new MeshBuilder();
    const baseX = s * shoulderOuterX(0.58);
    mb.tube([[baseX, 0.84, 0.58], [baseX + s * 0.11, 0.90, 0.54], [baseX + s * 0.17, 0.92, 0.51]], 0.02, 10);
    mb.ellipsoid(baseX + s * 0.19, 0.93, 0.49, 0.09, 0.05, 0.07, 14, 10);
    mb.roundedPrism(s * (flankX(-0.24, 0.86) + 0.01), 0.77, -0.24, 0.032, 0.032, 0.15, 0, 0, 0, 0.35);

    const beltPts: Vec3[] = [];
    for (let i = 0; i <= 14; i++) {
      const z = lerp(Z_DOOR_REAR + 0.005, Z_DOOR_FRONT - 0.015, i / 14);
      beltPts.push([s * (greenhouseHalfW(z, 0) - 0.005), shoulderY(z) + 0.006, z]);
    }
    mb.tube(beltPts, 0.012, 8);

    const frontSash: Vec3[] = [];
    const rearSash: Vec3[] = [];
    for (let i = 0; i <= 8; i++) {
      const ty = i / 8;
      const zF = lerp(Z_DOOR_FRONT - 0.04, Z_ROOF_FRONT - 0.03, ty);
      const xF = s * (greenhouseHalfW(zF, ty) - 0.005);
      frontSash.push([xF, lerp(shoulderY(zF) + 0.005, roofCrownY(xF, clamp(zF, Z_ROOF_REAR, Z_ROOF_FRONT)) - 0.022, ty), zF]);

      const zB = lerp(Z_DOOR_REAR + 0.005, Z_DOOR_REAR + 0.042, ty);
      const xB = s * (greenhouseHalfW(zB, ty) - 0.005);
      rearSash.push([xB, lerp(shoulderY(zB) + 0.005, roofCrownY(xB, clamp(zB, Z_ROOF_REAR, Z_ROOF_FRONT)) - 0.022, ty), zB]);
    }
    const topSash: Vec3[] = [];
    for (let i = 0; i <= 10; i++) {
      const z = lerp(Z_DOOR_REAR + 0.042, Z_ROOF_FRONT - 0.03, i / 10);
      const x = s * (greenhouseHalfW(z, 1) - 0.005);
      topSash.push([x, roofCrownY(x, clamp(z, Z_ROOF_REAR, Z_ROOF_FRONT)) - 0.022, z]);
    }
    mb.tube(frontSash, 0.009, 8);
    mb.tube(topSash, 0.009, 8);
    mb.tube(rearSash, 0.009, 8);
    parts.push({ name: `Car_Door_Trim_${label}`, mb, material: carbonMat });
  }

  // 9. Roof & A/B/C Pillars
  {
    const mb = new MeshBuilder();
    const roofGrid: Vec3[][] = [];
    for (let iz = 0; iz <= 12; iz++) {
      const z = lerp(Z_ROOF_REAR, Z_ROOF_FRONT, iz / 12);
      const rw = greenhouseHalfW(z, 1);
      const row: Vec3[] = [];
      for (let ix = 0; ix <= 12; ix++) {
        const x = ((ix / 12) * 2 - 1) * rw;
        row.push([x, roofCrownY(x, z), z]);
      }
      roofGrid.push(row);
    }
    mb.thickSurface(roofGrid, 0.028, [0, -1, 0], false);

    const addPillarRibbon = (
      sideSign: number,
      zBotFront: number,
      zBotBack: number,
      zTopFront: number,
      zTopBack: number,
      extendIntoBody = 0.04
    ) => {
      const grid: Vec3[][] = [];
      for (let r = 0; r <= 8; r++) {
        const ty = r / 8;
        const zF = lerp(zBotFront, zTopFront, ty);
        const zB = lerp(zBotBack, zTopBack, ty);
        const row: Vec3[] = [];
        for (let c = 0; c <= 2; c++) {
          const z = lerp(zB, zF, c / 2);
          const x = sideSign * greenhouseHalfW(z, ty);
          const yBot = shoulderY(z) - extendIntoBody;
          const yTop = roofCrownY(x, clamp(z, Z_ROOF_REAR, Z_ROOF_FRONT));
          row.push([x, lerp(yBot, yTop, ty), z]);
        }
        grid.push(row);
      }
      mb.thickSurface(grid, 0.034, [-sideSign * 0.85, -0.35, 0], sideSign < 0);
    };

    for (const s of [-1, 1]) {
      addPillarRibbon(s, Z_DOOR_FRONT + 0.03, Z_DOOR_FRONT - 0.06, Z_ROOF_FRONT + 0.02, Z_ROOF_FRONT - 0.07, 0.06);
      addPillarRibbon(s, Z_DOOR_REAR - 0.005, Z_DOOR_REAR - 0.095, Z_DOOR_REAR + 0.04, Z_DOOR_REAR - 0.05, 0.07);
      addPillarRibbon(s, -1.16, Z_TRUNK_FRONT - 0.04, Z_ROOF_REAR + 0.14, Z_ROOF_REAR - 0.02, 0.06);

      const railGrid: Vec3[][] = [];
      for (let iz = 0; iz <= 12; iz++) {
        const z = lerp(Z_ROOF_REAR, Z_ROOF_FRONT, iz / 12);
        const xTop = s * greenhouseHalfW(z, 1.0);
        const xBot = s * greenhouseHalfW(z, 0.88);
        const yTop = roofCrownY(xTop, z);
        railGrid.push([[xBot, yTop - 0.055, z], [xTop, yTop, z]]);
      }
      mb.thickSurface(railGrid, 0.028, [-s, -0.2, 0], s < 0);
    }

    const cowlGrid: Vec3[][] = [];
    for (let r = 0; r <= 3; r++) {
      const z = lerp(Z_DOOR_FRONT - 0.08, Z_DOOR_FRONT + 0.02, r / 3);
      const hw = shoulderOuterX(z);
      const row: Vec3[] = [];
      for (let c = 0; c <= 14; c++) {
        const x = ((c / 14) * 2 - 1) * hw;
        row.push([x, deckY(x, z) - 0.008, z]);
      }
      cowlGrid.push(row);
    }
    mb.thickSurface(cowlGrid, 0.02, [0, -1, 0], false);
    parts.push({ name: 'Car_Roof_And_Pillars', mb, material: paintMat });
  }

  // 10. Trunk Lid
  {
    const mb = new MeshBuilder();
    const grid: Vec3[][] = [];
    for (let iz = 0; iz <= 12; iz++) {
      const z = lerp(Z_TAIL, Z_TRUNK_FRONT, iz / 12);
      const halfW = innerDeckEdgeX(z) + 0.006;
      const row: Vec3[] = [];
      for (let ix = 0; ix <= 14; ix++) {
        const x = ((ix / 14) * 2 - 1) * halfW;
        row.push([x, deckY(x, z), z]);
      }
      grid.push(row);
    }
    mb.thickSurface(grid, 0.022, [0, -1, 0], false);
    parts.push({ name: 'Car_Trunk_Lid', mb, material: paintMat });
  }

  // 11. Rear Spoiler
  {
    const mb = new MeshBuilder();
    const wingGrid: Vec3[][] = [];
    for (let iz = 0; iz <= 5; iz++) {
      const tz = iz / 5;
      const z = lerp(-2.05, -1.80, tz);
      const row: Vec3[] = [];
      for (let ix = 0; ix <= 16; ix++) {
        const tx = (ix / 16) * 2 - 1;
        row.push([tx * 0.78, 0.99 + Math.sin(tz * Math.PI) * 0.02 + Math.abs(tx) * 0.02, z - Math.abs(tx) * 0.045]);
      }
      wingGrid.push(row);
    }
    mb.thickSurface(wingGrid, 0.016, [0, -1, 0], false);
    for (const sx of [-0.38, 0.38]) {
      mb.tube([[sx, deckY(sx, -1.84) - 0.01, -1.84], [sx, 0.99, -1.93]], 0.022, 10);
    }
    parts.push({ name: 'Car_Rear_Spoiler', mb, material: carbonMat });
  }

  // 12. Trunk Interior
  {
    const mb = new MeshBuilder();
    mb.roundedPrism(0, 0.28, -1.46, 1.12, 0.04, 0.90, 0, 0, 0, 0.12);
    mb.roundedPrism(-0.56, 0.48, -1.46, 0.04, 0.36, 0.88, 0, 0, 0, 0.12);
    mb.roundedPrism(0.56, 0.48, -1.46, 0.04, 0.36, 0.88, 0, 0, 0, 0.12);
    const spareProf: Vec2[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      spareProf.push([Math.sin(a) * 0.08, 0.21 + Math.cos(a) * 0.08]);
    }
    mb.lathe(spareProf, 22, 'y', [0, 0.38, -1.48], true);
    mb.tube([[-0.54, 0.62, -1.28], [0, 0.65, -1.28], [0.54, 0.62, -1.28]], 0.018, 10);
    parts.push({ name: 'Car_Trunk_Interior', mb, material: leatherDark });
  }

  // 13. Glass (Fixed Windshield/Rear/Quarter + Movable Door Windows)
  {
    const mb = new MeshBuilder();
    const wsGrid: Vec3[][] = [];
    for (let r = 0; r <= 8; r++) {
      const ty = r / 8;
      const zBase = lerp(Z_DOOR_FRONT - 0.01, Z_ROOF_FRONT + 0.01, ty);
      const hw = greenhouseHalfW(zBase, ty) - 0.005;
      const row: Vec3[] = [];
      for (let c = 0; c <= 14; c++) {
        const tx = (c / 14) * 2 - 1;
        const x = tx * hw;
        const curveZ = (1 - tx * tx) * 0.06 * Math.sin(ty * Math.PI);
        row.push([x, lerp(deckY(x, zBase), roofCrownY(x, Z_ROOF_FRONT), ty), zBase + curveZ]);
      }
      wsGrid.push(row);
    }
    mb.surfaceGrid(wsGrid, false);

    const rwGrid: Vec3[][] = [];
    for (let r = 0; r <= 8; r++) {
      const ty = r / 8;
      const zBase = lerp(Z_TRUNK_FRONT - 0.01, Z_ROOF_REAR + 0.01, ty);
      const hw = greenhouseHalfW(zBase, ty) - 0.005;
      const row: Vec3[] = [];
      for (let c = 0; c <= 14; c++) {
        const x = ((c / 14) * 2 - 1) * hw;
        row.push([x, lerp(deckY(x, Z_TRUNK_FRONT), roofCrownY(x, Z_ROOF_REAR), ty), zBase]);
      }
      rwGrid.push(row);
    }
    mb.surfaceGrid(rwGrid, true);

    for (const s of [-1, 1]) {
      const qGrid: Vec3[][] = [];
      for (let r = 0; r <= 5; r++) {
        const ty = r / 5;
        const zFront = lerp(Z_DOOR_REAR - 0.08, Z_DOOR_REAR - 0.03, ty);
        const zBack = lerp(-1.18, Z_ROOF_REAR + 0.10, ty);
        const row: Vec3[] = [];
        for (let c = 0; c <= 6; c++) {
          const z = lerp(zBack, zFront, c / 6);
          const x = s * (greenhouseHalfW(z, ty) - 0.005);
          row.push([x, lerp(shoulderY(z) - 0.03, roofCrownY(x, clamp(z, Z_ROOF_REAR, Z_ROOF_FRONT)) - 0.015, ty), z]);
        }
        qGrid.push(row);
      }
      mb.surfaceGrid(qGrid, s < 0);
    }
    parts.push({ name: 'Car_Windshield_RearGlass', mb, material: glassMat });

    for (const [label, s] of [['L', -1], ['R', 1]] as const) {
      const dwMb = new MeshBuilder();
      const swGrid: Vec3[][] = [];
      for (let r = 0; r <= 6; r++) {
        const ty = r / 6;
        const zFront = lerp(Z_DOOR_FRONT - 0.04, Z_ROOF_FRONT - 0.03, ty);
        const zBack = lerp(Z_DOOR_REAR + 0.005, Z_DOOR_REAR + 0.042, ty);
        const row: Vec3[] = [];
        for (let c = 0; c <= 10; c++) {
          const z = lerp(zBack, zFront, c / 10);
          const x = s * (greenhouseHalfW(z, ty) - 0.005);
          row.push([x, lerp(shoulderY(z) - 0.045, roofCrownY(x, clamp(z, Z_ROOF_REAR, Z_ROOF_FRONT)) - 0.022, ty), z]);
        }
        swGrid.push(row);
      }
      dwMb.thickSurface(swGrid, 0.008, [-s, 0, 0], s < 0);
      parts.push({ name: `Car_Door_Window_${label}`, mb: dwMb, material: glassMat });
    }
  }

  // 14. Dashboard & Gear Lever
  {
    const mb = new MeshBuilder();
    const dashRings: Vec3[][] = [];
    for (let i = 0; i <= 14; i++) {
      const tx = (i / 14) * 2 - 1;
      const x = tx * 0.72;
      const zCurve = 0.64 + Math.cos(tx * Math.PI * 0.5) * 0.065;
      const binnacle = Math.exp(-Math.pow((tx + 0.48) / 0.24, 2)) * 0.08;
      dashRings.push([
        [x, 0.60, zCurve - 0.15],
        [x, 0.76 + binnacle, zCurve - 0.11],
        [x, 0.79 + binnacle * 0.5, zCurve + 0.11],
        [x, 0.54, zCurve + 0.09],
      ]);
    }
    mb.loft(dashRings, true, true, true);
    mb.roundedPrism(0, 0.50, 0.34, 0.24, 0.26, 0.44, -0.45, 0, 0, 0.2);
    mb.roundedPrism(0, 0.75, 0.54, 0.25, 0.14, 0.024, -0.18, 0, 0, 0.12);
    for (const px of [-0.46, -0.36, -0.26]) mb.roundedPrism(px, 0.31, 0.68, 0.05, 0.10, 0.02, -0.35, 0, 0, 0.15);
    parts.push({ name: 'Interior_Dashboard', mb, material: leatherDark });

    const leverMb = new MeshBuilder();
    leverMb.tube([[0, 0.40, 0.20], [0, 0.56, 0.17]], 0.013, 10);
    leverMb.ellipsoid(0, 0.58, 0.17, 0.028, 0.032, 0.028, 12, 8);
    parts.push({ name: 'Interior_Gear_Lever', mb: leverMb, material: chromeMat });
  }

  // 15. Steering Wheel
  {
    const mb = new MeshBuilder();
    const cx = -0.36, cy = 0.72, cz = 0.42, tilt = 0.32, R = 0.16;
    const pts: Vec3[] = [];
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const lx = Math.cos(a) * R, ly = Math.sin(a) * R;
      pts.push([cx + lx, cy + ly * Math.cos(tilt), cz + ly * Math.sin(tilt)]);
    }
    mb.tube(pts, 0.017, 10, false);
    mb.ellipsoid(cx, cy, cz, 0.052, 0.05, 0.032, 14, 10);
    mb.tube([[cx, cy, cz], [cx, cy + 0.04, cz + 0.22]], 0.024, 10);
    for (const ang of [Math.PI, 0, -Math.PI * 0.5]) {
      const lx = Math.cos(ang) * R, ly = Math.sin(ang) * R;
      mb.tube([[cx, cy, cz], [cx + lx, cy + ly * Math.cos(tilt), cz + ly * Math.sin(tilt)]], 0.012, 8);
    }
    parts.push({ name: 'Interior_Steering_Wheel', mb, material: darkMetalMat });
  }

  // 16. Bucket Seats & Rear Bench
  const buildBucketSeat = (sx: number, sz: number) => {
    const mb = new MeshBuilder();
    const cushRings: Vec3[][] = [];
    for (let i = 0; i <= 8; i++) {
      const tx = (i / 8) * 2 - 1;
      const x = sx + tx * 0.23;
      const bolster = Math.pow(Math.abs(tx), 2.2) * 0.062;
      cushRings.push([
        [x, 0.29, sz - 0.22],
        [x, 0.37 + bolster, sz - 0.20],
        [x, 0.40 + bolster, sz + 0.23],
        [x, 0.30, sz + 0.21],
      ]);
    }
    mb.loft(cushRings, true, true, true);
    const backRings: Vec3[][] = [];
    for (let r = 0; r <= 10; r++) {
      const tr = r / 10;
      const y = lerp(0.35, 1.02, tr);
      const z = sz - 0.18 - tr * 0.19 - Math.sin(tr * Math.PI) * 0.03;
      const halfW = tr > 0.78 ? lerp(0.21, 0.115, (tr - 0.78) / 0.22) : 0.23 - tr * 0.02;
      const ring: Vec3[] = [];
      for (let c = 0; c <= 8; c++) {
        const tc = (c / 8) * 2 - 1;
        ring.push([sx + tc * halfW, y, z + Math.pow(Math.abs(tc), 2.2) * 0.08 * (1 - smoothstep(0.72, 1, tr))]);
      }
      backRings.push(ring);
    }
    mb.thickSurface(backRings, 0.06, [0, -0.15, -1], false);
    return mb;
  };
  parts.push({ name: 'Interior_Seat_Driver', mb: buildBucketSeat(-0.37, -0.06), material: leatherTan });
  parts.push({ name: 'Interior_Seat_Passenger', mb: buildBucketSeat(0.37, -0.06), material: leatherTan });
  {
    const mb = new MeshBuilder();
    mb.roundedPrism(0, 0.37, -0.68, 1.22, 0.13, 0.36, 0.06, 0, 0, 0.28);
    mb.roundedPrism(0, 0.62, -0.84, 1.20, 0.40, 0.11, -0.24, 0, 0, 0.26);
    parts.push({ name: 'Interior_Rear_Seats', mb, material: leatherTan });
  }

  // 17. V8 Engine Bay
  {
    const mb = new MeshBuilder();
    mb.roundedPrism(0, 0.39, 1.28, 0.32, 0.22, 0.56, 0, 0, 0, 0.2);
    for (const s of [-1, 1]) mb.roundedPrism(s * 0.16, 0.50, 1.28, 0.20, 0.18, 0.54, 0, 0, -s * 0.56, 0.18);
    for (const [px, py, pr] of [[0, 0.36, 0.065], [-0.13, 0.48, 0.045], [0.13, 0.47, 0.05]]) {
      mb.lathe([[0, 0], [0, pr], [0.032, pr], [0.032, 0]], 16, 'z', [px, py, 1.56]);
    }
    parts.push({ name: 'Engine_V8_Block', mb, material: chromeMat });
  }
  {
    const mb = new MeshBuilder();
    for (const s of [-1, 1]) mb.roundedPrism(s * 0.22, 0.56, 1.28, 0.15, 0.065, 0.52, 0, 0, -s * 0.56, 0.25);
    mb.tube([[-0.56, 0.59, 1.30], [-0.30, 0.635, 1.29], [0, 0.645, 1.28], [0.30, 0.635, 1.29], [0.56, 0.59, 1.30]], 0.016, 10);
    parts.push({ name: 'Engine_ValveCovers_StrutBar', mb, material: { color: '#d91e2a', roughness: 0.24, metalness: 0.65 } });
  }
  {
    const mb = new MeshBuilder();
    mb.roundedPrism(0, 0.60, 1.26, 0.22, 0.075, 0.46, 0, 0, 0, 0.35);
    for (let i = 0; i < 4; i++) {
      const rz = 1.08 + i * 0.118;
      for (const s of [-1, 1]) {
        mb.tube([[0, 0.61, rz], [s * 0.11, 0.635, rz], [s * 0.19, 0.56, rz]], 0.02, 8);
        mb.tube([[s * 0.26, 0.47, rz], [s * 0.33, 0.42, rz - 0.04], [s * 0.24, 0.29, 0.94]], 0.018, 8);
      }
    }
    mb.tube([[0, 0.58, 1.49], [0.12, 0.53, 1.62], [0.24, 0.47, 1.68]], 0.032, 12);
    mb.lathe([[0, 0.036], [0.12, 0.062], [0.13, 0]], 16, 'x', [0.24, 0.47, 1.68]);
    parts.push({ name: 'Engine_Intake_Headers', mb, material: darkMetalMat });
  }
  {
    const mb = new MeshBuilder();
    mb.roundedPrism(0, 0.38, 1.78, 0.78, 0.28, 0.055, -0.22, 0, 0, 0.12);
    for (const fx of [-0.19, 0.19]) {
      const ring: Vec3[] = [];
      for (let k = 0; k <= 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        ring.push([fx + Math.cos(a) * 0.11, 0.38 + Math.sin(a) * 0.11, 1.73]);
      }
      mb.tube(ring, 0.014, 8, false);
    }
    mb.tube([[-0.11, 0.54, 1.52], [-0.20, 0.52, 1.66], [-0.28, 0.46, 1.76]], 0.02, 10);
    mb.roundedPrism(-0.46, 0.44, 0.98, 0.20, 0.17, 0.24, 0, 0, 0, 0.12);
    mb.ellipsoid(0.45, 0.48, 1.00, 0.08, 0.075, 0.08, 12, 8);
    parts.push({ name: 'Engine_Radiator_Battery', mb, material: carbonMat });
  }

  // 18. 4 Multi-Part Wheels + Calipers
  const wheelDefs = [
    { id: 'FL', x: -WHEEL_TRACK_X, z: WHEEL_FRONT_Z, s: -1 },
    { id: 'FR', x: WHEEL_TRACK_X, z: WHEEL_FRONT_Z, s: 1 },
    { id: 'RL', x: -WHEEL_TRACK_X, z: WHEEL_REAR_Z, s: -1 },
    { id: 'RR', x: WHEEL_TRACK_X, z: WHEEL_REAR_Z, s: 1 },
  ];
  const tw = 0.132, rimR = 0.225;
  const tireProf: Vec2[] = [
    [-tw * 0.88, rimR], [-tw, rimR + 0.035], [-tw * 1.02, rimR + 0.08], [-tw * 0.85, WHEEL_R],
    [0, WHEEL_R + 0.008], [tw * 0.85, WHEEL_R], [tw * 1.02, rimR + 0.08], [tw, rimR + 0.035], [tw * 0.88, rimR],
  ];
  const barrelProf: Vec2[] = [[-0.105, rimR - 0.015], [-0.105, rimR + 0.005], [0.105, rimR + 0.005], [0.105, rimR - 0.015]];
  const discProf: Vec2[] = [[-0.012, 0.05], [-0.012, 0.175], [0.012, 0.175], [0.012, 0.05]];

  for (const w of wheelDefs) {
    const tireMb = new MeshBuilder();
    tireMb.lathe(tireProf, 32, 'x', [w.x, WHEEL_R, w.z], true);
    parts.push({ name: `Wheel_${w.id}_Tire`, mb: tireMb, material: { color: '#171a20', roughness: 0.82, metalness: 0.05 } });

    const rimMb = new MeshBuilder();
    rimMb.lathe(barrelProf, 28, 'x', [w.x, WHEEL_R, w.z], true);
    rimMb.ellipsoid(w.x + w.s * 0.04, WHEEL_R, w.z, 0.042, 0.06, 0.06, 14, 8);
    for (let k = 0; k < 5; k++) {
      const baseA = (k / 5) * Math.PI * 2;
      for (const off of [-0.14, 0.14]) {
        const a = baseA + off;
        rimMb.tube(
          [
            [w.x + w.s * 0.035, WHEEL_R + Math.cos(a) * 0.045, w.z + Math.sin(a) * 0.045],
            [w.x + w.s * 0.072, WHEEL_R + Math.cos(a) * 0.13, w.z + Math.sin(a) * 0.13],
            [w.x + w.s * 0.092, WHEEL_R + Math.cos(a) * (rimR - 0.015), w.z + Math.sin(a) * (rimR - 0.015)],
          ],
          0.013,
          8
        );
      }
    }
    rimMb.lathe(discProf, 24, 'x', [w.x - w.s * 0.02, WHEEL_R, w.z], true);
    parts.push({ name: `Wheel_${w.id}_Rim`, mb: rimMb, material: chromeMat });
  }
  {
    const mb = new MeshBuilder();
    for (const w of wheelDefs) {
      mb.roundedPrism(w.x - w.s * 0.02, WHEEL_R + 0.04, w.z + (w.z > 0 ? -0.14 : 0.14), 0.058, 0.12, 0.072, 0, 0, 0, 0.25);
    }
    parts.push({ name: 'Wheels_Brake_Calipers_4x', mb, material: { color: '#e61c28', roughness: 0.25, metalness: 0.45 } });
  }

  // 19 & 20. Headlights & Taillights
  {
    const bezelMb = new MeshBuilder();
    const ledMb = new MeshBuilder();
    for (const s of [-1, 1]) {
      const bezelGrid: Vec3[][] = [];
      for (let r = 0; r <= 6; r++) {
        const tr = r / 6;
        const z = lerp(1.98, 1.72, tr);
        const outerEdge = shoulderOuterX(Math.min(z, Z_NOSE)) - 0.015;
        const innerEdge = lerp(0.45, outerEdge - 0.12, Math.pow(tr, 0.85));
        const row: Vec3[] = [];
        for (let c = 0; c <= 6; c++) {
          const tc = c / 6;
          const absX = lerp(innerEdge, outerEdge, tc);
          const zCurve = z + (1 - tr) * (1 - tc) * 0.06;
          row.push([s * absX, deckY(absX, Math.min(zCurve, Z_NOSE)) + Math.sin(tc * Math.PI) * Math.sin(tr * Math.PI) * 0.012 + 0.004, zCurve]);
        }
        bezelGrid.push(row);
      }
      bezelMb.thickSurface(bezelGrid, 0.018, [0, -1, 0], s < 0);

      const drlPts: Vec3[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const z = lerp(1.98, 1.75, t);
        const absX = lerp(0.48, shoulderOuterX(Math.min(z, Z_NOSE)) - 0.04, t);
        const zCurve = z + (1 - t) * 0.045;
        drlPts.push([s * absX, deckY(absX, Math.min(zCurve, Z_NOSE)) + 0.008, zCurve]);
      }
      ledMb.tube(drlPts, 0.011, 8, true);
      for (const [pz, px] of [[1.93, 0.56], [1.85, 0.65]]) {
        ledMb.ellipsoid(s * px, deckY(px, pz) + 0.004, pz, 0.036, 0.016, 0.036, 12, 8);
      }
    }
    parts.push({ name: 'Car_Headlight_Bezels', mb: bezelMb, material: carbonMat });
    parts.push({
      name: 'Car_Headlights',
      mb: ledMb,
      material: { color: '#eefaff', roughness: 0.06, metalness: 0.1, emissive: '#cceeff', emissiveIntensity: 1.9 },
    });
  }
  {
    const mb = new MeshBuilder();
    const tailPts: Vec3[] = [];
    const ty = 0.80;
    const halfW = flankX(Z_TAIL, ty) * 0.90;
    for (let i = 0; i <= 20; i++) {
      const tx = (i / 20) * 2 - 1;
      const x = tx * halfW;
      const z = Z_TAIL - 0.18 * Math.pow(Math.cos(tx * Math.PI * 0.5), 0.72) * (0.65 + 0.35 * Math.sin(ty * Math.PI)) * lerp(1.0, 0.38, Math.pow(ty, 2.2)) - 0.012;
      tailPts.push([x, lerp(lowerEdgeY(Z_TAIL, false), deckY(x, Z_TAIL), ty), z]);
    }
    mb.tube(tailPts, 0.024, 10, true);
    parts.push({
      name: 'Car_Taillights',
      mb,
      material: { color: '#ff2436', roughness: 0.12, metalness: 0.1, emissive: '#ff1528', emissiveIntensity: 2.0 },
    });
  }

  // Convert parts to SceneObject[]
  const nameToId = new Map<string, string>();
  const sceneObjects: SceneObject[] = parts.map((p) => {
    const id = nextId('obj');
    nameToId.set(p.name, id);
    return {
      id,
      name: p.name,
      primitive: 'box',
      segments: 1,
      customMesh: { positions: p.mb.positions, uvs: p.mb.uvs },
      modifiers: [],
      visible: true,
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      material: {
        color: p.material.color ?? '#b8bec8',
        roughness: p.material.roughness ?? 0.4,
        metalness: p.material.metalness ?? 0.2,
        emissive: p.material.emissive ?? '#000000',
        emissiveIntensity: p.material.emissiveIntensity ?? 0,
        opacity: p.material.opacity ?? 1,
        wireframe: false,
        flatShading: false,
        textureId: null,
        shaderId: null,
      },
      collider: { type: 'box', bodyType: 'dynamic' },
      joint: { ...DEFAULT_JOINT },
    };
  });

  // Wire all 42 mechanical joints by ID
  const byName = (n: string) => nameToId.get(n) ?? null;
  const setJoint = (name: string, patch: Partial<ObjectJoint>) => {
    const target = sceneObjects.find((o) => o.name === name);
    if (target) target.joint = { ...DEFAULT_JOINT, ...patch };
  };

  const rootId = byName('Car_Chassis_And_WheelWells');
  const staticWelds = [
    'Car_Front_Fender_L', 'Car_Front_Fender_R', 'Car_Rear_Quarter_L', 'Car_Rear_Quarter_R',
    'Car_Front_Bumper', 'Car_Front_Grille_Splitter', 'Car_Rear_Bumper', 'Car_Exhaust_Pipes',
    'Car_Roof_And_Pillars', 'Car_Trunk_Interior', 'Car_Windshield_RearGlass',
    'Interior_Dashboard', 'Interior_Seat_Driver', 'Interior_Seat_Passenger', 'Interior_Rear_Seats',
    'Engine_V8_Block', 'Engine_ValveCovers_StrutBar', 'Engine_Intake_Headers', 'Engine_Radiator_Battery',
    'Wheels_Brake_Calipers_4x', 'Car_Headlight_Bezels', 'Car_Headlights', 'Car_Taillights',
  ];
  for (const wName of staticWelds) {
    setJoint(wName, { type: 'weld', parentId: rootId });
  }

  setJoint('Car_Hood', {
    type: 'hinge', parentId: rootId,
    anchor: { x: 0, y: 0.87, z: Z_DOOR_FRONT }, axis: { x: -1, y: 0, z: 0 }, minLimit: 0, maxLimit: 52,
  });

  setJoint('Car_Door_L', {
    type: 'hinge', parentId: rootId,
    anchor: { x: -0.83, y: 0.55, z: Z_DOOR_FRONT - 0.02 }, axis: { x: 0, y: 1, z: 0 }, minLimit: 0, maxLimit: 68,
  });
  setJoint('Car_Door_Window_L', { type: 'weld', parentId: byName('Car_Door_L') });
  setJoint('Car_Door_Trim_L', { type: 'weld', parentId: byName('Car_Door_L') });

  setJoint('Car_Door_R', {
    type: 'hinge', parentId: rootId,
    anchor: { x: 0.83, y: 0.55, z: Z_DOOR_FRONT - 0.02 }, axis: { x: 0, y: -1, z: 0 }, minLimit: 0, maxLimit: 68,
  });
  setJoint('Car_Door_Window_R', { type: 'weld', parentId: byName('Car_Door_R') });
  setJoint('Car_Door_Trim_R', { type: 'weld', parentId: byName('Car_Door_R') });

  setJoint('Car_Trunk_Lid', {
    type: 'hinge', parentId: rootId,
    anchor: { x: 0, y: 0.86, z: Z_TRUNK_FRONT }, axis: { x: 1, y: 0, z: 0 }, minLimit: 0, maxLimit: 58,
  });
  setJoint('Car_Rear_Spoiler', { type: 'weld', parentId: byName('Car_Trunk_Lid') });

  setJoint('Interior_Steering_Wheel', {
    type: 'hinge', parentId: rootId,
    anchor: { x: -0.36, y: 0.72, z: 0.42 }, axis: { x: 0, y: 0.31, z: 0.95 }, minLimit: -300, maxLimit: 300,
  });
  setJoint('Interior_Gear_Lever', {
    type: 'lever', parentId: rootId,
    anchor: { x: 0, y: 0.40, z: 0.20 }, axis: { x: 1, y: 0, z: 0 }, minLimit: -24, maxLimit: 24,
  });

  const steerId = byName('Interior_Steering_Wheel');
  setJoint('Wheel_FL_Tire', {
    type: 'wheel', parentId: rootId,
    anchor: { x: -WHEEL_TRACK_X, y: WHEEL_R, z: WHEEL_FRONT_Z }, axis: { x: 1, y: 0, z: 0 },
    steerAxis: { x: 0, y: 1, z: 0 }, minLimit: -35, maxLimit: 35, spinSpeed: 320,
    linkedSourceId: steerId, linkRatio: -0.115,
  });
  setJoint('Wheel_FL_Rim', { type: 'weld', parentId: byName('Wheel_FL_Tire') });

  setJoint('Wheel_FR_Tire', {
    type: 'wheel', parentId: rootId,
    anchor: { x: WHEEL_TRACK_X, y: WHEEL_R, z: WHEEL_FRONT_Z }, axis: { x: 1, y: 0, z: 0 },
    steerAxis: { x: 0, y: 1, z: 0 }, minLimit: -35, maxLimit: 35, spinSpeed: 320,
    linkedSourceId: steerId, linkRatio: -0.115,
  });
  setJoint('Wheel_FR_Rim', { type: 'weld', parentId: byName('Wheel_FR_Tire') });

  setJoint('Wheel_RL_Tire', {
    type: 'wheel', parentId: rootId,
    anchor: { x: -WHEEL_TRACK_X, y: WHEEL_R, z: WHEEL_REAR_Z }, axis: { x: 1, y: 0, z: 0 },
    steerAxis: { x: 0, y: 1, z: 0 }, minLimit: 0, maxLimit: 0, spinSpeed: 320,
  });
  setJoint('Wheel_RL_Rim', { type: 'weld', parentId: byName('Wheel_RL_Tire') });

  setJoint('Wheel_RR_Tire', {
    type: 'wheel', parentId: rootId,
    anchor: { x: WHEEL_TRACK_X, y: WHEEL_R, z: WHEEL_REAR_Z }, axis: { x: 1, y: 0, z: 0 },
    steerAxis: { x: 0, y: 1, z: 0 }, minLimit: 0, maxLimit: 0, spinSpeed: 320,
  });
  setJoint('Wheel_RR_Rim', { type: 'weld', parentId: byName('Wheel_RR_Tire') });

  return sceneObjects;
}
