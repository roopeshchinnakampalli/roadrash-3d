/** Everything a designer would tune: places, bikes, rivals and paint. */

export type PropSet = 'ships' | 'kelp' | 'rust' | 'pier' | 'reef';

export interface Place {
  id: string;
  name: string;
  blurb: string;
  props: PropSet;
  length: number;
  seed: number;
  /** Half the width of the sandbar in metres, before it swells and narrows. */
  halfWidth: number;
  bend: number;
  /** Metres between hazards. Lower is busier. */
  spacing: number;
  /** Starting speed of the tide in m/s. */
  tide: number;
  /** Added to every rival's pace, in m/s. */
  pace: number;
  /** Text over this sky is white when true, dark when false. */
  lightText: boolean;
  top: string;
  mid: string;
  horizon: string;
  fog: number;
  sand: number;
  sea: number;
  sun: number;
  sunFrom: [number, number, number];
}

export const PLACES: Place[] = [
  {
    id: 'flats', name: 'Shipwreck Flats', blurb: 'Wide sand and stranded ships', props: 'ships',
    length: 2100, seed: 11, halfWidth: 9, bend: 26, spacing: 46, tide: 22.6, pace: 0.9, lightText: false,
    top: '#2f8f9d', mid: '#9fd8cf', horizon: '#ffe3bd', fog: 0xffdfc0, sand: 0xf0c79a, sea: 0x2fa7a3, sun: 0xffe2b8, sunFrom: [-26, 24, -20]
  },
  {
    id: 'kelp', name: 'Kelp Woods', blurb: 'Weave between towering kelp', props: 'kelp',
    length: 2200, seed: 23, halfWidth: 8.5, bend: 34, spacing: 40, tide: 23.6, pace: 1.7, lightText: true,
    top: '#0f4a4c', mid: '#4fa08a', horizon: '#d9efc0', fog: 0xc3e4c0, sand: 0xb9b07c, sea: 0x1d7f78, sun: 0xfff0c0, sunFrom: [20, 28, -16]
  },
  {
    id: 'rust', name: 'Rust Harbor', blurb: 'A maze of old hulls at sunset', props: 'rust',
    length: 2300, seed: 37, halfWidth: 8.2, bend: 36, spacing: 37, tide: 24.2, pace: 2.2, lightText: true,
    top: '#6c3b63', mid: '#e58a78', horizon: '#ffd7a0', fog: 0xffc79c, sand: 0xd98f6c, sea: 0x7d5a86, sun: 0xffc890, sunFrom: [24, 14, -26]
  },
  {
    id: 'storm', name: 'Storm Pier', blurb: 'Race under a creaking pier', props: 'pier',
    length: 2300, seed: 51, halfWidth: 7.6, bend: 24, spacing: 34, tide: 24.8, pace: 2.7, lightText: true,
    top: '#1c2a48', mid: '#5b7898', horizon: '#d5dfe0', fog: 0xb9c9d0, sand: 0x8f9aa0, sea: 0x3b6a86, sun: 0xf0f4ff, sunFrom: [-18, 30, -10]
  },
  {
    id: 'reef', name: 'Glow Reef', blurb: 'Night ride past glowing coral', props: 'reef',
    length: 2500, seed: 68, halfWidth: 7.6, bend: 40, spacing: 32, tide: 25, pace: 2.6, lightText: true,
    top: '#0b1036', mid: '#3a3f8f', horizon: '#f2a0b4', fog: 0xa77aa8, sand: 0x6a5f94, sea: 0x2c3d8c, sun: 0xffc4d8, sunFrom: [-22, 18, -24]
  }
];

export type Frame = 'swoop' | 'scrambler' | 'long';

export interface BikeSpec {
  id: string;
  name: string;
  blurb: string;
  frame: Frame;
  /** Half thickness of the tyres. */
  tyre: number;
  extras: Array<'screen' | 'boxes' | 'guard' | 'pipes'>;
  /** 0 to 100. */
  speed: number;
  agility: number;
  weight: number;
  price: number;
}

export const BIKES: BikeSpec[] = [
  { id: 'skiff', name: 'Skiff', blurb: 'Light and quick. Great for dodging, easy to shove.', frame: 'swoop', tyre: 0.125, extras: [], speed: 50, agility: 78, weight: 35, price: 0 },
  { id: 'crab', name: 'Crab', blurb: 'Darts sideways like nothing else. A little slow.', frame: 'scrambler', tyre: 0.14, extras: ['guard'], speed: 42, agility: 98, weight: 45, price: 400 },
  { id: 'barge', name: 'Barge', blurb: 'Hits hard and hardly moves when it is hit.', frame: 'scrambler', tyre: 0.18, extras: ['boxes', 'guard'], speed: 52, agility: 48, weight: 96, price: 700 },
  { id: 'heron', name: 'Heron', blurb: 'Tall screen, smooth ride. Good at everything.', frame: 'swoop', tyre: 0.13, extras: ['screen', 'pipes'], speed: 68, agility: 70, weight: 55, price: 1100 },
  { id: 'pike', name: 'Pike', blurb: 'Long, low and very fast. Slow to change lanes.', frame: 'long', tyre: 0.13, extras: ['pipes'], speed: 92, agility: 52, weight: 60, price: 1600 },
  { id: 'gale', name: 'Gale', blurb: 'The fastest thing on the seabed.', frame: 'long', tyre: 0.15, extras: ['screen', 'pipes'], speed: 100, agility: 80, weight: 70, price: 2600 }
];

export const PAINTS = [
  { id: 'coral', name: 'Coral', body: 0xff5a3c, trim: 0xfff3e2 },
  { id: 'violet', name: 'Violet', body: 0x7a5cff, trim: 0xf0eaff },
  { id: 'sun', name: 'Sun yellow', body: 0xffc53d, trim: 0xfff3e2 },
  { id: 'shell', name: 'Shell white', body: 0xffffff, trim: 0xff5a3c },
  { id: 'deep', name: 'Deep water', body: 0x0f4a52, trim: 0xffc53d }
];

export interface Rival {
  name: string;
  body: number;
  trim: number;
  suit: number;
  helmet: number;
  bike: number;
  pace: number;
  temper: number;
}

/** Ordered from slowest to fastest. */
export const RIVALS: Rival[] = [
  { name: 'Pip', body: 0xffffff, trim: 0xff5a3c, suit: 0x3a4760, helmet: 0xff5a3c, bike: 0, pace: 27.0, temper: 0.2 },
  { name: 'Otto', body: 0x9ad06b, trim: 0xfff3e2, suit: 0x3b3553, helmet: 0xfff3e2, bike: 2, pace: 27.7, temper: 0.8 },
  { name: 'Wren', body: 0xff9cc0, trim: 0xfff3e2, suit: 0x274c6b, helmet: 0x274c6b, bike: 1, pace: 28.3, temper: 0.35 },
  { name: 'Bas', body: 0xffc53d, trim: 0xfff3e2, suit: 0x274c43, helmet: 0x1b2b34, bike: 2, pace: 28.8, temper: 0.95 },
  { name: 'Mika', body: 0x18b6a4, trim: 0xfff3e2, suit: 0x442c3a, helmet: 0xff8f70, bike: 3, pace: 29.3, temper: 0.5 },
  { name: 'Juno', body: 0x7a5cff, trim: 0xf0eaff, suit: 0x2a2348, helmet: 0xffd166, bike: 0, pace: 29.7, temper: 0.9 },
  { name: 'Sol', body: 0x2c6fd6, trim: 0xffd166, suit: 0x2b2f38, helmet: 0xffffff, bike: 4, pace: 30.1, temper: 0.6 }
];

export const RIDER_COUNT = RIVALS.length + 1;
