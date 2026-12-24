import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import Native, { type Battery } from '../modules/den-home';
import { minutesFor, offTime, settleCharges, settleSleep, timerName } from './charging';
import * as haptic from './haptics';
import { type Keyed, matchKeys } from './keys';
import { emptyLayout, readLayout, seedLayout, type TileView, withNewDevices } from './layout';
import type { Charge, Charger, Layout, Local, Snapshot } from './types';
import { widgetData } from './widget';

const LAYOUT_KEY = 'den.layout.v1';
const LOCAL_KEY = 'den.local.v1';
const EMPTY: Snapshot = { status: Native ? 'loading' : 'missing', homeName: '', hub: 'none', devices: [], timers: [] };
const NO_LOCAL: Local = { ids: {}, charges: [], sleep: null, lastLevel: {}, lastPlug: null };

type Pending = Record<string, { on?: boolean; brightness?: number; until: number }>;
type Notice = { id: number; text: string } | null;

type Ctx = {
  ready: boolean;
  snap: Snapshot;
  layout: Layout;
  /** Every light and outlet, by its key ("room/name"). */
  byKey: Map<string, Keyed>;
  /** Charges on this device, plus timers started on your other one. */
  charges: Charge[];
  /** Where a charge is still switching its plug off and on. */
  starting: string | null;
  sleep: { offAt: number; ok: boolean } | null;
  battery: Battery | null;
  now: number;
  local: Local;
  notice: Notice;
  /** A line at the bottom for a few seconds. With a buzz, unless it's just a note. */
  say: (text: string, note?: boolean) => void;
  clearNotice: () => void;
  edit: (fn: (l: Layout) => Layout) => void;
  refresh: () => void;
  toggle: (v: TileView) => void;
  /** `final` = the finger lifted. */
  dim: (devices: Keyed[], level: number, final: boolean) => void;
  startCharge: (c: Charger, plug: string, level: number) => Promise<void>;
  stopCharge: (plug: string) => void;
  startSleep: (mins: number) => Promise<void>;
  addSleep: (mins: number) => Promise<void>;
  stopSleep: () => void;
};

const DenContext = createContext<Ctx | null>(null);

export function useDen(): Ctx {
  const ctx = useContext(DenContext);
  if (!ctx) throw new Error('useDen must be used inside DenProvider');
  return ctx;
}

const parse = (raw: string | null) => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export function DenProvider({ children }: { children: React.ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const [layout, setLayoutState] = useState<Layout | null>(null);
  const [local, setLocalState] = useState<Local>(NO_LOCAL);
  const [pending, setPending] = useState<Pending>({});
  const [battery, setBattery] = useState<Battery | null>(null);
  const [now, setNow] = useState(Date.now());
  const [notice, setNotice] = useState<Notice>(null);
  const [starting, setStarting] = useState<string | null>(null);

  // ---------------- Saving ----------------

  const localRef = useRef(local);
  const layoutRef = useRef(layout);
  const setLocal = useCallback((fn: (l: Local) => Local) => {
    const next = fn(localRef.current);
    if (next === localRef.current) return;
    localRef.current = next;
    setLocalState(next);
    AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(next)).catch(() => {});
  }, []);
  const setLayout = useCallback((next: Layout, share: boolean) => {
    layoutRef.current = next;
    setLayoutState(next);
    const text = JSON.stringify(next);
    AsyncStorage.setItem(LAYOUT_KEY, text).catch(() => {});
    if (share) Native?.cloudWrite(text);
  }, []);

  /** Takes the iCloud copy when it's newer than this device's. */
  const takeCloud = useCallback(
    (text: string) => {
      const cloud = readLayout(parse(text || null));
      if (cloud && cloud.savedAt > (layoutRef.current?.savedAt ?? 0)) setLayout(cloud, false);
    },
    [setLayout],
  );

  const say = useCallback((text: string, note = false) => {
    if (!note) haptic.warn();
    setNotice({ id: Date.now(), text });
  }, []);
  const clearNotice = useCallback(() => setNotice(null), []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  // ---------------- Starting up, and coming back ----------------

  useEffect(() => {
    let gone = false;
    const subs = [Native?.addListener('onHome', (s) => setSnap(s)), Native?.addListener('onLayout', (e) => takeCloud(e.text))];
    (async () => {
      const [rawLayout, rawLocal] = await Promise.all([AsyncStorage.getItem(LAYOUT_KEY), AsyncStorage.getItem(LOCAL_KEY)]).catch(() => [null, null]);
      if (gone) return;
      const savedLocal = parse(rawLocal);
      if (savedLocal) {
        localRef.current = { ...NO_LOCAL, ...savedLocal };
        setLocalState(localRef.current);
      }
      const saved = readLayout(parse(rawLayout));
      if (saved) {
        layoutRef.current = saved;
        setLayoutState(saved);
      }
      takeCloud(Native?.cloudRead() ?? '');
      setLoaded(true);
      Native?.start().catch(() => {});
    })();
    return () => {
      gone = true;
      subs.forEach((s) => s?.remove());
    };
  }, [takeCloud]);

  const readBattery = useCallback(() => {
    Native?.battery().then(setBattery).catch(() => {});
  }, []);
  const refresh = useCallback(() => {
    Native?.refresh().catch(() => {});
    readBattery();
    setNow(Date.now());
  }, [readBattery]);

  useEffect(() => {
    readBattery();
    const tick = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      setNow(Date.now());
      readBattery();
    }, 10_000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      refresh();
      takeCloud(Native?.cloudRead() ?? '');
    });
    return () => {
      clearInterval(tick);
      sub.remove();
    };
  }, [readBattery, refresh, takeCloud]);

  // ---------------- Devices ----------------

  // Keys are worked out from what this device remembers, then remembered again.
  const matched = useMemo(() => matchKeys(snap.devices, local.ids), [snap.devices, local.ids]);
  useEffect(() => {
    if (!loaded || !snap.devices.length) return;
    if (JSON.stringify(matched.ids) !== JSON.stringify(localRef.current.ids)) setLocal((l) => ({ ...l, ids: matched.ids }));
  }, [matched, loaded, snap.devices.length, setLocal]);

  /** What Apple Home really says, before any switch you just tapped has landed. */
  const real = useMemo(() => new Map(matched.devices.map((d) => [d.key, d])), [matched]);
  const byKey = useMemo(
    () =>
      new Map(
        matched.devices.map((d) => {
          const p = pending[d.id];
          return [d.key, p ? { ...d, on: p.on ?? d.on, brightness: p.brightness ?? d.brightness } : d];
        }),
      ),
    [matched, pending],
  );

  // First time ever: sort the home into folders like the mockup.
  useEffect(() => {
    if (loaded && !layoutRef.current && snap.status === 'ready' && matched.devices.length) setLayout(seedLayout(matched.devices), false);
  }, [loaded, snap.status, matched, setLayout]);

  const shown = useMemo(() => (layout ? withNewDevices(layout, matched.devices) : emptyLayout()), [layout, matched]);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const edit = useCallback(
    (fn: (l: Layout) => Layout) => {
      const before = shownRef.current;
      const next = fn(before);
      if (next === before) return;
      const saved = { ...next, savedAt: Math.max(Date.now(), before.savedAt + 1) };
      shownRef.current = saved;
      setLayout(saved, true);
    },
    [setLayout],
  );

  // ---------------- Switching ----------------

  /** Shows a change right away, while Apple Home catches up. */
  const expect = useCallback((ids: string[], patch: { on?: boolean; brightness?: number }) => {
    const until = Date.now() + 8000;
    setPending((p) => ({ ...p, ...Object.fromEntries(ids.map((id) => [id, { ...p[id], ...patch, until }])) }));
  }, []);
  const settleSoon = useCallback((ids: string[]) => {
    setTimeout(() => setPending((p) => Object.fromEntries(Object.entries(p).filter(([id]) => !ids.includes(id)))), 700);
  }, []);

  const power = useCallback(
    async (devices: Keyed[], on: boolean, name: string) => {
      const ids = devices.map((d) => d.id);
      if (!ids.length || !Native) return false;
      expect(ids, { on });
      const failed = await Native.setPower(ids, on).catch(() => ids);
      settleSoon(ids);
      if (failed.length) say(`${name} isn’t responding`);
      return failed.length < ids.length;
    },
    [expect, settleSoon, say],
  );

  const patchCharges = useCallback((fn: (c: Charge[]) => Charge[]) => setLocal((l) => ({ ...l, charges: fn(l.charges) })), [setLocal]);

  /** Forgets a plug's charge, its timer and its notification. */
  const forget = useCallback(
    async (plug: string) => {
      patchCharges((c) => c.filter((x) => x.plug !== plug));
      Native?.cancelNotify(`charge:${plug}`);
      const id = localRef.current.ids[plug];
      if (id) await Native?.clearOffTimer(id).catch(() => {});
    },
    [patchCharges],
  );

  const toggle = useCallback(
    (v: TileView) => {
      const up = v.devices.filter((d) => d.reachable);
      if (!up.length) return say(`${v.name} isn’t responding`);
      haptic.tick();
      power(up, !v.on, v.name);
      // Turning a plug off by hand ends its charge; same for the sleep light.
      if (v.on) {
        up.forEach((d) => {
          if (d.kind === 'outlet') forget(d.key);
          if (localRef.current.sleep?.light === d.key) {
            setLocal((l) => ({ ...l, sleep: null }));
            Native?.clearOffTimer(d.id).catch(() => {});
          }
        });
      }
    },
    [power, say, forget, setLocal],
  );

  // While you drag, send the level about three times a second, then the final one.
  const lastSend = useRef(0);
  const dim = useCallback(
    (devices: Keyed[], level: number, final: boolean) => {
      const up = devices.filter((d) => d.reachable && d.brightness != null);
      const ids = up.map((d) => d.id);
      if (!ids.length || !Native) return;
      expect(ids, { on: true, brightness: level });
      const t = Date.now();
      if (!final && t - lastSend.current < 300) return;
      lastSend.current = t;
      const off = up.filter((d) => !d.on).map((d) => d.id);
      const send = async () => {
        if (off.length) await Native!.setPower(off, true).catch(() => off);
        const failed = await Native!.setBrightness(ids, level).catch(() => ids);
        if (!final) return;
        settleSoon(ids);
        if (failed.length) say(failed.length === ids.length ? 'That light isn’t responding' : 'One of those lights isn’t responding');
      };
      send();
    },
    [expect, settleSoon, say],
  );

  // ---------------- Charging ----------------

  const startCharge = useCallback(
    async (c: Charger, plug: string, level: number) => {
      const d = real.get(plug);
      if (!Native || !d) return;
      const where = shownRef.current.outlets.find((t) => t.refs.includes(plug))?.name ?? d.name;
      const t = Date.now();
      const mins = minutesFor(c, level);
      const offAt = mins == null ? null : offTime(t, mins);
      setStarting(plug);
      // One charge per plug: whatever was running here is over.
      await forget(plug);
      setLocal((l) => ({
        ...l,
        lastPlug: plug,
        lastLevel: c.mode === 'level' ? { ...l.lastLevel, [c.id]: level } : l.lastLevel,
        charges: [...l.charges, { chargerId: c.id, name: c.name, icon: c.icon, color: c.color, mode: c.mode, plug, startedAt: t, from: c.mode === 'level' ? level : null, stop: c.stop, rate: c.rate, offAt, timer: 'none' }],
      }));
      const problem = await Native.cycle(d.id).catch((e: any) => String(e?.message ?? e));
      if (problem) {
        patchCharges((l) => l.filter((x) => x.plug !== plug));
        setStarting(null);
        return say(`${where}: ${problem}`);
      }
      if (offAt != null) {
        const why = await Native.setOffTimer(timerName(c.name, where), d.id, offAt).catch((e: any) => String(e?.message ?? e));
        const mine = () => localRef.current.charges.some((x) => x.plug === plug && x.startedAt === t);
        // Stopped while the timer was being saved: take the timer back.
        if (!mine()) {
          if (!localRef.current.charges.some((x) => x.plug === plug)) await Native.clearOffTimer(d.id).catch(() => {});
          return setStarting(null);
        }
        // Only now is it sure that Apple Home will turn this off.
        patchCharges((l) => l.map((x) => (x.plug === plug ? { ...x, timer: why ? 'failed' : 'ok' } : x)));
        if (why) {
          say(`Charging, but the off timer didn’t save: ${why}`);
        }
        const can = await Native.askNotify().catch(() => false);
        // Still this charge? You may have stopped it while iOS was asking.
        if (can && mine()) {
          const title = c.mode === 'level' ? `${c.name} should be about ${c.stop}%` : `${c.name} is done`;
          Native.notify(`charge:${plug}`, title, why ? `Den couldn’t set a timer, so turn off ${where} yourself.` : `The ${where} charger turned off.`, offAt);
        }
      }
      setStarting(null);
      haptic.success();
    },
    [real, forget, setLocal, patchCharges, say],
  );

  const stopCharge = useCallback(
    (plug: string) => {
      const d = real.get(plug);
      haptic.tick();
      forget(plug);
      if (d) power([d], false, d.name);
    },
    [real, forget, power],
  );

  // ---------------- Sleep routine ----------------

  const runSleep = useCallback(
    async (offAt: number, turnOn: boolean) => {
      const key = shownRef.current.sleep.light;
      const d = key ? real.get(key) : undefined;
      if (!Native || !key || !d) return say('Pick your sleep light in Setup first');
      if (turnOn && !(await power([d], true, d.name))) return;
      setLocal((l) => ({ ...l, sleep: { light: key, startedAt: Date.now(), offAt, timer: 'none' } }));
      const why = await Native.setOffTimer(timerName('Sleep', d.name), d.id, offAt).catch((e: any) => String(e?.message ?? e));
      if (why) {
        setLocal((l) => (l.sleep ? { ...l, sleep: { ...l.sleep, timer: 'failed' } } : l));
        return say(`The light is on, but the off timer didn’t save: ${why}`);
      }
      // Turned off while the timer was being saved: take the timer back.
      if (!localRef.current.sleep) return void Native.clearOffTimer(d.id).catch(() => {});
      setLocal((l) => (l.sleep ? { ...l, sleep: { ...l.sleep, timer: 'ok' } } : l));
      haptic.success();
    },
    [real, power, say, setLocal],
  );

  const startSleep = useCallback(
    async (mins: number) => {
      if (shownRef.current.sleep.mins !== mins) edit((l) => ({ ...l, sleep: { ...l.sleep, mins } }));
      await runSleep(offTime(Date.now(), mins), true);
    },
    [edit, runSleep],
  );

  // The sleep light's timer, whichever of your devices started it.
  const sleepKey = shown.sleep.light;
  const sleep = useMemo(() => {
    if (local.sleep && local.sleep.offAt > now) return { offAt: local.sleep.offAt, ok: local.sleep.timer === 'ok' };
    const d = sleepKey ? real.get(sleepKey) : undefined;
    const t = d?.on ? snap.timers.find((x) => x.deviceId === d.id && x.firedAt == null && x.fireAt > now) : undefined;
    return t ? { offAt: t.fireAt, ok: true } : null;
  }, [local.sleep, now, sleepKey, real, snap.timers]);

  const addSleep = useCallback(async (mins: number) => runSleep(offTime(sleep?.offAt ?? Date.now(), mins), false), [runSleep, sleep]);

  const stopSleep = useCallback(() => {
    const key = localRef.current.sleep?.light ?? shownRef.current.sleep.light;
    const d = key ? real.get(key) : undefined;
    haptic.tick();
    setLocal((l) => ({ ...l, sleep: null }));
    if (!d) return;
    Native?.clearOffTimer(d.id).catch(() => {});
    power([d], false, d.name);
  }, [real, power, setLocal]);

  // ---------------- Finishing charges ----------------

  useEffect(() => {
    if (!loaded || snap.status !== 'ready') return;
    const l = localRef.current;
    const s = settleCharges(l.charges, real, snap.timers, Date.now());
    const z = settleSleep(l.sleep, real, snap.timers, Date.now());
    if (s.charges.length !== l.charges.length || z.run !== l.sleep) setLocal((x) => ({ ...x, charges: s.charges, sleep: z.run }));
    s.clear.forEach((plug) => forget(plug));
    s.turnOff.forEach((plug) => {
      const d = real.get(plug);
      if (d) power([d], false, d.name);
    });
    if (z.turnOff && l.sleep) {
      const d = real.get(l.sleep.light);
      if (d) power([d], false, d.name);
    }
  }, [loaded, snap, real, now, setLocal, forget, power]);

  /** This device's charges, plus plug timers your other device started. */
  const charges = useMemo(() => {
    const mine = local.charges;
    const others: Charge[] = [];
    for (const t of snap.timers) {
      const d = matched.devices.find((x) => x.id === t.deviceId);
      if (!d || d.kind !== 'outlet' || d.key === sleepKey || !d.on || t.firedAt != null || t.fireAt <= now || mine.some((c) => c.plug === d.key)) continue;
      const where = shown.outlets.find((x) => x.refs.includes(d.key))?.name ?? d.name;
      const plain = t.name.replace(/^Den /, '');
      const tail = ` ${timerName(where).slice(4)}`;
      others.push({ chargerId: '', name: plain.endsWith(tail) ? plain.slice(0, -tail.length) : plain, icon: 'battery', color: 'green', mode: 'time', plug: d.key, startedAt: 0, from: null, stop: 85, rate: 1, offAt: t.fireAt, timer: 'ok' });
    }
    return [...mine, ...others];
  }, [local.charges, snap.timers, matched, now, sleepKey, shown.outlets]);

  // ---------------- Widget ----------------

  const lastWidget = useRef('');
  useEffect(() => {
    if (!loaded || !layout) return;
    const text = JSON.stringify(widgetData(shown.chargers, charges, sleep ? { light: '', startedAt: 0, offAt: sleep.offAt, timer: 'ok' } : null));
    if (text === lastWidget.current) return;
    lastWidget.current = text;
    Native?.setWidget(text);
  }, [loaded, layout, shown.chargers, charges, sleep]);

  const value: Ctx = {
    ready: loaded,
    snap,
    layout: shown,
    byKey,
    charges,
    starting,
    sleep,
    battery,
    now,
    local,
    notice,
    say,
    clearNotice,
    edit,
    refresh,
    toggle,
    dim,
    startCharge,
    stopCharge,
    startSleep,
    addSleep,
    stopSleep,
  };
  return <DenContext.Provider value={value}>{children}</DenContext.Provider>;
}
