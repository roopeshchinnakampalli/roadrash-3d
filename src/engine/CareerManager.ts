import { BIKE_CATALOG } from '../data/bikes';
import { BikeSpec, CareerSave, RacePayout, TrackRecord } from '../types';

const STORAGE_KEY = 'roadrash_3d_career_v1';

export class CareerManager {
  public data: CareerSave;

  constructor() {
    this.data = this.load();
  }

  private createDefault(): CareerSave {
    return {
      cash: 600,
      ownedBikeIds: ['shuriken-400'],
      equippedBikeId: 'shuriken-400',
      bikeLiveries: {},
      records: {},
      totalWins: 0,
      totalKnockdowns: 0
    };
  }

  private load(): CareerSave {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return this.createDefault();
      const parsed = JSON.parse(raw) as Partial<CareerSave>;
      const def = this.createDefault();
      const owned =
        Array.isArray(parsed.ownedBikeIds) && parsed.ownedBikeIds.length > 0
          ? parsed.ownedBikeIds
          : def.ownedBikeIds;
      const equipped =
        typeof parsed.equippedBikeId === 'string' && owned.includes(parsed.equippedBikeId)
          ? parsed.equippedBikeId
          : owned[0];
      return {
        cash:
          typeof parsed.cash === 'number' && Number.isFinite(parsed.cash)
            ? Math.max(0, Math.round(parsed.cash))
            : def.cash,
        ownedBikeIds: owned,
        equippedBikeId: equipped,
        bikeLiveries:
          parsed.bikeLiveries && typeof parsed.bikeLiveries === 'object' ? parsed.bikeLiveries : {},
        records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
        totalWins: typeof parsed.totalWins === 'number' ? parsed.totalWins : 0,
        totalKnockdowns: typeof parsed.totalKnockdowns === 'number' ? parsed.totalKnockdowns : 0
      };
    } catch {
      return this.createDefault();
    }
  }

  public save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage failures
    }
  }

  public resetCareer() {
    this.data = this.createDefault();
    this.save();
  }

  public getEquippedBike(): BikeSpec {
    return BIKE_CATALOG.find((b) => b.id === this.data.equippedBikeId) || BIKE_CATALOG[0];
  }

  public getBikeLiveryId(bikeId: string): string {
    return this.data.bikeLiveries[bikeId] || 'factory';
  }

  public setBikeLiveryId(bikeId: string, liveryId: string) {
    this.data.bikeLiveries[bikeId] = liveryId;
    this.save();
  }

  public isOwned(bikeId: string): boolean {
    return this.data.ownedBikeIds.includes(bikeId);
  }

  public buyOrEquip(
    bikeId: string
  ): { ok: boolean; action: 'equipped' | 'bought' | 'insufficient'; message: string } {
    const spec = BIKE_CATALOG.find((b) => b.id === bikeId);
    if (!spec) return { ok: false, action: 'insufficient', message: 'UNKNOWN BIKE' };

    if (this.isOwned(bikeId)) {
      this.data.equippedBikeId = bikeId;
      this.save();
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
    this.save();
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
    knockdowns: number
  ): RacePayout {
    const bike = this.getEquippedBike();
    let racePrize = 0;
    let knockdownBonus = knockdowns * 120;
    let fineAmount = 0;
    let fineLabel: string | null = null;
    let newBest = false;
    let qualifiedNow = false;

    if (outcome === 'FINISHED') {
      if (rank === 1) racePrize = firstPlacePrize;
      else if (rank === 2) racePrize = Math.round(firstPlacePrize * 0.6);
      else if (rank === 3) racePrize = Math.round(firstPlacePrize * 0.35);
      else if (rank <= 6) racePrize = Math.round(firstPlacePrize * 0.15);
      else racePrize = Math.round(firstPlacePrize * 0.06);

      const prev = this.data.records[stageId];
      const isQualified = rank <= 3;
      if (isQualified && (!prev || !prev.qualified)) qualifiedNow = true;

      if (!prev || rank < prev.bestRank || (rank === prev.bestRank && raceTime < prev.bestTime)) {
        newBest = true;
        this.data.records[stageId] = {
          bestRank: prev ? Math.min(prev.bestRank, rank) : rank,
          bestTime: prev ? Math.min(prev.bestTime, raceTime) : raceTime,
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

    this.data.totalKnockdowns += knockdowns;
    const netChange = racePrize + knockdownBonus - fineAmount;
    this.data.cash = Math.max(0, this.data.cash + netChange);
    this.save();

    return {
      racePrize,
      knockdownBonus,
      fineAmount,
      fineLabel,
      netChange,
      newCash: this.data.cash,
      newBest,
      qualifiedNow
    };
  }
}
