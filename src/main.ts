import './styles.css';
import { Audio } from './audio';
import { BIKES, PAINTS, PLACES, RIDER_COUNT } from './config';
import { Input } from './input';
import { buzz } from './platform';
import { hydrateNativeSave, loadSave, storeSave } from './save';
import { clamp } from './sim/course';
import { Race, reward, type RaceEvent } from './sim/race';
import { Hud } from './ui/hud';
import { Stage } from './view/stage';

type Screen = 'home' | 'places' | 'garage' | 'race' | 'paused' | 'finish';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const save = loadSave();
const audio = new Audio();
audio.on = save.sound;
const stage = new Stage($('stage'));
const hud = new Hud();
const input = new Input($('steer'), $('stick'), $('knob'), $('shove'), $('surge'));

let screen: Screen = 'home';
let race: Race | null = null;
let shownBike = BIKES.findIndex((b) => b.id === save.bike);
let last = performance.now();
let freeze = 0;
let coach = { shove: false, surge: false, edge: false, steer: false };

const place = () => PLACES.find((p) => p.id === save.place)!;
const paint = () => PAINTS.find((p) => p.id === save.paint)!;
const livery = () => ({ body: paint().body, trim: paint().trim, suit: 0x16323a, helmet: paint().id === 'shell' ? 0xff5a3c : 0xfff3e2 });
const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][n] ?? 'th');
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

function show(next: Screen) {
  screen = next;
  document.body.dataset.screen = next;
  input.enabled = next === 'race' || next === 'paused';
  if (next !== 'race') input.release();
  document.body.classList.toggle('light', place().lightText && next !== 'garage');
  document.body.classList.toggle('night', place().id === 'reef');
  document.querySelectorAll('[data-shells]').forEach((e) => (e.textContent = save.shells.toLocaleString('en-US')));
}

function goHome() {
  race = null;
  stage.clearRace();
  stage.view = 'home';
  stage.loadPlace(place());
  stage.setHero(BIKES.find((b) => b.id === save.bike)!, livery());
  const best = save.best[save.place];
  $('home-place').textContent = place().name;
  $('home-detail').textContent = best ? `Your best: ${ordinal(best.rank)}, ${clock(best.time)}` : `${(place().length / 1000).toFixed(1)} km to the lighthouse`;
  show('home');
}

function openPlaces() {
  const list = $('place-list');
  list.replaceChildren(
    ...PLACES.map((p) => {
      const b = document.createElement('button');
      const img = document.createElement('img');
      img.src = `./places/${p.id}.jpg`;
      img.alt = '';
      const name = document.createElement('strong');
      name.textContent = p.name;
      const line = document.createElement('span');
      const best = save.best[p.id];
      line.textContent = best ? `Your best: ${ordinal(best.rank)}, ${clock(best.time)}` : p.blurb;
      b.append(img, name, line);
      b.classList.toggle('on', p.id === save.place);
      b.addEventListener('click', () => {
        save.place = p.id;
        storeSave(save);
        goHome();
      });
      return b;
    })
  );
  show('places');
  list.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function openGarage() {
  shownBike = BIKES.findIndex((b) => b.id === save.bike);
  stage.view = 'garage';
  drawGarageText();
  show('garage');
}

function drawGarageText() {
  const b = BIKES[shownBike];
  stage.setHero(b, livery());
  $('bike-name').textContent = b.name;
  $('bike-blurb').textContent = b.blurb;
  $('bike-count').textContent = `${shownBike + 1} of ${BIKES.length}`;
  $('bike-stats').innerHTML = [['Speed', b.speed], ['Agility', b.agility], ['Weight', b.weight]].map(([n, v]) => `<dt>${n}</dt><dd><i style="width:${v}%"></i></dd>`).join('');
  const use = $<HTMLButtonElement>('bike-use');
  const owned = save.bikes.includes(b.id);
  const short = b.price - save.shells;
  use.disabled = !owned && short > 0;
  use.textContent = owned ? (save.bike === b.id ? 'Ride this bike' : 'Use this bike') : short > 0 ? `${short.toLocaleString('en-US')} more shells to go` : `Get it for ${b.price.toLocaleString('en-US')} shells`;
}

$('paints').replaceChildren(
  ...PAINTS.map((p) => {
    const b = document.createElement('button');
    b.style.background = `#${p.body.toString(16).padStart(6, '0')}`;
    b.setAttribute('aria-label', p.name);
    const mark = () => {
      b.classList.toggle('on', p.id === save.paint);
      b.setAttribute('aria-pressed', String(p.id === save.paint));
    };
    mark();
    b.addEventListener('click', () => {
      save.paint = p.id;
      storeSave(save);
      drawGarageText();
      $('paints').dispatchEvent(new Event('repaint'));
    });
    $('paints').addEventListener('repaint', mark);
    return b;
  })
);

function startRace() {
  const bike = BIKES.find((b) => b.id === save.bike)!;
  race = new Race(place(), bike, 1 + Math.floor(Math.random() * 9999));
  stage.view = 'race';
  hud.reset();
  document.body.classList.toggle('keys', !input.touch);
  coach = { steer: save.lessons.includes('steer'), shove: save.lessons.includes('shove'), surge: save.lessons.includes('surge'), edge: save.lessons.includes('edge') };
  stage.startRace(race, livery());
  freeze = 0;
  shoveWaiting = false;
  last = performance.now();
  show('race');
}

function teach(lesson: 'steer' | 'shove' | 'surge' | 'edge', thumb: string, keys: string) {
  if (coach[lesson]) return;
  coach[lesson] = true;
  save.lessons.push(lesson);
  storeSave(save);
  hud.showTip(input.touch ? thumb : keys, 5);
}

/** Explains one control at a time, at the moment it first becomes useful. */
function giveLessons(r: Race) {
  const p = r.player;
  if (r.time < 0.4 || p.state !== 'ride') return;
  teach('steer', 'Drag your left thumb to steer. Pull down to brake.', 'Steer with the left and right arrow keys. Down brakes.');
  if (r.time > 6 && r.target(p)) teach('shove', 'A rival is beside you. Tap Shove!', 'A rival is beside you. Press Space to shove!');
  else if (r.time > 13 && p.surge > 0.4) teach('surge', 'Hold Surge for a burst of speed.', 'Hold Shift for a burst of speed.');
  else if (r.time > 20) teach('edge', 'Ride the dark, wet sand at the edge to fill Surge.', 'Ride the dark, wet sand at the edge to fill Surge.');
}

function react(e: RaceEvent, r: Race) {
  stage.event(e, r);
  const me = r.player;
  switch (e.type) {
    case 'count': hud.countdown(String(e.n)); audio.play('count'); break;
    case 'go': hud.countdown('Ride!'); audio.play('go'); buzz('medium'); break;
    case 'shove':
      if (e.by === me) { audio.play('shove'); buzz('medium'); freeze = Math.max(freeze, 0.05); }
      else if (e.on === me) { audio.play('shove'); hud.say(`${e.by.name} shoved you`); buzz('heavy'); }
      break;
    case 'miss': audio.play('miss'); break;
    case 'knock': audio.play('knock'); hud.say(`${e.on.name} is down`); buzz('heavy'); freeze = Math.max(freeze, 0.12); break;
    case 'crash': audio.play('crash'); buzz('heavy'); freeze = Math.max(freeze, 0.08); break;
    case 'splash': if (e.on === me) { audio.play('splash'); buzz('light'); } break;
    case 'shell': audio.play('shell'); break;
    case 'close': audio.play('close'); hud.say('Close call'); buzz('light'); break;
    case 'surge': audio.play('surge'); buzz('medium'); break;
    case 'jump': audio.play('jump'); break;
    case 'land': audio.play('land'); buzz('light'); break;
    case 'warn': audio.play('warn'); break;
    case 'tide': buzz('medium'); break;
    case 'swallowed': hud.say(`The tide got ${e.on.name}`); break;
    case 'finish': audio.play('win'); buzz('heavy'); hud.say('Safe at the lighthouse'); break;
    case 'washed': audio.play('washed'); buzz('heavy'); hud.washed(); break;
  }
}

function endRace(r: Race) {
  const lost = r.player.state === 'washed';
  const rank = r.rank;
  const earned = lost ? Math.round(r.shells + r.knocks * 10) : reward(rank, r);
  save.shells += earned;
  const old = save.best[r.place.id];
  const record = !lost && (!old || rank < old.rank || (rank === old.rank && r.player.finish < old.time));
  if (record) save.best[r.place.id] = { rank, time: r.player.finish };
  storeSave(save);

  const title = $('finish-rank');
  title.textContent = lost ? 'Washed out' : ordinal(rank);
  title.classList.toggle('lost', lost);
  const left = Math.ceil((r.course.length - r.player.d) / 10) * 10;
  $('finish-line').textContent = lost ? `The tide caught you ${left} meters from the lighthouse` : record && old ? 'Your best finish here so far' : `You beat the tide by ${Math.max(0, r.tideSeconds).toFixed(1)} seconds`;
  const rows = [lost ? ['Distance', `${Math.round(r.player.d)} m`] : ['Time', clock(r.player.finish)], ['Rivals knocked down', r.knocks], ['Close calls', r.closeCalls], ['Shells earned', `+${earned}`]];
  $('finish-stats').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  const next = PLACES[(PLACES.indexOf(r.place) + 1) % PLACES.length];
  const forward = !lost && rank <= 3;
  $('again').textContent = forward ? 'Next place' : 'Try again';
  $('again').onclick = () => {
    if (forward) save.place = next.id;
    storeSave(save);
    startRace();
  };
  $('onward').textContent = forward ? 'Ride again' : 'Garage';
  $('onward').onclick = () => (forward ? startRace() : (goHome(), openGarage()));
  show('finish');
}

function pause() {
  if (screen === 'race' && race && race.player.state !== 'washed') {
    show('paused');
    audio.suspend(true);
  } else if (screen === 'paused') {
    audio.suspend(false);
    last = performance.now();
    show('race');
  }
}

function drawSound() {
  $('sound').querySelector('use')!.setAttribute('href', save.sound ? '#i-sound' : '#i-mute');
  $('sound').setAttribute('aria-pressed', String(save.sound));
}

document.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if ((e.target as Element).closest?.('.screen:not(#race) button, .sheet button')) audio.play('tap');
});
document.addEventListener('keydown', (e) => {
  audio.unlock();
  if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
    if (screen === 'home') $('ride').click();
    else if (screen === 'finish') $('again').click();
    else if (screen === 'paused') pause();
  }
  if (e.code.startsWith('Arrow')) input.touch = false;
  if (screen === 'garage' && e.code === 'ArrowLeft') $('bike-prev').click();
  if (screen === 'garage' && e.code === 'ArrowRight') $('bike-next').click();
  if (e.code === 'Escape' && (screen === 'garage' || screen === 'places')) goHome();
});
$('ride').addEventListener('click', (e) => {
  input.touch = (e as PointerEvent).pointerType === 'touch' || (input.touch && (e as PointerEvent).pointerType !== 'mouse');
  $('ride').blur();
  startRace();
});
$('open-garage').addEventListener('click', openGarage);
$('open-places').addEventListener('click', openPlaces);
$('sound').addEventListener('click', () => {
  save.sound = !save.sound;
  audio.setOn(save.sound);
  storeSave(save);
  drawSound();
});
document.querySelectorAll('.back').forEach((b) => b.addEventListener('click', goHome));
const swap = (by: number) => {
  shownBike = (shownBike + by + BIKES.length) % BIKES.length;
  drawGarageText();
};
$('bike-prev').addEventListener('click', () => swap(-1));
$('bike-next').addEventListener('click', () => swap(1));
$('bike-use').addEventListener('click', () => {
  const b = BIKES[shownBike];
  if (!save.bikes.includes(b.id)) {
    if (save.shells < b.price) return;
    save.shells -= b.price;
    save.bikes.push(b.id);
    audio.play('win');
  } else if (save.bike === b.id) {
    goHome();
    return;
  }
  save.bike = b.id;
  storeSave(save);
  drawGarageText();
  show('garage');
});
$('pause').addEventListener('click', () => {
  $('pause').blur();
  pause();
});
$('resume').addEventListener('click', pause);
$('restart').addEventListener('click', () => {
  audio.suspend(false);
  startRace();
});
$('quit').addEventListener('click', () => {
  audio.suspend(false);
  goHome();
});
$('leave').addEventListener('click', goHome);
input.onPause = pause;

// Drag the bike to turn it round in the garage.
let dragX: number | null = null;
$('garage').addEventListener('pointerdown', (e) => {
  if (!(e.target as Element).closest('button')) dragX = e.clientX;
});
window.addEventListener('pointermove', (e) => {
  if (dragX === null) return;
  stage.spin((e.clientX - dragX) * 0.01);
  dragX = e.clientX;
});
window.addEventListener('pointerup', () => (dragX = null));

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (screen === 'race') pause();
    else audio.suspend(true);
  } else if (screen !== 'paused') {
    audio.suspend(false);
  }
  last = performance.now();
});
window.addEventListener('focus', () => {
  if (screen !== 'paused') audio.resumeIfActive();
});
window.addEventListener('pageshow', () => {
  if (screen !== 'paused') audio.resumeIfActive();
});
window.addEventListener('resize', () => stage.resize());
document.addEventListener('gesturestart', (e) => e.preventDefault());

const STEP = 1 / 120;
let spare = 0;
let shoveWaiting = false;

function label(r: Race) {
  const p = r.player;
  if (r.time < 0.5 || p.state !== 'ride') return null;
  let best = null;
  let gap = 16;
  for (const o of r.riders) {
    if (o === p || o.state !== 'ride') continue;
    const g = o.windup ? 0 : o.d - p.d;
    if (g > -1.5 && g < gap) {
      gap = g;
      best = o;
    }
  }
  const at = best && stage.labelPoint(best);
  return at && best ? { ...at, text: best.windup ? `${best.name} is about to shove!` : best.name, threat: best.windup > 0 } : null;
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  last = now;
  const dt = clamp(real, 0, 0.05);
  if (screen === 'home') {
    stage.drawHome(dt);
    audio.frame(false, 0, 0);
  } else if (screen === 'garage') {
    stage.drawGarage(dt);
    audio.frame(false, 0, 0);
  } else if (race && (screen === 'race' || screen === 'finish')) {
    // A tiny freeze on impact makes hits feel solid.
    const run = freeze > 0 ? dt * 0.08 : dt;
    freeze = Math.max(0, freeze - dt);
    const controls = screen === 'race' ? input.read() : { steer: 0, brake: 0, surge: false, shove: false };
    if (race.player.state === 'done') controls.steer = clamp(-race.player.x * 0.3, -1, 1);
    shoveWaiting ||= controls.shove;
    spare += run;
    while (spare >= STEP) {
      // A shove tapped between steps waits here for the next one.
      race.step(STEP, { ...controls, shove: shoveWaiting });
      shoveWaiting = false;
      spare -= STEP;
    }
    if (screen === 'race') {
      for (const e of race.drain()) react(e, race);
      giveLessons(race);
    } else race.drain();
    stage.drawRace(race, run);
    const p = race.player;
    audio.frame(screen === 'race' && race.time > -3 && p.state !== 'washed', race.time < 0 ? 0.15 : p.v / 32 + (p.surging ? 0.25 : 0), race.time < 0 ? 0.4 : clamp(1 - (p.d - race.tide - 8) / 45, 0, 1));
    if (screen === 'race') {
      hud.update(race, label(race));
      stage.watchSpeed(real);
      if (race.over) endRace(race);
    }
  }
}

drawSound();
goHome();
hydrateNativeSave(save, () => {
  audio.setOn(save.sound);
  drawSound();
  $('paints').dispatchEvent(new Event('repaint'));
  if (screen === 'home') goHome();
  else if (screen === 'garage') drawGarageText();
});
requestAnimationFrame(frame);

if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { tidecross: { stage, get race() { return race; }, save } });
