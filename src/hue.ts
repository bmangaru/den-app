import { toXY, turn } from './color';
import type { Keyed } from './keys';

/** Philips Hue's bridge, spoken to in its own language (CLIP API v2). Only the rules; src/hueLink.tsx does the talking. */

type Rid = { rid: string; rtype: string };
export type HueLight = { id: string; name: string; room: string; color: boolean; playing: boolean };
export type HueGroup = { id: string; type: 'room' | 'zone'; name: string; lights: string[] };
export type HueHome = { lights: HueLight[]; groups: HueGroup[]; scenes: { id: string; name: string; group: string }[] };

/** The name of the one scene Den keeps in each room or zone it plays. */
export const SCENE = 'Den Play';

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
    playing: l.dynamics?.status === 'dynamic_palette',
  }));
  return { lights, groups, scenes: of('scene').map((s) => ({ id: s.id, name: s.metadata?.name ?? '', group: s.group?.rid ?? '' })) };
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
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

/** Which bridge light each Apple Home light is. Your own picks (`byHand`) win. */
export function matchLights(devices: Keyed[], home: HueHome, byHand: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const free = new Map(home.lights.map((l) => [l.id, l]));
  const todo = devices.filter((d) => {
    const id = byHand[d.key];
    if (!id || !free.has(id)) return isHue(d);
    out[d.key] = id;
    free.delete(id);
    return false;
  });
  const pairs = todo.flatMap((d) => [...free.values()].map((l) => ({ d, l, n: score(d, l) }))).filter((p) => p.n >= 7);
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
    const mine = todo.filter((d) => plain(d.room) === room && !out[d.key]);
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

/** Notch 1–10 as the bridge's 0–1. */
export const hueSpeed = (notch: number) => Math.max(0.05, Math.min(1, notch / 10));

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
