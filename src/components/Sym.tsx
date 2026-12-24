import { Ionicons } from '@expo/vector-icons';
import { SymbolView } from 'expo-symbols';
import React from 'react';
import { Platform, View } from 'react-native';
import { COLORS, type ColorKey, type IconKey, ICONS } from '../icons';
import { C } from '../theme';

/** One of Den's icons: Apple's own symbol on iPhone and iPad. */
export function Sym({ icon, size = 22, color = C.text }: { icon: IconKey; size?: number; color?: string }) {
  const i = ICONS[icon] ?? ICONS.bulb;
  if (Platform.OS !== 'ios') return <Ionicons name={i.ion as any} size={size} color={color} />;
  // Symbols come in all shapes, so each one sits in the same square.
  return <SymbolView name={i.sf} size={size} tintColor={color} weight="medium" resizeMode="scaleAspectFit" style={{ width: size, height: size }} />;
}

/** The round badge used everywhere. Gray when `off`. */
export function Badge({ icon, color, size = 40, off = false }: { icon: IconKey; color: ColorKey; size?: number; off?: boolean }) {
  const c = COLORS[color] ?? COLORS.blue;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: off ? C.line : c.color }}>
      <Sym icon={icon} size={Math.round(size * 0.55)} color={off ? C.sub : C.bg} />
    </View>
  );
}
