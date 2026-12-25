import { RIVALS } from '../config';
import type { Race } from '../sim/race';

const $ = (id: string) => document.getElementById(id)!;
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** The few things shown during a race. */
export class Hud {
  private readonly rank = $('rank').querySelector('b')!;
  private readonly tideText = $('tide-text');
  private readonly route = $('route');
  private readonly tideLine = $('tide-line');
  private readonly crest = $('tide-crest');
  private readonly me = $('me');
  private readonly charge = $('charge') as unknown as SVGCircleElement;
  private readonly surge = $('surge');
  private readonly shove = $('shove');
  private readonly tag = $('tag');
  private readonly call = $('call');
  private readonly tip = $('tip');
  private readonly count = $('count');
  private readonly dots: SVGCircleElement[] = [];
  private shown = '';
  private tipTimer = 0;
  private countTimer = 0;

  constructor() {
    for (const r of [...RIVALS].reverse()) {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('r', '4.5');
      c.setAttribute('cy', '20');
      c.setAttribute('fill', hex(r.body));
      $('dots').append(c);
      this.dots.push(c);
    }
  }

  reset() {
    this.shown = '';
    $('race').classList.remove('washed');
    this.tip.classList.remove('show');
    this.call.classList.remove('show');
    this.count.classList.remove('show');
    clearTimeout(this.tipTimer);
    clearTimeout(this.countTimer);
  }

  washed() {
    $('race').classList.add('washed');
  }

  say(text: string) {
    this.call.textContent = text;
    this.replay(this.call);
  }

  countdown(text: string) {
    this.count.textContent = text;
    this.count.classList.toggle('word', text.length > 1);
    this.replay(this.count);
    clearTimeout(this.countTimer);
    this.countTimer = window.setTimeout(() => this.count.classList.remove('show'), 860);
  }

  showTip(text: string, seconds = 4) {
    this.tip.textContent = text;
    this.tip.classList.add('show');
    clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => this.tip.classList.remove('show'), seconds * 1000);
  }

  private replay(el: HTMLElement) {
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  update(race: Race, label: { text: string; x: number; y: number; threat: boolean } | null) {
    const p = race.player;
    const rank = race.rank;
    const seconds = Math.round(race.tideSeconds);
    const target = p.state === 'ride' ? race.target(p) : undefined;
    const side = target ? Math.sign(target.x - p.x) : 0;
    const ready = p.surge > 0.12 || p.surging;
    // Text and classes only change when they need to, which keeps phones cool.
    const key = [rank, seconds, side, ready, race.time < 0].join();
    if (key !== this.shown) {
      this.shown = key;
      if (this.rank.textContent !== String(rank)) {
        this.rank.textContent = String(rank);
        if (race.time > 0) {
          this.rank.classList.remove('bump');
          void this.rank.offsetWidth;
          this.rank.classList.add('bump');
        }
      }
      const near = seconds <= 1 && race.time > 3;
      this.route.classList.toggle('near', near);
      this.tideText.textContent = race.time < 0 ? 'Beat the tide to the lighthouse' : near ? 'The tide is right behind you' : `Tide is ${seconds} seconds behind`;
      this.shove.classList.toggle('ready', side !== 0);
      if (side) this.shove.classList.toggle('left', side < 0);
      this.surge.classList.toggle('ready', ready);
    }
    const at = (d: number) => 10 + 362 * Math.min(1, Math.max(0, d / race.course.length));
    // Riders bunch together, so gaps near the player are stretched to be readable.
    const mine = at(p.d);
    const spread = (d: number) => Math.min(372, Math.max(10, mine + Math.sign(d - p.d) * Math.min(Math.abs(d - p.d) * 0.55, Math.abs(d - p.d) * 0.172 + 14)));
    race.riders.forEach((r, i) => {
      if (r === p) return;
      this.dots[i].setAttribute('cx', spread(r.d).toFixed(1));
      this.dots[i].style.display = r.state === 'washed' ? 'none' : '';
    });
    const tide = spread(race.tide);
    this.me.setAttribute('cx', mine.toFixed(1));
    this.tideLine.setAttribute('d', `M10 20H${Math.max(10, tide - 6).toFixed(1)}`);
    this.crest.setAttribute('transform', `translate(${(tide - 6).toFixed(1)} 17)`);
    this.charge.style.strokeDasharray = `${(p.surge * 100).toFixed(1)} 100`;

    if (label) {
      if (this.tag.textContent !== label.text) this.tag.textContent = label.text;
      this.tag.classList.toggle('threat', label.threat);
      this.tag.style.transform = `translate(${label.x.toFixed(1)}px, ${label.y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    this.tag.style.opacity = label ? '1' : '0';
  }
}
