import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Go } from '../../App';
import { clock, duration, minutesFor, offTime } from '../charging';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { COLORS } from '../icons';
import { chargePlugs } from '../layout';
import { openMenu } from '../menu';
import { C } from '../theme';
import type { Charger } from '../types';
import { Ionicons } from '@expo/vector-icons';
import { Badge } from './Sym';
import DragBar from './DragBar';
import { Button, SectionLabel } from './ui';

/** "What are you charging?": the sheet on iPhone, and the left side of the iPad page. */
export default function ChargePanel({ device, go, onStarted, tileColor = C.card }: { device?: string; go: Go; onStarted: (c: Charger, plug: string) => void; tileColor?: string }) {
  const { layout, byKey, charges, battery, now, local, startCharge, starting, edit, say, reach } = useDen();
  const chargers = layout.chargers;
  const plugs = chargePlugs(layout, byKey);
  const [id, setId] = useState(device ?? chargers[0]?.id);
  const [plug, setPlug] = useState<string | null>(local.lastPlug);
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    if (device) setId(device);
  }, [device]);

  const c = chargers.find((x) => x.id === id) ?? chargers[0];
  if (!c) return null;
  const where = plugs.find((p) => p.tile.refs[0] === plug) ?? plugs[0];
  const key = where?.tile.refs[0];
  // The battery starts empty, so a leftover number never looks like a real reading.
  const unset = c.mode === 'level' && level == null;
  const start = Math.min(c.stop - 1, level ?? 0);
  const mins = minutesFor(c, start);
  const about = c.mode === 'auto' && key ? reach(key, c.stop) : null;
  const running = charges.find((x) => x.plug === key);
  const me = battery?.pad ? 'This iPad' : 'This iPhone';

  const pick = (next: Charger) => {
    haptic.tap();
    setId(next.id);
    setLevel(null);
  };
  const move = (from: Charger, by: 1 | -1) =>
    edit((l) => {
      const list = [...l.chargers];
      const i = list.findIndex((x) => x.id === from.id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= list.length) return l;
      [list[i], list[j]] = [list[j], list[i]];
      return { ...l, chargers: list };
    });
  const hold = (x: Charger, i: number) =>
    openMenu(x.name, [
      { label: 'Edit', run: () => go.page({ name: 'charger', id: x.id }) },
      ...(i > 0 ? [{ label: 'Move left', run: () => move(x, -1) }] : []),
      ...(i < chargers.length - 1 ? [{ label: 'Move right', run: () => move(x, 1) }] : []),
    ]);

  const begin = () => {
    if (!key || !where) return say('Pick which outlets are chargers first: hold an outlet, then Edit');
    if (!where.reachable) return say(`${where.name} isn’t responding`);
    haptic.tap();
    startCharge(c, key, start);
    onStarted(c, key);
  };

  return (
    <View style={{ gap: 20 }}>
      <View style={st.grid}>
        {chargers.map((x, i) => {
          const on = x.id === c.id;
          const col = COLORS[x.color] ?? COLORS.blue;
          return (
            <Pressable
              key={x.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => pick(x)}
              onLongPress={() => hold(x, i)}
              delayLongPress={350}
              style={[st.tile, { backgroundColor: on ? col.deep : tileColor, borderColor: on ? col.color : 'transparent' }]}
            >
              <Badge icon={x.icon} color={x.color} />
              <Text style={st.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {x.name}
              </Text>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" onPress={() => go.page({ name: 'charger', id: null })} style={[st.tile, { backgroundColor: tileColor, borderColor: 'transparent' }]}>
          <View style={st.add}>
            <Ionicons name="add" size={22} color={C.sub} />
          </View>
          <Text style={[st.name, { color: C.sub }]}>Add device</Text>
        </Pressable>
      </View>

      <View style={{ gap: 10 }}>
        <SectionLabel>Where</SectionLabel>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {plugs.map((p) => {
            const on = p === where;
            return (
              <Pressable
                key={p.tile.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  haptic.tap();
                  setPlug(p.tile.refs[0]);
                }}
                style={[st.where, { backgroundColor: on ? C.blue : C.line, opacity: p.reachable ? 1 : 0.5 }]}
              >
                <Text style={[st.whereText, on && { color: C.bg }]} numberOfLines={1}>
                  {p.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {running ? (
          <Text style={st.note}>{`${running.name} ${running.name.endsWith('s') ? 'are' : 'is'} charging here. Starting replaces it.`}</Text>
        ) : where && !where.reachable ? (
          <Text style={st.note}>{`${where.name} isn’t responding right now.`}</Text>
        ) : null}
      </View>

      {c.mode !== 'time' ? (
        <View style={{ gap: 8 }}>
          <View style={st.line}>
            <Text style={st.ask}>{c.mode === 'auto' ? me : 'Battery now'}</Text>
            {unset ? <Text style={[st.ask, { color: C.sub, lineHeight: 34 }]}>Set your battery</Text> : <Text style={st.percent}>{c.mode === 'auto' ? (battery && battery.level >= 0 ? `${battery.level}%` : '–') : `${start}%`}</Text>}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ flex: 1 }}>
              <DragBar
                label="Battery now"
                value={c.mode === 'auto' ? Math.max(0, battery?.level ?? 0) : start}
                min={c.mode === 'level' ? 1 : 0}
                max={c.mode === 'auto' ? 100 : c.stop - 1}
                color={C.green}
                stop={c.stop}
                stopColor={C.greenDeep}
                handle={c.mode === 'level'}
                disabled={c.mode === 'auto'}
                onChange={setLevel}
                onDone={() => haptic.tick()}
              />
            </View>
            <View style={st.nub} />
          </View>
          {c.mode === 'level' ? <Text style={[st.small, { fontSize: 13, paddingHorizontal: 4 }]}>Check your battery widget, then drag the bar to match.</Text> : null}
        </View>
      ) : null}

      <View style={{ alignItems: 'center', gap: 2 }}>
        <Text style={st.small}>Turns off at</Text>
        <Text style={st.big}>{unset ? '–:––' : about != null ? `~${clock(about)}` : mins == null ? `${c.stop}%` : clock(offTime(now, mins))}</Text>
        <Text style={st.small}>{unset ? 'Drag the bar first' : about != null ? `About ${c.stop}%, using your automation` : mins == null ? 'Using your automation' : c.mode === 'time' ? `${duration(mins)} from now` : `${duration(mins)} from now, about ${c.stop}%`}</Text>
      </View>

      <Button label={starting ? 'Starting…' : 'Start charging'} kind="go" disabled={!!starting || !plugs.length || unset} onPress={begin} />
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexBasis: '48%', flexGrow: 1, height: 60, borderRadius: 18, borderWidth: 2, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8 },
  name: { flex: 1, color: C.text, fontSize: 14, fontWeight: '600' },
  add: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
  where: { flexGrow: 1, flexBasis: 100, height: 46, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  whereText: { color: C.text, fontSize: 15, fontWeight: '600' },
  note: { color: C.orange, fontSize: 14, paddingHorizontal: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4 },
  ask: { color: C.text, fontSize: 16, fontWeight: '600' },
  percent: { color: C.text, fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  nub: { width: 5, height: 20, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: C.line },
  small: { color: C.sub, fontSize: 15 },
  big: { color: C.text, fontSize: 52, lineHeight: 60, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
});
