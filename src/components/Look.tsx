import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import * as haptic from '../haptics';
import { type ColorKey, COLORS, type IconKey, ICONS } from '../icons';
import { C } from '../theme';
import { Badge, Sym } from './Sym';
import { SectionLabel } from './ui';

/** Name, icon and color: the top of both editors. */
export default function Look({
  name,
  placeholder,
  icon,
  color,
  icons,
  onName,
  onIcon,
  onColor,
}: {
  name: string;
  placeholder: string;
  icon: IconKey;
  color: ColorKey;
  icons: IconKey[];
  onName: (v: string) => void;
  onIcon: (v: IconKey) => void;
  onColor: (v: ColorKey) => void;
}) {
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Badge icon={icon} color={color} size={64} />
        <TextInput accessibilityLabel="Name" value={name} onChangeText={onName} placeholder={placeholder} placeholderTextColor="#6B7482" style={st.input} returnKeyType="done" maxLength={24} />
      </View>
      <View style={{ gap: 10 }}>
        <SectionLabel>Icon</SectionLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -4 }}>
          {icons.map((k) => {
            const on = k === icon;
            return (
              <View key={k} style={{ width: '16.66%', padding: 4 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={ICONS[k].label}
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    haptic.tick();
                    onIcon(k);
                  }}
                  style={[st.icon, on && { backgroundColor: COLORS[color].color }]}
                >
                  <Sym icon={k} size={24} color={on ? C.bg : C.faint} />
                </Pressable>
              </View>
            );
          })}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        <SectionLabel>Color</SectionLabel>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {(Object.keys(COLORS) as ColorKey[]).map((k) => (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={COLORS[k].label}
              accessibilityState={{ selected: k === color }}
              onPress={() => {
                haptic.tick();
                onColor(k);
              }}
              style={[st.ring, { borderColor: k === color ? C.text : 'transparent' }]}
            >
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: COLORS[k].color }} />
            </Pressable>
          ))}
        </View>
      </View>
    </>
  );
}

const st = StyleSheet.create({
  input: { flex: 1, minWidth: 0, height: 52, borderRadius: 14, backgroundColor: C.card, color: C.text, fontSize: 18, fontWeight: '600', paddingHorizontal: 14 },
  icon: { height: 48, borderRadius: 14, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 46, height: 46, borderRadius: 23, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
});
