import { Easing, FadeIn, FadeOut, LinearTransition, SlideInDown, SlideOutDown, type WithTimingConfig } from 'react-native-reanimated';

/**
 * The suite's motion, shared by Lift and Commute so both move the same way.
 * Smooth and calm: no springs, no overshoot, no stretch at the edges.
 *
 * - Drags follow the finger 1:1.
 * - On release, things glide to rest with a cubic ease-out.
 * - A quick flick settles faster than a slow drag (180–380 ms).
 * - Open or closed is decided by flick speed first, then by whether it's past halfway.
 * - Haptics fire when a motion settles, not when it starts.
 */

/** Durations in ms. */
export const MOTION = {
  /** Small things: a fade, a list item, a button state. */
  fast: 180,
  /** Most moves: a sheet or page opening, the keypad sliding up. */
  base: 280,
  /** The slowest a settle may take (a slow, short drag). */
  slow: 380,
  /** The mini player's song change cross-fade. */
  fade: 240,
} as const;

/** The one easing: decelerates into place, never past it. */
export const EASE = Easing.out(Easing.cubic);

export function timing(duration: number = MOTION.base): WithTimingConfig {
  'worklet';
  return { duration, easing: EASE };
}

/** A flick faster than this (points per second) decides by direction alone. */
export const FLICK = 500;

/**
 * How long to glide the rest of the way after a release: faster after a quick flick,
 * slower after a slow drag, always between MOTION.fast and MOTION.slow.
 */
export function settleDuration(remaining: number, velocity: number) {
  'worklet';
  const dist = Math.abs(remaining);
  const speed = Math.abs(velocity);
  if (dist < 1) return MOTION.fast;
  // Time to cover the distance at the release speed, scaled so ease-out starts at that speed.
  const ms = speed > 1 ? (dist / speed) * 1000 * 2.2 : MOTION.slow;
  return Math.max(MOTION.fast, Math.min(MOTION.slow, ms));
}

/**
 * Should a drag end "open" (true) or "closed" (false)?
 * `toward` is the velocity in the open direction (positive = moving toward open).
 * `progress` is 0 (closed) … 1 (open).
 */
export function settlesOpen(progress: number, toward: number) {
  'worklet';
  if (toward > FLICK) return true;
  if (toward < -FLICK) return false;
  return progress > 0.5;
}

/** Clamp without any rubber band: past an edge, things simply stop. */
export function clamp(v: number, min: number, max: number) {
  'worklet';
  return Math.min(max, Math.max(min, v));
}

// List items: fade in, fade out, and the rest close up smoothly.
export const listEnter = FadeIn.duration(MOTION.base).easing(EASE);
export const listExit = FadeOut.duration(MOTION.fast).easing(EASE);
export const listLayout = LinearTransition.duration(MOTION.base).easing(EASE);

// Panels that rise from the bottom edge (Lift's number keypad).
export const keypadIn = SlideInDown.duration(MOTION.base).easing(EASE);
export const keypadOut = SlideOutDown.duration(MOTION.fast).easing(EASE);
