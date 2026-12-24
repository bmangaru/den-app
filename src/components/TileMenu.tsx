import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Go } from '../../App';
import { clock, offTime } from '../charging';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { patchTile, type TileView } from '../layout';
import { C } from '../theme';
import { Card, Divider, SectionLabel } from './ui';

const TIMES = [
  { mins: 15, big: '15', unit: 'min' },
  { mins: 30, big: '30', unit: 'min' },
  { mins: 60, big: '1', unit: 'hour' },
  { mins: 120, big: '2', unit: 'hours' },
];

/** What holding a tile opens: its off timer first, then the tile itself. */
export default function TileMenu({ view, go, onClose }: { view: TileView; go: Go; onClose: () => void }) {
  const { edit, say, offAt, turnOffAt, cancelOff, timing } = useDen();
  const { section, tile } = view;
  const off = offAt(view);
  const busy = timing === tile.id;

  return (
    <View style={{ gap: 20 }}>
      <View style={st.head}>
        <Text style={st.title} numberOfLines={1}>
          {view.name}
        </Text>
        <Text style={{ color: C.sub, fontSize: 15 }}>{view.sub}</Text>
      </View>

      {section === 'lights' && view.reachable ? (
        <View style={{ gap: 10 }}>
          <SectionLabel>Turn off in</SectionLabel>
          {off && !busy ? (
            <View style={st.running}>
              <Text style={st.off}>{`Off at ${clock(off)}`}</Text>
              <Pressable accessibilityRole="button" onPress={() => turnOffAt(view, offTime(off, 30))} style={st.more}>
                <Text style={[st.text, { color: C.bg, fontSize: 15 }]}>+30 min</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => cancelOff(view)} style={st.cancel}>
                <Text style={[st.text, { fontSize: 15 }]}>Cancel</Text>
              </Pressable>
            </View>
          ) : busy ? (
            <View style={[st.running, { justifyContent: 'center' }]}>
              <Text style={st.off}>Saving the timer…</Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {TIMES.map((t) => (
                <Pressable key={t.mins} accessibilityRole="button" accessibilityLabel={`Turn off in ${t.big} ${t.unit}`} disabled={!!timing} onPress={() => turnOffAt(view, offTime(Date.now(), t.mins))} style={({ pressed }) => [st.time, pressed && { backgroundColor: C.orangeDeep }]}>
                  <Text style={{ color: C.text, fontSize: 20, fontWeight: '700' }}>{t.big}</Text>
                  <Text style={{ color: C.sub, fontSize: 13 }}>{t.unit}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <SectionLabel>Tile</SectionLabel>
        <Card>
          <Pressable accessibilityRole="button" onPress={() => go.move(tile.id)} style={st.row}>
            <Ionicons name="move-outline" size={20} color={C.text} />
            <Text style={st.text}>Move</Text>
          </Pressable>
          <Divider />
          <Pressable accessibilityRole="button" onPress={() => go.page({ name: 'tile', id: tile.id, section })} style={st.row}>
            <Ionicons name="pencil-outline" size={20} color={C.text} />
            <Text style={st.text}>{tile.folder ? `Edit name, icon and ${section}` : 'Edit name and icon'}</Text>
          </Pressable>
          <Divider />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptic.tick();
              edit((l) => patchTile(l, tile.id, { hidden: true }));
              onClose();
              say(`${view.name} is hidden. Bring it back in Setup.`, true);
            }}
            style={st.row}
          >
            <Ionicons name="eye-off-outline" size={20} color={C.text} />
            <Text style={st.text}>Hide from Home</Text>
          </Pressable>
        </Card>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  title: { flex: 1, color: C.text, fontSize: 24, fontWeight: '700' },
  text: { color: C.text, fontSize: 16, fontWeight: '600' },
  time: { flex: 1, height: 64, borderRadius: 16, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  running: { height: 64, borderRadius: 16, backgroundColor: C.orangeDeep, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 16, paddingRight: 8 },
  off: { flex: 1, color: C.orange, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  more: { height: 48, borderRadius: 12, backgroundColor: C.orange, paddingHorizontal: 14, justifyContent: 'center' },
  cancel: { height: 48, paddingHorizontal: 10, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 54, paddingHorizontal: 16 },
});
