import * as THREE from 'three';

const MAX_SKIDS = 110;
const RIBBON_POINTS = 26;

/**
 * Pooled GPU 3D Tire Skid Marks + Akira-Style Dual Glowing Light Ribbons (Nitro / Neon Expressway)
 */
export class TrailEffects {
  public readonly group = new THREE.Group();

  // 1. Pooled Tire Skid Marks on Asphalt
  private skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;
  private skidDummy = new THREE.Object3D();
  private lastSkidPos = new THREE.Vector3();
  private hasLastSkid = false;

  // 2. Twin Glowing Taillight / Nitro Motion Ribbons
  private leftRibbonGeo: THREE.BufferGeometry;
  private rightRibbonGeo: THREE.BufferGeometry;
  private leftRibbonMat: THREE.MeshBasicMaterial;
  private rightRibbonMat: THREE.MeshBasicMaterial;
  private leftRibbonMesh: THREE.Mesh;
  private rightRibbonMesh: THREE.Mesh;
  private leftTrail: THREE.Vector3[] = [];
  private rightTrail: THREE.Vector3[] = [];
  private ribbonActive = false;

  constructor() {
    // Skid mark flat asphalt strips
    const skidGeo = new THREE.PlaneGeometry(0.32, 1.35);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0b0c10,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, MAX_SKIDS);
    this.skidMesh.frustumCulled = false;

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skidMesh.setMatrixAt(i, zeroMat);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.skidMesh);

    // Dynamic Light-Trail Ribbons
    const makeRibbon = () => {
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(RIBBON_POINTS * 2 * 3);
      const colors = new Float32Array(RIBBON_POINTS * 2 * 3);
      const indices: number[] = [];
      for (let i = 0; i < RIBBON_POINTS - 1; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setIndex(indices);

      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      return { geo, mat, mesh };
    };

    const left = makeRibbon();
    const right = makeRibbon();
    this.leftRibbonGeo = left.geo;
    this.leftRibbonMat = left.mat;
    this.leftRibbonMesh = left.mesh;
    this.rightRibbonGeo = right.geo;
    this.rightRibbonMat = right.mat;
    this.rightRibbonMesh = right.mesh;
    this.group.add(this.leftRibbonMesh, this.rightRibbonMesh);
  }

  public reset() {
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skidMesh.setMatrixAt(i, zeroMat);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidCursor = 0;
    this.hasLastSkid = false;
    this.leftTrail = [];
    this.rightTrail = [];
    this.leftRibbonMesh.visible = false;
    this.rightRibbonMesh.visible = false;
  }

  public stampSkid(pos: THREE.Vector3, forward: THREE.Vector3, up: THREE.Vector3, widthScale: number = 1) {
    if (this.hasLastSkid && pos.distanceToSquared(this.lastSkidPos) < 0.7) return;
    this.lastSkidPos.copy(pos);
    this.hasLastSkid = true;

    const target = pos.clone().add(forward);
    this.skidDummy.position.copy(pos).addScaledVector(up, 0.04);
    this.skidDummy.up.copy(up);
    this.skidDummy.lookAt(target.addScaledVector(up, 0.04));
    this.skidDummy.scale.set(widthScale, 1, 1);
    this.skidDummy.updateMatrix();

    this.skidMesh.setMatrixAt(this.skidCursor++ % MAX_SKIDS, this.skidDummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  public endSkidStroke() {
    this.hasLastSkid = false;
  }

  public updateLightRibbons(
    active: boolean,
    leftWorldPos: THREE.Vector3,
    rightWorldPos: THREE.Vector3,
    upDir: THREE.Vector3,
    colorHex: number
  ) {
    if (!active) {
      if (this.ribbonActive) {
        this.leftTrail = [];
        this.rightTrail = [];
        this.leftRibbonMesh.visible = false;
        this.rightRibbonMesh.visible = false;
        this.ribbonActive = false;
      }
      return;
    }

    this.ribbonActive = true;
    this.leftRibbonMesh.visible = true;
    this.rightRibbonMesh.visible = true;

    this.leftTrail.unshift(leftWorldPos.clone());
    this.rightTrail.unshift(rightWorldPos.clone());
    if (this.leftTrail.length > RIBBON_POINTS) this.leftTrail.pop();
    if (this.rightTrail.length > RIBBON_POINTS) this.rightTrail.pop();

    const col = new THREE.Color(colorHex);
    this.writeRibbonGeo(this.leftRibbonGeo, this.leftTrail, upDir, col);
    this.writeRibbonGeo(this.rightRibbonGeo, this.rightTrail, upDir, col);
  }

  private writeRibbonGeo(
    geo: THREE.BufferGeometry,
    pts: THREE.Vector3[],
    upDir: THREE.Vector3,
    col: THREE.Color
  ) {
    const posArr = (geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const colArr = (geo.attributes.color as THREE.BufferAttribute).array as Float32Array;
    const count = pts.length;
    if (count < 2) return;

    for (let i = 0; i < RIBBON_POINTS; i++) {
      const p = pts[Math.min(i, count - 1)];
      const fade = i < count ? Math.pow(1 - i / Math.max(1, count - 1), 1.6) : 0;
      const halfH = 0.085 * fade;

      const vi = i * 6;
      posArr[vi] = p.x + upDir.x * halfH;
      posArr[vi + 1] = p.y + upDir.y * halfH;
      posArr[vi + 2] = p.z + upDir.z * halfH;

      posArr[vi + 3] = p.x - upDir.x * halfH;
      posArr[vi + 4] = p.y - upDir.y * halfH;
      posArr[vi + 5] = p.z - upDir.z * halfH;

      const intensity = fade * 0.95;
      colArr[vi] = col.r * intensity;
      colArr[vi + 1] = col.g * intensity;
      colArr[vi + 2] = col.b * intensity;
      colArr[vi + 3] = col.r * intensity;
      colArr[vi + 4] = col.g * intensity;
      colArr[vi + 5] = col.b * intensity;
    }

    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose() {
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.leftRibbonGeo.dispose();
    this.leftRibbonMat.dispose();
    this.rightRibbonGeo.dispose();
    this.rightRibbonMat.dispose();
  }
}
