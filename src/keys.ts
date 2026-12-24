import type { HomeDevice } from './types';

/**
 * Apple gives the same light a different id on your iPhone and your iPad, so the shared layout
 * can't use ids. It uses "room/name" keys instead, and each device remembers which id a key has.
 * That way renaming a light in Apple Home doesn't lose its tile.
 */
export function baseKey(d: Pick<HomeDevice, 'room' | 'name'>) {
  return `${d.room.trim()}/${d.name.trim()}`.toLowerCase();
}

/** `white`: the white Den knows it's showing, in kelvin (see WhiteNote in color.ts). */
export type Keyed = HomeDevice & { key: string; white?: number | null };

export function matchKeys(devices: HomeDevice[], ids: Record<string, string>): { devices: Keyed[]; ids: Record<string, string> } {
  const keyOf = new Map<string, string>();
  const used = new Set<string>();
  const live = new Set(devices.map((d) => d.id));
  // Devices this iPhone or iPad already knows keep their key, even if they were renamed.
  for (const [key, id] of Object.entries(ids)) {
    if (live.has(id) && !keyOf.has(id)) {
      keyOf.set(id, key);
      used.add(key);
    }
  }
  for (const d of devices) {
    if (keyOf.has(d.id)) continue;
    const base = baseKey(d);
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}#${n}`;
    keyOf.set(d.id, key);
    used.add(key);
  }
  const next: Record<string, string> = { ...ids };
  for (const [id, key] of keyOf) next[key] = id;
  return { devices: devices.map((d) => ({ ...d, key: keyOf.get(d.id)! })), ids: next };
}
