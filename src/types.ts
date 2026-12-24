import type { ColorKey, IconKey } from './icons';

export type Section = 'outlets' | 'lights';

/** One light or outlet, as Apple Home reports it. */
export type HomeDevice = {
  /** Apple's id. Different on every iPhone and iPad, so it's never saved in the shared layout. */
  id: string;
  name: string;
  room: string;
  kind: 'light' | 'outlet';
  /** An outlet that Apple Home shows as a light. */
  lamp: boolean;
  reachable: boolean;
  on: boolean;
  /** 1–100, or null when it can't dim. */
  brightness: number | null;
};

/** An off timer Den saved in Apple Home. The home hub (Apple TV) runs it. */
export type HomeTimer = {
  name: string;
  deviceId: string;
  fireAt: number;
  enabled: boolean;
  firedAt: number | null;
};

export type HomeStatus = 'loading' | 'denied' | 'noHome' | 'ready' | 'missing';

export type Snapshot = {
  status: HomeStatus;
  homeName: string;
  hub: 'connected' | 'disconnected' | 'none';
  devices: HomeDevice[];
  timers: HomeTimer[];
};

/** One tile on the Home page: a single device, or a folder that works like one switch. */
export type Tile = {
  id: string;
  /** null = use the name from Apple Home. */
  name: string | null;
  icon: IconKey;
  color: ColorKey;
  /** Device keys ("room/name"), see keys.ts. */
  refs: string[];
  folder: boolean;
  hidden: boolean;
  /** Outlets only: offered under "Where" when you charge something. */
  charger: boolean;
};

/**
 * Something you charge, and how it knows when to stop.
 * auto: your battery automation turns the plug off. time: a set time. level: a battery estimate.
 */
export type Charger = {
  id: string;
  name: string;
  icon: IconKey;
  color: ColorKey;
  mode: 'auto' | 'time' | 'level';
  /** time: minutes until off. */
  mins: number;
  /** level (and auto, for showing): stop at this percent. */
  stop: number;
  /** level: minutes per 1%. */
  rate: number;
};

/** Everything you set up. Shared between your iPhone and iPad through iCloud. */
export type Layout = {
  v: 1;
  /** When you last changed something (0 = never). The newest copy wins. */
  savedAt: number;
  outlets: Tile[];
  lights: Tile[];
  chargers: Charger[];
  sleep: { light: string | null; plug: string | null; afterHour: number; mins: number };
};

/** A charge that's running on a plug. One per plug. */
export type Charge = {
  chargerId: string;
  name: string;
  icon: IconKey;
  color: ColorKey;
  mode: Charger['mode'];
  /** Device key of the plug. */
  plug: string;
  startedAt: number;
  /** level: the battery when it started. */
  from: number | null;
  stop: number;
  rate: number;
  /** When it turns off, or null for auto. */
  offAt: number | null;
  /** ok = Apple Home confirmed the timer. failed = it refused. none = not confirmed (or not needed). */
  timer: 'ok' | 'failed' | 'none';
};

export type SleepRun = { light: string; startedAt: number; offAt: number; timer: 'ok' | 'failed' | 'none' };

/** Kept on this device only. */
export type Local = {
  /** Which Apple id each device key has on this iPhone or iPad. */
  ids: Record<string, string>;
  charges: Charge[];
  sleep: SleepRun | null;
  /** The last battery level you set for each charger. */
  lastLevel: Record<string, number>;
  lastPlug: string | null;
};
