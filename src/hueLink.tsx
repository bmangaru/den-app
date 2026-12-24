import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import Native from '../modules/den-home';
import { lookOf, shuffleHues } from './color';
import { useDen } from './den';
import { groupFor, type HueHome, isHue, matchLights, playScene, readHome, SCENE } from './hue';
import type { TileView } from './layout';

/** Kept in this device's Keychain, never in iCloud or on GitHub. */
type Link = { host: string; id: string; key: string };
const SECRET = 'hue';

type Ctx = {
  linked: boolean;
  host: string;
  home: HueHome | null;
  /** Why the last try didn't work, or ''. */
  problem: string;
  /** device key → the light's id on the bridge. */
  match: Record<string, string>;
  /** Waits for you to press the round button. Resolves '' when connected, or why not. */
  connect: (typed?: string) => Promise<string>;
  stopConnecting: () => void;
  forget: () => void;
  reload: () => Promise<void>;
  /** Can this folder fade? Every color light in it has to be a Hue. */
  canPlay: (v: TileView) => boolean;
  playing: (v: TileView) => boolean;
  /** `hues` = a new set to start from (Shuffle). Resolves false when it didn't start. */
  play: (v: TileView, speed: number, hues?: number[]) => Promise<boolean>;
  pause: (v: TileView) => Promise<void>;
  /** A light got a color by hand, which ends the fade on it. */
  touched: (v: TileView) => void;
};

const HueContext = createContext<Ctx | null>(null);
export function useHue(): Ctx {
  const ctx = useContext(HueContext);
  if (!ctx) throw new Error('useHue must be used inside HueProvider');
  return ctx;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const parse = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Philips' own finder: it knows the bridges on the Wi-Fi you're asking from. */
async function findBridges(): Promise<{ host: string; id: string }[]> {
  if (Platform.OS === 'web') return [{ host: '192.168.1.20', id: 'demo' }];
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  try {
    const list = await (await fetch('https://discovery.meethue.com/', { signal: stop.signal })).json();
    return Array.isArray(list) ? list.filter((b) => b?.internalipaddress).map((b) => ({ host: String(b.internalipaddress), id: String(b.id ?? '').toLowerCase() })) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const colorLights = (v: TileView) => v.devices.filter((d) => d.hue != null);

export function HueProvider({ children }: { children: React.ReactNode }) {
  const { ready, byKey, local, say } = useDen();
  const [link, setLinkState] = useState<Link | null>(null);
  const linkRef = useRef<Link | null>(null);
  const [home, setHome] = useState<HueHome | null>(null);
  const homeRef = useRef<HueHome | null>(null);
  const [problem, setProblem] = useState('');
  const run = useRef(0);

  const setLink = useCallback((next: Link | null) => {
    linkRef.current = next;
    setLinkState(next);
    Native?.secretWrite(SECRET, next ? JSON.stringify(next) : '');
  }, []);
  const keep = useCallback((h: HueHome | null) => {
    homeRef.current = h;
    setHome(h);
  }, []);

  /** One request to the bridge. Throws a plain sentence when it doesn't work. */
  const ask = useCallback(
    async (method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<any[]> => {
      const at = linkRef.current;
      if (!Native || !at) throw new Error('Connect your Hue Bridge in Setup first');
      const send = (l: Link) => Native!.hueSend(l.host, l.id, method, `/clip/v2/resource${path}`, l.key, body ? JSON.stringify(body) : '');
      let answer = await send(at);
      if (!answer.status) {
        // Routers move things around: see if the same bridge has a new address.
        const moved = (await findBridges()).find((b) => b.id === at.id && b.host !== at.host);
        if (moved) {
          setLink({ ...at, host: moved.host });
          answer = await send({ ...at, host: moved.host });
        }
      }
      if (!answer.status) throw new Error('Can’t reach your Hue Bridge. Are you on your home Wi-Fi?');
      if (answer.status === 401 || answer.status === 403) throw new Error('Your Hue Bridge doesn’t know Den anymore. Connect it again in Setup.');
      const got = parse(answer.text);
      if (answer.status >= 300) throw new Error(`Hue Bridge: ${got?.errors?.[0]?.description ?? answer.status}`);
      return got?.data ?? [];
    },
    [setLink],
  );

  const reload = useCallback(async () => {
    if (!linkRef.current) return;
    try {
      keep(readHome(await ask('GET', '')));
      setProblem('');
    } catch (e: any) {
      setProblem(String(e?.message ?? e));
    }
  }, [ask, keep]);

  useEffect(() => {
    if (!ready) return;
    const saved = parse(Native?.secretRead(SECRET) ?? '');
    if (saved?.host && saved?.key) {
      linkRef.current = saved;
      setLinkState(saved);
      reload();
    }
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') reload();
    });
    return () => sub.remove();
  }, [ready, reload]);

  // ---------------- Connecting ----------------

  const connect = useCallback(
    async (typed?: string) => {
      if (!Native) return 'Den needs a newer build from TestFlight';
      const mine = ++run.current;
      const found = typed ? [{ host: typed.trim(), id: '' }] : await findBridges();
      if (mine !== run.current) return 'stopped';
      if (!found.length) return 'No Hue Bridge found. Make sure you’re on your home Wi-Fi, or type its address.';
      for (const b of found) {
        if (b.id) continue;
        const a = await Native.hueSend(b.host, '', 'GET', '/api/config', '', '').catch(() => null);
        b.id = String(parse(a?.text ?? '')?.bridgeid ?? '').toLowerCase();
      }
      let why = '';
      let silent = 0;
      // About a minute and a half to get to the bridge and press it.
      for (let i = 0; i < 60; i++) {
        for (const b of found) {
          const a = await Native.hueSend(b.host, b.id, 'POST', '/api', '', JSON.stringify({ devicetype: 'den#ios' })).catch((e: any) => ({ status: 0, text: String(e?.message ?? e) }));
          if (mine !== run.current) return 'stopped';
          const first = parse(a.text)?.[0];
          const key = first?.success?.username;
          if (key) {
            setLink({ host: b.host, id: b.id, key });
            await reload();
            return '';
          }
          // 101 = not pressed yet.
          silent = a.status ? 0 : silent + 1;
          why = !a.status ? 'Can’t reach your Hue Bridge. If iOS asked about your local network, pick Allow.' : first?.error && first.error.type !== 101 ? first.error.description : '';
        }
        if (silent > 6 * found.length) break;
        await wait(1500);
        if (mine !== run.current) return 'stopped';
      }
      return why || 'The button wasn’t pressed in time. Try again when you’re next to the bridge.';
    },
    [reload, setLink],
  );
  const stopConnecting = useCallback(() => {
    run.current++;
  }, []);
  const forget = useCallback(() => {
    run.current++;
    setLink(null);
    keep(null);
    setProblem('');
  }, [setLink, keep]);

  // ---------------- Which light is which ----------------

  const match = useMemo(() => (home ? matchLights([...byKey.values()], home, local.hueMap) : {}), [home, byKey, local.hueMap]);

  const canPlay = useCallback((v: TileView) => v.tile.folder && colorLights(v).length > 1 && colorLights(v).every(isHue), []);
  const idsOf = useCallback((v: TileView) => colorLights(v).filter((d) => d.reachable).map((d) => ({ d, id: match[d.key] })), [match]);
  const playing = useCallback(
    (v: TileView) => {
      if (!home || !v.on) return false;
      const ids = new Set(idsOf(v).map((x) => x.id));
      return home.lights.some((l) => ids.has(l.id) && l.playing);
    },
    [home, idsOf],
  );
  const mark = useCallback(
    (ids: string[], on: boolean) => {
      if (homeRef.current) keep({ ...homeRef.current, lights: homeRef.current.lights.map((l) => (ids.includes(l.id) ? { ...l, playing: on } : l)) });
    },
    [keep],
  );

  // ---------------- Play ----------------

  const play = useCallback(
    async (v: TileView, speed: number, hues?: number[]) => {
      try {
        if (!homeRef.current) await reload();
        const lights = idsOf(v);
        const missing = lights.filter((x) => !x.id);
        if (!homeRef.current) throw new Error('Can’t reach your Hue Bridge. Are you on your home Wi-Fi?');
        if (missing.length) throw new Error(`Den can’t tell which Hue light ${missing[0].d.room} ${missing[0].d.name} is. Pick it in Setup, under Hue Bridge.`);
        if (lights.length < 2) throw new Error(`${v.name} isn’t responding`);
        // Start from the colors they have now, or a new set if any of them is white.
        const now = lights.map((x) => (x.d.white != null ? null : lookOf(x.d)));
        const start = hues ?? (now.every((l) => l && 'h' in l && l.s > 20) ? now.map((l) => (l as { h: number }).h) : shuffleHues(lights.length, Math.random() * 360));
        const ids = lights.map((x) => x.id);
        const body = playScene(lights.map((x, i) => ({ id: x.id, hue: start[i], level: x.d.brightness ?? 100 })), speed);

        // Den keeps one scene, in the room or zone that holds exactly these lights.
        let group = groupFor(homeRef.current, ids);
        if (!group) {
          const name = `Den ${v.name}`.slice(0, 32);
          const [made] = await ask('POST', '/zone', { type: 'zone', metadata: { name, archetype: 'other' }, children: ids.map((rid) => ({ rid, rtype: 'light' })) });
          group = { id: made.rid, type: 'zone', name, lights: ids };
        }
        let scene = homeRef.current.scenes.find((s) => s.group === group!.id && s.name === SCENE)?.id;
        if (scene) await ask('PUT', `/scene/${scene}`, body);
        else {
          const [made] = await ask('POST', '/scene', { type: 'scene', metadata: { name: SCENE }, group: { rid: group.id, rtype: group.type }, ...body });
          scene = made.rid as string;
        }
        await ask('PUT', `/scene/${scene}`, { recall: { action: 'dynamic_palette' } });
        await reload();
        mark(ids, true);
        return true;
      } catch (e: any) {
        say(String(e?.message ?? e));
        return false;
      }
    },
    [ask, idsOf, mark, reload, say],
  );

  const pause = useCallback(
    async (v: TileView) => {
      const lights = idsOf(v).filter((x) => x.id);
      mark(lights.map((x) => x.id), false);
      try {
        // Giving each light the color it's on right now ends the fade there.
        const now = await ask('GET', '/light');
        for (const { id } of lights) {
          const xy = now.find((l) => l.id === id)?.color?.xy;
          if (xy) await ask('PUT', `/light/${id}`, { color: { xy } });
        }
      } catch (e: any) {
        say(String(e?.message ?? e));
      }
    },
    [ask, idsOf, mark, say],
  );

  const touched = useCallback((v: TileView) => mark(idsOf(v).map((x) => x.id), false), [idsOf, mark]);

  const value: Ctx = { linked: !!link, host: link?.host ?? '', home, problem, match, connect, stopConnecting, forget, reload, canPlay, playing, play, pause, touched };
  return <HueContext.Provider value={value}>{children}</HueContext.Provider>;
}
