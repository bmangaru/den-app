import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO } from '../src/demo.ts';
import { matchKeys } from '../src/keys.ts';
import { chargePlugs, DEFAULT_CHARGERS, deleteFolder, moveTile, readLayout, saveFolder, seedLayout, viewSection, viewTile, withNewDevices } from '../src/layout.ts';
import { duration, levelNow, minutesFor, offTime, settleCharges, settleSleep, shouldAskSleep, timerName } from '../src/charging.ts';
import { widgetData } from '../src/widget.ts';
import { ICONS } from '../src/icons.ts';
import type { Charge, HomeTimer } from '../src/types.ts';

const { devices } = matchKeys(DEMO.devices, {});
const byKey = new Map(devices.map((d) => [d.key, d]));
const [phone, airpods, jbl] = DEFAULT_CHARGERS;
const T0 = new Date(2026, 11, 23, 15, 17, 20).getTime();
const MIN = 60_000;

const charge = (over: Partial<Charge> = {}): Charge => ({ chargerId: 'airpods', name: 'AirPods', icon: 'airpods', color: 'teal', mode: 'level', plug: 'outlets/downstairs charger', startedAt: T0, from: 45, stop: 85, rate: 1, offAt: T0 + 40 * MIN, timer: 'ok', ...over });
const withPlug = (on: boolean, reachable = true) => new Map([...byKey].map(([k, d]) => [k, k === 'outlets/downstairs charger' ? { ...d, on, reachable } : d]));
const plugId = byKey.get('outlets/downstairs charger')!.id;
const timer = (over: Partial<HomeTimer> = {}): HomeTimer => ({ name: 'Den x', deviceId: plugId, fireAt: T0 + 40 * MIN, enabled: true, firedAt: null, ...over });

test('keys: same names in different rooms stay apart, same room and name get numbered', () => {
  assert.equal(new Set(devices.map((d) => d.key)).size, devices.length);
  const twins = matchKeys([devices[0], { ...devices[0], id: 'other' }], {});
  assert.deepEqual(twins.devices.map((d) => d.key), ['desk/left', 'desk/left#2']);
});

test('keys: the iPad, with different ids, gets the same keys', () => {
  const ipad = matchKeys(DEMO.devices.map((d) => ({ ...d, id: `ipad-${d.id}` })), {});
  assert.deepEqual(ipad.devices.map((d) => d.key), devices.map((d) => d.key));
});

test('keys: renaming in Apple Home keeps the tile', () => {
  const first = matchKeys(DEMO.devices, {});
  const renamed = matchKeys(DEMO.devices.map((d) => (d.name === 'Light Pole' ? { ...d, name: 'Govee' } : d)), first.ids);
  assert.ok(renamed.devices.find((d) => d.name === 'Govee')!.key === 'bedroom/light pole');
});

test('first layout matches the mockup', () => {
  const l = seedLayout(devices);
  assert.deepEqual(viewSection(l, 'outlets', byKey).map((v) => v.name), ['Downstairs', 'Bedroom']);
  assert.deepEqual(viewSection(l, 'lights', byKey).map((v) => v.name).sort(), ['Desk', 'Light Pole', 'Outside Light', 'Roof', 'Shelf', 'TV Gradient', 'TV Lights', 'X-max Lights'].sort());
  assert.deepEqual(viewSection(l, 'lights', byKey, true).map((v) => v.name), ['LIFX Bulbs']);
  assert.deepEqual(chargePlugs(l, byKey).map((v) => v.name), ['Downstairs', 'Bedroom']);
  assert.equal(l.sleep.light, 'bedroom/light pole');
  assert.equal(l.sleep.plug, 'outlets/bedroom charger');
});

test('tile lines', () => {
  const l = seedLayout(devices);
  const sub = (name: string) => viewSection(l, 'lights', byKey).find((v) => v.name === name)!.sub;
  assert.equal(sub('Desk'), '3 lights, 40%');
  assert.equal(sub('Roof'), 'No response');
  assert.equal(sub('Outside Light'), 'On');
  assert.equal(sub('Light Pole'), 'Off');
});

test('every device is in exactly one tile, through folder edits', () => {
  const count = (l: ReturnType<typeof seedLayout>) => [...l.lights, ...l.outlets].flatMap((t) => t.refs).sort();
  const all = devices.map((d) => d.key).sort();
  let l = seedLayout(devices);
  assert.deepEqual(count(l), all);
  const desk = l.lights.find((t) => t.name === 'Desk')!;
  l = saveFolder(l, 'lights', { ...desk, refs: ['desk/left', 'bedroom/light pole', 'roof/left'] }, byKey);
  assert.deepEqual(count(l), all);
  assert.equal(viewTile(l.lights.find((t) => t.refs[0] === 'desk/middle')!, 'lights', byKey)!.name, 'Desk Middle');
  l = deleteFolder(l, desk.id, byKey);
  assert.deepEqual(count(l), all);
  assert.ok(!l.lights.some((t) => t.id === desk.id));
});

test('new devices get a tile, known ones do not', () => {
  const l = seedLayout(devices);
  assert.equal(withNewDevices(l, devices), l);
  const extra = { ...devices[0], id: 'n', key: 'desk/new', name: 'New' };
  assert.equal(withNewDevices(l, [...devices, extra]).lights.length, l.lights.length + 1);
});

test('moving skips hidden tiles and stops at the ends', () => {
  const l = seedLayout(devices);
  const shown = viewSection(l, 'lights', byKey).map((v) => v.tile.id);
  const moved = moveTile(l, 'lights', shown[2], 1, shown);
  const after = viewSection(moved, 'lights', byKey).map((v) => v.tile.id);
  assert.equal(after[3], shown[2]);
  assert.equal(moveTile(l, 'lights', shown[0], -1, shown), l);
});

test('layout survives saving, and junk is refused', () => {
  const l = seedLayout(devices);
  assert.deepEqual(readLayout(JSON.parse(JSON.stringify(l))), l);
  assert.equal(readLayout(null), null);
  assert.equal(readLayout({ hello: 1 }), null);
});

test('charging math', () => {
  assert.equal(minutesFor(airpods, 45), 40);
  assert.equal(minutesFor({ ...airpods, rate: 1.5 }, 45), 60);
  assert.equal(minutesFor(airpods, 90), 1);
  assert.equal(minutesFor(jbl, 0), 120);
  assert.equal(minutesFor(phone, 10), null);
  const off = offTime(T0, 40);
  assert.equal(off % MIN, 0);
  assert.ok(off >= T0 + 40 * MIN && off < T0 + 41 * MIN);
  assert.equal(levelNow(charge(), T0 + 10 * MIN), 55);
  assert.equal(levelNow(charge(), T0 + 400 * MIN), 85);
  assert.equal(duration(75), '1 hr 15 min');
  assert.equal(duration(120), '2 hr');
});

test('timer names are plain enough for Apple Home', () => {
  assert.equal(timerName('AirPods/Other', 'Downstairs'), 'Den AirPods Other Downstairs');
  assert.match(timerName('X-max 🎄', '…'), /^[A-Za-z0-9 ]+$/);
});

test('charges end when the plug goes off, and leftover timers are cleared', () => {
  const now = T0 + 5 * MIN;
  assert.equal(settleCharges([charge()], withPlug(true), [timer()], now).charges.length, 1);
  const off = settleCharges([charge()], withPlug(false), [timer()], now);
  assert.deepEqual([off.charges.length, off.clear.length, off.turnOff.length], [0, 1, 0]);
  // Still switching off and on, or not answering: leave it.
  assert.equal(settleCharges([charge()], withPlug(false), [timer()], T0 + 1000).charges.length, 1);
  assert.equal(settleCharges([charge()], withPlug(false, false), [timer()], now).charges.length, 1);
});

test('time is up: Den steps in only when the timer did not run', () => {
  const late = T0 + 45 * MIN;
  assert.deepEqual(settleCharges([charge()], withPlug(true), [timer()], late).turnOff, ['outlets/downstairs charger']);
  assert.deepEqual(settleCharges([charge({ timer: 'failed' })], withPlug(true), [], late).turnOff, ['outlets/downstairs charger']);
  // Den closed before Apple Home confirmed the timer: never assume it ran.
  assert.deepEqual(settleCharges([charge({ timer: 'none' })], withPlug(true), [], late).turnOff, ['outlets/downstairs charger']);
  // It ran, and you turned the plug on again since: hands off.
  assert.deepEqual(settleCharges([charge()], withPlug(true), [timer({ firedAt: T0 + 40 * MIN })], late), { charges: [], turnOff: [], clear: [] });
  assert.deepEqual(settleCharges([charge()], withPlug(true), [], late).turnOff, []);
  // An iPhone charge has no end time: it stays until the plug is off.
  assert.equal(settleCharges([charge({ mode: 'auto', offAt: null, timer: 'none' })], withPlug(true), [], late).charges.length, 1);
});

test('sleep prompt and light', () => {
  const ask = (h: number, over = {}) => shouldAskSleep({ now: new Date(2026, 11, 23, h), afterHour: 20, charger: phone, plug: 'b', sleepPlug: 'b', hasLight: true, running: false, ...over });
  assert.deepEqual([ask(19), ask(20), ask(23), ask(1), ask(9)], [false, true, true, true, false]);
  assert.equal(ask(22, { charger: airpods }), false);
  assert.equal(ask(22, { plug: 'a' }), false);
  assert.equal(ask(22, { running: true }), false);
  const run = { light: 'bedroom/light pole', startedAt: T0 - 30 * MIN, offAt: T0, timer: 'failed' as const };
  const lit = new Map([...byKey].map(([k, d]) => [k, { ...d, on: true }]));
  assert.deepEqual(settleSleep(run, lit, [], T0 + MIN), { run: null, turnOff: true });
  assert.deepEqual(settleSleep(run, byKey, [], T0 + MIN), { run: null, turnOff: false });
  assert.equal(settleSleep(run, lit, [], T0 - MIN).run, run);
  // Turned off early by hand.
  assert.equal(settleSleep(run, byKey, [], T0 - MIN).run, null);
});

test('widget', () => {
  const w = widgetData([...DEFAULT_CHARGERS, { ...jbl, id: 'x' }], [charge()], null);
  assert.equal(w.tiles.length, 3);
  assert.deepEqual(w.charges, [{ id: 'airpods', offAt: T0 + 40 * MIN }]);
  assert.ok(Object.values(ICONS).every((i) => i.sf && i.ion));
});
