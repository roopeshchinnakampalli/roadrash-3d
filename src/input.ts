import { clamp } from './sim/course';
import type { Controls } from './sim/race';

/** Left thumb steers, right thumb has two buttons. Keyboard works too. */
export class Input {
  private readonly keys = new Set<string>();
  private stickId: number | null = null;
  private origin = { x: 0, y: 0 };
  private stick = { x: 0, y: 0 };
  private surgeId: number | null = null;
  private shoveQueued = false;
  enabled = false;
  onPause: () => void = () => {};
  /** True once a finger has touched the screen; hints then talk about thumbs, not keys. */
  touch = window.matchMedia('(pointer: coarse)').matches;

  constructor(private readonly zone: HTMLElement, private readonly base: HTMLElement, private readonly knob: HTMLElement, private readonly shoveButton: HTMLElement, private readonly surgeButton: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (!e.repeat) this.onPause();
        return;
      }
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
      if (!e.repeat && (e.code === 'Space' || e.code === 'KeyX')) this.shoveQueued = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.release());

    zone.addEventListener('pointerdown', (e) => {
      if (this.stickId !== null) return;
      this.touch = e.pointerType !== 'mouse';
      this.stickId = e.pointerId;
      this.capture(zone, e);
      this.origin = { x: e.clientX, y: e.clientY };
      this.stick = { x: 0, y: 0 };
      this.drawStick();
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      const reach = 46;
      const dx = e.clientX - this.origin.x;
      const dy = e.clientY - this.origin.y;
      // The base trails a long drag, so turning back always responds at once.
      if (Math.abs(dx) > reach) this.origin.x = e.clientX - Math.sign(dx) * reach;
      this.stick = { x: clamp(dx / reach, -1, 1), y: clamp(dy / 60, -1, 1) };
      this.drawStick();
    });
    const lift = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = null;
      this.stick = { x: 0, y: 0 };
      this.drawStick();
    };
    zone.addEventListener('pointerup', lift);
    zone.addEventListener('pointercancel', lift);

    shoveButton.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.shoveQueued = true;
    });
    surgeButton.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.surgeId = e.pointerId;
      this.capture(surgeButton, e);
    });
    const stop = (e: PointerEvent) => {
      if (e.pointerId === this.surgeId) this.surgeId = null;
    };
    surgeButton.addEventListener('pointerup', stop);
    surgeButton.addEventListener('pointercancel', stop);
    for (const el of [zone, shoveButton, surgeButton]) el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private capture(el: HTMLElement, e: PointerEvent) {
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // The pointer has already gone.
    }
  }

  private drawStick() {
    const held = this.stickId !== null;
    this.base.classList.toggle('held', held);
    if (held) {
      const r = this.zone.getBoundingClientRect();
      this.base.style.left = `${this.origin.x - r.left}px`;
      this.base.style.top = `${this.origin.y - r.top}px`;
    } else {
      this.base.style.left = this.base.style.top = '';
    }
    this.knob.style.transform = `translate(${this.stick.x * 32}px, ${Math.max(0, this.stick.y) * 26}px)`;
  }

  release() {
    this.keys.clear();
    this.stickId = this.surgeId = null;
    this.stick = { x: 0, y: 0 };
    this.shoveQueued = false;
    this.drawStick();
  }

  read(): Controls {
    const has = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const key = (has('ArrowRight', 'KeyD') ? 1 : 0) - (has('ArrowLeft', 'KeyA') ? 1 : 0);
    const s = this.stick.x;
    // Gentle near the middle, full lock at the end of the thumb's reach.
    const curved = Math.sign(s) * Math.pow(Math.abs(s), 1.25);
    const surge = this.surgeId !== null || has('ShiftLeft', 'ShiftRight', 'KeyZ');
    this.shoveButton.classList.toggle('pressed', has('Space', 'KeyX'));
    this.surgeButton.classList.toggle('pressed', surge);
    const out = {
      steer: key || curved,
      brake: has('ArrowDown', 'KeyS') ? 1 : clamp((this.stick.y - 0.45) / 0.5, 0, 1),
      surge,
      shove: this.shoveQueued
    };
    this.shoveQueued = false;
    return out;
  }
}
