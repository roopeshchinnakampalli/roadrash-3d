export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  rewardCash: number;
  rewardXp: number;
  tier: 'bronze' | 'silver' | 'gold' | 'platinum';
}

export interface AvatarOption {
  id: string;
  label: string;
  icon: string;
  bg: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  { id: 'flame', label: 'INFERNO', icon: '🔥', bg: 'linear-gradient(135deg, #dc2626, #f59e0b)' },
  { id: 'bolt', label: 'VOLT', icon: '⚡', bg: 'linear-gradient(135deg, #0284c7, #22d3ee)' },
  { id: 'skull', label: 'OUTLAW', icon: '💀', bg: 'linear-gradient(135deg, #334155, #0f172a)' },
  { id: 'crown', label: 'APEX', icon: '👑', bg: 'linear-gradient(135deg, #ca8a04, #fde047)' },
  { id: 'viper', label: 'VIPER', icon: '🐍', bg: 'linear-gradient(135deg, #15803d, #4ade80)' },
  { id: 'cyber', label: 'NEON', icon: '🕶️', bg: 'linear-gradient(135deg, #9333ea, #ec4899)' },
  { id: 'star', label: 'NOVA', icon: '🌟', bg: 'linear-gradient(135deg, #ea580c, #fbbf24)' },
  { id: 'eagle', label: 'HAWK', icon: '🦅', bg: 'linear-gradient(135deg, #1d4ed8, #60a5fa)' }
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-blood',
    name: 'FIRST BLOOD',
    description: 'Knock down your first rival biker in combat.',
    icon: '🥊',
    rewardCash: 350,
    rewardXp: 250,
    tier: 'bronze'
  },
  {
    id: 'coin-runner',
    name: 'HIGHWAY RUNNER',
    description: 'Collect 12+ road coins or power-ups in a single race.',
    icon: '🪙',
    rewardCash: 450,
    rewardXp: 300,
    tier: 'bronze'
  },
  {
    id: 'wheelie-king',
    name: 'WHEELIE WIZARD',
    description: 'Pull a Power Wheelie and bank combo points.',
    icon: '🔥',
    rewardCash: 350,
    rewardXp: 250,
    tier: 'bronze'
  },
  {
    id: 'podium-finish',
    name: 'PODIUM FINISHER',
    description: 'Qualify in the Top 3 on any highway circuit.',
    icon: '🏆',
    rewardCash: 500,
    rewardXp: 400,
    tier: 'bronze'
  },
  {
    id: 'near-miss-ninja',
    name: 'NEAR-MISS NINJA',
    description: 'Thread 8+ high-speed near misses in a single race.',
    icon: '💨',
    rewardCash: 750,
    rewardXp: 550,
    tier: 'silver'
  },
  {
    id: 'combo-master',
    name: 'COMBO MASTER',
    description: 'Build a x6 or higher arcade combo multiplier.',
    icon: '⚡',
    rewardCash: 800,
    rewardXp: 600,
    tier: 'silver'
  },
  {
    id: 'sky-rider',
    name: 'SKY RIDER',
    description: 'Launch 2+ Big Air crest jumps in one race.',
    icon: '🦅',
    rewardCash: 650,
    rewardXp: 500,
    tier: 'silver'
  },
  {
    id: 'lawbreaker',
    name: 'OUTLAW LEGEND',
    description: 'Take down a pursuing Police Interceptor.',
    icon: '🚨',
    rewardCash: 1000,
    rewardXp: 750,
    tier: 'silver'
  },
  {
    id: 'untouchable',
    name: 'UNTOUCHABLE',
    description: 'Finish a race with zero crashes.',
    icon: '🛡️',
    rewardCash: 1200,
    rewardXp: 900,
    tier: 'gold'
  },
  {
    id: 'high-roller',
    name: 'ARCADE SUPERSTAR',
    description: 'Score 20,000+ points in a single race.',
    icon: '🌟',
    rewardCash: 1500,
    rewardXp: 1000,
    tier: 'gold'
  },
  {
    id: 'speed-demon',
    name: '200 MPH CLUB',
    description: 'Break 190 MPH on the highway speedometer.',
    icon: '🚀',
    rewardCash: 1600,
    rewardXp: 1100,
    tier: 'gold'
  },
  {
    id: 'three-star-champ',
    name: 'GRAND PRIX ACE',
    description: 'Earn a 3-Star S-Rank victory on any stage.',
    icon: '👑',
    rewardCash: 2500,
    rewardXp: 1600,
    tier: 'platinum'
  }
];

export function computeLevelFromXp(xp: number): { level: number; title: string; progressPct: number; nextLevelXp: number } {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.min(99, Math.floor(Math.sqrt(safeXp / 220)) + 1);
  const currFloor = Math.pow(level - 1, 2) * 220;
  const nextFloor = Math.pow(level, 2) * 220;
  const progressPct = Math.min(100, Math.max(0, Math.round(((safeXp - currFloor) / Math.max(1, nextFloor - currFloor)) * 100)));

  let title = 'STREET ROOKIE';
  if (level >= 20) title = 'IMMORTAL APEX KING';
  else if (level >= 15) title = 'NEON SUPERBIKE LEGEND';
  else if (level >= 11) title = 'HIGHWAY WARLORD';
  else if (level >= 8) title = 'GRAND PRIX ACE';
  else if (level >= 5) title = 'CANYON OUTLAW';
  else if (level >= 3) title = 'ASPHALT RUNNER';

  return { level, title, progressPct, nextLevelXp: nextFloor };
}

export function computeRaceStarsAndGrade(
  outcome: 'FINISHED' | 'BUSTED' | 'WRECKED',
  rank: number,
  runScore: number,
  crashes: number
): { stars: number; grade: 'S' | 'A' | 'B' | 'C' } {
  if (outcome !== 'FINISHED') {
    return { stars: 0, grade: 'C' };
  }
  let stars = 0;
  if (rank <= 3) stars = 1;
  if (rank <= 2 || (rank <= 3 && runScore >= 9000)) stars = 2;
  if (rank === 1 && (runScore >= 14000 || crashes === 0)) stars = 3;

  let grade: 'S' | 'A' | 'B' | 'C' = 'C';
  if (stars === 3) grade = 'S';
  else if (stars === 2) grade = 'A';
  else if (stars === 1 || runScore >= 6000) grade = 'B';
  return { stars, grade };
}

export function sanitizeRacerTag(input: string): string {
  const cleaned = input.replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 20);
  return cleaned.length >= 2 ? cleaned : 'RACER';
}
