import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { clock, offTime } from '../charging';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { viewTile } from '../layout';
import { C } from '../theme';
import { Badge } from './Sym';
import { Button, Card } from './ui';

const TIMES: { mins: number; big: string; unit: string }[] = [
  { mins: 15, big: '15', unit: 'min' },
  { mins: 30, big: '30', unit: 'min' },
  { mins: 60, big: '1', unit: 'hour' },
  { mins: 120, big: '2', unit: 'hours' },
];

/** "Start your sleep routine?": turns the sleep light on now, and off when the time is up. */
export default function SleepPanel({ onClose }: { onClose: () => void }) {
  const { layout, byKey, now, sleep, startSleep, addSleep, stopSleep } = useDen();
  const [mins, setMins] = useState(layout.sleep.mins);
  const [busy, setBusy] = useState(false);
  const key = layout.sleep.light;
  const d = key ? byKey.get(key) : undefined;
  const tile = key ? layout.lights.find((t) => t.refs.includes(key)) : undefined;
  const view = tile && !tile.folder ? viewTile(tile, 'lights', byKey) : null;
  const name = view?.name ?? d?.name ?? 'No light picked';

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };

  return (
    <View style={{ gap: 22 }}>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <Badge icon="moon" color="purple" size={64} />
        <Text style={st.title}>{sleep ? 'Good night' : 'Start your sleep routine?'}</Text>
      </View>
      <Card style={st.row}>
        <Badge icon={view?.tile.icon ?? 'pole'} color={view?.tile.color ?? 'orange'} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={st.sub}>{!d ? 'Pick one in Setup' : !d.reachable ? 'No response' : sleep ? (sleep.ok ? 'On' : 'On, without a timer') : 'Turns on now'}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={st.time}>{clock(sleep?.offAt ?? offTime(now, mins))}</Text>
          <Text style={st.sub}>Turns off</Text>
        </View>
      </Card>
      {sleep ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => run(() => addSleep(30))} style={[st.half, { backgroundColor: C.purpleDeep, opacity: busy ? 0.5 : 1 }]}>
            <Text style={[st.halfText, { color: C.purple }]}>+30 min</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              stopSleep();
              onClose();
            }}
            style={[st.half, { backgroundColor: C.card }]}
          >
            <Text style={st.halfText}>Turn off now</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {TIMES.map((t) => {
              const on = t.mins === mins;
              return (
                <Pressable
                  key={t.mins}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.big} ${t.unit}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    haptic.tap();
                    setMins(t.mins);
                  }}
                  style={[st.pick, on && { backgroundColor: C.purpleDeep, borderColor: C.purple }]}
                >
                  <Text style={[st.pickBig, on && { color: C.purple }]}>{t.big}</Text>
                  <Text style={[st.pickUnit, on && { color: C.purple }]}>{t.unit}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ gap: 6 }}>
            <Button label={busy ? 'Starting…' : 'Start sleep routine'} style={{ backgroundColor: C.purple }} disabled={busy || !d} onPress={() => run(() => startSleep(mins))} />
            <Pressable accessibilityRole="button" onPress={onClose} style={{ height: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.sub, fontSize: 16, fontWeight: '600' }}>Not tonight</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  title: { color: C.text, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  name: { color: C.text, fontSize: 16, fontWeight: '600' },
  sub: { color: C.sub, fontSize: 13 },
  time: { color: C.text, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  half: { flex: 1, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  halfText: { color: C.text, fontSize: 16, fontWeight: '600' },
  pick: { flex: 1, height: 84, borderRadius: 18, borderWidth: 2, borderColor: 'transparent', backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pickBig: { color: C.text, fontSize: 26, fontWeight: '700' },
  pickUnit: { color: C.text, fontSize: 13, fontWeight: '600' },
});
