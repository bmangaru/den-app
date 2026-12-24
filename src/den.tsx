import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import Native, { type Battery } from '../modules/den-home';
import { chargeCards } from './cards';
import { chargeFromTimer, minutesFor, offTime, settleCharges, settleSleep, timerName } from './charging';
import { hsOfKelvin, lookOf, mired, type WhiteNote } from './color';
import * as haptic from './haptics';
import { type Keyed, matchKeys } from './keys';
import { emptyLayout, healLayout, readLayout, seedLayout, type TileView, viewSection, waitsForCloud, withNewDevices } from './layout';
import { addPoint, learn, NO_RATES, reachAt } from './learn';
import type { Charge, Charger, Layout, Local, Look, Snapshot } from './types';
import { otherCharges, overSince, readShared, type SharedCharge, takenOver, worthSending, writeShared } from './shared';
import { lightsData, widgetData } from './widget';

const LAYOUT_KEY = 'den.layout.v1';
const LOCAL_KEY = 'den.local.v1';
const EMPTY: Snapshot = { status: Native ? 'loading' : 'missing', homeName: '', hub: 'none', devices: [], timers: [] };
const NO_LOCAL: Local = { ids: {}, charges: [], sleep: null, lastPlug: null, since: 0, rates: {}, track: null, over: 0 };

type Patch = { on?: boolean; brightness?: number; hue?: number; sat?: number; white?: number | null };
type Pending = Record<string, Patch & { until: number }>;
type Notice = { id: number; text: string; undo?: () => void } | null;
/** What the line at the bottom of Home says. waiting = a new device, and iCloud hasn't answered yet. */
export type Sync = { state: 'idle' | 'busy' | 'done' | 'waiting' | 'off'; at: number };
/** A light and how it should look. level is left alone when it's null. */
export type LookChange = { d: Keyed; look: Look | null; level: number | null };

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
  say: (text: string, note?: boolean, undo?: () => void) => void;
  clearNotice: () => void;
  edit: (fn: (l: Layout) => Layout) => void;
  refresh: () => void;
  sync: Sync;
  /** The pull-down one: syncs the layout, and finishes when every light and outlet has answered. */
  pull: () => Promise<void>;
  toggle: (v: TileView) => void;
  /** One light in a folder, on or off. */
  switchOne: (d: Keyed) => void;
  /** `final` = the finger lifted. */
  dim: (devices: Keyed[], level: number, final: boolean) => void;
  /** Colors, whites and brightness for several lights at once. `final` = the finger lifted. */
  paintLights: (changes: LookChange[], final: boolean) => Promise<void>;
  allOff: (views: TileView[]) => void;
  /** When this light's "Turn off in" timer ends, or null. */
  offAt: (v: TileView) => number | null;
  /** The tile whose timer is being saved. */
  timing: string | null;
  turnOffAt: (v: TileView, at: number) => Promise<void>;
  cancelOff: (v: TileView) => void;
  /** About when this iPhone or iPad reaches its stop, or null while Den is learning. */
  reach: (plug: string, stop: number) => number | null;
  patchLocal: (fn: (l: Local) => Local) => void;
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
  const [sync, setSync] = useState<Sync>({ state: 'idle', at: 0 });
  /** What your other device is charging, as iCloud has it. */
  const [sharedText, setSharedText] = useState('');
  const [starting, setStarting] = useState<string | null>(null);
  const [timing, setTiming] = useState<string | null>(null);
  /** Lights that Den set to a white, by Apple's id. */
  const [whites, setWhites] = useState<Record<string, WhiteNote>>({});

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
      const mine = layoutRef.current;
      const { raw, healed } = healLayout(parse(text || null), mine);
      const cloud = readLayout(raw);
      if (!cloud || cloud.savedAt <= (mine?.savedAt ?? 0)) return;
      // An older Den dropped something: put it back in iCloud too.
      if (healed) setLayout({ ...cloud, savedAt: cloud.savedAt + 1 }, true);
      else setLayout(cloud, false);
    },
    [setLayout],
  );

  const waiting = useCallback(() => waitsForCloud({ savedAt: layoutRef.current?.savedAt ?? 0, cloud: !!Native?.cloudRead(), cloudOn: !!Native?.cloudOn(), since: localRef.current.since, now: Date.now() }), []);

  /** Swaps layouts with iCloud, both ways. The newest one wins. */
  const syncLayout = useCallback((): Sync['state'] => {
    if (!Native?.cloudOn()) return 'off';
    const text = Native.cloudRead();
    takeCloud(text);
    if (waiting()) return 'waiting';
    const mine = layoutRef.current;
    if (!mine?.savedAt) return 'done';
    // iCloud never answered, so this really is the first device: its changes can go up now.
    const real = mine.savedAt < 1e12 ? { ...mine, savedAt: Date.now() } : mine;
    if (real.savedAt > (readLayout(parse(Native.cloudRead() || null))?.savedAt ?? 0)) setLayout(real, true);
    return 'done';
  }, [takeCloud, waiting, setLayout]);

  const pad = useRef<boolean | null>(null);
  const readOther = useCallback(() => {
    if (pad.current != null) setSharedText(Native?.chargeRead(!pad.current) ?? '');
  }, []);

  const say = useCallback((text: string, note = false, undo?: () => void) => {
    if (!note) haptic.warn();
    setNotice({ id: Date.now(), text, undo });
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
    const subs = [Native?.addListener('onHome', (s) => setSnap(s)), Native?.addListener('onLayout', (e) => (takeCloud(e.text), readOther()))];
    (async () => {
      const [rawLayout, rawLocal] = await Promise.all([AsyncStorage.getItem(LAYOUT_KEY), AsyncStorage.getItem(LOCAL_KEY)]).catch(() => [null, null]);
      if (gone) return;
      const savedLocal = parse(rawLocal);
      if (savedLocal) {
        localRef.current = { ...NO_LOCAL, ...savedLocal };
        setLocalState(localRef.current);
      }
      if (!localRef.current.since) setLocal((l) => ({ ...l, since: Date.now() }));
      const saved = readLayout(parse(rawLayout));
      if (saved) {
        layoutRef.current = saved;
        setLayoutState(saved);
      }
      syncLayout();
      setLoaded(true);
      Native?.start().catch(() => {});
    })();
    return () => {
      gone = true;
      subs.forEach((s) => s?.remove());
    };
  }, [takeCloud, readOther, syncLayout, setLocal]);

  const readBattery = useCallback(() => {
    Native?.battery()
      .then((b) => {
        pad.current = b.pad;
        setBattery(b);
        readOther();
      })
      .catch(() => {});
  }, [readOther]);
  const pulling = useRef<Promise<void> | null>(null);
  const pullNow = useCallback(async () => {
    readBattery();
    setNow(Date.now());
    setSync((s) => ({ ...s, state: 'busy' }));
    syncLayout();
    await Native?.refresh().catch(() => {});
    // Once more: iCloud may have brought something in the meantime.
    setSync({ state: syncLayout(), at: Date.now() });
    readOther();
  }, [readBattery, syncLayout, readOther]);
  /** One at a time: pulling down while Den is already syncing waits for that one. */
  const pull = useCallback(() => {
    pulling.current ??= pullNow().finally(() => {
      pulling.current = null;
    });
    return pulling.current;
  }, [pullNow]);
  const refresh = useCallback(() => {
    readBattery();
    setNow(Date.now());
    syncLayout();
    Native?.refresh().catch(() => {});
  }, [readBattery, syncLayout]);

  useEffect(() => {
    readBattery();
    const tick = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      setNow(Date.now());
      readBattery();
    }, 10_000);
    const sub = AppState.addEventListener('change', (st) => {
      // Opening Den is the same as pulling down: everything says how it really is.
      if (st === 'active') pull();
    });
    return () => {
      clearInterval(tick);
      sub.remove();
    };
  }, [readBattery, pull]);

  // The very first time, Apple Home has to connect before there's anything to ask.
  const opened = useRef(false);
  useEffect(() => {
    if (!loaded || snap.status !== 'ready' || opened.current) return;
    opened.current = true;
    pull();
  }, [loaded, snap.status, pull]);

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
          const at = p ? { ...d, on: p.on ?? d.on, brightness: p.brightness ?? d.brightness, hue: p.hue ?? d.hue, sat: p.sat ?? d.sat } : d;
          if (p?.white !== undefined) return [d.key, { ...at, white: p.white }];
          const look = whites[d.id] ? lookOf(at, whites[d.id]) : null;
          return [d.key, look && 'k' in look ? { ...at, white: look.k } : at];
        }),
      ),
    [matched, pending, whites],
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
      // A new device that hasn't heard from iCloud keeps its changes to itself, so they can't replace your real layout.
      const hold = waiting();
      const saved = { ...next, savedAt: hold ? before.savedAt + 1 : Math.max(Date.now(), before.savedAt + 1) };
      shownRef.current = saved;
      setLayout(saved, !hold);
    },
    [setLayout, waiting],
  );

  // ---------------- Switching ----------------

  /** Shows a change right away, while Apple Home catches up. */
  const expect = useCallback((ids: string[], patch: Patch) => {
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
      if (id) await Native?.clearOffTimer([id]).catch(() => {});
    },
    [patchCharges],
  );

  const timersRef = useRef(snap.timers);
  timersRef.current = snap.timers;
  /** Deletes any off timer waiting for these. */
  const dropTimers = useCallback((ids: string[]) => {
    if (timersRef.current.some((t) => t.firedAt == null && t.deviceIds.some((d) => ids.includes(d)))) Native?.clearOffTimer(ids).catch(() => {});
  }, []);

  const toggle = useCallback(
    (v: TileView) => {
      const up = v.devices.filter((d) => d.reachable);
      if (!up.length) return say(`${v.name} isn’t responding`);
      haptic.tick();
      power(up, !v.on, v.name);
      // Turning a plug off by hand ends its charge; same for the sleep light.
      if (v.on) {
        up.forEach((d) => {
          if (d.kind === 'outlet' && localRef.current.charges.some((c) => c.plug === d.key)) forget(d.key);
          if (localRef.current.sleep?.light === d.key) setLocal((l) => ({ ...l, sleep: null }));
        });
        dropTimers(up.map((d) => d.id));
      }
    },
    [power, say, forget, setLocal, dropTimers],
  );

  const switchOne = useCallback(
    (d: Keyed) => {
      if (!d.reachable) return say(`${d.name} isn’t responding`);
      haptic.tick();
      power([d], !d.on, d.name);
      // The folder's off timer stays: it's still right for the others.
      if (d.on && localRef.current.sleep?.light === d.key) setLocal((l) => ({ ...l, sleep: null }));
    },
    [power, say, setLocal],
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

  // Colors go out a little slower than brightness: each one is two changes per light.
  const lastPaint = useRef(0);
  const paintLights = useCallback(
    async (changes: LookChange[], final: boolean) => {
      const up = changes.filter((c) => c.d.reachable);
      if (!up.length || !Native) return;
      const t = Date.now();
      const colors: { id: string; h: number; s: number }[] = [];
      const temps = new Map<number, string[]>();
      const levels = new Map<number, string[]>();
      for (const { d, look, level } of up) {
        const patch: Patch = { on: true };
        if (level != null && d.brightness != null) {
          patch.brightness = level;
          levels.set(level, [...(levels.get(level) ?? []), d.id]);
        }
        if (look && 'k' in look) {
          patch.white = look.k;
          if (d.temp != null) temps.set(look.k, [...(temps.get(look.k) ?? []), d.id]);
          // No white bulbs inside: mix it from color.
          else if (d.hue != null) colors.push({ id: d.id, ...hsOfKelvin(look.k) });
        } else if (look && d.hue != null) {
          Object.assign(patch, { hue: look.h, sat: look.s, white: null });
          colors.push({ id: d.id, ...look });
        }
        expect([d.id], patch);
      }
      if (!final && t - lastPaint.current < 400) return;
      lastPaint.current = t;
      setWhites((w) => {
        const next = { ...w };
        for (const { d, look } of up) {
          if (look && 'k' in look) next[d.id] = { k: look.k, h: d.hue ?? 0, s: d.sat ?? 0 };
          else if (look) delete next[d.id];
        }
        return next;
      });
      const ids = up.map((c) => c.d.id);
      const off = up.filter((c) => !c.d.on).map((c) => c.d.id);
      if (off.length) await Native.setPower(off, true).catch(() => off);
      const n = Native;
      const results = await Promise.all([
        colors.length ? n.setColor(colors.map((c) => c.id), colors.map((c) => c.h), colors.map((c) => c.s)).catch(() => colors.map((c) => c.id)) : [],
        ...[...temps].map(([k, list]) => n.setWhite(list, mired(k)).catch(() => list)),
        ...[...levels].map(([level, list]) => n.setBrightness(list, level).catch(() => list)),
      ]);
      if (!final) return;
      settleSoon(ids);
      const failed = new Set(results.flat());
      if (failed.size) say(failed.size === ids.length ? 'That light isn’t responding' : 'One of those lights isn’t responding');
    },
    [expect, settleSoon, say],
  );

  const allOff = useCallback(
    (views: TileView[]) => {
      const lit = views.filter((v) => v.on);
      const devices = lit.flatMap((v) => v.devices.filter((d) => d.on && d.reachable));
      if (!devices.length) return;
      haptic.thud();
      power(devices, false, 'One of those lights');
      const ids = devices.map((d) => d.id);
      const sleep = localRef.current.sleep;
      if (sleep && devices.some((d) => d.key === sleep.light)) setLocal((l) => ({ ...l, sleep: null }));
      // Keep their timers until the time to undo is over.
      const tidy = setTimeout(() => dropTimers(ids), 7000);
      say(`${lit.length} ${lit.length === 1 ? 'light' : 'lights'} turned off`, true, () => {
        clearTimeout(tidy);
        haptic.tick();
        power(devices, true, 'One of those lights');
        if (sleep) setLocal((l) => (l.sleep ? l : { ...l, sleep }));
      });
    },
    [power, say, setLocal, dropTimers],
  );

  // ---------------- "Turn off in", for any light or folder ----------------

  const sleepName = 'Den Sleep ';
  const offAt = useCallback(
    (v: TileView) => {
      if (!v.on) return null;
      const t = snap.timers.find((x) => x.firedAt == null && x.fireAt > now && v.devices.some((d) => x.deviceIds.includes(d.id)));
      return t?.fireAt ?? null;
    },
    [snap.timers, now],
  );

  const turnOffAt = useCallback(
    async (v: TileView, at: number) => {
      const up = v.devices.filter((d) => d.reachable);
      if (!Native || !up.length) return say(`${v.name} isn’t responding`);
      setTiming(v.tile.id);
      haptic.tap();
      const lit = v.on ? up.filter((d) => d.on) : up;
      if (!v.on && !(await power(up, true, v.name))) return setTiming(null);
      // This timer takes over from the sleep routine's.
      const sleep = localRef.current.sleep;
      if (sleep && lit.some((d) => d.key === sleep.light)) setLocal((l) => ({ ...l, sleep: null }));
      const why = await Native.setOffTimer(timerName('Light', v.name), lit.map((d) => d.id), at).catch((e: any) => String(e?.message ?? e));
      setTiming(null);
      if (why) say(`The off timer didn’t save: ${why}`);
      else haptic.success();
    },
    [power, say, setLocal],
  );

  const cancelOff = useCallback(
    (v: TileView) => {
      haptic.tick();
      const sleep = localRef.current.sleep;
      if (sleep && v.devices.some((d) => d.key === sleep.light)) setLocal((l) => ({ ...l, sleep: null }));
      Native?.clearOffTimer(v.devices.map((d) => d.id)).catch(() => {});
    },
    [setLocal],
  );

  // ---------------- Charging ----------------

  const stopRef = useRef<(plug: string) => void>(() => {});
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
        // A new charge on your automation: start learning how fast this one goes.
        track: c.mode === 'auto' ? { plug, startedAt: t, base: l.rates[plug] ?? NO_RATES, points: [] } : l.track?.plug === plug ? null : l.track,
        charges: [...l.charges, { chargerId: c.id, name: c.name, icon: c.icon, color: c.color, mode: c.mode, plug, startedAt: t, from: c.mode === 'level' ? level : null, stop: c.stop, rate: c.rate, offAt, timer: 'none' }],
      }));
      const problem = await Native.cycle(d.id).catch((e: any) => String(e?.message ?? e));
      if (problem) {
        patchCharges((l) => l.filter((x) => x.plug !== plug));
        setStarting(null);
        return say(`${where}: ${problem}`);
      }
      say(`${where} charger is on`, true, () => stopRef.current(plug));
      if (offAt != null) {
        const why = await Native.setOffTimer(timerName(c.name, where), [d.id], offAt).catch((e: any) => String(e?.message ?? e));
        const mine = () => localRef.current.charges.some((x) => x.plug === plug && x.startedAt === t);
        // Stopped while the timer was being saved: take the timer back.
        if (!mine()) {
          if (!localRef.current.charges.some((x) => x.plug === plug)) await Native.clearOffTimer([d.id]).catch(() => {});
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
          Native.notify(`charge:${plug}`, title, why ? `Den couldn’t set a timer, so turn off ${where} yourself.` : `The ${where} charger should be off now.`, offAt);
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
  stopRef.current = stopCharge;

  // ---------------- Sleep routine ----------------

  const runSleep = useCallback(
    async (offAt: number, turnOn: boolean) => {
      const key = shownRef.current.sleep.light;
      const d = key ? real.get(key) : undefined;
      if (!Native || !key || !d) return say('Pick your sleep light in Setup first');
      if (turnOn && !(await power([d], true, d.name))) return;
      setLocal((l) => ({ ...l, sleep: { light: key, startedAt: Date.now(), offAt, timer: 'none' } }));
      const why = await Native.setOffTimer(timerName('Sleep', d.name), [d.id], offAt).catch((e: any) => String(e?.message ?? e));
      if (why) {
        setLocal((l) => (l.sleep ? { ...l, sleep: { ...l.sleep, timer: 'failed' } } : l));
        return say(`The light is on, but the off timer didn’t save: ${why}`);
      }
      // Turned off while the timer was being saved: take the timer back.
      if (!localRef.current.sleep) return void Native.clearOffTimer([d.id]).catch(() => {});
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
    const t = d?.on ? snap.timers.find((x) => x.deviceIds.includes(d.id) && x.name.startsWith(sleepName) && x.firedAt == null && x.fireAt > now) : undefined;
    return t ? { offAt: t.fireAt, ok: true } : null;
  }, [local.sleep, now, sleepKey, real, snap.timers]);

  const addSleep = useCallback(async (mins: number) => runSleep(offTime(sleep?.offAt ?? Date.now(), mins), false), [runSleep, sleep]);

  const stopSleep = useCallback(() => {
    const key = localRef.current.sleep?.light ?? shownRef.current.sleep.light;
    const d = key ? real.get(key) : undefined;
    haptic.tick();
    setLocal((l) => ({ ...l, sleep: null }));
    if (!d) return;
    Native?.clearOffTimer([d.id]).catch(() => {});
    power([d], false, d.name);
  }, [real, power, setLocal]);

  // ---------------- Finishing charges ----------------

  useEffect(() => {
    if (!loaded || snap.status !== 'ready') return;
    const l = localRef.current;
    const others = readShared(sharedText);
    const over = overSince(others, real, l.over, Date.now());
    if (over !== l.over) setLocal((x) => ({ ...x, over }));
    const gone = l.charges.filter((c) => takenOver(c, others, snap.timers, real.get(c.plug)?.id, Date.now()));
    if (gone.length) return patchCharges((x) => x.filter((c) => !gone.includes(c)));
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
  }, [loaded, snap, real, now, sharedText, setLocal, patchCharges, forget, power]);

  // ---------------- Learning how fast this iPhone or iPad charges ----------------

  useEffect(() => {
    const t = local.track;
    if (!t || !battery || battery.level < 0) return;
    const c = local.charges.find((x) => x.plug === t.plug && x.mode === 'auto');
    // Over, or replaced: what it learned is already saved.
    if (!c || c.startedAt !== t.startedAt) return setLocal((l) => ({ ...l, track: null }));
    if (!battery.charging || battery.level > c.stop) return;
    const next = addPoint(t, battery.level, Date.now());
    if (next !== t) setLocal((l) => ({ ...l, track: next, rates: { ...l.rates, [t.plug]: learn(next) } }));
  }, [battery, local.track, local.charges, setLocal]);

  const reach = useCallback(
    (plug: string, stop: number) => {
      const rates = local.rates[plug] ?? NO_RATES;
      if (local.track?.plug === plug) return reachAt(local.track, rates, stop, now);
      // Not started yet: guess from the battery as it is.
      return battery && battery.level >= 0 ? reachAt({ plug, startedAt: now, base: rates, points: [{ at: now, level: battery.level }] }, rates, stop, now) : null;
    },
    [local.rates, local.track, now, battery],
  );

  /** This device's charges, plus the ones your other device started. */
  const charges = useMemo(() => {
    const mine = local.charges;
    const others: Charge[] = [];
    for (const t of snap.timers) {
      const d = matched.devices.find((x) => t.deviceIds.includes(x.id));
      if (!d || d.kind !== 'outlet' || d.key === sleepKey || t.name.startsWith('Den Light ') || !d.on || t.firedAt != null || t.fireAt <= now || mine.some((c) => c.plug === d.key)) continue;
      const where = shown.outlets.find((x) => x.refs.includes(d.key))?.name ?? d.name;
      others.push(chargeFromTimer(t, d.key, where, shown.chargers));
    }
    const theirs = otherCharges(readShared(sharedText), !battery?.pad, real, local.over, now);
    return [...mine, ...others, ...theirs.filter((c) => ![...mine, ...others].some((x) => x.plug === c.plug))];
  }, [local.charges, local.over, snap.timers, matched, real, now, sleepKey, shown.outlets, shown.chargers, sharedText, battery?.pad]);

  // Tells your other device about this one's own battery. AirPods and the rest are already in Apple Home, as timers.
  const lastShared = useRef<SharedCharge[] | null>(null);
  useEffect(() => {
    if (!loaded || !battery) return;
    lastShared.current ??= readShared(Native?.chargeRead(battery.pad) ?? '');
    const list = local.charges
      .filter((c) => c.mode === 'auto')
      .map((c): SharedCharge => {
        const last = local.track?.plug === c.plug ? local.track.points[local.track.points.length - 1] : undefined;
        const known = battery.charging && battery.level >= 0;
        return { plug: c.plug, startedAt: c.startedAt, icon: c.icon, color: c.color, stop: c.stop, level: last?.level ?? (known ? battery.level : null), at: last?.at ?? now, end: known ? reach(c.plug, c.stop) : null };
      });
    if (!worthSending(lastShared.current, list)) return;
    lastShared.current = list;
    Native?.chargeWrite(battery.pad, writeShared(list));
  }, [loaded, battery, local.charges, local.track, now, reach]);

  // ---------------- Widget ----------------

  const lastWidget = useRef('');
  useEffect(() => {
    if (!loaded || !layout) return;
    const text = JSON.stringify(widgetData(shown.chargers, charges.filter((c) => !c.other), sleep ? { light: '', startedAt: 0, offAt: sleep.offAt, timer: 'ok' } : null));
    if (text === lastWidget.current) return;
    lastWidget.current = text;
    Native?.setWidget(text);
  }, [loaded, layout, shown.chargers, charges, sleep]);

  // Lights can change many times a second while you drag, so the widget gets the last one, a moment later.
  const lights = useMemo(() => (snap.status === 'ready' ? JSON.stringify(lightsData(viewSection(shown, 'lights', byKey))) : ''), [snap.status, shown, byKey]);
  const lightsRef = useRef(lights);
  lightsRef.current = lights;
  const lastLights = useRef('');
  const sendLights = useCallback(() => {
    if (!lightsRef.current || lightsRef.current === lastLights.current) return;
    lastLights.current = lightsRef.current;
    Native?.setLights(lightsRef.current);
  }, []);
  useEffect(() => {
    const t = setTimeout(sendLights, 800);
    return () => clearTimeout(t);
  }, [lights, sendLights]);

  // ---------------- The Lock Screen card, for charges started on this device ----------------

  const cards = useMemo(() => {
    if (!loaded || snap.status !== 'ready') return '';
    const room = (plug: string) => {
      const t = shown.outlets.find((x) => x.refs.includes(plug));
      return { name: t?.name ?? byKey.get(plug)?.name ?? '', icon: t?.icon ?? ('plug' as const), color: t?.color ?? ('blue' as const) };
    };
    return JSON.stringify(
      chargeCards(local.charges, room, (c) => {
        if (!battery || battery.level < 0) return null;
        // The moment it last went up 1%, so the bar keeps moving from there.
        const last = local.track?.plug === c.plug ? local.track.points[local.track.points.length - 1] : undefined;
        const end = battery.charging ? reach(c.plug, c.stop) : null;
        return { name: battery.pad ? 'This iPad' : 'This iPhone', level: last?.level ?? battery.level, at: last?.at ?? c.startedAt, end: end && offTime(end, 0) };
      }),
    );
  }, [loaded, snap.status, local.charges, local.track, battery, reach, shown.outlets, byKey]);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  useEffect(() => {
    if (cards) Native?.showCards(cards);
  }, [cards]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') return sendLights();
      // iOS only lets a card start while Den is open, so try again for one that couldn't.
      if (cardsRef.current) Native?.showCards(cardsRef.current);
    });
    return () => sub.remove();
  }, [sendLights]);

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
    sync,
    pull,
    toggle,
    switchOne,
    dim,
    paintLights,
    allOff,
    offAt,
    timing,
    turnOffAt,
    cancelOff,
    reach,
    patchLocal: setLocal,
    startCharge,
    stopCharge,
    startSleep,
    addSleep,
    stopSleep,
  };
  return <DenContext.Provider value={value}>{children}</DenContext.Provider>;
}
