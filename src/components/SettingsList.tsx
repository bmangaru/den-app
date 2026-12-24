import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C } from '../theme';

/** A grouped list like iOS Settings: a small label, then rows in one rounded card. */
export function Group({ label, note, children }: { label?: string; note?: string; children: React.ReactNode }) {
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={st.label}>{label}</Text> : null}
      <View style={st.card}>
        {rows.map((r, i) => (
          <View key={i}>
            {i > 0 ? <View style={st.divider} /> : null}
            {r}
          </View>
        ))}
      </View>
      {note ? <Text style={st.note}>{note}</Text> : null}
    </View>
  );
}

/** A colored square with an icon, the row's title (and line under it), and a value or anything on the right. */
export function Row({
  icon,
  color,
  bg,
  title,
  sub,
  value,
  right,
  onPress,
  danger,
  leading,
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  color?: string;
  bg?: string;
  title: string;
  sub?: string;
  value?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  leading?: React.ReactNode;
}) {
  const body = (
    <>
      {leading ??
        (icon ? (
          <View style={[st.tile, { backgroundColor: bg ?? C.line }]}>
            <Ionicons name={icon} size={17} color={color ?? C.text} />
          </View>
        ) : null)}
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[st.title, danger && { color: C.red }]} numberOfLines={1}>
          {title}
        </Text>
        {sub?.includes('\n')
          ? sub.split('\n').map((line, i) => (
              <Text key={i} style={[st.sub, i > 0 && { fontSize: 12 }]} numberOfLines={1}>
                {line}
              </Text>
            ))
          : sub ? (
              <Text style={st.sub} numberOfLines={2}>
                {sub}
              </Text>
            ) : null}
      </View>
      {right}
      {value ? (
        <Text style={st.value} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {onPress && !right ? <Ionicons name="chevron-forward" size={16} color="#6B7482" /> : null}
    </>
  );
  if (!onPress) return <View style={st.row}>{body}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.row, pressed && { backgroundColor: '#20262F' }]} accessibilityRole="button">
      {body}
    </Pressable>
  );
}

const st = StyleSheet.create({
  label: { color: C.sub, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, paddingHorizontal: 4 },
  note: { color: '#6B7482', fontSize: 12, lineHeight: 17, paddingHorizontal: 4 },
  card: { backgroundColor: C.card, borderRadius: 14, overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#2A313B', marginLeft: 56 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14, paddingVertical: 8 },
  tile: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 16 },
  sub: { color: C.sub, fontSize: 13 },
  value: { color: C.sub, fontSize: 15, maxWidth: 160 },
});
