import { BIKES, RIVALS, type BikeSpec, type Place } from '../config';
import { clamp, Course, EDGE_WIDTH, random, shoreHeight } from './course';

export interface Controls {
  /** -1 (left) to 1 (right). */
  steer: number;
  brake: number;
  surge: boolean;
  /** True for the single step in which the button was pressed. */
  shove: boolean;
}

export type RiderState = 'ride' | 'down' | 'washed' | 'done';

export interface Rider {
  index: number;
  name: string;
  bike: BikeSpec;
  d: number;
  x: number;
  y: number;
  vy: number;
  v: number;
  vx: number;
  /** Sideways speed from being shoved. */
  push: number;
  steer: number;
  state: RiderState;
  /** Seconds in the current state. */
  t: number;
  safe: number;
  surge: number;
  surging: boolean;
  /** Which side the rider is reaching towards, or 0. */
  reach: number;
  reachT: number;
  /** Seconds until a rival's shove lands. */
  windup: number;
  cooldown: number;
  shovedByPlayer: number;
  onEdge: boolean;
  wet: boolean;
  finish: number;
  lane: number;
  laneT: number;
}

export type RaceEvent =
  | { type: 'count'; n: number }
  | { type: 'go' | 'miss' | 'surge' | 'jump' | 'land' | 'shell' | 'close' | 'finish' | 'washed' | 'warn' | 'tide' }
  | { type: 'shove'; by: Rider; on: Rider }
  | { type: 'knock' | 'crash' | 'splash' | 'swallowed'; on: Rider };

const GRAVITY = 24;
const REACH_D = 3.6;
const REACH_X = 3.5;
const ACCEL = 13;

/** The whole race with no graphics, so it can also be run at speed for balancing. */
export class Race {
  readonly course: Course;
  readonly riders: Rider[] = [];
  readonly player: Rider;
  readonly events: RaceEvent[] = [];
  /** Negative while counting down. */
  time = -3;
  tide = -62;
  tideSpeed = 0;
  /** Metres the water has crept up the sand on each side. */
  squeeze = 0;
  shoves = 0;
  knocks = 0;
  closeCalls = 0;
  shells = 0;
  over = false;
  private readonly rnd: () => number;
  private attackT = 6;
  private warned = false;

  constructor(readonly place: Place, bike: BikeSpec, seed = 1) {
    this.course = new Course(place);
    this.rnd = random(seed * 48271 + 17);
    // The fastest rivals start at the front, and the player starts last.
    const grid = [...RIVALS].reverse();
    grid.forEach((r, i) => this.riders.push(this.makeRider(i, r.name, BIKES[r.bike], 30 - i * 3.6, i % 2 ? 2.4 : -2.4)));
    this.player = this.makeRider(grid.length, 'You', bike, 2, 0);
    this.riders.push(this.player);
  }

  private makeRider(index: number, name: string, bike: BikeSpec, d: number, x: number): Rider {
    return {
      index, name, bike, d, x, y: 0, vy: 0, v: 0, vx: 0, push: 0, steer: 0, state: 'ride', t: 0, safe: 0,
      surge: 0.45, surging: false, reach: 0, reachT: 0, windup: 0, cooldown: 0, shovedByPlayer: 0,
      onEdge: false, wet: false, finish: 0, lane: x, laneT: 1
    };
  }

  get rank() {
    return 1 + this.riders.filter((r) => r !== this.player && this.isAhead(r, this.player)).length;
  }

  private isAhead(a: Rider, b: Rider) {
    if (a.state === 'washed') return false;
    if (a.finish && b.finish) return a.finish < b.finish;
    if (a.finish || b.finish) return !!a.finish;
    return a.d > b.d;
  }

  /** Seconds until the wave would reach the player if they stopped gaining on it. */
  get tideSeconds() {
    return Math.max(0, this.player.d - this.tide) / Math.max(this.tideSpeed, 20);
  }

  half(d: number) {
    return this.course.half(d) - this.squeeze;
  }

  step(dt: number, input: Controls) {
    const before = this.time;
    this.time += dt;
    if (this.time < 0) {
      const n = Math.ceil(-this.time);
      if (before === -3 || Math.ceil(-before) !== n) this.events.push({ type: 'count', n });
      return;
    }
    if (before < 0) this.events.push({ type: 'go' });

    this.drive(this.player, input, dt);
    for (const r of this.riders) if (r !== this.player) this.drive(r, this.think(r, dt), dt);
    this.bump();
    this.moveTide(dt);
  }

  private topSpeed(r: Rider) {
    if (r === this.player) return 28.6 + r.bike.speed * 0.026;
    const base = RIVALS[RIVALS.length - 1 - r.index].pace + this.place.pace;
    const lead = r.d - this.player.d;
    return base * (1 - clamp(lead * 0.0016, -0.17, 0.07));
  }

  private drive(r: Rider, input: Controls, dt: number) {
    r.t += dt;
    r.safe = Math.max(0, r.safe - dt);
    r.cooldown = Math.max(0, r.cooldown - dt);
    r.shovedByPlayer = Math.max(0, r.shovedByPlayer - dt);
    r.reachT = Math.max(0, r.reachT - dt);
    if (!r.reachT && !r.windup) r.reach = 0;
    if (r.state === 'washed') return;

    if (r.state === 'down') {
      r.v = Math.max(0, r.v - 30 * dt);
      r.d += r.v * dt;
      r.y = 0;
      if (r.t > (r === this.player ? 1.25 : 1.6)) {
        r.state = 'ride';
        r.t = 0;
        r.v = 17;
        r.vx = r.push = 0;
        r.x = this.clearLane(r.d, clamp(r.x, -3, 3));
        r.lane = r.x;
        r.safe = 2;
      }
      return;
    }

    const w = this.half(r.d);
    const past = Math.abs(r.x) - w;
    const air = r.y > 0.05 || r.vy > 0;
    const wet = !air && past > 0.15;
    if (wet && !r.wet) this.events.push({ type: 'splash', on: r });
    r.wet = wet;
    r.onEdge = !air && past > -EDGE_WIDTH && !wet;

    let top = this.topSpeed(r);
    if (r.onEdge) {
      top *= 1.06;
      r.surge = Math.min(1, r.surge + 0.13 * dt);
    }
    const wasSurging = r.surging;
    r.surging = input.surge && r.surge > 0 && (wasSurging || r.surge > 0.12) && !wet && r.state === 'ride';
    if (r.surging) {
      top *= 1.32;
      r.surge = Math.max(0, r.surge - 0.36 * dt);
      if (!wasSurging && r === this.player) this.events.push({ type: 'surge' });
    }
    if (wet) top *= 0.62;
    if (r.state === 'done') top *= 0.75;
    top *= 1 - 0.65 * input.brake;
    const rate = r.v < top ? ACCEL * (r.surging ? 2.2 : 1) * (1 - 0.45 * clamp(r.v / top, 0, 1)) : wet || input.brake ? 24 : 9;
    r.v += clamp(top - r.v, -rate * dt, rate * dt);

    const grip = (air ? 0.35 : 1) * clamp(r.v / 16, 0, 1);
    const sideways = (6.3 + r.bike.agility * 0.044) * grip;
    r.steer += (input.steer - r.steer) * (1 - Math.exp(-14 * dt));
    r.vx += (r.steer * sideways - r.vx) * (1 - Math.exp(-(5 + r.bike.agility * 0.035) * dt));
    r.push *= Math.exp(-2.4 * dt);
    const slope = this.course.slope(r.d);
    const drift = air ? 0 : -this.course.curve(r.d) * r.v * r.v * 0.42;
    r.x += (r.vx + r.push + drift) * dt;
    r.x = clamp(r.x, -w - 5, w + 5);
    const fromD = r.d;
    r.d += (r.v / Math.sqrt(1 + slope * slope)) * dt;

    if (air) {
      r.vy -= GRAVITY * dt;
      r.y += r.vy * dt;
      if (r.y <= 0) {
        r.y = r.vy = 0;
        if (r === this.player) this.events.push({ type: 'land' });
      }
    }

    if (r !== this.player && Math.abs(r.push) > 1.5 && Math.abs(r.x) - this.half(r.d) > 1.1) this.knock(r);
    this.touchItems(r, fromD);
    if (r.state === 'ride' && input.shove) this.shove(r);

    if (r.d >= this.course.length && !r.finish) {
      r.finish = this.time;
      r.state = 'done';
      r.t = 0;
      if (r === this.player) this.events.push({ type: 'finish' });
    }
    if (r === this.player && r.state === 'done' && r.t > 2.6) this.over = true;
  }

  private touchItems(r: Rider, fromD: number) {
    const isPlayer = r === this.player;
    for (const it of this.course.items) {
      if (it.d < fromD - 4) continue;
      if (it.d > r.d + 4) break;
      const dx = Math.abs(r.x - it.x);
      const crossed = fromD < it.d && r.d >= it.d;
      if (it.kind === 'shell') {
        if (isPlayer && !it.taken && Math.abs(r.d - it.d) < 1.4 && dx < 1.3 && Math.abs(r.y - 0.2) < 3) {
          it.taken = true;
          this.shells++;
          r.surge = Math.min(1, r.surge + 0.025);
          this.events.push({ type: 'shell' });
        }
      } else if (it.kind === 'pool') {
        if (r.y < 0.1 && Math.hypot(r.d - it.d, r.x - it.x) < it.r) {
          if (crossed) this.events.push({ type: 'splash', on: r });
          if (!r.surging) r.v = Math.max(13, r.v - 26 * Math.max(0, (r.d - fromD) / Math.max(r.v, 1)));
        }
      } else if (it.kind === 'ramp') {
        if (crossed && dx < it.r && r.y < 0.3) {
          r.vy = 9.4;
          r.y = 0.75;
          if (isPlayer) {
            r.surge = Math.min(1, r.surge + 0.08);
            this.events.push({ type: 'jump' });
          }
        }
      } else if (crossed && r.state === 'ride') {
        const clear = it.kind === 'rock' && r.y > it.r * 0.75;
        if (!clear && dx < it.r + 0.32) {
          if (!r.safe) this.knock(r);
        } else if (isPlayer && !clear && dx < it.r + 1.25 && !r.safe) {
          this.closeCalls++;
          r.surge = Math.min(1, r.surge + 0.1);
          this.events.push({ type: 'close' });
        }
      }
    }
  }

  private knock(r: Rider) {
    if (r.state !== 'ride') return;
    r.state = 'down';
    r.t = 0;
    r.v *= 0.6;
    r.y = r.vy = 0;
    r.windup = 0;
    r.surging = false;
    if (r === this.player) {
      this.events.push({ type: 'crash', on: r });
    } else if (r.shovedByPlayer > 0) {
      this.knocks++;
      this.player.surge = Math.min(1, this.player.surge + 0.25);
      this.events.push({ type: 'knock', on: r });
    }
  }

  /** Nearest rider within arm's reach. */
  target(r: Rider): Rider | undefined {
    let best: Rider | undefined;
    let bestScore = Infinity;
    for (const o of this.riders) {
      if (o === r || o.state !== 'ride') continue;
      const dd = Math.abs(o.d - r.d);
      const dx = Math.abs(o.x - r.x);
      const score = dd + dx;
      if (dd < REACH_D && dx < REACH_X && score < bestScore) {
        best = o;
        bestScore = score;
      }
    }
    return best;
  }

  private shove(r: Rider) {
    if (r.cooldown) return;
    r.cooldown = 0.55;
    r.reachT = 0.32;
    const o = this.target(r);
    r.reach = o ? Math.sign(o.x - r.x) || 1 : Math.sign(r.steer) || 1;
    if (!o || o.safe) {
      if (r === this.player) this.events.push({ type: 'miss' });
      return;
    }
    const strength = 14.5 * (0.75 + r.bike.weight * 0.0055) * (1.25 - o.bike.weight * 0.0045);
    o.push = r.reach * strength * (o === this.player ? 0.6 : 1);
    o.v *= 0.88;
    o.windup = 0;
    r.push -= r.reach * 1.6;
    if (r === this.player) {
      this.shoves++;
      o.shovedByPlayer = 2.5;
      r.surge = Math.min(1, r.surge + 0.12);
    }
    this.events.push({ type: 'shove', by: r, on: o });
  }

  private bump() {
    for (let i = 0; i < this.riders.length; i++) {
      for (let j = i + 1; j < this.riders.length; j++) {
        const a = this.riders[i];
        const b = this.riders[j];
        if (a.state !== 'ride' || b.state !== 'ride' || a.safe || b.safe) continue;
        const dx = b.x - a.x;
        if (Math.abs(b.d - a.d) > 1.9 || Math.abs(dx) > 0.95) continue;
        const overlap = ((0.95 - Math.abs(dx)) * (Math.sign(dx) || 1)) / 2;
        a.x -= overlap;
        b.x += overlap;
      }
    }
  }

  /** An offset near `want` with no solid hazard just ahead. */
  private clearLane(d: number, want: number) {
    const limit = this.half(d) - 1.6;
    const blocked = (x: number) =>
      this.course.items.some(
        (it) => (it.kind === 'rock' || it.kind === 'tall') && it.d > d - 2 && it.d < d + 34 && Math.abs(it.x - x) < it.r + 1.15
      );
    for (let off = 0; off < limit * 2; off += 0.7) {
      for (const s of [1, -1]) {
        const x = want + off * s;
        if (Math.abs(x) <= limit && !blocked(x)) return x;
      }
    }
    return want;
  }

  private think(r: Rider, dt: number): Controls {
    const out: Controls = { steer: 0, brake: 0, surge: false, shove: false };
    if (r.state !== 'ride') return out;
    const rival = RIVALS[RIVALS.length - 1 - r.index];
    r.laneT -= dt;
    if (r.laneT <= 0) {
      r.laneT = 0.8 + this.rnd() * 1.8;
      r.lane = (this.rnd() * 2 - 1) * (this.half(r.d + 30) - 2.2);
    }
    const goal = this.clearLane(r.d, r.lane);
    out.steer = clamp((goal - r.x) * 0.45 - r.push * 0.05, -1, 1);
    // Rivals make mistakes, and slightly slower riders make more of them.
    if (r.laneT > 2.5) out.steer *= 0.5;
    out.surge = r.surge > 0.7 || (r.surging && r.surge > 0.15);

    const p = this.player;
    const close = p.state === 'ride' && Math.abs(p.d - r.d) < REACH_D && Math.abs(p.x - r.x) < REACH_X;
    if (r.windup) {
      r.windup = Math.max(0, r.windup - dt);
      if (!r.windup) {
        out.shove = close && !p.safe;
        if (!out.shove) r.reach = 0;
      }
    } else if (close && !p.safe && !r.cooldown && this.attackT <= 0 && Math.abs(r.push) < 1) {
      this.attackT = 5.5 - rival.temper * 2.5;
      r.windup = 0.7;
      r.reach = Math.sign(p.x - r.x) || 1;
      this.events.push({ type: 'warn' });
    }
    return out;
  }

  private moveTide(dt: number) {
    this.attackT -= dt;
    const p = this.player;
    const progress = clamp(p.d / this.course.length, 0, 1);
    const gap = p.d - this.tide;
    let speed = this.place.tide + 1.7 * progress;
    // The wave hurries when it is far away and hesitates just behind the player.
    if (gap > 95) speed += (gap - 95) * 0.08;
    if (gap < 26) speed -= (26 - gap) * 0.24;
    if (p.state === 'done') speed = 12;
    if (p.state !== 'washed') this.tideSpeed += (speed - this.tideSpeed) * (1 - Math.exp(-1.5 * dt));
    else this.tideSpeed *= Math.exp(-0.9 * dt);
    this.tide += this.tideSpeed * dt;

    const near = clamp(1 - (gap - 8) / 42, 0, 1);
    this.squeeze += (near * 1.5 - this.squeeze) * (1 - Math.exp(-1.2 * dt));
    if (gap < 32 && !this.warned) {
      this.warned = true;
      this.events.push({ type: 'tide' });
    }
    if (gap > 55) this.warned = false;

    for (const r of this.riders) {
      if (r.state === 'washed' || r.state === 'done' || r.d > this.tide + 1) continue;
      r.state = 'washed';
      r.t = 0;
      if (r === p) this.events.push({ type: 'washed' });
      else this.events.push({ type: 'swallowed', on: r });
    }
    if (p.state === 'washed') {
      if (p.t > 2.4) this.over = true;
    }
  }

  get seaLevel() {
    return shoreHeight(-this.squeeze);
  }

  drain(): RaceEvent[] {
    return this.events.splice(0);
  }
}

export function reward(rank: number, race: Race) {
  const place = [300, 200, 140, 100, 80, 60, 50, 40][rank - 1] ?? 40;
  return place + race.shells * 2 + race.knocks * 15 + race.closeCalls * 5;
}
