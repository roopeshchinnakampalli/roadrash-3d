import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BikeSpec, Frame } from '../config';
import { Kit, paintMaterial, type V3 } from './kit';

export interface Livery {
  body: number;
  trim: number;
  suit: number;
  helmet: number;
}

const RUBBER = 0x15181d;

const BODY: Record<Frame, number[][]> = {
  swoop: [[-0.98, 1.06], [-0.6, 1.14, -0.35, 0.98, -0.12, 1.0], [0.1, 1.02, 0.2, 1.24, 0.48, 1.2], [0.74, 1.16, 0.94, 0.98, 1.0, 0.8], [0.8, 0.78, 0.66, 0.7, 0.56, 0.5], [0.4, 0.38, -0.2, 0.36, -0.34, 0.5], [-0.46, 0.72, -0.7, 0.9, -0.98, 1.06]],
  scrambler: [[-0.82, 1.12], [-0.6, 1.12, -0.3, 1.06, -0.1, 1.06], [0.02, 1.26, 0.2, 1.32, 0.42, 1.28], [0.6, 1.24, 0.68, 1.12, 0.66, 1.0], [0.56, 0.8, 0.5, 0.66, 0.46, 0.54], [0.3, 0.42, -0.2, 0.42, -0.3, 0.54], [-0.36, 0.8, -0.6, 0.98, -0.82, 1.12]],
  long: [[-1.12, 1.12], [-0.8, 1.12, -0.5, 0.92, -0.16, 0.95], [0.06, 0.98, 0.2, 1.14, 0.5, 1.12], [0.86, 1.1, 1.18, 0.9, 1.24, 0.66], [1.0, 0.68, 0.8, 0.52, 0.6, 0.4], [0.3, 0.32, -0.3, 0.32, -0.42, 0.46], [-0.54, 0.7, -0.86, 0.94, -1.12, 1.12]]
};

const SEAT: Record<Frame, number[][]> = {
  swoop: [[-0.86, 1.12], [-0.6, 1.17, -0.4, 1.06, -0.14, 1.07], [-0.14, 1.02], [-0.4, 1.0, -0.6, 1.08, -0.86, 1.12]],
  scrambler: [[-0.86, 1.2], [-0.5, 1.2, -0.3, 1.15, -0.08, 1.16], [-0.08, 1.07], [-0.4, 1.06, -0.6, 1.1, -0.86, 1.13]],
  long: [[-0.9, 1.12], [-0.7, 1.14, -0.44, 1.0, -0.18, 1.02], [-0.18, 0.96], [-0.4, 0.94, -0.7, 1.05, -0.9, 1.1]]
};

export function bikeGeometry(spec: BikeSpec, livery: Livery) {
  const k = new Kit();
  const { body, trim } = livery;
  const tyre = spec.tyre;
  const front = spec.frame === 'long' ? -1.0 : -0.86;
  for (const z of [front, 0.8]) {
    k.add(new THREE.TorusGeometry(0.455 - tyre, tyre, 10, 28), RUBBER, [0, 0.455, z], [0, Math.PI / 2, 0]);
    k.add(new THREE.CylinderGeometry(0.24, 0.24, tyre * 0.96, 24), trim, [0, 0.455, z], [0, 0, Math.PI / 2]);
    k.add(new THREE.CylinderGeometry(0.13, 0.13, tyre * 1.36, 18), body, [0, 0.455, z], [0, 0, Math.PI / 2]);
  }
  k.slab(BODY[spec.frame], 0.2, body, 0.07);
  k.slab([[-0.2, 0.46], [0.1, 0.42, 0.3, 0.44, 0.42, 0.52], [0.46, 0.66, 0.3, 0.8, 0.1, 0.8], [-0.1, 0.8, -0.22, 0.66, -0.2, 0.46]], 0.36, trim, 0.04);
  k.slab(SEAT[spec.frame], 0.2, RUBBER, 0.03);
  const fork = tyre + 0.03;
  for (const x of [-1, 1]) {
    k.limb([x * fork, 0.45, front], [x * fork, 1.12, front + 0.26], 0.035, trim, 0.035, 8);
    k.limb([x * fork, 0.45, 0.8], [x * 0.12, 0.62, 0.2], 0.05, RUBBER, 0.05, 8);
    if (spec.extras.includes('pipes')) k.limb([x * 0.24, 0.56, 0.1], [x * 0.26, 0.82, 0.92], 0.05, 0xdfe5e6, 0.075, 10);
    if (spec.extras.includes('boxes')) k.add(new RoundedBoxGeometry(0.2, 0.36, 0.46, 2, 0.05), trim, [x * 0.31, 0.86, 0.72]);
  }
  k.limb([-0.36, 1.2, -0.5], [0.36, 1.2, -0.5], 0.032, RUBBER, 0.032, 8);
  if (spec.extras.includes('screen')) k.slab([[0.5, 1.16], [0.62, 1.5, 0.46, 1.62, 0.4, 1.66], [0.42, 1.5, 0.44, 1.3, 0.4, 1.18]], 0.22, 0xcfeeea, 0.02);
  if (spec.extras.includes('guard')) k.slab([[0.5, 0.92], [0.62, 1.08, 1.0, 1.1, 1.3, 0.86], [1.0, 0.98, 0.7, 0.94, 0.56, 0.88]], 0.16, body, 0.03);
  k.add(new RoundedBoxGeometry(0.24, 0.09, 0.05, 2, 0.02), 0xfff6cf, [0, 0.98, spec.frame === 'long' ? -1.16 : spec.frame === 'scrambler' ? -0.74 : -1.04]);
  return k.build();
}

const TAIL = new THREE.MeshBasicMaterial({ color: 0xffe08a });

/** Rider pose: `reach` stretches the left (-1) or right (1) arm out to shove. */
function riderGeometry(l: Livery, reach: number) {
  const k = new Kit();
  k.limb([0, 1.2, 0.32], [0, 1.62, -0.1], 0.19, l.suit, 0.23, 14);
  for (const x of [-1, 1]) {
    k.limb([0.12 * x, 1.18, 0.3], [0.3 * x, 0.95, -0.12], 0.115, l.suit, 0.095);
    k.limb([0.3 * x, 0.95, -0.12], [0.25 * x, 0.55, 0.22], 0.09, l.suit, 0.07);
    k.add(new RoundedBoxGeometry(0.12, 0.11, 0.3, 2, 0.045), RUBBER, [0.26 * x, 0.47, 0.14]);
    if (x === reach) {
      k.limb([0.24 * x, 1.68, -0.08], [0.62 * x, 1.62, 0.04], 0.085, l.suit, 0.07);
      k.limb([0.62 * x, 1.62, 0.04], [1.0 * x, 1.66, -0.14], 0.07, l.suit, 0.06);
      k.add(new THREE.SphereGeometry(0.1, 12, 9), l.trim, [1.06 * x, 1.66, -0.16]);
    } else {
      k.limb([0.22 * x, 1.66, -0.1], [0.4 * x, 1.38, -0.26], 0.085, l.suit, 0.07);
      k.limb([0.4 * x, 1.38, -0.26], [0.33 * x, 1.23, -0.5], 0.07, l.suit, 0.055);
      k.add(new THREE.SphereGeometry(0.075, 12, 9), l.trim, [0.33 * x, 1.23, -0.5]);
    }
  }
  k.add(new THREE.SphereGeometry(0.205, 22, 16), l.helmet, [0, 1.98, -0.2], [0, 0, 0], [0.95, 1, 1.12]);
  k.add(new THREE.SphereGeometry(0.207, 22, 8, Math.PI, Math.PI, 1.15, 0.6), RUBBER, [0, 1.985, -0.205], [0, 0, 0], [0.97, 1, 1.13]);
  k.add(new RoundedBoxGeometry(0.075, 0.03, 0.4, 1, 0.01), l.body, [0, 2.18, -0.17]);
  k.add(new RoundedBoxGeometry(0.34, 0.4, 0.17, 3, 0.07), l.trim, [0, 1.52, 0.2], [-0.75, 0, 0]);
  k.add(new RoundedBoxGeometry(0.36, 0.07, 0.18, 2, 0.03), l.body, [0, 1.55, 0.215], [-0.75, 0, 0]);
  return k.build();
}

const material = paintMaterial(0.42);

export class BikeModel {
  /** Placed on the ground at the bike's position and turned to its heading. */
  readonly root = new THREE.Group();
  readonly chassis = new THREE.Group();
  private readonly rider = new THREE.Group();
  private readonly poses: THREE.Mesh[] = [];
  private readonly bike: THREE.Mesh;

  constructor(spec: BikeSpec, livery: Livery, withRider = true) {
    this.bike = new THREE.Mesh(bikeGeometry(spec, livery), material);
    this.bike.castShadow = true;
    this.bike.receiveShadow = true;
    const tail = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.05, 0.04, 2, 0.02), TAIL);
    tail.position.set(0, spec.frame === 'scrambler' ? 1.13 : 1.07, spec.frame === 'long' ? 1.18 : spec.frame === 'scrambler' ? 0.9 : 1.05);
    this.chassis.add(this.bike, tail);
    if (withRider) {
      for (const reach of [0, -1, 1]) {
        const m = new THREE.Mesh(riderGeometry(livery, reach), material);
        m.castShadow = true;
        m.visible = reach === 0;
        this.poses.push(m);
        this.rider.add(m);
      }
    }
    this.root.add(this.chassis, this.rider);
  }

  setReach(reach: number) {
    const show = reach < 0 ? 1 : reach > 0 ? 2 : 0;
    this.poses.forEach((m, i) => (m.visible = i === show));
  }

  pose(lean: number, pitch: number, tuck: number) {
    this.chassis.position.set(0, 0, 0);
    this.chassis.rotation.set(pitch, 0, lean);
    this.rider.position.set(0, -tuck * 0.06, -tuck * 0.1);
    this.rider.rotation.set(pitch - tuck * 0.16, 0, lean * 1.12);
    this.rider.visible = true;
  }

  /** Bike slides on its side while the rider rolls to a stop beside it. */
  tumble(t: number, side: number) {
    const fall = Math.min(1, t * 4);
    this.chassis.rotation.set(0, t * 2.4 * side * Math.max(0, 1 - t * 0.4), side * 1.35 * fall);
    this.chassis.position.set(0, 0.16 * fall, 0);
    const roll = Math.min(t, 1.1);
    const hop = Math.max(0, Math.sin(Math.min(1, t / 0.6) * Math.PI)) * 0.9;
    const angle = -roll * 5.7;
    // Spin around the rider's middle rather than their feet.
    const mid: V3 = [0, 1.3, 0];
    const y = 0.42 + hop + (1 - fall) * 0.9;
    this.rider.rotation.set(angle, 0, 0);
    this.rider.position.set(-side * (0.5 + roll * 0.9), y - Math.cos(angle) * mid[1], -roll * 1.6 - Math.sin(angle) * mid[1]);
    this.setReach(0);
  }

  setVisible(v: boolean) {
    this.root.visible = v;
  }

  dispose() {
    this.root.removeFromParent();
    this.bike.geometry.dispose();
    this.poses.forEach((m) => m.geometry.dispose());
  }
}
