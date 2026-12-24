import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Go } from '../../App';
import ChargePanel from '../components/ChargePanel';
import DragBar from '../components/DragBar';
import Pie from '../components/Pie';
import PowerButton from '../components/PowerButton';
import { Badge, Sym } from '../components/Sym';
import { Button, Card, PageHeader, SectionLabel } from '../components/ui';
import { clock, duration, levelNow, minsLeft } from '../charging';
import { useDen } from '../den';
import { otherLevel } from '../shared';
import * as haptic from '../haptics';
import { COLORS } from '../icons';
import { inAllOff, placeTile, type TileView, viewSection } from '../layout';
import { openMenu } from '../menu';
import { listEnter, listExit, listLayout } from '../motion';
import { C } from '../theme';
import type { Charge, Charger, Section } from '../types';

const GAP = 8;
// The iPad page, so it can work out what fits.
const CELL = 10;
const SPLIT = 16;
const LABEL = 24 + GAP;
const ALL_ROW = 60 + GAP;
/** A whole light card, and the smallest one that still has everything. */
const CARD = 154;
const CARD_MIN = 106;

/** Everything on one page: what's charging, outlets, lights. Side by side on a wide iPad. */
export default function HomeScreen({ go, onStarted, moving, onMoved }: { go: Go; onStarted: (c: Charger, plug: string) => void; /** The tile being moved. */ moving: string | null; onMoved: () => void }) {
  const den = useDen();
  const { snap, layout, byKey } = den;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= 900;
  const edge = wide ? 36 : 20;
  const page = wide ? width - edge * 2 : Math.min(width - edge * 2, 760);

  // Pull down: every light and outlet says how it really is before the spinner goes away.
  const [pulling, setPulling] = useState(false);
  const pull = async () => {
    setPulling(true);
    await den.pull();
    setPulling(false);
    haptic.tick();
  };
  const refreshing = <RefreshControl refreshing={pulling} onRefresh={pull} tintColor={C.sub} />;
  const { state, at: synced } = den.sync;
  const line = state === 'busy' ? 'Syncing…' : state === 'done' ? `Synced at ${clock(synced)}` : state === 'waiting' ? 'Waiting for your layout from iCloud' : state === 'off' ? 'iCloud is off on this device' : 'Pull down to sync.';
  const hint = (
    <Text style={st.hint} accessibilityLiveRegion="polite">
      {line}
    </Text>
  );

  const ready = snap.status === 'ready';
  const outlets = viewSection(layout, 'outlets', byKey);
  const lights = viewSection(layout, 'lights', byKey);

  // Moving a tile: which section it's in, and which tiles are next to it.
  const section: Section = outlets.some((v) => v.tile.id === moving) ? 'outlets' : 'lights';
  const row = section === 'outlets' ? outlets : lights;
  const at = row.findIndex((v) => v.tile.id === moving);
  const held = moving && at >= 0 ? row[at] : null;
  const put = (spot: string) => {
    if (!held || spot === held.tile.id) return;
    haptic.tick();
    den.edit((l) => placeTile(l, section, held.tile.id, spot));
  };
  const spots = (s: Section) => (held ? { id: held.tile.id, here: s === section, put } : null);
  const foot = (wide ? Math.max(insets.bottom, 12) : insets.bottom + 24) + (held ? 84 : 0);
  const bar = held ? <MoveBar name={held.name} prev={row[at - 1]?.tile.id} next={row[at + 1]?.tile.id} put={put} onDone={onMoved} /> : null;

  const header = <PageHeader title="Home" right={wide && ready ? <View style={{ justifyContent: 'center' }}>{hint}</View> : null} onSetup={() => go.page({ name: 'setup' })} />;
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
    // Everything fits on the screen: the light cards take the height that's left after the rest.
    const rows = (n: number) => Math.max(1, Math.ceil(n / 3));
    const others = LABEL + ALL_ROW + SPLIT + LABEL + rows(outlets.length) * (60 + CELL) - CELL;
    const space = height - (insets.top + 8) - 44 - 12 - Math.max(insets.bottom, 12) - others;
    const card = Math.floor((space + CELL) / rows(lights.length)) - CELL;
    const busy = den.charges.length + (den.sleep ? 1 : 0);
    return (
      <View style={{ flex: 1 }}>
        <ScrollView refreshControl={refreshing} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: foot, paddingHorizontal: edge, gap: 12 }}>
          {header}
          <View style={{ flexDirection: 'row', gap: 28, alignItems: 'flex-start' }}>
            <View style={{ width: left, gap: SPLIT }}>
              {top}
              <View style={{ gap: GAP }}>
                <View style={st.head}>
                  <SectionLabel>Charge</SectionLabel>
                </View>
                <Card style={{ padding: 16, overflow: 'hidden' }}>
                  <ChargePanel go={go} onStarted={onStarted} tileColor="#20262F" inline tight={busy > 1} />
                </Card>
              </View>
            </View>
            <View style={{ flex: 1, gap: SPLIT }}>
              <Tiles section="lights" views={lights} width={right} columns={3} gap={CELL} cards={card} go={go} spots={spots('lights')} />
              <Tiles section="outlets" views={outlets} width={right} columns={3} gap={CELL} go={go} spots={spots('outlets')} />
            </View>
          </View>
        </ScrollView>
        {bar}
      </View>
    );
  }

  const columns = page > 560 ? 3 : 2;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView refreshControl={refreshing} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: foot, gap: 16, width: page, alignSelf: 'center' }}>
        {header}
        {top}
        <Tiles section="outlets" views={outlets} width={page} columns={columns} gap={GAP} go={go} spots={spots('outlets')} />
        <Tiles section="lights" views={lights} width={page} columns={columns} gap={GAP} go={go} spots={spots('lights')} />
        {hint}
      </ScrollView>
      {bar}
    </View>
  );
}

/** Set while a tile is being moved. here = it's in this section, so a tap puts it there. */
type Spots = { id: string; here: boolean; put: (spot: string) => void } | null;

/** Sits at the bottom while you move a tile, so the page stays in view. */
function MoveBar({ name, prev, next, put, onDone }: { name: string; prev?: string; next?: string; put: (spot: string) => void; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const arrow = (to: string | undefined, icon: 'chevron-back' | 'chevron-forward', label: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !to }} disabled={!to} onPress={() => to && put(to)} style={({ pressed }) => [st.arrow, { opacity: !to ? 0.35 : pressed ? 0.7 : 1 }]}>
      <Ionicons name={icon} size={22} color={C.text} />
    </Pressable>
  );
  return (
    <Animated.View entering={listEnter} exiting={listExit} pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 12, alignItems: 'center' }}>
      <View style={st.moveBar}>
        <View style={{ flex: 1 }}>
          <Text style={st.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[st.sub, { color: C.faint }]}>Tap where it goes</Text>
        </View>
        {arrow(prev, 'chevron-back', 'Move left')}
        {arrow(next, 'chevron-forward', 'Move right')}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptic.success();
            onDone();
          }}
          style={({ pressed }) => [st.moveDone, pressed && { opacity: 0.8 }]}
        >
          <Text style={{ color: C.bg, fontSize: 16, fontWeight: '700' }}>Done</Text>
        </Pressable>
      </View>
    </Animated.View>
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
            <ChargeRow c={c} tight={wide} onPress={() => openMenu(c.name, [{ label: 'Stop charging', danger: true, run: () => stopCharge(c.plug) }])} />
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

/** Every charge reads the same way: when it turns off, the battery in the bar, and the time left. "~" = a guess. */
function ChargeRow({ c, tight, onPress }: { c: Charge; /** Less room above and below, on the iPad. */ tight: boolean; onPress: () => void }) {
  const { battery, now, layout, byKey, starting, reach } = useDen();
  const plug = layout.outlets.find((t) => t.refs.includes(c.plug));
  const where = plug?.name ?? byKey.get(c.plug)?.name ?? '';
  const room = (plug && COLORS[plug.color]) ?? COLORS.blue;
  const busy = starting === c.plug;
  const auto = c.mode === 'auto';
  // Den can only read the battery of the device it's running on.
  const mine = auto && !c.other && !!battery?.charging && battery.level >= 0;
  const about = c.other ? c.other.end : mine ? reach(c.plug, c.stop) : null;
  const guess = c.other ? otherLevel(c, now) : levelNow(c, now);
  const level = mine ? battery!.level : guess;
  const total = c.offAt != null && c.startedAt ? c.offAt - c.startedAt : 0;
  // No battery to show (a speaker on a set time): the bar fills with the time instead.
  const fill = level ?? (total > 0 ? Math.max(0, Math.min(100, ((now - c.startedAt) / total) * 100)) : null);
  const text = level == null ? '' : `${mine ? '' : '~'}${level}%`;
  const off = c.offAt != null ? `Off at ${clock(c.offAt)}` : about != null ? `Off at ~${clock(about)}` : `Off at ${c.stop}%`;
  const left = busy ? 'Starting…' : c.offAt != null ? `${duration(minsLeft(c.offAt, now))} left` : about != null ? (about <= now ? 'Almost done' : `About ${duration(minsLeft(about, now))} left`) : mine ? 'Learning its speed' : 'Your automation';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${c.name}, ${off}, ${text}`} onPress={onPress} style={[st.row, tight && { paddingVertical: 13 }]}>
      <Badge icon={c.icon} color={c.color} />
      <View style={{ flex: 1, gap: 8 }}>
        <View style={st.between}>
          <Text style={[st.name, { flex: 1 }]} numberOfLines={1}>
            {mine ? (battery!.pad ? 'This iPad' : 'This iPhone') : c.name}
          </Text>
          <Text style={st.value}>{off}</Text>
        </View>
        {fill != null ? (
          <View style={st.track}>
            <View style={[st.fill, { width: `${fill}%` }]}>{fill >= 18 && text ? <Text style={[st.inBar, { color: C.bg, right: 8 }]}>{text}</Text> : null}</View>
            {fill < 18 && text ? <Text style={[st.inBar, { color: C.text, left: `${fill}%`, marginLeft: 8 }]}>{text}</Text> : null}
            {level != null ? <View style={[st.mark, { left: `${c.stop}%` }]} /> : null}
          </View>
        ) : null}
        <View style={[st.between, { alignItems: 'center' }]}>
          <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Sym icon={plug?.icon ?? 'plug'} size={17} color={room.color} />
            <Text style={[st.sub, { flexShrink: 1, color: room.color, fontWeight: '600' }]} numberOfLines={1}>
              {where}
            </Text>
          </View>
          {!auto && c.timer !== 'ok' && !busy ? <Text style={[st.sub, { color: C.orange }]}>No timer</Text> : <Text style={st.sub}>{left}</Text>}
        </View>
      </View>
    </Pressable>
  );
}

function Tiles({ section, views, width, columns, gap, cards = 0, go, spots }: { spots: Spots; section: Section; views: TileView[]; width: number; columns: number; gap: number; /** The iPad's light cards: how tall they can be. */ cards?: number; go: Go }) {
  const { toggle, allOff } = useDen();
  const w = Math.floor((width - gap * (columns - 1)) / columns);
  const lit = section === 'lights' ? views.filter((v) => v.on) : [];
  const easy = lit.filter(inAllOff);
  const open = (v: TileView) => {
    haptic.tap();
    go.sheet({ name: 'light', tile: v.tile.id });
  };
  const hold = (v: TileView) => {
    haptic.thud();
    go.sheet({ name: 'menu', tile: v.tile.id });
  };

  return (
    <View style={{ gap: GAP }}>
      <View style={st.head}>
        <SectionLabel>{section}</SectionLabel>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={() => go.page({ name: 'tile', id: null, section })}>
          <Text style={st.link}>New folder</Text>
        </Pressable>
      </View>
      {easy.length ? (
        <Animated.View entering={listEnter} exiting={listExit} pointerEvents={spots ? 'none' : 'auto'} style={st.allRow}>
          <Text style={st.name}>{`${lit.length} ${lit.length === 1 ? 'light' : 'lights'} on`}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Turn all lights off" onPress={() => allOff(easy)} style={({ pressed }) => [st.allOff, pressed && { opacity: 0.8 }]}>
            <Ionicons name="power" size={19} color={C.bg} />
            <Text style={{ color: C.bg, fontSize: 16, fontWeight: '700' }}>All off</Text>
          </Pressable>
        </Animated.View>
      ) : null}
      {!views.length ? <Text style={{ color: C.sub, fontSize: 15, paddingHorizontal: 4 }}>Nothing here yet</Text> : null}
      <Animated.View layout={listLayout} style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {views.map((v) => (
          <Animated.View key={v.tile.id} layout={listLayout} entering={listEnter} exiting={listExit} style={{ width: w }}>
            <View pointerEvents={spots ? 'none' : 'auto'} style={{ opacity: !spots || spots.id === v.tile.id ? 1 : spots.here ? 0.75 : 0.3 }}>
              {cards ? (
                <LightCard v={v} room={cards} onOpen={() => open(v)} onHold={() => hold(v)} />
              ) : v.adjust ? (
                <OpenTile v={v} onOpen={() => open(v)} onPower={() => toggle(v)} onHold={() => hold(v)} />
              ) : (
                <SwitchTile v={v} onPress={() => toggle(v)} onHold={() => hold(v)} />
              )}
            </View>
            {spots?.here ? <Pressable accessibilityRole="button" accessibilityLabel={spots.id === v.tile.id ? `Moving ${v.name}` : `Put it where ${v.name} is`} onPress={() => spots.put(v.tile.id)} style={StyleSheet.absoluteFill} /> : null}
            {spots?.id === v.tile.id ? <View pointerEvents="none" style={st.outline} /> : null}
          </Animated.View>
        ))}
      </Animated.View>
    </View>
  );
}

/** The tile's icon, on the color (or colors) its lights really are. */
function LightBadge({ v, size }: { v: TileView; size: number }) {
  // Nothing to show but on: the plain icon. A half-lit folder always gets its dark side.
  const plain = (COLORS[v.tile.color] ?? COLORS.orange).color;
  if (!v.on || !v.paints.length) return <Badge icon={v.tile.icon} color={v.tile.color} size={size} off={!v.on} />;
  return (
    <Pie size={size} colors={v.paints.map((p) => p ?? plain)}>
      <Sym icon={v.tile.icon} size={Math.round(size * 0.55)} color={C.bg} />
    </Pie>
  );
}

/** "40%", "1 of 2 on", or "Off at 11:15" while a timer runs. */
function useLine(v: TileView) {
  const { offAt } = useDen();
  const at = offAt(v);
  return at ? `Off at ${clock(at)}` : v.sub;
}

/** On or off is all it does: tap anywhere. Hold for the menu. */
function SwitchTile({ v, onPress, onHold }: { v: TileView; onPress: () => void; onHold: () => void }) {
  const col = COLORS[v.tile.color] ?? COLORS.blue;
  const line = useLine(v);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: v.on }}
      accessibilityLabel={`${v.name}, ${line}`}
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
          {line}
        </Text>
      </View>
    </Pressable>
  );
}

/** It has more to change: the power button switches it, and anywhere else opens it. Hold for the menu. */
function OpenTile({ v, onOpen, onPower, onHold }: { v: TileView; onOpen: () => void; onPower: () => void; onHold: () => void }) {
  const col = COLORS[v.tile.color] ?? COLORS.orange;
  const line = useLine(v);
  return (
    <View style={[st.tile, { gap: 0, paddingHorizontal: 0, backgroundColor: v.on ? col.deep : C.card }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${v.name}, ${line}`} accessibilityHint="Opens its colors and brightness" onPress={onOpen} onLongPress={onHold} delayLongPress={350} style={({ pressed }) => [st.open, pressed && { opacity: 0.7 }]}>
        <LightBadge v={v} size={30} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={[st.tileName, { fontSize: 14 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {v.name}
          </Text>
          <Text style={[st.sub, v.on && { color: col.color }]} numberOfLines={1}>
            {line}
          </Text>
        </View>
      </Pressable>
      <PowerButton on={v.on} color={col.color} label={`${v.name} on or off`} onPress={onPower} onHold={onHold} style={{ width: 46, height: 60 }} />
    </View>
  );
}

/** The iPad's bigger light, with its brightness right there. */
function LightCard({ v, room, onOpen, onHold }: { v: TileView; room: number; onOpen: () => void; onHold: () => void }) {
  const { toggle, dim } = useDen();
  const col = COLORS[v.tile.color] ?? COLORS.orange;
  const line = useLine(v);
  const dims = v.devices.filter((d) => d.brightness != null);
  // Not enough height for a whole card: the name goes next to the icon.
  const small = room < CARD;
  const words = (
    <>
      <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }} numberOfLines={1} adjustsFontSizeToFit={small} minimumFontScale={0.75}>
        {v.name}
      </Text>
      <Text style={[st.sub, v.on && { color: col.color }]} numberOfLines={1}>
        {line}
      </Text>
    </>
  );
  return (
    <View style={[st.lightCard, { height: small ? Math.max(CARD_MIN, Math.min(124, room)) : CARD, backgroundColor: v.on ? col.deep : C.card, opacity: v.reachable ? 1 : 0.5 }]}>
      <Pressable accessibilityRole={v.adjust ? 'button' : 'switch'} accessibilityState={v.adjust ? undefined : { checked: v.on }} accessibilityLabel={`${v.name}, ${line}`} onPress={v.adjust ? onOpen : () => toggle(v)} onLongPress={onHold} delayLongPress={350} style={{ gap: 8 }}>
        <View style={[st.between, { alignItems: small ? 'center' : 'flex-start' }]}>
          <LightBadge v={v} size={small ? 40 : 48} />
          {small ? <View style={{ flex: 1 }}>{words}</View> : null}
          {v.adjust ? <PowerButton on={v.on} color={col.color} size={44} label={`${v.name} on or off`} onPress={() => toggle(v)} onHold={onHold} /> : null}
        </View>
        {small ? null : <View>{words}</View>}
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
  track: { height: 24, borderRadius: 8, backgroundColor: C.line, overflow: 'hidden', justifyContent: 'center' },
  fill: { height: 24, backgroundColor: C.green, justifyContent: 'center' },
  inBar: { position: 'absolute', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  mark: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: C.text },
  outline: { position: 'absolute', top: -4, left: -4, right: -4, bottom: -4, borderRadius: 22, borderWidth: 3, borderColor: C.blue },
  moveBar: { width: '100%', maxWidth: 520, borderRadius: 20, backgroundColor: '#2A313B', paddingVertical: 10, paddingLeft: 16, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrow: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#3A424E', alignItems: 'center', justifyContent: 'center' },
  moveDone: { height: 48, borderRadius: 14, backgroundColor: C.blue, paddingHorizontal: 18, justifyContent: 'center' },
  hint: { color: '#6B7482', fontSize: 12, textAlign: 'center' },
  allRow: { height: 60, borderRadius: 18, backgroundColor: C.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, paddingRight: 8 },
  allOff: { height: 44, borderRadius: 14, backgroundColor: C.orange, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 8 },
  open: { flex: 1, height: 60, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 9 },
  tile: { height: 60, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  tileName: { color: C.text, fontSize: 15, fontWeight: '600' },
  lightCard: { borderRadius: 18, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14, justifyContent: 'space-between' },
});
