import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { DEMO } from '../../src/demo';
import type { Snapshot } from '../../src/types';

type Sub = { remove(): void };
export type Battery = { level: number; charging: boolean; pad: boolean };
export type AirPodsReport = { levels: number[]; report: string };

/** Den's native side (modules/den-home/ios). */
type NativeModule = {
  addListener(event: 'onHome', fn: (s: Snapshot) => void): Sub;
  addListener(event: 'onLayout', fn: (e: { text: string }) => void): Sub;
  start(): Promise<void>;
  refresh(): Promise<void>;
  setPower(ids: string[], on: boolean): Promise<string[]>;
  setBrightness(ids: string[], level: number): Promise<string[]>;
  cycle(id: string): Promise<string>;
  setOffTimer(name: string, id: string, fireAtMs: number): Promise<string>;
  clearOffTimer(id: string): Promise<void>;
  battery(): Promise<Battery>;
  testAirPods(): Promise<AirPodsReport>;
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
    refresh: async () => tell(snap),
    setPower: async (ids, on) => (change(ids, { on }), []),
    setBrightness: async (ids, brightness) => (change(ids, { brightness }), []),
    cycle: async (id) => (change([id], { on: false }), await wait(300), change([id], { on: true }), ''),
    setOffTimer: async (name, deviceId, fireAt) => ((snap = { ...snap, timers: [...snap.timers.filter((t) => t.deviceId !== deviceId), { name, deviceId, fireAt, enabled: true, firedAt: null }] }), tell(snap), ''),
    clearOffTimer: async (id) => ((snap = { ...snap, timers: snap.timers.filter((t) => t.deviceId !== id) }), tell(snap)),
    battery: async () => ({ level: 62, charging: true, pad: false }),
    testAirPods: async () => (await wait(800), { levels: [], report: 'Only works on an iPhone or iPad' }),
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
