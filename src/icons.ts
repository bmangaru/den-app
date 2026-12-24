import { C } from './theme';

/** The colors you can give a tile, folder or charging device. */
export const COLORS = {
  blue: { label: 'Blue', color: C.blue, deep: C.blueDeep },
  orange: { label: 'Orange', color: C.orange, deep: C.orangeDeep },
  green: { label: 'Green', color: C.green, deep: C.greenDeep },
  purple: { label: 'Purple', color: C.purple, deep: C.purpleDeep },
  teal: { label: 'Teal', color: C.teal, deep: C.tealDeep },
  red: { label: 'Red', color: C.red, deep: C.redDeep },
} as const;
export type ColorKey = keyof typeof COLORS;

/** Apple's own symbols (`sf`), with an Ionicons stand-in (`ion`) for anywhere they're missing. */
export const ICONS = {
  bulb: { label: 'Light bulb', sf: 'lightbulb', ion: 'bulb-outline' },
  desk: { label: 'Desk lamp', sf: 'lamp.desk', ion: 'desktop-outline' },
  ceiling: { label: 'Ceiling light', sf: 'lamp.ceiling', ion: 'umbrella-outline' },
  shelf: { label: 'Shelf', sf: 'books.vertical', ion: 'library-outline' },
  tv: { label: 'TV', sf: 'tv', ion: 'tv-outline' },
  pole: { label: 'Floor lamp', sf: 'lamp.floor', ion: 'flashlight-outline' },
  lamp: { label: 'Table lamp', sf: 'lamp.table', ion: 'cafe-outline' },
  strip: { label: 'Light strip', sf: 'light.strip.2', ion: 'remove-outline' },
  house: { label: 'House', sf: 'house', ion: 'home-outline' },
  tree: { label: 'Tree', sf: 'tree', ion: 'leaf-outline' },
  bed: { label: 'Bed', sf: 'bed.double', ion: 'bed-outline' },
  sofa: { label: 'Sofa', sf: 'sofa', ion: 'albums-outline' },
  sparkles: { label: 'Sparkles', sf: 'sparkles', ion: 'sparkles-outline' },
  star: { label: 'Star', sf: 'star', ion: 'star-outline' },
  fan: { label: 'Fan', sf: 'fan', ion: 'aperture-outline' },
  gift: { label: 'Gift', sf: 'gift', ion: 'gift-outline' },
  plug: { label: 'Plug', sf: 'powerplug', ion: 'flash-outline' },
  outlet: { label: 'Outlet', sf: 'poweroutlet.type.b', ion: 'flash-outline' },
  phone: { label: 'iPhone and iPad', sf: 'ipad.and.iphone', ion: 'phone-portrait-outline' },
  airpods: { label: 'AirPods', sf: 'airpodspro', ion: 'ear-outline' },
  case: { label: 'AirPods case', sf: 'airpodspro.chargingcase.wireless', ion: 'briefcase-outline' },
  headphones: { label: 'Headphones', sf: 'headphones', ion: 'headset-outline' },
  beats: { label: 'Beats', sf: 'beats.headphones', ion: 'headset-outline' },
  speaker: { label: 'Speaker', sf: 'hifispeaker', ion: 'volume-high-outline' },
  mouse: { label: 'Mouse', sf: 'computermouse', ion: 'navigate-outline' },
  keyboard: { label: 'Keyboard', sf: 'keyboard', ion: 'keypad-outline' },
  watch: { label: 'Watch', sf: 'applewatch', ion: 'watch-outline' },
  game: { label: 'Controller', sf: 'gamecontroller', ion: 'game-controller-outline' },
  camera: { label: 'Camera', sf: 'camera', ion: 'camera-outline' },
  torch: { label: 'Flashlight', sf: 'flashlight.on.fill', ion: 'flashlight-outline' },
  pencil: { label: 'Apple Pencil', sf: 'applepencil', ion: 'pencil-outline' },
  battery: { label: 'Battery', sf: 'battery.100.bolt', ion: 'battery-charging-outline' },
  moon: { label: 'Moon', sf: 'moon.stars', ion: 'moon-outline' },
} as const;
export type IconKey = keyof typeof ICONS;

export const TILE_ICONS: IconKey[] = ['bulb', 'desk', 'ceiling', 'shelf', 'tv', 'pole', 'lamp', 'strip', 'house', 'tree', 'bed', 'sofa', 'sparkles', 'star', 'fan', 'gift', 'plug', 'outlet'];
export const CHARGER_ICONS: IconKey[] = ['phone', 'airpods', 'case', 'headphones', 'beats', 'speaker', 'mouse', 'keyboard', 'watch', 'game', 'camera', 'torch', 'pencil', 'battery', 'plug', 'star', 'gift', 'sparkles'];
