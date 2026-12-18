export type WeaponType = 'none' | 'club' | 'chain';

export type GameMode =
  | 'TITLE'
  | 'GARAGE'
  | 'COUNTDOWN'
  | 'RACING'
  | 'PAUSED'
  | 'FINISHED'
  | 'BUSTED'
  | 'WRECKED';

export type CameraMode = 'CHASE' | 'ACTION' | 'COCKPIT';

export interface BikeSpec {
  id: string;
  name: string;
  classLabel: string;
  tagline: string;
  price: number;
  topSpeedMph: number;
  maxSpeedMps: number; // world meters/sec
  accelMult: number;
  handlingMult: number;
  maxArmor: number;
  nitroCharges: number;
  repairCost: number;
  bailCost: number;
  bodyColor: number;
  accentColor: number;
  rimColor: number;
  jacketColor: number;
  helmetColor: number;
  emissiveAccent: number;
}

export interface StagePalette {
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunElevation: number;
  sunAzimuth: number;
  ambientColor: number;
  ambientIntensity: number;
  hemiSky: number;
  hemiGround: number;
  terrainColor: number;
  terrainAccent: number;
  shoulderColor: string;
  curbPrimary: string;
  curbSecondary: string;
  asphaltBase: string;
  asphaltWetness: number; // 0 = dry matte, 1 = wet mirror sheen
  bloomStrength: number;
  isNight: boolean;
  waterColor?: number;
}

export interface StageConfig {
  id: string;
  name: string;
  location: string;
  level: number;
  difficulty: string;
  timeOfDay: string;
  description: string;
  lengthMeters: number;
  firstPlacePrize: number;
  rivalSpeedMult: number;
  trafficCount: number;
  policeCount: number;
  rivalCount: number;
  biome: 'coast' | 'alpine' | 'redwood' | 'desert' | 'neon';
  seed: number;
  palette: StagePalette;
}

export interface BikeLivery {
  id: string;
  name: string;
  swatch: string;
  bodyColor?: number;
  accentColor?: number;
  rimColor?: number;
  jacketColor?: number;
  helmetColor?: number;
  emissiveAccent?: number;
  metalnessOverride?: number;
  roughnessOverride?: number;
  clearcoatOverride?: number;
}

export interface TrackRecord {
  bestRank: number;
  bestTime: number;
  qualified: boolean;
}

export interface CareerSave {
  cash: number;
  ownedBikeIds: string[];
  equippedBikeId: string;
  bikeLiveries: Record<string, string>;
  records: Record<string, TrackRecord>;
  totalWins: number;
  totalKnockdowns: number;
}

export interface RacePayout {
  racePrize: number;
  knockdownBonus: number;
  fineAmount: number;
  fineLabel: string | null;
  netChange: number;
  newCash: number;
  newBest: boolean;
  qualifiedNow: boolean;
}

export interface MirrorBlip {
  side: -1 | 1;
  xNorm: number; // -1..1
  closeness: number; // 0..1
  color: string;
  isPolice: boolean;
  isCar: boolean;
}

export interface HUDTelemetry {
  mode: GameMode;
  cameraMode: CameraMode;
  stage: StageConfig;
  speedMph: number;
  speedRatio: number;
  gear: number;
  rpm: number;
  stamina: number;
  maxStamina: number;
  bikeHealth: number;
  maxBikeHealth: number;
  nitroCharges: number;
  maxNitroCharges: number;
  nitroActive: boolean;
  wheelieActive: boolean;
  hitFlash: number; // 0..1 crimson damage pulse
  koFlash: number; // 0..1 gold takedown pulse
  weapon: WeaponType;
  rank: number;
  totalRacers: number;
  raceTime: number;
  progress: number;
  remainingMiles: number;
  countdown: number;
  policeChasing: boolean;
  drafting: boolean;
  muted: boolean;
  gamepadConnected: boolean;
  topSpeedMph: number;
  knockdowns: number;
  activeTarget: { name: string; stamina: number; maxStamina: number; isPolice: boolean } | null;
  mirrorBlips: MirrorBlip[];
  payout: RacePayout | null;
}
