import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { tap } from '../haptics';
import { C } from '../theme';

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <Text style={s.section}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Divider() {
  return <View style={s.divider} />;
}

/** Large bold page title with the round gear (Setup) on the right, like Commute. */
export function PageHeader({ title, onSetup, right }: { title: string; onSetup?: () => void; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ color: C.text, fontSize: 34, fontWeight: '700' }}>{title}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {right}
        {onSetup ? <IconButton name="settings-outline" label="Setup" onPress={onSetup} /> : null}
      </View>
    </View>
  );
}

export function IconButton({
  name,
  label,
  onPress,
}: {
  name: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s.iconBtn} hitSlop={6}>
      <Ionicons name={name} size={20} color={C.text} />
    </Pressable>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={[s.chip, selected && { backgroundColor: C.blue }]}
    >
      <Text style={[s.chipText, selected && { color: C.bg }]}>{label}</Text>
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  style,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'go';
  style?: ViewStyle;
  disabled?: boolean;
}) {
  const bg = kind === 'primary' ? C.blue : kind === 'go' ? C.green : C.card;
  const fg = kind === 'primary' || kind === 'go' ? C.bg : kind === 'danger' ? C.red : C.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[s.button, { backgroundColor: bg, opacity: disabled ? 0.4 : 1 }, style]}
    >
      <Text style={[s.buttonText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput placeholderTextColor="#6B7482" style={s.input} {...props} />
    </View>
  );
}

export const s = StyleSheet.create({
  section: {
    fontSize: 13,
    color: C.sub,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginLeft: 4,
  },
  card: { backgroundColor: C.card, borderRadius: 18 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#333A46', marginLeft: 16 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: C.line },
  chipText: { color: C.text, fontSize: 14, fontWeight: '600' },
  button: { height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  fieldLabel: { color: C.sub, fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: C.card,
    color: C.text,
    fontSize: 16,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 52 },
  rowText: { color: C.text, fontSize: 16 },
  rowSub: { color: C.sub, fontSize: 13 },
});

/** Top row of a full-screen page: round back button, a title, and anything on the right. */
export function TopBar({ onBack, title, right, backIcon = 'chevron-back' }: { onBack: () => void; title?: string; right?: React.ReactNode; backIcon?: React.ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 8, minHeight: 60 }}>
      <IconButton name={backIcon} label="Back" onPress={onBack} />
      <Text style={{ flex: 1, color: C.text, fontSize: 17, fontWeight: '700', textAlign: 'center' }} numberOfLines={1}>
        {title ?? ''}
      </Text>
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

/** A small number with a label under it, for summaries ("48 min", "TIME"). */
export function Stat({ value, label, color = C.text }: { value: string; label: string; color?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ color, fontSize: 20, fontWeight: '700' }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={{ color: C.sub, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 }}>{label}</Text>
    </View>
  );
}

/** Pill-shaped small action, used in headers ("Finish"). */
export function Pill({ label, onPress, color = C.green, textColor = C.bg }: { label: string; onPress: () => void; color?: string; textColor?: string }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={{ backgroundColor: color, borderRadius: 999, paddingHorizontal: 16, height: 36, justifyContent: 'center' }}>
      <Text style={{ color: textColor, fontSize: 15, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}
