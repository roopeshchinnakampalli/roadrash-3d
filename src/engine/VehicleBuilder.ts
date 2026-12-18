import * as THREE from 'three';
import { WeaponType } from '../types';

export interface BikeVisualOptions {
  bodyColor: number;
  accentColor: number;
  rimColor: number;
  jacketColor: number;
  helmetColor: number;
  emissiveAccent: number;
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
  policeLightRed?: THREE.PointLight;
  policeLightBlue?: THREE.PointLight;
  policeBeaconRed?: THREE.MeshStandardMaterial;
  policeBeaconBlue?: THREE.MeshStandardMaterial;
  headlight?: THREE.SpotLight;
  updateAnimation: (params: {
    dt: number;
    speedMps: number;
    lean: number; // -1..1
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

export class VehicleBuilder {
  public static buildSuperbike(opts: BikeVisualOptions): BikeRig {
    const root = new THREE.Group();
    const leanGroup = new THREE.Group();
    root.add(leanGroup);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: opts.bodyColor,
      metalness: 0.55,
      roughness: 0.24
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: opts.accentColor,
      metalness: 0.4,
      roughness: 0.3,
      emissive: opts.emissiveAccent,
      emissiveIntensity: 0.28
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1c2028,
      metalness: 0.72,
      roughness: 0.38
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xd8e0e8,
      metalness: 0.9,
      roughness: 0.16
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x14161a,
      roughness: 0.88,
      metalness: 0.05
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: opts.rimColor,
      metalness: 0.78,
      roughness: 0.25,
      emissive: opts.rimColor,
      emissiveIntensity: 0.14
    });

    // Helper: realistic sportbike wheel with rim & brake disc
    const makeWheel = (width: number, radius: number) => {
      const wheelGroup = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 12),
        rimMat
      );
      rim.rotation.z = Math.PI / 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, radius * 1.1, 0.06), darkMetal);
      const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.06, radius * 1.1), darkMetal);
      wheelGroup.add(tire, rim, spoke, spoke2);
      return wheelGroup;
    };

    // Bike faces -Z (forward), rear is +Z
    const rearWheel = makeWheel(0.32, 0.4);
    rearWheel.position.set(0, 0.4, 0.82);
    const frontWheel = makeWheel(0.24, 0.38);
    frontWheel.position.set(0, 0.38, -0.92);
    leanGroup.add(rearWheel, frontWheel);

    // Engine core & swingarm
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.92), darkMetal);
    engine.position.set(0, 0.6, 0.02);
    engine.castShadow = true;
    leanGroup.add(engine);

    // Aerodynamic front fairing & nose cowl
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.96), bodyMat);
    nose.position.set(0, 0.84, -0.58);
    nose.rotation.x = 0.24;
    nose.castShadow = true;
    leanGroup.add(nose);

    // Tinted windscreen
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0b1526,
      metalness: 0.9,
      roughness: 0.08,
      transparent: true,
      opacity: 0.82
    });
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.32, 0.45), glassMat);
    screen.position.set(0, 1.12, -0.56);
    screen.rotation.x = 0.62;
    leanGroup.add(screen);

    // Fuel tank & racing stripe
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.32, 0.68), bodyMat);
    tank.position.set(0, 0.96, -0.06);
    tank.castShadow = true;
    const tankStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.72), accentMat);
    tankStripe.position.set(0, 0.97, -0.06);
    leanGroup.add(tank, tankStripe);

    // Sleek tail cowl
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.72), bodyMat);
    tail.position.set(0, 0.95, 0.74);
    tail.rotation.x = -0.14;
    tail.castShadow = true;
    const tailStripe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.68), accentMat);
    tailStripe.position.set(0, 1.0, 0.74);
    tailStripe.rotation.x = -0.14;
    leanGroup.add(tail, tailStripe);

    // Front forks & clip-on handlebars
    for (const side of [-1, 1]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.86, 6), chromeMat);
      fork.position.set(side * 0.16, 0.74, -0.78);
      fork.rotation.x = 0.34;
      leanGroup.add(fork);
    }
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.78, 6), darkMetal);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.08, -0.46);
    leanGroup.add(handlebar);

    // Dual chrome exhaust pipes
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.78, 8), chromeMat);
      pipe.rotation.x = Math.PI / 2 - 0.16;
      pipe.position.set(side * 0.28, 0.56, 0.66);
      leanGroup.add(pipe);
    }

    // Glowing Nitro exhaust flame cones (toggled when nitroActive)
    const nitroFlames = new THREE.Group();
    const outerFlameMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.85
    });
    const innerFlameMat = new THREE.MeshBasicMaterial({ color: 0xfff59d });
    for (const side of [-1, 1]) {
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.95, 8), outerFlameMat);
      outer.rotation.x = Math.PI / 2;
      outer.position.set(side * 0.28, 0.62, 1.48);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.55, 6), innerFlameMat);
      inner.rotation.x = Math.PI / 2;
      inner.position.set(side * 0.28, 0.62, 1.32);
      nitroFlames.add(outer, inner);
    }
    nitroFlames.visible = false;
    leanGroup.add(nitroFlames);

    // Emissive brake/taillight & front headlight
    const taillightMat = new THREE.MeshStandardMaterial({
      color: 0xff1744,
      emissive: 0xff1744,
      emissiveIntensity: 1.9
    });
    const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.08), taillightMat);
    taillight.position.set(0, 0.96, 1.1);
    leanGroup.add(taillight);

    const headlightLensMat = new THREE.MeshStandardMaterial({
      color: 0xfffde7,
      emissive: 0xfff9c4,
      emissiveIntensity: 2.6
    });
    const headlightLens = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), headlightLensMat);
    headlightLens.position.set(0, 0.88, -1.07);
    leanGroup.add(headlightLens);

    // Optional real headlight spotlight for player bike (dramatic on Neon Expressway!)
    let headlight: THREE.SpotLight | undefined;
    if (opts.isPlayer) {
      headlight = new THREE.SpotLight(0xfff5d6, 0, 55, Math.PI / 4.5, 0.55, 1.2);
      headlight.position.set(0, 1.0, -1.0);
      headlight.target.position.set(0, 0.1, -24);
      leanGroup.add(headlight, headlight.target);
    }

    // Police saddlebags & REAL flashing Red/Blue point lights!
    let policeLightRed: THREE.PointLight | undefined;
    let policeLightBlue: THREE.PointLight | undefined;
    let policeBeaconRed: THREE.MeshStandardMaterial | undefined;
    let policeBeaconBlue: THREE.MeshStandardMaterial | undefined;
    if (opts.isPolice) {
      const bagMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.35, metalness: 0.2 });
      for (const side of [-1, 1]) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.56), bagMat);
        bag.position.set(side * 0.36, 0.74, 0.64);
        leanGroup.add(bag);
      }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.78, 6), chromeMat);
      pole.position.set(0, 1.38, 0.96);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.1), darkMetal);
      bar.position.set(0, 1.74, 0.96);
      leanGroup.add(pole, bar);

      policeBeaconRed = new THREE.MeshStandardMaterial({
        color: 0xff1744,
        emissive: 0xff1744,
        emissiveIntensity: 3.5
      });
      policeBeaconBlue = new THREE.MeshStandardMaterial({
        color: 0x2979ff,
        emissive: 0x2979ff,
        emissiveIntensity: 3.5
      });
      const redOrb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.14), policeBeaconRed);
      redOrb.position.set(-0.18, 1.8, 0.96);
      const blueOrb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.14), policeBeaconBlue);
      blueOrb.position.set(0.18, 1.8, 0.96);
      leanGroup.add(redOrb, blueOrb);

      policeLightRed = new THREE.PointLight(0xff1744, 0, 18, 1.8);
      policeLightRed.position.set(-0.25, 1.9, 0.96);
      policeLightBlue = new THREE.PointLight(0x2979ff, 0, 18, 1.8);
      policeLightBlue.position.set(0.25, 1.9, 0.96);
      leanGroup.add(policeLightRed, policeLightBlue);
    }

    // --- ARTICULATED 3D RIDER ---
    const jacketMat = new THREE.MeshStandardMaterial({ color: opts.jacketColor, roughness: 0.55 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e2942, roughness: 0.75 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.6 });
    const helmetMat = new THREE.MeshStandardMaterial({
      color: opts.helmetColor,
      metalness: 0.35,
      roughness: 0.18
    });

    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 1.06, 0.24);
    leanGroup.add(torsoPivot);

    // Rider Jacket Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.3), jacketMat);
    torso.position.set(0, 0.3, 0);
    torso.castShadow = true;
    const jacketStripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.58, 0.32), accentMat);
    jacketStripe.position.set(0, 0.3, 0);
    torsoPivot.add(torso, jacketStripe);

    // Full-Face Racing Helmet
    const helmetGroup = new THREE.Group();
    helmetGroup.position.set(0, 0.74, -0.05);
    const helmetShell = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), helmetMat);
    helmetShell.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.16), glassMat);
    visor.position.set(0, 0.01, -0.13);
    const helmetStripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.36), accentMat);
    helmetStripe.position.set(0, 0.04, 0);
    helmetGroup.add(helmetShell, visor, helmetStripe);
    torsoPivot.add(helmetGroup);

    // Helper: articulated arm + optional club & spiked chain meshes
    const makeArm = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.28, 0.52, -0.02);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.46), jacketMat);
      upper.position.set(0, -0.06, -0.22);
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), bootMat);
      glove.position.set(0, -0.1, -0.46);
      pivot.add(upper, glove);

      // 3D Wooden Club / Bat
      const club = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.025, 0.92, 7),
        new THREE.MeshStandardMaterial({ color: 0x8d5a34, roughness: 0.75 })
      );
      club.position.set(side * 0.15, 0.24, -0.48);
      club.rotation.z = -side * 0.45;
      club.visible = false;
      pivot.add(club);

      // 3D Metallic Chain
      const chain = new THREE.Group();
      const linkMat = new THREE.MeshStandardMaterial({
        color: 0xcfd8dc,
        metalness: 0.92,
        roughness: 0.22,
        emissive: 0x37474f,
        emissiveIntensity: 0.4
      });
      for (let i = 0; i < 6; i++) {
        const link = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 8), linkMat);
        link.position.set(side * (0.14 + i * 0.11), -0.05 + Math.sin(i * 0.6) * 0.06, -0.46 - i * 0.05);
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

    // Helper: articulated leg + boot (for sideways Kick!)
    const makeLeg = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.22, 0.94, 0.22);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.2), pantsMat);
      thigh.position.set(side * 0.05, -0.18, -0.04);
      thigh.rotation.x = -0.35;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.24, 0.28), bootMat);
      boot.position.set(side * 0.06, -0.42, 0.04);
      pivot.add(thigh, boot);
      leanGroup.add(pivot);
      return pivot;
    };

    const leftLegPivot = makeLeg(-1);
    const rightLegPivot = makeLeg(1);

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
      policeLightRed,
      policeLightBlue,
      policeBeaconRed,
      policeBeaconBlue,
      headlight,
      updateAnimation: (p) => {
        // Spin wheels proportionally to speed
        const wheelSpin = (p.speedMps / 0.4) * p.dt;
        frontWheel.rotation.x -= wheelSpin;
        rearWheel.rotation.x -= wheelSpin;

        // Brake light flare
        taillightMat.emissiveIntensity = p.braking ? 4.8 : 1.7;

        // Nitro flame flicker
        nitroFlames.visible = p.nitroActive && !p.crashed;
        if (nitroFlames.visible) {
          const pulse = 0.8 + Math.sin(p.animTime * 55) * 0.28;
          nitroFlames.scale.set(pulse, pulse, 0.85 + Math.cos(p.animTime * 70) * 0.35);
        }

        // Police flashing lightbar + real world point lights!
        if (policeLightRed && policeLightBlue && policeBeaconRed && policeBeaconBlue) {
          if (p.sirenActive && !p.crashed) {
            const redOn = Math.floor(p.animTime * 9) % 2 === 0;
            policeLightRed.intensity = redOn ? 16 : 0;
            policeLightBlue.intensity = redOn ? 0 : 16;
            policeBeaconRed.emissiveIntensity = redOn ? 5.5 : 0.4;
            policeBeaconBlue.emissiveIntensity = redOn ? 0.4 : 5.5;
          } else {
            policeLightRed.intensity = 0;
            policeLightBlue.intensity = 0;
            policeBeaconRed.emissiveIntensity = 0.6;
            policeBeaconBlue.emissiveIntensity = 0.6;
          }
        }

        // Wipeout dramatic tumble!
        if (p.crashed) {
          leanGroup.rotation.z = THREE.MathUtils.lerp(leanGroup.rotation.z, Math.PI * 0.46, p.dt * 7);
          leanGroup.position.y = THREE.MathUtils.lerp(leanGroup.position.y, -0.22, p.dt * 7);
          torsoPivot.rotation.x = Math.sin(p.crashTime * 10) * 0.8;
          torsoPivot.rotation.z = Math.cos(p.crashTime * 8) * 0.9;
          return;
        }

        // Normal cornering lean + subtle high-speed engine buzz
        leanGroup.position.y = Math.sin(p.animTime * 28) * 0.012 * Math.min(1, p.speedMps / 60);
        leanGroup.rotation.z = THREE.MathUtils.lerp(leanGroup.rotation.z, -p.lean * 0.46, p.dt * 12);

        // Rider aerodynamic tuck at high speeds
        const tuck = 0.28 + Math.min(1, p.speedMps / 80) * 0.34;
        torsoPivot.rotation.x = THREE.MathUtils.lerp(torsoPivot.rotation.x, -tuck, p.dt * 10);
        torsoPivot.rotation.z = THREE.MathUtils.lerp(torsoPivot.rotation.z, -p.lean * 0.16, p.dt * 10);

        // Weapon visibility & Combat arm/leg animations!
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
    const root = new THREE.Group();
    const palettes = [
      { body: 0xc62828, type: 'coupe' as const },
      { body: 0x1e5ab8, type: 'sedan' as const },
      { body: 0xd9a31e, type: 'coupe' as const },
      { body: 0xdce3ec, type: 'van' as const }
    ];
    const spec = palettes[variant % palettes.length];
    const isVan = spec.type === 'van';

    const bodyMat = new THREE.MeshStandardMaterial({
      color: spec.body,
      metalness: 0.48,
      roughness: 0.28
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x132238,
      metalness: 0.85,
      roughness: 0.12
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x15181f, roughness: 0.85 });

    // Main chassis (length 4.5m along Z, width 2.1m along X)
    const lowerH = isVan ? 1.15 : 0.78;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.15, lowerH, 4.55), bodyMat);
    lower.position.y = 0.42 + lowerH / 2;
    lower.castShadow = true;
    lower.receiveShadow = true;
    root.add(lower);

    // Upper cabin
    const cabinH = isVan ? 0.92 : 0.62;
    const cabinL = isVan ? 3.5 : 2.25;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, cabinH, cabinL), bodyMat);
    cabin.position.set(0, 0.42 + lowerH + cabinH / 2 - 0.05, isVan ? 0.2 : 0.15);
    cabin.castShadow = true;
    root.add(cabin);

    // Windshields
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.92, cabinH * 0.72, cabinL * 0.92), glassMat);
    windshield.position.copy(cabin.position);
    root.add(windshield);

    // Wheels
    const wheels: THREE.Object3D[] = [];
    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const wx of [-1.02, 1.02]) {
      for (const wz of [-1.42, 1.42]) {
        const w = new THREE.Mesh(wheelGeo, darkMat);
        w.position.set(wx, 0.38, wz);
        root.add(w);
        wheels.push(w);
      }
    }

    // Glowing Headlights (-Z front) & Taillights (+Z rear)
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xfffde7,
      emissive: 0xfff59d,
      emissiveIntensity: oncoming ? 3.6 : 1.6
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xff1744,
      emissive: 0xff1744,
      emissiveIntensity: oncoming ? 1.4 : 3.0
    });

    for (const lx of [-0.74, 0.74]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.08), headMat);
      hl.position.set(lx, 0.76, -2.28);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.08), tailMat);
      tl.position.set(lx, 0.8, 2.28);
      root.add(hl, tl);
    }

    return { root, wheels };
  }
}
