import * as THREE from 'three';
import { WeaponType } from '../types';

export interface BikeVisualOptions {
  bodyColor: number;
  accentColor: number;
  rimColor: number;
  jacketColor: number;
  helmetColor: number;
  emissiveAccent: number;
  metalnessOverride?: number;
  roughnessOverride?: number;
  clearcoatOverride?: number;
  isPolice?: boolean;
  isPlayer?: boolean;
}

export interface BikeRig {
  root: THREE.Group;
  leanGroup: THREE.Group;
  frontWheel: THREE.Object3D;
  rearWheel: THREE.Object3D;
  torsoPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftClub: THREE.Object3D;
  rightClub: THREE.Object3D;
  leftChain: THREE.Object3D;
  rightChain: THREE.Object3D;
  nitroFlames: THREE.Group;
  taillightMat: THREE.MeshStandardMaterial;
  leftTailAnchor: THREE.Object3D;
  rightTailAnchor: THREE.Object3D;
  brakeLight?: THREE.PointLight;
  policeLightRed?: THREE.PointLight;
  policeLightBlue?: THREE.PointLight;
  policeBeaconRed?: THREE.MeshStandardMaterial;
  policeBeaconBlue?: THREE.MeshStandardMaterial;
  headlight?: THREE.SpotLight;
  updateAnimation: (params: {
    dt: number;
    speedMps: number;
    lean: number; // -1..1
    pitch?: number; // positive = wheelie nose-up, negative = brake dive
    braking: boolean;
    nitroActive: boolean;
    attackType: 'none' | 'punch' | 'kick';
    attackSide: -1 | 1;
    attackProgress: number; // 0..1
    weapon: WeaponType;
    crashed: boolean;
    crashTime: number;
    sirenActive?: boolean;
    animTime: number;
  }) => void;
}

/**
 * Shared procedural geometries built once and reused across all bikes/cars for fast startup & 60 FPS!
 */
class SharedGeometries {
  private static initialized = false;
  public static fairingGeo: THREE.ExtrudeGeometry;
  public static bellyPanGeo: THREE.ExtrudeGeometry;
  public static tailCowlGeo: THREE.ExtrudeGeometry;
  public static tankGeo: THREE.ExtrudeGeometry;
  public static saddleGeo: THREE.ExtrudeGeometry;
  public static windshieldGeo: THREE.CylinderGeometry;
  public static frontFenderGeo: THREE.TorusGeometry;
  public static rearTireGeo: THREE.TorusGeometry;
  public static frontTireGeo: THREE.TorusGeometry;
  public static coupeGeo: THREE.ExtrudeGeometry;
  public static sedanGeo: THREE.ExtrudeGeometry;
  public static suvGeo: THREE.ExtrudeGeometry;

  public static ensure() {
    if (this.initialized) return;

    // 1. Sleek Ducati Panigale / Ninja-style aerodynamic shark-nose & side fairing (clears front wheel & gold forks!)
    const fairingShape = new THREE.Shape();
    // Note: after rotateY(-PI/2), shape +X maps to +Z (rear) and shape -X maps to -Z (front)
    fairingShape.moveTo(-1.08, 0.88); // sharp aggressive shark-nose tip cleanly above front tire
    fairingShape.bezierCurveTo(-0.96, 1.03, -0.76, 1.09, -0.54, 1.05); // upper nose flowing into windscreen base
    fairingShape.lineTo(-0.32, 0.9); // cockpit recess
    fairingShape.bezierCurveTo(-0.14, 0.8, -0.02, 0.62, -0.08, 0.37); // aerodynamic side cowling trailing edge
    fairingShape.lineTo(-0.44, 0.35); // lower cowling meeting carbon belly pan
    fairingShape.bezierCurveTo(-0.47, 0.56, -0.56, 0.74, -0.75, 0.79); // crisp wheel-well arch exposing USD forks!
    fairingShape.bezierCurveTo(-0.9, 0.8, -1.01, 0.82, -1.08, 0.88); // chin air intake back to nose tip
    this.fairingGeo = new THREE.ExtrudeGeometry(fairingShape, {
      depth: 0.32,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.022,
      bevelSegments: 4,
      curveSegments: 16
    });
    this.fairingGeo.translate(0, 0, -0.16);
    this.fairingGeo.rotateY(-Math.PI / 2);

    // 2. Sculpted lower belly pan
    const bellyShape = new THREE.Shape();
    bellyShape.moveTo(-0.48, 0.36);
    bellyShape.lineTo(0.42, 0.33);
    bellyShape.bezierCurveTo(0.47, 0.25, 0.34, 0.19, 0.18, 0.2);
    bellyShape.lineTo(-0.42, 0.23);
    bellyShape.bezierCurveTo(-0.52, 0.26, -0.53, 0.32, -0.48, 0.36);
    this.bellyPanGeo = new THREE.ExtrudeGeometry(bellyShape, {
      depth: 0.3,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 3
    });
    this.bellyPanGeo.translate(0, 0, -0.15);
    this.bellyPanGeo.rotateY(-Math.PI / 2);

    // 3. Contoured Teardrop Superbike Fuel Tank
    const tankShape = new THREE.Shape();
    tankShape.moveTo(-0.44, 0.88);
    tankShape.bezierCurveTo(-0.32, 1.11, -0.06, 1.14, 0.18, 0.99);
    tankShape.bezierCurveTo(0.28, 0.92, 0.24, 0.82, 0.12, 0.8);
    tankShape.lineTo(-0.4, 0.82);
    tankShape.closePath();
    this.tankGeo = new THREE.ExtrudeGeometry(tankShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.065,
      bevelSize: 0.048,
      bevelSegments: 4,
      curveSegments: 14
    });
    this.tankGeo.translate(0, 0, -0.17);
    this.tankGeo.rotateY(-Math.PI / 2);

    // 4. Sculpted Rider Saddle
    const saddleShape = new THREE.Shape();
    saddleShape.moveTo(0.1, 0.84);
    saddleShape.bezierCurveTo(0.24, 0.8, 0.44, 0.82, 0.56, 0.9);
    saddleShape.lineTo(0.52, 0.82);
    saddleShape.lineTo(0.08, 0.78);
    saddleShape.closePath();
    this.saddleGeo = new THREE.ExtrudeGeometry(saddleShape, {
      depth: 0.3,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 3
    });
    this.saddleGeo.translate(0, 0, -0.15);
    this.saddleGeo.rotateY(-Math.PI / 2);

    // 5. Sleek Upswept Superbike Tail Cowl
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0.32, 0.82);
    tailShape.bezierCurveTo(0.62, 0.86, 0.92, 0.98, 1.18, 1.07); // sharp upswept tail tip
    tailShape.bezierCurveTo(1.22, 1.03, 1.16, 0.95, 1.04, 0.91);
    tailShape.bezierCurveTo(0.8, 0.82, 0.56, 0.75, 0.3, 0.75);
    tailShape.closePath();
    this.tailCowlGeo = new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.035,
      bevelSegments: 4,
      curveSegments: 12
    });
    this.tailCowlGeo.translate(0, 0, -0.14);
    this.tailCowlGeo.rotateY(-Math.PI / 2);

    // 6. Curved Smoked Bubble Windscreen (convex arc faces -Z directly so positive X rotation rakes smoothly backward!)
    this.windshieldGeo = new THREE.CylinderGeometry(0.17, 0.2, 0.44, 16, 1, true, Math.PI - 0.62, 1.24);

    // 7. Front Tire Hugger Fender (baked into YZ plane so it wraps cleanly over top of front tire!)
    this.frontFenderGeo = new THREE.TorusGeometry(0.402, 0.032, 8, 18, Math.PI * 0.44);
    this.frontFenderGeo.rotateY(Math.PI / 2);
    this.frontFenderGeo.scale(2.4, 1, 1);

    // 8. Low-Profile Rounded Torus Sportbike Slicks (large open center revealing 6-spoke alloy rims!)
    this.rearTireGeo = new THREE.TorusGeometry(0.32, 0.088, 14, 30);
    this.rearTireGeo.rotateY(Math.PI / 2);
    this.rearTireGeo.scale(1.55, 1, 1); // Fat 190mm rear sportbike tire

    this.frontTireGeo = new THREE.TorusGeometry(0.315, 0.078, 14, 30);
    this.frontTireGeo.rotateY(Math.PI / 2);
    this.frontTireGeo.scale(1.18, 1, 1);

    // 9. Sculpted Real-Profile 3D Cars (Sports Coupe, Modern Sedan, SUV)
    const makeCarGeo = (pts: Array<[number, number]>, width: number) => {
      const sh = new THREE.Shape();
      sh.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, {
        depth: width,
        bevelEnabled: true,
        bevelThickness: 0.12,
        bevelSize: 0.08,
        bevelSegments: 3
      });
      geo.translate(0, 0, -width / 2);
      geo.rotateY(-Math.PI / 2);
      return geo;
    };

    // Sports Coupe: low sleek nose, fastback roof, ducktail rear
    this.coupeGeo = makeCarGeo(
      [
        [-2.25, 0.36],
        [-2.2, 0.68],
        [-1.32, 0.84],
        [-0.58, 1.32],
        [0.62, 1.32],
        [1.56, 0.92],
        [2.18, 0.86],
        [2.24, 0.36]
      ],
      1.86
    );

    // Modern Sedan: clean 3-box aerodynamic profile
    this.sedanGeo = makeCarGeo(
      [
        [-2.32, 0.36],
        [-2.28, 0.74],
        [-1.36, 0.88],
        [-0.78, 1.44],
        [0.82, 1.44],
        [1.46, 0.96],
        [2.28, 0.9],
        [2.32, 0.36]
      ],
      1.92
    );

    // Modern SUV / Crossover
    this.suvGeo = makeCarGeo(
      [
        [-2.35, 0.44],
        [-2.32, 0.96],
        [-1.38, 1.08],
        [-0.86, 1.78],
        [1.76, 1.76],
        [2.26, 1.18],
        [2.32, 0.44]
      ],
      2.02
    );

    this.initialized = true;
  }
}

function makeBone(
  a: THREE.Vector3,
  b: THREE.Vector3,
  rStart: number,
  rEnd: number,
  mat: THREE.Material
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(rEnd, rStart, len, 10);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

export class VehicleBuilder {
  public static buildSuperbike(opts: BikeVisualOptions): BikeRig {
    SharedGeometries.ensure();

    const root = new THREE.Group();
    const leanGroup = new THREE.Group();
    root.add(leanGroup);

    // High-gloss automotive clearcoat PBR paint (with per-livery finish support!)
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: opts.bodyColor,
      metalness: opts.metalnessOverride ?? 0.44,
      roughness: opts.roughnessOverride ?? 0.16,
      clearcoat: opts.clearcoatOverride ?? 1.0,
      clearcoatRoughness: (opts.clearcoatOverride ?? 1.0) < 0.4 ? 0.35 : 0.06
    });
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: opts.accentColor,
      metalness: 0.35,
      roughness: 0.22,
      clearcoat: 0.85,
      emissive: opts.emissiveAccent,
      emissiveIntensity: 0.25
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e26,
      metalness: 0.55,
      roughness: 0.42
    });
    const frameMetalMat = new THREE.MeshStandardMaterial({
      color: 0x2b3240,
      metalness: 0.82,
      roughness: 0.28
    });
    const ohlinsGoldMat = new THREE.MeshStandardMaterial({
      color: 0xe6b422,
      metalness: 0.9,
      roughness: 0.16
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.95,
      roughness: 0.12
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x15181d,
      roughness: 0.88,
      metalness: 0.05
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: opts.rimColor,
      metalness: 0.86,
      roughness: 0.18,
      emissive: opts.rimColor,
      emissiveIntensity: 0.18
    });
    const rotorMat = new THREE.MeshStandardMaterial({
      color: 0xcfd8dc,
      metalness: 0.92,
      roughness: 0.22
    });
    const caliperMat = new THREE.MeshStandardMaterial({
      color: 0xd50000,
      metalness: 0.65,
      roughness: 0.25
    });

    // --- SCULPTED SPORTBIKE WHEELS (Low-Profile Torus Slicks + Open 6-Spoke Alloy Rims + Hollow Rotor Rings) ---
    const makeWheel = (isRear: boolean) => {
      const wheelGroup = new THREE.Group();
      const tire = new THREE.Mesh(
        isRear ? SharedGeometries.rearTireGeo : SharedGeometries.frontTireGeo,
        tireMat
      );
      tire.castShadow = true;
      wheelGroup.add(tire);

      // Perfectly circular inner alloy rim lip (rotateY baked BEFORE width scaling so ZERO oval clipping!)
      const rimGeo = new THREE.TorusGeometry(0.236, 0.02, 8, 26);
      rimGeo.rotateY(Math.PI / 2);
      rimGeo.scale(isRear ? 2.2 : 1.5, 1, 1);
      const rimBarrel = new THREE.Mesh(rimGeo, rimMat);
      wheelGroup.add(rimBarrel);

      // Compact central wheel hub
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.058, 0.058, isRear ? 0.22 : 0.16, 12),
        frameMetalMat
      );
      hub.rotation.z = Math.PI / 2;
      wheelGroup.add(hub);

      // 6 crisp open alloy spokes (3 diameters crossing at hub, clearly visible from side & 3/4!)
      const spokeGeo = new THREE.CylinderGeometry(0.015, 0.018, 0.45, 6);
      for (let i = 0; i < 3; i++) {
        const sp = new THREE.Mesh(spokeGeo, rimMat);
        sp.rotation.x = (i * Math.PI) / 3;
        wheelGroup.add(sp);
      }

      // Hollow drilled metallic brake rotor rings (so spokes & daylight shine right through the wheel!)
      const rotorGeo = new THREE.TorusGeometry(0.152, 0.024, 6, 24);
      rotorGeo.rotateY(Math.PI / 2);
      rotorGeo.scale(0.22, 1, 1);
      const discOffset = isRear ? 0.125 : 0.088;
      for (const s of isRear ? [1] : [-1, 1]) {
        const disc = new THREE.Mesh(rotorGeo, rotorMat);
        disc.position.x = s * discOffset;
        wheelGroup.add(disc);
      }

      return wheelGroup;
    };

    const rearWheel = makeWheel(true);
    rearWheel.position.set(0, 0.41, 0.84);
    const frontWheel = makeWheel(false);
    frontWheel.position.set(0, 0.39, -0.88);
    leanGroup.add(rearWheel, frontWheel);

    // Radial-mount Red Brembo Brake Calipers on front forks
    for (const s of [-1, 1]) {
      const cal = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.075), caliperMat);
      cal.position.set(s * 0.105, 0.44, -0.74);
      cal.rotation.x = 0.45;
      leanGroup.add(cal);
    }

    // --- SCULPTED AERODYNAMIC BODYWORK ---
    const fairing = new THREE.Mesh(SharedGeometries.fairingGeo, bodyMat);
    fairing.castShadow = true;
    const bellyPan = new THREE.Mesh(SharedGeometries.bellyPanGeo, carbonMat);
    bellyPan.castShadow = true;
    const tank = new THREE.Mesh(SharedGeometries.tankGeo, bodyMat);
    tank.castShadow = true;
    const saddle = new THREE.Mesh(SharedGeometries.saddleGeo, carbonMat);
    const tailCowl = new THREE.Mesh(SharedGeometries.tailCowlGeo, bodyMat);
    tailCowl.castShadow = true;

    leanGroup.add(fairing, bellyPan, tank, saddle, tailCowl);

    // Subtle recessed carbon fairing side-vent accents
    for (const s of [-1, 1]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.28), carbonMat);
      vent.position.set(s * 0.185, 0.62, -0.26);
      vent.rotation.x = -0.35;
      leanGroup.add(vent);
    }

    // Sleek center accent stripe flush along tank & tail
    const tankStripe = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.42, 6, 10), accentMat);
    tankStripe.rotation.x = Math.PI / 2 - 0.16;
    tankStripe.position.set(0, 1.11, -0.14);
    const tailAccent = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.44, 6, 10), accentMat);
    tailAccent.rotation.x = Math.PI / 2 + 0.28;
    tailAccent.position.set(0, 0.94, 0.85);
    leanGroup.add(tankStripe, tailAccent);

    // Curved Smoked Bubble Windscreen (sweeps cleanly backward from nose cowl toward gauges!)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x091324,
      metalness: 0.22,
      roughness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide
    });
    const windscreen = new THREE.Mesh(SharedGeometries.windshieldGeo, glassMat);
    windscreen.position.set(0, 1.08, -0.66);
    windscreen.rotation.x = 0.88;
    leanGroup.add(windscreen);

    // Front Tire Hugger Fender (wraps smoothly over the top arc of the front wheel between the forks)
    const fender = new THREE.Mesh(SharedGeometries.frontFenderGeo, bodyMat);
    fender.position.set(0, 0.39, -0.88);
    fender.rotation.x = Math.PI * 0.28;
    leanGroup.add(fender);

    // --- MECHANICAL DETAILS: ENGINE, TRELLIS FRAME, SWINGARM, OHLINS USD FORKS, DUAL EXHAUSTS ---
    const engineBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.38, 10), frameMetalMat);
    engineBlock.rotation.z = Math.PI / 2;
    engineBlock.position.set(0, 0.55, 0.0);
    const engineFin = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.4, 10), carbonMat);
    engineFin.rotation.z = Math.PI / 2;
    engineFin.position.set(0, 0.66, -0.14);
    leanGroup.add(engineBlock, engineFin);

    // Aluminum Twin-Spar Swingarm + Exposed Trellis Frame + Rear Monoshock
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.84, 8), chromeMat);
      arm.rotation.x = Math.PI / 2 - 0.12;
      arm.position.set(s * 0.18, 0.45, 0.44);
      leanGroup.add(arm);

      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.82, 6), frameMetalMat);
      rail.rotation.x = Math.PI / 2 + 0.26;
      rail.position.set(s * 0.2, 0.78, -0.02);
      leanGroup.add(rail);
    }
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.4, 8), ohlinsGoldMat);
    shock.rotation.x = 0.52;
    shock.position.set(0, 0.63, 0.34);
    leanGroup.add(shock);

    // Exposed Ohlins Gold Inverted USD Front Forks + Chrome Lower Stanchions + Triple Clamp
    for (const s of [-1, 1]) {
      const upperFork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.44, 10), ohlinsGoldMat);
      upperFork.rotation.x = 0.49;
      upperFork.position.set(s * 0.135, 0.84, -0.64);
      const lowerFork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.4, 10), chromeMat);
      lowerFork.rotation.x = 0.49;
      lowerFork.position.set(s * 0.135, 0.54, -0.8);
      leanGroup.add(upperFork, lowerFork);
    }
    const tripleClamp = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.32, 8), frameMetalMat);
    tripleClamp.rotation.z = Math.PI / 2;
    tripleClamp.position.set(0, 1.02, -0.55);
    leanGroup.add(tripleClamp);

    // Angled Clip-On Handlebars + Grips
    for (const s of [-1, 1]) {
      const clipBar = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.34, 8), carbonMat);
      clipBar.rotation.z = Math.PI / 2 + s * 0.14;
      clipBar.rotation.y = s * 0.22;
      clipBar.position.set(s * 0.27, 1.01, -0.49);
      leanGroup.add(clipBar);
    }

    // Swept Dual Titanium/Chrome Sports Exhausts (with dark hollow bores!)
    const boreMat = new THREE.MeshBasicMaterial({ color: 0x050507 });
    for (const s of [-1, 1]) {
      const midPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.54, 8), chromeMat);
      midPipe.rotation.x = Math.PI / 2 - 0.18;
      midPipe.position.set(s * 0.22, 0.42, 0.38);

      const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.6, 10), chromeMat);
      muffler.rotation.x = Math.PI / 2 - 0.32;
      muffler.position.set(s * 0.25, 0.58, 0.84);

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 10), boreMat);
      tip.rotation.x = Math.PI / 2 - 0.32;
      tip.position.set(s * 0.25, 0.67, 1.13);

      leanGroup.add(midPipe, muffler, tip);
    }

    // Glowing Twin Nitro Afterburner Cones (aligned to angled mufflers!)
    const nitroFlames = new THREE.Group();
    const outerFlameMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.82
    });
    const innerFlameMat = new THREE.MeshBasicMaterial({ color: 0xfff59d });
    for (const s of [-1, 1]) {
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.92, 10), outerFlameMat);
      outer.rotation.x = Math.PI / 2 - 0.32;
      outer.position.set(s * 0.25, 0.82, 1.54);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.52, 8), innerFlameMat);
      inner.rotation.x = Math.PI / 2 - 0.32;
      inner.position.set(s * 0.25, 0.75, 1.36);
      nitroFlames.add(outer, inner);
    }
    nitroFlames.visible = false;
    leanGroup.add(nitroFlames);

    // Recessed Twin LED Taillight Strip + License Plate Tail Tidy
    const taillightMat = new THREE.MeshStandardMaterial({
      color: 0xff1744,
      emissive: 0xff1744,
      emissiveIntensity: 2.1
    });
    const tailLed = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.24, 6, 8), taillightMat);
    tailLed.rotation.z = Math.PI / 2;
    tailLed.position.set(0, 1.0, 1.15);
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.1, 0.015),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 })
    );
    plate.rotation.x = 0.45;
    plate.position.set(0, 0.84, 1.06);
    leanGroup.add(tailLed, plate);

    // Fierce Slanted Twin Cat-Eye LED Headlights inset into shark-nose
    const headLedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff8dc,
      emissiveIntensity: 2.8
    });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.14, 6, 8), headLedMat);
      eye.rotation.z = Math.PI / 2 - s * 0.28;
      eye.rotation.y = s * 0.32;
      eye.position.set(s * 0.11, 0.91, -1.03);
      leanGroup.add(eye);
    }

    let headlight: THREE.SpotLight | undefined;
    if (opts.isPlayer) {
      headlight = new THREE.SpotLight(0xfff5d6, 0, 60, Math.PI / 4.2, 0.55, 1.15);
      headlight.position.set(0, 0.92, -1.06);
      headlight.target.position.set(0, 0.05, -26);
      leanGroup.add(headlight, headlight.target);
    }

    // Police Interceptors: rounded patrol panniers + strobe bar + real red/blue PointLights!
    let policeLightRed: THREE.PointLight | undefined;
    let policeLightBlue: THREE.PointLight | undefined;
    let policeBeaconRed: THREE.MeshStandardMaterial | undefined;
    let policeBeaconBlue: THREE.MeshStandardMaterial | undefined;
    if (opts.isPolice) {
      const bagMat = new THREE.MeshPhysicalMaterial({
        color: 0xf4f6f8,
        roughness: 0.25,
        metalness: 0.15,
        clearcoat: 0.8
      });
      for (const s of [-1, 1]) {
        const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.34, 8, 12), bagMat);
        bag.rotation.x = Math.PI / 2;
        bag.scale.set(0.75, 1, 1.15);
        bag.position.set(s * 0.33, 0.74, 0.68);
        leanGroup.add(bag);
      }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.76, 8), chromeMat);
      pole.position.set(0, 1.38, 1.0);
      const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.44, 6, 8), carbonMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 1.74, 1.0);
      leanGroup.add(pole, bar);

      policeBeaconRed = new THREE.MeshStandardMaterial({
        color: 0xff1744,
        emissive: 0xff1744,
        emissiveIntensity: 3.8
      });
      policeBeaconBlue = new THREE.MeshStandardMaterial({
        color: 0x2979ff,
        emissive: 0x2979ff,
        emissiveIntensity: 3.8
      });
      const redOrb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), policeBeaconRed);
      redOrb.position.set(-0.2, 1.78, 1.0);
      const blueOrb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), policeBeaconBlue);
      blueOrb.position.set(0.2, 1.78, 1.0);
      leanGroup.add(redOrb, blueOrb);

      policeLightRed = new THREE.PointLight(0xff1744, 0, 20, 1.8);
      policeLightRed.position.set(-0.26, 1.9, 1.0);
      policeLightBlue = new THREE.PointLight(0x2979ff, 0, 20, 1.8);
      policeLightBlue.position.set(0.26, 1.9, 1.0);
      leanGroup.add(policeLightRed, policeLightBlue);
    }

    // --- ORGANIC SCULPTED ARTICULATED 3D MOTOGP RIDER (ZERO BOXES, BONE-ALIGNED LIMBS!) ---
    const jacketMat = new THREE.MeshStandardMaterial({
      color: opts.jacketColor,
      roughness: 0.48,
      metalness: 0.12
    });
    const leatherDarkMat = new THREE.MeshStandardMaterial({
      color: 0x161a24,
      roughness: 0.56,
      metalness: 0.1
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0x1c253b,
      roughness: 0.72
    });
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: opts.helmetColor,
      metalness: 0.35,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06
    });

    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.96, 0.3);
    torsoPivot.rotation.x = -0.34; // Athletic MotoGP forward crouch even in 3D Garage!
    leanGroup.add(torsoPivot);

    // Sculpted Racing Leather Jacket Torso (rounded capsule chest + flush aero speed hump + shoulder armor)
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.32, 8, 14), jacketMat);
    chest.scale.set(1.22, 1.0, 0.8);
    chest.position.set(0, 0.3, 0);
    chest.castShadow = true;

    const chestPanel = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.24, 6, 10), leatherDarkMat);
    chestPanel.scale.set(1.05, 1.0, 0.55);
    chestPanel.position.set(0, 0.31, -0.08);

    // Streamlined MotoGP back speed-hump
    const speedHump = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.22, 6, 10), accentMat);
    speedHump.scale.set(1.05, 1.0, 0.58);
    speedHump.rotation.x = 0.22;
    speedHump.position.set(0, 0.39, 0.11);

    for (const s of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), leatherDarkMat);
      shoulder.position.set(s * 0.21, 0.45, -0.01);
      torsoPivot.add(shoulder);
    }

    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), pantsMat);
    pelvis.scale.set(1.22, 0.72, 0.95);
    pelvis.position.set(0, 0.04, 0.03);
    torsoPivot.add(chest, chestPanel, speedHump, pelvis);

    // Sleek Aerodynamic Full-Face Racing Helmet (flush curved visor + racing stripe, NO rear cone blob)
    const helmetGroup = new THREE.Group();
    helmetGroup.position.set(0, 0.65, -0.05);
    helmetGroup.rotation.x = 0.26; // Counter-tilt head slightly so rider looks cleanly down the highway!

    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 14), helmetMat);
    shell.scale.set(0.94, 1.0, 1.14);
    shell.castShadow = true;

    // Flush wrap-around dark racing visor
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.178, 0.178, 0.105, 16, 1, true, Math.PI - 0.68, 1.36),
      glassMat
    );
    visor.position.set(0, 0.008, -0.025);

    // Flush helmet center racing stripe
    const hStripe = new THREE.Mesh(new THREE.TorusGeometry(0.174, 0.018, 6, 18, Math.PI * 0.8), accentMat);
    hStripe.rotation.y = Math.PI / 2;
    hStripe.rotation.z = Math.PI * 0.1;
    hStripe.scale.set(1.12, 1.0, 1.0);

    helmetGroup.add(shell, visor, hStripe);
    torsoPivot.add(helmetGroup);

    // Seamless Bone-Aligned Arms reaching directly onto Clip-On Handlebar Grips!
    const makeArm = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.21, 0.45, -0.01);

      const pShoulder = new THREE.Vector3(0, 0, 0);
      const pElbow = new THREE.Vector3(side * 0.1, -0.18, -0.3);
      const pHand = new THREE.Vector3(side * 0.08, -0.14, -0.68);

      const upperArm = makeBone(pShoulder, pElbow, 0.068, 0.058, jacketMat);
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), leatherDarkMat);
      elbow.position.copy(pElbow);
      const forearm = makeBone(pElbow, pHand, 0.056, 0.048, jacketMat);
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 8), leatherDarkMat);
      glove.scale.set(0.92, 0.85, 1.2);
      glove.position.copy(pHand);

      pivot.add(upperArm, elbow, forearm, glove);

      // 3D Turned Wooden Club / Baseball Bat
      const club = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.022, 0.9, 10),
        new THREE.MeshStandardMaterial({ color: 0x8d5a34, roughness: 0.65 })
      );
      club.position.set(pHand.x + side * 0.1, pHand.y + 0.34, pHand.z);
      club.rotation.z = -side * 0.42;
      club.visible = false;
      pivot.add(club);

      // 3D Linked Chrome Steel Chain
      const chain = new THREE.Group();
      const linkMat = new THREE.MeshStandardMaterial({
        color: 0xd8e2ec,
        metalness: 0.94,
        roughness: 0.18,
        emissive: 0x37474f,
        emissiveIntensity: 0.45
      });
      for (let i = 0; i < 7; i++) {
        const link = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.016, 6, 10), linkMat);
        link.position.set(pHand.x + side * (0.08 + i * 0.1), pHand.y + Math.sin(i * 0.65) * 0.05, pHand.z - i * 0.04);
        link.rotation.y = (i % 2) * (Math.PI / 2);
        chain.add(link);
      }
      chain.visible = false;
      pivot.add(chain);

      torsoPivot.add(pivot);
      return { pivot, club, chain };
    };

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    // Seamless Bone-Aligned Bent Sportbike Legs (Thigh -> Knee Puck -> Shin -> Boot on Rearsets)
    const makeLeg = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.18, 0.94, 0.3);

      const pHip = new THREE.Vector3(0, 0, 0);
      const pKnee = new THREE.Vector3(side * 0.12, -0.22, -0.28);
      const pAnkle = new THREE.Vector3(side * 0.07, -0.49, -0.1);

      const thigh = makeBone(pHip, pKnee, 0.084, 0.068, pantsMat);
      const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), leatherDarkMat);
      kneePad.position.copy(pKnee);
      const shin = makeBone(pKnee, pAnkle, 0.064, 0.052, pantsMat);
      const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.14, 6, 10), leatherDarkMat);
      boot.rotation.x = Math.PI / 2;
      boot.position.set(pAnkle.x, pAnkle.y - 0.02, pAnkle.z - 0.05);

      pivot.add(thigh, kneePad, shin, boot);
      leanGroup.add(pivot);
      return pivot;
    };

    const leftLegPivot = makeLeg(-1);
    const rightLegPivot = makeLeg(1);

    // Exhaust / Taillight motion ribbon anchors
    const leftTailAnchor = new THREE.Object3D();
    leftTailAnchor.position.set(-0.24, 0.72, 1.16);
    const rightTailAnchor = new THREE.Object3D();
    rightTailAnchor.position.set(0.24, 0.72, 1.16);
    leanGroup.add(leftTailAnchor, rightTailAnchor);

    // Dynamic road glow behind player superbike (crimson brake light / electric cyan Nitro pool!)
    let brakeLight: THREE.PointLight | undefined;
    if (opts.isPlayer) {
      brakeLight = new THREE.PointLight(0xff1744, 0.8, 12, 1.8);
      brakeLight.position.set(0, 0.72, 1.35);
      leanGroup.add(brakeLight);
    }

    const rig: BikeRig = {
      root,
      leanGroup,
      frontWheel,
      rearWheel,
      torsoPivot,
      leftArmPivot: leftArm.pivot,
      rightArmPivot: rightArm.pivot,
      leftLegPivot,
      rightLegPivot,
      leftClub: leftArm.club,
      rightClub: rightArm.club,
      leftChain: leftArm.chain,
      rightChain: rightArm.chain,
      nitroFlames,
      taillightMat,
      leftTailAnchor,
      rightTailAnchor,
      brakeLight,
      policeLightRed,
      policeLightBlue,
      policeBeaconRed,
      policeBeaconBlue,
      headlight,
      updateAnimation: (p) => {
        const wheelSpin = (p.speedMps / 0.4) * p.dt;
        frontWheel.rotation.x -= wheelSpin;
        rearWheel.rotation.x -= wheelSpin;

        taillightMat.emissiveIntensity = p.braking ? 5.2 : 2.1;

        if (brakeLight) {
          if (p.nitroActive && !p.crashed) {
            brakeLight.color.setHex(0x00e5ff);
            brakeLight.intensity = 10 + Math.sin(p.animTime * 45) * 3;
          } else if (p.braking && !p.crashed) {
            brakeLight.color.setHex(0xff1744);
            brakeLight.intensity = 9.5;
          } else {
            brakeLight.color.setHex(0xff1744);
            brakeLight.intensity = 1.4;
          }
        }

        nitroFlames.visible = p.nitroActive && !p.crashed;
        if (nitroFlames.visible) {
          const pulse = 0.8 + Math.sin(p.animTime * 55) * 0.28;
          nitroFlames.scale.set(pulse, pulse, 0.85 + Math.cos(p.animTime * 70) * 0.35);
        }

        if (policeLightRed && policeLightBlue && policeBeaconRed && policeBeaconBlue) {
          if (p.sirenActive && !p.crashed) {
            const redOn = Math.floor(p.animTime * 9) % 2 === 0;
            policeLightRed.intensity = redOn ? 18 : 0;
            policeLightBlue.intensity = redOn ? 0 : 18;
            policeBeaconRed.emissiveIntensity = redOn ? 5.5 : 0.4;
            policeBeaconBlue.emissiveIntensity = redOn ? 0.4 : 5.5;
          } else {
            policeLightRed.intensity = 0;
            policeLightBlue.intensity = 0;
            policeBeaconRed.emissiveIntensity = 0.6;
            policeBeaconBlue.emissiveIntensity = 0.6;
          }
        }

        if (p.crashed) {
          leanGroup.rotation.z = THREE.MathUtils.lerp(leanGroup.rotation.z, Math.PI * 0.46, p.dt * 7);
          leanGroup.rotation.x = THREE.MathUtils.lerp(leanGroup.rotation.x, 0, p.dt * 7);
          leanGroup.position.y = THREE.MathUtils.lerp(leanGroup.position.y, -0.22, p.dt * 7);
          torsoPivot.rotation.x = Math.sin(p.crashTime * 10) * 0.8;
          torsoPivot.rotation.z = Math.cos(p.crashTime * 8) * 0.9;
          return;
        }

        const targetPitch = p.pitch ?? 0;
        leanGroup.rotation.x = THREE.MathUtils.lerp(leanGroup.rotation.x, targetPitch, p.dt * 9);
        const wheelieLift = Math.max(0, leanGroup.rotation.x) * 0.48;
        leanGroup.position.y =
          wheelieLift + Math.sin(p.animTime * 28) * 0.01 * Math.min(1, p.speedMps / 60);
        leanGroup.rotation.z = THREE.MathUtils.lerp(leanGroup.rotation.z, -p.lean * 0.48, p.dt * 12);

        const tuck = 0.36 + Math.min(1, p.speedMps / 80) * 0.32 - Math.max(0, leanGroup.rotation.x) * 0.45;
        torsoPivot.rotation.x = THREE.MathUtils.lerp(torsoPivot.rotation.x, -tuck, p.dt * 10);
        torsoPivot.rotation.z = THREE.MathUtils.lerp(torsoPivot.rotation.z, -p.lean * 0.18, p.dt * 10);

        leftArm.club.visible = false;
        rightArm.club.visible = false;
        leftArm.chain.visible = false;
        rightArm.chain.visible = false;

        leftArm.pivot.rotation.set(0, 0, 0);
        rightArm.pivot.rotation.set(0, 0, 0);
        leftLegPivot.rotation.set(0, 0, 0);
        rightLegPivot.rotation.set(0, 0, 0);

        if (p.attackType === 'punch') {
          const swing = Math.sin(p.attackProgress * Math.PI);
          const armPivot = p.attackSide < 0 ? leftArm.pivot : rightArm.pivot;
          armPivot.rotation.y = -p.attackSide * swing * 1.45;
          armPivot.rotation.x = swing * 0.45;
          if (p.weapon === 'club') {
            if (p.attackSide < 0) leftArm.club.visible = true;
            else rightArm.club.visible = true;
          } else if (p.weapon === 'chain') {
            if (p.attackSide < 0) leftArm.chain.visible = true;
            else rightArm.chain.visible = true;
          }
        } else if (p.attackType === 'kick') {
          const swing = Math.sin(p.attackProgress * Math.PI);
          const legPivot = p.attackSide < 0 ? leftLegPivot : rightLegPivot;
          legPivot.rotation.z = p.attackSide * swing * 1.25;
          legPivot.rotation.x = -swing * 0.35;
        }
      }
    };

    return rig;
  }

  public static buildTrafficCar(
    variant: number,
    oncoming: boolean
  ): { root: THREE.Group; wheels: THREE.Object3D[] } {
    SharedGeometries.ensure();
    const root = new THREE.Group();
    const specs = [
      { body: 0xc62828, geo: SharedGeometries.coupeGeo, glassY: 1.06, glassL: 1.95 },
      { body: 0x1e5ab8, geo: SharedGeometries.sedanGeo, glassY: 1.15, glassL: 2.15 },
      { body: 0xd9a31e, geo: SharedGeometries.coupeGeo, glassY: 1.06, glassL: 1.95 },
      { body: 0xdce3ec, geo: SharedGeometries.suvGeo, glassY: 1.42, glassL: 2.85 }
    ];
    const spec = specs[variant % specs.length];

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: spec.body,
      metalness: 0.42,
      roughness: 0.22,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f1f33,
      metalness: 0.3,
      roughness: 0.08,
      clearcoat: 1.0
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x15181f, roughness: 0.86 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, metalness: 0.85, roughness: 0.2 });

    // Sculpted extruded aerodynamic car body
    const body = new THREE.Mesh(spec.geo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Tinted greenhouse wrap
    const greenhouse = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.44, spec.glassL), glassMat);
    greenhouse.position.set(0, spec.glassY, 0.06);
    root.add(greenhouse);

    // Rounded wheels with alloy rims
    const wheels: THREE.Object3D[] = [];
    const tireGeo = new THREE.TorusGeometry(0.28, 0.11, 10, 18);
    tireGeo.rotateY(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.2, 12);
    rimGeo.rotateZ(Math.PI / 2);

    for (const wx of [-0.98, 0.98]) {
      for (const wz of [-1.42, 1.42]) {
        const wg = new THREE.Group();
        wg.add(new THREE.Mesh(tireGeo, tireMat), new THREE.Mesh(rimGeo, rimMat));
        wg.position.set(wx, 0.38, wz);
        root.add(wg);
        wheels.push(wg);
      }
    }

    // Sleek LED headlights & full-width taillight bar
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff59d,
      emissiveIntensity: oncoming ? 3.8 : 1.5
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xff1744,
      emissive: 0xff1744,
      emissiveIntensity: oncoming ? 1.4 : 3.2
    });
    for (const lx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.28, 4, 8), headMat);
      hl.rotation.z = Math.PI / 2;
      hl.position.set(lx, 0.68, -2.32);
      root.add(hl);
    }
    const tailBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 1.68, 4, 8), tailMat);
    tailBar.rotation.z = Math.PI / 2;
    tailBar.position.set(0, 0.76, 2.32);
    root.add(tailBar);

    return { root, wheels };
  }
}
