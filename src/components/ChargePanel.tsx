import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Go } from '../../App';
import { clock, duration, minutesFor, offTime } from '../charging';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { COLORS } from '../icons';
import { chargePlugs, type TileView } from '../layout';
import { openMenu } from '../menu';
import { keypadIn, listEnter } from '../motion';
import { type Key, press, startTyping, type Typing } from '../numpad';
import { C } from '../theme';
import type { Charger } from '../types';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Sym } from './Sym';
import DragBar from './DragBar';
import NumberPad from './NumberPad';
import { SectionLabel } from './ui';

/** "What are you charging?": the sheet on iPhone, and the left side of the iPad page. */
export default function ChargePanel({ device, go, onStarted, tileColor = C.card, inline = false, tight = false }: { /** Two things are already charging, so save some height. */ tight?: boolean; /** Part of the iPad page, not a sheet. */ inline?: boolean; device?: string; go: Go; onStarted: (c: Charger, plug: string) => void; tileColor?: string }) {
  const { layout, byKey, charges, battery, now, startCharge, starting, edit, say, reach } = useDen();
  const chargers = layout.chargers;
  const plugs = chargePlugs(layout, byKey);
  const [id, setId] = useState(device ?? chargers[0]?.id);
  const [level, setLevel] = useState<number | null>(null);
  // Set while the number pad is open.
  const [typing, setTyping] = useState<Typing | null>(null);
  const live = useRef<Typing | null>(null);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!device) return;
    setId(device);
    setLevel(null);
    setTyping(null);
  }, [device]);

  const c = chargers.find((x) => x.id === id) ?? chargers[0];
  if (!c) return null;
  // The battery starts empty, so a leftover number never looks like a real reading.
  const unset = c.mode === 'level' && level == null;
  const past = c.mode === 'level' && level != null && level >= c.stop;
  const start = level ?? 0;
  const mins = minutesFor(c, start);
  const good = !unset && !past;
  const pad = c.mode === 'level' ? typing : null;
  const snug = tight || (inline && !!pad && charges.length > 0);
  // No room for both, so the devices wait until you're done typing.
  const alone = tight && !!pad;
  const under = unset ? 'Set your battery first' : past ? `Already at ${c.stop}% or more` : mins == null ? 'Using your automation' : c.mode === 'time' ? `${duration(mins)} from now` : `${duration(mins)} from now, about ${c.stop}%`;
  const me = battery?.pad ? 'This iPad' : 'This iPhone';

  const pick = (next: Charger) => {
    haptic.tap();
    setId(next.id);
    setLevel(null);
    setTyping(null);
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

  // Every key builds on the one before, even when two land before the next redraw.
  const type = (next: Typing | null) => {
    live.current = next;
    setTyping(next);
  };
  const key = (k: Key) => {
    if (!live.current) return;
    const p = press(live.current, k, c.stop - 1);
    type(p.typing);
    setLevel(p.value);
  };

  /** Tapping a room starts it there, so there's no room picked for you to miss. */
  const begin = (p: TileView) => {
    const plug = p.tile.refs[0];
    if (!p.reachable) return say(`${p.name} isn’t responding`);
    haptic.tap();
    startCharge(c, plug, start);
    if (inline) setLevel(null);
    onStarted(c, plug);
  };

  return (
    <View style={{ gap: inline ? (snug ? 12 : 16) : 20 }}>
      {alone ? null : <View style={st.grid}>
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
              style={[st.tile, snug && { height: 52 }, { backgroundColor: on ? col.deep : tileColor, borderColor: on ? col.color : 'transparent' }]}
            >
              <Badge icon={x.icon} color={x.color} />
              <Text style={st.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {x.name}
              </Text>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" onPress={() => go.page({ name: 'charger', id: null })} style={[st.tile, snug && { height: 52 }, { backgroundColor: tileColor, borderColor: 'transparent' }]}>
          <View style={st.add}>
            <Ionicons name="add" size={22} color={C.sub} />
          </View>
          <Text style={[st.name, { color: C.sub }]}>Add device</Text>
        </Pressable>
      </View>}

      {c.mode !== 'time' ? (
        <View style={{ gap: 8 }}>
          <View style={st.line}>
            <Text style={st.ask}>{c.mode === 'auto' ? me : alone ? c.name : 'Battery now'}</Text>
            {c.mode === 'auto' ? (
              <Text style={st.percent}>{battery && battery.level >= 0 ? `${battery.level}%` : '–'}</Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Type your battery"
                accessibilityValue={{ text: unset ? 'empty' : `${start}%` }}
                onPress={() => {
                  haptic.tap();
                  if (!pad) type(startTyping(level));
                }}
                style={[st.field, !!pad && st.fieldOn]}
              >
                {!pad && unset ? (
                  <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Set your battery</Text>
                ) : (
                  <>
                    <Text style={[st.percent, !!pad?.fresh && { color: C.sub }]}>{pad ? pad.buf : start}</Text>
                    {pad ? <View style={st.caret} /> : null}
                    <Text style={st.sign}>%</Text>
                  </>
                )}
              </Pressable>
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ flex: 1 }}>
              <DragBar
                label="Battery now"
                height={inline ? 48 : 56}
                value={c.mode === 'auto' ? Math.max(0, battery?.level ?? 0) : start}
                min={c.mode === 'level' ? 1 : 0}
                max={c.mode === 'auto' ? 100 : c.stop - 1}
                color={C.green}
                stop={c.stop}
                stopColor={C.greenDeep}
                handle={c.mode === 'level'}
                disabled={c.mode === 'auto'}
                onChange={(v) => {
                  setLevel(v);
                  if (live.current && pad) type(startTyping(v));
                }}
                onDone={() => haptic.tick()}
              />
            </View>
            <View style={st.nub} />
          </View>
          {unset && !pad && !tight ? <Text style={[st.small, { fontSize: 13, paddingHorizontal: 4 }]}>Check your battery widget, then type it or drag the bar.</Text> : null}
        </View>
      ) : null}

      {pad ? (
        <Animated.View entering={inline ? listEnter : keypadIn} style={[st.pad, inline && { marginHorizontal: -16 }, { marginBottom: inline ? -16 : -(Math.max(20, insets.bottom) + 8), paddingBottom: inline ? (snug ? 4 : 12) : Math.max(20, insets.bottom) + 4 }]}>
          <NumberPad
            hint={unset ? 'Check your battery widget' : past ? `Already at ${c.stop}% or more` : `Off at ${clock(offTime(now, mins!))}, ${duration(mins!)} from now`}
            warn={past}
            next={good}
            onKey={key}
            onNext={() => type(null)}
            onHide={() => {
              haptic.tap();
              type(null);
            }}
          />
        </Animated.View>
      ) : (
        <>
          <View style={inline ? st.flat : { alignItems: 'center', gap: 2 }}>
            {inline ? (
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.ask}>Turns off at</Text>
                <Text style={[st.small, { fontSize: 13 }, past && { color: C.orange }]}>{under}</Text>
              </View>
            ) : (
              <Text style={st.small}>Turns off at</Text>
            )}
            <Text style={[st.big, inline && { fontSize: 40, lineHeight: 46 }]}>{!good ? '–:––' : mins == null ? `${c.stop}%` : clock(offTime(now, mins))}</Text>
            {inline ? null : <Text style={[st.small, past && { color: C.orange }]}>{under}</Text>}
          </View>

          <View style={{ gap: 10 }}>
            <SectionLabel>{good ? 'Tap a room to start' : 'Then tap a room'}</SectionLabel>
            {!plugs.length ? <Text style={st.note}>Pick which outlets are chargers first: hold an outlet, then Edit.</Text> : null}
            <View style={st.grid}>
              {plugs.map((p) => {
                const at = p.tile.refs[0];
                const running = charges.find((x) => x.plug === at);
                const about = c.mode === 'auto' ? reach(at, c.stop) : null;
                const line = starting === at ? 'Starting…' : !p.reachable ? 'No response' : running && !running.other && running.chargerId === c.id && c.mode === 'auto' ? 'Charging now' : running ? `Replaces ${running.name}` : about != null ? `Off at ~${clock(about)}` : 'Start charging';
                const off = !good || !!starting;
                return (
                  <Pressable
                    key={p.tile.id}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: off }}
                    accessibilityLabel={`Charge ${c.name} in ${p.name}. ${line}`}
                    disabled={off}
                    onPress={() => begin(p)}
                    style={({ pressed }) => [st.room, inline && st.roomFlat, inline && tight && { height: 60 }, { backgroundColor: (COLORS[p.tile.color] ?? COLORS.blue).color, opacity: off || !p.reachable ? 0.4 : pressed ? 0.8 : 1 }]}
                  >
                    <Sym icon={p.tile.icon} size={34} color={C.bg} />
                    <View style={{ flexShrink: 1 }}>
                      <Text style={st.roomName} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={st.roomLine} numberOfLines={1}>
                        {line}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexBasis: '48%', flexGrow: 1, height: 60, borderRadius: 18, borderWidth: 2, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8 },
  name: { flex: 1, color: C.text, fontSize: 14, fontWeight: '600' },
  add: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
  room: { flexBasis: '48%', flexGrow: 1, height: 104, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, justifyContent: 'space-between', alignItems: 'flex-start' },
  roomFlat: { height: 68, paddingVertical: 0, flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'center', gap: 10 },
  flat: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  roomName: { color: C.bg, fontSize: 18, fontWeight: '700' },
  roomLine: { color: C.bg, fontSize: 13, fontWeight: '600' },
  pad: { marginHorizontal: -20, paddingHorizontal: 8, backgroundColor: '#171B21', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#2A313B' },
  field: { height: 44, minWidth: 84, paddingHorizontal: 12, borderRadius: 10, borderWidth: 2, borderColor: 'transparent', backgroundColor: C.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  fieldOn: { backgroundColor: '#16233A', borderColor: '#4C8DF6' },
  caret: { width: 2, height: 24, backgroundColor: '#4C8DF6' },
  sign: { color: C.sub, fontSize: 18, fontWeight: '700' },
  note: { color: C.orange, fontSize: 14, paddingHorizontal: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, paddingLeft: 4 },
  ask: { color: C.text, fontSize: 16, fontWeight: '600' },
  percent: { color: C.text, fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  nub: { width: 5, height: 20, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: C.line },
  small: { color: C.sub, fontSize: 15 },
  big: { color: C.text, fontSize: 52, lineHeight: 60, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
});
