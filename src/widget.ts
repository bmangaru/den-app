import { lookOf, paint } from './color';
import { COLORS, ICONS } from './icons';
import { canAdjust, inAllOff, type TileView } from './layout';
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

/** What the Lights widget shows. Keep in step with LightsData in targets/den-widget/_shared/LightSwitch.swift. */
export type LightsData = {
  tiles: { id: string; name: string; symbol: string; color: string; deep: string; ids: string[]; lit: boolean[]; paints: string[] }[];
  /** Everything All off turns off. */
  all: string[];
};

/** The first five lights on Home that do more than on and off. Plain switches stay out of it. */
export function lightsData(views: TileView[]): LightsData {
  return {
    tiles: views
      .filter((v) => v.devices.some(canAdjust))
      .slice(0, 5)
      .map((v) => {
        const c = COLORS[v.tile.color] ?? COLORS.orange;
        return {
          id: v.tile.id,
          name: v.name,
          symbol: ICONS[v.tile.icon]?.sf ?? 'lightbulb',
          color: c.color,
          deep: c.deep,
          ids: v.devices.map((d) => d.id),
          lit: v.devices.map((d) => d.reachable && d.on),
          paints: v.devices.map((d) => paint(d.white != null ? { k: d.white } : lookOf(d)) ?? c.color),
        };
      }),
    all: views.filter(inAllOff).flatMap((v) => v.devices.map((d) => d.id)),
  };
}
