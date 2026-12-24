import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as haptic from '../haptics';
import type { Key } from '../numpad';
import { C } from '../theme';

const BLUE = '#1F6FEB';

/** Lift's number pad, for a battery: digits, ⌫, hide, − / + 1%, and Next. */
export default function NumberPad({ hint, warn, next, onKey, onNext, onHide }: { hint: string; warn: boolean; /** Next works. */ next: boolean; onKey: (k: Key) => void; onNext: () => void; onHide: () => void }) {
  const key = (k: Key) => {
    haptic.tap();
    onKey(k);
  };
  return (
    <View>
      <View style={st.strip}>
        <Text style={st.flow}>
          BATTERY<Text style={{ color: C.text }}>{' → ROOM'}</Text>
        </Text>
        <Text style={[st.hint, warn && { color: C.orange, fontWeight: '600' }]} numberOfLines={1}>
          {hint}
        </Text>
      </View>
      <View style={{ gap: 6 }}>
        <View style={st.row}>
          <Digit d="1" onKey={key} />
          <Digit d="2" onKey={key} />
          <Digit d="3" onKey={key} />
          <Pressable onPress={onHide} style={({ pressed }) => [st.key, st.side, pressed && st.pressed]} accessibilityRole="button" accessibilityLabel="Hide keypad">
            <Ionicons name="chevron-down" size={24} color="#C3CAD5" />
          </Pressable>
        </View>
        <View style={st.row}>
          <Digit d="4" onKey={key} />
          <Digit d="5" onKey={key} />
          <Digit d="6" onKey={key} />
          <Step dir={-1} onKey={key} />
        </View>
        <View style={st.row}>
          <Digit d="7" onKey={key} />
          <Digit d="8" onKey={key} />
          <Digit d="9" onKey={key} />
          <Step dir={1} onKey={key} />
        </View>
        <View style={st.row}>
          <View style={[st.key, { backgroundColor: '#1F242C' }]} />
          <Digit d="0" onKey={key} />
          <Pressable onPress={() => key({ back: true })} style={({ pressed }) => [st.key, pressed && st.pressed]} accessibilityRole="button" accessibilityLabel="Delete">
            <Ionicons name="backspace-outline" size={26} color={C.text} />
          </Pressable>
          <Pressable
            disabled={!next}
            onPress={() => {
              haptic.tap();
              onNext();
            }}
            style={({ pressed }) => [st.key, st.side, { backgroundColor: BLUE, opacity: !next ? 0.45 : pressed ? 0.8 : 1 }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !next }}
            accessibilityLabel="Next"
          >
            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800' }}>Next</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function Digit({ d, onKey }: { d: string; onKey: (k: Key) => void }) {
  return (
    <Pressable onPress={() => onKey({ digit: d })} style={({ pressed }) => [st.key, pressed && st.pressed]} accessibilityRole="button" accessibilityLabel={d}>
      <Text style={st.digit}>{d}</Text>
    </Pressable>
  );
}

function Step({ dir, onKey }: { dir: 1 | -1; onKey: (k: Key) => void }) {
  return (
    <Pressable onPress={() => onKey({ step: dir })} style={({ pressed }) => [st.key, st.side, pressed && st.pressed]} accessibilityRole="button" accessibilityLabel={dir > 0 ? 'Plus 1 percent' : 'Minus 1 percent'}>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>{dir > 0 ? '+1%' : '−1%'}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  strip: { height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 6 },
  flow: { color: '#6EA8FF', fontSize: 13, fontWeight: '700', letterSpacing: 0.4 },
  hint: { flexShrink: 1, color: C.sub, fontSize: 13, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', gap: 6 },
  key: { flexGrow: 1, flexShrink: 1, flexBasis: 0, height: 52, borderRadius: 10, backgroundColor: '#2A303A', alignItems: 'center', justifyContent: 'center' },
  side: { flexGrow: 0, flexShrink: 0, flexBasis: 96, backgroundColor: '#222832' },
  pressed: { backgroundColor: '#3A424E' },
  digit: { color: C.text, fontSize: 24, fontWeight: '500' },
});
