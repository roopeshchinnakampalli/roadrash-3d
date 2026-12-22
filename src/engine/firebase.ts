import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  setDoc,
  where
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { CareerSave, LeaderboardEntry, StageRecordEntry } from '../types';
import { computeLevelFromXp, sanitizeRacerTag } from '../data/progression';
import { BIKE_CATALOG } from '../data/bikes';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo: u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) || []
    }
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface AuthSignInResult {
  user: User | null;
  error?: string;
  needsStandaloneBrowser?: boolean;
  standaloneUrl?: string;
}

export function isEmbeddedWebview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getStandaloneUrl(): string {
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') u.hostname = 'localhost';
  return u.toString();
}

export async function signInWithGoogle(): Promise<AuthSignInResult> {
  // Normalize 127.0.0.1 -> localhost before signInWithPopup (Firebase authorizes localhost, not 127.0.0.1)
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { user: null };
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    return { user: cred.user };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    const popupFallback =
      isEmbeddedWebview() ||
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain';
    return {
      user: null,
      error:
        code === 'auth/unauthorized-domain'
          ? 'This domain is not yet authorized for Google Sign-In. Add your domain in Firebase Console -> Authentication -> Settings -> Authorized domains.'
          : msg,
      needsStandaloneBrowser: popupFallback,
      standaloneUrl: standaloneUrl.toString()
    };
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeToAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function loadCloudProfile(uid: string): Promise<Partial<CareerSave> | null> {
  const path = `profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    if (!snap.exists()) return null;
    return snap.data() as Partial<CareerSave>;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCloudProfileAndLeaderboard(uid: string, career: CareerSave): Promise<void> {
  const lvl = computeLevelFromXp(career.xp);
  const bike = BIKE_CATALOG.find((b) => b.id === career.equippedBikeId) || BIKE_CATALOG[0];
  const liveryId = career.bikeLiveries[bike.id] || 'factory';
  const totalStars = Object.values(career.records).reduce((sum, r) => sum + Math.min(3, Math.max(0, r.stars || 0)), 0);
  const now = Date.now();
  const safeTag = sanitizeRacerTag(career.racerTag);

  const profilePayload = {
    ownerId: uid,
    racerTag: safeTag,
    avatarId: career.avatarId || 'flame',
    title: lvl.title,
    cash: Math.max(0, Math.round(career.cash)),
    totalPoints: Math.max(0, Math.round(career.totalPoints)),
    bestRunScore: Math.max(0, Math.round(career.bestRunScore)),
    xp: Math.max(0, Math.round(career.xp)),
    level: lvl.level,
    ownedBikeIds: career.ownedBikeIds.slice(0, 10),
    equippedBikeId: bike.id,
    bikeLiveries: career.bikeLiveries,
    unlockedAchievements: career.unlockedAchievements.slice(0, 30),
    records: career.records,
    totalWins: Math.max(0, Math.round(career.totalWins)),
    totalKnockdowns: Math.max(0, Math.round(career.totalKnockdowns)),
    totalNearMisses: Math.max(0, Math.round(career.totalNearMisses)),
    totalCoins: Math.max(0, Math.round(career.totalCoins)),
    highestCombo: Math.max(1, Math.round(career.highestCombo)),
    topSpeedMph: Math.max(0, Math.round(career.topSpeedMph)),
    updatedAt: now
  };

  const leaderboardPayload: LeaderboardEntry = {
    ownerId: uid,
    racerTag: safeTag,
    avatarId: career.avatarId || 'flame',
    title: lvl.title,
    bikeName: bike.name,
    liveryId,
    level: lvl.level,
    totalPoints: Math.max(0, Math.round(career.totalPoints)),
    bestRunScore: Math.max(0, Math.round(career.bestRunScore)),
    totalWins: Math.max(0, Math.round(career.totalWins)),
    totalKnockdowns: Math.max(0, Math.round(career.totalKnockdowns)),
    totalStars,
    achievementCount: career.unlockedAchievements.length,
    topSpeedMph: Math.max(0, Math.round(career.topSpeedMph)),
    updatedAt: now
  };

  try {
    await setDoc(doc(db, 'profiles', uid), profilePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `profiles/${uid}`);
  }

  try {
    await setDoc(doc(db, 'leaderboards', uid), leaderboardPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `leaderboards/${uid}`);
  }
}

export async function saveCloudStageRecord(
  uid: string,
  stageId: string,
  career: CareerSave
): Promise<void> {
  const rec = career.records[stageId];
  if (!rec) return;
  const bike = BIKE_CATALOG.find((b) => b.id === career.equippedBikeId) || BIKE_CATALOG[0];
  const docId = `${stageId}_${uid}`;
  const payload: StageRecordEntry = {
    ownerId: uid,
    stageId,
    racerTag: sanitizeRacerTag(career.racerTag),
    avatarId: career.avatarId || 'flame',
    bikeName: bike.name,
    bestScore: Math.max(0, Math.round(rec.bestScore || 0)),
    bestTime: Math.max(0.1, Number((rec.bestTime || 999).toFixed(2))),
    bestRank: Math.max(1, Math.min(12, Math.round(rec.bestRank || 12))),
    stars: Math.max(0, Math.min(3, Math.round(rec.stars || 0))),
    grade: rec.grade || 'C',
    updatedAt: Date.now()
  };

  try {
    await setDoc(doc(db, 'stage_records', docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stage_records/${docId}`);
  }
}

export async function fetchGlobalLeaderboard(
  sortField: 'totalPoints' | 'bestRunScore' = 'totalPoints',
  maxRows: number = 25
): Promise<LeaderboardEntry[]> {
  if (!auth.currentUser) return [];
  try {
    const q = query(collection(db, 'leaderboards'), orderBy(sortField, 'desc'), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LeaderboardEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'leaderboards');
  }
}

export async function fetchStageLeaderboard(
  stageId: string,
  maxRows: number = 20
): Promise<StageRecordEntry[]> {
  if (!auth.currentUser) return [];
  try {
    const q = query(
      collection(db, 'stage_records'),
      where('stageId', '==', stageId),
      limit(60)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as StageRecordEntry);
    items.sort((a, b) => b.bestScore - a.bestScore || a.bestTime - b.bestTime);
    return items.slice(0, maxRows);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stage_records');
  }
}
