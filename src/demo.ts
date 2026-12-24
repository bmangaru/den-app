import { toXY } from './color';
import type { HomeDevice, Snapshot } from './types';

/** Brian's home as of Dec 23, for tests and for looking at the app in a browser. */
let n = 0;
const PLAIN = { hue: null, sat: null, temp: null, tempMin: null, tempMax: null, maker: 'TP-Link', names: [] as string[] };
const d = (room: string, name: string, kind: 'light' | 'outlet', on: boolean, reachable = true, brightness: number | null = kind === 'light' ? 40 : null): HomeDevice => ({ id: `demo-${n++}`, name, room, kind, lamp: false, reachable, on, brightness, ...PLAIN, ...(kind === 'light' ? { hue: 28, sat: 65, temp: 370, tempMin: 153, tempMax: 500, maker: /Shelf/.test(room) ? '' : /TV/.test(room) ? 'WiZ (Signify)' : /LIFX/.test(room) ? 'LIFX' : /Bedroom/.test(room) ? 'Govee' : 'Signify Netherlands B.V.' } : {}) });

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
    d('Shelf', 'Right', 'light', true),
    d('Shelf', 'Left', 'light', true),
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

// ---------------- A pretend Hue Bridge ----------------

let presses = 0;
const HUE = [['Desk', ['Left', 'Middle', 'Right']], ['Shelf', ['Right', 'Left']], ['Roof', ['Left', 'Right']]] as const;
const bridge: any[] = HUE.flatMap(([room, names]) => {
  const at = (name: string) => `${room}-${name}`.toLowerCase();
  return [
    { type: 'room', id: `room-${room}`, metadata: { name: room }, children: names.map((x) => ({ rid: `dev-${at(x)}`, rtype: 'device' })) },
    ...names.flatMap((x) => [
      { type: 'device', id: `dev-${at(x)}`, metadata: { name: `${room} ${x.toLowerCase()}` }, services: [{ rid: `light-${at(x)}`, rtype: 'light' }] },
      { type: 'light', id: `light-${at(x)}`, owner: { rid: `dev-${at(x)}`, rtype: 'device' }, metadata: { name: `${room} ${x.toLowerCase()}` }, color: { xy: { x: 0.4, y: 0.4 } }, dynamics: { status: 'none' } },
    ]),
  ];
});

/** Answers like the real thing, closely enough to try connecting and Play in a browser. */
export function demoBridge(method: string, path: string, body: string): { status: number; text: string } {
  const ok = (data: unknown) => ({ status: 200, text: JSON.stringify({ errors: [], data }) });
  const sent = body ? JSON.parse(body) : {};
  if (path === '/api') return { status: 200, text: JSON.stringify(++presses < 3 ? [{ error: { type: 101, description: 'link button not pressed' } }] : [{ success: { username: 'demo-key' } }]) };
  if (path === '/clip/v2/resource') return ok(bridge);
  const [, , , , type, id] = path.split('/');
  if (method === 'POST') {
    const made = { ...sent, type, id: `new-${bridge.length}` };
    bridge.push(made);
    return ok([{ rid: made.id, rtype: type }]);
  }
  // A fading light is a different color every time you look.
  if (type === 'light' && method === 'GET') bridge.forEach((x, i) => x.type === 'light' && x.dynamics.status !== 'none' && (x.color = { xy: toXY((Date.now() / 60 + i * 97) % 360, 100) }));
  if (!id) return ok(bridge.filter((x) => x.type === type));
  const r = bridge.find((x) => x.id === id);
  if (!r) return { status: 404, text: '{"errors":[{"description":"Not Found"}]}' };
  if (method === 'GET') return ok([r]);
  const status = (ids: string[], to: string) => bridge.forEach((x) => ids.includes(x.id) && (x.dynamics = { status: to }));
  if (type === 'scene' && sent.recall) status(r.actions.map((a: any) => a.target.rid), sent.recall.action === 'dynamic_palette' ? 'dynamic_palette' : 'none');
  if (type === 'light' && sent.color) status([id], 'none');
  const { recall, ...rest } = sent;
  Object.assign(r, rest);
  return ok([{ rid: id, rtype: type }]);
}
