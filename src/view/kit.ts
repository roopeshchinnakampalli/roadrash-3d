import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type V3 = [number, number, number];
export type Tint = THREE.ColorRepresentation;

const UP = new THREE.Vector3(0, 1, 0);

/** Collects simple coloured shapes and welds them into one mesh, so a whole bike is one draw call. */
export class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: Tint, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 = [1, 1, 1]) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
    return this.addMatrix(geo, color, m);
  }

  private addMatrix(geo: THREE.BufferGeometry, color: Tint, m: THREE.Matrix4) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(m);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }

  /** A rounded rod from a to b. */
  limb(a: V3, b: V3, r: number, color: Tint, r2 = r, seg = 10) {
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const dir = B.clone().sub(A);
    const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()), new THREE.Vector3(1, 1, 1));
    this.addMatrix(new THREE.CylinderGeometry(r2, r, dir.length(), seg, 1, true), color, m);
    this.add(new THREE.SphereGeometry(r, seg, 7), color, a);
    return this.add(new THREE.SphereGeometry(r2, seg, 7), color, b);
  }

  /** A side profile pulled out to a width. Profile x runs forward (-z), y is up. */
  slab(points: number[][], width: number, color: Tint, bevel = 0.05, at: V3 = [0, 0, 0], steps = 10) {
    const s = new THREE.Shape();
    s.moveTo(points[0][0], points[0][1]);
    for (const p of points.slice(1)) {
      if (p.length === 2) s.lineTo(p[0], p[1]);
      else s.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: steps });
    g.translate(0, 0, -width / 2);
    g.rotateY(Math.PI / 2);
    return this.add(g, color, at);
  }

  build() {
    const g = mergeGeometries(this.parts)!;
    this.parts.length = 0;
    return g;
  }
}

/** One material for everything made with a Kit. */
export const paintMaterial = (roughness = 0.55) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness });
