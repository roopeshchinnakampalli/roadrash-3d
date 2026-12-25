import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

/** True inside the packaged iPhone / iPad app. */
export const isNativeApp = Capacitor.isNativePlatform();

/** Touch-first device: show on-screen controls and hide keyboard hints. */
export const isTouchDevice =
  isNativeApp || (window.matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);

/** The iOS build ships without Google sign-in or the Firebase leaderboard. */
export const hasOnlineServices = import.meta.env.MODE !== 'ios';

/** Removes keyboard hints such as "(ENTER)" or "[B]" from labels on touch devices. */
export function touchLabel(text: string): string {
  if (!isTouchDevice) return text;
  return text
    .replace(/\s*\((?:ENTER|[A-Z])\)/g, '')
    .replace(/\[(?:ESC|[A-Z])\]\s*/g, '')
    .replace(/\((\d+)x SHIFT\)/g, '(x$1)');
}

export function hapticImpact(intensity: number) {
  if (!isNativeApp) return;
  const style = intensity > 0.8 ? ImpactStyle.Heavy : intensity > 0.45 ? ImpactStyle.Medium : ImpactStyle.Light;
  void Haptics.impact({ style }).catch(() => {});
}
