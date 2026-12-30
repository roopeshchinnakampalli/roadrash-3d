import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { BIKES, PAINTS, PLACES } from './config';

export interface Save {
  shells: number;
  bikes: string[];
  bike: string;
  paint: string;
  place: string;
  sound: boolean;
  /** Best finish and time for each place. */
  best: Record<string, { rank: number; time: number }>;
  lessons: string[];
}

const KEY = 'tidecross.save.v1';
const LEGACY_KEY = 'ebbrunner.save.v1';
const isNativeApp = Capacitor.isNativePlatform();

const fresh = (): Save => ({
  shells: 0,
  bikes: [BIKES[0].id],
  bike: BIKES[0].id,
  paint: PAINTS[0].id,
  place: PLACES[0].id,
  sound: true,
  best: {},
  lessons: []
});

function sanitize(raw: unknown): Save {
  const s = fresh();
  if (raw && typeof raw === 'object') Object.assign(s, raw);
  if (typeof s.shells !== 'number' || !Number.isFinite(s.shells) || s.shells < 0) s.shells = 0;
  if (!Array.isArray(s.bikes)) s.bikes = [BIKES[0].id];
  if (!s.bikes.includes(BIKES[0].id)) s.bikes.unshift(BIKES[0].id);
  if (!BIKES.some((b) => b.id === s.bike)) s.bike = BIKES[0].id;
  if (!PLACES.some((p) => p.id === s.place)) s.place = PLACES[0].id;
  if (!PAINTS.some((p) => p.id === s.paint)) s.paint = PAINTS[0].id;
  if (typeof s.sound !== 'boolean') s.sound = true;
  if (!s.best || typeof s.best !== 'object') s.best = {};
  if (!Array.isArray(s.lessons)) s.lessons = [];
  return s;
}

export function loadSave(): Save {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    return sanitize(raw ? JSON.parse(raw) : {});
  } catch {
    // A private window or a damaged save starts a new game.
    return fresh();
  }
}

/**
 * On iPhone and iPad, read from native iOS UserDefaults so progress survives
 * low-storage WebKit cache sweeps. If native storage has saved data, hydrate it.
 */
export function hydrateNativeSave(target: Save, onHydrated: () => void) {
  if (!isNativeApp) return;
  void (async () => {
    try {
      const current = await Preferences.get({ key: KEY });
      const raw = current.value ?? (await Preferences.get({ key: LEGACY_KEY })).value;
      if (!raw) {
        // Mirror any existing web-layer save into native UserDefaults right away.
        await Preferences.set({ key: KEY, value: JSON.stringify(target) });
        return;
      }
      const restored = sanitize(JSON.parse(raw));
      Object.assign(target, restored);
      try {
        localStorage.setItem(KEY, JSON.stringify(target));
      } catch {
        // Ignore if WebView localStorage is unavailable.
      }
      if (!current.value) {
        await Preferences.set({ key: KEY, value: JSON.stringify(target) });
      }
      onHydrated();
    } catch {
      // Fall back silently to the in-memory / localStorage save.
    }
  })();
}

export function storeSave(s: Save) {
  const payload = JSON.stringify(s);
  try {
    localStorage.setItem(KEY, payload);
  } catch {
    // Storage is unavailable, so progress lasts until the page closes.
  }
  if (isNativeApp) {
    void Preferences.set({ key: KEY, value: payload }).catch(() => {});
  }
}
