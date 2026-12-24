import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEMO } from '../src/demo.ts';
import { matchKeys } from '../src/keys.ts';
import { canAdjust, chargePlugs, DARK, DEFAULT_CHARGERS, deleteFolder, healLayout, inAllOff, patchTile, placeTile, readLayout, saveFolder, seedLayout, viewSection, viewTile, waitsForCloud, withNewDevices } from '../src/layout.ts';
import { press, startTyping } from '../src/numpad.ts';
import { chargeFromTimer, duration, levelNow, minutesFor, offTime, settleCharges, settleSleep, shouldAskSleep, timerName } from '../src/charging.ts';
import { hsOfKelvin, hueGap, lookOf, mired, paint, sameLook, shuffleHues, whitesFor } from '../src/color.ts';
import { addPoint, learn, NO_RATES, reachAt } from '../src/learn.ts';
import { lightsData, widgetData } from '../src/widget.ts';
import { chargeCards } from '../src/cards.ts';
import { otherCharges, otherLevel, overSince, readShared, type SharedCharge, takenOver, worthSending, writeShared } from '../src/shared.ts';
import { ICONS } from '../src/icons.ts';
import type { Charge, HomeTimer, Rates, Track } from '../src/types.ts';

const { devices } = matchKeys(DEMO.devices, {});
const byKey = new Map(devices.map((d) => [d.key, d]));
const [phone, airpods, jbl] = DEFAULT_CHARGERS;
const T0 = new Date(2026, 11, 23, 15, 17, 20).getTime();
const MIN = 60_000;

const charge = (over: Partial<Charge> = {}): Charge => ({ chargerId: 'airpods', name: 'AirPods', icon: 'airpods', color: 'teal', mode: 'level', plug: 'outlets/downstairs charger', startedAt: T0, from: 45, stop: 85, rate: 1, offAt: T0 + 40 * MIN, timer: 'ok', ...over });
const withPlug = (on: boolean, reachable = true) => new Map([...byKey].map(([k, d]) => [k, k === 'outlets/downstairs charger' ? { ...d, on, reachable } : d]));
const plugId = byKey.get('outlets/downstairs charger')!.id;
const timer = (over: Partial<HomeTimer> = {}): HomeTimer => ({ name: 'Den x', deviceIds: [plugId], fireAt: T0 + 40 * MIN, enabled: true, firedAt: null, ...over });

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
  assert.equal(sub('Desk'), '40%');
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

test('moving: a tile lands on the spot you tap, past hidden ones, and nothing gets lost', () => {
  const l = seedLayout(devices);
  l.lights.splice(2, 0, { ...l.lights[0], id: 'ghost', hidden: true });
  const ids = (x: typeof l) => viewSection(x, 'lights', byKey).map((v) => v.tile.id);
  const shown = ids(l);
  for (const from of shown)
    for (const spot of shown) {
      const after = ids(placeTile(l, 'lights', from, spot));
      assert.equal(after.indexOf(from), shown.indexOf(spot));
      assert.deepEqual([...after].sort(), [...shown].sort());
      // Everything else keeps its order.
      assert.deepEqual(after.filter((x) => x !== from), shown.filter((x) => x !== from));
    }
  assert.equal(placeTile(l, 'lights', shown[0], 'nope'), l);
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

// ---------------- Round 2 ----------------

const lightsNow = () => viewSection(seedLayout(devices), 'lights', byKey);
const light = (name: string) => lightsNow().find((v) => v.name === name)!;

test('each kind of device only gets the controls it really has', () => {
  // Color lights open; a lamp on a smart outlet is only on or off, even though it sits under Lights.
  for (const name of ['Desk', 'Shelf', 'TV Gradient', 'Light Pole']) assert.equal(light(name).adjust, true, name);
  for (const name of ['Outside Light', 'X-max Lights']) {
    const v = light(name);
    assert.equal(v.adjust, false, name);
    assert.deepEqual(v.paints, []);
    assert.equal(v.level, null);
    assert.equal(whitesFor(v.devices[0]).length, 0);
  }
  // Not answering: nothing to open.
  assert.equal(light('Roof').adjust, false);
  // Apple Home calls it an outlet, and shows it as a light.
  const lamp = { ...byKey.get('outlets/x-max lights')!, name: 'Thing', key: 'x/thing', id: 'thing', lamp: true };
  assert.equal(seedLayout([...devices, lamp]).lights.some((t) => t.refs[0] === 'x/thing'), true);
  assert.equal(canAdjust(lamp), false);
  // Dims, but no color.
  const dimmer = { ...devices[0], hue: null, sat: null, temp: null };
  assert.equal(canAdjust(dimmer), true);
  assert.equal(whitesFor(dimmer).length, 0);
});

test('All off leaves lights on a smart outlet alone, unless you say so', () => {
  assert.deepEqual(lightsNow().filter((v) => v.on && inAllOff(v)).map((v) => v.name).sort(), ['Desk', 'Shelf']);
  assert.equal(inAllOff({ ...light('Outside Light'), tile: { ...light('Outside Light').tile, allOff: true } }), true);
  assert.equal(inAllOff({ ...light('Desk'), tile: { ...light('Desk').tile, allOff: false } }), false);
});

test('whites and colors are told apart', () => {
  const at = (over: object) => ({ hue: 0, sat: 0, temp: 370, ...over });
  const warm = hsOfKelvin(2700);
  assert.deepEqual(lookOf(at({ hue: warm.h, sat: warm.s })), { k: 2703 });
  assert.deepEqual(lookOf(at({ hue: 210, sat: 100 })), { h: 210, s: 100 });
  // A light that keeps reporting its old color after going white.
  assert.deepEqual(lookOf(at({ hue: 210, sat: 100 }), { k: 4000, h: 210, s: 100 }), { k: 4000 });
  assert.deepEqual(lookOf(at({ hue: 90, sat: 100 }), { k: 4000, h: 210, s: 100 }), { h: 90, s: 100 });
  assert.deepEqual(lookOf({ hue: null, sat: null, temp: 250 }), { k: 4000 });
  assert.equal(lookOf({ hue: null, sat: null, temp: null }), null);
  assert.equal(paint({ k: 2700 }), '#FFC27A');
  assert.match(paint({ h: 210, s: 100 })!, /^#[0-9a-f]{6}$/);
  assert.ok(sameLook({ h: 359, s: 100 }, { h: 2, s: 97 }));
  assert.ok(!sameLook({ h: 0, s: 100 }, { k: 2700 }));
});

test('swatches a light can’t reach are hidden', () => {
  assert.deepEqual(whitesFor({ ...devices[0], tempMin: 200, tempMax: 370 }).map((w) => w.k), [2700, 3000, 3500, 4000, 5000]);
  assert.equal(whitesFor({ ...devices[0], temp: null }).length, 6);
  assert.equal(mired(2700), 370);
});

test('shuffle always gives a matching set that looks new', () => {
  for (let i = 0; i < 400; i++) {
    const two = shuffleHues(2, 100);
    assert.equal(hueGap(two[0], two[1]), 180);
    const three = shuffleHues(3, 100);
    assert.equal(new Set(three).size, 3);
    assert.ok(Math.max(hueGap(three[0], three[1]), hueGap(three[1], three[2]), hueGap(three[0], three[2])) >= 119);
    for (const n of [1, 4, 5]) {
      const set = shuffleHues(n, 100);
      assert.equal(set.length, n);
      assert.ok(set.every((h) => h >= 0 && h < 360));
    }
    assert.ok(hueGap(shuffleHues(1, 100)[0], 100) >= 49);
  }
});

test('charging speed: Brian’s iPhone on Dec 24 (20% at 1:04, 25% at 1:06, 75% at 1:34, off by 1:51)', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 24, h, m).getTime();
  let t: Track = { plug: 'p', startedAt: at(1, 0), base: NO_RATES, points: [] };
  t = addPoint(t, 20, at(1, 4));
  assert.equal(reachAt(t, learn(t), 85, at(1, 4)), null);
  t = addPoint(t, 25, at(1, 6));
  assert.deepEqual(learn(t), NO_RATES);
  assert.equal(addPoint(t, 25, at(1, 9)), t);
  t = addPoint(t, 75, at(1, 34));
  const eta = reachAt(t, learn(t), 85, at(1, 34))!;
  assert.ok(eta >= at(1, 38) && eta <= at(1, 50), new Date(eta).toString());
  // The next night it knows right away.
  const next = addPoint({ plug: 'p', startedAt: 0, base: learn(t), points: [] }, 40, at(23, 0));
  const full = reachAt(next, learn(next), 85, at(23, 0))!;
  assert.ok(full > at(23, 15) && full < at(23, 45));
});

test('charging speed: never in the past, and one odd charge doesn’t take over', () => {
  const base: Rates = [0.5, 0.7, 1.2];
  const slow = [40, 60].reduce((x, level, i) => addPoint(x, level, i * 60 * MIN), { plug: 'p', startedAt: 0, base, points: [] } as Track);
  const r = learn(slow);
  assert.ok(r[0]! > 0.5 && r[0]! < 3 && r[2] === 1.2);
  const t: Track = { plug: 'p', startedAt: 0, base, points: [{ at: 0, level: 84 }] };
  assert.ok(reachAt(t, base, 85, 60 * MIN)! > 60 * MIN);
});

test('scenes survive iCloud, and layouts from 1.0.0 still open', () => {
  const l = seedLayout(devices);
  const scene = { id: 's', lights: { 'desk/left': { look: { h: 200, s: 100 }, level: 40 } } };
  const saved = { ...l, lights: l.lights.map((t) => (t.name === 'Desk' ? { ...t, scenes: [scene], allOff: false } : t)) };
  assert.deepEqual(readLayout(JSON.parse(JSON.stringify(saved))), saved);
  const old = { ...l, lights: l.lights.map(({ scenes, allOff, ...t }) => t) };
  const read = readLayout(JSON.parse(JSON.stringify(old)))!;
  assert.deepEqual(read.lights[0].scenes, []);
  assert.equal(read.lights[0].allOff, null);
});

const copy = (x: unknown) => JSON.parse(JSON.stringify(x));

test('an older Den keeps settings it has never heard of', () => {
  const l = copy(seedLayout(devices));
  l.future = { a: 1 };
  l.lights[0].glow = 'soft';
  l.chargers[1].wireless = true;
  l.sleep.sound = 'rain';
  const read = readLayout(l)!;
  // Read, changed and saved again: all still there.
  assert.deepEqual(copy(patchTile(read, read.lights[0].id, { name: 'Lamp' })), { ...l, lights: [{ ...l.lights[0], name: 'Lamp' }, ...l.lights.slice(1)] });
});

test('scenes that 1.0.0 dropped are put back, and what it changed stays changed', () => {
  const scene = { id: 's', lights: { 'desk/left': { look: { h: 200, s: 100 }, level: 40 } } };
  const base = seedLayout(devices);
  const mine = { ...base, savedAt: 5e12, lights: base.lights.map((t) => ({ ...t, scenes: [scene] })) };
  // What 1.0.0 saves: no scenes, allOff or looks. It renamed one, hid one and deleted one.
  const old = copy(mine);
  delete old.looks;
  old.lights = old.lights.map(({ scenes, allOff, ...t }: any) => t).slice(0, -1);
  old.lights[0].name = 'Renamed';
  old.lights[1].hidden = true;
  old.savedAt = 6e12;
  const { raw, healed } = healLayout(old, mine);
  assert.ok(healed);
  const l = readLayout(raw)!;
  assert.equal(l.lights.length, mine.lights.length - 1);
  assert.equal(l.lights[0].name, 'Renamed');
  assert.equal(l.lights[1].hidden, true);
  assert.ok(l.lights.every((t) => t.scenes.length === 1));
  assert.equal(l.savedAt, 6e12);
  // Scenes you deleted yourself stay deleted, and an up-to-date copy needs no repair.
  const gone = copy({ ...mine, lights: mine.lights.map((t) => ({ ...t, scenes: [] })) });
  assert.equal(healLayout(gone, mine).healed, false);
  assert.deepEqual(readLayout(healLayout(gone, mine).raw)!.lights[0].scenes, []);
  assert.equal(healLayout(null, mine).healed, false);
  assert.equal(healLayout(old, null).healed, false);
});

test('rooms get their look once, and your own pick is never replaced', () => {
  const l = copy(seedLayout(devices));
  assert.deepEqual(l.outlets.map((t: any) => [t.icon, t.color]), [['sofa', 'blue'], ['bed', 'purple']]);
  // From 1.1.0: plain plugs.
  const old = copy(l);
  delete old.looks;
  old.outlets.forEach((t: any) => Object.assign(t, { icon: 'plug', color: 'blue' }));
  assert.deepEqual(readLayout(old)!.outlets.map((t) => t.icon), ['sofa', 'bed']);
  old.outlets[1].icon = 'star';
  assert.deepEqual(readLayout(old)!.outlets.map((t) => t.icon), ['sofa', 'star']);
  // Picked again later, on purpose.
  const later = copy(readLayout(old));
  later.outlets[0].icon = 'plug';
  assert.equal(readLayout(later)!.outlets[0].icon, 'plug');
});

test('a new device waits for iCloud, an old one never does', () => {
  const o = { savedAt: 3, cloud: false, cloudOn: true, since: 1000, now: 2000 };
  assert.equal(waitsForCloud(o), true);
  assert.equal(waitsForCloud({ ...o, cloud: true }), false);
  assert.equal(waitsForCloud({ ...o, cloudOn: false }), false);
  assert.equal(waitsForCloud({ ...o, now: 1000 + 3 * MIN }), false);
  assert.equal(waitsForCloud({ ...o, savedAt: T0 }), false);
});

test('a charge started on the other device looks the same here', () => {
  const at = offTime(T0, minutesFor(airpods, 27)!);
  const t = timer({ name: timerName(airpods.name, 'Downstairs'), fireAt: at });
  const c = chargeFromTimer(t, 'p', 'Downstairs', DEFAULT_CHARGERS);
  assert.deepEqual([c.name, c.icon, c.color, c.mode, c.offAt], ['AirPods/Other', 'airpods', 'teal', 'level', at]);
  for (const m of [1, 20, 40, 57]) {
    const here = levelNow(c, T0 + m * MIN)!;
    const there = levelNow(charge({ from: 27, offAt: at }), T0 + m * MIN)!;
    assert.ok(Math.abs(here - there) <= 1, `${here} vs ${there}`);
  }
  // A speaker on a set time, a plug renamed since, a longer name, and a charger this device doesn't have.
  const j = chargeFromTimer(timer({ name: 'Den JBL speaker Old Name', fireAt: T0 + 120 * MIN }), 'p', 'Downstairs', DEFAULT_CHARGERS);
  assert.deepEqual([j.name, j.from, j.startedAt], ['JBL speaker', null, T0]);
  const pro = { ...airpods, id: 'pro', name: 'AirPods Other Pro' };
  assert.equal(chargeFromTimer(timer({ name: 'Den AirPods Other Pro Den' }), 'p', 'X', [airpods, pro]).chargerId, 'pro');
  assert.equal(chargeFromTimer(timer({ name: 'Den Drone Downstairs' }), 'p', 'Downstairs', DEFAULT_CHARGERS).name, 'Drone');
});

test('number pad', () => {
  const go = (from: number | null, keys: string) => {
    let t = startTyping(from);
    let v = from;
    for (const k of keys) ({ typing: t, value: v } = press(t, k === '<' ? { back: true } : k === '+' ? { step: 1 } : k === '-' ? { step: -1 } : { digit: k }, 84));
    return v;
  };
  assert.equal(go(45, '27'), 27);
  assert.equal(go(null, '8'), 8);
  assert.equal(go(null, '279'), 27);
  assert.equal(go(null, '27<<'), null);
  assert.equal(go(45, '<'), null);
  assert.equal(go(45, '++'), 47);
  assert.equal(go(84, '+'), 84);
  assert.equal(go(null, '-'), 1);
  assert.equal(go(null, '05'), 5);
  assert.equal(go(null, '27+3'), 3);
  assert.equal(go(null, '91'), 91);
});

// ---------------- Folders that are partly on ----------------

const lit = (on: string[], dead: string[] = []) => new Map([...byKey].map(([k, d]) => [k, { ...d, on: on.includes(k), reachable: !dead.includes(k) }]));
const roof = seedLayout(devices).lights.find((t) => t.name === 'Roof')!;

test('a folder that is partly on says so, and its icon has a dark side', () => {
  const one = viewTile(roof, 'lights', lit(['roof/right']))!;
  assert.equal(one.sub, '1 of 2 on');
  assert.deepEqual(one.paints.map((p) => p === DARK), [true, false]);
  const both = viewTile(roof, 'lights', lit(['roof/left', 'roof/right']))!;
  assert.equal(both.sub, '40%');
  assert.ok(!both.paints.includes(DARK));
  // A dead bulb isn't on either.
  assert.equal(viewTile(roof, 'lights', lit(['roof/left', 'roof/right'], ['roof/left']))!.sub, '1 of 2 on');
  const none = viewTile(roof, 'lights', lit([]))!;
  assert.deepEqual([none.sub, none.paints], ['Off', []]);
});

test('Lights widget: the first five smart lights on Home, no plain switches', () => {
  const l = seedLayout(devices);
  const views = viewSection(l, 'lights', lit(['roof/right', 'outlets/x-max lights']));
  const w = lightsData(views);
  assert.ok(views.some((v) => v.name === 'X-max Lights') && w.tiles.length <= 5);
  assert.ok(!w.tiles.some((t) => /X-max|Outside|TV Lights/.test(t.name)));
  // Same order as Home.
  assert.deepEqual(w.tiles.map((t) => t.id), views.filter((v) => w.tiles.some((t) => t.id === v.tile.id)).map((v) => v.tile.id));
  const r = w.tiles.find((t) => t.name === 'Roof')!;
  assert.deepEqual(r.lit, [false, true]);
  assert.equal(r.ids.length, 2);
  assert.ok(r.paints.every((p) => /^#[0-9a-f]{6}$/i.test(p)));
  // All off leaves the switches with their own schedule alone.
  assert.ok(!w.all.includes(byKey.get('outlets/x-max lights')!.id) && w.all.includes(r.ids[0]));
  // Hidden on Home = gone from the widget.
  assert.ok(!lightsData(viewSection(patchTile(l, r.id, { hidden: true }), 'lights', byKey)).tiles.some((t) => t.id === r.id));
});

test('Lock Screen card: what it says for each kind of charge', () => {
  const room = () => ({ name: 'Downstairs', icon: 'sofa' as const, color: 'blue' as const });
  const [pods, box, bad, me, cold] = chargeCards(
    [charge(), charge({ mode: 'time', from: null, name: 'JBL speaker', offAt: T0 + 120 * MIN }), charge({ timer: 'failed' }), charge({ mode: 'auto', from: null, offAt: null, startedAt: T0 + 1 }), charge({ mode: 'auto', from: null, offAt: null, startedAt: T0 + 2 })],
    room,
    (c) => (c.startedAt === T0 + 1 ? { name: 'This iPhone', level: 62, at: T0 + 5 * MIN, end: T0 + 24 * MIN } : null),
  );
  assert.deepEqual([pods.from, pods.stop, pods.startAt, pods.endAt, pods.battery, pods.about, pods.manual], [45, 85, T0, T0 + 40 * MIN, true, false, false]);
  assert.deepEqual([pods.room, pods.roomSymbol], ['Downstairs', 'sofa']);
  assert.deepEqual([box.from, box.stop, box.battery], [0, 100, false]);
  assert.ok(bad.manual);
  assert.deepEqual([me.name, me.from, me.endAt, me.about], ['This iPhone', 62, T0 + 24 * MIN, true]);
  assert.deepEqual([cold.endAt, cold.battery], [0, false]);
  assert.equal(chargeCards([], room, () => null).length, 0);
});

test('the app and its widget agree on every shared name', () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const block = (text: string, head: string) => {
    const from = text.indexOf(head);
    assert.ok(from >= 0, head);
    return text.slice(from, text.indexOf('\n}', from));
  };
  const fields = (text: string) => [...text.matchAll(/^ *var (\w+): ([^\n{]+)$/gm)].map((m) => `${m[1]}: ${m[2].trim()}`);
  const app = read('modules/den-home/ios/ChargeCards.swift');
  const widget = read('targets/den-widget/_shared/ChargeCard.swift');
  const head = 'struct ChargeActivityAttributes';
  assert.deepEqual(fields(block(app, head)), fields(block(widget, head)));
  const names = (text: string) => fields(text).map((f) => f.split(':')[0]).sort();
  const [one] = chargeCards([charge()], () => ({ name: 'x', icon: 'plug', color: 'blue' }), () => null);
  assert.deepEqual(names(block(app, 'struct ChargeCard:')), Object.keys(one).sort());
  const w = lightsData(viewSection(seedLayout(devices), 'lights', byKey));
  const swift = read('targets/den-widget/_shared/LightSwitch.swift');
  assert.deepEqual(names(block(swift, 'struct LightsData')), [...Object.keys(w), ...Object.keys(w.tiles[0])].sort());
  const other = read('modules/den-home/ios/WidgetSwitch.swift');
  for (const word of ['den.switch.ask', 'den.switch.answer', '"token"', '"ids"', '"offOnly"', '"answer"']) assert.ok(swift.includes(word) && other.includes(word), word);
});

test('your other device’s own battery is shown here, until its plug goes off', () => {
  const plug = 'outlets/downstairs charger';
  const pad: SharedCharge = { plug, startedAt: T0, icon: 'phone', color: 'blue', stop: 85, level: 70, at: T0 + 10 * MIN, end: T0 + 34 * MIN };
  const got = readShared(writeShared([pad]));
  assert.deepEqual(got, [pad]);
  for (const junk of ['', 'x', '{}', '{"charges":[{"plug":1}]}', 'null']) assert.deepEqual(readShared(junk), []);
  const [c] = otherCharges(got, true, withPlug(true), 0, T0 + 10 * MIN);
  assert.deepEqual([c.name, c.stop, c.offAt, c.other!.end], ['iPad', 85, null, T0 + 34 * MIN]);
  assert.equal(otherCharges(got, false, withPlug(true), 0, T0 + 10 * MIN)[0].name, 'iPhone');
  // It goes up by itself, and never past the stop.
  assert.deepEqual([10, 22, 34, 50].map((m) => otherLevel(c, T0 + m * MIN)), [70, 77, 85, 85]);
  assert.equal(otherLevel({ ...c, other: { level: 70, at: T0, end: null } }, T0 + 60 * MIN), 70);
  // Off = over, and it stays over when the plug is used for something else later.
  assert.equal(otherCharges(got, true, withPlug(false), 0, T0 + 10 * MIN).length, 0);
  const over = overSince(got, withPlug(false), 0, T0 + 10 * MIN);
  assert.equal(over, T0);
  assert.equal(otherCharges(got, true, withPlug(true), over, T0 + 12 * MIN).length, 0);
  // Not while the plug is still switching off and on, or not answering.
  assert.equal(overSince(got, withPlug(false), 0, T0 + 5000), 0);
  assert.equal(overSince(got, withPlug(false, false), 0, T0 + 10 * MIN), 0);
  assert.equal(otherCharges(got, true, withPlug(false), 0, T0 + 5000).length, 1);
  // Nobody was looking when it ended: gone half an hour later.
  assert.equal(otherCharges(got, true, withPlug(true), 0, T0 + 65 * MIN).length, 0);
});

test('iCloud only hears about changes worth seeing', () => {
  const a: SharedCharge = { plug: 'p', startedAt: T0, icon: 'phone', color: 'blue', stop: 85, level: 70, at: T0, end: T0 + 24 * MIN };
  assert.ok(!worthSending([a], [{ ...a, level: 71, at: T0 + MIN, end: a.end! + MIN }]) && !worthSending([], []));
  assert.ok(worthSending([], [a]) && worthSending([a], []) && worthSending([a], [{ ...a, startedAt: T0 + 1 }]));
  assert.ok(worthSending([a], [{ ...a, level: 75 }]) && worthSending([a], [{ ...a, end: a.end! + 3 * MIN }]) && worthSending([{ ...a, end: null }], [a]));
});

test('a charge ends here when your other device uses its plug', () => {
  const mine = charge({ mode: 'auto', from: null, offAt: null });
  const other: SharedCharge = { plug: mine.plug, startedAt: T0 + 5 * MIN, icon: 'phone', color: 'blue', stop: 85, level: 20, at: T0, end: null };
  const at = T0 + 10 * MIN;
  assert.ok(takenOver(mine, [other], [], plugId, at));
  assert.ok(!takenOver(mine, [{ ...other, startedAt: T0 - 1 }], [], plugId, at));
  assert.ok(takenOver(mine, [], [timer({ name: 'Den AirPods Other Downstairs' })], plugId, at));
  // "Turn off in" on the outlet itself is not a charge.
  assert.ok(!takenOver(mine, [], [timer({ name: 'Den Light Downstairs' })], plugId, at));
  assert.ok(!takenOver(mine, [], [timer({ firedAt: T0 })], plugId, at) && !takenOver(mine, [], [timer()], plugId, T0 + 5000));
  assert.ok(!takenOver(charge(), [other], [timer()], plugId, at));
});
