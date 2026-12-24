import type { Keyed } from './keys';
import type { Charge, HomeTimer } from './types';

const MIN = 60_000;

/**
 * An iPhone or iPad charging on your automation has no timer in Apple Home, so your other device can't see it there.
 * Each device puts its own in iCloud instead: one list for the iPhone, one for the iPad.
 */
export type SharedCharge = Pick<Charge, 'plug' | 'startedAt' | 'icon' | 'color' | 'stop'> & {
  /** Its battery, and when it was that. null = it couldn't tell. */
  level: number | null;
  at: number;
  /** About when it's done, or null while it's learning. */
  end: number | null;
};

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function readShared(text: string): SharedCharge[] {
  try {
    const raw = JSON.parse(text || '{}');
    if (!Array.isArray(raw?.charges)) return [];
    return raw.charges.filter((c: any) => c && typeof c.plug === 'string' && typeof c.icon === 'string' && typeof c.color === 'string' && num(c.startedAt) && num(c.stop) && num(c.at) && (c.level === null || num(c.level)) && (c.end === null || num(c.end)));
  } catch {
    return [];
  }
}

export const writeShared = (charges: SharedCharge[]) => JSON.stringify({ v: 1, charges });

/** iCloud slows down apps that write a lot, so only send what your other device would notice. */
export function worthSending(before: SharedCharge[], next: SharedCharge[]) {
  if (before.length !== next.length) return true;
  return next.some((c) => {
    const b = before.find((x) => x.plug === c.plug && x.startedAt === c.startedAt);
    if (!b || b.icon !== c.icon || b.color !== c.color || b.stop !== c.stop) return true;
    if ((b.level == null) !== (c.level == null) || (b.end == null) !== (c.end == null)) return true;
    return Math.abs((b.end ?? 0) - (c.end ?? 0)) >= 2 * MIN || Math.abs((b.level ?? 0) - (c.level ?? 0)) >= 5;
  });
}

/** What the other device is charging, as rows for Home. `over` = the start of its last charge that's known to be over. */
export function otherCharges(list: SharedCharge[], pad: boolean, byKey: Map<string, Keyed>, over: number, now: number): Charge[] {
  return list
    .filter((c) => {
      const d = byKey.get(c.plug);
      // Long past its end, and nobody was looking when the plug went off: this is something else by now.
      const late = now > (c.end != null ? c.end + 30 * MIN : c.startedAt + 240 * MIN);
      // Just started: the plug is still switching off and on.
      return !!d && (d.on || now - c.startedAt < MIN) && !late && c.startedAt > over;
    })
    .map((c) => ({ chargerId: '', name: pad ? 'iPad' : 'iPhone', icon: c.icon, color: c.color, mode: 'auto', plug: c.plug, startedAt: c.startedAt, from: null, stop: c.stop, rate: 1, offAt: null, timer: 'none', other: { level: c.level, at: c.at, end: c.end } }));
}

/** The start of its newest charge that's over, because its plug is off. */
export function overSince(list: SharedCharge[], byKey: Map<string, Keyed>, over: number, now: number) {
  return list.reduce((o, c) => {
    const d = byKey.get(c.plug);
    return d && d.reachable && !d.on && now - c.startedAt >= MIN ? Math.max(o, c.startedAt) : o;
  }, over);
}

/** Its battery by now, going up from the last one it sent. */
export function otherLevel(c: Charge, now: number) {
  const o = c.other;
  if (!o || o.level == null) return null;
  if (o.end == null || o.end <= o.at || o.level >= c.stop) return o.level;
  const part = Math.max(0, Math.min(1, (now - o.at) / (o.end - o.at)));
  return Math.floor(o.level + (c.stop - o.level) * part);
}

/** Your other device started something else on the plug this one was charging on. */
export function takenOver(c: Charge, others: SharedCharge[], timers: HomeTimer[], id: string | undefined, now: number) {
  if (c.mode !== 'auto' || now - c.startedAt < MIN) return false;
  if (others.some((o) => o.plug === c.plug && o.startedAt > c.startedAt)) return true;
  return timers.some((t) => !!id && t.deviceIds.includes(id) && t.firedAt == null && t.fireAt > now && !t.name.startsWith('Den Light '));
}
