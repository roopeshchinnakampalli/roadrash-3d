import { InputManager, TouchAction } from '../engine/InputManager';
import { HUDTelemetry } from '../types';

const STEER_RANGE_PX = 58;
const COACH_KEY = 'throttle-feud-coached';

/** On-screen controls: drag anywhere on the left to steer, buttons on the right. Throttle is automatic. */
export class TouchControls {
  private root = document.getElementById('touch-controls')!;
  private zone = document.getElementById('touch-steer')!;
  private stick = document.getElementById('touch-stick')!;
  private knob = document.getElementById('touch-knob')!;
  private coach = document.getElementById('touch-coach')!;
  private nitroBtn = document.getElementById('touch-nitro')!;
  private steerPointer: number | null = null;
  private originX = 0;
  private coachStep = 0;
  private coachDone = false;

  constructor(private input: InputManager) {
    input.autoThrottle = true;
    try {
      this.coachDone = localStorage.getItem(COACH_KEY) === '1';
    } catch {
      // Storage unavailable: show the tips again next time.
    }
    this.bindSteering();
    this.root.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => this.bindButton(el));
    window.addEventListener('blur', () => this.releaseAll());
    // Stops iOS text selection, magnifier and rubber-band scrolling over the controls.
    this.root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }

  private bindSteering() {
    this.zone.addEventListener('pointerdown', (e) => {
      if (this.steerPointer !== null) return;
      this.steerPointer = e.pointerId;
      this.zone.setPointerCapture(e.pointerId);
      this.originX = e.clientX;
      this.stick.style.left = `${e.clientX}px`;
      this.stick.style.top = `${e.clientY}px`;
      this.stick.classList.add('active');
      this.setSteer(0);
    });
    this.zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.steerPointer) return;
      let dx = e.clientX - this.originX;
      // The stick follows the thumb past full lock, so reversing direction responds at once.
      if (Math.abs(dx) > STEER_RANGE_PX) {
        this.originX = e.clientX - Math.sign(dx) * STEER_RANGE_PX;
        this.stick.style.left = `${this.originX}px`;
        dx = Math.sign(dx) * STEER_RANGE_PX;
      }
      this.setSteer(dx / STEER_RANGE_PX);
      if (Math.abs(dx) > STEER_RANGE_PX * 0.5) this.advanceCoach(0);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.steerPointer) this.releaseSteer();
    };
    this.zone.addEventListener('pointerup', end);
    this.zone.addEventListener('pointercancel', end);
  }

  private setSteer(raw: number) {
    this.knob.style.transform = `translate(${raw * 34}px, 0)`;
    const magnitude = Math.max(0, Math.abs(raw) - 0.06) / 0.94;
    this.input.touchSteer = Math.sign(raw) * Math.pow(magnitude, 1.25);
  }

  private releaseSteer() {
    this.steerPointer = null;
    this.setSteer(0);
    this.stick.classList.remove('active');
  }

  private releaseAll() {
    this.releaseSteer();
    this.input.touchBrake = 0;
    this.root.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'));
  }

  private bindButton(el: HTMLElement) {
    const action = el.dataset.action as TouchAction | 'brake';
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      el.classList.add('pressed');
      if (action === 'brake') {
        this.input.touchBrake = 1;
        return;
      }
      this.input.pressTouch(action);
      if (action === 'punch' || action === 'kick') this.advanceCoach(1);
      if (action === 'nitro') this.advanceCoach(2);
    });
    const up = () => {
      el.classList.remove('pressed');
      if (action === 'brake') this.input.touchBrake = 0;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  private advanceCoach(step: number) {
    if (this.coachDone || step !== this.coachStep) return;
    this.coachStep++;
    if (this.coachStep < 3) return;
    this.coachDone = true;
    try {
      localStorage.setItem(COACH_KEY, '1');
    } catch {
      // Not important enough to interrupt play.
    }
  }

  public update(t: HUDTelemetry) {
    const visible = t.mode === 'RACING' || t.mode === 'COUNTDOWN';
    if (this.root.classList.contains('hidden') === visible) {
      this.root.classList.toggle('hidden', !visible);
      if (!visible) this.releaseAll();
    }
    if (!visible) return;

    this.nitroBtn.classList.toggle('ready', t.nitroCharges > 0);
    this.nitroBtn.style.setProperty('--boost', `${Math.round(t.boostPct * 100)}%`);
    document.getElementById('touch-nitro-count')!.textContent = `${t.nitroCharges}`;
    const nearRival = Boolean(t.activeTarget);
    this.root.classList.toggle('fight', nearRival);

    const tips = [
      'Drag left or right here to steer. The throttle is automatic.',
      nearRival ? 'Rival close! Tap PUNCH or KICK.' : '',
      'Tap NITRO for a burst of speed. Near misses and hits refill it.'
    ];
    const tip = this.coachDone ? '' : tips[this.coachStep] || '';
    this.coach.textContent = tip;
    this.coach.classList.toggle('hidden', !tip);
  }
}
