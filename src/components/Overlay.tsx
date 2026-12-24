import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { clamp, MOTION, settleDuration, settlesOpen, timing } from '../motion';
import { C } from '../theme';

/** How a page opens over the tabs: from the right like iOS, or up from the bottom like a sheet. */
export type OverlayKind = 'push' | 'sheet';

const EDGE = 28; // a push page can be swiped back from this close to the left edge
const GRAB = 110; // a sheet page can be pulled down from its top this far

/**
 * One page drawn over the tabs. It slides in when it appears and out when it closes.
 * Swipe from the left edge (push) or pull down from the top (sheet) to close it,
 * following your finger 1:1 and gliding the rest of the way.
 */
export default function OverlayFrame({
  kind,
  instant,
  closing,
  onClosed,
  onDismiss,
  children,
}: {
  kind: OverlayKind;
  /** Appear without sliding (a page swapped in for another). */
  instant?: boolean;
  /** Set to start the slide out; onClosed fires when it's done. */
  closing: boolean;
  onClosed: () => void;
  /** The user swiped it away: the router should treat this like Back. */
  onDismiss: () => void;
  children: React.ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const dist = kind === 'push' ? width : height;
  // How far the page is from fully open: 0 = open, dist = gone.
  const off = useSharedValue(instant ? 0 : dist);
  const start = useSharedValue(0);

  useEffect(() => {
    if (!instant) off.value = withTiming(0, timing(MOTION.base));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!closing) return;
    off.value = withTiming(dist, timing(MOTION.base), (done) => {
      if (done) scheduleOnRN(onClosed);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  const drag = Gesture.Pan()
    .enabled(!closing)
    .onBegin(() => {
      start.value = off.value;
    })
    .onUpdate((e) => {
      const d = kind === 'push' ? e.translationX : e.translationY;
      off.value = clamp(start.value + d, 0, dist);
    })
    .onEnd((e) => {
      const v = kind === 'push' ? e.velocityX : e.velocityY;
      // "Open" here means staying on screen; moving toward 0 is toward open.
      const stay = settlesOpen(1 - off.value / dist, -v);
      const target = stay ? 0 : dist;
      off.value = withTiming(target, timing(settleDuration(target - off.value, v)), (done) => {
        if (done && !stay) scheduleOnRN(onDismiss);
      });
    });

  if (kind === 'push') drag.activeOffsetX(12).failOffsetY([-14, 14]).hitSlop({ left: 0, width: EDGE });
  else drag.activeOffsetY(12).failOffsetX([-14, 14]).hitSlop({ top: 0, height: GRAB });

  const pageStyle = useAnimatedStyle(() => ({
    transform: kind === 'push' ? [{ translateX: off.value }] : [{ translateY: off.value }],
  }));
  // The tabs (or the page under this one) dim a little while this one is open.
  const dimStyle = useAnimatedStyle(() => ({ opacity: 0.4 * (1 - off.value / dist) }));

  return (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, dimStyle]} />
      <GestureDetector gesture={drag}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }, kind === 'sheet' && st.sheet, pageStyle]}>{children}</Animated.View>
      </GestureDetector>
    </>
  );
}

const st = StyleSheet.create({
  sheet: { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 16, shadowOffset: { width: 0, height: -4 } },
});
