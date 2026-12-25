/** Runs whole races without graphics: `npm run balance`. Skill 0 is careless, 1 is sharp. */
import { BIKES, PLACES } from '../src/config';
import { clamp } from '../src/sim/course';
import { Race } from '../src/sim/race';

function ride(place: number, skill: number, seed: number) {
  const race = new Race(PLACES[place], BIKES[0], seed);
  const p = race.player;
  let lane = 0;
  let next = 0;
  let crashes = 0;
  let minGap = 999;
  for (let i = 0; i < 60 * 200 && !race.over; i++) {
    if (race.time > next) {
      next = race.time + 0.45 - skill * 0.3;
      const look = 14 + skill * 26;
      const lim = race.half(p.d) - 1.4;
      let best = -Infinity;
      for (let x = -lim; x <= lim; x += 0.6) {
        let s = -Math.abs(x - p.x) * 0.25 - Math.abs(x) * 0.08;
        for (const it of race.course.items) {
          if (it.d < p.d || it.d > p.d + look) continue;
          const dx = Math.abs(it.x - x);
          if ((it.kind === 'rock' || it.kind === 'tall') && dx < it.r + 0.9) s -= 12;
          if (it.kind === 'shell' && !it.taken && dx < 1) s += skill;
          if (it.kind === 'pool' && dx < it.r) s -= 2;
        }
        if (s > best) { best = s; lane = x; }
      }
      lane += (Math.sin(i * 12.9898) * 0.5) * (1 - skill) * 3;
    }
    const near = race.target(p);
    race.step(1 / 60, {
      steer: clamp((lane - p.x) * 0.6, -1, 1), brake: 0,
      surge: skill > 0.2 && (p.surge > 0.6 || (p.surging && p.surge > 0.05)),
      shove: !!near && i % Math.round(90 - skill * 60) === 0
    });
    for (const e of race.drain()) if (e.type === 'crash') crashes++;
    if (race.time > 5) minGap = Math.min(minGap, p.d - race.tide);
  }
  return { rank: race.rank, washed: p.state === 'washed', at: Math.round(p.d), t: +p.finish.toFixed(1), crashes, knocks: race.knocks, shoves: race.shoves, shells: race.shells, close: race.closeCalls, minGap: Math.round(minGap) };
}

for (let place = 0; place < PLACES.length; place++) {
  for (const skill of [0, 0.5, 1]) {
    const runs = Array.from({ length: 12 }, (_, i) => ride(place, skill, i + 1));
    const avg = (f: (r: (typeof runs)[0]) => number) => (runs.reduce((a, r) => a + f(r), 0) / runs.length).toFixed(1);
    console.log(PLACES[place].name.padEnd(16), 'skill', skill, 'ranks', runs.map((r) => (r.washed ? 'X' : r.rank)).join(' '), '| time', avg((r) => r.t), 'crash', avg((r) => r.crashes), 'shove', avg((r) => r.shoves), 'knock', avg((r) => r.knocks), 'shell', avg((r) => r.shells), 'close', avg((r) => r.close), 'minGap', avg((r) => r.minGap));
  }
}
