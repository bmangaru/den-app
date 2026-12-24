import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Go } from '../../App';
import ChargePanel, { chargeLine } from '../components/ChargePanel';
import DragBar from '../components/DragBar';
import { Badge } from '../components/Sym';
import { Button, Card, PageHeader, SectionLabel } from '../components/ui';
import { clock, duration, levelNow, minsLeft } from '../charging';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { COLORS } from '../icons';
import { moveTile, patchTile, type TileView, viewSection } from '../layout';
import { type MenuItem, openMenu } from '../menu';
import { listEnter, listExit, listLayout } from '../motion';
import { C } from '../theme';
import type { Charge, Charger, Section } from '../types';

const GAP = 8;

/** Everything on one page: what's charging, outlets, lights. Side by side on a wide iPad. */
export default function HomeScreen({ go, onStarted }: { go: Go; onStarted: (c: Charger, plug: string) => void }) {
  const den = useDen();
  const { snap, layout, byKey } = den;
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= 900;
  const edge = wide ? 36 : 20;
  const page = wide ? width - edge * 2 : Math.min(width - edge * 2, 760);

  const ready = snap.status === 'ready';
  const outlets = viewSection(layout, 'outlets', byKey);
  const lights = viewSection(layout, 'lights', byKey);

  const header = <PageHeader title="Home" onSetup={() => go.page({ name: 'setup' })} />;
  if (!ready)
    return (
      <View style={{ flex: 1, paddingTop: insets.top + 8, paddingHorizontal: edge, gap: 16 }}>
        {header}
        <NotReady />
      </View>
    );

  const top = (
    <>
      {snap.hub !== 'connected' ? <Text style={st.warn}>Your Apple TV isn’t connected as a home hub, so off timers may not run.</Text> : null}
      <Running go={go} wide={wide} />
    </>
  );

  if (wide) {
    const left = 400;
    const right = page - left - 28;
    return (
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: edge, gap: 24 }}>
        {header}
        <View style={{ flexDirection: 'row', gap: 28, alignItems: 'flex-start' }}>
          <View style={{ width: left, gap: 20 }}>
            {top}
            <View style={{ gap: GAP }}>
              <SectionLabel>Charge</SectionLabel>
              <Card style={{ padding: 20 }}>
                <ChargePanel go={go} onStarted={onStarted} tileColor="#20262F" />
              </Card>
            </View>
          </View>
          <View style={{ flex: 1, gap: 24 }}>
            <Tiles section="lights" views={lights} width={right} columns={3} gap={14} cards go={go} />
            <Tiles section="outlets" views={outlets} width={right} columns={3} gap={14} go={go} />
          </View>
        </View>
      </ScrollView>
    );
  }

  const columns = page > 560 ? 3 : 2;
  return (
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, gap: 16, width: page, alignSelf: 'center' }}>
      {header}
      {top}
      <Tiles section="outlets" views={outlets} width={page} columns={columns} gap={GAP} go={go} />
      <Tiles section="lights" views={lights} width={page} columns={columns} gap={GAP} go={go} />
    </ScrollView>
  );
}

function NotReady() {
  const { snap, refresh } = useDen();
  if (snap.status === 'loading')
    return (
      <View style={{ paddingTop: 80, alignItems: 'center', gap: 14 }}>
        <ActivityIndicator color={C.sub} />
        <Text style={{ color: C.sub, fontSize: 15 }}>Connecting to Apple Home</Text>
      </View>
    );
  const denied = snap.status === 'denied';
  return (
    <Card style={{ padding: 20, gap: 14 }}>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>{denied ? 'Den can’t see your home yet' : snap.status === 'noHome' ? 'No home found' : 'Apple Home isn’t in this build'}</Text>
      <Text style={{ color: C.sub, fontSize: 15, lineHeight: 21 }}>
        {denied ? 'Turn on Home Data for Den in Settings, then come back.' : snap.status === 'noHome' ? 'Set up a home in Apple’s Home app first. Your lights and outlets will show up here.' : 'Den needs a newer build from TestFlight.'}
      </Text>
      {denied ? <Button label="Open Settings" onPress={() => Linking.openSettings()} /> : <Button label="Try again" kind="secondary" style={{ backgroundColor: C.line }} onPress={refresh} />}
    </Card>
  );
}

/** What's charging, and the sleep light. */
function Running({ go, wide }: { go: Go; wide: boolean }) {
  const { charges, sleep, layout, byKey, stopCharge } = useDen();
  const key = layout.sleep.light ?? '';
  const lamp = layout.lights.find((t) => !t.folder && t.refs.includes(key))?.name ?? byKey.get(key)?.name ?? 'Light on';
  const empty = !charges.length && !sleep;
  if (wide && empty) return null;
  return (
    <View style={{ gap: GAP }}>
      <View style={st.head}>
        <SectionLabel>Charging</SectionLabel>
        {!wide ? (
          <Pressable accessibilityRole="button" hitSlop={10} onPress={() => go.sheet({ name: 'charge' })}>
            <Text style={st.link}>Charge something</Text>
          </Pressable>
        ) : null}
      </View>
      <Card>
        {empty ? (
          <Pressable accessibilityRole="button" onPress={() => go.sheet({ name: 'charge' })} style={st.empty}>
            <View style={st.bolt}>
              <Ionicons name="flash" size={20} color={C.sub} />
            </View>
            <Text style={{ flex: 1, color: C.sub, fontSize: 16 }}>Nothing charging</Text>
            <Ionicons name="chevron-forward" size={16} color="#6B7482" />
          </Pressable>
        ) : null}
        {charges.map((c, i) => (
          <Animated.View key={c.plug} entering={listEnter} exiting={listExit}>
            {i > 0 ? <View style={st.divider} /> : null}
            <ChargeRow c={c} onPress={() => openMenu(c.name, [{ label: 'Stop charging', danger: true, run: () => stopCharge(c.plug) }])} />
          </Animated.View>
        ))}
        {sleep ? (
          <Animated.View entering={listEnter} exiting={listExit}>
            {charges.length ? <View style={st.divider} /> : null}
            <Pressable accessibilityRole="button" onPress={() => go.sheet({ name: 'sleep' })} style={st.row}>
              <Badge icon="moon" color="purple" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.name}>Sleep routine</Text>
                <Text style={st.sub}>{lamp}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text style={st.value}>{`Off at ${clock(sleep.offAt)}`}</Text>
                {!sleep.ok ? <Text style={[st.sub, { color: C.orange }]}>No timer</Text> : null}
              </View>
            </Pressable>
          </Animated.View>
        ) : null}
      </Card>
    </View>
  );
}

function ChargeRow({ c, onPress }: { c: Charge; onPress: () => void }) {
  const { battery, now, layout, byKey, starting } = useDen();
  const where = layout.outlets.find((t) => t.refs.includes(c.plug))?.name ?? byKey.get(c.plug)?.name ?? '';
  const level = levelNow(c, now);
  const auto = c.mode === 'auto';
  const busy = starting === c.plug;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={st.row}>
      <Badge icon={c.icon} color={c.color} />
      <View style={{ flex: 1, gap: level != null ? 8 : 2 }}>
        <View style={st.between}>
          <Text style={[st.name, { flex: 1 }]} numberOfLines={1}>
            {c.name}
          </Text>
          <Text style={st.value}>{auto ? (battery && battery.level >= 0 ? `${battery.level}%` : 'Charging') : chargeLine(c)}</Text>
        </View>
        {level != null ? (
          <View style={st.track}>
            <View style={[st.fill, { width: `${level}%` }]} />
            <View style={[st.mark, { left: `${c.stop}%` }]} />
          </View>
        ) : null}
        <View style={st.between}>
          <Text style={st.sub} numberOfLines={1}>
            {level != null ? `About ${level}%, ${where}` : where}
          </Text>
          {!auto && c.timer !== 'ok' && !busy ? (
            <Text style={[st.sub, { color: C.orange }]}>No timer</Text>
          ) : (
            <Text style={st.sub}>{busy ? 'Starting…' : auto ? chargeLine(c) : `${duration(minsLeft(c.offAt!, now))} left`}</Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}

function Tiles({ section, views, width, columns, gap, cards = false, go }: { section: Section; views: TileView[]; width: number; columns: number; gap: number; cards?: boolean; go: Go }) {
  const { edit, say, toggle, layout } = useDen();
  const w = Math.floor((width - gap * (columns - 1)) / columns);
  const ids = views.map((v) => v.tile.id);

  const hold = (v: TileView, i: number) => {
    const id = v.tile.id;
    const items: MenuItem[] = [];
    if (v.level != null && v.reachable) items.push({ label: 'Brightness', run: () => go.sheet({ name: 'light', tile: id }) });
    if (layout.sleep.light && v.tile.refs.includes(layout.sleep.light)) items.push({ label: 'Sleep routine', run: () => go.sheet({ name: 'sleep' }) });
    items.push({ label: 'Edit', run: () => go.page({ name: 'tile', id, section }) });
    const move = (by: 1 | -1) => () => {
      haptic.tap();
      edit((l) => moveTile(l, section, id, by, ids));
    };
    if (i > 0) items.push({ label: 'Move left', run: move(-1) });
    if (i < views.length - 1) items.push({ label: 'Move right', run: move(1) });
    items.push({
      label: 'Hide',
      run: () => {
        edit((l) => patchTile(l, id, { hidden: true }));
        say(`${v.name} is hidden. Bring it back in Setup.`, true);
      },
    });
    openMenu(v.name, items);
  };

  return (
    <View style={{ gap: GAP }}>
      <View style={st.head}>
        <SectionLabel>{section}</SectionLabel>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={() => go.page({ name: 'tile', id: null, section })}>
          <Text style={st.link}>New folder</Text>
        </Pressable>
      </View>
      {!views.length ? <Text style={{ color: C.sub, fontSize: 15, paddingHorizontal: 4 }}>Nothing here yet</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {views.map((v, i) => (
          <Animated.View key={v.tile.id} layout={listLayout} entering={listEnter} exiting={listExit} style={{ width: w }}>
            {cards ? <LightCard v={v} onHold={() => hold(v, i)} /> : <TileButton v={v} onPress={() => toggle(v)} onHold={() => hold(v, i)} />}
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

/** One tap on or off; hold for the menu. */
function TileButton({ v, onPress, onHold }: { v: TileView; onPress: () => void; onHold: () => void }) {
  const col = COLORS[v.tile.color] ?? COLORS.blue;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: v.on }}
      accessibilityLabel={`${v.name}, ${v.sub}`}
      onPress={onPress}
      onLongPress={onHold}
      delayLongPress={350}
      style={({ pressed }) => [st.tile, { backgroundColor: v.on ? col.deep : C.card, opacity: !v.reachable ? 0.5 : pressed ? 0.8 : 1 }]}
    >
      <Badge icon={v.tile.icon} color={v.tile.color} size={36} off={!v.on} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={st.tileName} numberOfLines={1}>
          {v.name}
        </Text>
        <Text style={[st.sub, v.on && { color: col.color }]} numberOfLines={1}>
          {v.sub}
        </Text>
      </View>
    </Pressable>
  );
}

/** The iPad's bigger light, with its brightness right there. */
function LightCard({ v, onHold }: { v: TileView; onHold: () => void }) {
  const { toggle, dim } = useDen();
  const col = COLORS[v.tile.color] ?? COLORS.orange;
  const dims = v.devices.filter((d) => d.brightness != null);
  return (
    <View style={[st.lightCard, { backgroundColor: v.on ? col.deep : C.card, opacity: v.reachable ? 1 : 0.5 }]}>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: v.on }} accessibilityLabel={`${v.name}, ${v.sub}`} onPress={() => toggle(v)} onLongPress={onHold} delayLongPress={350} style={{ gap: 12 }}>
        <View style={[st.between, { alignItems: 'flex-start' }]}>
          <Badge icon={v.tile.icon} color={v.tile.color} size={48} off={!v.on} />
          <View style={[st.switch, { backgroundColor: v.on ? C.green : '#3A424E', alignItems: v.on ? 'flex-end' : 'flex-start' }]}>
            <View style={st.knob} />
          </View>
        </View>
        <View>
          <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>
            {v.name}
          </Text>
          <Text style={[st.sub, v.on && { color: col.color }]} numberOfLines={1}>
            {v.sub}
          </Text>
        </View>
      </Pressable>
      {dims.length ? (
        <DragBar label={`${v.name} brightness`} height={28} color={v.on ? col.color : '#3A424E'} value={v.level ?? 50} disabled={!v.reachable} onChange={(n) => dim(dims, n, false)} onDone={(n) => dim(dims, n, true)} />
      ) : (
        <View style={{ height: 28 }} />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  warn: { color: C.orange, fontSize: 14, lineHeight: 19, paddingHorizontal: 4 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 },
  link: { color: C.blue, fontSize: 15, fontWeight: '600', paddingRight: 4 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  bolt: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 },
  name: { color: C.text, fontSize: 16, fontWeight: '600' },
  value: { color: C.text, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sub: { color: C.sub, fontSize: 13 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#333A46', marginLeft: 16 },
  track: { height: 8, borderRadius: 4, backgroundColor: C.line },
  fill: { height: 8, borderRadius: 4, backgroundColor: C.green },
  mark: { position: 'absolute', top: -3, width: 2, height: 14, backgroundColor: C.text },
  tile: { height: 60, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  tileName: { color: C.text, fontSize: 15, fontWeight: '600' },
  lightCard: { borderRadius: 18, padding: 16, gap: 12 },
  switch: { width: 52, height: 32, borderRadius: 16, padding: 2 },
  knob: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFFFFF' },
});
