import * as THREE from 'three';
import { PickupType } from '../types';
import { TrackSpline } from './TrackSpline';

export interface PickupItem {
  id: number;
  type: PickupType;
  s: number;
  lateral: number;
  collected: boolean;
  mesh: THREE.Object3D;
  baseY: number;
  phase: number;
}

/**
 * Subway Surfers x Mario Kart 3D Highway Pickups:
 * - Gold Score Coin Lines curving along risky racing lines
 * - Cyan Nitro Refill Cells (+1 Nitro charge)
 * - Emerald Aegis Shield Orbs (absorbs 1 hit/crash)
 * - Golden Frenzy Stars (4.5s 2x Score + Armor Aura)
 */
export class PickupSystem {
  public readonly group = new THREE.Group();
  private items: PickupItem[] = [];
  private disposables: Array<{ dispose: () => void }> = [];
  private time = 0;

  public spawnForTrack(track: TrackSpline) {
    this.clear();

    const coinGeo = new THREE.TorusGeometry(0.46, 0.13, 10, 20);
    const coinCoreGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.12, 16);
    coinCoreGeo.rotateX(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xffd54f,
      emissive: 0xffa000,
      emissiveIntensity: 1.55,
      metalness: 0.85,
      roughness: 0.18
    });

    const nitroGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.88, 12);
    const nitroMat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 2.2,
      metalness: 0.65,
      roughness: 0.15
    });

    const shieldGeo = new THREE.OctahedronGeometry(0.54, 0);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 2.0,
      metalness: 0.5,
      roughness: 0.15
    });

    const starGeo = new THREE.IcosahedronGeometry(0.56, 0);
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xfff176,
      emissive: 0xffab00,
      emissiveIntensity: 2.5,
      metalness: 0.8,
      roughness: 0.12
    });

    this.disposables.push(
      coinGeo,
      coinCoreGeo,
      coinMat,
      nitroGeo,
      nitroMat,
      shieldGeo,
      shieldMat,
      starGeo,
      starMat
    );

    let seed = track.stage.seed * 7919 + 13;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const lanes = [-4.2, -1.6, 1.6, 4.2];
    let nextId = 1;

    const addItem = (type: PickupType, sPos: number, lateral: number) => {
      const sample = track.sampleAt(sPos);
      const root = new THREE.Group();
      if (type === 'coin') {
        const ring = new THREE.Mesh(coinGeo, coinMat);
        const core = new THREE.Mesh(coinCoreGeo, coinMat);
        root.add(ring, core);
      } else if (type === 'nitro') {
        const cell = new THREE.Mesh(nitroGeo, nitroMat);
        cell.rotation.z = 0.25;
        root.add(cell);
      } else if (type === 'shield') {
        const orb = new THREE.Mesh(shieldGeo, shieldMat);
        root.add(orb);
      } else {
        const st = new THREE.Mesh(starGeo, starMat);
        root.add(st);
      }

      const worldPos = sample.pos
        .clone()
        .addScaledVector(sample.right, lateral)
        .addScaledVector(sample.up, 1.15);
      root.position.copy(worldPos);
      this.group.add(root);

      this.items.push({
        id: nextId++,
        type,
        s: sPos,
        lateral,
        collected: false,
        mesh: root,
        baseY: worldPos.y,
        phase: rand() * Math.PI * 2
      });
    };

    // Place Subway Surfers-style coin arcs + Mario Kart power-up nodes every ~185m
    for (let s = 140; s < track.finishS - 140; s += 175) {
      const lane = lanes[Math.floor(rand() * lanes.length)];
      const roll = rand();
      if (roll < 0.62) {
        // Sweeping line of 4 glowing gold score coins!
        const drift = (rand() - 0.5) * 1.4;
        for (let k = 0; k < 4; k++) {
          const lat = THREE.MathUtils.clamp(lane + drift * (k / 3), -5.0, 5.0);
          addItem('coin', s + k * 9.5, lat);
        }
      } else if (roll < 0.78) {
        addItem('nitro', s, lane);
      } else if (roll < 0.9) {
        addItem('shield', s, lane);
      } else {
        addItem('star', s, lane);
      }
    }
  }

  public update(dt: number, playerS: number, playerLateral: number, playerHeight: number): PickupType[] {
    this.time += dt;
    const picked: PickupType[] = [];

    for (const item of this.items) {
      if (item.collected) continue;
      // Only animate items near the player for silky 60 FPS!
      const ds = item.s - playerS;
      if (ds < -14 || ds > 220) {
        item.mesh.visible = false;
        continue;
      }
      item.mesh.visible = true;
      item.mesh.rotation.y += dt * (item.type === 'coin' ? 3.4 : 2.6);
      item.mesh.position.y = item.baseY + Math.sin(this.time * 4.2 + item.phase) * 0.22;

      if (Math.abs(ds) < 3.4 && Math.abs(item.lateral - playerLateral) < 2.25 && playerHeight < 3.2) {
        item.collected = true;
        item.mesh.visible = false;
        picked.push(item.type);
      }
    }
    return picked;
  }

  public clear() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.items = [];
  }
}
