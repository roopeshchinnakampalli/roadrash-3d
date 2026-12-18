import * as THREE from 'three';
import { StageConfig } from '../types';
import { TextureFactory } from './Textures';

export interface RoadSample {
  s: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  curvature: number;
  slope: number;
  bank: number;
}

export interface RoadsideHazard {
  s: number;
  lateral: number;
  radius: number;
}

export const ROAD_WIDTH = 16.5;
export const PLAYABLE_HALF_WIDTH = 6.2;
export const OFFROAD_MAX_LATERAL = 10.2;

export class TrackSpline {
  public readonly stage: StageConfig;
  public readonly samples: RoadSample[] = [];
  public readonly sampleStep: number = 4;
  public readonly finishS: number;
  public readonly totalLength: number;
  public readonly hazards: RoadsideHazard[] = [];
  public readonly worldGroup: THREE.Group = new THREE.Group();

  private disposables: Array<{ dispose: () => void }> = [];
  private waterTex: THREE.CanvasTexture | null = null;

  constructor(stage: StageConfig) {
    this.stage = stage;
    this.finishS = stage.lengthMeters;
    this.totalLength = stage.lengthMeters + 420;

    this.generateSplineSamples();
    this.buildRoadGeometry();
    this.buildTerrainAndWater();
    this.buildGantriesAndHighwaySigns();
    this.buildHighwayStreetlamps();
    this.buildBiomeScenery();
    this.buildCloudDeck();
  }

  public update(dt: number) {
    if (this.waterTex) {
      this.waterTex.offset.x += dt * 0.08;
      this.waterTex.offset.y += dt * 0.04;
    }
  }

  public dispose() {
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.waterTex = null;
  }

  public sampleAt(s: number): RoadSample {
    const clamped = Math.max(0, Math.min(this.totalLength - this.sampleStep - 0.01, s));
    const idxF = clamped / this.sampleStep;
    const i0 = Math.floor(idxF);
    const i1 = Math.min(this.samples.length - 1, i0 + 1);
    const t = idxF - i0;
    const a = this.samples[i0];
    const b = this.samples[i1];

    return {
      s: clamped,
      pos: a.pos.clone().lerp(b.pos, t),
      tangent: a.tangent.clone().lerp(b.tangent, t).normalize(),
      right: a.right.clone().lerp(b.right, t).normalize(),
      up: a.up.clone().lerp(b.up, t).normalize(),
      curvature: a.curvature + (b.curvature - a.curvature) * t,
      slope: a.slope + (b.slope - a.slope) * t,
      bank: a.bank + (b.bank - a.bank) * t
    };
  }

  private generateSplineSamples() {
    const count = Math.ceil(this.totalLength / this.sampleStep) + 1;
    const biome = this.stage.biome;
    const seedPhase = this.stage.seed * 0.13;

    let heading = 0;
    let x = 0;
    let y = 0;
    let z = 0;

    const positions: THREE.Vector3[] = [];
    const curvatures: number[] = [];

    for (let i = 0; i < count; i++) {
      const s = i * this.sampleStep;
      const inStartStraight = s < 140;
      const inFinishStraight = s > this.finishS - 120;
      const envelope = inStartStraight
        ? Math.min(1, Math.max(0, (s - 60) / 80))
        : inFinishStraight
          ? Math.max(0, (this.finishS - s) / 120)
          : 1;

      let curv = 0;
      if (biome === 'coast') {
        curv = (Math.sin(s * 0.0052 + seedPhase) * 0.0042 + Math.sin(s * 0.0115) * 0.0022) * envelope;
      } else if (biome === 'alpine') {
        curv = (Math.sin(s * 0.0064 + seedPhase) * 0.0054 + Math.cos(s * 0.0138) * 0.0028) * envelope;
      } else if (biome === 'redwood') {
        curv = (Math.sin(s * 0.0085 + seedPhase) * 0.0062 + Math.sin(s * 0.017) * 0.003) * envelope;
      } else if (biome === 'desert') {
        curv = (Math.sin(s * 0.0044 + seedPhase) * 0.0046 + Math.sin(s * 0.0108) * 0.0025) * envelope;
      } else {
        curv = (Math.sin(s * 0.0056 + seedPhase) * 0.0048 + Math.cos(s * 0.0124) * 0.0024) * envelope;
      }

      let targetY = 0;
      if (biome === 'coast') {
        targetY = (Math.sin(s * 0.0075) * 7.5 + Math.sin(s * 0.019) * 3.2) * envelope;
      } else if (biome === 'alpine') {
        targetY = (Math.sin(s * 0.0068) * 14.5 + Math.sin(s * 0.022) * 5.2) * envelope;
      } else if (biome === 'redwood') {
        targetY = (Math.sin(s * 0.0082) * 9.5 + Math.cos(s * 0.021) * 3.8) * envelope;
      } else if (biome === 'desert') {
        targetY = (Math.sin(s * 0.007) * 11.0 + Math.sin(s * 0.024) * 5.6) * envelope;
      } else {
        targetY = (Math.sin(s * 0.006) * 8.0 + Math.cos(s * 0.017) * 3.2) * envelope;
      }

      positions.push(new THREE.Vector3(x, targetY, z));
      curvatures.push(curv);

      heading += curv * this.sampleStep;
      heading = Math.max(-0.85, Math.min(0.85, heading));
      x += Math.sin(heading) * this.sampleStep;
      z -= Math.cos(heading) * this.sampleStep;
      y = targetY;
    }

    const worldUp = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < count; i++) {
      const prev = positions[Math.max(0, i - 1)];
      const next = positions[Math.min(count - 1, i + 1)];
      const tangent = next.clone().sub(prev).normalize();
      const flatRight = new THREE.Vector3().crossVectors(tangent, worldUp).normalize();
      const bank = THREE.MathUtils.clamp(-curvatures[i] * 26, -0.14, 0.14);
      const right = flatRight.clone().applyAxisAngle(tangent, bank).normalize();
      const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
      const slope =
        (next.y - prev.y) /
        Math.max(0.01, (Math.min(count - 1, i + 1) - Math.max(0, i - 1)) * this.sampleStep);

      this.samples.push({
        s: i * this.sampleStep,
        pos: positions[i],
        tangent,
        right,
        up,
        curvature: curvatures[i],
        slope,
        bank
      });
    }
  }

  private buildRoadGeometry() {
    const count = this.samples.length;
    const halfW = ROAD_WIDTH / 2;
    const positions = new Float32Array(count * 2 * 3);
    const normals = new Float32Array(count * 2 * 3);
    const uvs = new Float32Array(count * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i < count; i++) {
      const sample = this.samples[i];
      const leftPos = sample.pos.clone().addScaledVector(sample.right, -halfW);
      const rightPos = sample.pos.clone().addScaledVector(sample.right, halfW);

      const vi = i * 6;
      positions[vi] = leftPos.x;
      positions[vi + 1] = leftPos.y;
      positions[vi + 2] = leftPos.z;
      positions[vi + 3] = rightPos.x;
      positions[vi + 4] = rightPos.y;
      positions[vi + 5] = rightPos.z;

      normals[vi] = sample.up.x;
      normals[vi + 1] = sample.up.y;
      normals[vi + 2] = sample.up.z;
      normals[vi + 3] = sample.up.x;
      normals[vi + 4] = sample.up.y;
      normals[vi + 5] = sample.up.z;

      const vCoord = sample.s / 18;
      const ui = i * 4;
      uvs[ui] = 0;
      uvs[ui + 1] = vCoord;
      uvs[ui + 2] = 1;
      uvs[ui + 3] = vCoord;

      if (i < count - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const textures = TextureFactory.createAsphaltTextures(this.stage);
    const p = this.stage.palette;

    const mat = new THREE.MeshStandardMaterial({
      map: textures.map,
      roughnessMap: p.isNight ? textures.roughnessMap : undefined,
      bumpMap: textures.bumpMap,
      bumpScale: 0.04,
      roughness: p.isNight ? 0.34 : 0.94,
      metalness: p.isNight ? 0.42 : 0.02
    });

    const roadMesh = new THREE.Mesh(geo, mat);
    roadMesh.receiveShadow = true;
    this.worldGroup.add(roadMesh);
    this.disposables.push(geo, mat, textures.map, textures.roughnessMap, textures.bumpMap);

    this.buildGuardrails();
  }

  private buildGuardrails() {
    const count = this.samples.length;
    const isNeon = this.stage.biome === 'neon';
    const railOffset = ROAD_WIDTH / 2 + 0.55;
    const railHeight = 0.82;
    const railThickness = 0.32;

    const railMat = new THREE.MeshStandardMaterial({
      color: isNeon ? 0x263248 : 0xbac4ce,
      metalness: 0.78,
      roughness: 0.3,
      emissive: isNeon ? 0x004466 : 0x000000,
      emissiveIntensity: isNeon ? 0.55 : 0
    });
    this.disposables.push(railMat);

    for (const side of [-1, 1]) {
      const verts: number[] = [];
      const norms: number[] = [];
      const idx: number[] = [];

      for (let i = 0; i < count; i++) {
        const s = this.samples[i];
        const base = s.pos.clone().addScaledVector(s.right, side * railOffset);
        const bot = base.clone().addScaledVector(s.up, railHeight - railThickness * 0.5);
        const top = base.clone().addScaledVector(s.up, railHeight + railThickness * 0.5);
        verts.push(bot.x, bot.y, bot.z, top.x, top.y, top.z);
        const inward = s.right.clone().multiplyScalar(-side);
        norms.push(inward.x, inward.y, inward.z, inward.x, inward.y, inward.z);

        if (i < count - 1) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          if (side > 0) idx.push(a, c, b, b, c, d);
          else idx.push(a, b, c, b, d, c);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, railMat);
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
      this.disposables.push(geo);
    }

    // Reflective red/white roadside delineator posts
    const postGeo = new THREE.BoxGeometry(0.14, 1.0, 0.14);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x546e7a, metalness: 0.65, roughness: 0.45 });
    const postCount = Math.floor(count / 3) * 2;
    const posts = new THREE.InstancedMesh(postGeo, postMat, postCount);
    const dummy = new THREE.Object3D();
    let pi = 0;
    for (let i = 0; i < count; i += 3) {
      const s = this.samples[i];
      for (const side of [-1, 1]) {
        if (pi >= postCount) break;
        const p = s.pos
          .clone()
          .addScaledVector(s.right, side * (railOffset + 0.1))
          .addScaledVector(s.up, 0.45);
        dummy.position.copy(p);
        dummy.rotation.set(0, Math.atan2(s.tangent.x, s.tangent.z), 0);
        dummy.updateMatrix();
        posts.setMatrixAt(pi++, dummy.matrix);
      }
    }
    posts.instanceMatrix.needsUpdate = true;
    this.worldGroup.add(posts);
    this.disposables.push(postGeo, postMat);
  }

  private static readonly TERRAIN_SIDE_STEPS = [0, 4, 12, 26, 48, 84, 140, 220];

  /**
   * Exact terrain vertical offset at ribbon column `c` — shared by BOTH terrain vertex builder and prop placement!
   */
  private computeTerrainColumn(sVal: number, side: number, c: number): { dy: number; organic: number; t: number } {
    const cols = TrackSpline.TERRAIN_SIDE_STEPS.length;
    const biome = this.stage.biome;
    const t = c / (cols - 1);
    const n1 = Math.sin(sVal * 0.011 + c * 0.8 + side * 1.7);
    const n2 = Math.cos(sVal * 0.027 - c * 1.1);
    const n3 = Math.sin(sVal * 0.053 + c * 0.5) * 0.4;
    const organic = n1 * 0.55 + n2 * 0.35 + n3;

    let dy = -0.15;
    if (c === 0) {
      dy = -0.18;
    } else if (biome === 'coast' && side < 0) {
      dy = -Math.pow(t, 1.25) * 24 + organic * 1.8;
    } else if (biome === 'neon') {
      dy = -1.6 - t * 6.5 + organic * 0.6;
    } else if (biome === 'alpine') {
      const rise = Math.pow(t, 1.55) * 62 + Math.max(0, organic) * (10 + t * 22);
      dy = c === 1 ? 0.2 : rise;
    } else if (biome === 'desert') {
      const dunes = Math.pow(t, 1.35) * 20 + organic * (2.5 + t * 8);
      dy = c === 1 ? 0.1 : dunes;
    } else if (biome === 'redwood') {
      const canyon = Math.pow(t, 1.45) * 34 + organic * (3 + t * 9);
      dy = c === 1 ? 0.15 : canyon;
    } else {
      const hills = Math.pow(t, 1.4) * 36 + organic * (3 + t * 11);
      dy = c === 1 ? 0.2 : hills;
    }

    return { dy, organic, t };
  }

  /**
   * Interpolated exact ground offset `dy` relative to road height at `(sVal, side, distFromCenter)` so ZERO props float or sink!
   */
  private getTerrainOffsetY(sVal: number, side: number, distFromCenter: number): number {
    const steps = TrackSpline.TERRAIN_SIDE_STEPS;
    const lat = Math.max(0, distFromCenter - ROAD_WIDTH / 2);
    for (let c = 0; c < steps.length - 1; c++) {
      if (lat <= steps[c + 1]) {
        const frac = (lat - steps[c]) / Math.max(0.001, steps[c + 1] - steps[c]);
        const y0 = this.computeTerrainColumn(sVal, side, c).dy;
        const y1 = this.computeTerrainColumn(sVal, side, c + 1).dy;
        return y0 + (y1 - y0) * frac;
      }
    }
    return this.computeTerrainColumn(sVal, side, steps.length - 1).dy;
  }

  /**
   * Smooth multi-band organic terrain with per-vertex biome color transitions
   * (sand -> grass -> cliff rock; pine valley -> granite -> snow ridge; etc.) — NO blocky facets!
   */
  private buildTerrainAndWater() {
    const count = this.samples.length;
    const p = this.stage.palette;
    const biome = this.stage.biome;
    const roadEdge = ROAD_WIDTH / 2;

    const sideSteps = TrackSpline.TERRAIN_SIDE_STEPS;
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: false
    });
    this.disposables.push(terrainMat);

    const baseCol = new THREE.Color(p.terrainColor);
    const accentCol = new THREE.Color(p.terrainAccent);
    const snowCol = new THREE.Color(0xeef5fc);
    const sandCol = new THREE.Color(0xd9be8a);
    const cliffCol = new THREE.Color(0x6e655c);
    const tmpCol = new THREE.Color();

    for (const side of [-1, 1]) {
      const cols = sideSteps.length;
      const verts: number[] = [];
      const colors: number[] = [];
      const indices: number[] = [];

      for (let i = 0; i < count; i++) {
        const s = this.samples[i];
        for (let c = 0; c < cols; c++) {
          const dist = roadEdge + sideSteps[c];
          const { dy, organic, t } = this.computeTerrainColumn(s.s, side, c);

          tmpCol.copy(baseCol);
          if (c === 0) {
            tmpCol.lerp(accentCol, 0.35);
          } else if (biome === 'coast' && side < 0) {
            tmpCol.copy(c <= 2 ? sandCol : cliffCol);
          } else if (biome === 'neon') {
            tmpCol.copy(baseCol).lerp(accentCol, t * 0.55);
          } else if (biome === 'alpine') {
            if (dy > 38) tmpCol.copy(snowCol);
            else if (dy > 18) tmpCol.copy(cliffCol).lerp(snowCol, (dy - 18) / 22);
            else tmpCol.copy(baseCol).lerp(cliffCol, t * 0.65);
          } else if (biome === 'desert') {
            tmpCol.copy(baseCol).lerp(accentCol, THREE.MathUtils.clamp(t * 0.9 + organic * 0.2, 0, 1));
          } else if (biome === 'redwood') {
            tmpCol.copy(baseCol).lerp(accentCol, Math.max(0, 0.4 - t * 0.3));
          } else {
            tmpCol.copy(c <= 1 ? sandCol : baseCol).lerp(cliffCol, Math.max(0, t - 0.5) * 0.7);
          }

          const pt = s.pos.clone().addScaledVector(s.right, side * dist);
          pt.y += dy;
          verts.push(pt.x, pt.y, pt.z);
          colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
        }

        if (i < count - 1) {
          for (let c = 0; c < cols - 1; c++) {
            const a = i * cols + c;
            const b = a + 1;
            const d = (i + 1) * cols + c;
            const e = d + 1;
            if (side > 0) indices.push(a, b, d, b, e, d);
            else indices.push(a, d, b, b, d, e);
          }
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, terrainMat);
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
      this.disposables.push(geo);
    }

    // Realistic Animated Ocean Plane (rippling wave crests with controlled specular sheen!)
    if (p.waterColor !== undefined) {
      this.waterTex = TextureFactory.createWaterWaveTexture(p.waterColor, p.isNight);
      const waterGeo = new THREE.PlaneGeometry(2000, this.totalLength + 1200);
      const waterMat = new THREE.MeshPhysicalMaterial({
        map: this.waterTex,
        color: 0xffffff,
        roughness: p.isNight ? 0.2 : 0.48,
        metalness: p.isNight ? 0.36 : 0.14,
        clearcoat: p.isNight ? 0.65 : 0.2,
        clearcoatRoughness: 0.4
      });
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(0, -10.5, -this.totalLength / 2);
      this.worldGroup.add(water);
      this.disposables.push(waterGeo, waterMat, this.waterTex);
    }
  }

  private buildGantriesAndHighwaySigns() {
    this.placeGantry(44, 'START', '#d32f2f');
    this.placeGantry(this.finishS, 'FINISH', '#151820');

    // Authentic Overhead Interstate Highway Signs!
    const signLabels: Record<StageConfig['biome'], Array<[string, string, string]>> = {
      coast: [
        ['PACIFIC HWY 1', 'BIG SUR  •  14 MI', '#0d6b3c'],
        ['COASTAL SCENIC', 'MONTEREY BAY  •  NEXT EXIT', '#0d6b3c']
      ],
      alpine: [
        ['SIERRA PASS', 'ELEVATION 8,200 FT', '#0d6b3c'],
        ['ALPINE SUMMIT', 'WATCH FOR STEEP GRADES', '#0d6b3c']
      ],
      redwood: [
        ['HUMBOLDT REDWOODS', 'AVENUE OF THE GIANTS', '#14532d'],
        ['REDWOOD CANYON', 'WINDING ROAD NEXT 4 MI', '#14532d']
      ],
      desert: [
        ['HISTORIC ROUTE 66', 'MOJAVE CROSSING  •  22 MI', '#0d6b3c'],
        ['RED ROCK CANYON', 'NEXT SERVICES 45 MI', '#0d6b3c']
      ],
      neon: [
        ['BAY EXPRESSWAY', 'DOWNTOWN METRO  •  EXIT 4', '#0f3d5e'],
        ['EXPRESS LANES', 'MIDNIGHT CORRIDOR  •  OPEN', '#3b155e']
      ]
    };

    const labels = signLabels[this.stage.biome];
    const positions = [520, 1550, 2750, 3950];
    positions.forEach((sPos, idx) => {
      if (sPos < this.finishS - 260) {
        const [l1, l2, bg] = labels[idx % labels.length];
        this.placeHighwaySign(sPos, l1, l2, bg);
      }
    });
  }

  private placeGantry(sPos: number, label: string, accent: string) {
    const sample = this.sampleAt(sPos);
    const group = new THREE.Group();
    group.position.copy(sample.pos);
    group.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);

    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.38, 10.6, 10);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, metalness: 0.72, roughness: 0.28 });
    const halfSpan = ROAD_WIDTH / 2 + 1.25;
    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-halfSpan, 5.3, 0);
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(halfSpan, 5.3, 0);

    const bannerTex = TextureFactory.createBannerTexture(label, accent);
    const bannerGeo = new THREE.BoxGeometry(halfSpan * 2 + 1.2, 2.5, 0.45);
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissive: new THREE.Color(accent),
      emissiveIntensity: this.stage.palette.isNight ? 0.65 : 0.2,
      roughness: 0.35
    });
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, 8.9, 0);

    group.add(leftPillar, rightPillar, banner);
    this.worldGroup.add(group);
    this.disposables.push(pillarGeo, pillarMat, bannerGeo, bannerMat, bannerTex);
  }

  private placeHighwaySign(sPos: number, title: string, subtitle: string, bg: string) {
    const sample = this.sampleAt(sPos);
    const group = new THREE.Group();
    group.position.copy(sample.pos);
    group.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);

    const trussMat = new THREE.MeshStandardMaterial({ color: 0x9aa5b1, metalness: 0.75, roughness: 0.32 });
    const halfSpan = ROAD_WIDTH / 2 + 1.6;
    const legGeo = new THREE.CylinderGeometry(0.24, 0.28, 10.0, 8);
    const beamGeo = new THREE.CylinderGeometry(0.16, 0.16, halfSpan * 2 + 0.6, 8);
    beamGeo.rotateZ(Math.PI / 2);

    const leftLeg = new THREE.Mesh(legGeo, trussMat);
    leftLeg.position.set(-halfSpan, 5.0, 0);
    const rightLeg = new THREE.Mesh(legGeo, trussMat);
    rightLeg.position.set(halfSpan, 5.0, 0);
    const topBeam = new THREE.Mesh(beamGeo, trussMat);
    topBeam.position.set(0, 9.65, 0);
    const botBeam = new THREE.Mesh(beamGeo, trussMat);
    botBeam.position.set(0, 8.2, 0);

    // Mount green Interstate sign board cleanly ON THE FRONT FACE (-Z, facing oncoming racer!) so beams NEVER cut across text
    const signTex = TextureFactory.createHighwaySignTexture(title, subtitle, bg);
    const signGeo = new THREE.BoxGeometry(11.4, 2.8, 0.22);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(bg),
      emissiveIntensity: this.stage.palette.isNight ? 0.55 : 0.1,
      roughness: 0.42
    });
    const signBoard = new THREE.Mesh(signGeo, signMat);
    signBoard.position.set(0, 8.95, -0.34);

    group.add(leftLeg, rightLeg, topBeam, botBeam, signBoard);
    this.worldGroup.add(group);
    this.disposables.push(trussMat, legGeo, beamGeo, signTex, signGeo, signMat);
  }

  /**
   * Realistic curved highway streetlamps along the shoulder (warm glow at night / sleek galvanized steel by day)
   */
  private buildHighwayStreetlamps() {
    const isNight = this.stage.palette.isNight;
    const spacing = isNight ? 52 : 96;
    const count = Math.floor((this.totalLength - 140) / spacing);
    const total = isNight ? count * 2 : count;

    const poleGeo = new THREE.CylinderGeometry(0.1, 0.16, 8.8, 7);
    poleGeo.translate(0, 4.4, 0);
    const armGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.0, 6);
    armGeo.rotateZ(Math.PI / 2);
    const lampGeo = new THREE.BoxGeometry(0.95, 0.18, 0.42);

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.78, roughness: 0.34 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: isNight ? 0xe0f7fa : 0xdbeafe,
      emissive: isNight ? 0x38bdf8 : 0xffe4b5,
      emissiveIntensity: isNight ? 3.2 : 0.2
    });

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, total);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, total);
    const bulbs = new THREE.InstancedMesh(lampGeo, bulbMat, total);
    this.disposables.push(poleGeo, armGeo, lampGeo, poleMat, bulbMat);

    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let i = 0; i < count; i++) {
      const s = 70 + i * spacing;
      const sample = this.sampleAt(s);
      const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      const sides = isNight ? [-1, 1] : [i % 2 === 0 ? 1 : -1];

      for (const side of sides) {
        if (idx >= total) break;
        const base = sample.pos.clone().addScaledVector(sample.right, side * (ROAD_WIDTH / 2 + 1.15));
        dummy.position.copy(base);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poles.setMatrixAt(idx, dummy.matrix);

        const armPos = base.clone().addScaledVector(sample.right, -side * 1.4).add(new THREE.Vector3(0, 8.7, 0));
        dummy.position.copy(armPos);
        dummy.rotation.set(0, yaw, side * 0.12);
        dummy.updateMatrix();
        arms.setMatrixAt(idx, dummy.matrix);

        const bulbPos = base.clone().addScaledVector(sample.right, -side * 2.6).add(new THREE.Vector3(0, 8.8, 0));
        dummy.position.copy(bulbPos);
        dummy.rotation.set(0, yaw, 0);
        dummy.updateMatrix();
        bulbs.setMatrixAt(idx, dummy.matrix);

        idx++;
      }
    }

    this.worldGroup.add(poles, arms, bulbs);
  }

  private buildBiomeScenery() {
    const biome = this.stage.biome;
    let seed = this.stage.seed * 31337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const dummy = new THREE.Object3D();

    // Curve chevron signs on sharp turns
    this.buildCurveChevrons(dummy);

    if (biome === 'neon') this.buildNeonCityScenery(rand, dummy);
    else if (biome === 'desert') this.buildDesertScenery(rand, dummy);
    else if (biome === 'coast') this.buildCoastScenery(rand, dummy);
    else if (biome === 'redwood') this.buildRedwoodScenery(rand, dummy);
    else this.buildAlpineScenery(rand, dummy);
  }

  private buildCurveChevrons(dummy: THREE.Object3D) {
    const leftTex = TextureFactory.createChevronTexture(-1);
    const rightTex = TextureFactory.createChevronTexture(1);
    const boardGeo = new THREE.BoxGeometry(1.4, 1.4, 0.12);
    const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.3, 6);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x78909c, metalness: 0.65, roughness: 0.4 });
    const leftMat = new THREE.MeshStandardMaterial({
      map: leftTex,
      emissive: 0x443300,
      emissiveIntensity: this.stage.palette.isNight ? 0.75 : 0.12
    });
    const rightMat = new THREE.MeshStandardMaterial({
      map: rightTex,
      emissive: 0x443300,
      emissiveIntensity: this.stage.palette.isNight ? 0.75 : 0.12
    });
    this.disposables.push(leftTex, rightTex, boardGeo, postGeo, postMat, leftMat, rightMat);

    const list: Array<{ pos: THREE.Vector3; yaw: number; dir: -1 | 1 }> = [];
    for (let i = 20; i < this.samples.length - 20; i += 6) {
      const s = this.samples[i];
      if (Math.abs(s.curvature) > 0.0028) {
        const dir: -1 | 1 = s.curvature > 0 ? 1 : -1;
        const outside = -dir;
        const pos = s.pos.clone().addScaledVector(s.right, outside * (ROAD_WIDTH / 2 + 1.8));
        const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
        list.push({ pos, yaw, dir });
        this.hazards.push({ s: s.s, lateral: outside * (ROAD_WIDTH / 2 + 1.4), radius: 0.7 });
      }
    }
    if (list.length === 0) return;

    const posts = new THREE.InstancedMesh(postGeo, postMat, list.length);
    const lefts = list.filter((x) => x.dir < 0);
    const rights = list.filter((x) => x.dir > 0);
    const lInst = new THREE.InstancedMesh(boardGeo, leftMat, Math.max(1, lefts.length));
    const rInst = new THREE.InstancedMesh(boardGeo, rightMat, Math.max(1, rights.length));

    list.forEach((sp, i) => {
      dummy.position.set(sp.pos.x, sp.pos.y + 1.15, sp.pos.z);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);
    });
    lefts.forEach((sp, i) => {
      dummy.position.set(sp.pos.x, sp.pos.y + 2.3, sp.pos.z);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.updateMatrix();
      lInst.setMatrixAt(i, dummy.matrix);
    });
    rights.forEach((sp, i) => {
      dummy.position.set(sp.pos.x, sp.pos.y + 2.3, sp.pos.z);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.updateMatrix();
      rInst.setMatrixAt(i, dummy.matrix);
    });

    this.worldGroup.add(posts);
    if (lefts.length > 0) this.worldGroup.add(lInst);
    if (rights.length > 0) this.worldGroup.add(rInst);
  }

  /**
   * Realistic California Palm Trees: curved tapered trunk + 6 individual arching frond blades, grounded flush on exact terrain Y!
   */
  private buildCoastScenery(rand: () => number, dummy: THREE.Object3D) {
    const count = 340;
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.36, 11.2, 7);
    trunkGeo.translate(0, 5.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c583c, roughness: 0.92 });

    // Sculpted arching palm frond blade!
    const frondShape = new THREE.Shape();
    frondShape.moveTo(0, 0);
    frondShape.quadraticCurveTo(1.8, 1.0, 4.4, -0.8);
    frondShape.quadraticCurveTo(2.0, 0.25, 0, -0.2);
    const frondGeo = new THREE.ExtrudeGeometry(frondShape, { depth: 0.42, bevelEnabled: false });
    frondGeo.translate(0, 0, -0.21);
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x2e8540,
      roughness: 0.72,
      side: THREE.DoubleSide
    });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const frondsPerTree = 6;
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, count * frondsPerTree);
    this.disposables.push(trunkGeo, trunkMat, frondGeo, frondMat);

    let fi = 0;
    for (let i = 0; i < count; i++) {
      const s = 40 + (i / count) * (this.totalLength - 80);
      const sample = this.sampleAt(s);
      const side = rand() > 0.24 ? 1 : -1;
      const dist = side > 0 ? ROAD_WIDTH / 2 + 3.2 + rand() * 34 : ROAD_WIDTH / 2 + 2.2 + rand() * 2.2;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const groundY = pos.y + this.getTerrainOffsetY(s, side, dist);
      const sc = 0.8 + rand() * 0.65;
      const tilt = (rand() - 0.5) * 0.2;

      dummy.position.set(pos.x, groundY - 0.4, pos.z);
      dummy.rotation.set(tilt, rand() * Math.PI * 2, tilt * 0.5);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      const crownX = pos.x + Math.sin(tilt) * 1.9 * sc;
      const crownY = groundY + 10.7 * sc;
      const baseAngle = rand() * Math.PI * 2;
      for (let f = 0; f < frondsPerTree; f++) {
        dummy.position.set(crownX, crownY, pos.z);
        dummy.rotation.set(0.15, baseAngle + (f / frondsPerTree) * Math.PI * 2, 0.12);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        fronds.setMatrixAt(fi++, dummy.matrix);
      }
    }

    this.worldGroup.add(trunks, fronds);
    this.buildShrubs(220, 0x387a3b, rand, dummy);
    this.buildRocks(140, 0x8f8272, rand, dummy);
  }

  /**
   * Realistic 3-Tiered Layered Pine Trees + Snow-Capped Alpine Peaks
   */
  private buildAlpineScenery(rand: () => number, dummy: THREE.Object3D) {
    const count = 480;
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.36, 3.8, 6);
    trunkGeo.translate(0, 1.9, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4e342e, roughness: 0.95 });

    const tier1Geo = new THREE.ConeGeometry(3.1, 4.8, 9);
    tier1Geo.translate(0, 4.8, 0);
    const tier2Geo = new THREE.ConeGeometry(2.4, 4.4, 9);
    tier2Geo.translate(0, 7.6, 0);
    const tier3Geo = new THREE.ConeGeometry(1.6, 3.8, 9);
    tier3Geo.translate(0, 10.1, 0);

    const mat1 = new THREE.MeshStandardMaterial({ color: 0x164a24, roughness: 0.88 });
    const mat2 = new THREE.MeshStandardMaterial({ color: 0x1e5f2e, roughness: 0.85 });
    const mat3 = new THREE.MeshStandardMaterial({ color: 0x2a763a, roughness: 0.82 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const t1 = new THREE.InstancedMesh(tier1Geo, mat1, count);
    const t2 = new THREE.InstancedMesh(tier2Geo, mat2, count);
    const t3 = new THREE.InstancedMesh(tier3Geo, mat3, count);
    this.disposables.push(trunkGeo, trunkMat, tier1Geo, tier2Geo, tier3Geo, mat1, mat2, mat3);

    for (let i = 0; i < count; i++) {
      const s = 30 + (i / count) * (this.totalLength - 60);
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = ROAD_WIDTH / 2 + 3.5 + rand() * 48;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const groundY = pos.y + this.getTerrainOffsetY(s, side, dist);
      const sc = 0.78 + rand() * 0.95;

      dummy.position.set(pos.x, groundY - 0.5, pos.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      t1.setMatrixAt(i, dummy.matrix);
      t2.setMatrixAt(i, dummy.matrix);
      t3.setMatrixAt(i, dummy.matrix);
    }

    this.worldGroup.add(trunks, t1, t2, t3);
    this.buildRocks(180, 0x6b7280, rand, dummy);
  }

  /**
   * Towering Buttressed Giant Redwoods with Multi-Tiered Lush Canopies & Understory Ferns
   */
  private buildRedwoodScenery(rand: () => number, dummy: THREE.Object3D) {
    const count = 420;
    const trunkGeo = new THREE.CylinderGeometry(0.68, 1.48, 28, 9);
    trunkGeo.translate(0, 14, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c2b1e, roughness: 0.94 });

    const crown1Geo = new THREE.ConeGeometry(5.6, 9.5, 9);
    crown1Geo.translate(0, 21, 0);
    const crown2Geo = new THREE.ConeGeometry(4.4, 8.8, 9);
    crown2Geo.translate(0, 26.5, 0);
    const crown3Geo = new THREE.ConeGeometry(2.8, 7.2, 9);
    crown3Geo.translate(0, 31.2, 0);

    const cMat1 = new THREE.MeshStandardMaterial({ color: 0x0f3b1e, roughness: 0.9 });
    const cMat2 = new THREE.MeshStandardMaterial({ color: 0x18522b, roughness: 0.88 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const c1 = new THREE.InstancedMesh(crown1Geo, cMat1, count);
    const c2 = new THREE.InstancedMesh(crown2Geo, cMat2, count);
    const c3 = new THREE.InstancedMesh(crown3Geo, cMat2, count);
    this.disposables.push(trunkGeo, trunkMat, crown1Geo, crown2Geo, crown3Geo, cMat1, cMat2);

    for (let i = 0; i < count; i++) {
      const s = 30 + (i / count) * (this.totalLength - 60);
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = ROAD_WIDTH / 2 + 3.6 + rand() * 40;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const groundY = pos.y + this.getTerrainOffsetY(s, side, dist);
      const sc = 0.8 + rand() * 0.72;

      dummy.position.set(pos.x, groundY - 0.8, pos.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      c1.setMatrixAt(i, dummy.matrix);
      c2.setMatrixAt(i, dummy.matrix);
      c3.setMatrixAt(i, dummy.matrix);
    }

    this.worldGroup.add(trunks, c1, c2, c3);
    this.buildShrubs(280, 0x225c2e, rand, dummy);
    this.buildRocks(140, 0x4d5950, rand, dummy);
  }

  /**
   * Sculpted Rounded-Cap Saguaro Cacti with Curved Elbow Arms + Terraced Two-Tier Sandstone Mesas
   */
  private buildDesertScenery(rand: () => number, dummy: THREE.Object3D) {
    const count = 340;
    const stemGeo = new THREE.CapsuleGeometry(0.32, 5.4, 6, 10);
    stemGeo.translate(0, 3.0, 0);
    const armGeo = new THREE.CapsuleGeometry(0.21, 2.1, 6, 8);
    const elbowGeo = new THREE.CapsuleGeometry(0.2, 0.7, 6, 8);
    elbowGeo.rotateZ(Math.PI / 2);
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x337338, roughness: 0.86 });

    const stems = new THREE.InstancedMesh(stemGeo, cactusMat, count);
    const leftArms = new THREE.InstancedMesh(armGeo, cactusMat, count);
    const rightArms = new THREE.InstancedMesh(armGeo, cactusMat, count);
    const elbows = new THREE.InstancedMesh(elbowGeo, cactusMat, count * 2);
    this.disposables.push(stemGeo, armGeo, elbowGeo, cactusMat);

    let ei = 0;
    for (let i = 0; i < count; i++) {
      const s = 35 + (i / count) * (this.totalLength - 70);
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = ROAD_WIDTH / 2 + 3.2 + rand() * 44;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const groundY = pos.y + this.getTerrainOffsetY(s, side, dist);
      const sc = 0.75 + rand() * 0.75;
      const rotY = rand() * Math.PI * 2;
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);

      dummy.position.set(pos.x, groundY - 0.3, pos.z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);

      // Left elbow + vertical arm
      dummy.position.set(pos.x + cosR * 0.42 * sc, groundY + 2.6 * sc, pos.z - sinR * 0.42 * sc);
      dummy.updateMatrix();
      elbows.setMatrixAt(ei++, dummy.matrix);

      dummy.position.set(pos.x + cosR * 0.78 * sc, groundY + 3.7 * sc, pos.z - sinR * 0.78 * sc);
      dummy.updateMatrix();
      leftArms.setMatrixAt(i, dummy.matrix);

      // Right elbow + vertical arm
      dummy.position.set(pos.x - cosR * 0.42 * sc, groundY + 2.1 * sc, pos.z + sinR * 0.42 * sc);
      dummy.updateMatrix();
      elbows.setMatrixAt(ei++, dummy.matrix);

      dummy.position.set(pos.x - cosR * 0.78 * sc, groundY + 3.1 * sc, pos.z + sinR * 0.78 * sc);
      dummy.updateMatrix();
      rightArms.setMatrixAt(i, dummy.matrix);
    }

    // Terraced Sandstone Mesas (wide talus base + steep sandstone cliff caprock)
    const mesaCount = 32;
    const baseGeo = new THREE.CylinderGeometry(30, 52, 22, 10);
    baseGeo.translate(0, 9, 0);
    const cliffGeo = new THREE.CylinderGeometry(24, 29, 26, 10);
    cliffGeo.translate(0, 32, 0);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xb05a36, roughness: 0.94 });
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x8f3a24, roughness: 0.9 });

    const bases = new THREE.InstancedMesh(baseGeo, baseMat, mesaCount);
    const cliffs = new THREE.InstancedMesh(cliffGeo, cliffMat, mesaCount);
    this.disposables.push(baseGeo, cliffGeo, baseMat, cliffMat);

    for (let i = 0; i < mesaCount; i++) {
      const s = (i / mesaCount) * this.totalLength;
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = 86 + rand() * 82;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const groundY = pos.y + this.getTerrainOffsetY(s, side, dist);
      const sx = 0.8 + rand() * 1.35;
      const sy = 0.7 + rand() * 1.15;
      dummy.position.set(pos.x, groundY - 4, pos.z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(sx, sy, sx * 0.82);
      dummy.updateMatrix();
      bases.setMatrixAt(i, dummy.matrix);
      cliffs.setMatrixAt(i, dummy.matrix);
    }

    this.worldGroup.add(stems, leftArms, rightArms, elbows, bases, cliffs);
    this.buildShrubs(200, 0x6b7c3e, rand, dummy);
    this.buildRocks(180, 0x8f4e32, rand, dummy);
  }

  /**
   * Realistic Architectural Neon City: Tiered Glass Skyscrapers with Spires + Sleek Glowing Arches
   */
  private buildNeonCityScenery(rand: () => number, dummy: THREE.Object3D) {
    // Sleek glowing highway arches every 115m
    const archSpacing = 115;
    const archCount = Math.floor((this.totalLength - 180) / archSpacing);
    const legGeo = new THREE.CylinderGeometry(0.24, 0.3, 9.4, 8);
    const barGeo = new THREE.CylinderGeometry(0.18, 0.18, ROAD_WIDTH + 2.8, 8);
    barGeo.rotateZ(Math.PI / 2);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 });
    const cyanMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 2.0
    });
    const pinkMat = new THREE.MeshStandardMaterial({
      color: 0xff2a85,
      emissive: 0xff2a85,
      emissiveIntensity: 2.0
    });

    const legs = new THREE.InstancedMesh(legGeo, legMat, archCount * 2);
    const cBars = new THREE.InstancedMesh(barGeo, cyanMat, Math.ceil(archCount / 2));
    const pBars = new THREE.InstancedMesh(barGeo, pinkMat, Math.floor(archCount / 2));
    this.disposables.push(legGeo, barGeo, legMat, cyanMat, pinkMat);

    let li = 0;
    let ci = 0;
    let pi = 0;
    for (let i = 0; i < archCount; i++) {
      const s = 110 + i * archSpacing;
      const sample = this.sampleAt(s);
      const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      const span = ROAD_WIDTH / 2 + 1.2;

      for (const side of [-1, 1]) {
        const p = sample.pos.clone().addScaledVector(sample.right, side * span);
        dummy.position.set(p.x, p.y + 4.7, p.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        legs.setMatrixAt(li++, dummy.matrix);
      }

      dummy.position.set(sample.pos.x, sample.pos.y + 9.4, sample.pos.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      if (i % 2 === 0 && ci < cBars.count) cBars.setMatrixAt(ci++, dummy.matrix);
      else if (pi < pBars.count) pBars.setMatrixAt(pi++, dummy.matrix);
    }

    // Tiered Architectural Glass Skyscrapers (Podium + Tower + Rooftop Crown + Spire!)
    const bTex = TextureFactory.createBuildingTexture();
    const towerGeo = new THREE.BoxGeometry(16, 78, 16);
    towerGeo.translate(0, 39, 0);
    const crownGeo = new THREE.BoxGeometry(10.5, 14, 10.5);
    crownGeo.translate(0, 84, 0);
    const spireGeo = new THREE.CylinderGeometry(0.18, 0.55, 16, 6);
    spireGeo.translate(0, 98, 0);

    const towerMat = new THREE.MeshStandardMaterial({
      map: bTex,
      emissiveMap: bTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.65
    });
    const spireMat = new THREE.MeshStandardMaterial({
      color: 0xff2a85,
      emissive: 0xff2a85,
      emissiveIntensity: 1.8
    });

    const bCount = 130;
    const towers = new THREE.InstancedMesh(towerGeo, towerMat, bCount);
    const crowns = new THREE.InstancedMesh(crownGeo, towerMat, bCount);
    const spires = new THREE.InstancedMesh(spireGeo, spireMat, bCount);
    this.disposables.push(bTex, towerGeo, crownGeo, spireGeo, towerMat, spireMat);

    for (let i = 0; i < bCount; i++) {
      const s = (i / bCount) * this.totalLength;
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = 36 + rand() * 88;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const sx = 0.75 + rand() * 1.1;
      const sy = 0.55 + rand() * 1.45;
      dummy.position.set(pos.x, pos.y - 6, pos.z);
      dummy.rotation.set(0, rand() * Math.PI * 0.5, 0);
      dummy.scale.set(sx, sy, sx * 0.9);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
      crowns.setMatrixAt(i, dummy.matrix);
      spires.setMatrixAt(i, dummy.matrix);
    }

    this.worldGroup.add(legs, cBars, pBars, towers, crowns, spires);
  }

  private buildShrubs(count: number, color: number, rand: () => number, dummy: THREE.Object3D) {
    const geo = new THREE.IcosahedronGeometry(1.15, 1);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    this.disposables.push(geo, mat);

    const isCoast = this.stage.biome === 'coast';
    for (let i = 0; i < count; i++) {
      const s = 24 + rand() * (this.totalLength - 48);
      const sample = this.sampleAt(s);
      // On Pacific Coast keep shrubs on the hillside (+1) so NONE ever float over the ocean!
      const side = isCoast ? 1 : rand() > 0.5 ? 1 : -1;
      const dist = ROAD_WIDTH / 2 + 2.2 + rand() * 20;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const groundY = pos.y + this.getTerrainOffsetY(s, side, dist);
      const sc = 0.55 + rand() * 1.05;
      dummy.position.set(pos.x, groundY + sc * 0.35, pos.z);
      dummy.rotation.set(rand(), rand() * 3, rand());
      dummy.scale.set(sc * 1.4, sc * 0.72, sc * 1.2);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    this.worldGroup.add(inst);
  }

  private buildRocks(count: number, color: number, rand: () => number, dummy: THREE.Object3D) {
    const geo = new THREE.IcosahedronGeometry(1.35, 1);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    this.disposables.push(geo, mat);

    const isCoast = this.stage.biome === 'coast';
    for (let i = 0; i < count; i++) {
      const s = 30 + rand() * (this.totalLength - 60);
      const sample = this.sampleAt(s);
      // On Pacific Coast keep coastal boulders on the inland cliffs (+1) so NONE float over the water!
      const side = isCoast ? 1 : rand() > 0.5 ? 1 : -1;
      const dist = ROAD_WIDTH / 2 + 2.6 + rand() * 26;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const groundY = pos.y + this.getTerrainOffsetY(s, side, dist);
      const sc = 0.55 + rand() * 1.2;
      dummy.position.set(pos.x, groundY + sc * 0.28, pos.z);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(sc * 1.4, sc * 0.72, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    this.worldGroup.add(inst);
  }

  /**
   * Volumetric Multi-Puff 3D Atmospheric Clouds (clusters of soft lit puffs, zero flat octagonal discs!)
   */
  private buildCloudDeck() {
    if (this.stage.palette.isNight) return;
    const cloudCount = 26;
    const puffsPerCloud = 5;
    const geo = new THREE.SphereGeometry(14, 14, 12);
    const mat = new THREE.MeshLambertMaterial({
      color: 0xfff8f0,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    const inst = new THREE.InstancedMesh(geo, mat, cloudCount * puffsPerCloud);
    this.disposables.push(geo, mat);

    const dummy = new THREE.Object3D();
    let s = this.stage.seed * 1337;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    const puffOffsets: Array<[number, number, number, number, number]> = [
      [0, 3.5, 0, 1.35, 0.72],
      [-14, 0, 2, 1.05, 0.58],
      [14, 0.5, -2, 1.1, 0.6],
      [-6, 2, -9, 0.95, 0.56],
      [7, 1.5, 8, 0.9, 0.54]
    ];

    let idx = 0;
    for (let i = 0; i < cloudCount; i++) {
      const along = (i / cloudCount) * this.totalLength;
      const sample = this.sampleAt(along);
      const side = (rand() - 0.5) * 480;
      const base = sample.pos.clone().addScaledVector(sample.right, side);
      const baseY = 135 + rand() * 65;
      const cScale = 0.85 + rand() * 0.85;
      const yaw = rand() * Math.PI * 2;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      for (const [ox, oy, oz, sx, sy] of puffOffsets) {
        const rx = (ox * cosY - oz * sinY) * cScale;
        const rz = (ox * sinY + oz * cosY) * cScale;
        dummy.position.set(base.x + rx, baseY + oy * cScale, base.z + rz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(sx * cScale, sy * cScale, sx * 0.85 * cScale);
        dummy.updateMatrix();
        inst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    this.worldGroup.add(inst);
  }
}
