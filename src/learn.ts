import type { Rates, Track } from './types';

const MIN = 60_000;
/** Where charging slows down. */
const BANDS = [[0, 50], [50, 80], [80, 100]] as const;
/** How much slower each part usually is, for the parts Den hasn't seen yet. */
const SHAPE = [1, 1.25, 2];

export const NO_RATES: Rates = [null, null, null];

/** Percent of `from`–`to` that falls in each band. */
const split = (from: number, to: number) => BANDS.map(([a, b]) => Math.max(0, Math.min(to, b) - Math.max(from, a)));

/** Fills in the bands that aren't learned yet from the ones that are. null = nothing learned. */
function filled(r: Rates): number[] | null {
  const known = r.flatMap((v, i) => (v == null ? [] : [v / SHAPE[i]]));
  if (!known.length) return null;
  const base = known.reduce((a, b) => a + b, 0) / known.length;
  return r.map((v, i) => v ?? base * SHAPE[i]);
}

/** Adds a battery reading. iPhones report in 5% steps, so only the moments it changes count. */
export function addPoint(t: Track, level: number, at: number): Track {
  const last = t.points[t.points.length - 1];
  if (last && level <= last.level) return t;
  return { ...t, points: [...t.points, { at, level }].slice(-60) };
}

/** What this charge says about the charging speed, blended with what was known before it. */
export function learn(t: Track): Rates {
  const mins = [0, 0, 0];
  const pct = [0, 0, 0];
  for (let i = 1; i < t.points.length; i++) {
    const a = t.points[i - 1];
    const b = t.points[i];
    const parts = split(a.level, b.level);
    // A stretch across two bands: share its time out by how much slower each one usually is.
    const weight = parts.reduce((n, p, j) => n + p * SHAPE[j], 0);
    parts.forEach((p, j) => {
      pct[j] += p;
      mins[j] += weight ? ((b.at - a.at) / MIN) * ((p * SHAPE[j]) / weight) : 0;
    });
  }
  // Too little to go on: one step could be off by half of it.
  if (pct.reduce((a, b) => a + b, 0) < 10) return t.base;
  return t.base.map((old, i) => {
    if (pct[i] < 5) return old;
    const seen = Math.max(0.2, Math.min(6, mins[i] / pct[i]));
    const w = Math.min(0.7, pct[i] / 30);
    return old == null ? seen : old * (1 - w) + seen * w;
  }) as Rates;
}

/** When the battery should reach `stop`, or null while Den is still learning. */
export function reachAt(t: Track | null, rates: Rates, stop: number, now: number): number | null {
  const last = t?.points[t.points.length - 1];
  const r = filled(rates);
  if (!last || !r) return null;
  const left = split(last.level, stop).reduce((n, p, i) => n + p * r[i], 0);
  // Counted from the last time it changed, but never in the past.
  return Math.max(now + MIN, last.at + left * MIN);
}
