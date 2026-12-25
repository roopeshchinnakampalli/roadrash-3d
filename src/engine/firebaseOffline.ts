import { CareerSave, LeaderboardEntry, StageRecordEntry } from '../types';

/**
 * Stand-in for ./firebase in the iOS build (see vite.config.ts). It keeps the Firebase SDK and
 * Google sign-in out of the app. Progress is saved on the device by CareerManager.
 */
export const auth: { currentUser: null } = { currentUser: null };

export const getStandaloneUrl = () => window.location.href;
export const signInWithGoogle = async () => ({ user: null });
export const signOutUser = async () => {};
export const subscribeToAuth = (_cb: (user: null) => void) => () => {};
export const loadCloudProfile = async (_uid: string): Promise<Partial<CareerSave> | null> => null;
export const saveCloudProfileAndLeaderboard = async (_uid: string, _career: CareerSave) => {};
export const saveCloudStageRecord = async (_uid: string, _stageId: string, _career: CareerSave) => {};
export const fetchGlobalLeaderboard = async (): Promise<LeaderboardEntry[]> => [];
export const fetchStageLeaderboard = async (): Promise<StageRecordEntry[]> => [];
