import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { Pressable, type ViewStyle } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { MOTION, timing } from '../motion';
import { C } from '../theme';

/** Turns a light on or off. Fades to its color with a soft glow when on, and gives a little when pressed. */
export default function PowerButton({ on, color, label, size = 34, disabled = false, onPress, onHold, style }: { on: boolean; color: string; label: string; size?: number; disabled?: boolean; onPress: () => void; onHold?: () => void; style?: ViewStyle }) {
  const lit = useSharedValue(on ? 1 : 0);
  const down = useSharedValue(0);
  useEffect(() => {
    lit.value = withTiming(on ? 1 : 0, timing(MOTION.base));
  }, [on, lit]);
  const look = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(lit.value, [0, 1], ['#262C36', color]),
    shadowOpacity: lit.value * 0.45,
    transform: [{ scale: 1 - down.value * 0.14 }],
  }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onHold}
      delayLongPress={350}
      onPressIn={() => {
        down.value = withTiming(1, timing(MOTION.fast));
      }}
      onPressOut={() => {
        down.value = withTiming(0, timing(MOTION.fast));
      }}
      style={[{ alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', shadowColor: color, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } }, look]}>
        <Ionicons name="power" size={Math.round(size * 0.55)} color={on ? C.bg : C.sub} />
      </Animated.View>
    </Pressable>
  );
}
