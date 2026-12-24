import type { Keyed } from './keys';
import type { Charge, Charger, HomeTimer, SleepRun } from './types';

const MIN = 60_000;

/** Apple Home timers start on a whole minute, so round up to the next one. */
export function offTime(now: number, mins: number) {
  return Math.ceil((now + mins * MIN) / MIN) * MIN;
}

/** Minutes this charger needs from a battery level (null = your automation decides). */
export function minutesFor(c: Charger, level: number): number | null {
  if (c.mode === 'auto') return null;
  if (c.mode === 'time') return Math.max(1, c.mins);
  return Math.max(1, Math.ceil((c.stop - level) * c.rate));
}

/** The battery by now, for a charge that started from a known level. */
export function levelNow(c: Pick<Charge, 'from' | 'startedAt' | 'rate' | 'stop'>, now: number): number | null {
  if (c.from == null) return null;
  return Math.min(c.stop, c.from + Math.floor(Math.max(0, now - c.startedAt) / MIN / c.rate));
}

/** "3:57" */
export function clock(ms: number) {
  const d = new Date(ms);
  return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "40 min", "2 hr", "1 hr 15 min" */
export function duration(mins: number) {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  if (!h) return `${m} min`;
  return m % 60 ? `${h} hr ${m % 60} min` : `${h} hr`;
}

/** Whole minutes left, never below 0. */
export const minsLeft = (offAt: number, now: number) => Math.max(0, Math.ceil((offAt - now) / MIN));

/** Apple Home only takes plain names: letters, numbers and spaces. */
export function timerName(...parts: string[]) {
  const words = parts.join(' ').normalize('NFKD').replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return `Den ${words || 'timer'}`.slice(0, 60).trim();
}

/** A charge your other device started, worked out from its timer in Apple Home. */
export function chargeFromTimer(t: HomeTimer, plug: string, where: string, chargers: Charger[]): Charge {
  // The timer is called "Den AirPods Other Downstairs". The longest match wins, so "AirPods" can't take "AirPods Pro".
  const c = chargers.find((x) => timerName(x.name, where) === t.name) ?? chargers.filter((x) => `${t.name} `.startsWith(`${timerName(x.name)} `)).sort((a, b) => b.name.length - a.name.length)[0];
  const base = { plug, offAt: t.fireAt, timer: 'ok' as const };
  if (!c || c.mode === 'auto') {
    const plain = t.name.replace(/^Den /, '');
    const tail = ` ${timerName(where).slice(4)}`;
    return { ...base, chargerId: '', name: plain.endsWith(tail) ? plain.slice(0, -tail.length) : plain, icon: 'battery', color: 'green', mode: 'time', startedAt: 0, from: null, stop: 85, rate: 1 };
  }
  // Counting back from when it ends gives the same battery your other device shows.
  const level = c.mode === 'level';
  return { ...base, chargerId: c.id, name: c.name, icon: c.icon, color: c.color, mode: c.mode, startedAt: t.fireAt - (level ? c.stop * c.rate : c.mins) * MIN, from: level ? 0 : null, stop: c.stop, rate: c.rate };
}

/** Ask about the sleep routine: at night, when your iPhone or iPad goes on the bedroom plug. */
export function shouldAskSleep(o: { now: Date; afterHour: number; charger: Charger; plug: string; sleepPlug: string | null; hasLight: boolean; running: boolean }) {
  const h = o.now.getHours();
  return o.hasLight && !o.running && o.charger.mode === 'auto' && o.plug === o.sleepPlug && (h >= o.afterHour || h < 4);
}

export type Settled = {
  charges: Charge[];
  /** Plugs whose time is up but whose timer never ran: Den turns them off itself. */
  turnOff: string[];
  /** Plugs that are already off but still have a timer waiting: delete it. */
  clear: string[];
};

/** Compares running charges with what Apple Home says, and drops the ones that are over. */
export function settleCharges(charges: Charge[], byKey: Map<string, Keyed>, timers: HomeTimer[], now: number): Settled {
  const out: Settled = { charges: [], turnOff: [], clear: [] };
  for (const c of charges) {
    const d = byKey.get(c.plug);
    // Not loaded or not answering: wait. Just started: the plug is still switching off and on.
    if (!d || !d.reachable || now - c.startedAt < 20_000) {
      out.charges.push(c);
      continue;
    }
    const timer = timers.find((t) => t.deviceIds.includes(d.id));
    if (!d.on) {
      if (timer && timer.fireAt > now) out.clear.push(c.plug);
      continue;
    }
    if (c.offAt == null || now < c.offAt) {
      out.charges.push(c);
      continue;
    }
    // Time's up and it's still on. Only step in when the timer clearly didn't run.
    const missed = c.timer !== 'ok' || (!!timer && timer.firedAt == null);
    if (!missed) continue;
    // Give the Apple TV a minute before stepping in.
    if (c.timer === 'ok' && now - c.offAt < MIN) out.charges.push(c);
    else out.turnOff.push(c.plug);
  }
  return out;
}

/** The sleep light, the same way. */
export function settleSleep(run: SleepRun | null, byKey: Map<string, Keyed>, timers: HomeTimer[], now: number): { run: SleepRun | null; turnOff: boolean } {
  if (!run) return { run: null, turnOff: false };
  const d = byKey.get(run.light);
  if (!d || !d.reachable || now - run.startedAt < 20_000) return { run, turnOff: false };
  // You turned it off early: the routine is over (its timer would only turn off a light that's off).
  if (!d.on) return { run: null, turnOff: false };
  if (now < run.offAt) return { run, turnOff: false };
  const timer = timers.find((t) => t.deviceIds.includes(d.id));
  const missed = d.on && (run.timer !== 'ok' || (!!timer && timer.firedAt == null));
  if (missed && run.timer === 'ok' && now - run.offAt < MIN) return { run, turnOff: false };
  return { run: null, turnOff: missed };
}
