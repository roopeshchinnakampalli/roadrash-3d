import { BIKE_CATALOG } from '../data/bikes';
import {
  ACHIEVEMENTS,
  computeLevelFromXp,
  computeRaceStarsAndGrade,
  sanitizeRacerTag
} from '../data/progression';
import {
  BikeSpec,
  CareerSave,
  RacePayout,
  RaceRunMetrics,
  TrackRecord
} from '../types';
import {
  auth,
  loadCloudProfile,
  saveCloudProfileAndLeaderboard,
  saveCloudStageRecord
} from './firebase';

const LOCAL_SAVE_KEY = 'throttle-feud-career';

/**
 * Manages player profile, career progression, achievements, star ratings, custom liveries,
 * and automatic Cloud Firestore synchronization when signed in with Google.
 */
export class CareerManager {
  public data: CareerSave;
  public cloudSyncedUid: string | null = null;
  public syncStatus: 'guest' | 'syncing' | 'synced' | 'error' = 'guest';
  public lastSyncError: string | null = null;

  constructor() {
    this.data = this.loadLocal() || this.createDefault();
  }

  /** Progress made without signing in is kept on this device. */
  private loadLocal(): CareerSave | null {
    try {
      const raw = localStorage.getItem(LOCAL_SAVE_KEY);
      if (!raw) return null;
      const save = { ...this.createDefault(), ...(JSON.parse(raw) as Partial<CareerSave>) };
      const known = save.ownedBikeIds.filter((id) => BIKE_CATALOG.some((b) => b.id === id));
      if (known.length === 0) return null;
      save.ownedBikeIds = known;
      if (!known.includes(save.equippedBikeId)) save.equippedBikeId = known[0];
      return save;
    } catch {
      return null;
    }
  }

  private saveLocal(): boolean {
    try {
      localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  private clearLocal() {
    try {
      localStorage.removeItem(LOCAL_SAVE_KEY);
    } catch {
      // Nothing stored to clear.
    }
  }

  private createDefault(): CareerSave {
    return {
      racerTag: 'OUTLAW',
      avatarId: 'flame',
      cash: 600,
      totalPoints: 0,
      bestRunScore: 0,
      xp: 0,
      ownedBikeIds: ['shuriken-400'],
      equippedBikeId: 'shuriken-400',
      bikeLiveries: {},
      unlockedAchievements: [],
      records: {},
      totalWins: 0,
      totalKnockdowns: 0,
      totalNearMisses: 0,
      totalCoins: 0,
      highestCombo: 1,
      topSpeedMph: 0
    };
  }

  public async loadForSignedInUser(uid: string, fallbackDisplayName?: string | null): Promise<void> {
    this.syncStatus = 'syncing';
    this.lastSyncError = null;
    try {
      const cloud = await loadCloudProfile(uid);
      if (cloud) {
        const def = this.createDefault();
        const owned =
          Array.isArray(cloud.ownedBikeIds) && cloud.ownedBikeIds.length > 0
            ? cloud.ownedBikeIds
            : def.ownedBikeIds;
        const equipped =
          typeof cloud.equippedBikeId === 'string' && owned.includes(cloud.equippedBikeId)
            ? cloud.equippedBikeId
            : owned[0];

        // Merge any session progress earned before signing in so zero points/achievements are ever lost!
        const mergedOwned = Array.from(new Set([...owned, ...this.data.ownedBikeIds]));
        const mergedAch = Array.from(
          new Set([
            ...(Array.isArray(cloud.unlockedAchievements) ? cloud.unlockedAchievements : []),
            ...this.data.unlockedAchievements
          ])
        );
        const mergedRecords: Record<string, TrackRecord> = { ...(cloud.records || {}) };
        for (const [stageId, localRec] of Object.entries(this.data.records)) {
          const prev = mergedRecords[stageId];
          if (!prev) {
            mergedRecords[stageId] = localRec;
          } else {
            mergedRecords[stageId] = {
              bestRank: Math.min(prev.bestRank || 12, localRec.bestRank),
              bestTime: Math.min(prev.bestTime || 9999, localRec.bestTime),
              bestScore: Math.max(prev.bestScore || 0, localRec.bestScore || 0),
              stars: Math.max(prev.stars || 0, localRec.stars || 0),
              grade:
                ['S', 'A', 'B', 'C'].indexOf(localRec.grade) < ['S', 'A', 'B', 'C'].indexOf(prev.grade || 'C')
                  ? localRec.grade
                  : prev.grade || 'C',
              qualified: Boolean(prev.qualified || localRec.qualified)
            };
          }
        }

        this.data = {
          racerTag: sanitizeRacerTag(cloud.racerTag || this.data.racerTag || fallbackDisplayName || 'OUTLAW'),
          avatarId: typeof cloud.avatarId === 'string' ? cloud.avatarId : this.data.avatarId,
          cash: Math.max(Number(cloud.cash || 0), this.data.cash),
          totalPoints: Math.max(Number(cloud.totalPoints || 0), this.data.totalPoints),
          bestRunScore: Math.max(Number(cloud.bestRunScore || 0), this.data.bestRunScore),
          xp: Math.max(Number(cloud.xp || 0), this.data.xp),
          ownedBikeIds: mergedOwned,
          equippedBikeId: mergedOwned.includes(equipped) ? equipped : mergedOwned[0],
          bikeLiveries: { ...this.data.bikeLiveries, ...(cloud.bikeLiveries || {}) },
          unlockedAchievements: mergedAch,
          records: mergedRecords,
          totalWins: Math.max(Number(cloud.totalWins || 0), this.data.totalWins),
          totalKnockdowns: Math.max(Number(cloud.totalKnockdowns || 0), this.data.totalKnockdowns),
          totalNearMisses: Math.max(Number(cloud.totalNearMisses || 0), this.data.totalNearMisses),
          totalCoins: Math.max(Number(cloud.totalCoins || 0), this.data.totalCoins),
          highestCombo: Math.max(Number(cloud.highestCombo || 1), this.data.highestCombo),
          topSpeedMph: Math.max(Number(cloud.topSpeedMph || 0), this.data.topSpeedMph)
        };
      } else {
        // First-time sign-in: seed Racer Tag from Google display name if still default
        if (this.data.racerTag === 'OUTLAW' && fallbackDisplayName) {
          this.data.racerTag = sanitizeRacerTag(fallbackDisplayName.split(' ')[0]);
        }
      }
      this.cloudSyncedUid = uid;
      // Guest progress is merged above, so clear it once it is safely in the cloud
      if (await this.syncToCloud()) this.clearLocal();
    } catch (err) {
      this.syncStatus = 'error';
      this.lastSyncError = err instanceof Error ? err.message : String(err);
    }
  }

  public onSignOut() {
    // Also called at startup for guests, whose progress must survive
    if (!this.cloudSyncedUid) return;
    this.cloudSyncedUid = null;
    this.syncStatus = 'guest';
    this.lastSyncError = null;
    this.data = this.createDefault();
  }

  public async syncToCloud(updatedStageId?: string): Promise<boolean> {
    const user = auth.currentUser;
    if (!user) {
      this.syncStatus = 'guest';
      this.saveLocal();
      return false;
    }
    this.syncStatus = 'syncing';
    this.lastSyncError = null;
    try {
      await saveCloudProfileAndLeaderboard(user.uid, this.data);
      if (updatedStageId && this.data.records[updatedStageId]) {
        await saveCloudStageRecord(user.uid, updatedStageId, this.data);
      }
      this.cloudSyncedUid = user.uid;
      this.syncStatus = 'synced';
      return true;
    } catch (err) {
      this.syncStatus = 'error';
      this.lastSyncError = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  public async updateProfileIdentity(racerTag: string, avatarId: string): Promise<boolean> {
    this.data.racerTag = sanitizeRacerTag(racerTag);
    this.data.avatarId = avatarId;
    const synced = await this.syncToCloud();
    return auth.currentUser ? synced : this.saveLocal();
  }

  public resetCareer() {
    const keepTag = this.data.racerTag;
    const keepAvatar = this.data.avatarId;
    this.data = this.createDefault();
    this.data.racerTag = keepTag;
    this.data.avatarId = keepAvatar;
    void this.syncToCloud();
  }

  public getEquippedBike(): BikeSpec {
    return BIKE_CATALOG.find((b) => b.id === this.data.equippedBikeId) || BIKE_CATALOG[0];
  }

  public getBikeLiveryId(bikeId: string): string {
    return this.data.bikeLiveries[bikeId] || 'factory';
  }

  public setBikeLiveryId(bikeId: string, liveryId: string) {
    this.data.bikeLiveries[bikeId] = liveryId;
    void this.syncToCloud();
  }

  public isOwned(bikeId: string): boolean {
    return this.data.ownedBikeIds.includes(bikeId);
  }

  public getLevelInfo() {
    return computeLevelFromXp(this.data.xp);
  }

  public getTotalStars(): number {
    return Object.values(this.data.records).reduce((sum, r) => sum + (r.stars || 0), 0);
  }

  public buyOrEquip(
    bikeId: string
  ): { ok: boolean; action: 'equipped' | 'bought' | 'insufficient'; message: string } {
    const spec = BIKE_CATALOG.find((b) => b.id === bikeId);
    if (!spec) return { ok: false, action: 'insufficient', message: 'UNKNOWN BIKE' };

    if (this.isOwned(bikeId)) {
      this.data.equippedBikeId = bikeId;
      void this.syncToCloud();
      return { ok: true, action: 'equipped', message: `EQUIPPED ${spec.name}` };
    }

    if (this.data.cash < spec.price) {
      return {
        ok: false,
        action: 'insufficient',
        message: `NEED $${(spec.price - this.data.cash).toLocaleString()} MORE`
      };
    }

    this.data.cash -= spec.price;
    this.data.ownedBikeIds.push(bikeId);
    this.data.equippedBikeId = bikeId;
    void this.syncToCloud();
    return { ok: true, action: 'bought', message: `PURCHASED ${spec.name}!` };
  }

  public getTrackRecord(stageId: string): TrackRecord | null {
    return this.data.records[stageId] || null;
  }

  public applyRaceOutcome(
    outcome: 'FINISHED' | 'BUSTED' | 'WRECKED',
    stageId: string,
    firstPlacePrize: number,
    rank: number,
    raceTime: number,
    knockdowns: number,
    metrics: RaceRunMetrics
  ): RacePayout {
    const bike = this.getEquippedBike();
    let racePrize = 0;
    let knockdownBonus = knockdowns * 120;
    const scoreBonusCash = Math.min(2500, Math.round(metrics.runScore * 0.04));
    let fineAmount = 0;
    let fineLabel: string | null = null;
    let newBest = false;
    let qualifiedNow = false;

    const { stars, grade } = computeRaceStarsAndGrade(outcome, rank, metrics.runScore, metrics.crashes);

    if (outcome === 'FINISHED') {
      if (rank === 1) racePrize = firstPlacePrize;
      else if (rank === 2) racePrize = Math.round(firstPlacePrize * 0.6);
      else if (rank === 3) racePrize = Math.round(firstPlacePrize * 0.35);
      else if (rank <= 6) racePrize = Math.round(firstPlacePrize * 0.15);
      else racePrize = Math.round(firstPlacePrize * 0.06);

      const prev = this.data.records[stageId];
      const isQualified = rank <= 3;
      if (isQualified && (!prev || !prev.qualified)) qualifiedNow = true;

      const gradeOrder = ['S', 'A', 'B', 'C'];
      const bestGrade =
        prev && gradeOrder.indexOf(prev.grade || 'C') < gradeOrder.indexOf(grade)
          ? prev.grade
          : grade;

      const improvedScore = !prev || metrics.runScore > (prev.bestScore || 0);
      const improvedRankOrTime =
        !prev || rank < prev.bestRank || (rank === prev.bestRank && raceTime < prev.bestTime);

      if (improvedScore || improvedRankOrTime || stars > (prev?.stars || 0)) {
        newBest = true;
        this.data.records[stageId] = {
          bestRank: prev ? Math.min(prev.bestRank, rank) : rank,
          bestTime: prev ? Math.min(prev.bestTime, raceTime) : raceTime,
          bestScore: prev ? Math.max(prev.bestScore || 0, metrics.runScore) : metrics.runScore,
          stars: prev ? Math.max(prev.stars || 0, stars) : stars,
          grade: bestGrade,
          qualified: Boolean(prev?.qualified || isQualified)
        };
      } else if (isQualified && !prev.qualified) {
        this.data.records[stageId].qualified = true;
      }

      if (rank === 1) this.data.totalWins++;
    } else if (outcome === 'BUSTED') {
      knockdownBonus = 0;
      fineAmount = Math.min(this.data.cash, bike.bailCost);
      fineLabel = fineAmount > 0 ? 'POLICE BAIL FINE' : 'NIGHT IN JAIL ($0 CASH)';
    } else if (outcome === 'WRECKED') {
      knockdownBonus = Math.round(knockdownBonus * 0.5);
      fineAmount = Math.min(this.data.cash + knockdownBonus, bike.repairCost);
      fineLabel = fineAmount > 0 ? 'BIKE REPAIR BILL' : 'SCRAP TOW ($0 CASH)';
    }

    // Cumulative career counters
    this.data.totalKnockdowns += knockdowns;
    this.data.totalPoints += metrics.runScore;
    this.data.bestRunScore = Math.max(this.data.bestRunScore, metrics.runScore);
    this.data.totalNearMisses += metrics.nearMisses;
    this.data.totalCoins += metrics.coinsCollected;
    this.data.highestCombo = Math.max(this.data.highestCombo, metrics.maxCombo);
    this.data.topSpeedMph = Math.max(this.data.topSpeedMph, metrics.topSpeedMph);

    // Evaluate 12 Achievements!
    const newlyUnlocked: string[] = [];
    let achievementCash = 0;
    let achievementXp = 0;

    const checkUnlock = (id: string, cond: boolean) => {
      if (cond && !this.data.unlockedAchievements.includes(id)) {
        const def = ACHIEVEMENTS.find((a) => a.id === id);
        if (def) {
          this.data.unlockedAchievements.push(id);
          newlyUnlocked.push(id);
          achievementCash += def.rewardCash;
          achievementXp += def.rewardXp;
        }
      }
    };

    checkUnlock('first-blood', this.data.totalKnockdowns >= 1);
    checkUnlock('coin-runner', metrics.coinsCollected >= 12);
    checkUnlock('wheelie-king', metrics.didWheelie && metrics.runScore >= 1000);
    checkUnlock('podium-finish', outcome === 'FINISHED' && rank <= 3);
    checkUnlock('near-miss-ninja', metrics.nearMisses >= 8);
    checkUnlock('combo-master', metrics.maxCombo >= 6);
    checkUnlock('sky-rider', metrics.bigAirCount >= 2);
    checkUnlock('lawbreaker', metrics.copKnockdowns >= 1);
    checkUnlock('untouchable', outcome === 'FINISHED' && metrics.crashes === 0);
    checkUnlock('high-roller', metrics.runScore >= 20000);
    checkUnlock('speed-demon', metrics.topSpeedMph >= 190);
    checkUnlock('three-star-champ', outcome === 'FINISHED' && stars === 3);

    const baseXp =
      Math.round(metrics.runScore * 0.03) +
      (outcome === 'FINISHED' ? (rank === 1 ? 350 : rank <= 3 ? 200 : 90) : 40) +
      knockdowns * 45;
    const xpEarned = baseXp + achievementXp;
    this.data.xp += xpEarned;

    const netChange = racePrize + knockdownBonus + scoreBonusCash + achievementCash - fineAmount;
    this.data.cash = Math.max(0, this.data.cash + netChange);

    // Automatically push updated profile, global leaderboard & stage record to Firestore when signed in!
    void this.syncToCloud(outcome === 'FINISHED' ? stageId : undefined);

    return {
      racePrize,
      knockdownBonus,
      scoreBonusCash,
      achievementCash,
      fineAmount,
      fineLabel,
      netChange,
      newCash: this.data.cash,
      newBest,
      qualifiedNow,
      runScore: metrics.runScore,
      stars,
      grade,
      xpEarned,
      newlyUnlockedAchievements: newlyUnlocked,
      nearMisses: metrics.nearMisses,
      coinsCollected: metrics.coinsCollected,
      maxCombo: metrics.maxCombo
    };
  }
}
