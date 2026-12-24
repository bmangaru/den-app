import type { ColorKey, IconKey } from './icons';
import type { Keyed } from './keys';
import { lookOf, paint } from './color';
import type { Charger, Layout, Scene, Section, Tile } from './types';

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const DEFAULT_CHARGERS: Charger[] = [
  { id: 'phone', name: 'iPhone/iPad', icon: 'phone', color: 'blue', mode: 'auto', mins: 60, stop: 85, rate: 1 },
  { id: 'airpods', name: 'AirPods/Other', icon: 'airpods', color: 'teal', mode: 'level', mins: 60, stop: 85, rate: 1 },
  { id: 'jbl', name: 'JBL speaker', icon: 'speaker', color: 'orange', mode: 'time', mins: 120, stop: 85, rate: 1 },
];

export function emptyLayout(): Layout {
  return { v: 1, savedAt: 0, looks: 1, outlets: [], lights: [], chargers: DEFAULT_CHARGERS, sleep: { light: null, plug: null, afterHour: 20, mins: 30 } };
}

/** Where a device goes the first time Den sees it. */
export function sectionOf(d: Keyed): Section {
  if (d.kind === 'light' || d.lamp) return 'lights';
  return /light|lamp|pole/i.test(d.name) ? 'lights' : 'outlets';
}

const isCharger = (d: Keyed) => d.kind === 'outlet' && /charg|usb/i.test(d.name);

/** A sensible first icon, guessed from the name. */
export function guessIcon(name: string, section: Section): IconKey {
  const has = (re: RegExp) => re.test(name);
  if (has(/x-?ma[sx]|christmas|tree/i)) return 'tree';
  if (has(/outside|porch|outdoor/i)) return 'house';
  if (has(/tv|gradient/i)) return 'tv';
  if (has(/pole|floor/i)) return 'pole';
  if (has(/desk/i)) return 'desk';
  if (has(/roof|ceiling/i)) return 'ceiling';
  if (has(/shelf/i)) return 'shelf';
  if (has(/strip/i)) return 'strip';
  if (has(/lamp/i)) return 'lamp';
  return section === 'lights' ? 'bulb' : 'plug';
}

/** Each room you charge in looks different, so you can't mix them up. null = no idea which room it is. */
export function roomLook(name: string): { icon: IconKey; color: ColorKey } | null {
  if (/bed/i.test(name)) return { icon: 'bed', color: 'purple' };
  if (/downstairs|living|family|basement|sofa|couch/i.test(name)) return { icon: 'sofa', color: 'blue' };
  if (/desk|office|study/i.test(name)) return { icon: 'desk', color: 'teal' };
  return null;
}

const colorFor = (section: Section): ColorKey => (section === 'lights' ? 'orange' : 'blue');

/** A tile for one device. Names like "Left" get their room in front, so they make sense alone. */
export function singleTile(d: Keyed, section: Section): Tile {
  const vague = /^(left|right|middle|center|light|outlet|lamp|plug)$/i.test(d.name.trim());
  let name: string | null = vague && d.room ? `${d.room} ${d.name}` : null;
  // "Downstairs Charger" → "Downstairs": the page already says it's for charging.
  if (isCharger(d)) name = d.name.replace(/\s*charger$/i, '').trim() || null;
  if (/gradient/i.test(d.name)) name = 'TV Gradient';
  return { id: `d:${d.key}`, name, icon: guessIcon(`${d.room} ${d.name}`, section), color: colorFor(section), refs: [d.key], folder: false, hidden: false, charger: section === 'outlets' && isCharger(d), allOff: null, scenes: [], ...(section === 'outlets' && isCharger(d) ? roomLook(d.name) : null) };
}

/** The layout on a brand-new install: rooms with several bulbs become folders. */
export function seedLayout(devices: Keyed[]): Layout {
  const layout = emptyLayout();
  const bulbs = new Map<string, Keyed[]>();
  for (const d of devices) if (d.kind === 'light') bulbs.set(d.room, [...(bulbs.get(d.room) ?? []), d]);
  const inFolder = new Set<string>();
  for (const [room, list] of bulbs) {
    if (!room || list.length < 2) continue;
    list.forEach((d) => inFolder.add(d.key));
    layout.lights.push({
      id: `f:${room.toLowerCase()}`,
      name: room,
      icon: guessIcon(room, 'lights'),
      color: 'orange',
      refs: list.map((d) => d.key),
      folder: true,
      // The old LIFX bulbs start hidden; Setup brings them back.
      hidden: /lifx/i.test(room),
      charger: false,
      allOff: null,
      scenes: [],
    });
  }
  for (const d of devices) {
    if (inFolder.has(d.key)) continue;
    const section = sectionOf(d);
    layout[section].push(singleTile(d, section));
  }
  // Downstairs first, like Brian's old shortcut.
  layout.outlets.sort((a, b) => Number(b.charger) - Number(a.charger));
  // Anything that isn't answering starts at the bottom.
  const up = new Set(devices.filter((d) => d.reachable).map((d) => d.key));
  layout.lights.sort((a, b) => Number(b.refs.some((r) => up.has(r))) - Number(a.refs.some((r) => up.has(r))));
  layout.sleep.light = devices.find((d) => /light pole/i.test(d.name))?.key ?? null;
  layout.sleep.plug = layout.outlets.find((t) => t.charger && /bedroom/i.test(t.name ?? t.refs[0]))?.refs[0] ?? null;
  return layout;
}

/** Adds a tile for any device that isn't in the layout yet. */
export function withNewDevices(layout: Layout, devices: Keyed[]): Layout {
  const known = new Set([...layout.outlets, ...layout.lights].flatMap((t) => t.refs));
  const fresh = devices.filter((d) => !known.has(d.key));
  if (!fresh.length) return layout;
  const next = { ...layout, outlets: [...layout.outlets], lights: [...layout.lights] };
  for (const d of fresh) {
    const section = sectionOf(d);
    next[section].push(singleTile(d, section));
  }
  return next;
}

export type TileView = {
  tile: Tile;
  section: Section;
  name: string;
  devices: Keyed[];
  reachable: boolean;
  on: boolean;
  /** Average brightness of what can dim, or null. */
  level: number | null;
  sub: string;
  /** It can dim or change color, so tapping it opens it and a power button switches it. */
  adjust: boolean;
  /** While it's on: what each of its lights shows. null = just on, with no color of its own. Empty when none has a color. */
  paints: (string | null)[];
};

/** A light that's off, in the icon of a folder that's partly on. */
export const DARK = '#454E5C';

/** Something you can change besides on and off. */
export const canAdjust = (d: Keyed) => d.brightness != null || d.hue != null || d.temp != null;

export function viewTile(tile: Tile, section: Section, byKey: Map<string, Keyed>): TileView | null {
  const devices = tile.refs.map((r) => byKey.get(r)).filter((d): d is Keyed => !!d);
  if (!devices.length) return null;
  const up = devices.filter((d) => d.reachable);
  const lit = up.filter((d) => d.on);
  const dims = (lit.length ? lit : up).filter((d) => d.brightness != null);
  const level = dims.length ? Math.round(dims.reduce((n, d) => n + d.brightness!, 0) / dims.length) : null;
  const on = lit.length > 0;
  let sub = 'Off';
  if (!up.length) sub = 'No response';
  // One side of the room is on: say so, instead of a brightness that sounds like all of it.
  else if (on && lit.length < devices.length) sub = `${lit.length} of ${devices.length} on`;
  else if (on) sub = level != null ? `${level}%` : 'On';
  const shows = on ? devices.map((d) => (!d.reachable || !d.on ? DARK : paint(d.white != null ? { k: d.white } : lookOf(d)))) : [];
  const paints = shows.every((p) => !p) ? [] : shows;
  return { tile, section, name: tile.name ?? devices[0].name, devices, reachable: up.length > 0, on, level, sub, adjust: up.some(canAdjust), paints };
}

export function viewSection(layout: Layout, section: Section, byKey: Map<string, Keyed>, hidden = false): TileView[] {
  return layout[section]
    .filter((t) => t.hidden === hidden)
    .map((t) => viewTile(t, section, byKey))
    .filter((v): v is TileView => !!v);
}

export function findTile(layout: Layout, id: string): { tile: Tile; section: Section } | null {
  for (const section of ['outlets', 'lights'] as const) {
    const tile = layout[section].find((t) => t.id === id);
    if (tile) return { tile, section };
  }
  return null;
}

export function patchTile(layout: Layout, id: string, patch: Partial<Tile>): Layout {
  const go = (l: Tile[]) => l.map((t) => (t.id === id ? { ...t, ...patch } : t));
  return { ...layout, outlets: go(layout.outlets), lights: go(layout.lights) };
}

/** Puts a tile where another one is. The rest slide over. */
export function placeTile(layout: Layout, section: Section, id: string, spot: string): Layout {
  const list = [...layout[section]];
  const from = list.findIndex((t) => t.id === id);
  const to = list.findIndex((t) => t.id === spot);
  if (from < 0 || to < 0 || from === to) return layout;
  const [tile] = list.splice(from, 1);
  list.splice(to, 0, tile);
  return { ...layout, [section]: list };
}

/**
 * Saves a folder. Its devices leave wherever they were, and any taken out become tiles again.
 * An empty folder is deleted.
 */
export function saveFolder(layout: Layout, section: Section, folder: Tile, byKey: Map<string, Keyed>): Layout {
  const before = layout[section].find((t) => t.id === folder.id);
  const removed = (before?.refs ?? []).filter((r) => !folder.refs.includes(r));
  const inside = new Set(folder.refs);
  const strip = (l: Tile[]) => l.map((t) => (t.id === folder.id ? t : { ...t, refs: t.refs.filter((r) => !inside.has(r)) })).filter((t) => t.id === folder.id || t.refs.length);
  const next: Layout = { ...layout, outlets: strip(layout.outlets), lights: strip(layout.lights) };
  let list = next[section];
  if (!folder.refs.length) list = list.filter((t) => t.id !== folder.id);
  else if (before) list = list.map((t) => (t.id === folder.id ? folder : t));
  else list = [folder, ...list];
  const back = removed.map((r) => byKey.get(r)).filter((d): d is Keyed => !!d).map((d) => singleTile(d, section));
  return { ...next, [section]: [...list, ...back] };
}

export function deleteFolder(layout: Layout, id: string, byKey: Map<string, Keyed>): Layout {
  const found = findTile(layout, id);
  if (!found) return layout;
  return saveFolder(layout, found.section, { ...found.tile, refs: [] }, byKey);
}

/** Does "All off" turn this one off? Lights on a smart outlet have their own schedule, so not unless you say so. */
export const inAllOff = (v: TileView) => v.tile.allOff ?? v.devices.some((d) => d.kind === 'light');

/** The plugs offered under "Where". */
export function chargePlugs(layout: Layout, byKey: Map<string, Keyed>): TileView[] {
  return layout.outlets
    .filter((t) => t.charger)
    .map((t) => viewTile(t, 'outlets', byKey))
    .filter((v): v is TileView => !!v);
}

/**
 * Reads a saved layout, whatever version of Den wrote it. Anything it doesn't know (from a newer
 * version) stays in, so saving it again never loses it.
 */
export function readLayout(raw: unknown): Layout | null {
  const l = raw as Partial<Layout> | null;
  if (!l || typeof l !== 'object' || !Array.isArray(l.outlets) || !Array.isArray(l.lights)) return null;
  const base = emptyLayout();
  const tile = (t: any): Tile => ({
    ...(t && typeof t === 'object' ? t : null),
    id: String(t?.id ?? newId()),
    name: typeof t?.name === 'string' ? t.name : null,
    icon: t?.icon ?? 'bulb',
    color: t?.color ?? 'blue',
    refs: Array.isArray(t?.refs) ? t.refs.map(String) : [],
    folder: !!t?.folder,
    hidden: !!t?.hidden,
    charger: !!t?.charger,
    allOff: typeof t?.allOff === 'boolean' ? t.allOff : null,
    scenes: Array.isArray(t?.scenes) ? t.scenes.filter((x: any): x is Scene => !!x && typeof x.id === 'string' && !!x.lights && typeof x.lights === 'object') : [],
  });
  // Once: charging plugs that still have the plain plug icon get their room's look.
  const dress = (t: Tile): Tile => (t.charger && t.icon === 'plug' && t.color === 'blue' ? { ...t, ...roomLook(t.name ?? t.refs[0] ?? '') } : t);
  const outlets = l.outlets.map(tile);
  return {
    ...l,
    v: 1,
    savedAt: Number(l.savedAt) || 0,
    looks: Number(l.looks) || 1,
    outlets: l.looks ? outlets : outlets.map(dress),
    lights: l.lights.map(tile),
    chargers: Array.isArray(l.chargers) && l.chargers.length ? l.chargers.map((c) => ({ ...DEFAULT_CHARGERS[1], ...c })) : base.chargers,
    sleep: { ...base.sleep, ...(l.sleep ?? {}) },
  };
}

type Loose = Record<string, any>;
const isThing = (x: unknown): x is Loose => !!x && typeof x === 'object' && !Array.isArray(x);

/**
 * An older Den saves only the parts it knows, so newer things (like scenes) go missing from its copy.
 * This puts back whatever is missing from this device's own copy. What the older Den did change stays
 * changed. It works because Den always writes every setting, even an empty one: missing means "never heard of it".
 */
export function healLayout(raw: unknown, mine: Layout | null): { raw: unknown; healed: boolean } {
  if (!isThing(raw) || !mine) return { raw, healed: false };
  let healed = false;
  const fill = (theirs: Loose, ours: Loose | undefined) => {
    if (!ours) return theirs;
    const lost = Object.keys(ours).filter((k) => ours[k] !== undefined && !(k in theirs));
    if (!lost.length) return theirs;
    healed = true;
    return { ...theirs, ...Object.fromEntries(lost.map((k) => [k, ours[k]])) };
  };
  const tiles = new Map<string, Loose>([...mine.outlets, ...mine.lights].map((t) => [t.id, t]));
  const chargers = new Map<string, Loose>(mine.chargers.map((c) => [c.id, c]));
  const each = (list: unknown, ours: Map<string, Loose>) => (Array.isArray(list) ? list.map((x) => (isThing(x) ? fill(x, ours.get(x.id)) : x)) : list);
  const next: Loose = { ...raw };
  if ('outlets' in raw) next.outlets = each(raw.outlets, tiles);
  if ('lights' in raw) next.lights = each(raw.lights, tiles);
  if ('chargers' in raw) next.chargers = each(raw.chargers, chargers);
  if (isThing(raw.sleep)) next.sleep = fill(raw.sleep, mine.sleep);
  const out = fill(next, mine);
  return { raw: healed ? out : raw, healed };
}

/** A real save has the time on it. A new device counts 1, 2, 3 until it knows what's in iCloud. */
const REAL = 1e12;
const PATIENCE = 2 * 60_000;

/**
 * A brand-new iPhone or iPad may not have your layout from iCloud yet. Until it does, or iCloud has had
 * two minutes and has nothing, its own changes stay here and lose to any copy that arrives.
 */
export function waitsForCloud(o: { savedAt: number; cloud: boolean; cloudOn: boolean; since: number; now: number }) {
  return o.cloudOn && !o.cloud && o.savedAt < REAL && o.now - o.since < PATIENCE;
}
