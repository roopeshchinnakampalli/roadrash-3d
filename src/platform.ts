import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

const isNativeApp = Capacitor.isNativePlatform();

/** A tap you can feel. Does nothing outside the iPhone and iPad app. */
export function buzz(strength: 'light' | 'medium' | 'heavy') {
  if (!isNativeApp) return;
  const style = { light: ImpactStyle.Light, medium: ImpactStyle.Medium, heavy: ImpactStyle.Heavy }[strength];
  void Haptics.impact({ style }).catch(() => {});
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
