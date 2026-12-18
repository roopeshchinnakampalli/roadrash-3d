import * as THREE from 'three';
import { StageConfig } from '../types';
import { TextureFactory } from './Textures';

export interface RoadSample {
  s: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  curvature: number; // Signed radians/meter (positive = curving right)
  slope: number; // dy/ds
  bank: number; // subtle roll angle
}

export interface RoadsideHazard {
  s: number;
  lateral: number; // meters from road center (|lateral| > roadHalfWidth)
  radius: number;
}

export const ROAD_WIDTH = 16.5; // Total asphalt + curb + shoulder ribbon width (meters)
export const PLAYABLE_HALF_WIDTH = 6.2; // Asphalt half-width (-6.2..+6.2 is 3 lanes)
export const OFFROAD_MAX_LATERAL = 10.2;

export class TrackSpline {
  public readonly stage: StageConfig;
  public readonly samples: RoadSample[] = [];
  public readonly sampleStep: number = 4; // 4m between samples
  public readonly finishS: number;
  public readonly totalLength: number;
  public readonly hazards: RoadsideHazard[] = [];
  public readonly worldGroup: THREE.Group = new THREE.Group();

  private disposables: Array<{ dispose: () => void }> = [];

  constructor(stage: StageConfig) {
    this.stage = stage;
    this.finishS = stage.lengthMeters;
    this.totalLength = stage.lengthMeters + 420; // Run-off straight after finish gantry

    this.generateSplineSamples();
    this.buildRoadGeometry();
    this.buildTerrainAndWater();
    this.buildGantries();
    this.buildBiomeScenery();
  }

  public dispose() {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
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

  public getWorldPosition(s: number, lateral: number, heightAboveRoad: number = 0): THREE.Vector3 {
    const sample = this.sampleAt(s);
    return sample.pos
      .clone()
      .addScaledVector(sample.right, lateral)
      .addScaledVector(sample.up, heightAboveRoad);
  }

  private generateSplineSamples() {
    const count = Math.ceil(this.totalLength / this.sampleStep) + 1;
    const biome = this.stage.biome;
    const seedPhase = this.stage.seed * 0.13;

    // Integrate heading + elevation along arc length s for realistic highway geometry
    let heading = 0; // 0 points along -Z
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

      // Biome-specific curvature (radians per meter)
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
        // Neon Expressway: sleek sweeping elevated bends
        curv = (Math.sin(s * 0.0056 + seedPhase) * 0.0048 + Math.cos(s * 0.0124) * 0.0024) * envelope;
      }

      // Biome-specific elevation hills (including punchy crest-jump waves!)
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
      // Keep highway generally advancing north (-Z) so sun/ocean framing stays gorgeous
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
      const slope = (next.y - prev.y) / Math.max(0.01, (Math.min(count - 1, i + 1) - Math.max(0, i - 1)) * this.sampleStep);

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

      const vCoord = sample.s / 18; // 18m UV repeat per asphalt tile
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
      roughnessMap: textures.roughnessMap,
      bumpMap: textures.bumpMap,
      bumpScale: 0.04,
      roughness: p.isNight ? 0.28 : 0.82 - p.asphaltWetness * 0.45,
      metalness: p.isNight ? 0.35 : 0.08
    });

    const roadMesh = new THREE.Mesh(geo, mat);
    roadMesh.receiveShadow = true;
    this.worldGroup.add(roadMesh);
    this.disposables.push(geo, mat, textures.map, textures.roughnessMap, textures.bumpMap);

    // Build continuous metallic guardrails along outer shoulders
    this.buildGuardrails();
  }

  private buildGuardrails() {
    const count = this.samples.length;
    const isNeon = this.stage.biome === 'neon';
    const railOffset = ROAD_WIDTH / 2 + 0.55;
    const railHeight = 0.85;
    const railThickness = 0.34;

    const railMat = new THREE.MeshStandardMaterial({
      color: isNeon ? 0x263248 : 0xb8c2cc,
      metalness: 0.72,
      roughness: 0.35,
      emissive: isNeon ? 0x004a66 : 0x000000,
      emissiveIntensity: isNeon ? 0.6 : 0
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
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
      this.disposables.push(geo);
    }

    // Instanced guardrail posts every 12m
    const postGeo = new THREE.BoxGeometry(0.16, 1.05, 0.16);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x546e7a, metalness: 0.6, roughness: 0.5 });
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

  private buildTerrainAndWater() {
    const count = this.samples.length;
    const p = this.stage.palette;
    const roadEdge = ROAD_WIDTH / 2;

    // 4-point terrain skirt per side per road sample so ground hills rise naturally away from road
    const sideSteps = [0, 8, 45, 190];
    const terrainMat = new THREE.MeshStandardMaterial({
      color: p.terrainColor,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true
    });
    this.disposables.push(terrainMat);

    for (const side of [-1, 1]) {
      const cols = sideSteps.length;
      const verts: number[] = [];
      const indices: number[] = [];

      for (let i = 0; i < count; i++) {
        const s = this.samples[i];
        for (let c = 0; c < cols; c++) {
          const dist = roadEdge + sideSteps[c];
          let dy = -0.18;
          if (c === 1) {
            dy = this.stage.biome === 'coast' && side < 0 ? -2.2 : 0.25;
          } else if (c === 2) {
            if (this.stage.biome === 'coast' && side < 0) {
              dy = -16; // Drops into Pacific Ocean on the left!
            } else if (this.stage.biome === 'neon') {
              dy = -3.5;
            } else {
              const ridge = Math.sin(s.s * 0.015 + c + side) * 4.5 + Math.cos(s.s * 0.032) * 2.4;
              dy = (this.stage.biome === 'alpine' ? 10 : 4.5) + ridge;
            }
          } else if (c === 3) {
            if (this.stage.biome === 'coast' && side < 0) {
              dy = -26;
            } else if (this.stage.biome === 'neon') {
              dy = -5;
            } else {
              const peak = Math.abs(Math.sin(s.s * 0.0085 + side * 1.4)) * (this.stage.biome === 'alpine' ? 58 : 28);
              dy = 10 + peak;
            }
          }

          const pt = s.pos.clone().addScaledVector(s.right, side * dist);
          pt.y += dy;
          verts.push(pt.x, pt.y, pt.z);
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
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, terrainMat);
      mesh.receiveShadow = true;
      this.worldGroup.add(mesh);
      this.disposables.push(geo);
    }

    // Shimmering ocean water plane for Pacific Coast & Neon Expressway
    if (p.waterColor !== undefined) {
      const waterGeo = new THREE.PlaneGeometry(1800, this.totalLength + 1200);
      const waterMat = new THREE.MeshStandardMaterial({
        color: p.waterColor,
        roughness: p.isNight ? 0.14 : 0.24,
        metalness: 0.65
      });
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(0, -10.5, -this.totalLength / 2);
      this.worldGroup.add(water);
      this.disposables.push(waterGeo, waterMat);
    }
  }

  private buildGantries() {
    this.placeGantry(44, 'START', '#d32f2f');
    this.placeGantry(this.finishS, 'FINISH', '#151820');
  }

  private placeGantry(sPos: number, label: string, accent: string) {
    const sample = this.sampleAt(sPos);
    const group = new THREE.Group();
    group.position.copy(sample.pos);
    const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
    group.rotation.y = yaw;

    const pillarGeo = new THREE.BoxGeometry(0.9, 10.5, 0.9);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0xd0d8e0,
      metalness: 0.6,
      roughness: 0.35
    });
    const halfSpan = ROAD_WIDTH / 2 + 1.2;
    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-halfSpan, 5.25, 0);
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(halfSpan, 5.25, 0);

    const bannerTex = TextureFactory.createBannerTexture(label, accent);
    const bannerGeo = new THREE.BoxGeometry(halfSpan * 2 + 1.2, 2.7, 0.55);
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissive: new THREE.Color(accent),
      emissiveIntensity: this.stage.palette.isNight ? 0.75 : 0.22,
      roughness: 0.4
    });
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, 8.9, 0);

    group.add(leftPillar, rightPillar, banner);
    this.worldGroup.add(group);
    this.disposables.push(pillarGeo, pillarMat, bannerGeo, bannerMat, bannerTex);
  }

  private buildBiomeScenery() {
    const biome = this.stage.biome;
    let seed = this.stage.seed * 31337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const dummy = new THREE.Object3D();

    // 1. Curve Chevron Signs on sharp turns (every biome!)
    const leftChevTex = TextureFactory.createChevronTexture(-1);
    const rightChevTex = TextureFactory.createChevronTexture(1);
    const signBoardGeo = new THREE.BoxGeometry(1.5, 1.5, 0.14);
    const signPostGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6);
    const signPostMat = new THREE.MeshStandardMaterial({ color: 0x78909c, metalness: 0.6, roughness: 0.4 });
    const leftSignMat = new THREE.MeshStandardMaterial({
      map: leftChevTex,
      emissive: 0x554400,
      emissiveIntensity: this.stage.palette.isNight ? 0.85 : 0.18
    });
    const rightSignMat = new THREE.MeshStandardMaterial({
      map: rightChevTex,
      emissive: 0x554400,
      emissiveIntensity: this.stage.palette.isNight ? 0.85 : 0.18
    });
    this.disposables.push(leftChevTex, rightChevTex, signBoardGeo, signPostGeo, signPostMat, leftSignMat, rightSignMat);

    const signPlacements: Array<{ pos: THREE.Vector3; yaw: number; dir: -1 | 1 }> = [];
    for (let i = 20; i < this.samples.length - 20; i += 6) {
      const s = this.samples[i];
      if (Math.abs(s.curvature) > 0.0028) {
        const dir: -1 | 1 = s.curvature > 0 ? 1 : -1;
        const outside = -dir; // Place on outside edge of turn
        const pos = s.pos.clone().addScaledVector(s.right, outside * (ROAD_WIDTH / 2 + 1.8));
        const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
        signPlacements.push({ pos, yaw, dir });
        this.hazards.push({ s: s.s, lateral: outside * (ROAD_WIDTH / 2 + 1.4), radius: 0.7 });
      }
    }

    if (signPlacements.length > 0) {
      const postInst = new THREE.InstancedMesh(signPostGeo, signPostMat, signPlacements.length);
      const leftSigns = signPlacements.filter((x) => x.dir < 0);
      const rightSigns = signPlacements.filter((x) => x.dir > 0);
      const leftInst = new THREE.InstancedMesh(signBoardGeo, leftSignMat, Math.max(1, leftSigns.length));
      const rightInst = new THREE.InstancedMesh(signBoardGeo, rightSignMat, Math.max(1, rightSigns.length));

      signPlacements.forEach((sp, idx) => {
        dummy.position.set(sp.pos.x, sp.pos.y + 1.2, sp.pos.z);
        dummy.rotation.set(0, sp.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postInst.setMatrixAt(idx, dummy.matrix);
      });
      leftSigns.forEach((sp, idx) => {
        dummy.position.set(sp.pos.x, sp.pos.y + 2.4, sp.pos.z);
        dummy.rotation.set(0, sp.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        leftInst.setMatrixAt(idx, dummy.matrix);
      });
      rightSigns.forEach((sp, idx) => {
        dummy.position.set(sp.pos.x, sp.pos.y + 2.4, sp.pos.z);
        dummy.rotation.set(0, sp.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rightInst.setMatrixAt(idx, dummy.matrix);
      });

      this.worldGroup.add(postInst);
      if (leftSigns.length > 0) this.worldGroup.add(leftInst);
      if (rightSigns.length > 0) this.worldGroup.add(rightInst);
    }

    // 2. Biome-Specific Instanced 3D Scenery!
    if (biome === 'neon') {
      this.buildNeonCityScenery(rand, dummy);
    } else if (biome === 'desert') {
      this.buildDesertScenery(rand, dummy);
    } else if (biome === 'coast') {
      this.buildCoastScenery(rand, dummy);
    } else if (biome === 'redwood') {
      this.buildRedwoodScenery(rand, dummy);
    } else {
      this.buildAlpineScenery(rand, dummy);
    }
  }

  private buildCoastScenery(rand: () => number, dummy: THREE.Object3D) {
    // Instanced Palm Trunks + Lush Crown Frond Clusters + Coastal Boulders
    const count = 420;
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.42, 11.5, 6);
    trunkGeo.translate(0, 5.75, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a563c, roughness: 0.9 });

    const crownGeo = new THREE.ConeGeometry(3.8, 2.2, 7);
    crownGeo.scale(1, 0.55, 1);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x2d8a3e, roughness: 0.8, flatShading: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
    this.disposables.push(trunkGeo, trunkMat, crownGeo, crownMat);

    for (let i = 0; i < count; i++) {
      const s = 40 + (i / count) * (this.totalLength - 80);
      const sample = this.sampleAt(s);
      // More palms on right cliffside, scattered palms along left coastal rim
      const side = rand() > 0.28 ? 1 : -1;
      const dist = side > 0 ? ROAD_WIDTH / 2 + 3.2 + rand() * 34 : ROAD_WIDTH / 2 + 2.4 + rand() * 3.5;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const scale = 0.8 + rand() * 0.65;
      const tilt = (rand() - 0.5) * 0.24;

      dummy.position.set(pos.x, pos.y - 0.3, pos.z);
      dummy.rotation.set(tilt, rand() * Math.PI * 2, tilt * 0.6);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(pos.x + Math.sin(tilt) * 2.2 * scale, pos.y + 11.2 * scale, pos.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(scale * 1.1, scale, scale * 1.1);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    }

    this.worldGroup.add(trunks, crowns);
    this.buildRocks(140, 0x8d8273, rand, dummy);
  }

  private buildAlpineScenery(rand: () => number, dummy: THREE.Object3D) {
    // Instanced Multi-Tiered Pines + Snow-Capped 3D Mountain Peaks
    const count = 560;
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 3.6, 5);
    trunkGeo.translate(0, 1.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4e342e, roughness: 0.95 });

    const foliageGeo = new THREE.ConeGeometry(2.6, 9.5, 6);
    foliageGeo.translate(0, 7.2, 0);
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1e5c2c, roughness: 0.85, flatShading: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const cones = new THREE.InstancedMesh(foliageGeo, foliageMat, count);
    this.disposables.push(trunkGeo, trunkMat, foliageGeo, foliageMat);

    for (let i = 0; i < count; i++) {
      const s = 30 + (i / count) * (this.totalLength - 60);
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = ROAD_WIDTH / 2 + 3.5 + rand() * 44;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const sc = 0.8 + rand() * 0.9;

      dummy.position.set(pos.x, pos.y - 0.3, pos.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      cones.setMatrixAt(i, dummy.matrix);
    }

    // Distant Snow-Capped Peaks
    const peakCount = 38;
    const peakGeo = new THREE.ConeGeometry(46, 92, 5);
    peakGeo.translate(0, 40, 0);
    const peakMat = new THREE.MeshStandardMaterial({ color: 0x56647a, roughness: 0.92, flatShading: true });
    const capGeo = new THREE.ConeGeometry(16, 30, 5);
    capGeo.translate(0, 72, 0);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xeef5fc, roughness: 0.7, flatShading: true });

    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
    const caps = new THREE.InstancedMesh(capGeo, capMat, peakCount);
    this.disposables.push(peakGeo, peakMat, capGeo, capMat);

    for (let i = 0; i < peakCount; i++) {
      const s = (i / peakCount) * this.totalLength;
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * (88 + rand() * 75));
      const sc = 0.85 + rand() * 1.1;
      dummy.position.set(pos.x, pos.y - 8, pos.z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
      caps.setMatrixAt(i, dummy.matrix);
    }

    this.worldGroup.add(trunks, cones, peaks, caps);
    this.buildRocks(180, 0x6b7280, rand, dummy);
  }

  private buildRedwoodScenery(rand: () => number, dummy: THREE.Object3D) {
    // Massive 28m Giant Sequoias lining the misty corridor
    const count = 480;
    const trunkGeo = new THREE.CylinderGeometry(0.75, 1.35, 26, 7);
    trunkGeo.translate(0, 13, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d2a1c, roughness: 0.95 });

    const crownGeo = new THREE.ConeGeometry(5.2, 14, 7);
    crownGeo.translate(0, 25, 0);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x144524, roughness: 0.88, flatShading: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
    this.disposables.push(trunkGeo, trunkMat, crownGeo, crownMat);

    for (let i = 0; i < count; i++) {
      const s = 30 + (i / count) * (this.totalLength - 60);
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = ROAD_WIDTH / 2 + 3.4 + rand() * 38;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const sc = 0.85 + rand() * 0.75;

      dummy.position.set(pos.x, pos.y - 0.5, pos.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      crowns.setMatrixAt(i, dummy.matrix);
    }

    this.worldGroup.add(trunks, crowns);
    this.buildRocks(140, 0x4f5b52, rand, dummy);
  }

  private buildDesertScenery(rand: () => number, dummy: THREE.Object3D) {
    // 3D Saguaro Cacti + Massive Flat-Top Red-Rock Mesas
    const count = 360;
    const stemGeo = new THREE.CylinderGeometry(0.32, 0.38, 6.2, 6);
    stemGeo.translate(0, 3.1, 0);
    const armGeo = new THREE.CylinderGeometry(0.22, 0.24, 2.6, 5);
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x2f7032, roughness: 0.88 });

    const stems = new THREE.InstancedMesh(stemGeo, cactusMat, count);
    const leftArms = new THREE.InstancedMesh(armGeo, cactusMat, count);
    const rightArms = new THREE.InstancedMesh(armGeo, cactusMat, count);
    this.disposables.push(stemGeo, armGeo, cactusMat);

    for (let i = 0; i < count; i++) {
      const s = 35 + (i / count) * (this.totalLength - 70);
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = ROAD_WIDTH / 2 + 3.0 + rand() * 44;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const sc = 0.75 + rand() * 0.75;
      const rotY = rand() * Math.PI * 2;

      dummy.position.set(pos.x, pos.y - 0.2, pos.z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);

      // Left arm offset
      dummy.position.set(
        pos.x + Math.cos(rotY) * 0.78 * sc,
        pos.y + 3.6 * sc,
        pos.z - Math.sin(rotY) * 0.78 * sc
      );
      dummy.rotation.set(0, rotY, 0.12);
      dummy.updateMatrix();
      leftArms.setMatrixAt(i, dummy.matrix);

      // Right arm offset
      dummy.position.set(
        pos.x - Math.cos(rotY) * 0.78 * sc,
        pos.y + 2.9 * sc,
        pos.z + Math.sin(rotY) * 0.78 * sc
      );
      dummy.rotation.set(0, rotY, -0.12);
      dummy.updateMatrix();
      rightArms.setMatrixAt(i, dummy.matrix);
    }

    // Iconic Flat-Top Red-Rock Mesas
    const mesaCount = 34;
    const mesaGeo = new THREE.CylinderGeometry(24, 38, 42, 7);
    mesaGeo.translate(0, 19, 0);
    const mesaMat = new THREE.MeshStandardMaterial({ color: 0x9c422a, roughness: 0.92, flatShading: true });
    const mesas = new THREE.InstancedMesh(mesaGeo, mesaMat, mesaCount);
    this.disposables.push(mesaGeo, mesaMat);

    for (let i = 0; i < mesaCount; i++) {
      const s = (i / mesaCount) * this.totalLength;
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * (80 + rand() * 80));
      const sx = 0.8 + rand() * 1.4;
      const sy = 0.7 + rand() * 1.2;
      dummy.position.set(pos.x, pos.y - 4, pos.z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(sx, sy, sx * 0.85);
      dummy.updateMatrix();
      mesas.setMatrixAt(i, dummy.matrix);
    }

    this.worldGroup.add(stems, leftArms, rightArms, mesas);
    this.buildRocks(180, 0x8f4e32, rand, dummy);
  }

  private buildNeonCityScenery(rand: () => number, dummy: THREE.Object3D) {
    // 1. Overhead Glowing Neon Highway Arches every 95m!
    const archSpacing = 95;
    const archCount = Math.floor((this.totalLength - 160) / archSpacing);
    const legGeo = new THREE.BoxGeometry(0.45, 9.2, 0.45);
    const barGeo = new THREE.BoxGeometry(ROAD_WIDTH + 2.4, 0.42, 0.42);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1c2436, metalness: 0.8, roughness: 0.3 });
    const neonCyanMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 2.2
    });
    const neonPinkMat = new THREE.MeshStandardMaterial({
      color: 0xff2a85,
      emissive: 0xff2a85,
      emissiveIntensity: 2.2
    });

    const legs = new THREE.InstancedMesh(legGeo, legMat, archCount * 2);
    const cyanBars = new THREE.InstancedMesh(barGeo, neonCyanMat, Math.ceil(archCount / 2));
    const pinkBars = new THREE.InstancedMesh(barGeo, neonPinkMat, Math.floor(archCount / 2));
    this.disposables.push(legGeo, barGeo, legMat, neonCyanMat, neonPinkMat);

    let li = 0;
    let ci = 0;
    let pi = 0;
    for (let i = 0; i < archCount; i++) {
      const s = 90 + i * archSpacing;
      const sample = this.sampleAt(s);
      const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      const span = ROAD_WIDTH / 2 + 1.0;

      for (const side of [-1, 1]) {
        const p = sample.pos.clone().addScaledVector(sample.right, side * span);
        dummy.position.set(p.x, p.y + 4.6, p.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        legs.setMatrixAt(li++, dummy.matrix);
      }

      dummy.position.set(sample.pos.x, sample.pos.y + 9.2, sample.pos.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      if (i % 2 === 0 && ci < cyanBars.count) cyanBars.setMatrixAt(ci++, dummy.matrix);
      else if (pi < pinkBars.count) pinkBars.setMatrixAt(pi++, dummy.matrix);
    }

    this.worldGroup.add(legs, cyanBars, pinkBars);

    // 2. Glowing Distant Cyberpunk Skyscraper Towers
    const bTex = TextureFactory.createBuildingTexture();
    const bGeo = new THREE.BoxGeometry(18, 85, 18);
    bGeo.translate(0, 40, 0);
    const bMat = new THREE.MeshStandardMaterial({
      map: bTex,
      emissiveMap: bTex,
      emissive: 0xffffff,
      emissiveIntensity: 1.1,
      roughness: 0.4,
      metalness: 0.5
    });
    const bCount = 130;
    const buildings = new THREE.InstancedMesh(bGeo, bMat, bCount);
    this.disposables.push(bTex, bGeo, bMat);

    for (let i = 0; i < bCount; i++) {
      const s = (i / bCount) * this.totalLength;
      const sample = this.sampleAt(s);
      const side = i % 2 === 0 ? 1 : -1;
      const dist = 34 + rand() * 75;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      dummy.position.set(pos.x, pos.y - 6, pos.z);
      dummy.rotation.set(0, rand() * Math.PI * 0.5, 0);
      dummy.scale.set(0.7 + rand() * 1.1, 0.5 + rand() * 1.6, 0.7 + rand() * 1.1);
      dummy.updateMatrix();
      buildings.setMatrixAt(i, dummy.matrix);
    }

    this.worldGroup.add(buildings);
  }

  private buildRocks(count: number, color: number, rand: () => number, dummy: THREE.Object3D) {
    const rockGeo = new THREE.DodecahedronGeometry(1.4, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color, roughness: 0.94, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, count);
    this.disposables.push(rockGeo, rockMat);

    for (let i = 0; i < count; i++) {
      const s = 30 + rand() * (this.totalLength - 60);
      const sample = this.sampleAt(s);
      const side = rand() > 0.5 ? 1 : -1;
      const dist = ROAD_WIDTH / 2 + 2.5 + rand() * 24;
      const pos = sample.pos.clone().addScaledVector(sample.right, side * dist);
      const sc = 0.5 + rand() * 1.3;
      dummy.position.set(pos.x, pos.y + sc * 0.4, pos.z);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(sc * 1.3, sc * 0.8, sc);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    this.worldGroup.add(rocks);
  }
}
