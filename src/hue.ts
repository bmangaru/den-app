import { fromXY, toXY, turn } from './color';
import type { Keyed } from './keys';

/** Philips Hue's bridge, spoken to in its own language (CLIP API v2). Only the rules; src/hueLink.tsx does the talking. */

type Rid = { rid: string; rtype: string };
export type HueLight = { id: string; name: string; room: string; color: boolean; playing: boolean; /** The color it's really showing now. */ hs: { h: number; s: number } | null };
export type HueGroup = { id: string; type: 'room' | 'zone'; name: string; lights: string[] };
export type HueHome = { lights: HueLight[]; groups: HueGroup[]; scenes: { id: string; name: string; group: string }[] };

const DYNAMIC = 'dynamic_palette';
/** Is it fading, and what color is it right now? Straight from the bridge. */
const lightNow = (l: any): Pick<HueLight, 'playing' | 'hs'> => ({ playing: l?.dynamics?.status === DYNAMIC, hs: l?.color?.xy ? fromXY(l.color.xy.x, l.color.xy.y) : null });
/** Does this scene run as a fade right now? */
export const sceneRuns = (s: any) => s?.status?.active === DYNAMIC;

/** Puts a fresh GET /light (and the scene Den plays) into what's already known. */
export function refreshLights(home: HueHome, lights: any[], fading: string[]): HueHome {
  return {
    ...home,
    lights: home.lights.map((l) => {
      const now = lights.find((x) => x?.id === l.id);
      return now ? { ...l, ...lightNow(now), playing: lightNow(now).playing || fading.includes(l.id) } : l;
    }),
  };
}

/** The name of the one scene Den keeps in each room or zone it plays. */
export const SCENE = 'Den Play';

/** Philips' lighting company also makes WiZ, so this alone doesn't mean it's on the bridge. */
export const isHue = (d: Pick<Keyed, 'maker'>) => /signify|philips|hue/i.test(d.maker);

/** Everything on the bridge (GET /clip/v2/resource), sorted out. */
export function readHome(data: any[]): HueHome {
  const of = (type: string) => data.filter((r) => r?.type === type);
  const lightsOf = (children: Rid[]) =>
    children.flatMap((c) => (c.rtype === 'light' ? [c.rid] : (of('device').find((d) => d.id === c.rid)?.services ?? []).filter((s: Rid) => s.rtype === 'light').map((s: Rid) => s.rid)));
  const groups: HueGroup[] = [...of('room'), ...of('zone')].map((g) => ({ id: g.id, type: g.type, name: g.metadata?.name ?? '', lights: lightsOf(g.children ?? []) }));
  const lights: HueLight[] = of('light').map((l) => ({
    id: l.id,
    name: of('device').find((d) => d.id === l.owner?.rid)?.metadata?.name ?? l.metadata?.name ?? '',
    room: groups.find((g) => g.type === 'room' && g.lights.includes(l.id))?.name ?? '',
    color: !!l.color,
    ...lightNow(l),
  }));
  return { lights, groups, scenes: of('scene').map((s) => ({ id: s.id, name: s.metadata?.name ?? '', group: s.group?.rid ?? '' })) };
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** "Desk Left", also when Apple Home calls it "Left" in Desk, or "Desk Left" in Desk. */
export const fullName = (d: Pick<Keyed, 'name' | 'room'>) => (!d.room || `${plain(d.name)} `.startsWith(`${plain(d.room)} `) ? d.name : `${d.room} ${d.name}`).trim();
const words = (s: string) => new Set(plain(s).split(' ').filter(Boolean));

/** How sure Den is that an Apple Home light and a bridge light are the same one. */
function score(d: Keyed, l: HueLight) {
  const mine = [...new Set([d.name, ...d.names].map(plain))];
  const theirs = plain(l.name);
  const room = d.room && plain(d.room) === plain(l.room) ? 4 : 0;
  if (mine.includes(theirs)) return 10 + room;
  if (theirs === plain(`${d.room} ${d.name}`)) return 9 + room;
  // "Left" in Desk ↔ "Desk left bulb"
  const w = words(l.name);
  const inName = [...words(d.name)].every((x) => w.has(x));
  const roomInName = [...words(d.room)].every((x) => w.has(x)) && !!d.room;
  return (inName ? 4 : 0) + (room || (roomInName ? 3 : 0));
}

/**
 * Which bridge light each Apple Home light is. Your own picks (`byHand`) win.
 * Apple Home doesn't always say who made a light, so the same full name as one on the bridge is enough.
 */
export function matchLights(devices: Keyed[], home: HueHome, byHand: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const free = new Map(home.lights.map((l) => [l.id, l]));
  const todo = devices.filter((d) => {
    const id = byHand[d.key];
    if (!id || !free.has(id)) return d.kind === 'light';
    out[d.key] = id;
    free.delete(id);
    return false;
  });
  const pairs = todo.flatMap((d) => [...free.values()].map((l) => ({ d, l, n: score(d, l) + (isHue(d) ? 0.5 : 0) }))).filter((p) => p.n >= (isHue(p.d) ? 7 : 9));
  pairs.sort((a, b) => b.n - a.n);
  for (const p of pairs) {
    if (out[p.d.key] || !free.has(p.l.id)) continue;
    // Two equally good answers would be a guess.
    const rivals = pairs.filter((x) => x !== p && x.n === p.n && ((x.d === p.d && free.has(x.l.id)) || (x.l === p.l && !out[x.d.key])));
    if (rivals.length) continue;
    out[p.d.key] = p.l.id;
    free.delete(p.l.id);
  }
  // Same room, same number left over: for Play it doesn't matter which one is which.
  for (const room of new Set(todo.map((d) => plain(d.room)))) {
    if (!room) continue;
    const mine = todo.filter((d) => isHue(d) && plain(d.room) === room && !out[d.key]);
    const theirs = [...free.values()].filter((l) => plain(l.room) === room);
    if (!mine.length || mine.length !== theirs.length) continue;
    mine.forEach((d, i) => {
      out[d.key] = theirs[i].id;
      free.delete(theirs[i].id);
    });
  }
  return out;
}

/**
 * The colors Play fades between: each light's own color, then the one next to it on the wheel.
 * Red with green-blue fades to orange with blue, so it always looks matched. The bridge takes up to 9.
 */
export function paletteHues(hues: number[]) {
  const out: number[] = [];
  for (const step of [0, 35]) for (const h of hues) if (!out.some((o) => Math.abs(o - turn(h + step)) < 8)) out.push(turn(Math.round(h + step)));
  return out.slice(0, 9);
}

/**
 * Notch 1–10 as the bridge's 0–1. Tried on Brian's lights: 0.6 is a touch too slow, 0.7 too fast, and 0.9
 * changes color every second. So the whole slider sits around the middle of that.
 */
export const hueSpeed = (notch: number) => {
  const n = Math.max(1, Math.min(10, notch));
  return Number((n <= 5 ? 0.58 + (n - 1) * 0.015 : 0.64 + (n - 5) * 0.016).toFixed(3));
};

/** The scene to save on the bridge: where each light starts, and what they fade between. */
export function playScene(lights: { id: string; hue: number; level: number }[], speed: number) {
  const level = Math.max(1, Math.round(lights.reduce((n, l) => n + l.level, 0) / Math.max(1, lights.length)));
  return {
    actions: lights.map((l) => ({ target: { rid: l.id, rtype: 'light' }, action: { on: { on: true }, dimming: { brightness: l.level }, color: { xy: toXY(l.hue, 100) } } })),
    palette: { color: paletteHues(lights.map((l) => l.hue)).map((h) => ({ color: { xy: toXY(h, 100) }, dimming: { brightness: level } })), dimming: [], color_temperature: [] },
    speed: hueSpeed(speed),
  };
}

/** A room or zone that holds exactly these lights. */
export function groupFor(home: HueHome, ids: string[]) {
  return home.groups.find((g) => g.lights.length === ids.length && ids.every((id) => g.lights.includes(id)));
}
