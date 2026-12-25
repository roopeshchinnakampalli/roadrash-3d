import * as THREE from 'three';
import type { Place } from '../config';
import { Course, EDGE_WIDTH, random, shoreHeight, type Item } from '../sim/course';
import { Kit, paintMaterial, type V3 } from './kit';

const CREAM = 0xfff3e2;
const CORAL = 0xff5a3c;
const BUCKET = 220;
/** Offsets from the normal waterline at which the sand has a row of points. */
const SHORE = [-6, -4, -3, -EDGE_WIDTH, -1.8, -1.2, -0.6, 0, 0.7, 2, 5, 11, 24, 48, 90];

const SKY_VERTEX = 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const SKY_FRAGMENT =
  'varying vec3 p;uniform vec3 a,b,c;void main(){float h=normalize(p).y;vec3 k=mix(c,b,smoothstep(0.,.2,h));k=mix(k,a,smoothstep(.16,.65,h));gl_FragColor=vec4(k,1.);}';

export interface Placement {
  d: number;
  x: number;
  y?: number;
  turn?: number;
  tilt?: number;
  scale: number;
  tall?: number;
}

/** The scenery for one place. Built once when the place is opened. */
export class World {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly time = { value: 0 };
  readonly squeeze = { value: 0 };
  private readonly sky: THREE.Mesh;
  private readonly sea: THREE.Mesh;
  private readonly wave = new THREE.Group();
  private readonly gulls: THREE.Mesh[] = [];
  private readonly shells: Array<{ item: Item; mesh: THREE.Mesh }> = [];
  private readonly solid = paintMaterial(0.85);
  private readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  private rain?: THREE.LineSegments;
  private lighthouse!: THREE.Group;

  constructor(readonly course: Course, readonly place: Place) {
    const p = place;
    const srgb = (c: string) => new THREE.Color(c).convertLinearToSRGB();
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(600, 32, 24),
      new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: srgb(p.top) }, b: { value: srgb(p.mid) }, c: { value: srgb(p.horizon) } }, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT })
    );
    this.sky.renderOrder = -10;
    this.sun = new THREE.DirectionalLight(p.sun, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536);
    Object.assign(this.sun.shadow.camera, { left: -22, right: 22, top: 26, bottom: -26, near: 1, far: 120 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 4;

    this.sea = new THREE.Mesh(
      new THREE.PlaneGeometry(1300, 1300),
      new THREE.MeshStandardMaterial({ color: p.sea, roughness: 0.16, metalness: 0.1, transparent: true, opacity: 0.88 })
    );
    this.sea.rotation.x = -Math.PI / 2;
    this.sea.receiveShadow = true;

    this.group.add(this.sky, this.sun, this.sun.target, this.sea, new THREE.HemisphereLight(new THREE.Color(p.mid), new THREE.Color(p.sand), 1.35));
    this.buildSand();
    this.buildFoam();
    this.buildTracks();
    this.buildFlags();
    this.buildHazards();
    this.buildScenery();
    this.buildLighthouse();
    this.buildWave();
    this.buildGulls();
  }

  at(d: number, x: number, y = 0): V3 {
    return [this.course.center(d) + x, y, -d];
  }

  private buildSand() {
    const { course, place } = this;
    const base = new THREE.Color(place.sand);
    const damp = base.clone().multiplyScalar(0.7).lerp(new THREE.Color(place.sea), 0.12);
    const deep = base.clone().lerp(new THREE.Color(place.sea), 0.35);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const cols = SHORE.length * 2 + 1;
    const step = 4;
    const from = -90;
    const to = course.length + 420;
    for (let start = from; start < to; start += 160) {
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      const rows = 160 / step + 1;
      for (let r = 0; r < rows; r++) {
        const d = start + r * step;
        const cx = course.center(d);
        const w = course.half(d);
        for (let c = 0; c < cols; c++) {
          const k = c - SHORE.length;
          const side = Math.sign(k);
          const u = k === 0 ? -w : SHORE[Math.abs(k) - 1];
          const off = k === 0 ? 0 : side * (w + u);
          // Low outer sandbars break up the open water.
          const bar = u > 8 ? 2.4 * Math.max(0, Math.sin(d * 0.031 + side * 2 + u * 0.05)) * Math.min(1, u / 24) : 0;
          pos.push(cx + off, shoreHeight(u) + bar, -d);
          const wet = u <= -EDGE_WIDTH ? 0 : Math.min(1, (u + EDGE_WIDTH) / 0.7);
          const tint = base.clone().lerp(damp, wet);
          if (u > 1) tint.lerp(deep, Math.min(1, u / 12));
          col.push(tint.r, tint.g, tint.b);
          if (r && c) {
            const i = r * cols + c;
            idx.push(i - cols - 1, i - cols, i - 1, i - cols, i, i - 1);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      this.group.add(m);
    }
  }

  /** Flat ribbon following the course. `offset` gives metres from the centre line. */
  private ribbon(from: number, to: number, step: number, offset: (d: number) => number, width: number, y: number, side = 0) {
    const pos: number[] = [];
    const sides: number[] = [];
    const idx: number[] = [];
    let i = 0;
    for (let d = from; d <= to; d += step, i++) {
      const x = this.course.center(d) + offset(d);
      pos.push(x - width / 2, y, -d, x + width / 2, y, -d);
      sides.push(side, side);
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('side', new THREE.Float32BufferAttribute(sides, 1));
    g.setIndex(idx);
    return g;
  }

  private buildFoam() {
    const layers = [
      { out: 0.05, width: 0.42, alpha: 1 },
      { out: 1.5, width: 0.16, alpha: 0.65 },
      { out: 3.2, width: 0.1, alpha: 0.4 }
    ];
    for (const { out, width, alpha } of layers) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: alpha, side: THREE.DoubleSide, depthWrite: false });
      mat.onBeforeCompile = (s) => {
        s.uniforms.uTime = this.time;
        s.uniforms.uSqueeze = this.squeeze;
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float side;uniform float uTime;uniform float uSqueeze;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            transformed.x += side*(.32*sin(position.z*.55+uTime*1.3)+.2*sin(position.z*.21-uTime*.8+${out.toFixed(2)})-uSqueeze);`
          );
      };
      for (let start = -80; start < this.course.length + 400; start += BUCKET) {
        for (const side of [-1, 1]) {
          const g = this.ribbon(start, start + BUCKET, 2, (d) => side * (this.course.half(d) + out), width, 0, side);
          const m = new THREE.Mesh(g, mat);
          m.renderOrder = 3;
          m.userData.foam = true;
          this.group.add(m);
        }
      }
    }
  }

  private buildTracks() {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(this.place.sand).multiplyScalar(0.72), transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
    for (const o of [-2.6, -1.1, 1.2, 2.9]) {
      for (let start = -60; start < this.course.length + 60; start += BUCKET) {
        this.group.add(new THREE.Mesh(this.ribbon(start, start + BUCKET, 4, (d) => o + 0.8 * Math.sin(d * 0.05 + o * 3), 0.15, 0.015), mat));
      }
    }
  }

  /** Repeats one shape many times, split along the course so far parts are skipped. */
  scatter(geo: THREE.BufferGeometry, mat: THREE.Material, list: Placement[], shadow = false) {
    const buckets = new Map<number, Placement[]>();
    for (const p of list) {
      const key = Math.floor(p.d / BUCKET);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(p);
    }
    const o = new THREE.Object3D();
    for (const ps of buckets.values()) {
      const m = new THREE.InstancedMesh(geo, mat, ps.length);
      ps.forEach((p, i) => {
        o.position.set(...this.at(p.d, p.x, p.y ?? 0));
        o.rotation.set(0, p.turn ?? 0, p.tilt ?? 0);
        o.scale.set(p.scale, p.scale * (p.tall ?? 1), p.scale);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.castShadow = shadow;
      m.receiveShadow = shadow;
      m.computeBoundingSphere();
      this.group.add(m);
    }
  }

  private rockGeometry(seed: number) {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const n = 1 + 0.16 * Math.sin(x * 2.3 + seed) + 0.13 * Math.sin(y * 3.1 + seed * 2) + 0.08 * Math.sin(z * 4);
      p.setXYZ(i, x * n, Math.max(-0.25, y * n * 0.85), z * n);
    }
    g.computeVertexNormals();
    return g;
  }

  private buildFlags() {
    const make = (color: number) => {
      const k = new Kit();
      k.limb([0, -0.2, 0], [0.12, 2.5, 0], 0.035, CREAM, 0.035, 6);
      const f = new THREE.PlaneGeometry(1.1, 0.5, 10, 1);
      const q = f.attributes.position;
      for (let j = 0; j < q.count; j++) {
        const u = q.getX(j) + 0.55;
        q.setZ(j, 0.12 * Math.sin(u * 6) * u);
        q.setY(j, q.getY(j) * (1 - u * 0.55) - u * 0.08);
      }
      f.computeVertexNormals();
      k.add(f, color, [0.66, 2.2, 0], [0, 0.25, 0]);
      return k.build();
    };
    const mat = paintMaterial(0.7);
    mat.side = THREE.DoubleSide;
    const lists: [Placement[], Placement[]] = [[], []];
    for (let i = 0, d = 8; d < this.course.length - 6; d += 13, i++) {
      for (const s of [-1, 1]) lists[i % 3 ? 0 : 1].push({ d, x: s * (this.course.half(d) + 0.5), scale: 1, turn: Math.sin(i * 1.7) * 0.25 });
    }
    this.scatter(make(CORAL), mat, lists[0], true);
    this.scatter(make(CREAM), mat, lists[1], true);
  }

  private buildHazards() {
    const { place } = this;
    const dark = new THREE.Color(place.sand).lerp(new THREE.Color(place.top), 0.55);
    const rock = new Kit().add(this.rockGeometry(3), dark).build();
    this.scatter(rock, this.solid, this.items('rock').map((i) => ({ d: i.d, x: i.x, scale: i.r, turn: i.d })), true);
    this.scatter(this.tallHazard(), this.solid, this.items('tall').map((i) => ({ d: i.d, x: i.x, scale: i.r, turn: i.d * 1.3 })), true);

    const pool = new THREE.CircleGeometry(1, 28);
    pool.rotateX(-Math.PI / 2);
    const water = new THREE.MeshStandardMaterial({ color: place.sea, roughness: 0.08, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -3 });
    const rim = new THREE.RingGeometry(0.95, 1.06, 28);
    rim.rotateX(-Math.PI / 2);
    const pools = this.items('pool').map((i) => ({ d: i.d, x: i.x, y: 0.02, scale: i.r }));
    this.scatter(pool, water, pools);
    this.scatter(rim, new THREE.MeshBasicMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -4 }), pools);

    const k = new Kit();
    const wood = 0xc98a58;
    for (let i = 0; i < 7; i++) k.add(new THREE.BoxGeometry(3.3, 0.09, 0.5), i % 2 ? wood : 0xe0a673, [0, 0.12 + i * 0.105, 1.7 - i * 0.52], [0.2, 0, 0]);
    k.add(new THREE.BoxGeometry(3.4, 0.16, 0.14), CORAL, [0, 0.84, -1.62], [0.2, 0, 0]);
    for (const x of [-1.4, 1.4]) k.add(new THREE.BoxGeometry(0.16, 0.8, 0.16), 0x8f5d3b, [x, 0.36, -1.5]);
    this.scatter(k.build(), this.solid, this.items('ramp').map((i) => ({ d: i.d, x: i.x, scale: 1 })), true);

    const shell = new THREE.SphereGeometry(0.34, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const sp = shell.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const a = Math.atan2(sp.getZ(i), sp.getX(i));
      sp.setXYZ(i, sp.getX(i) * (1 + 0.1 * Math.cos(a * 9)), sp.getY(i) * 0.7, sp.getZ(i) * (1 + 0.1 * Math.cos(a * 9)));
    }
    shell.computeVertexNormals();
    shell.rotateX(Math.PI / 2.4);
    const pearl = new THREE.MeshStandardMaterial({ color: 0xffd257, emissive: 0xff9f2e, emissiveIntensity: 0.35, roughness: 0.3, side: THREE.DoubleSide });
    for (const item of this.items('shell')) {
      const mesh = new THREE.Mesh(shell, pearl);
      // Shells after a ramp hang along the jump.
      const y = item.r > 1 ? 1.75 : 0.62;
      mesh.position.set(...this.at(item.d, item.x, y));
      this.group.add(mesh);
      this.shells.push({ item, mesh });
    }
  }

  private items(kind: Item['kind']) {
    return this.course.items.filter((i) => i.kind === kind);
  }

  private tallHazard() {
    const k = new Kit();
    const { props } = this.place;
    if (props === 'kelp') {
      k.add(this.rockGeometry(5), 0x4f5a3a, [0, 0, 0], [0, 0, 0], [0.95, 0.7, 0.95]);
      this.kelpStalk(k, 5.5, 0.16);
    } else if (props === 'rust') {
      for (const [x, z, t] of [[-0.3, 0.1, 0.2], [0.35, -0.2, -0.25]]) {
        k.add(new THREE.CylinderGeometry(0.52, 0.52, 1.5, 16), 0xa8433a, [x, 0.68, z], [0, 0, t]);
        k.add(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 16), 0xf0b46c, [x, 0.68, z], [0, 0, t]);
      }
    } else if (props === 'pier') {
      k.limb([0, -0.3, 0], [0.12, 2.6, 0.1], 0.6, 0x3b465c, 0.5, 14);
      k.add(new THREE.CylinderGeometry(0.62, 0.64, 0.3, 14), CORAL, [0.05, 1.5, 0.05]);
      k.add(new THREE.CylinderGeometry(0.64, 0.68, 0.5, 14), 0xdfe8ea, [0, 0.2, 0]);
    } else if (props === 'reef') {
      for (const [x, z, h, c] of [[0, 0, 1.7, 0xff7fb0], [-0.5, 0.2, 1.05, 0x66f0e0], [0.5, -0.1, 1.2, 0xffd07a]]) {
        k.limb([x * 0.5, -0.2, z], [x, h, z], 0.2, c, 0.26, 10);
        k.add(new THREE.SphereGeometry(0.4, 14, 10), c, [x, h, z], [0, 0, 0], [1, 0.75, 1]);
      }
    } else {
      k.add(this.rockGeometry(8), 0x54757a);
    }
    return k.build();
  }

  private kelpStalk(k: Kit, h: number, r: number) {
    let prev: V3 = [0, -0.4, 0];
    for (let j = 1; j <= 7; j++) {
      const p: V3 = [Math.sin(j * 0.8) * 0.13 * j, (h * j) / 7, Math.cos(j * 0.7) * 0.09 * j];
      k.limb(prev, p, r * (1.05 - j * 0.09), 0x2f5c3f, r * (0.96 - j * 0.09), 6);
      for (const s of [-1, 1]) {
        const a = j * 2.4 + (s > 0 ? 0 : 2.6);
        k.add(new THREE.SphereGeometry(1, 6, 4), j % 2 ? 0x4d9a5c : 0xa4bd55, [p[0] + Math.cos(a) * 0.62, p[1] - 0.1, p[2] + Math.sin(a) * 0.62], [0.3, -a, -0.35], [0.75, 0.06, 0.26]);
      }
      prev = p;
    }
  }

  private shipGeometry(color: number) {
    const k = new Kit();
    const stripe = 0x24505e;
    k.slab([[-9, 4.4], [-8.2, 1.2, -7, 0, -5, 0], [5.5, 0], [8.5, 0.4, 10, 3, 11.5, 5.2], [-9, 4.4]], 2.6, color, 0.7);
    k.add(new THREE.BoxGeometry(3, 2.6, 4.4), CREAM, [0, 6, 4.6]);
    k.add(new THREE.BoxGeometry(2.4, 1.5, 2.6), CREAM, [0, 7.9, 4.9]);
    k.add(new THREE.BoxGeometry(2.6, 0.5, 2.7), stripe, [0, 8, 4.85]);
    k.limb([0, 5, -2], [0, 12, -2.6], 0.13, CREAM, 0.1, 6);
    k.limb([0, 9.8, -2.4], [0, 6, -8], 0.07, CREAM, 0.07, 6);
    k.add(new THREE.CylinderGeometry(0.55, 0.65, 2.4, 16), color, [0, 9.1, 6.2]);
    return k.build();
  }

  private buildScenery() {
    const { place, course } = this;
    const rnd = random(place.seed * 101);
    const end = course.length + 60;
    const beside = (n: number, near: number, spread: number, lo: number, hi: number): Placement[] =>
      Array.from({ length: n }, () => {
        const d = -20 + rnd() * end;
        const s = rnd() < 0.5 ? -1 : 1;
        return { d, x: s * (course.half(d) + near + rnd() * spread), scale: lo + rnd() * rnd() * (hi - lo), turn: rnd() * 6.3, y: -0.35 };
      });

    const stone = new THREE.Color(place.sand).lerp(new THREE.Color(place.top), 0.45);
    this.scatter(new Kit().add(this.rockGeometry(1), stone).build(), this.solid, beside(260, 4, 36, 0.6, 4.2));

    if (place.props === 'ships' || place.props === 'rust') {
      const colors = place.props === 'ships' ? [0x1f6f78, 0xd9583f, 0x24505e] : [0xa8433a, 0x6b3350, 0xc15a3e];
      const gap = place.props === 'ships' ? 62 : 38;
      const lists: Placement[][] = [[], [], []];
      for (let d = 46, i = 0; d < end + 60; d += gap * (0.7 + rnd() * 0.6), i++) {
        const s = i % 2 ? 1 : -1;
        const scale = 0.95 + rnd() * 0.95;
        lists[i % 3].push({ d, x: s * (course.half(d) + 7 + scale * 7 + rnd() * 18), y: -0.9, scale, turn: s * (0.55 + rnd() * 0.8) + (rnd() < 0.5 ? Math.PI : 0), tilt: 0.12 + rnd() * 0.12 });
      }
      lists.forEach((l, i) => this.scatter(this.shipGeometry(colors[i]), this.solid, l));
    } else if (place.props === 'kelp') {
      const k = new Kit();
      this.kelpStalk(k, 9, 0.17);
      this.scatter(k.build(), this.solid, beside(360, 1.6, 26, 0.8, 2.2).map((p) => ({ ...p, tall: 0.9 + rnd() * 0.5 })));
    } else if (place.props === 'pier') {
      const steel = new THREE.Color(place.top).lerp(new THREE.Color(place.fog), 0.15);
      const k = new Kit();
      for (const s of [-1, 1]) {
        k.limb([s * 13, -2, 0], [s * 9.5, 19, 0], 0.8, steel, 0.5, 10);
        k.limb([s * 11.6, 8, 0], [-s * 9.5, 19, 0], 0.16, steel, 0.16, 6);
      }
      k.add(new THREE.BoxGeometry(23, 1.1, 1.4), steel, [0, 19, 0]);
      for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.7, 0.8, 27), steel, [s * 7, 19.9, 0]);
      const lamps = new Kit();
      for (const s of [-1, 1]) lamps.add(new THREE.SphereGeometry(0.42, 12, 9), 0xffd98a, [s * 8.4, 18, 0]);
      const frames: Placement[] = [];
      for (let d = 26; d < course.length - 60; d += 26) frames.push({ d, x: 0, scale: 1, turn: -Math.atan(course.slope(d)) });
      this.scatter(k.build(), this.solid, frames);
      this.scatter(lamps.build(), this.glow, frames);
      this.buildRain();
    } else {
      const caps = [0x66f0e0, 0xff9cc0, 0xffe08a];
      caps.forEach((c) => {
        const list = beside(150, 1.4, 20, 0.7, 2.8);
        const stem = new Kit().limb([0, -0.4, 0], [0.2, 2.4, 0], 0.2, stone, 0.13, 8);
        this.scatter(stem.build(), this.solid, list);
        const cap = new Kit().add(new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, 1.6), c, [0.2, 2.35, 0], [0, 0, 0], [1, 0.62, 1]);
        this.scatter(cap.build(), this.glow, list);
      });
    }
  }

  private buildRain() {
    const rnd = random(5);
    const pos: number[] = [];
    for (let i = 0; i < 420; i++) {
      const [x, y, z] = [(rnd() - 0.5) * 46, rnd() * 18, -rnd() * 46 + 8];
      pos.push(x, y, z, x + 0.1, y - 0.75, z + 0.1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38 }));
    this.rain.frustumCulled = false;
    this.group.add(this.rain);
  }

  private buildLighthouse() {
    const k = new Kit();
    for (let i = 0; i < 6; i++) k.add(new THREE.CylinderGeometry(3 - 0.3 * (i + 1), 3 - 0.3 * i, 5, 28), i % 2 ? CORAL : CREAM, [0, 2.5 + i * 5, 0]);
    k.add(new THREE.CylinderGeometry(2, 2, 0.4, 28), 0x24505e, [0, 30.2, 0]);
    k.add(new THREE.ConeGeometry(1.5, 1.6, 28), CORAL, [0, 33.6, 0]);
    const tower = new THREE.Mesh(k.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, fog: true }));
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.4, 20), new THREE.MeshBasicMaterial({ color: 0xfff0b8, fog: false }));
    lamp.position.y = 31.6;
    const l = new THREE.Group();
    l.add(tower, lamp);
    this.lighthouse = l;
    this.group.add(l);

    // Finish gate.
    const g = new Kit();
    const w = this.course.half(this.course.length) + 0.4;
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) g.add(new THREE.CylinderGeometry(0.28, 0.28, 1.1, 14), i % 2 ? CORAL : CREAM, [s * w, 0.3 + i * 1.1, 0]);
    g.add(new THREE.BoxGeometry(w * 2, 1.5, 0.18), CORAL, [0, 5.7, 0]);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) g.add(new THREE.BoxGeometry((w * 2) / 12, 0.42, 0.22), CREAM, [-w + (i + 0.5) * ((w * 2) / 12), 5.5 + j * 0.42, 0]);
    const gate = new THREE.Mesh(g.build(), this.solid);
    gate.position.set(...this.at(this.course.length, 0));
    gate.castShadow = true;
    this.group.add(gate);
  }

  /** A curling breaker. Its height swells and dips along its length. */
  private buildWave() {
    const swell = (x: number) => 1.02 + 0.13 * Math.sin(x * 0.071 + 1) + 0.09 * Math.sin(x * 0.19) - Math.min(0.35, Math.abs(x) * 0.0016);
    // Forward distance and height, from the back of the wave over the crest to its foot.
    const profile = [[-30, -1], [-18, 2], [-10, 6], [-4, 9.6], [0, 11.4], [3, 11.7], [5.4, 10.8], [6.6, 9.2], [6.7, 8.2], [5.6, 8.9], [4.2, 8.6], [3, 7], [2.3, 5], [2.4, 3], [3.4, 1.2], [5.4, -0.6]];
    const base = new THREE.Color(this.place.sea);
    const light = base.clone().lerp(new THREE.Color(0xffffff), 0.3);
    const dark = base.clone().multiplyScalar(0.72);
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const across = 90;
    for (let i = 0; i <= across; i++) {
      const x = -135 + (270 * i) / across;
      const h = swell(x);
      const push = 1.6 * Math.sin(x * 0.05 + 2) - Math.abs(x) * 0.05;
      profile.forEach(([f, y], j) => {
        pos.push(x, y > 0 ? y * h : y, -f - push);
        const c = j < 6 ? base : j < 9 ? light : j < 13 ? dark : base;
        col.push(c.r, c.g, c.b);
        if (i && j) {
          const k = i * profile.length + j;
          idx.push(k - profile.length - 1, k - profile.length, k - 1, k - profile.length, k, k - 1);
        }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.wave.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, side: THREE.DoubleSide })));

    const rnd = random(9);
    const n = 3200;
    const foam = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const x = (rnd() - 0.5) * 250;
      const push = 1.6 * Math.sin(x * 0.05 + 2) - Math.abs(x) * 0.05;
      const top = i % 2 === 0;
      const drip = rnd() * rnd();
      const r = (top ? 0.75 - drip * 0.45 : 0.9) * (0.45 + rnd() * 0.75);
      const y = top ? 9.7 * swell(x) - drip * (2.2 + 1.6 * Math.sin(x * 0.9)) : rnd() * 1.5 * (0.6 + 0.4 * Math.sin(x * 0.6)) - 0.2;
      m.makeScale(r, r * 0.85, r).setPosition(x, y, -(top ? 6.4 + rnd() * 0.7 : 5 + rnd() * 2.4) - push);
      foam.setMatrixAt(i, m);
    }
    this.wave.add(foam);
    this.group.add(this.wave);
  }

  private buildGulls() {
    const k = new Kit();
    for (const s of [-1, 1]) k.add(new THREE.PlaneGeometry(1.1, 0.2), 0xffffff, [s * 0.5, 0.17, 0], [-0.6, 0, s * 0.38]);
    const g = k.build();
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(g, m);
      this.gulls.push(b);
      this.group.add(b);
    }
  }

  /** Moves everything that follows the camera, the water and the wave. */
  update(dt: number, camera: THREE.Camera, focus: THREE.Vector3, d: number, tide: number, squeeze: number) {
    const t = (this.time.value += dt);
    this.squeeze.value = squeeze;
    const level = shoreHeight(-squeeze) - 0.005 + 0.012 * Math.sin(t * 1.4);
    this.sky.position.copy(camera.position);
    this.sea.position.set(focus.x, level, focus.z - 220);
    for (const c of this.group.children) if (c.userData.foam) c.position.y = level + 0.035;
    const [sx, sy, sz] = this.place.sunFrom;
    this.sun.target.position.copy(focus).add(new THREE.Vector3(0, 0, -9));
    this.sun.position.copy(this.sun.target.position).add(new THREE.Vector3(sx, sy, sz).normalize().multiplyScalar(60));
    this.wave.position.set(this.course.center(tide), -0.2 + 0.25 * Math.sin(t * 2.1), -tide + 9);
    this.wave.visible = camera.position.z < -tide + 90;
    // The lighthouse is always on the horizon, and only starts to grow near the end.
    const far = Math.max(0, this.course.length + 95 - d);
    const shown = Math.min(far, 205 + (far - 205) * 0.015);
    this.lighthouse.position.set(...this.at(d + shown, 3, -0.5));
    this.lighthouse.scale.setScalar(1.5 - 0.35 * Math.min(1, Math.max(0, far - 205) / 800));
    this.gulls.forEach((g, i) => {
      g.position.set(focus.x - 17 + i * 5.5 + Math.sin(t * 0.3 + i) * 2, 12 + (i % 3) * 1.8 + Math.sin(t * 0.7 + i * 2) * 0.7, focus.z - 52 - (i % 4) * 6);
      g.scale.y = 0.7 + 0.5 * Math.sin(t * 5 + i * 1.3);
    });
    for (const s of this.shells) {
      const near = s.item.d > d - 8 && s.item.d < d + 170;
      s.mesh.visible = near && !s.item.taken;
      if (s.mesh.visible) s.mesh.rotation.y = t * 2.4 + s.item.d * 0.2;
    }
    if (this.rain) {
      this.rain.position.set(camera.position.x, -((t * 26) % 6), camera.position.z);
    }
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      mats.forEach((x) => x.dispose());
    });
    this.sun.dispose();
    this.group.removeFromParent();
  }
}
