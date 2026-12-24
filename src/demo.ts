import type { HomeDevice, Snapshot } from './types';

/** Brian's home as of Dec 23, for tests and for looking at the app in a browser. */
let n = 0;
const d = (room: string, name: string, kind: 'light' | 'outlet', on: boolean, reachable = true, brightness: number | null = kind === 'light' ? 40 : null): HomeDevice => ({ id: `demo-${n++}`, name, room, kind, lamp: false, reachable, on, brightness });

export const DEMO: Snapshot = {
  status: 'ready',
  homeName: 'Downstairs',
  hub: 'connected',
  timers: [],
  devices: [
    d('Desk', 'Left', 'light', true),
    d('Desk', 'Middle', 'light', true),
    d('Desk', 'Right', 'light', true),
    d('Roof', 'Left', 'light', false, false),
    d('Roof', 'Right', 'light', false, false),
    d('Shelf', 'Right', 'light', false, false),
    d('Shelf', 'Left', 'light', false, false),
    d('Outlets', 'Downstairs Charger', 'outlet', false),
    d('Outlets', 'Bedroom Charger', 'outlet', false),
    d('Outlets', 'Outside Light', 'outlet', true),
    d('Outlets', 'X-max Lights', 'outlet', true),
    d('Outlets', 'TV Lights', 'outlet', false, false),
    d('Downstairs TV', 'Philips Gradient Lightstrip', 'light', false),
    d('Bedroom', 'Light Pole', 'light', false),
    d('LIFX Bulbs', 'Left', 'light', false, false),
    d('LIFX Bulbs', 'Middle', 'light', false, false),
    d('LIFX Bulbs', 'Right', 'light', false, false),
    d('LIFX Bulbs', 'Roof Left V2', 'light', false, false),
  ],
};
