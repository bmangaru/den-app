import { type ColorKey, COLORS, type IconKey, ICONS } from './icons';
import type { Charge } from './types';

/** One charge on the Lock Screen. Keep in step with Card in modules/den-home/ios/ChargeCards.swift. */
export type Card = {
  /** The same for one whole charge, so its card is updated and not made twice. */
  run: string;
  name: string;
  symbol: string;
  color: string;
  room: string;
  roomSymbol: string;
  roomColor: string;
  /** The bar goes from `from` at startAt to `stop` at endAt, by itself. endAt 0 = no end time yet. */
  startAt: number;
  endAt: number;
  from: number;
  stop: number;
  /** false = a set time, so the bar is time and not battery. */
  battery: boolean;
  /** The end time is Den's guess. */
  about: boolean;
  /** Apple Home didn't save the timer, so you have to turn it off. */
  manual: boolean;
};

/** This iPhone or iPad on your automation: its battery, since when, and about when it's done. */
export type Mine = { name: string; level: number; at: number; end: number | null };

export function chargeCards(charges: Charge[], room: (plug: string) => { name: string; icon: IconKey; color: ColorKey }, mine: (c: Charge) => Mine | null): Card[] {
  return charges.map((c) => {
    const where = room(c.plug);
    const me = c.mode === 'auto' ? mine(c) : null;
    const looks = {
      run: `${c.plug}@${c.startedAt}`,
      symbol: ICONS[c.icon]?.sf ?? 'bolt',
      color: (COLORS[c.color] ?? COLORS.blue).color,
      room: where.name,
      roomSymbol: ICONS[where.icon]?.sf ?? 'powerplug',
      roomColor: (COLORS[where.color] ?? COLORS.blue).color,
    };
    if (c.mode === 'auto') return { ...looks, name: me?.name ?? c.name, startAt: me?.at ?? c.startedAt, endAt: me?.end ?? 0, from: me?.level ?? 0, stop: c.stop, battery: !!me, about: true, manual: false };
    const level = c.mode === 'level';
    return { ...looks, name: c.name, startAt: c.startedAt, endAt: c.offAt ?? 0, from: level ? (c.from ?? 0) : 0, stop: level ? c.stop : 100, battery: level, about: false, manual: c.timer === 'failed' };
  });
}
