import * as THREE from 'three';
import type { EditableMeshData } from './meshEditor';

export type BooleanOperation = 'union' | 'subtract' | 'intersect';

const EPSILON = 1e-5;
const COPLANAR = 0;
const FRONT = 1;
const BACK = 2;
const SPANNING = 3;

interface CSGVertex {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  uv: THREE.Vector2;
}

function cloneVertex(v: CSGVertex): CSGVertex {
  return { pos: v.pos.clone(), normal: v.normal.clone(), uv: v.uv.clone() };
}

function interpolateVertex(a: CSGVertex, b: CSGVertex, t: number): CSGVertex {
  return {
    pos: a.pos.clone().lerp(b.pos, t),
    normal: a.normal.clone().lerp(b.normal, t).normalize(),
    uv: a.uv.clone().lerp(b.uv, t),
  };
}

class CSGPlane {
  normal: THREE.Vector3;
  w: number;

  constructor(normal: THREE.Vector3, w: number) {
    this.normal = normal;
    this.w = w;
  }

  static fromPoints(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): CSGPlane | null {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const len = n.length();
    if (len < EPSILON) return null;
    n.divideScalar(len);
    return new CSGPlane(n, n.dot(a));
  }

  clone(): CSGPlane {
    return new CSGPlane(this.normal.clone(), this.w);
  }

  flip() {
    this.normal.negate();
    this.w = -this.w;
  }

  splitPolygon(
    polygon: CSGPolygon,
    coplanarFront: CSGPolygon[],
    coplanarBack: CSGPolygon[],
    front: CSGPolygon[],
    back: CSGPolygon[]
  ) {
    let polygonType = 0;
    const types: number[] = [];

    for (let i = 0; i < polygon.vertices.length; i++) {
      const t = this.normal.dot(polygon.vertices[i].pos) - this.w;
      const type = t < -EPSILON ? BACK : t > EPSILON ? FRONT : COPLANAR;
      polygonType |= type;
      types.push(type);
    }

    switch (polygonType) {
      case COPLANAR:
        (this.normal.dot(polygon.plane.normal) > 0 ? coplanarFront : coplanarBack).push(polygon);
        break;
      case FRONT:
        front.push(polygon);
        break;
      case BACK:
        back.push(polygon);
        break;
      case SPANNING: {
        const f: CSGVertex[] = [];
        const b: CSGVertex[] = [];
        for (let i = 0; i < polygon.vertices.length; i++) {
          const j = (i + 1) % polygon.vertices.length;
          const ti = types[i];
          const tj = types[j];
          const vi = polygon.vertices[i];
          const vj = polygon.vertices[j];
          if (ti !== BACK) f.push(vi);
          if (ti !== FRONT) b.push(ti !== BACK ? cloneVertex(vi) : vi);
          if ((ti | tj) === SPANNING) {
            const denom = this.normal.dot(new THREE.Vector3().subVectors(vj.pos, vi.pos));
            const t = Math.abs(denom) > 1e-8 ? (this.w - this.normal.dot(vi.pos)) / denom : 0.5;
            const v = interpolateVertex(vi, vj, Math.min(1, Math.max(0, t)));
            f.push(v);
            b.push(cloneVertex(v));
          }
        }
        if (f.length >= 3) front.push(new CSGPolygon(f));
        if (b.length >= 3) back.push(new CSGPolygon(b));
        break;
      }
    }
  }
}

class CSGPolygon {
  vertices: CSGVertex[];
  plane: CSGPlane;

  constructor(vertices: CSGVertex[]) {
    this.vertices = vertices;
    this.plane =
      CSGPlane.fromPoints(vertices[0].pos, vertices[1].pos, vertices[2].pos) ??
      new CSGPlane(new THREE.Vector3(0, 1, 0), 0);
  }

  clone(): CSGPolygon {
    return new CSGPolygon(this.vertices.map(cloneVertex));
  }

  flip() {
    this.vertices.reverse();
    for (const v of this.vertices) v.normal.negate();
    this.plane.flip();
  }
}

class BSPNode {
  plane: CSGPlane | null = null;
  front: BSPNode | null = null;
  back: BSPNode | null = null;
  polygons: CSGPolygon[] = [];

  constructor(polygons?: CSGPolygon[], depth = 0) {
    if (polygons && polygons.length > 0) {
      this.build(polygons, depth);
    }
  }

  invert() {
    for (const p of this.polygons) p.flip();
    if (this.plane) this.plane.flip();
    if (this.front) this.front.invert();
    if (this.back) this.back.invert();
    const tmp = this.front;
    this.front = this.back;
    this.back = tmp;
  }

  clipPolygons(polygons: CSGPolygon[]): CSGPolygon[] {
    if (!this.plane) return polygons.slice();
    let front: CSGPolygon[] = [];
    let back: CSGPolygon[] = [];
    for (const p of polygons) {
      this.plane.splitPolygon(p, front, back, front, back);
    }
    if (this.front) front = this.front.clipPolygons(front);
    back = this.back ? this.back.clipPolygons(back) : [];
    return front.concat(back);
  }

  clipTo(bsp: BSPNode) {
    this.polygons = bsp.clipPolygons(this.polygons);
    if (this.front) this.front.clipTo(bsp);
    if (this.back) this.back.clipTo(bsp);
  }

  allPolygons(): CSGPolygon[] {
    let result = this.polygons.slice();
    if (this.front) result = result.concat(this.front.allPolygons());
    if (this.back) result = result.concat(this.back.allPolygons());
    return result;
  }

  build(polygons: CSGPolygon[], depth = 0) {
    if (polygons.length === 0) return;
    if (depth > 48) {
      this.polygons.push(...polygons);
      return;
    }
    if (!this.plane) {
      // Pick middle polygon as pivot to avoid worst-case degenerate trees
      this.plane = polygons[Math.floor(polygons.length / 2)].plane.clone();
    }
    const front: CSGPolygon[] = [];
    const back: CSGPolygon[] = [];
    for (const p of polygons) {
      this.plane.splitPolygon(p, this.polygons, this.polygons, front, back);
    }
    if (front.length > 0) {
      if (!this.front) this.front = new BSPNode();
      this.front.build(front, depth + 1);
    }
    if (back.length > 0) {
      if (!this.back) this.back = new BSPNode();
      this.back.build(back, depth + 1);
    }
  }
}

function editableMeshToPolygons(
  data: EditableMeshData,
  transform?: THREE.Matrix4
): CSGPolygon[] {
  const polys: CSGPolygon[] = [];
  const triCount = Math.floor(data.positions.length / 9);
  for (let i = 0; i < triCount; i++) {
    const bp = i * 9;
    const bu = i * 6;
    const a = new THREE.Vector3(data.positions[bp], data.positions[bp + 1], data.positions[bp + 2]);
    const b = new THREE.Vector3(data.positions[bp + 3], data.positions[bp + 4], data.positions[bp + 5]);
    const c = new THREE.Vector3(data.positions[bp + 6], data.positions[bp + 7], data.positions[bp + 8]);

    if (transform) {
      a.applyMatrix4(transform);
      b.applyMatrix4(transform);
      c.applyMatrix4(transform);
    }

    const plane = CSGPlane.fromPoints(a, b, c);
    if (!plane) continue;

    const verts: CSGVertex[] = [
      { pos: a, normal: plane.normal.clone(), uv: new THREE.Vector2(data.uvs[bu], data.uvs[bu + 1]) },
      { pos: b, normal: plane.normal.clone(), uv: new THREE.Vector2(data.uvs[bu + 2], data.uvs[bu + 3]) },
      { pos: c, normal: plane.normal.clone(), uv: new THREE.Vector2(data.uvs[bu + 4], data.uvs[bu + 5]) },
    ];
    polys.push(new CSGPolygon(verts));
  }
  return polys;
}

function polygonsToEditableMesh(polygons: CSGPolygon[]): EditableMeshData {
  const positions: number[] = [];
  const uvs: number[] = [];

  for (const poly of polygons) {
    for (let i = 2; i < poly.vertices.length; i++) {
      const a = poly.vertices[0];
      const b = poly.vertices[i - 1];
      const c = poly.vertices[i];
      positions.push(
        a.pos.x, a.pos.y, a.pos.z,
        b.pos.x, b.pos.y, b.pos.z,
        c.pos.x, c.pos.y, c.pos.z
      );
      uvs.push(a.uv.x, a.uv.y, b.uv.x, b.uv.y, c.uv.x, c.uv.y);
    }
  }

  return { positions, uvs };
}

/**
 * Performs Boolean CSG (union / subtract / intersect) between meshA (in host local space)
 * and meshB (transformed by relativeMatrix into host local space).
 */
export function evaluateBooleanCSG(
  meshA: EditableMeshData,
  meshB: EditableMeshData,
  operation: BooleanOperation,
  meshBRelativeMatrix?: THREE.Matrix4
): EditableMeshData {
  const polysA = editableMeshToPolygons(meshA);
  const polysB = editableMeshToPolygons(meshB, meshBRelativeMatrix);

  if (polysA.length === 0 || polysB.length === 0) return meshA;
  // Guard against extreme polygon counts stalling UI thread
  if (polysA.length + polysB.length > 4000) return meshA;

  const a = new BSPNode(polysA);
  const b = new BSPNode(polysB);

  if (operation === 'union') {
    a.clipTo(b);
    b.clipTo(a);
    b.invert();
    b.clipTo(a);
    b.invert();
    a.build(b.allPolygons());
    return polygonsToEditableMesh(a.allPolygons());
  }

  if (operation === 'subtract') {
    a.invert();
    a.clipTo(b);
    b.clipTo(a);
    b.invert();
    b.clipTo(a);
    b.invert();
    a.build(b.allPolygons());
    a.invert();
    return polygonsToEditableMesh(a.allPolygons());
  }

  // intersect
  a.invert();
  b.clipTo(a);
  b.invert();
  a.clipTo(b);
  b.clipTo(a);
  a.build(b.allPolygons());
  a.invert();
  return polygonsToEditableMesh(a.allPolygons());
}

