import * as Haptics from 'expo-haptics';

// One place for the app's taps and buzzes, so they feel the same everywhere.
const safe = (p: Promise<void>) => p.catch(() => {});

/** Small taps: adding a set, a chip, a stepper arrow. */
export const tap = () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
/** A firmer tap: deleting something. */
export const thud = () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
/** Ticking a set. */
export const tick = () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid));
/** Something needs a look (the typo check). */
export const warn = () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
/** Rest is over, workout saved. */
export const success = () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
