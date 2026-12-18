import * as THREE from 'three';
import { StageConfig } from '../types';

type Biome = StageConfig['biome'];

/**
 * Lightweight GPU-accelerated per-biome 3D weather & atmospheric particle system:
 * - Neon Expressway: Fast diagonal 3D rain streaks (LineSegments)
 * - Sierra Nevada: Drifting alpine snowflakes (Points)
 * - Redwood Forest: Luminous emerald-gold forest mist & fireflies (Points)
 * - Desert Highway: Windblown golden sunset dust & embers (Points)
 * - Pacific Coast: Warm golden-hour coastal sea-mist motes (Points)
 */
export class WeatherSystem {
  public readonly group = new THREE.Group();
  private biome: Biome = 'coast';
  private rainLines: THREE.LineSegments | null = null;
  private rainData: Float32Array = new Float32Array(0);
  private rainCount = 380;

  private motePoints: THREE.Points | null = null;
  private motePos: Float32Array = new Float32Array(0);
  private moteVel: Float32Array = new Float32Array(0);
  private moteCount = 0;

  private softDiscTex: THREE.CanvasTexture;
  private time = 0;

  constructor() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    this.softDiscTex = new THREE.CanvasTexture(c);
  }

  public setBiome(biome: Biome) {
    this.clear();
    this.biome = biome;
    this.time = 0;

    if (biome === 'neon') {
      this.buildRain();
    } else if (biome === 'alpine') {
      this.buildMotes(320, 0xffffff, 0.36, 0.85, THREE.NormalBlending, 0, -5.2, 2.2);
    } else if (biome === 'redwood') {
      this.buildMotes(220, 0xd9ff9a, 0.42, 0.72, THREE.AdditiveBlending, 1.4, 0.55, 1.6);
    } else if (biome === 'desert') {
      this.buildMotes(250, 0xffb36b, 0.34, 0.58, THREE.AdditiveBlending, 6.8, -0.35, 2.4);
    } else {
      // Pacific Coast: subtle warm golden-hour sea-spray & sunlit air motes
      this.buildMotes(170, 0xffe4b3, 0.38, 0.46, THREE.AdditiveBlending, 3.2, 0.25, 1.8);
    }
  }

  private clear() {
    if (this.rainLines) {
      this.group.remove(this.rainLines);
      this.rainLines.geometry.dispose();
      (this.rainLines.material as THREE.Material).dispose();
      this.rainLines = null;
    }
    if (this.motePoints) {
      this.group.remove(this.motePoints);
      this.motePoints.geometry.dispose();
      (this.motePoints.material as THREE.Material).dispose();
      this.motePoints = null;
    }
    this.moteCount = 0;
  }

  private buildRain() {
    const count = this.rainCount;
    const positions = new Float32Array(count * 2 * 3);
    this.rainData = new Float32Array(count * 4); // x, y, z, speed

    for (let i = 0; i < count; i++) {
      this.rainData[i * 4] = (Math.random() - 0.5) * 58;
      this.rainData[i * 4 + 1] = Math.random() * 28;
      this.rainData[i * 4 + 2] = (Math.random() - 0.5) * 62;
      this.rainData[i * 4 + 3] = 34 + Math.random() * 18;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xa5d8ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.group.add(this.rainLines);
  }

  private buildMotes(
    count: number,
    colorHex: number,
    size: number,
    opacity: number,
    blending: THREE.Blending,
    windX: number,
    fallY: number,
    jitter: number
  ) {
    this.moteCount = count;
    this.motePos = new Float32Array(count * 3);
    this.moteVel = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      this.motePos[i * 3] = (Math.random() - 0.5) * 64;
      this.motePos[i * 3 + 1] = Math.random() * 26;
      this.motePos[i * 3 + 2] = (Math.random() - 0.5) * 68;

      this.moteVel[i * 3] = windX + (Math.random() - 0.5) * jitter;
      this.moteVel[i * 3 + 1] = fallY + (Math.random() - 0.5) * jitter * 0.4;
      this.moteVel[i * 3 + 2] = (Math.random() - 0.5) * jitter;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.motePos, 3));
    const mat = new THREE.PointsMaterial({
      color: colorHex,
      size,
      map: this.softDiscTex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending,
      alphaTest: 0.01
    });

    this.motePoints = new THREE.Points(geo, mat);
    this.motePoints.frustumCulled = false;
    this.group.add(this.motePoints);
  }

  public update(dt: number, anchorPos: THREE.Vector3, forwardDir: THREE.Vector3, speedMps: number) {
    this.time += dt;
    // Keep the weather volume centered slightly ahead of the rider
    const cx = anchorPos.x + forwardDir.x * 16;
    const cy = anchorPos.y;
    const cz = anchorPos.z + forwardDir.z * 16;

    if (this.rainLines) {
      const posAttr = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const streakStretch = 0.045 + Math.min(0.04, speedMps * 0.0005);

      for (let i = 0; i < this.rainCount; i++) {
        const di = i * 4;
        let rx = this.rainData[di];
        let ry = this.rainData[di + 1];
        let rz = this.rainData[di + 2];
        const spd = this.rainData[di + 3];

        ry -= spd * dt;
        rx -= 4.5 * dt;
        // Relative backward motion from bike speed
        rx -= forwardDir.x * speedMps * 0.42 * dt;
        rz -= forwardDir.z * speedMps * 0.42 * dt;

        if (ry < -1) ry += 28;
        if (rx < -29) rx += 58;
        else if (rx > 29) rx -= 58;
        if (rz < -31) rz += 62;
        else if (rz > 31) rz -= 62;

        this.rainData[di] = rx;
        this.rainData[di + 1] = ry;
        this.rainData[di + 2] = rz;

        const wx = cx + rx;
        const wy = cy + ry;
        const wz = cz + rz;

        const pi = i * 6;
        arr[pi] = wx;
        arr[pi + 1] = wy;
        arr[pi + 2] = wz;
        arr[pi + 3] = wx - 0.16 - forwardDir.x * speedMps * streakStretch * 0.35;
        arr[pi + 4] = wy - spd * streakStretch;
        arr[pi + 5] = wz - forwardDir.z * speedMps * streakStretch * 0.35;
      }
      posAttr.needsUpdate = true;
    }

    if (this.motePoints && this.moteCount > 0) {
      const posAttr = this.motePoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const swirlAmp = this.biome === 'alpine' ? 2.4 : this.biome === 'redwood' ? 1.5 : 1.0;

      for (let i = 0; i < this.moteCount; i++) {
        const pi = i * 3;
        let rx = this.motePos[pi];
        let ry = this.motePos[pi + 1];
        let rz = this.motePos[pi + 2];

        const swirl = Math.sin(this.time * 1.9 + i * 0.73) * swirlAmp;
        rx += (this.moteVel[pi] + swirl - forwardDir.x * speedMps * 0.36) * dt;
        ry += this.moteVel[pi + 1] * dt;
        rz += (this.moteVel[pi + 2] - forwardDir.z * speedMps * 0.36) * dt;

        if (ry < 0.2) ry += 25;
        else if (ry > 26) ry -= 25;
        if (rx < -32) rx += 64;
        else if (rx > 32) rx -= 64;
        if (rz < -34) rz += 68;
        else if (rz > 34) rz -= 68;

        this.motePos[pi] = rx;
        this.motePos[pi + 1] = ry;
        this.motePos[pi + 2] = rz;

        arr[pi] = cx + rx;
        arr[pi + 1] = cy + ry;
        arr[pi + 2] = cz + rz;
      }
      posAttr.needsUpdate = true;
    }
  }
}
