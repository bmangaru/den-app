import type { Look } from './types';

/** The whites you can pick, warm to cool. `paint` is how each one looks on screen. */
export const WHITES = [
  { k: 2700, name: 'Warm', paint: '#FFC27A' },
  { k: 3000, name: 'Soft', paint: '#FFCF94' },
  { k: 3500, name: 'Neutral', paint: '#FFDDB3' },
  { k: 4000, name: 'Bright', paint: '#FFE9D0' },
  { k: 5000, name: 'Daylight', paint: '#FFF6EC' },
  { k: 6500, name: 'Cool', paint: '#DCE9FF' },
] as const;

export const mired = (k: number) => Math.round(1_000_000 / k);
export const kelvin = (m: number) => Math.round(1_000_000 / m);
export const turn = (h: number) => ((h % 360) + 360) % 360;
/** How far apart two hues are around the wheel, 0–180. */
export const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

type Rgb = [number, number, number];

/** A white as red, green, blue (0–255). The usual Tanner Helland approximation. */
function kelvinRgb(k: number): Rgb {
  const t = k / 100;
  const c = (v: number) => Math.max(0, Math.min(255, v));
  return [
    c(t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592),
    c(t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492),
    c(t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307),
  ];
}

/** The color a light reports while it shows this white. */
export function hsOfKelvin(k: number): { h: number; s: number } {
  const [r, g, b] = kelvinRgb(k);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return { h: 0, s: 0 };
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: turn(h * 60), s: (d / max) * 100 };
}

/** 0–1 red, green, blue at full brightness. */
function hsRgb(h: number, s: number): Rgb {
  const f = (n: number) => {
    const k = (n + turn(h) / 60) % 6;
    return 1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

const near = (a: { h: number; s: number }, b: { h: number; s: number }) => (hueGap(a.h, b.h) < 12 || (a.s < 12 && b.s < 12)) && Math.abs(a.s - b.s) < 16;

type Shows = { hue: number | null; sat: number | null; temp: number | null };
/** What Den last set to white, and the color the light still reported then (some never update it). */
export type WhiteNote = { k: number; h: number; s: number };

/** A light's look. Apple Home doesn't say whether it's showing a color or a white, so work it out. */
export function lookOf(d: Shows, note?: WhiteNote): Look | null {
  if (d.hue == null || d.sat == null) return d.temp != null ? { k: kelvin(d.temp) } : null;
  const at = { h: d.hue, s: d.sat };
  if (note && (near(at, note) || near(at, hsOfKelvin(note.k)))) return { k: note.k };
  if (d.temp != null && near(at, hsOfKelvin(kelvin(d.temp)))) return { k: kelvin(d.temp) };
  return at;
}

const hex = (rgb: Rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;

/** The closest swatch to a white. */
export const nearestWhite = (k: number) => WHITES.reduce((a, b) => (Math.abs(mired(b.k) - mired(k)) < Math.abs(mired(a.k) - mired(k)) ? b : a));

/** A look as a screen color: softened a little, so dark icons stay readable on it. */
export function paint(look: Look | null): string | null {
  if (!look) return null;
  if ('k' in look) return nearestWhite(look.k).paint;
  return hex(hsRgb(look.h, look.s).map((v) => 0.27 + v * 0.67) as Rgb);
}

/** The whites this light can reach (one without white bulbs mixes them from color). */
export function whitesFor(d: Shows & { tempMin: number | null; tempMax: number | null }) {
  if (d.temp == null) return d.hue != null ? [...WHITES] : [];
  return WHITES.filter((w) => mired(w.k) >= (d.tempMin ?? 140) - 3 && mired(w.k) <= (d.tempMax ?? 500) + 3);
}

/**
 * A new matching set for `n` lights: opposite sides of the color wheel, or evenly spread.
 * It lands at least 50° away from `from`, so every shuffle looks different.
 */
export function shuffleHues(n: number, from: number, rand: () => number = Math.random): number[] {
  const base = turn(from + 50 + rand() * 260);
  const even = (count: number) => Array.from({ length: count }, (_, i) => (i * 360) / count);
  const sets = n === 1 ? [[0]] : n === 2 ? [[0, 180]] : n === 3 ? [[0, 150, 210], [0, 180, 210], [0, 120, 240]] : [Array.from({ length: n }, (_, i) => (i % 2 ? 180 : 0) + Math.floor(i / 2) * 30), even(n)];
  const set = [...sets[Math.min(sets.length - 1, Math.floor(rand() * sets.length))]];
  for (let i = set.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rand() * (i + 1)));
    [set[i], set[j]] = [set[j], set[i]];
  }
  return set.map((o) => turn(Math.round(base + o)));
}

/** A color the way the Hue Bridge wants it. */
export function toXY(h: number, s: number): { x: number; y: number } {
  const [r, g, b] = hsRgb(h, s).map((v) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92));
  const X = r * 0.664511 + g * 0.154324 + b * 0.162028;
  const Y = r * 0.283881 + g * 0.668433 + b * 0.047685;
  const Z = r * 0.000088 + g * 0.07231 + b * 0.986039;
  const sum = X + Y + Z || 1;
  return { x: Number((X / sum).toFixed(4)), y: Number((Y / sum).toFixed(4)) };
}

/** The other way: a bridge color as hue and saturation. */
export function fromXY(x: number, y: number): { h: number; s: number } {
  if (!(y > 0)) return { h: 0, s: 0 };
  const X = x / y;
  const Z = (1 - x - y) / y;
  const rgb = [X * 1.656492 - 0.354851 - Z * 0.255038, X * -0.707196 + 1.655397 + Z * 0.036152, X * 0.051713 - 0.121364 + Z * 1.01153].map((v) => Math.max(0, v));
  const top = Math.max(...rgb) || 1;
  const [r, g, b] = rgb.map((v) => v / top).map((v) => (v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : v * 12.92));
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d < 1e-6) return { h: 0, s: 0 };
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: turn(h * 60), s: (d / max) * 100 };
}

/** The first light keeps its color, and the rest get ones that go with it. */
export function matchingHues(n: number, first: number): number[] {
  const steps = n === 3 ? [0, 150, 210] : Array.from({ length: n }, (_, i) => (i % 2 ? 180 : 0) + Math.floor(i / 2) * 30);
  return steps.map((o) => turn(Math.round(first + o)));
}

/** Are these really different colors? Play needs that, or every light looks the same. */
export const varied = (hues: number[]) => hues.some((a) => hues.some((b) => hueGap(a, b) >= 60));

/** Same look? Lights round what you send them, so allow a little. */
export function sameLook(a: Look | null, b: Look | null) {
  if (!a || !b) return a === b;
  if ('k' in a || 'k' in b) return 'k' in a && 'k' in b && Math.abs(mired(a.k) - mired(b.k)) < 8;
  return hueGap(a.h, b.h) < 6 && Math.abs(a.s - b.s) < 8;
}
