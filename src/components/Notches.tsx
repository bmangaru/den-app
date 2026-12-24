import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { clamp } from '../motion';
import { C } from '../theme';

/** A slider that stops at whole steps, 1 to `count`. */
export default function Notches({ value, count = 10, label, color, onChange, onDone }: { value: number; count?: number; label: string; color: string; onChange: (v: number) => void; onDone: (v: number) => void }) {
  const width = useSharedValue(300);
  const last = useSharedValue(value);
  const step = (x: number) => {
    'worklet';
    return Math.round(clamp(Math.ceil((x / width.value) * count), 1, count));
  };
  const pan = Gesture.Pan()
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onStart(() => {
      last.value = value;
    })
    .onUpdate((e) => {
      const v = step(e.x);
      if (v !== last.value) {
        last.value = v;
        scheduleOnRN(onChange, v);
      }
    })
    .onEnd((e) => {
      scheduleOnRN(onDone, step(e.x));
    });
  const tap = Gesture.Tap().onEnd((e) => {
    scheduleOnRN(onDone, step(e.x));
  });
  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min: 1, max: count, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onDone(Math.max(1, Math.min(count, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
        onLayout={(e) => {
          width.value = Math.max(1, e.nativeEvent.layout.width);
        }}
        style={st.row}
      >
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={{ flex: 1, backgroundColor: i < value ? color : C.line }} />
        ))}
      </View>
    </GestureDetector>
  );
}

const st = StyleSheet.create({ row: { height: 44, borderRadius: 14, overflow: 'hidden', flexDirection: 'row', gap: 3 } });
