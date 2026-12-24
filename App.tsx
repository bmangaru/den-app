import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Native from './modules/den-home';
import { shouldAskSleep } from './src/charging';
import ChargePanel from './src/components/ChargePanel';
import ColorPanel from './src/components/ColorPanel';
import OverlayFrame from './src/components/Overlay';
import Sheet from './src/components/Sheet';
import SleepPanel from './src/components/SleepPanel';
import TileMenu from './src/components/TileMenu';
import { DenProvider, useDen } from './src/den';
import { HueProvider } from './src/hueLink';
import { findTile, viewTile } from './src/layout';
import { listEnter, listExit, MOTION } from './src/motion';
import ChargerEditor from './src/screens/ChargerEditor';
import HomeScreen from './src/screens/HomeScreen';
import HueScreen from './src/screens/HueScreen';
import SetupScreen from './src/screens/SetupScreen';
import TileEditor from './src/screens/TileEditor';
import { C } from './src/theme';
import type { Charger, Section } from './src/types';
import UpdateGate from './src/UpdateGate';

/** Full pages that slide in from the right. Add new ones here and in renderPage. */
export type PageName = { name: 'setup' } | { name: 'hue' } | { name: 'tile'; id: string | null; section: Section } | { name: 'charger'; id: string | null };
/** Sheets that rise from the bottom. */
export type SheetName = { name: 'charge'; device?: string } | { name: 'sleep' } | { name: 'light'; tile: string } | { name: 'menu'; tile: string };

export type Go = {
  page: (p: PageName) => void;
  sheet: (s: SheetName) => void;
  /** Move a tile around on Home. */
  move: (tile: string) => void;
  back: () => void;
};

type Entry = { key: number; page: PageName };

function Router() {
  const den = useDen();
  const [pages, setPages] = useState<Entry[]>([]);
  const [closing, setClosing] = useState<number | null>(null);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  // What the sheet shows while it slides away.
  const [shown, setShown] = useState<SheetName | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const nextKey = useRef(1);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(later.current), []);

  /** iOS can't open a sheet while another is closing, so wait for it. */
  const afterSheet = useCallback((fn: () => void) => {
    clearTimeout(later.current);
    if (!sheetRef.current) return fn();
    setSheet(null);
    later.current = setTimeout(fn, MOTION.base + 150);
  }, []);

  const go: Go = useMemo(
    () => ({
      page: (page) => afterSheet(() => setPages((s) => [...s, { key: nextKey.current++, page }])),
      sheet: (next) =>
        afterSheet(() => {
          setShown(next);
          setSheet(next);
        }),
      move: (tile) => {
        setSheet(null);
        setMoving(tile);
      },
      back: () => {
        const top = pagesRef.current[pagesRef.current.length - 1];
        if (top) setClosing((c) => c ?? top.key);
      },
    }),
    [afterSheet],
  );

  // ---------------- Links: the widget (den://charge?device=…, den://sleep) and Control Center ----------------

  const follow = useCallback(
    (url: string | null | undefined) => {
      if (!url) return;
      const [where, query = ''] = url.replace(/^den:\/\/\/?/, '').split('?');
      const device = /(?:^|&)device=([^&]*)/.exec(query)?.[1];
      setPages([]);
      setMoving(null);
      if (where.startsWith('sleep')) go.sheet({ name: 'sleep' });
      else if (where.startsWith('charge')) go.sheet({ name: 'charge', device: device ? decodeURIComponent(device) : undefined });
    },
    [go],
  );
  useEffect(() => {
    if (!den.ready) return;
    Linking.getInitialURL().then(follow).catch(() => {});
    const link = Linking.addEventListener('url', (e) => follow(e.url));
    // The Control Center button leaves a note, a moment after Den comes to the front.
    const check = () => {
      const open = Native?.takeOpen();
      if (open) follow(`den://${open}`);
    };
    check();
    const app = AppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      check();
      setTimeout(check, 500);
    });
    return () => {
      link.remove();
      app.remove();
    };
  }, [den.ready, follow]);

  // ---------------- After starting a charge ----------------

  const onStarted = useCallback(
    (c: Charger, plug: string) => {
      const { sleep } = den.layout;
      const ask = shouldAskSleep({ now: new Date(), afterHour: sleep.afterHour, charger: c, plug, sleepPlug: sleep.plug, hasLight: !!sleep.light && den.byKey.has(sleep.light), running: !!den.sleep });
      if (ask) go.sheet({ name: 'sleep' });
      else setSheet(null);
    },
    [den.layout, den.byKey, den.sleep, go],
  );

  if (!den.ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const close = () => setSheet(null);
  const tile = shown?.name === 'light' || shown?.name === 'menu' ? findTile(den.layout, shown.tile) : null;
  const view = tile ? viewTile(tile.tile, tile.section, den.byKey) : null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <HomeScreen go={go} onStarted={onStarted} moving={moving} onMoved={() => setMoving(null)} />
      {pages.map((e) => (
        <OverlayFrame
          key={e.key}
          kind="push"
          closing={closing === e.key}
          onClosed={() => {
            setPages((s) => s.filter((x) => x.key !== e.key));
            setClosing(null);
          }}
          onDismiss={() => setPages((s) => s.filter((x) => x.key !== e.key))}
        >
          {renderPage(e.page, go)}
        </OverlayFrame>
      ))}
      <Sheet visible={!!sheet} onClose={close}>
        <SheetBody>
          {shown?.name === 'charge' ? (
            <>
              <Text style={{ color: C.text, fontSize: 24, fontWeight: '700', marginBottom: 20 }}>What are you charging?</Text>
              <ChargePanel device={shown.device} go={go} onStarted={onStarted} />
            </>
          ) : null}
          {shown?.name === 'sleep' ? <SleepPanel onClose={close} /> : null}
          {view && shown?.name === 'light' ? <ColorPanel key={view.tile.id} view={view} go={go} onClose={close} /> : null}
          {view && shown?.name === 'menu' ? <TileMenu view={view} go={go} onClose={close} /> : null}
        </SheetBody>
        {/* "Bedroom charger is on, Undo" waits for the sheet to close, so it can't cover the sleep buttons. */}
        {den.notice?.undo ? null : <NoticeBar />}
      </Sheet>
      {!sheet ? <NoticeBar /> : null}
    </View>
  );
}

function SheetBody({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView bounces={false} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: Math.max(20, insets.bottom) + 8 }}>
      {children}
    </ScrollView>
  );
}

/** A short line at the bottom ("Bedroom isn't responding"), sometimes with Undo. Tap to close it. */
function NoticeBar() {
  const { notice, clearNotice } = useDen();
  const insets = useSafeAreaInsets();
  if (!notice) return null;
  return (
    <Animated.View key={notice.id} entering={listEnter} exiting={listExit} style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 16, alignItems: 'center' }}>
      {notice.undo ? (
        <View style={{ width: '100%', maxWidth: 520, height: 56, backgroundColor: '#2A313B', borderRadius: 16, paddingLeft: 18, paddingRight: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text accessibilityRole="alert" style={{ color: C.text, fontSize: 15 }}>
            {notice.text}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              notice.undo?.();
              clearNotice();
            }}
            style={{ height: 44, paddingHorizontal: 14, justifyContent: 'center' }}
          >
            <Text style={{ color: C.blue, fontSize: 15, fontWeight: '700' }}>Undo</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable accessibilityRole="alert" onPress={clearNotice} style={{ maxWidth: 520, backgroundColor: '#2A313B', borderRadius: 16, paddingHorizontal: 18, paddingVertical: 14 }}>
          <Text style={{ color: C.text, fontSize: 15, lineHeight: 20, textAlign: 'center' }}>{notice.text}</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

function renderPage(page: PageName, go: Go) {
  switch (page.name) {
    case 'setup':
      return <SetupScreen go={go} />;
    case 'hue':
      return <HueScreen go={go} />;
    case 'tile':
      return <TileEditor id={page.id} section={page.section} go={go} />;
    case 'charger':
      return <ChargerEditor id={page.id} go={go} />;
  }
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaProvider>
        <UpdateGate>
          <DenProvider>
            <HueProvider>
              <Router />
            </HueProvider>
          </DenProvider>
        </UpdateGate>
        <StatusBar style="light" />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
