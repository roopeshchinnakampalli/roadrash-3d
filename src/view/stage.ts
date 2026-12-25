import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RIVALS, type BikeSpec, type Place } from '../config';
import { reducedMotion } from '../platform';
import { clamp, Course, smooth } from '../sim/course';
import type { Race, RaceEvent, Rider } from '../sim/race';
import { BikeModel, type Livery } from './bike';
import { Spray } from './spray';
import { World } from './world';

export type View = 'home' | 'garage' | 'race';

interface RiderView {
  model: BikeModel;
  lean: number;
  pitch: number;
}

const WHITE = new THREE.Color(0xffffff);

/** Draws whichever screen is showing. Knows nothing about rules or menus. */
export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly showroom = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 700);
  private readonly spray = new Spray();
  private readonly streaks: THREE.LineSegments;
  private readonly focus = new THREE.Vector3();
  private readonly sandTint = new THREE.Color();
  private world?: World;
  private riders: RiderView[] = [];
  private hero?: BikeModel;
  private heroKey = '';
  private camX = 0;
  private fov = 50;
  private shake = 0;
  private orbit = 0;
  private turn = 0;
  private slow = 0;
  private ratio = Math.min(window.devicePixelRatio || 1, 2);
  private width = 1;
  private height = 1;
  view: View = 'home';

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    host.append(this.renderer.domElement);
    const env = new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    for (const s of [this.scene, this.showroom]) {
      s.environment = env;
      s.environmentIntensity = 0.35;
    }

    this.showroom.background = new THREE.Color(0xa9ddd3);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-5, 9, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
    key.shadow.radius = 6;
    key.shadow.normalBias = 0.03;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: 0x0c4a4c, opacity: 0.26 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.showroom.add(key, floor, new THREE.HemisphereLight(0xf4efe6, 0xf4efe6, 1.6));

    const lines: number[] = [];
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      const r = 3.2 + (i % 5) * 0.9;
      const z = -((i * 7.3) % 30);
      lines.push(Math.cos(a) * r, Math.abs(Math.sin(a)) * r * 0.8 - 1.5, z, Math.cos(a) * r, Math.abs(Math.sin(a)) * r * 0.8 - 1.5, z - 2.6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.streaks = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, fog: false }));
    this.streaks.frustumCulled = false;
    this.scene.add(this.spray.mesh, this.streaks);
    this.resize();
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  private get portrait() {
    return this.width < this.height;
  }

  loadPlace(place: Place) {
    if (this.world?.place === place) return;
    this.setWorld(new Course(place), place);
  }

  private setWorld(course: Course, place: Place) {
    this.world?.dispose();
    this.world = new World(course, place);
    this.scene.add(this.world.group);
    this.scene.fog = new THREE.Fog(place.fog, 28, 270);
    this.sandTint.set(place.sand).lerp(WHITE, 0.55);
  }

  /** The player's own bike, shown at home and in the garage. */
  setHero(spec: BikeSpec, livery: Livery) {
    const withRider = this.view !== 'garage';
    const key = JSON.stringify([spec.id, livery, withRider]);
    if (key !== this.heroKey) {
      this.hero?.dispose();
      this.hero = new BikeModel(spec, livery, withRider);
      this.heroKey = key;
    }
    (this.view === 'garage' ? this.showroom : this.scene).add(this.hero!.root);
  }

  startRace(race: Race, livery: Livery) {
    this.clearRace();
    this.setWorld(race.course, race.place);
    this.hero?.root.removeFromParent();
    this.riders = race.riders.map((r) => {
      const rival = RIVALS[RIVALS.length - 1 - r.index];
      const model = new BikeModel(r.bike, r === race.player ? livery : rival);
      this.scene.add(model.root);
      return { model, lean: 0, pitch: 0 };
    });
    this.camX = race.player.x;
    this.orbit = Math.PI;
    this.shake = 0;
    // Compile everything before the countdown, so the first seconds are smooth.
    this.renderer.compile(this.scene, this.camera);
  }

  clearRace() {
    this.riders.forEach((r) => r.model.dispose());
    this.riders = [];
  }

  event(e: RaceEvent, race: Race) {
    const at = (r: Rider) => this.world!.at(r.d, r.x, r.y);
    if (e.type === 'shove') {
      const [x, y, z] = at(e.on);
      this.spray.burst(x, y + 1, z, -e.on.v * 0.7, 10, 3, WHITE);
      if (e.by === race.player || e.on === race.player) this.shake = Math.max(this.shake, 0.4);
    } else if (e.type === 'knock' || e.type === 'crash') {
      const [x, y, z] = at(e.on);
      this.spray.burst(x, y + 0.3, z, -e.on.v * 0.6, 46, 6, this.sandTint);
      this.shake = Math.max(this.shake, e.type === 'crash' ? 1 : 0.35);
    } else if (e.type === 'splash') {
      const [x, y, z] = at(e.on);
      this.spray.burst(x, y + 0.1, z, -e.on.v * 0.7, 24, 4, WHITE);
    } else if (e.type === 'land') {
      const [x, y, z] = at(race.player);
      this.spray.burst(x, y + 0.1, z, -race.player.v * 0.7, 16, 3, this.sandTint);
      this.shake = Math.max(this.shake, 0.3);
    }
  }

  drawHome(dt: number) {
    const w = this.world!;
    const d = 20;
    const cam = this.camera;
    const drift = reducedMotion() ? 0 : Math.sin(w.time.value * 0.35) * 0.12;
    const base = new THREE.Vector3(...w.at(d, 0));
    if (this.portrait) {
      this.hero?.root.position.set(base.x + 0.35, 0, base.z);
      cam.fov = 52;
      cam.position.set(base.x - 2.9 + drift, 1.5, base.z + 6.4);
      cam.lookAt(base.x + 0.1, 1.55, base.z);
    } else {
      this.hero?.root.position.set(base.x + 1.7 - Math.max(0, 2.1 - this.width / this.height) * 1.35, 0, base.z);
      cam.fov = 38;
      cam.position.set(base.x - 2.1 + drift, 1.15, base.z + 5.8);
      cam.lookAt(base.x - 0.55, 1.9, base.z - 5.8);
    }
    this.hero?.root.rotation.set(0, 0, 0);
    this.hero?.pose(0, 0, 0);
    this.finishFrame(dt, base, d, -400, 0);
  }

  drawGarage(dt: number) {
    this.turn += dt * (reducedMotion() ? 0 : 0.35);
    const cam = this.camera;
    if (this.hero) {
      this.hero.root.position.set(0, 0, 0);
      this.hero.root.rotation.set(0, -2.12 + this.turn, 0);
    }
    if (this.portrait) {
      cam.fov = 40;
      cam.position.set(0, 1.9, 8.6);
      cam.lookAt(0, -0.5, 0);
    } else {
      cam.fov = 28;
      cam.position.set(0, 1.75, 6.9);
      cam.lookAt(1.35, 0.72, 0);
    }
    cam.updateProjectionMatrix();
    this.renderer.render(this.showroom, cam);
  }

  spin(amount: number) {
    this.turn += amount;
  }

  drawRace(race: Race, dt: number) {
    const w = this.world!;
    const p = race.player;
    race.riders.forEach((r, i) => this.drawRider(race, r, this.riders[i], dt));

    // The camera starts by looking back at the wave, then swings round behind the rider.
    const calm = reducedMotion();
    let angle: number;
    if (race.time < 0) angle = Math.PI * (1 - smooth(-2, -0.25, race.time));
    else if (p.state === 'washed') angle = Math.PI * 0.86;
    else if (p.state === 'done') angle = Math.PI * 0.72;
    else angle = 0;
    this.orbit += (angle - this.orbit) * (race.time < 0 ? 1 : 1 - Math.exp(-(p.state === 'ride' || p.state === 'down' ? 8 : 2.4) * dt));

    const side = p.state === 'done' || p.state === 'washed' ? 1 : this.portrait ? 0.92 : 0.8;
    this.camX += (p.x * side - this.camX) * (1 - Math.exp(-7 * dt));
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const danger = clamp(1 - (p.d - race.tide - 10) / 35, 0, 1);
    const rattle = calm ? 0 : this.shake * this.shake * 0.22 + (race.time > 0 && p.state === 'ride' ? danger * 0.018 : 0);
    const heading = Math.atan(w.course.slope(p.d + 5)) * 0.8;
    const dist = (this.portrait ? 8.2 : 7.1) + (p.surging ? 0.7 : 0);
    const a = heading + this.orbit;
    const ground = w.at(p.d, this.camX, 0);
    const cam = this.camera;
    const t = w.time.value;
    cam.position.set(ground[0] - Math.sin(a) * dist + Math.sin(t * 71) * rattle, 2.95 - 1.3 * Math.sin(this.orbit / 2) + p.y * 0.55 + Math.sin(t * 83) * rattle, ground[2] + Math.cos(a) * dist);
    const ahead = 8 * Math.cos(this.orbit);
    const [lx, , lz] = w.at(p.d, this.camX * 0.96, 0);
    cam.lookAt(lx + Math.sin(heading) * ahead, (this.portrait ? 0.9 : 1.35) + p.y * 0.45 + 1.2 * Math.sin(this.orbit / 2), lz - Math.cos(heading) * ahead);
    cam.rotateZ(calm ? 0 : -p.vx * 0.0035);
    const fov = (this.portrait ? 66 : this.width / this.height < 1.6 ? 56 : 50) + (calm ? 0 : p.surging ? 13 : clamp((p.v - 20) * 0.25, 0, 3));
    this.fov += (fov - this.fov) * (1 - Math.exp(-5 * dt));
    cam.fov = this.fov;

    const streak = this.streaks.material as THREE.LineBasicMaterial;
    streak.opacity += ((p.surging && !calm ? 0.6 : 0) - streak.opacity) * (1 - Math.exp(-8 * dt));
    this.streaks.visible = streak.opacity > 0.02;
    this.streaks.position.copy(cam.position).add(new THREE.Vector3(0, 0, (t * 60) % 12));

    this.finishFrame(dt, new THREE.Vector3(...w.at(p.d, p.x)), p.d, race.tide, race.squeeze);
  }

  private drawRider(race: Race, r: Rider, v: RiderView, dt: number) {
    const w = this.world!;
    const near = Math.abs(r.d - race.player.d);
    const show = r.d > race.player.d - 30 && r.d < race.player.d + 230 && !(r.state === 'washed' && r.t > 0.5);
    v.model.setVisible(show);
    if (!show) return;
    const [x, y, z] = w.at(r.d, r.x, r.y);
    v.model.root.position.set(x, y, z);
    const slope = w.course.slope(r.d);
    const yaw = -Math.atan(slope) - clamp((r.vx + r.push * 0.5) / Math.max(r.v, 14), -0.5, 0.5) * 0.7;
    v.model.root.rotation.set(0, yaw, 0);
    if (r.state === 'down') {
      v.model.tumble(r.t, r.push < 0 ? 1 : -1);
      v.lean = 0;
      return;
    }
    const lean = clamp(-r.vx * 0.052 - r.push * 0.03 - w.course.curve(r.d) * r.v * r.v * 0.05, -0.62, 0.62);
    v.lean += (lean - v.lean) * (1 - Math.exp(-11 * dt));
    const pitch = r.y > 0.05 ? clamp(r.vy * 0.035, -0.25, 0.32) : r.surging ? 0.1 : 0;
    v.pitch += (pitch - v.pitch) * (1 - Math.exp(-9 * dt));
    v.model.setReach(r.windup > 0 && r.windup > 0.12 ? (Math.floor(r.windup * 12) % 2 ? r.reach : 0) : r.reach);
    v.model.pose(v.lean, v.pitch, r.surging ? 1 : 0);
    // Blink while protected after a fall.
    if (r.safe > 0 && r.safe < 3) v.model.setVisible(Math.floor(r.safe * 11) % 4 !== 0);

    if (near < 55 && r.y < 0.1 && r.v > 5 && dt > 0) {
      const rate = (r.wet ? 95 : r.onEdge ? 70 : 24) * (r === race.player ? 1 : 0.55) * (r.v / 28);
      let n = rate * dt;
      while (Math.random() < n--) {
        const water = r.wet || r.onEdge;
        const spread = water ? 2.2 : 1;
        this.spray.emit(x + (Math.random() - 0.5) * 0.25, 0.08, z + 0.95, (Math.random() - 0.5) * spread - slope * r.v * 0.2, 1 + Math.random() * (water ? 2.8 : 1.6), -r.v * (0.55 + Math.random() * 0.3), 0.025 + Math.random() * (water ? 0.09 : 0.055), water ? WHITE : this.sandTint);
      }
    }
  }

  private finishFrame(dt: number, focus: THREE.Vector3, d: number, tide: number, squeeze: number) {
    this.focus.copy(focus);
    this.spray.update(dt);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.world!.update(dt, this.camera, this.focus, d, tide, squeeze);
    this.renderer.render(this.scene, this.camera);
  }

  /** Screen position above a rider, or null when they are out of view. */
  labelPoint(r: Rider) {
    const v = new THREE.Vector3(...this.world!.at(r.d, r.x, r.y + 2.45)).project(this.camera);
    if (v.z > 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95) return null;
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }

  /** Lowers the resolution a little when the device can't keep up. */
  watchSpeed(frame: number) {
    if (frame > 0.1) return;
    this.slow = this.slow * 0.97 + (frame > 0.0215 ? 0.03 : 0);
    if (this.slow > 0.6 && this.ratio > 1) {
      this.ratio = Math.max(1, this.ratio - 0.25);
      this.slow = 0;
      this.resize();
    }
  }

  get stats() {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles, ratio: this.ratio };
  }
}
