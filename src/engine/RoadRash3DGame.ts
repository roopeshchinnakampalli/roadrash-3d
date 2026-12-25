import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import {
  BikeSpec,
  CameraMode,
  GameMode,
  HUDTelemetry,
  MirrorBlip,
  RacePayout,
  StageConfig,
  WeaponType
} from '../types';
import { BIKE_CATALOG, MPS_TO_MPH, resolveBikeLivery } from '../data/bikes';
import { STAGES } from '../data/stages';
import { CareerManager } from './CareerManager';
import { InputManager } from './InputManager';
import { AudioEngine } from './AudioEngine';
import { TextureFactory } from './Textures';
import { OFFROAD_MAX_LATERAL, PLAYABLE_HALF_WIDTH, TrackSpline } from './TrackSpline';
import { BikeRig, VehicleBuilder } from './VehicleBuilder';
import { ParticleSystem } from './ParticleSystem';
import { WeatherSystem } from './WeatherSystem';
import { TrailEffects } from './TrailEffects';
import { PickupSystem } from './PickupSystem';
import { isTouchDevice } from '../platform';

interface RivalEntity {
  name: string;
  s: number;
  lateral: number;
  speed: number;
  maxSpeed: number;
  lean: number;
  aggression: number;
  stamina: number;
  maxStamina: number;
  weapon: WeaponType;
  colorHex: string;
  attackType: 'none' | 'punch' | 'kick';
  attackSide: -1 | 1;
  attackTimer: number;
  attackDuration: number;
  attackHitDone: boolean;
  attackCooldown: number;
  crashed: boolean;
  crashTimer: number;
  preferredLane: number;
  laneTimer: number;
  rig: BikeRig;
}

interface TrafficEntity {
  s: number;
  lateral: number;
  speed: number;
  oncoming: boolean;
  whooshed: boolean;
  nearMissed: boolean;
  root: THREE.Group;
  wheels: THREE.Object3D[];
}

interface PoliceEntity {
  name: string;
  s: number;
  lateral: number;
  speed: number;
  maxSpeed: number;
  lean: number;
  stamina: number;
  maxStamina: number;
  sirenActive: boolean;
  attackTimer: number;
  attackDuration: number;
  attackSide: -1 | 1;
  attackHitDone: boolean;
  attackCooldown: number;
  crashed: boolean;
  crashTimer: number;
  rig: BikeRig;
}

/** Seconds on the ground after a crash. */
const CRASH_DURATION = 1.3;
/** Seconds after a crash before a nearby officer can make an arrest. */
const ARREST_GRACE = 0.6;

const RIVAL_PROFILES = [
  { name: 'JUNO', color: 0x1e60d6, accent: 0xffd54f, hex: '#3b82f6', skill: 0.99, agg: 0.78, weapon: 'chain' as WeaponType },
  { name: 'GRISTLE', color: 0x1f9d45, accent: 0xe8f5e9, hex: '#22c55e', skill: 0.96, agg: 0.85, weapon: 'club' as WeaponType },
  { name: 'MOTH', color: 0xd9a716, accent: 0x111111, hex: '#eab308', skill: 0.94, agg: 0.65, weapon: 'none' as WeaponType },
  { name: 'RAZZ', color: 0x8e24aa, accent: 0xffab40, hex: '#a855f7', skill: 0.92, agg: 0.82, weapon: 'chain' as WeaponType },
  { name: 'EMBERLY', color: 0xe65100, accent: 0xfff176, hex: '#f97316', skill: 0.9, agg: 0.62, weapon: 'none' as WeaponType },
  { name: 'DOZER', color: 0x00838f, accent: 0xffffff, hex: '#06b6d4', skill: 0.89, agg: 0.7, weapon: 'club' as WeaponType },
  { name: 'FLICK', color: 0x2563eb, accent: 0xf43f5e, hex: '#60a5fa', skill: 0.87, agg: 0.58, weapon: 'none' as WeaponType },
  { name: 'BRICKS', color: 0x16a34a, accent: 0xfacc15, hex: '#4ade80', skill: 0.86, agg: 0.75, weapon: 'club' as WeaponType },
  { name: 'PIXEL', color: 0xdb2777, accent: 0xfef08a, hex: '#ec4899', skill: 0.84, agg: 0.54, weapon: 'none' as WeaponType },
  { name: 'GASKET', color: 0xea580c, accent: 0xe2e8f0, hex: '#fb923c', skill: 0.82, agg: 0.68, weapon: 'none' as WeaponType },
  { name: 'SCUFF', color: 0xca8a04, accent: 0x1e293b, hex: '#fde047', skill: 0.8, agg: 0.72, weapon: 'none' as WeaponType }
];

export interface GameCallbacks {
  onTelemetry: (t: HUDTelemetry) => void;
  onCallout: (text: string, tone: 'gold' | 'cyan' | 'green' | 'red') => void;
  onModeChanged: (mode: GameMode) => void;
}

export class RoadRash3DGame {
  public readonly career: CareerManager;
  public readonly input: InputManager;
  public readonly audio: AudioEngine;

  private container: HTMLElement;
  private callbacks: GameCallbacks;

  private renderer: THREE.WebGLRenderer;
  private pmremGenerator: THREE.PMREMGenerator;
  private studioEnvRT: THREE.WebGLRenderTarget;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  // Lighting & Sky
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ambientLight: THREE.AmbientLight;
  private skySphere: THREE.Mesh;
  private sunOrb: THREE.Sprite;

  // World, Weather, Trails, Pickups & Garage scenes
  private track: TrackSpline | null = null;
  private dynamicGroup: THREE.Group = new THREE.Group();
  private particles: ParticleSystem;
  private weather: WeatherSystem;
  private trails: TrailEffects;
  private pickups: PickupSystem;

  // Dedicated 3D Bike Shop Showroom Turntable (with 360° pointer orbit!)
  private garageScene: THREE.Scene;
  private garageCamera: THREE.PerspectiveCamera;
  private garageTurntable: THREE.Group;
  private garageBikeRig: BikeRig | null = null;
  private garageRenderPass: RenderPass;
  private raceRenderPass: RenderPass;
  private garageDragging = false;
  private garageLastPointerX = 0;
  private garageIdleTimer = 0;

  // Game state
  public mode: GameMode = 'TITLE';
  public cameraMode: CameraMode = 'CHASE';
  public selectedStageIndex: number = 0;
  public selectedGarageBikeIndex: number = 0;

  private playerRig: BikeRig | null = null;
  private rivals: RivalEntity[] = [];
  private duelist: RivalEntity | null = null;
  private duelTimer: number = 0;
  private traffic: TrafficEntity[] = [];
  private police: PoliceEntity[] = [];

  // Player Physics & Combat State
  private pS: number = 16;
  private pLateral: number = 1.4;
  private pHeight: number = 0;
  private pVy: number = 0;
  private pSpeed: number = 0;
  private pMaxSpeed: number = 75;
  private pAccelMult: number = 1;
  private pHandlingMult: number = 1;
  private pLean: number = 0;
  private pPitch: number = 0;
  private pHitFlash: number = 0;
  private pKoFlash: number = 0;
  private pStamina: number = 100;

  // Arcade Score, Combos, Pickups & Power-Ups (Road Rash x Subway Surfers x Mario Kart!)
  private pScore: number = 0;
  private pCombo: number = 1;
  private pComboTimer: number = 0;
  private pComboLabel: string = '';
  private pCoins: number = 0;
  private pNearMisses: number = 0;
  private pMaxCombo: number = 1;
  private pBigAirCount: number = 0;
  private pCrashes: number = 0;
  private pCopKnockdowns: number = 0;
  private pDidWheelie: boolean = false;
  private pShieldActive: boolean = false;
  private pStarTimer: number = 0;
  private pStuntTickAccum: number = 0;
  private pBikeHealth: number = 100;
  private pMaxBikeHealth: number = 100;
  private pWeapon: WeaponType = 'none';
  private pNitroCharges: number = 1;
  private pMaxNitroCharges: number = 1;
  private pNitroTimer: number = 0;
  private pBoost: number = 0;
  private pAttackType: 'none' | 'punch' | 'kick' = 'none';
  private pAttackSide: -1 | 1 = 1;
  private pAttackTimer: number = 0;
  private pAttackDuration: number = 0.28;
  private pAttackHitDone: boolean = false;
  private pAttackCooldown: number = 0;
  private pCrashed: boolean = false;
  private pCrashTimer: number = 0;
  private pCrashSlideDir: number = 1;
  private pInvulnTimer: number = 0;
  private pAirborne: boolean = false;
  private pPrevSlope: number = 0;
  private pDrafting: boolean = false;
  private pTopSpeedMph: number = 0;
  private pKnockdowns: number = 0;
  private pGear: number = 1;
  private pRpm: number = 0.15;

  // Loop & Effects
  private animTime: number = 0;
  private lastTime: number = 0;
  private raceTime: number = 0;
  private countdownTimer: number = 0;
  private lastCountdownInt: number = 4;
  private hitStopTimer: number = 0;
  private slowMoTimer: number = 0;
  private pixelRatio: number = 1;
  private slowFrames: number = 0;
  private sampledFrames: number = 0;
  private cameraShake: number = 0;
  private cameraPosSmooth: THREE.Vector3 = new THREE.Vector3(0, 4, 10);
  private cameraLookSmooth: THREE.Vector3 = new THREE.Vector3(0, 1.5, -20);
  private activeTarget: { name: string; stamina: number; maxStamina: number; isPolice: boolean } | null = null;
  private targetTimer: number = 0;
  private lastPayout: RacePayout | null = null;

  constructor(container: HTMLElement, callbacks: GameCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.career = new CareerManager();
    this.input = new InputManager();
    this.audio = new AudioEngine();
    this.input.onFirstInput(() => this.audio.unlock());

    // 1. WebGLRenderer with ACES Filmic Tone Mapping & PMREM Environment Reflections!
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.75 : 2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    this.studioEnvRT = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();

    // 2. Main Race Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.environment = this.studioEnvRT.texture;
    this.scene.environmentIntensity = 0.65;
    this.camera = new THREE.PerspectiveCamera(64, container.clientWidth / container.clientHeight, 0.25, 1600);

    // Lights
    this.sunLight = new THREE.DirectionalLight(0xffe0a6, 2.6);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 180;
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x87cefa, 0x444444, 0.9);
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(this.hemiLight, this.ambientLight);

    // Sky Dome + Glowing Sun Orb
    const skyGeo = new THREE.SphereGeometry(950, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false });
    this.skySphere = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skySphere);

    // Cinematic Solar Corona & Atmospheric Halo Sprite (replaces flat geometric sun sphere!)
    const sunSpriteMat = new THREE.SpriteMaterial({
      map: TextureFactory.createSunHaloTexture(false, 0xffe0a6),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    this.sunOrb = new THREE.Sprite(sunSpriteMat);
    this.sunOrb.scale.set(220, 220, 1);
    this.scene.add(this.sunOrb);

    // Particles + Biome Weather + 3D Skid Marks / Light Ribbons + Highway Pickups + Dynamic Entity Root
    this.particles = new ParticleSystem();
    this.weather = new WeatherSystem();
    this.trails = new TrailEffects();
    this.pickups = new PickupSystem();
    this.scene.add(this.particles.points);
    this.scene.add(this.weather.group);
    this.scene.add(this.trails.group);
    this.scene.add(this.pickups.group);
    this.scene.add(this.dynamicGroup);

    // 3. Dedicated 3D Bike Shop Showroom Scene (with real studio PMREM reflections!)
    this.garageScene = new THREE.Scene();
    this.garageScene.background = new THREE.Color(0x0b0f18);
    this.garageScene.fog = new THREE.FogExp2(0x0b0f18, 0.04);
    this.garageScene.environment = this.studioEnvRT.texture;
    this.garageScene.environmentIntensity = 1.15;
    this.garageCamera = new THREE.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.1, 100);
    this.garageTurntable = new THREE.Group();
    this.garageTurntable.rotation.y = 1.05; // Showcase crisp 3/4 side profile immediately!
    this.setupGarageEnvironment();

    // 4. Post-Processing Pipeline (RenderPass + UnrealBloomPass + OutputPass)
    this.composer = new EffectComposer(this.renderer);
    this.raceRenderPass = new RenderPass(this.scene, this.camera);
    this.garageRenderPass = new RenderPass(this.garageScene, this.garageCamera);
    this.garageRenderPass.enabled = false;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.34,
      0.38,
      1.15
    );
    const outputPass = new OutputPass();
    this.composer.addPass(this.raceRenderPass);
    this.composer.addPass(this.garageRenderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    window.addEventListener('resize', this.handleResize);

    // Interactive 360° mouse drag-to-orbit inside the 3D Bike Showroom
    window.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'GARAGE') return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.garage-panel, .career-bar')) return;
      this.garageDragging = true;
      this.garageLastPointerX = e.clientX;
      this.garageIdleTimer = 3.0;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.garageDragging || this.mode !== 'GARAGE') return;
      const dx = e.clientX - this.garageLastPointerX;
      this.garageLastPointerX = e.clientX;
      this.garageTurntable.rotation.y += dx * 0.012;
      this.garageIdleTimer = 3.0;
    });
    window.addEventListener('pointerup', () => {
      this.garageDragging = false;
    });

    // Reliable instant pause toggle even at low FPS (never dropped by frame queue)
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'p' || e.key === 'Escape') {
        if (this.mode === 'RACING') {
          this.setMode('PAUSED');
        } else if (this.mode === 'PAUSED') {
          this.resumeRace();
        }
      }
    });

    // Phone calls, app switching and locking the screen pause the race and silence the audio
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pauseRace();
        this.audio.suspend();
      } else {
        this.audio.resume();
      }
    });

    // Load initial Title stage attract scene
    this.loadStage(0, true);
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  private setupGarageEnvironment() {
    const floorTex = TextureFactory.createGarageFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.3, metalness: 0.5 })
    );
    floor.rotation.x = -Math.PI / 2;
    this.garageScene.add(floor);

    // Sleek circular showroom pedestal with glowing cyan rim
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.35, 0.24, 32),
      new THREE.MeshStandardMaterial({ color: 0x161b26, metalness: 0.8, roughness: 0.2 })
    );
    pedestal.position.y = 0.12;
    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.14, 0.045, 10, 48),
      new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 2.5 })
    );
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.24;

    this.garageTurntable.add(pedestal, glowRing);
    this.garageScene.add(this.garageTurntable);

    // Dramatic 3-point automotive studio lighting
    const keyLight = new THREE.SpotLight(0xffffff, 75, 25, Math.PI / 4, 0.5, 1.5);
    keyLight.position.set(4.5, 7, 5);
    const rimCyan = new THREE.PointLight(0x00e5ff, 22, 16, 1.6);
    rimCyan.position.set(-4.5, 3.2, -3.5);
    const rimPink = new THREE.PointLight(0xff2a85, 18, 16, 1.6);
    rimPink.position.set(4.2, 2.6, -4.0);
    const fill = new THREE.HemisphereLight(0xaad4ff, 0x111522, 1.1);
    this.garageScene.add(keyLight, rimCyan, rimPink, fill);
  }

  private handleResize = () => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.garageCamera.aspect = w / h;
    this.garageCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  };

  public selectStage(index: number) {
    const clamped = ((index % STAGES.length) + STAGES.length) % STAGES.length;
    if (clamped !== this.selectedStageIndex || !this.track) {
      this.selectedStageIndex = clamped;
      this.loadStage(clamped, this.mode === 'TITLE');
      this.audio.playClick();
    }
  }

  public openGarage() {
    this.audio.unlock();
    const equipped = this.career.getEquippedBike();
    this.selectedGarageBikeIndex = Math.max(0, BIKE_CATALOG.findIndex((b) => b.id === equipped.id));
    this.garageTurntable.rotation.y = 1.05;
    this.showGarageBike(this.selectedGarageBikeIndex);
    this.setMode('GARAGE');
    this.audio.playClick();
  }

  public closeGarage() {
    this.setMode('TITLE');
    this.loadStage(this.selectedStageIndex, true);
    this.audio.playClick();
  }

  public selectGarageBike(index: number) {
    const clamped = ((index % BIKE_CATALOG.length) + BIKE_CATALOG.length) % BIKE_CATALOG.length;
    this.selectedGarageBikeIndex = clamped;
    this.showGarageBike(clamped);
    this.audio.playClick();
  }

  public selectGarageLivery(liveryId: string) {
    const spec = BIKE_CATALOG[this.selectedGarageBikeIndex] || BIKE_CATALOG[0];
    this.career.setBikeLiveryId(spec.id, liveryId);
    this.showGarageBike(this.selectedGarageBikeIndex);
    this.audio.playClick();
  }

  public buyOrEquipSelectedGarageBike(): { ok: boolean; action: string; message: string } {
    this.audio.unlock();
    const spec = BIKE_CATALOG[this.selectedGarageBikeIndex];
    const res = this.career.buyOrEquip(spec.id);
    if (res.ok) {
      if (res.action === 'bought') this.audio.playPurchase();
      else this.audio.playClick();
    } else {
      this.audio.playBusted();
    }
    return res;
  }

  public resetCareer() {
    this.career.resetCareer();
    this.selectGarageBike(0);
    this.audio.playClick();
  }

  private showGarageBike(index: number) {
    if (this.garageBikeRig) {
      this.garageTurntable.remove(this.garageBikeRig.root);
      this.garageBikeRig = null;
    }
    const spec = BIKE_CATALOG[index] || BIKE_CATALOG[0];
    const liveryId = this.career.getBikeLiveryId(spec.id);
    const visuals = resolveBikeLivery(spec, liveryId);
    this.garageBikeRig = VehicleBuilder.buildSuperbike(visuals);
    this.garageBikeRig.root.position.set(0, 0.24, 0);
    this.garageTurntable.add(this.garageBikeRig.root);
  }

  private setMode(newMode: GameMode) {
    this.mode = newMode;
    const isGarage = newMode === 'GARAGE';
    this.raceRenderPass.enabled = !isGarage;
    this.garageRenderPass.enabled = isGarage;
    if (isGarage) {
      this.bloomPass.strength = 0.26;
    } else if (this.track) {
      this.bloomPass.strength = this.track.stage.palette.bloomStrength;
    }
    this.callbacks.onModeChanged(newMode);
  }

  private clearDynamicEntities() {
    while (this.dynamicGroup.children.length > 0) {
      this.dynamicGroup.remove(this.dynamicGroup.children[0]);
    }
    this.playerRig = null;
    this.rivals = [];
    this.duelist = null;
    this.duelTimer = 4;
    this.traffic = [];
    this.police = [];
  }

  private loadStage(index: number, isAttractOnly: boolean) {
    const stage = STAGES[index] || STAGES[0];
    if (this.track) {
      this.scene.remove(this.track.worldGroup);
      this.track.dispose();
    }
    this.clearDynamicEntities();
    this.trails.reset();

    this.track = new TrackSpline(stage);
    this.scene.add(this.track.worldGroup);
    this.weather.setBiome(stage.biome);
    this.pickups.spawnForTrack(this.track);

    // Configure atmosphere, sky dome, fog, solar corona, and lighting for this biome
    const p = stage.palette;
    this.scene.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);
    this.scene.environmentIntensity = p.isNight ? 0.45 : 0.78;
    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.ambientLight.color.setHex(p.ambientColor);
    this.ambientLight.intensity = p.ambientIntensity;
    this.bloomPass.strength = p.bloomStrength;

    const skyMat = this.skySphere.material as THREE.MeshBasicMaterial;
    if (skyMat.map) skyMat.map.dispose();
    skyMat.map = TextureFactory.createSkyTexture(stage);
    skyMat.needsUpdate = true;

    const sunMat = this.sunOrb.material as THREE.SpriteMaterial;
    if (sunMat.map) sunMat.map.dispose();
    sunMat.map = TextureFactory.createSunHaloTexture(p.isNight, p.sunColor);
    sunMat.needsUpdate = true;
    const sunSize = p.isNight ? 130 : 250;
    this.sunOrb.scale.set(sunSize, sunSize, 1);

    this.pS = 18;
    this.spawnTraffic(stage);

    if (!isAttractOnly) {
      this.spawnPlayerAndRacers(stage);
    }
  }

  public startRace() {
    this.audio.unlock();
    this.loadStage(this.selectedStageIndex, false);

    this.raceTime = 0;
    this.countdownTimer = 3.2;
    this.lastCountdownInt = 4;
    this.hitStopTimer = 0;
    this.slowMoTimer = 0;
    this.cameraShake = 0;
    this.activeTarget = null;
    this.targetTimer = 0;
    this.lastPayout = null;
    this.pPitch = 0;
    this.pHitFlash = 0;
    this.pKoFlash = 0;

    // Snap camera immediately behind starting grid
    const startSample = this.track!.sampleAt(this.pS);
    this.cameraPosSmooth
      .copy(startSample.pos)
      .addScaledVector(startSample.tangent, -8.5)
      .addScaledVector(startSample.up, 3.6);
    this.cameraLookSmooth.copy(startSample.pos).addScaledVector(startSample.tangent, 18);

    this.setMode('COUNTDOWN');
  }

  public returnToTitle() {
    this.setMode('TITLE');
    this.loadStage(this.selectedStageIndex, true);
  }

  public pauseRace() {
    if (this.mode === 'RACING') this.setMode('PAUSED');
  }

  public cycleCamera() {
    const order: CameraMode[] = ['CHASE', 'ACTION', 'COCKPIT'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.callbacks.onCallout(`CAM: ${this.cameraMode}`, 'cyan');
    this.audio.playClick();
  }

  public resumeRace() {
    if (this.mode === 'PAUSED') {
      this.setMode('RACING');
    }
  }

  public toggleMute(): boolean {
    return this.audio.toggleMute();
  }

  private spawnPlayerAndRacers(stage: StageConfig) {
    const bike = this.career.getEquippedBike();
    this.pS = 14;
    this.pLateral = 1.6;
    this.pHeight = 0;
    this.pVy = 0;
    this.pSpeed = 0;
    this.pMaxSpeed = bike.maxSpeedMps;
    this.pAccelMult = bike.accelMult;
    this.pHandlingMult = bike.handlingMult;
    this.pLean = 0;
    this.pPitch = 0;
    this.pStamina = 100;
    this.pMaxBikeHealth = bike.maxArmor;
    this.pBikeHealth = bike.maxArmor;
    this.pWeapon = 'none';
    this.pMaxNitroCharges = bike.nitroCharges;
    this.pNitroCharges = bike.nitroCharges;
    this.pNitroTimer = 0;
    this.pBoost = 0;
    this.pAttackType = 'none';
    this.pAttackTimer = 0;
    this.pAttackCooldown = 0;
    this.pCrashed = false;
    this.pCrashTimer = 0;
    this.pInvulnTimer = 0;
    this.pAirborne = false;
    this.pPrevSlope = 0;
    this.pDrafting = false;
    this.pTopSpeedMph = 0;
    this.pKnockdowns = 0;
    this.pScore = 0;
    this.pCombo = 1;
    this.pComboTimer = 0;
    this.pComboLabel = '';
    this.pCoins = 0;
    this.pNearMisses = 0;
    this.pMaxCombo = 1;
    this.pBigAirCount = 0;
    this.pCrashes = 0;
    this.pCopKnockdowns = 0;
    this.pDidWheelie = false;
    this.pShieldActive = false;
    this.pStarTimer = 0;
    this.pStuntTickAccum = 0;

    const liveryId = this.career.getBikeLiveryId(bike.id);
    const visuals = resolveBikeLivery(bike, liveryId);
    this.playerRig = VehicleBuilder.buildSuperbike({
      ...visuals,
      isPlayer: true
    });
    if (this.playerRig.headlight) {
      this.playerRig.headlight.intensity = stage.palette.isNight ? 48 : 0;
    }
    this.dynamicGroup.add(this.playerRig.root);

    // Spawn 10–11 Named 3D Rivals ahead on the starting grid
    const count = Math.min(stage.rivalCount, RIVAL_PROFILES.length);
    for (let i = 0; i < count; i++) {
      const prof = RIVAL_PROFILES[i];
      const row = Math.floor(i / 2);
      const lat = i % 2 === 0 ? -2.4 : 2.4;
      const startS = 28 + row * 12;
      const rig = VehicleBuilder.buildSuperbike({
        bodyColor: prof.color,
        accentColor: prof.accent,
        rimColor: prof.accent,
        jacketColor: prof.color,
        helmetColor: i % 2 === 0 ? 0xf5f5f5 : 0x181c24,
        emissiveAccent: prof.accent
      });
      this.dynamicGroup.add(rig.root);

      this.rivals.push({
        name: prof.name,
        s: startS,
        lateral: lat,
        speed: 0,
        maxSpeed: 76 * prof.skill * stage.rivalSpeedMult,
        lean: 0,
        aggression: prof.agg,
        stamina: 100,
        maxStamina: 100,
        weapon: prof.weapon,
        colorHex: prof.hex,
        attackType: 'none',
        attackSide: 1,
        attackTimer: 0,
        attackDuration: 0.32,
        attackHitDone: false,
        attackCooldown: 1.5,
        crashed: false,
        crashTimer: 0,
        preferredLane: lat,
        laneTimer: 2 + Math.random() * 3,
        rig
      });
    }

    // Spawn Police Interceptors stationed along the highway!
    const copNames = ['DELGADO', 'PIKE', 'ROURKE', 'STANTON'];
    for (let i = 0; i < stage.policeCount; i++) {
      const s = stage.lengthMeters * ((i + 1) / (stage.policeCount + 1));
      const rig = VehicleBuilder.buildSuperbike({
        bodyColor: 0xf4f6f8,
        accentColor: 0x111827,
        rimColor: 0xd0d8e0,
        jacketColor: 0x172554,
        helmetColor: 0xffffff,
        emissiveAccent: 0x2979ff,
        isPolice: true
      });
      this.dynamicGroup.add(rig.root);

      this.police.push({
        name: copNames[i % copNames.length],
        s,
        lateral: 4.1,
        speed: 24,
        maxSpeed: 84 * stage.rivalSpeedMult,
        lean: 0,
        stamina: 120,
        maxStamina: 120,
        sirenActive: false,
        attackTimer: 0,
        attackDuration: 0.34,
        attackSide: 1,
        attackHitDone: false,
        attackCooldown: 0.8,
        crashed: false,
        crashTimer: 0,
        rig
      });
    }
  }

  private spawnTraffic(stage: StageConfig) {
    if (!this.track) return;
    const usableLen = stage.lengthMeters - 220;
    for (let i = 0; i < stage.trafficCount; i++) {
      const s = 180 + (i / stage.trafficCount) * usableLen;
      const oncoming = i % 2 === 0;
      const lat = oncoming ? -4.1 : i % 4 === 1 ? 0.15 : 4.1;
      const built = VehicleBuilder.buildTrafficCar(i, oncoming);
      this.dynamicGroup.add(built.root);

      this.traffic.push({
        s,
        lateral: lat,
        speed: oncoming ? -(22 + Math.random() * 8) : 20 + Math.random() * 11,
        oncoming,
        whooshed: false,
        nearMissed: false,
        root: built.root,
        wheels: built.wheels
      });
    }
  }

  private placeOnSpline(obj: THREE.Object3D, s: number, lateral: number, height: number, faceBackward: boolean) {
    if (!this.track) return;
    const sample = this.track.sampleAt(s);
    obj.position
      .copy(sample.pos)
      .addScaledVector(sample.right, lateral)
      .addScaledVector(sample.up, height);

    const forward = faceBackward ? sample.tangent.clone().negate() : sample.tangent;
    const lookTarget = obj.position.clone().add(forward);
    obj.up.copy(sample.up);
    obj.lookAt(lookTarget);
    // VehicleBuilder builds bikes/cars facing -Z, whereas Three.js lookAt points +Z toward target -> flip Y 180°
    obj.rotateY(Math.PI);
  }

  private update(dt: number) {
    this.animTime += dt;

    // Global audio mute shortcut
    if (this.input.wasJustPressed('m')) {
      this.audio.toggleMute();
    }

    // 1. 3D GARAGE SHOWROOM MODE (supports live 360° mouse drag-orbit + smooth auto-spin!)
    if (this.mode === 'GARAGE') {
      if (!this.garageDragging) {
        if (this.garageIdleTimer > 0) {
          this.garageIdleTimer = Math.max(0, this.garageIdleTimer - dt);
        } else {
          this.garageTurntable.rotation.y += dt * 0.42;
        }
      }
      this.garageCamera.position.set(
        Math.sin(this.animTime * 0.14) * 0.45 + 2.4,
        2.05,
        Math.cos(this.animTime * 0.14) * 0.35 + 4.35
      );
      // Offset lookAt slightly right (+X) so bike sits cleanly centered in the left 60% of the screen
      this.garageCamera.lookAt(1.05, 1.02, 0);
      if (this.garageBikeRig) {
        this.garageBikeRig.updateAnimation({
          dt,
          speedMps: 8,
          lean: 0,
          pitch: 0,
          braking: false,
          nitroActive: BIKE_CATALOG[this.selectedGarageBikeIndex]?.nitroCharges >= 3,
          attackType: 'none',
          attackSide: 1,
          attackProgress: 0,
          weapon: 'none',
          crashed: false,
          crashTime: 0,
          animTime: this.animTime
        });
      }
      this.audio.updateContinuous(dt, false, 0, 1, 0, false, false, 0, 0);
      this.input.endFrame();
      return;
    }

    // 2. TITLE ATTRACT FLYOVER MODE
    if (this.mode === 'TITLE') {
      if (this.track) {
        this.track.update(dt);
        this.pS = (this.pS + 46 * dt) % (this.track.finishS - 260);
        const sample = this.track.sampleAt(this.pS);
        const lookSample = this.track.sampleAt(this.pS + 44);
        this.camera.fov = 66;
        this.camera.updateProjectionMatrix();
        this.camera.position
          .copy(sample.pos)
          .addScaledVector(sample.right, Math.sin(this.animTime * 0.4) * 3.8)
          .addScaledVector(sample.up, 5.2);
        this.camera.lookAt(lookSample.pos.clone().add(new THREE.Vector3(0, 1.5, 0)));
        this.updateSkyAndSun(this.camera.position);
        this.weather.update(dt, this.camera.position, sample.tangent, 46);

        for (const car of this.traffic) {
          car.s += car.speed * dt;
          if (car.s > this.track.finishS - 80) car.s = 140;
          if (car.s < 100) car.s = this.track.finishS - 120;
          this.placeOnSpline(car.root, car.s, car.lateral, 0, car.oncoming);
        }
      }
      this.audio.updateContinuous(dt, false, 0, 1, 0, false, false, 0, 0);
      this.input.endFrame();
      return;
    }

    // 3. PAUSE MENU (keyboard P/Escape handled immediately by keydown listener; keep R/T shortcuts + gamepad)
    if (this.mode === 'PAUSED') {
      if (this.input.wasJustPressed('r')) this.startRace();
      else if (this.input.wasJustPressed('t')) this.returnToTitle();
      this.audio.updateContinuous(dt, false, 0, 1, 0, false, false, 0, 0);
      this.input.endFrame();
      return;
    }

    // 4. END SCREENS
    if (this.mode === 'FINISHED' || this.mode === 'BUSTED' || this.mode === 'WRECKED') {
      if (this.input.wasJustPressed('Enter') || this.input.wasJustPressed('r')) {
        this.startRace();
      } else if (this.input.wasJustPressed('b')) {
        this.openGarage();
      } else if (this.input.wasJustPressed('t') || this.input.wasJustPressed('Escape')) {
        this.returnToTitle();
      }
      if (this.mode === 'FINISHED' && this.track && this.playerRig) {
        this.track.update(dt);
        this.pSpeed = Math.max(0, this.pSpeed - dt * 24);
        this.pS = Math.min(this.track.totalLength - 40, this.pS + this.pSpeed * dt);
        this.placeOnSpline(this.playerRig.root, this.pS, this.pLateral, 0, false);
        this.updateRaceCamera(dt);
      }
      this.particles.update(dt);
      this.audio.updateContinuous(dt, false, 0, 1, 0, false, true, 0, 0);
      this.emitTelemetry();
      this.input.endFrame();
      return;
    }

    // Quick restart or camera mode toggle
    if (this.input.wasJustPressed('r')) {
      this.startRace();
      this.input.endFrame();
      return;
    }
    if (this.input.isCameraTogglePressed()) {
      this.cycleCamera();
    }

    // 5. COUNTDOWN
    if (this.mode === 'COUNTDOWN') {
      this.countdownTimer -= dt;
      const cInt = Math.ceil(this.countdownTimer);
      if (cInt < this.lastCountdownInt && cInt >= 1 && cInt <= 3) {
        this.lastCountdownInt = cInt;
        this.audio.playCountdown(false);
      }
      if (this.countdownTimer <= 0) {
        this.setMode('RACING');
        this.audio.playCountdown(true);
        this.callbacks.onCallout('GO!!', 'green');
      }
      if (this.track) {
        this.track.update(dt);
        const s = this.track.sampleAt(this.pS);
        this.weather.update(dt, s.pos, s.tangent, 2);
      }
      this.syncAllMeshes(dt, false);
      this.updateRaceCamera(dt);
      this.audio.updateContinuous(dt, true, 0.32, 1, 0.1, false, false, 0, 0);
      this.emitTelemetry();
      this.input.endFrame();
      return;
    }

    // --- ACTIVE RACING STEP ---
    this.pHitFlash = Math.max(0, this.pHitFlash - dt * 2.8);
    this.pKoFlash = Math.max(0, this.pKoFlash - dt * 2.4);

    // Dramatic 40ms Hit-Stop freeze on heavy impacts!
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.particles.update(dt * 0.25);
      this.emitTelemetry();
      this.input.endFrame();
      return;
    }

    // Brief slow motion after a knockdown
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
      dt *= 0.35;
    }

    this.raceTime += dt;
    this.track?.update(dt);
    this.updatePlayer(dt);
    this.updateRivals(dt);
    this.updateTraffic(dt);
    this.updatePolice(dt);
    this.resolveCombatAndCollisions(dt);
    this.syncAllMeshes(dt, true);
    this.particles.update(dt);
    if (this.track && this.playerRig) {
      const pSample = this.track.sampleAt(this.pS);
      this.weather.update(dt, this.playerRig.root.position, pSample.tangent, this.pSpeed);
    }
    this.updateRaceCamera(dt);

    if (this.targetTimer > 0) {
      this.targetTimer = Math.max(0, this.targetTimer - dt);
      if (this.targetTimer === 0) this.activeTarget = null;
    }

    // Check Wrecked / Finish
    if (this.pBikeHealth <= 0 && this.mode === 'RACING') {
      this.concludeRace('WRECKED');
      this.audio.playCrash();
      this.callbacks.onCallout('BIKE WRECKED!', 'red');
    } else if (this.track && this.pS >= this.track.finishS && this.mode === 'RACING') {
      this.concludeRace('FINISHED');
      this.audio.playFinish();
      this.callbacks.onCallout('FINISH!', 'gold');
    }

    // Spatial police siren audio
    let closestCopDist = Infinity;
    let copPan = 0;
    for (const cop of this.police) {
      if (cop.sirenActive && !cop.crashed) {
        const dist = Math.abs(cop.s - this.pS);
        if (dist < closestCopDist) {
          closestCopDist = dist;
          copPan = THREE.MathUtils.clamp((cop.lateral - this.pLateral) / 6, -1, 1);
        }
      }
    }
    const policeProx = closestCopDist < 120 ? Math.max(0, 1 - closestCopDist / 120) : 0;
    this.audio.updateContinuous(
      dt,
      this.mode === 'RACING',
      this.pRpm,
      this.pGear,
      this.pSpeed / this.pMaxSpeed,
      this.pNitroTimer > 0,
      this.pCrashed,
      policeProx,
      copPan
    );

    this.emitTelemetry();
    this.input.endFrame();
  }

  private updatePlayer(dt: number) {
    if (!this.track) return;
    if (this.pInvulnTimer > 0) this.pInvulnTimer = Math.max(0, this.pInvulnTimer - dt);
    if (this.pAttackCooldown > 0) this.pAttackCooldown = Math.max(0, this.pAttackCooldown - dt);
    if (this.pNitroTimer > 0) this.pNitroTimer = Math.max(0, this.pNitroTimer - dt);

    if (this.pCrashed) {
      this.pSpeed = Math.max(0, this.pSpeed - dt * 58);
      this.pS += this.pSpeed * dt;
      this.pPitch = 0;
      this.pLateral = THREE.MathUtils.clamp(
        this.pLateral + this.pCrashSlideDir * dt * 2.5 * (this.pSpeed / this.pMaxSpeed),
        -OFFROAD_MAX_LATERAL + 1,
        OFFROAD_MAX_LATERAL - 1
      );
      this.pCrashTimer -= dt;
      if (this.pSpeed > 5 && this.playerRig) {
        const s = this.track.sampleAt(this.pS);
        this.particles.emitSparks(this.playerRig.root.position, 2);
        this.particles.emitSmoke(this.playerRig.root.position, 1);
        this.trails.stampSkid(this.playerRig.root.position, s.tangent, s.up, 1.8);
      } else {
        this.trails.endSkidStroke();
      }
      if (this.pCrashTimer <= 0) {
        // Get back up already rolling, so a crash costs places but not the whole race
        this.pCrashed = false;
        this.pSpeed = this.pMaxSpeed * 0.35;
        this.pLateral = THREE.MathUtils.clamp(this.pLateral, -PLAYABLE_HALF_WIDTH + 1.2, PLAYABLE_HALF_WIDTH - 1.2);
        this.pStamina = Math.max(50, Math.min(100, this.pStamina + 35));
        this.pInvulnTimer = 1.8;
        this.pLean = 0;
        this.trails.endSkidStroke();
      }
      this.updateGearAndRpm();
      return;
    }

    if (this.pAttackType !== 'none') {
      this.pAttackTimer -= dt;
      if (this.pAttackTimer <= 0) {
        this.pAttackType = 'none';
        this.pAttackCooldown = 0.14;
      }
    }

    const sample = this.track.sampleAt(this.pS);
    const speedRatio = this.pSpeed / this.pMaxSpeed;

    // Nitro Trigger!
    if (this.input.isNitroPressed() && this.pNitroCharges > 0 && this.pNitroTimer <= 0 && !this.pAirborne) {
      this.pNitroCharges--;
      this.pNitroTimer = 2.4;
      this.audio.playNitro();
      this.cameraShake = Math.max(this.cameraShake, 0.35);
      this.input.rumble(0.7, 220);
      this.callbacks.onCallout('NITRO BOOST!!', 'cyan');
    }

    // Steering & Lean
    const steer = this.input.getSteer();
    const airFactor = this.pAirborne ? 0.25 : 1.0;
    const steerSpeed = 11.2 * this.pHandlingMult * (0.35 + 0.65 * Math.min(1, speedRatio * 1.4)) * airFactor;
    this.pLateral += steer * steerSpeed * dt;
    this.pLean = THREE.MathUtils.lerp(this.pLean, steer, dt * 10);

    // Combat Trigger (smartly aims at nearest adjacent rival or cop!)
    if (this.pAttackType === 'none' && this.pAttackCooldown <= 0 && !this.pAirborne) {
      const targetSide = this.findNearestCombatSide();
      const chooseSide = (): -1 | 1 => {
        if (targetSide !== 0) return targetSide;
        if (steer < -0.2) return -1;
        if (steer > 0.2) return 1;
        return this.pAttackSide;
      };

      if (this.input.isPunchPressed()) {
        this.pAttackType = 'punch';
        this.pAttackDuration = 0.28;
        this.pAttackTimer = 0.28;
        this.pAttackSide = chooseSide();
        this.pAttackHitDone = false;
        this.audio.playSwing();
      } else if (this.input.isKickPressed()) {
        this.pAttackType = 'kick';
        this.pAttackDuration = 0.32;
        this.pAttackTimer = 0.32;
        this.pAttackSide = chooseSide();
        this.pAttackHitDone = false;
        this.audio.playSwing();
      }
    }

    // Slipstream Drafting Check!
    this.pDrafting = false;
    if (speedRatio > 0.55) {
      for (const r of this.rivals) {
        const ds = r.s - this.pS;
        if (!r.crashed && ds > 4 && ds < 26 && Math.abs(r.lateral - this.pLateral) < 1.3) {
          this.pDrafting = true;
          break;
        }
      }
    }

    const cap =
      this.pNitroTimer > 0
        ? this.pMaxSpeed * 1.2
        : this.pDrafting
          ? this.pMaxSpeed * 1.07
          : this.pMaxSpeed;

    // Throttle / Brake / Nitro Acceleration + Dynamic Power Wheelie & Brake Dive Pitch!
    const throttle = this.input.getThrottle();
    const brake = this.input.getBrake();
    let targetPitch = 0;

    if (this.pNitroTimer > 0) {
      if (this.pSpeed < cap) {
        this.pSpeed = Math.min(cap, this.pSpeed + dt * 44 * this.pAccelMult);
      }
      // Dramatic power wheelie on Nitro launch!
      targetPitch = this.pNitroTimer > 1.55 ? 0.27 : 0.14;
    } else if (throttle > 0.05) {
      if (this.pSpeed < cap) {
        const torque = 1.25 - speedRatio * 0.55;
        const draftBonus = this.pDrafting ? 1.18 : 1.0;
        this.pSpeed = Math.min(cap, this.pSpeed + dt * 26 * this.pAccelMult * torque * draftBonus * throttle);
      }
      // Punchy launch wheelie in 1st/2nd gear!
      if (this.pSpeed > 3 && this.pSpeed < 30 && !this.pAirborne) {
        targetPitch = 0.2 * (1 - this.pSpeed / 32);
      }
    } else if (brake > 0.05) {
      this.pSpeed -= dt * 48 * this.pHandlingMult * brake;
      if (this.pSpeed > 8) targetPitch = -0.11 * brake;
    } else {
      this.pSpeed -= dt * 9.5;
    }

    if (this.pAirborne) {
      targetPitch = THREE.MathUtils.clamp(this.pVy * 0.028, -0.18, 0.28);
    }
    this.pPitch = THREE.MathUtils.lerp(this.pPitch, targetPitch, dt * 8);

    // Live 3D Tire Skid Marks & Burnout Smoke (heavy braking or hard cornering!)
    const hardBrake = brake > 0.25 && this.pSpeed > 16 && !this.pAirborne;
    const hardCarve = Math.abs(this.pLean) > 0.78 && this.pSpeed > 44 && !this.pAirborne;
    if ((hardBrake || hardCarve) && this.playerRig) {
      this.trails.stampSkid(this.playerRig.root.position, sample.tangent, sample.up, hardBrake ? 1.35 : 0.95);
      if (hardBrake) this.particles.emitSmoke(this.playerRig.root.position, 2);
    } else {
      this.trails.endSkidStroke();
    }

    // Centrifugal curve pull
    if (!this.pAirborne && speedRatio > 0.15) {
      this.pLateral -= sample.curvature * this.pSpeed * this.pSpeed * dt * (0.045 / this.pHandlingMult);
    }

    // Guardrail bounce & off-road shoulder drag
    const onShoulder = Math.abs(this.pLateral) > PLAYABLE_HALF_WIDTH + 0.4;
    if (onShoulder && !this.pAirborne) {
      if (this.pSpeed > this.pMaxSpeed * 0.45) {
        this.pSpeed -= dt * 24;
      }
      if (this.playerRig && this.pSpeed > 14) {
        this.particles.emitDust(this.playerRig.root.position, this.track.stage.palette.terrainColor, 2);
      }
    }

    // Hard guardrail scrape at ROAD_WIDTH/2
    const railLimit = PLAYABLE_HALF_WIDTH + 1.45;
    if (Math.abs(this.pLateral) > railLimit) {
      this.pLateral = Math.sign(this.pLateral) * railLimit;
      if (this.pSpeed > 18 && this.playerRig) {
        this.pSpeed *= 0.96;
        this.cameraShake = Math.max(this.cameraShake, 0.22);
        this.particles.emitSparks(this.playerRig.root.position, 6);
      }
    }

    // Slope physics + Crest Jump (`BIG AIR!`)
    const slopeDelta = this.pPrevSlope - sample.slope;
    if (!this.pAirborne && slopeDelta > 0.032 && speedRatio > 0.65) {
      this.pAirborne = true;
      this.pVy = Math.min(11.5, slopeDelta * speedRatio * 185);
      this.pBigAirCount++;
      this.addBoost(0.2);
      this.addArcadePoints(450, 'BIG AIR!', true);
      this.callbacks.onCallout('BIG AIR! +450', 'cyan');
    }
    this.pPrevSlope = sample.slope;

    if (this.pAirborne) {
      this.pHeight += this.pVy * dt;
      this.pVy -= 24 * dt;
      if (this.pHeight <= 0) {
        this.pHeight = 0;
        this.pVy = 0;
        this.pAirborne = false;
        this.cameraShake = Math.max(this.cameraShake, 0.3);
        this.audio.playLand();
        this.input.rumble(0.4, 110);
      }
    }

    // Gentle overspeed bleed-off when Nitro or Drafting ends
    if (this.pSpeed > cap) {
      this.pSpeed = Math.max(cap, this.pSpeed - dt * 14);
    }
    this.pSpeed = Math.max(0, this.pSpeed);

    // Combo decay & Star Frenzy timer
    if (this.pStarTimer > 0) this.pStarTimer = Math.max(0, this.pStarTimer - dt);
    if (this.pComboTimer > 0) {
      this.pComboTimer = Math.max(0, this.pComboTimer - dt);
      if (this.pComboTimer === 0) {
        this.pCombo = 1;
        this.pComboLabel = '';
      }
    }

    // Continuous arcade scoring for Power Wheelies, Slipstream Drafting, and High-Speed Cruising
    const isWheelie = this.pPitch > 0.12 && !this.pAirborne && this.pSpeed > 10;
    if (isWheelie) this.pDidWheelie = true;
    if (this.pDrafting) this.addBoost(dt * 0.1);
    this.grantEarnedNitro();
    this.pStuntTickAccum += dt;
    if (this.pStuntTickAccum >= 0.25) {
      this.pStuntTickAccum -= 0.25;
      if (isWheelie) {
        this.addArcadePoints(55, 'POWER WHEELIE', false);
      } else if (this.pDrafting) {
        this.addArcadePoints(45, 'SLIPSTREAM', false);
      } else if (this.pSpeed * MPS_TO_MPH >= 135) {
        this.pScore += Math.round(20 * (this.pStarTimer > 0 ? 2 : 1));
      }
    }

    // Subway Surfers x Mario Kart 3D Highway Pickups!
    const picked = this.pickups.update(dt, this.pS, this.pLateral, this.pHeight);
    for (const pType of picked) {
      this.pCoins++;
      if (pType === 'coin') {
        this.addArcadePoints(200, 'GOLD COIN', true);
        this.audio.playClick();
      } else if (pType === 'nitro') {
        this.pNitroCharges = Math.min(this.pMaxNitroCharges + 1, this.pNitroCharges + 1);
        this.addArcadePoints(320, 'NITRO REFILL!', true);
        this.audio.playWeaponSteal();
        this.callbacks.onCallout('⚡ +1 NITRO REFILL!', 'cyan');
      } else if (pType === 'shield') {
        this.pShieldActive = true;
        this.addArcadePoints(350, 'AEGIS SHIELD!', true);
        this.audio.playPurchase();
        this.callbacks.onCallout('🛡️ SHIELD ARMED!', 'green');
      } else if (pType === 'star') {
        this.pStarTimer = 4.5;
        this.pKoFlash = 0.7;
        this.addArcadePoints(500, 'STAR FRENZY 2x!', true);
        this.audio.playPurchase();
        this.callbacks.onCallout('⭐ STAR FRENZY 2x SCORE!', 'gold');
      }
      if (this.playerRig) {
        this.particles.emitSparks(this.playerRig.root.position.clone().add(new THREE.Vector3(0, 1.0, 0)), 10);
      }
    }

    // Emit Nitro afterburner particles
    if (this.pNitroTimer > 0 && this.playerRig) {
      this.particles.emitNitro(this.playerRig.root.position, sample.tangent.clone().negate());
    }

    this.pS += this.pSpeed * dt;
    this.pStamina = Math.min(100, this.pStamina + dt * 1.5);

    const mph = Math.round(this.pSpeed * MPS_TO_MPH);
    if (mph > this.pTopSpeedMph) this.pTopSpeedMph = mph;

    this.updateGearAndRpm();
  }

  /** Risky riding and fighting earn nitro: a full meter becomes one extra charge. */
  private addBoost(amount: number) {
    if (this.pNitroCharges >= this.pMaxNitroCharges) {
      this.pBoost = Math.min(1, this.pBoost + amount);
      return;
    }
    this.pBoost += amount;
    this.grantEarnedNitro();
  }

  private grantEarnedNitro() {
    if (this.pBoost < 1 || this.pNitroCharges >= this.pMaxNitroCharges) return;
    this.pBoost = 0;
    this.pNitroCharges++;
    this.audio.playWeaponSteal();
    this.input.rumble(0.4, 90);
    this.callbacks.onCallout('NITRO EARNED!', 'cyan');
  }

  private addArcadePoints(basePoints: number, label: string, bumpCombo: boolean) {
    if (bumpCombo) {
      this.pCombo = Math.min(10, this.pCombo + 1);
      if (this.pCombo > this.pMaxCombo) this.pMaxCombo = this.pCombo;
    }
    this.pComboTimer = 4.0;
    this.pComboLabel = label;
    const starMult = this.pStarTimer > 0 ? 2 : 1;
    this.pScore += Math.round(basePoints * this.pCombo * starMult);
  }

  private updateGearAndRpm() {
    const ratio = this.pSpeed / this.pMaxSpeed;
    const bands = [0, 0.2, 0.4, 0.6, 0.8, 1.05];
    let g = 1;
    for (let i = 1; i <= 5; i++) {
      if (ratio >= bands[i - 1]) g = i;
    }
    this.pGear = g;
    const progress = THREE.MathUtils.clamp((ratio - bands[g - 1]) / (bands[g] - bands[g - 1]), 0, 1);
    this.pRpm = ratio < 0.02 ? 0.14 : 0.28 + progress * 0.72;
  }

  /**
   * Keeps one aggressive rival at a time in the fight, so there is always someone to duel.
   * Duels stop near the finish so the last stretch is a straight race.
   */
  private updateDuelist(dt: number) {
    this.duelTimer -= dt;
    const nearFinish = Boolean(this.track && this.track.finishS - this.pS < 450);
    if (this.duelist && (this.duelist.crashed || nearFinish || this.duelTimer <= 0)) {
      this.duelist = null;
      this.duelTimer = 3;
    }
    if (this.duelist || this.duelTimer > 0 || nearFinish || this.pCrashed) return;
    let best = 260;
    for (const r of this.rivals) {
      const dist = Math.abs(r.s - this.pS);
      if (!r.crashed && r.aggression >= 0.7 && dist < best) {
        best = dist;
        this.duelist = r;
      }
    }
    if (this.duelist) this.duelTimer = 14;
  }

  private updateRivals(dt: number) {
    this.updateDuelist(dt);
    for (const r of this.rivals) {
      if (r.attackCooldown > 0) r.attackCooldown = Math.max(0, r.attackCooldown - dt);

      if (r.crashed) {
        r.speed = Math.max(0, r.speed - dt * 35);
        r.s += r.speed * dt;
        r.crashTimer -= dt;
        if (r.crashTimer <= 0 && r.speed < 2) {
          r.crashed = false;
          r.stamina = 75;
          r.speed = r.maxSpeed * 0.48;
          r.lateral = THREE.MathUtils.clamp(r.lateral, -PLAYABLE_HALF_WIDTH + 1.5, PLAYABLE_HALF_WIDTH - 1.5);
        }
        continue;
      }

      if (r.attackType !== 'none') {
        r.attackTimer -= dt;
        if (r.attackTimer <= 0) {
          r.attackType = 'none';
          r.attackCooldown = 1.2 + Math.random() * 0.8;
        }
      }

      // Rubber-banding keeps races thrilling & competitive
      const dist = r.s - this.pS;
      let targetSpeed = r.maxSpeed;
      if (dist < -130) targetSpeed = Math.min(this.pMaxSpeed * 1.06, Math.max(r.maxSpeed, this.pSpeed * 1.1));
      else if (dist > 220) targetSpeed = r.maxSpeed * 0.84;
      if (r === this.duelist) {
        // Close the gap, then ride alongside
        targetSpeed = THREE.MathUtils.clamp(this.pSpeed - dist * 0.9, this.pSpeed * 0.75, this.pMaxSpeed * 1.15);
      }

      const accel = dt * 22;
      if (r.speed < targetSpeed) r.speed = Math.min(targetSpeed, r.speed + accel);
      else r.speed = Math.max(targetSpeed, r.speed - accel * 0.8);
      r.s += r.speed * dt;

      // Traffic avoidance + side-by-side dueling
      let desiredLat = r.preferredLane;
      let avoiding = false;
      for (const car of this.traffic) {
        const ds = car.s - r.s;
        if (ds > 0 && ds < 65 && Math.abs(car.lateral - r.lateral) < 2.6) {
          desiredLat = car.lateral >= 0 ? -3.4 : 3.4;
          avoiding = true;
          break;
        }
      }

      if (!avoiding && Math.abs(dist) < 16 && (r === this.duelist || r.aggression > 0.5)) {
        const offset = r.lateral < this.pLateral ? -1.45 : 1.45;
        desiredLat = THREE.MathUtils.clamp(this.pLateral + offset, -PLAYABLE_HALF_WIDTH + 1, PLAYABLE_HALF_WIDTH - 1);
      } else if (!avoiding) {
        r.laneTimer -= dt;
        if (r.laneTimer <= 0) {
          r.laneTimer = 2.5 + Math.random() * 3.5;
          r.preferredLane = (Math.random() - 0.5) * (PLAYABLE_HALF_WIDTH * 1.5);
        }
      }

      const dLat = desiredLat - r.lateral;
      if (Math.abs(dLat) > 0.15) {
        const dir = Math.sign(dLat);
        r.lateral += dir * Math.min(Math.abs(dLat), dt * 6.5);
        r.lean = THREE.MathUtils.lerp(r.lean, dir * 0.75, dt * 8);
      } else {
        r.lean *= 0.88;
      }

      // Rival melee swing check
      if (
        !this.pCrashed &&
        Math.abs(dist) < 3.6 &&
        Math.abs(r.lateral - this.pLateral) < 2.3 &&
        r.attackType === 'none' &&
        r.attackCooldown <= 0
      ) {
        if (Math.random() < r.aggression * dt * 2.0) {
          r.attackSide = this.pLateral >= r.lateral ? 1 : -1;
          r.attackType = Math.random() > 0.35 ? 'punch' : 'kick';
          r.attackDuration = 0.34;
          r.attackTimer = 0.34;
          r.attackHitDone = false;
        }
      }
    }
  }

  private updateTraffic(dt: number) {
    if (!this.track) return;
    for (const car of this.traffic) {
      car.s += car.speed * dt;
      if (car.s > this.track.finishS - 80) {
        car.s = 140;
        car.whooshed = false;
        car.nearMissed = false;
      } else if (car.s < 90) {
        car.s = this.track.finishS - 110;
        car.whooshed = false;
        car.nearMissed = false;
      }
      for (const w of car.wheels) w.rotation.x -= (car.speed / 0.38) * dt;

      // High-speed Near Miss detection (Subway Surfers / Burnout thrill!)
      if (
        !this.pCrashed &&
        !car.nearMissed &&
        this.pSpeed > 38 &&
        car.s < this.pS &&
        this.pS - car.s < 9 &&
        Math.abs(car.lateral - this.pLateral) > 1.55 &&
        Math.abs(car.lateral - this.pLateral) < 3.4
      ) {
        car.nearMissed = true;
        this.pNearMisses++;
        this.addBoost(car.oncoming ? 0.3 : 0.22);
        this.addArcadePoints(car.oncoming ? 300 : 220, 'NEAR MISS!', true);
        this.callbacks.onCallout(`NEAR MISS! x${this.pCombo}`, 'gold');
      }

      // Doppler-shifted audio whoosh when blasting past oncoming headlights!
      if (car.oncoming && !car.whooshed && car.s < this.pS && this.pS - car.s < 14 && Math.abs(car.lateral - this.pLateral) < 8) {
        car.whooshed = true;
        const pan = THREE.MathUtils.clamp((car.lateral - this.pLateral) / 5, -1, 1);
        this.audio.playDopplerWhoosh(pan);
      }
    }
  }

  private updatePolice(dt: number) {
    for (const cop of this.police) {
      if (cop.attackCooldown > 0) cop.attackCooldown = Math.max(0, cop.attackCooldown - dt);

      if (cop.crashed) {
        cop.speed = Math.max(0, cop.speed - dt * 36);
        cop.s += cop.speed * dt;
        cop.crashTimer -= dt;
        if (cop.crashTimer <= 0 && cop.speed < 2) {
          cop.crashed = false;
          cop.sirenActive = false;
          cop.stamina = cop.maxStamina;
          cop.speed = 24;
        }
        continue;
      }

      if (cop.attackTimer > 0) {
        cop.attackTimer = Math.max(0, cop.attackTimer - dt);
        if (cop.attackTimer === 0) cop.attackCooldown = 1.1;
      }

      const dist = cop.s - this.pS;
      if (!cop.sirenActive) {
        if (Math.abs(dist) < 110 && this.pSpeed > this.pMaxSpeed * 0.45) {
          cop.sirenActive = true;
        } else {
          cop.s += cop.speed * dt;
          continue;
        }
      }

      if (Math.abs(dist) > 290) {
        cop.sirenActive = false;
        continue;
      }

      let targetSpeed = this.pSpeed;
      if (this.pCrashed) {
        targetSpeed = dist < -6 ? 34 : dist > 6 ? 0 : 8;
      } else if (dist < -4) {
        targetSpeed = Math.min(cop.maxSpeed, this.pSpeed + 14);
      } else if (dist > 6) {
        targetSpeed = Math.max(18, this.pSpeed - 10);
      }

      const accel = dt * 26;
      if (cop.speed < targetSpeed) cop.speed = Math.min(targetSpeed, cop.speed + accel);
      else cop.speed = Math.max(targetSpeed, cop.speed - accel);
      cop.s += cop.speed * dt;

      const desiredLat = this.pCrashed
        ? this.pLateral
        : THREE.MathUtils.clamp(this.pLateral + (cop.lateral < this.pLateral ? -1.55 : 1.55), -PLAYABLE_HALF_WIDTH + 1, PLAYABLE_HALF_WIDTH - 1);
      const dLat = desiredLat - cop.lateral;
      if (Math.abs(dLat) > 0.12) {
        const dir = Math.sign(dLat);
        cop.lateral += dir * Math.min(Math.abs(dLat), dt * 8.2);
        cop.lean = THREE.MathUtils.lerp(cop.lean, dir * 0.8, dt * 9);
      } else {
        cop.lean *= 0.85;
      }

      if (
        !this.pCrashed &&
        Math.abs(dist) < 3.8 &&
        Math.abs(cop.lateral - this.pLateral) < 2.5 &&
        cop.attackTimer <= 0 &&
        cop.attackCooldown <= 0
      ) {
        if (Math.random() < dt * 1.9) {
          cop.attackSide = this.pLateral >= cop.lateral ? 1 : -1;
          cop.attackTimer = cop.attackDuration;
          cop.attackHitDone = false;
        }
      }
    }
  }

  private findNearestCombatSide(): -1 | 1 | 0 {
    let best = 14;
    let side: -1 | 1 | 0 = 0;
    for (const r of this.rivals) {
      if (r.crashed) continue;
      const ds = Math.abs(r.s - this.pS);
      const dl = r.lateral - this.pLateral;
      if (ds < best && Math.abs(dl) < 4.0) {
        best = ds;
        side = dl >= 0 ? 1 : -1;
      }
    }
    for (const c of this.police) {
      if (c.crashed) continue;
      const ds = Math.abs(c.s - this.pS);
      const dl = c.lateral - this.pLateral;
      if (ds < best && Math.abs(dl) < 4.0) {
        best = ds;
        side = dl >= 0 ? 1 : -1;
      }
    }
    return side;
  }

  private triggerPlayerCrash(bikeDmg: number, stamDmg: number, dir: number, callout: string) {
    if (this.pCrashed) return;
    // Star Frenzy or Aegis Shield deflects the crash & preserves your combo chain!
    if (this.pStarTimer > 0 || this.pShieldActive) {
      const wasStar = this.pStarTimer > 0;
      if (!wasStar) this.pShieldActive = false;
      this.pInvulnTimer = 1.3;
      this.pLateral = THREE.MathUtils.clamp(
        this.pLateral + dir * 2.2,
        -PLAYABLE_HALF_WIDTH + 0.8,
        PLAYABLE_HALF_WIDTH - 0.8
      );
      this.cameraShake = 0.36;
      this.pKoFlash = 0.65;
      this.audio.playHit(true, 0);
      if (this.playerRig) this.particles.emitSparks(this.playerRig.root.position, 24);
      this.callbacks.onCallout(wasStar ? '⭐ STAR DEFLECT!' : '🛡️ SHIELD SAVED!', 'green');
      return;
    }

    this.pCrashed = true;
    this.pCrashes++;
    this.pCombo = 1;
    this.pComboTimer = 0;
    this.pComboLabel = '';
    this.pCrashTimer = CRASH_DURATION;
    this.pCrashSlideDir = dir;
    this.pHeight = 0;
    this.pVy = 0;
    this.pAirborne = false;
    this.pNitroTimer = 0;
    this.pBikeHealth = Math.max(0, this.pBikeHealth - bikeDmg);
    this.pStamina = Math.max(0, this.pStamina - stamDmg);
    this.cameraShake = 0.72;
    this.audio.playCrash();
    this.input.rumble(1.0, 320);
    if (this.playerRig) this.particles.emitSparks(this.playerRig.root.position, 28);
    this.callbacks.onCallout(callout, 'red');
  }

  private resolveCombatAndCollisions(dt: number) {
    const playerReach = this.pWeapon === 'chain' ? 2.85 : this.pWeapon === 'club' ? 2.6 : 2.25;
    const playerDmg =
      this.pAttackType === 'kick' ? 18 : this.pWeapon === 'chain' ? 42 : this.pWeapon === 'club' ? 32 : 22;

    // 1. Rivals
    for (const r of this.rivals) {
      if (r.crashed) continue;

      // Check rival slamming into traffic cars!
      let hitCar = false;
      for (const car of this.traffic) {
        if (Math.abs(r.s - car.s) < 3.6 && Math.abs(r.lateral - car.lateral) < 1.85) {
          r.crashed = true;
          r.crashTimer = 2.8;
          hitCar = true;
          this.particles.emitSparks(r.rig.root.position, 20);
          if (Math.abs(r.s - this.pS) < 48) {
            this.callbacks.onCallout(`${r.name} CRASHED!`, 'gold');
          }
          break;
        }
      }
      if (hitCar) continue;

      const ds = Math.abs(r.s - this.pS);
      const dl = r.lateral - this.pLateral;
      const absDl = Math.abs(dl);

      if (ds < 16 && absDl < 4.5) {
        this.activeTarget = { name: r.name, stamina: r.stamina, maxStamina: r.maxStamina, isPolice: false };
        this.targetTimer = 2.5;
      }

      if (ds > 3.6 || this.pCrashed || this.pAirborne) continue;

      // Player hits Rival!
      if (this.pAttackType !== 'none' && !this.pAttackHitDone) {
        if (dl * this.pAttackSide >= -0.35 && absDl < playerReach) {
          this.pAttackHitDone = true;
          const pushDir = dl >= 0 ? 1 : -1;
          const push = this.pAttackType === 'kick' ? 3.2 : 1.5;
          const stole = r.weapon !== 'none' && (r.attackType !== 'none' || r.stamina - playerDmg <= 0);

          r.stamina = Math.max(0, r.stamina - playerDmg);
          r.lateral = THREE.MathUtils.clamp(r.lateral + pushDir * push, -PLAYABLE_HALF_WIDTH - 0.8, PLAYABLE_HALF_WIDTH + 0.8);

          const midPt = this.playerRig!.root.position.clone().lerp(r.rig.root.position, 0.5);
          midPt.y += 1.0;
          this.particles.emitSparks(midPt, 24);
          this.cameraShake = Math.max(this.cameraShake, 0.34);
          this.hitStopTimer = this.pWeapon !== 'none' || this.pAttackType === 'kick' ? 0.042 : 0.025;
          this.input.rumble(0.65, 130);

          if (stole && r.weapon !== 'none') {
            this.pWeapon = r.weapon;
            r.weapon = 'none';
            this.addArcadePoints(500, `STOLE ${this.pWeapon.toUpperCase()}!`, true);
            this.audio.playWeaponSteal();
            this.callbacks.onCallout(`STOLE ${this.pWeapon.toUpperCase()}!`, 'gold');
          } else {
            this.audio.playHit(this.pWeapon !== 'none' || this.pAttackType === 'kick', pushDir * 0.5);
          }

          if (r.stamina <= 0) {
            r.crashed = true;
            r.crashTimer = 3.0;
            this.pKnockdowns++;
            this.pKoFlash = 1.0;
            this.slowMoTimer = 0.45;
            this.addBoost(0.5);
            this.addArcadePoints(900, `${r.name} KO!`, true);
            this.callbacks.onCallout(`${r.name} WIPED OUT!`, 'green');
          } else if (!stole) {
            const word =
              this.pAttackType === 'kick'
                ? 'KICK!'
                : this.pWeapon === 'chain'
                  ? 'WHACK!'
                  : this.pWeapon === 'club'
                    ? 'SMACK!'
                    : 'POW!';
            this.addBoost(0.12);
            this.addArcadePoints(240, word, true);
            this.callbacks.onCallout(word, 'gold');
          }
          continue;
        }
      }

      // Rival hits Player!
      if (r.attackType !== 'none' && !r.attackHitDone && absDl < 2.25 && this.pInvulnTimer <= 0) {
        r.attackHitDone = true;
        const pushDir = this.pLateral >= r.lateral ? 1 : -1;
        const dmg = r.weapon === 'chain' ? 22 : r.weapon === 'club' ? 18 : 13;
        this.pStamina = Math.max(0, this.pStamina - dmg);
        this.pLateral += pushDir * 1.4;
        this.cameraShake = Math.max(this.cameraShake, 0.42);
        this.pHitFlash = 0.9;
        this.audio.playHit(r.weapon !== 'none', -pushDir * 0.5);
        this.input.rumble(0.75, 160);
        if (this.playerRig) this.particles.emitSparks(this.playerRig.root.position.clone().add(new THREE.Vector3(0, 1, 0)), 18);

        if (this.pStamina <= 0) {
          this.triggerPlayerCrash(18, 0, pushDir, `KO'D BY ${r.name}!`);
        } else {
          this.callbacks.onCallout('OUCH!', 'red');
        }
        continue;
      }

      // Bike-to-bike rub
      if (absDl < 1.15) {
        const dir = this.pLateral >= r.lateral ? 1 : -1;
        this.pLateral += dir * dt * 7;
        r.lateral -= dir * dt * 7;
        this.pSpeed *= 0.992;
        this.particles.emitSparks(this.playerRig!.root.position, 4);
      }
    }

    // 2. Police Interceptors
    for (const cop of this.police) {
      if (cop.crashed) continue;
      const ds = Math.abs(cop.s - this.pS);
      const dl = cop.lateral - this.pLateral;
      const absDl = Math.abs(dl);

      if (cop.sirenActive && ds < 22) {
        this.activeTarget = { name: cop.name, stamina: cop.stamina, maxStamina: cop.maxStamina, isPolice: true };
        this.targetTimer = 2.5;
      }

      // BUSTED check if player crashed with pursuing cop right nearby!
      if (
        this.pCrashed &&
        this.pCrashTimer < CRASH_DURATION - ARREST_GRACE &&
        cop.sirenActive &&
        ds < 16 &&
        this.mode === 'RACING'
      ) {
        this.concludeRace('BUSTED');
        this.audio.playBusted();
        this.callbacks.onCallout('BUSTED!!', 'red');
        return;
      }

      if (ds > 3.8 || this.pCrashed || this.pAirborne) continue;

      if (this.pAttackType !== 'none' && !this.pAttackHitDone && dl * this.pAttackSide >= -0.35 && absDl < playerReach) {
        this.pAttackHitDone = true;
        const pushDir = dl >= 0 ? 1 : -1;
        cop.stamina = Math.max(0, cop.stamina - playerDmg);
        cop.lateral += pushDir * 2.1;
        this.audio.playHit(true, pushDir * 0.5);
        this.hitStopTimer = 0.04;
        this.cameraShake = 0.35;
        this.particles.emitSparks(cop.rig.root.position.clone().add(new THREE.Vector3(0, 1, 0)), 22);
        if (cop.stamina <= 0) {
          cop.crashed = true;
          cop.crashTimer = 4.2;
          cop.sirenActive = false;
          this.pKnockdowns++;
          this.pCopKnockdowns++;
          this.slowMoTimer = 0.45;
          this.addBoost(0.5);
          this.pKoFlash = 1.0;
          this.addArcadePoints(1200, `OFFICER ${cop.name} DOWN!`, true);
          this.callbacks.onCallout(`OFFICER ${cop.name} DOWN!`, 'green');
        } else {
          this.addArcadePoints(260, 'SMACK!', true);
          this.callbacks.onCallout('SMACK!', 'gold');
        }
        continue;
      }

      if (cop.attackTimer > 0 && !cop.attackHitDone && absDl < 2.35 && this.pInvulnTimer <= 0) {
        cop.attackHitDone = true;
        const pushDir = this.pLateral >= cop.lateral ? 1 : -1;
        this.pStamina = Math.max(0, this.pStamina - 20);
        this.pLateral += pushDir * 1.6;
        this.pHitFlash = 1.0;
        this.audio.playHit(true, -pushDir * 0.5);
        this.cameraShake = 0.45;
        if (this.pStamina <= 0) {
          this.triggerPlayerCrash(20, 0, pushDir, 'CLUBBED BY COP!');
        } else {
          this.callbacks.onCallout('BATON HIT!', 'red');
        }
      }
    }

    // 3. Traffic Car Collisions
    if (!this.pCrashed && this.pInvulnTimer <= 0 && this.pHeight < 1.9) {
      for (const car of this.traffic) {
        if (Math.abs(car.s - this.pS) < 3.4 && Math.abs(car.lateral - this.pLateral) < 1.65) {
          this.pHitFlash = 1.0;
          this.triggerPlayerCrash(
            car.oncoming ? 28 : 18,
            car.oncoming ? 26 : 16,
            this.pLateral >= car.lateral ? 1 : -1,
            car.oncoming ? 'HEAD-ON CRASH!' : 'SMASHED TRAFFIC!'
          );
          return;
        }
      }
    }
  }

  private concludeRace(outcome: 'FINISHED' | 'BUSTED' | 'WRECKED') {
    const stage = STAGES[this.selectedStageIndex];
    const rank = this.computeRank();
    this.lastPayout = this.career.applyRaceOutcome(
      outcome,
      stage.id,
      stage.firstPlacePrize,
      rank,
      this.raceTime,
      this.pKnockdowns,
      {
        runScore: Math.round(this.pScore),
        coinsCollected: this.pCoins,
        nearMisses: this.pNearMisses,
        maxCombo: this.pMaxCombo,
        bigAirCount: this.pBigAirCount,
        crashes: this.pCrashes,
        copKnockdowns: this.pCopKnockdowns,
        didWheelie: this.pDidWheelie,
        topSpeedMph: this.pTopSpeedMph
      }
    );
    this.setMode(outcome);
  }

  private syncAllMeshes(dt: number, activeRacing: boolean) {
    if (!this.track) return;

    if (this.playerRig) {
      this.placeOnSpline(this.playerRig.root, this.pS, this.pLateral, this.pHeight, false);
      const prog =
        this.pAttackType !== 'none' ? 1 - Math.max(0, this.pAttackTimer / this.pAttackDuration) : 0;
      this.playerRig.updateAnimation({
        dt,
        speedMps: this.pSpeed,
        lean: this.pLean,
        pitch: this.pPitch,
        braking: activeRacing && this.input.getBrake() > 0.1,
        nitroActive: this.pNitroTimer > 0,
        attackType: this.pAttackType,
        attackSide: this.pAttackSide,
        attackProgress: prog,
        weapon: this.pWeapon,
        crashed: this.pCrashed,
        crashTime: this.pCrashTimer,
        animTime: this.animTime
      });

      // Stream Akira/Neon glowing light ribbons from exhaust/tail anchors during Nitro, Drafting, or Midnight Wet!
      const isNight = this.track.stage.palette.isNight;
      const showRibbons =
        activeRacing &&
        !this.pCrashed &&
        (this.pNitroTimer > 0 || this.pDrafting || (isNight && this.pSpeed > 42));
      if (showRibbons) {
        this.playerRig.root.updateMatrixWorld(true);
        const lPos = new THREE.Vector3();
        const rPos = new THREE.Vector3();
        this.playerRig.leftTailAnchor.getWorldPosition(lPos);
        this.playerRig.rightTailAnchor.getWorldPosition(rPos);
        const sample = this.track.sampleAt(this.pS);
        const ribbonColor =
          this.pNitroTimer > 0 ? 0x00e5ff : this.pDrafting ? 0xffd54f : 0xff2a85;
        this.trails.updateLightRibbons(true, lPos, rPos, sample.up, ribbonColor);
      } else {
        this.trails.updateLightRibbons(false, new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0);
      }
    }

    for (const r of this.rivals) {
      this.placeOnSpline(r.rig.root, r.s, r.lateral, 0, false);
      const prog = r.attackType !== 'none' ? 1 - Math.max(0, r.attackTimer / r.attackDuration) : 0;
      r.rig.updateAnimation({
        dt,
        speedMps: r.speed,
        lean: r.lean,
        braking: false,
        nitroActive: false,
        attackType: r.attackType,
        attackSide: r.attackSide,
        attackProgress: prog,
        weapon: r.weapon,
        crashed: r.crashed,
        crashTime: r.crashTimer,
        animTime: this.animTime
      });
    }

    for (const car of this.traffic) {
      this.placeOnSpline(car.root, car.s, car.lateral, 0, car.oncoming);
    }

    for (const cop of this.police) {
      this.placeOnSpline(cop.rig.root, cop.s, cop.lateral, 0, false);
      const prog = cop.attackTimer > 0 ? 1 - Math.max(0, cop.attackTimer / cop.attackDuration) : 0;
      cop.rig.updateAnimation({
        dt,
        speedMps: cop.speed,
        lean: cop.lean,
        braking: false,
        nitroActive: false,
        attackType: cop.attackTimer > 0 ? 'punch' : 'none',
        attackSide: cop.attackSide,
        attackProgress: prog,
        weapon: 'club',
        crashed: cop.crashed,
        crashTime: cop.crashTimer,
        sirenActive: cop.sirenActive,
        animTime: this.animTime
      });
    }
  }

  private updateRaceCamera(dt: number) {
    if (!this.track) return;
    const sample = this.track.sampleAt(this.pS);
    const speedRatio = Math.min(1.15, this.pSpeed / this.pMaxSpeed);

    // Dynamic Speed FOV Warp (62° -> 80° on Nitro — heroic bike framing without shrinking too far!)
    const baseFov = this.cameraMode === 'COCKPIT' ? 74 : this.cameraMode === 'ACTION' ? 67 : 62;
    const targetFov = baseFov + speedRatio * 12 + (this.pNitroTimer > 0 ? 6 : 0);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, dt * 6);
    this.camera.updateProjectionMatrix();

    // Camera shake decay
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.8);
    const shakeX = (Math.random() - 0.5) * this.cameraShake;
    const shakeY = (Math.random() - 0.5) * this.cameraShake;

    const bikePos = sample.pos
      .clone()
      .addScaledVector(sample.right, this.pLateral)
      .addScaledVector(sample.up, this.pHeight);

    let desiredPos: THREE.Vector3;
    let desiredLook: THREE.Vector3;

    if (this.pCrashed) {
      desiredPos = bikePos
        .clone()
        .addScaledVector(sample.tangent, -10.5)
        .addScaledVector(sample.up, 4.8)
        .addScaledVector(sample.right, this.pCrashSlideDir * 2.5);
      desiredLook = bikePos.clone().addScaledVector(sample.up, 1.0);
    } else if (this.cameraMode === 'COCKPIT') {
      desiredPos = bikePos
        .clone()
        .addScaledVector(sample.tangent, 0.35)
        .addScaledVector(sample.up, 1.48);
      desiredLook = bikePos
        .clone()
        .addScaledVector(sample.tangent, 36)
        .addScaledVector(sample.up, 1.2);
    } else if (this.cameraMode === 'ACTION') {
      desiredPos = bikePos
        .clone()
        .addScaledVector(sample.tangent, -4.4)
        .addScaledVector(sample.up, 1.98)
        .addScaledVector(sample.right, -this.pLean * 0.45);
      desiredLook = bikePos
        .clone()
        .addScaledVector(sample.tangent, 22)
        .addScaledVector(sample.up, 1.25);
    } else {
      // Heroic Dynamic Chase Cam (tight, cinematic superbike framing even at 200 MPH!)
      desiredPos = bikePos
        .clone()
        .addScaledVector(sample.tangent, -5.8 - Math.min(0.6, speedRatio * 0.5))
        .addScaledVector(sample.up, 2.65 + this.pHeight * 0.12)
        .addScaledVector(sample.right, -this.pLean * 0.65);
      desiredLook = bikePos
        .clone()
        .addScaledVector(sample.tangent, 24)
        .addScaledVector(sample.up, 1.32);
    }

    const smooth = this.cameraMode === 'COCKPIT' ? 28 : 13;
    this.cameraPosSmooth.lerp(desiredPos, Math.min(1, dt * smooth));
    this.cameraLookSmooth.lerp(desiredLook, Math.min(1, dt * smooth));

    this.camera.position.copy(this.cameraPosSmooth);
    this.camera.position.x += shakeX;
    this.camera.position.y += shakeY;
    this.camera.lookAt(this.cameraLookSmooth);

    // Subtle dramatic roll into turns
    if (this.cameraMode !== 'COCKPIT') {
      this.camera.rotation.z += -this.pLean * 0.045;
    }

    // Move shadow-casting directional sun & sky dome with player
    this.updateSkyAndSun(bikePos);
  }

  private updateSkyAndSun(anchorPos: THREE.Vector3) {
    if (!this.track) return;
    const p = this.track.stage.palette;
    this.skySphere.position.copy(anchorPos);

    const elevRad = THREE.MathUtils.degToRad(p.sunElevation);
    const azimRad = THREE.MathUtils.degToRad(p.sunAzimuth);
    const sunDir = new THREE.Vector3(
      Math.sin(azimRad) * Math.cos(elevRad),
      Math.sin(elevRad),
      -Math.cos(azimRad) * Math.cos(elevRad)
    );

    this.sunOrb.position.copy(anchorPos).addScaledVector(sunDir, 760);
    this.sunLight.position.copy(anchorPos).addScaledVector(sunDir, 68);
    this.sunLight.target.position.copy(anchorPos);
  }

  private computeRank(): number {
    let rank = 1;
    for (const r of this.rivals) {
      if (r.s > this.pS) rank++;
    }
    return rank;
  }

  private gatherMirrorBlips(): MirrorBlip[] {
    const blips: MirrorBlip[] = [];
    const pushBlip = (s: number, lat: number, color: string, isPolice: boolean, isCar: boolean) => {
      const behind = this.pS - s;
      if (behind > 2.5 && behind < 78) {
        const rel = THREE.MathUtils.clamp((lat - this.pLateral) / 6.5, -1, 1);
        const closeness = 1 - behind / 78;
        if (rel <= 0.35) {
          blips.push({ side: -1, xNorm: rel, closeness, color, isPolice, isCar });
        }
        if (rel >= -0.35) {
          blips.push({ side: 1, xNorm: rel, closeness, color, isPolice, isCar });
        }
      }
    };

    for (const r of this.rivals) pushBlip(r.s, r.lateral, r.colorHex, false, false);
    for (const c of this.police) pushBlip(c.s, c.lateral, '#3b82f6', true, false);
    for (const car of this.traffic) pushBlip(car.s, car.lateral, '#cbd5e1', false, true);
    return blips;
  }

  private emitTelemetry() {
    const stage = STAGES[this.selectedStageIndex];
    const progress = THREE.MathUtils.clamp(this.pS / stage.lengthMeters, 0, 1);
    const totalMiles = stage.lengthMeters / 1609;
    const policeChasing = this.police.some((c) => c.sirenActive && !c.crashed);

    this.callbacks.onTelemetry({
      mode: this.mode,
      cameraMode: this.cameraMode,
      stage,
      speedMph: Math.round(this.pSpeed * MPS_TO_MPH),
      speedRatio: Math.min(1, this.pSpeed / this.pMaxSpeed),
      gear: this.pGear,
      rpm: this.pRpm,
      stamina: this.pStamina,
      maxStamina: 100,
      bikeHealth: this.pBikeHealth,
      maxBikeHealth: this.pMaxBikeHealth,
      nitroCharges: this.pNitroCharges,
      maxNitroCharges: this.pMaxNitroCharges,
      nitroActive: this.pNitroTimer > 0,
      boostPct: this.pBoost,
      wheelieActive: this.pPitch > 0.12 && !this.pAirborne,
      shieldActive: this.pShieldActive,
      starFrenzyActive: this.pStarTimer > 0,
      starFrenzyPct: Math.min(1, this.pStarTimer / 4.5),
      score: Math.round(this.pScore),
      combo: this.pCombo,
      comboTimerPct: Math.min(1, this.pComboTimer / 4.0),
      comboLabel: this.pComboLabel,
      coinsCollected: this.pCoins,
      nearMisses: this.pNearMisses,
      hitFlash: this.pHitFlash,
      koFlash: this.pKoFlash,
      weapon: this.pWeapon,
      rank: this.computeRank(),
      totalRacers: this.rivals.length + 1,
      raceTime: this.raceTime,
      progress,
      remainingMiles: Math.max(0, totalMiles * (1 - progress)),
      countdown: Math.max(0, Math.ceil(this.countdownTimer)),
      policeChasing,
      drafting: this.pDrafting,
      muted: this.audio.muted,
      gamepadConnected: this.input.gamepadConnected,
      topSpeedMph: this.pTopSpeedMph,
      knockdowns: this.pKnockdowns,
      activeTarget: this.activeTarget,
      mirrorBlips: this.gatherMirrorBlips(),
      payout: this.lastPayout
    });
  }

  /** Lowers the render resolution on touch devices that can't hold about 50 frames per second. */
  private adaptResolution(frameMs: number) {
    if (!isTouchDevice || this.mode !== 'RACING' || frameMs > 250) return;
    this.sampledFrames++;
    if (frameMs > 20) this.slowFrames++;
    if (this.sampledFrames < 90) return;
    const tooSlow = this.slowFrames > 36;
    this.sampledFrames = 0;
    this.slowFrames = 0;
    if (!tooSlow) return;
    if (this.pixelRatio > 0.9) {
      this.pixelRatio = Math.max(0.85, this.pixelRatio - 0.25);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.composer.setPixelRatio(this.pixelRatio);
    } else {
      this.bloomPass.enabled = false;
    }
  }

  private loop(now: number) {
    if (!this.lastTime) this.lastTime = now;
    const frameMs = now - this.lastTime;
    const dt = Math.min(0.05, frameMs / 1000);
    this.lastTime = now;
    this.adaptResolution(frameMs);

    this.update(dt);
    this.composer.render();

    requestAnimationFrame(this.loop);
  }
}
