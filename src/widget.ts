import { COLORS, ICONS } from './icons';
import type { Charge, Charger, SleepRun } from './types';

/** What the widget shows. Keep in step with WidgetData in targets/den-widget/_shared/DenShared.swift. */
export type WidgetData = {
  tiles: { id: string; name: string; symbol: string; color: string; deep: string }[];
  charges: { id: string; offAt: number }[];
  sleepOffAt: number;
};

/** The first three charging devices, plus Sleep (which the widget adds itself). offAt 0 = no set time. */
export function widgetData(chargers: Charger[], charges: Charge[], sleep: SleepRun | null): WidgetData {
  return {
    tiles: chargers.slice(0, 3).map((c) => ({ id: c.id, name: c.name, symbol: ICONS[c.icon]?.sf ?? 'bolt', color: (COLORS[c.color] ?? COLORS.blue).color, deep: (COLORS[c.color] ?? COLORS.blue).deep })),
    charges: charges.map((c) => ({ id: c.chargerId, offAt: c.offAt ?? 0 })),
    sleepOffAt: sleep?.offAt ?? 0,
  };
}
