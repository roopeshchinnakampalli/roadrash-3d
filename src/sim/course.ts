import type { Place } from '../config';

export type ItemKind = 'rock' | 'tall' | 'pool' | 'ramp' | 'shell';

export interface Item {
  kind: ItemKind;
  /** Distance along the course in metres. */
  d: number;
  /** Sideways offset from the centre line in metres. */
  x: number;
  r: number;
  taken?: boolean;
}

export const EDGE_WIDTH = 2.4;
const SEA_LEVEL = -0.3;

export function random(seed: number) {
  let s = seed % 2147483647;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Sand height at `u` metres past the normal waterline (negative is up the beach). */
export function shoreHeight(u: number) {
  if (u < -EDGE_WIDTH) return 0;
  if (u < 0) return SEA_LEVEL * Math.pow((u + EDGE_WIDTH) / EDGE_WIDTH, 1.4);
  return SEA_LEVEL - Math.min(u * 0.13, 2.5);
}

/** A winding sandbar. Distance runs along -z; offsets are measured from the centre line. */
export class Course {
  readonly items: Item[] = [];
  readonly length: number;
  private readonly phase: number;

  constructor(readonly place: Place) {
    this.length = place.length;
    this.phase = place.seed * 0.7;
    this.layItems();
  }

  center(d: number) {
    const ease = smooth(40, 260, d) * (1 - smooth(this.length - 330, this.length - 40, d));
    return this.place.bend * ease * (Math.sin(d / 96 + this.phase) + 0.42 * Math.sin(d / 47 + this.phase * 2));
  }

  slope(d: number) {
    return (this.center(d + 1) - this.center(d - 1)) / 2;
  }

  curve(d: number) {
    return (this.center(d + 4) - 2 * this.center(d) + this.center(d - 4)) / 16;
  }

  half(d: number) {
    return this.place.halfWidth + 1.3 * Math.sin(d * 0.045 + this.phase) + 0.6 * Math.sin(d * 0.11);
  }

  private layItems() {
    const { place, items } = this;
    const rnd = random(place.seed * 7919);
    const main: ItemKind = place.props === 'ships' ? 'rock' : 'tall';
    let last = -1;
    for (let d = 130; d < this.length - 90; d += place.spacing * (0.8 + rnd() * 0.5)) {
      const w = this.half(d) - EDGE_WIDTH;
      let pick = Math.floor(rnd() * 6);
      if (pick === last) pick = (pick + 1) % 6;
      last = pick;
      const side = rnd() < 0.5 ? -1 : 1;
      if (pick === 0) {
        items.push({ kind: main, d, x: side * rnd() * w * 0.6, r: 0.9 + rnd() * 0.5 });
      } else if (pick === 1) {
        items.push({ kind: main, d, x: -w * 0.62, r: 0.95 }, { kind: main, d: d + 3, x: w * 0.62, r: 1.1 });
        for (let i = 0; i < 4; i++) items.push({ kind: 'shell', d: d - 4 + i * 3.5, x: 0, r: 0.7 });
      } else if (pick === 2) {
        items.push({ kind: 'pool', d, x: side * w * 0.4, r: 2.3 });
        items.push({ kind: main, d: d + 14, x: -side * w * 0.45, r: 0.9 });
      } else if (pick === 3) {
        const x = side * w * 0.35;
        items.push({ kind: 'ramp', d, x, r: 1.7 });
        for (let i = 0; i < 5; i++) items.push({ kind: 'shell', d: d + 7 + i * 3.4, x, r: 1.1 });
        items.push({ kind: 'rock', d: d + 15, x, r: 0.9 }, { kind: 'rock', d: d + 15.5, x: x - side * 3.1, r: 0.8 });
        d += 14;
      } else if (pick === 4) {
        for (let i = 0; i < 6; i++) {
          const at = d + i * 4;
          items.push({ kind: 'shell', d: at, x: side * (this.half(at) - EDGE_WIDTH * 0.55), r: 0.8 });
        }
        items.push({ kind: main, d: d + 10, x: side * w * 0.15, r: 1.1 });
      } else {
        for (let i = 0; i < 3; i++) items.push({ kind: main, d: d + i * 11, x: (i % 2 ? -1 : 1) * side * w * 0.42, r: 0.85 });
        d += 18;
      }
    }
    items.sort((a, b) => a.d - b.d);
  }
}
