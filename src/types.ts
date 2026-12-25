export type WeaponType = 'none' | 'club' | 'chain';

export type PickupType = 'coin' | 'nitro' | 'shield' | 'star';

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
  bestScore: number;
  stars: number;
  grade: 'S' | 'A' | 'B' | 'C';
  qualified: boolean;
}

export interface CareerSave {
  racerTag: string;
  avatarId: string;
  cash: number;
  totalPoints: number;
  bestRunScore: number;
  xp: number;
  ownedBikeIds: string[];
  equippedBikeId: string;
  bikeLiveries: Record<string, string>;
  unlockedAchievements: string[];
  records: Record<string, TrackRecord>;
  totalWins: number;
  totalKnockdowns: number;
  totalNearMisses: number;
  totalCoins: number;
  highestCombo: number;
  topSpeedMph: number;
}

export interface LeaderboardEntry {
  ownerId: string;
  racerTag: string;
  avatarId: string;
  title: string;
  bikeName: string;
  liveryId: string;
  level: number;
  totalPoints: number;
  bestRunScore: number;
  totalWins: number;
  totalKnockdowns: number;
  totalStars: number;
  achievementCount: number;
  topSpeedMph: number;
  updatedAt: number;
}

export interface StageRecordEntry {
  ownerId: string;
  stageId: string;
  racerTag: string;
  avatarId: string;
  bikeName: string;
  bestScore: number;
  bestTime: number;
  bestRank: number;
  stars: number;
  grade: 'S' | 'A' | 'B' | 'C';
  updatedAt: number;
}

export interface RaceRunMetrics {
  runScore: number;
  coinsCollected: number;
  nearMisses: number;
  maxCombo: number;
  bigAirCount: number;
  crashes: number;
  copKnockdowns: number;
  didWheelie: boolean;
  topSpeedMph: number;
}

export interface RacePayout {
  racePrize: number;
  knockdownBonus: number;
  scoreBonusCash: number;
  achievementCash: number;
  fineAmount: number;
  fineLabel: string | null;
  netChange: number;
  newCash: number;
  newBest: boolean;
  qualifiedNow: boolean;
  runScore: number;
  stars: number;
  grade: 'S' | 'A' | 'B' | 'C';
  xpEarned: number;
  newlyUnlockedAchievements: string[];
  nearMisses: number;
  coinsCollected: number;
  maxCombo: number;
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
  /** Progress (0-1) toward the next earned nitro charge. */
  boostPct: number;
  wheelieActive: boolean;
  shieldActive: boolean;
  starFrenzyActive: boolean;
  starFrenzyPct: number;
  score: number;
  combo: number;
  comboTimerPct: number;
  comboLabel: string;
  coinsCollected: number;
  nearMisses: number;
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
