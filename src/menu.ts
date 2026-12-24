import { ActionSheetIOS, Platform } from 'react-native';
import * as haptic from './haptics';

export type MenuItem = { label: string; danger?: boolean; run: () => void };

/** Apple's own dark menu, for holding a tile. */
export function openMenu(title: string, items: MenuItem[]) {
  haptic.thud();
  if (Platform.OS !== 'ios') return;
  const danger = items.findIndex((i) => i.danger);
  ActionSheetIOS.showActionSheetWithOptions(
    { title, options: [...items.map((i) => i.label), 'Cancel'], cancelButtonIndex: items.length, destructiveButtonIndex: danger < 0 ? undefined : danger, userInterfaceStyle: 'dark' },
    (i) => items[i]?.run(),
  );
}
