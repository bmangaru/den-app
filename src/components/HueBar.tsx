import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { paint } from '../color';
import { clamp } from '../motion';
import { C } from '../theme';

const STOPS = [0, 60, 120, 180, 240, 300, 360];

/** Every color in a row. Drag or tap to pick one; each light has a white mark where its color is. */
export default function HueBar({ hues, onChange, onDone, height = 44, disabled = false }: { hues: number[]; onChange: (h: number) => void; onDone: (h: number) => void; height?: number; disabled?: boolean }) {
  const [w, setW] = useState(300);
  const width = useSharedValue(300);
  const last = useSharedValue(-1);

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      const h = Math.round(clamp(e.x / width.value, 0, 1) * 359);
      if (h !== last.value) {
        last.value = h;
        scheduleOnRN(onChange, h);
      }
    })
    .onEnd((e) => {
      scheduleOnRN(onDone, Math.round(clamp(e.x / width.value, 0, 1) * 359));
    });
  const tap = Gesture.Tap()
    .enabled(!disabled)
    .onEnd((e) => {
      scheduleOnRN(onDone, Math.round(clamp(e.x / width.value, 0, 1) * 359));
    });

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Color"
        accessibilityValue={{ min: 0, max: 359, now: Math.round(hues[0] ?? 0) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onDone(Math.round(((hues[0] ?? 0) + (e.nativeEvent.actionName === 'increment' ? 20 : 340)) % 360))}
        onLayout={(e) => {
          width.value = Math.max(1, e.nativeEvent.layout.width);
          setW(Math.max(1, e.nativeEvent.layout.width));
        }}
        style={{ height, borderRadius: 14, overflow: 'hidden', backgroundColor: C.line, opacity: disabled ? 0.4 : 1 }}
      >
        <Svg width={w} height={height}>
          <Defs>
            <LinearGradient id="wheel" x1="0" y1="0" x2="1" y2="0">
              {STOPS.map((h) => (
                <Stop key={h} offset={h / 360} stopColor={paint({ h, s: 100 })!} />
              ))}
            </LinearGradient>
          </Defs>
          <Rect width={w} height={height} fill="url(#wheel)" />
        </Svg>
        {hues.map((h, i) => (
          <View key={i} style={[st.mark, { left: Math.max(4, Math.min(w - 12, (h / 359) * w - 4)) }]} />
        ))}
      </View>
    </GestureDetector>
  );
}

const st = StyleSheet.create({
  mark: { position: 'absolute', top: 5, bottom: 5, width: 8, borderRadius: 4, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: C.bg },
});
