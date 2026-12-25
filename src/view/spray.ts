import * as THREE from 'three';

/** Water and sand kicked up by wheels. */
export class Spray {
  readonly mesh: THREE.InstancedMesh;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly life: Float32Array;
  private readonly size: Float32Array;
  private next = 0;
  private readonly m = new THREE.Matrix4();

  constructor(private readonly n = 340) {
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.size = new Float32Array(n);
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), n);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, color: THREE.Color) {
    const i = (this.next = (this.next + 1) % this.n);
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.life[i] = 1;
    this.size[i] = size;
    this.mesh.setColorAt(i, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  burst(x: number, y: number, z: number, vz: number, count: number, power: number, color: THREE.Color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = power * (0.3 + Math.random() * 0.7);
      this.emit(x, y, z, Math.cos(a) * r, power * (0.5 + Math.random() * 0.8), Math.sin(a) * r + vz, 0.05 + Math.random() * 0.13, color);
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] > 0) {
        this.life[i] -= dt * 1.7;
        this.v[i * 3 + 1] -= 12 * dt;
        for (let k = 0; k < 3; k++) this.p[i * 3 + k] += this.v[i * 3 + k] * dt;
        if (this.p[i * 3 + 1] < -0.1) this.life[i] = 0;
      }
      const s = this.life[i] > 0 ? this.size[i] * Math.min(1, this.life[i] * 2) : 0;
      this.m.makeScale(s, s, s).setPosition(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
