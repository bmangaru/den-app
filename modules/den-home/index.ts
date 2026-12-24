import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { DEMO, demoBridge } from '../../src/demo';
import type { Snapshot } from '../../src/types';

type Sub = { remove(): void };
export type Battery = { level: number; charging: boolean; pad: boolean };
export type HueAnswer = { status: number; text: string };

/** Den's native side (modules/den-home/ios). */
type NativeModule = {
  addListener(event: 'onHome', fn: (s: Snapshot) => void): Sub;
  addListener(event: 'onLayout', fn: (e: { text: string }) => void): Sub;
  start(): Promise<void>;
  refresh(): Promise<void>;
  setPower(ids: string[], on: boolean): Promise<string[]>;
  setBrightness(ids: string[], level: number): Promise<string[]>;
  setColor(ids: string[], hues: number[], sats: number[]): Promise<string[]>;
  setWhite(ids: string[], mireds: number): Promise<string[]>;
  cycle(id: string): Promise<string>;
  setOffTimer(name: string, ids: string[], fireAtMs: number): Promise<string>;
  clearOffTimer(ids: string[]): Promise<void>;
  battery(): Promise<Battery>;
  hueSend(host: string, bridgeId: string, method: string, path: string, key: string, body: string): Promise<HueAnswer>;
  secretRead(name: string): string;
  secretWrite(name: string, text: string): void;
  cloudRead(): string;
  cloudWrite(text: string): void;
  cloudOn(): boolean;
  setWidget(json: string): void;
  takeOpen(): string;
  askNotify(): Promise<boolean>;
  notify(id: string, title: string, body: string, atMs: number): void;
  cancelNotify(id: string): void;
};

/** A pretend home, only for looking at Den in a browser on a computer. Never used on a phone. */
function demoModule(): NativeModule {
  let snap: Snapshot = DEMO;
  let tell: (s: Snapshot) => void = () => {};
  const change = (ids: string[], patch: object) => {
    snap = { ...snap, devices: snap.devices.map((d) => (ids.includes(d.id) ? { ...d, ...patch } : d)) };
    tell(snap);
  };
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  return {
    addListener: ((event: string, fn: any) => {
      if (event === 'onHome') tell = fn;
      return { remove() {} };
    }) as NativeModule['addListener'],
    start: async () => tell(snap),
    refresh: async () => (await wait(600), tell(snap)),
    setPower: async (ids, on) => (change(ids, { on }), []),
    setBrightness: async (ids, brightness) => (change(ids, { brightness }), []),
    setColor: async (ids, hues, sats) => (ids.forEach((id, i) => change([id], { hue: hues[i], sat: sats[i] })), []),
    setWhite: async (ids, temp) => (change(ids, { temp }), []),
    cycle: async (id) => (change([id], { on: false }), await wait(300), change([id], { on: true }), ''),
    setOffTimer: async (name, deviceIds, fireAt) => (await wait(300), (snap = { ...snap, timers: [...snap.timers.filter((t) => !t.deviceIds.some((d) => deviceIds.includes(d))), { name, deviceIds, fireAt, enabled: true, firedAt: null }] }), tell(snap), ''),
    clearOffTimer: async (ids) => ((snap = { ...snap, timers: snap.timers.filter((t) => !t.deviceIds.some((d) => ids.includes(d))) }), tell(snap)),
    battery: async () => ({ level: 62, charging: true, pad: false }),
    hueSend: async (_host, _id, method, path, _key, body) => (await wait(150), demoBridge(method, path, body)),
    secretRead: () => '',
    secretWrite: () => {},
    cloudRead: () => '',
    cloudWrite: () => {},
    cloudOn: () => true,
    setWidget: () => {},
    takeOpen: () => '',
    askNotify: async () => true,
    notify: () => {},
    cancelNotify: () => {},
  };
}

const Native = requireOptionalNativeModule<NativeModule>('DenHome') ?? (Platform.OS === 'web' ? demoModule() : null);

export default Native;
