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

const KEY = 'ebbrunner.save.v1';
const fresh = (): Save => ({ shells: 0, bikes: [BIKES[0].id], bike: BIKES[0].id, paint: PAINTS[0].id, place: PLACES[0].id, sound: true, best: {}, lessons: [] });

export function loadSave(): Save {
  const s = fresh();
  try {
    Object.assign(s, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    // A private window or a damaged save starts a new game.
  }
  if (!BIKES.some((b) => b.id === s.bike)) s.bike = BIKES[0].id;
  if (!PLACES.some((p) => p.id === s.place)) s.place = PLACES[0].id;
  if (!PAINTS.some((p) => p.id === s.paint)) s.paint = PAINTS[0].id;
  return s;
}

export function storeSave(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage is unavailable, so progress lasts until the page closes.
  }
}
