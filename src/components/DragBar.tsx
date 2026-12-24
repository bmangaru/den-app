import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { clamp } from '../motion';
import { C } from '../theme';

/**
 * A wide bar you drag or tap to set a percent. Used for brightness (orange) and as the battery (green).
 * It follows your finger 1:1 and never bounces past its ends.
 */
export default function DragBar({
  value,
  onChange,
  onDone,
  color,
  height = 56,
  min = 1,
  max = 100,
  stop,
  stopColor,
  handle = false,
  disabled = false,
  label,
}: {
  value: number;
  onChange?: (v: number) => void;
  onDone?: (v: number) => void;
  color: string;
  height?: number;
  min?: number;
  max?: number;
  /** Battery: where charging stops. Shown as a line, with `stopColor` filling up to it. */
  stop?: number;
  stopColor?: string;
  handle?: boolean;
  disabled?: boolean;
  label: string;
}) {
  const width = useSharedValue(1);
  const live = useSharedValue(value);
  const dragging = useSharedValue(false);
  const from = useSharedValue(value);
  const last = useSharedValue(value);
  const target = useDerivedValue(() => value, [value]);
  // While you drag, the finger decides; otherwise the real value does.
  const shown = useDerivedValue(() => (dragging.value ? live.value : target.value));

  const send = (v: number) => onChange?.(v);
  const finish = (v: number) => onDone?.(v);

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onStart(() => {
      from.value = target.value;
      live.value = target.value;
      last.value = Math.round(target.value);
      dragging.value = true;
    })
    .onUpdate((e) => {
      live.value = clamp(from.value + (e.translationX / width.value) * 100, min, max);
      const v = Math.round(live.value);
      if (v !== last.value) {
        last.value = v;
        scheduleOnRN(send, v);
      }
    })
    .onEnd(() => {
      scheduleOnRN(finish, Math.round(live.value));
    })
    .onFinalize(() => {
      dragging.value = false;
    });
  const tap = Gesture.Tap()
    .enabled(!disabled)
    .onEnd((e) => {
      const v = Math.round(clamp((e.x / width.value) * 100, min, max));
      scheduleOnRN(send, v);
      scheduleOnRN(finish, v);
    });

  const fill = useAnimatedStyle(() => ({ width: `${shown.value}%` }));
  const grip = useAnimatedStyle(() => ({ left: `${shown.value}%` }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: Math.round(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (disabled) return;
          const v = Math.max(min, Math.min(max, value + (e.nativeEvent.actionName === 'increment' ? 5 : -5)));
          onChange?.(v);
          onDone?.(v);
        }}
        onLayout={(e) => {
          width.value = Math.max(1, e.nativeEvent.layout.width);
        }}
        style={[st.bar, { height, borderRadius: Math.min(16, height / 2) }]}
      >
        {stop != null ? <View style={[st.fill, { width: `${stop}%`, backgroundColor: stopColor }]} /> : null}
        <Animated.View style={[st.fill, { backgroundColor: color }, fill]} />
        {handle ? <Animated.View style={[st.grip, { top: height * 0.22, bottom: height * 0.22 }, grip]} /> : null}
        {stop != null ? <View style={[st.stop, { left: `${stop}%` }]} /> : null}
      </View>
    </GestureDetector>
  );
}

const st = StyleSheet.create({
  bar: { backgroundColor: C.line, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  grip: { position: 'absolute', width: 4, marginLeft: -8, borderRadius: 2, backgroundColor: C.text },
  stop: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: C.text },
});
