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
  /** 0–360 and 0–100, or null when it can't change color. */
  hue: number | null;
  sat: number | null;
  /** Its white, in mireds (Apple's unit: lower is cooler), and how far it reaches. null = no whites. */
  temp: number | null;
  tempMin: number | null;
  tempMax: number | null;
  /** Who made it ("Signify Netherlands B.V." is Philips Hue). */
  maker: string;
  /** Every name Apple Home knows it by, for finding it on the Hue Bridge. */
  names: string[];
};

/** What one light is showing: a color, or a white (in kelvin). */
export type Look = { h: number; s: number } | { k: number };

/** Saved colors for one folder. Each light's key, with its look and brightness. */
export type Scene = { id: string; lights: Record<string, { look: Look; level: number }> };

/** An off timer Den saved in Apple Home. The home hub (Apple TV) runs it. */
export type HomeTimer = {
  name: string;
  /** Everything it turns off (a folder has several). */
  deviceIds: string[];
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
  /** Turned off by "All off". null = real lights yes, lights on a smart outlet no. */
  allOff: boolean | null;
  scenes: Scene[];
  /** How fast Play fades, 1–10. */
  speed: number;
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
  /** 1 = charging plugs already got their room's icon and color. */
  looks: number;
  /** 1 = Play's speeds use the slow slider. */
  pace: number;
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

/** Minutes per 1% this iPhone or iPad takes: below 50%, 50–80%, and above 80%. null = not learned yet. */
export type Rates = [number | null, number | null, number | null];

/** This device's battery during the charge that's running, and what was known before it. */
export type Track = { plug: string; startedAt: number; base: Rates; points: { at: number; level: number }[] };

/** Kept on this device only. */
export type Local = {
  /** Which Apple id each device key has on this iPhone or iPad. */
  ids: Record<string, string>;
  charges: Charge[];
  sleep: SleepRun | null;
  lastPlug: string | null;
  /** When Den first opened here. */
  since: number;
  /** What Den has learned about this device's charging speed, for each plug. */
  rates: Record<string, Rates>;
  track: Track | null;
  /** Hue lights you matched by hand: device key → the light's id on the bridge. */
  hueMap: Record<string, string>;
};
