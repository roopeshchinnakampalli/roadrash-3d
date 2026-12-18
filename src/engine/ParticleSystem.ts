import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
  gravity: number;
}

const MAX_PARTICLES = 280;

export class ParticleSystem {
  public readonly points: THREE.Points;
  private particles: Particle[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private geometry: THREE.BufferGeometry;
  private cursor: number = 0;

  constructor() {
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        size: 1,
        color: new THREE.Color(1, 1, 1),
        gravity: 9.8
      });
      this.positions[i * 3 + 1] = -999;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 64;
    glowCanvas.height = 64;
    const gctx = glowCanvas.getContext('2d')!;
    const grad = gctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 64, 64);
    const spriteMap = new THREE.CanvasTexture(glowCanvas);

    const mat = new THREE.PointsMaterial({
      size: 0.56,
      map: spriteMap,
      alphaTest: 0.02,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.points = new THREE.Points(this.geometry, mat);
    this.points.frustumCulled = false;
  }

  public emitSparks(origin: THREE.Vector3, count: number = 22) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor++ % MAX_PARTICLES];
      p.active = true;
      p.pos.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, Math.random() * 0.4, (Math.random() - 0.5) * 0.5));
      p.vel.set(
        (Math.random() - 0.5) * 14,
        3.5 + Math.random() * 8,
        (Math.random() - 0.5) * 14
      );
      p.maxLife = 0.28 + Math.random() * 0.34;
      p.life = p.maxLife;
      p.gravity = 22;
      p.color.setHex(Math.random() > 0.35 ? 0xffc107 : 0xffffff);
    }
  }

  public emitDust(origin: THREE.Vector3, colorHex: number, count: number = 4) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor++ % MAX_PARTICLES];
      p.active = true;
      p.pos.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.15, (Math.random() - 0.5) * 0.7));
      p.vel.set((Math.random() - 0.5) * 3.5, 1.2 + Math.random() * 2.5, (Math.random() - 0.5) * 3.5);
      p.maxLife = 0.35 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.gravity = 2.5;
      p.color.setHex(colorHex);
    }
  }

  public emitNitro(origin: THREE.Vector3, backwardDir: THREE.Vector3) {
    for (let i = 0; i < 3; i++) {
      const p = this.particles[this.cursor++ % MAX_PARTICLES];
      p.active = true;
      p.pos.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.45, 0.55, (Math.random() - 0.5) * 0.25));
      p.vel
        .copy(backwardDir)
        .multiplyScalar(14 + Math.random() * 10)
        .add(new THREE.Vector3((Math.random() - 0.5) * 2.2, (Math.random() - 0.5) * 1.5, 0));
      p.maxLife = 0.18 + Math.random() * 0.16;
      p.life = p.maxLife;
      p.gravity = 0;
      p.color.setHex(Math.random() > 0.45 ? 0x00e5ff : 0xffeb3b);
    }
  }

  public emitSmoke(origin: THREE.Vector3, count: number = 3) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor++ % MAX_PARTICLES];
      p.active = true;
      p.pos.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.35, 0.12, (Math.random() - 0.5) * 0.35));
      p.vel.set((Math.random() - 0.5) * 2.4, 1.4 + Math.random() * 1.8, (Math.random() - 0.5) * 2.4);
      p.maxLife = 0.42 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.gravity = -1.6; // gently rises
      p.color.setHex(0xcbd5e1);
    }
  }

  public update(dt: number) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.positions[i * 3 + 1] = -999;
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);

      const fade = Math.max(0, p.life / p.maxLife);
      this.positions[i * 3] = p.pos.x;
      this.positions[i * 3 + 1] = p.pos.y;
      this.positions[i * 3 + 2] = p.pos.z;

      this.colors[i * 3] = p.color.r * fade;
      this.colors[i * 3 + 1] = p.color.g * fade;
      this.colors[i * 3 + 2] = p.color.b * fade;
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}
