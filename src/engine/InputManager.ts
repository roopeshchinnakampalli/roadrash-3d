import { hapticImpact } from '../platform';

export type TouchAction = 'punch' | 'kick' | 'nitro';

const PREVENT_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Spacebar']);

export class InputManager {
  private keys: Record<string, boolean> = {};
  private justPressed: Record<string, boolean> = {};
  private prevPadButtons: boolean[] = [];
  private firstInputListeners: Array<() => void> = [];
  public gamepadConnected: boolean = false;

  // Written by TouchControls
  public autoThrottle: boolean = false;
  public touchSteer: number = 0;
  public touchBrake: number = 0;
  private touchPressed: Set<TouchAction> = new Set();

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (PREVENT_DEFAULT.has(e.key)) e.preventDefault();
      const k = this.norm(e.key);
      if (!this.keys[k]) this.justPressed[k] = true;
      this.keys[k] = true;
      this.triggerFirstInput();
    });

    window.addEventListener('keyup', (e) => {
      this.keys[this.norm(e.key)] = false;
    });

    window.addEventListener('blur', () => {
      this.keys = {};
      this.justPressed = {};
    });

    window.addEventListener('pointerdown', () => this.triggerFirstInput());
    window.addEventListener('gamepadconnected', () => {
      this.gamepadConnected = true;
      this.triggerFirstInput();
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.gamepadConnected = false;
    });
  }

  private norm(key: string): string {
    if (key === ' ') return 'Space';
    return key.length === 1 ? key.toLowerCase() : key;
  }

  public onFirstInput(cb: () => void) {
    this.firstInputListeners.push(cb);
  }

  private triggerFirstInput() {
    if (this.firstInputListeners.length > 0) {
      const list = this.firstInputListeners.splice(0);
      for (const cb of list) cb();
    }
  }

  private getGamepad(): Gamepad | null {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (p && p.connected) {
        this.gamepadConnected = true;
        return p;
      }
    }
    return null;
  }

  private isPadButtonJustPressed(index: number): boolean {
    const pad = this.getGamepad();
    if (!pad || !pad.buttons[index]) return false;
    return pad.buttons[index].pressed && !this.prevPadButtons[index];
  }

  public pressTouch(action: TouchAction) {
    this.touchPressed.add(action);
  }

  public endFrame() {
    this.justPressed = {};
    this.touchPressed.clear();
    const pad = this.getGamepad();
    if (pad) {
      this.prevPadButtons = pad.buttons.map((b) => b.pressed);
    } else {
      this.prevPadButtons = [];
    }
  }

  public rumble(intensity: number = 0.5, durationMs: number = 140) {
    hapticImpact(intensity);
    const pad = this.getGamepad();
    const act = pad?.vibrationActuator as
      | { playEffect?: (type: string, params: Record<string, number>) => Promise<void> }
      | undefined;
    if (act?.playEffect) {
      act
        .playEffect('dual-rumble', {
          duration: durationMs,
          strongMagnitude: intensity,
          weakMagnitude: intensity * 0.65
        })
        .catch(() => {});
    }
  }

  public isKeyDown(key: string): boolean {
    return !!this.keys[this.norm(key)];
  }

  public wasJustPressed(key: string): boolean {
    return !!this.justPressed[this.norm(key)];
  }

  public getThrottle(): number {
    if (this.isKeyDown('ArrowUp') || this.isKeyDown('w')) return 1;
    const pad = this.getGamepad();
    if (pad) {
      const rt = pad.buttons[7]?.value || 0;
      const aBtn = pad.buttons[0]?.pressed ? 1 : 0;
      if (rt > 0 || aBtn > 0) return Math.max(rt, aBtn);
    }
    return this.autoThrottle && this.getBrake() < 0.05 ? 1 : 0;
  }

  public getBrake(): number {
    if (this.isKeyDown('ArrowDown')) return 1;
    if (this.touchBrake > 0) return this.touchBrake;
    const pad = this.getGamepad();
    if (pad) {
      const lt = pad.buttons[6]?.value || 0;
      return lt;
    }
    return 0;
  }

  public getSteer(): number {
    let steer = 0;
    if (this.isKeyDown('ArrowLeft')) steer -= 1;
    if (this.isKeyDown('ArrowRight')) steer += 1;
    if (steer !== 0) return steer;
    if (this.touchSteer !== 0) return this.touchSteer;

    const pad = this.getGamepad();
    if (pad) {
      const axis = pad.axes[0] || 0;
      if (Math.abs(axis) > 0.14) return Math.max(-1, Math.min(1, axis));
      if (pad.buttons[14]?.pressed) return -1;
      if (pad.buttons[15]?.pressed) return 1;
    }
    return 0;
  }

  public isPunchPressed(): boolean {
    return (
      this.touchPressed.has('punch') ||
      this.wasJustPressed('a') ||
      this.wasJustPressed('z') ||
      this.wasJustPressed('Space') ||
      this.isPadButtonJustPressed(2) // X / Square
    );
  }

  public isKickPressed(): boolean {
    return (
      this.touchPressed.has('kick') ||
      this.wasJustPressed('s') ||
      this.wasJustPressed('x') ||
      this.isPadButtonJustPressed(1) // B / Circle
    );
  }

  public isNitroPressed(): boolean {
    return (
      this.touchPressed.has('nitro') ||
      this.wasJustPressed('Shift') ||
      this.wasJustPressed('n') ||
      this.isPadButtonJustPressed(5) || // RB
      this.isPadButtonJustPressed(3) // Y / Triangle
    );
  }

  public isCameraTogglePressed(): boolean {
    return this.wasJustPressed('v') || this.wasJustPressed('c') || this.isPadButtonJustPressed(4);
  }

  public isPausePressed(): boolean {
    return this.wasJustPressed('p') || this.wasJustPressed('Escape') || this.isPadButtonJustPressed(9);
  }
}
