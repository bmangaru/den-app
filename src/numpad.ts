/**
 * What each key on the number pad does. Same rules as Lift's: the first key replaces the old
 * number, and − / + step it. Kept free of React so it can be tested.
 */

/** What you've typed so far. `fresh` means the old number goes as soon as you type. */
export type Typing = { buf: string; fresh: boolean };
export type Key = { digit: string } | { back: true } | { step: 1 | -1 };

export const startTyping = (value: number | null): Typing => ({ buf: value == null ? '' : String(value), fresh: true });

/** One key press on a percent box. value null = empty. `top` is the highest − / + goes. */
export function press(t: Typing, key: Key, top: number): { typing: Typing; value: number | null } {
  if ('step' in key) {
    const v = Math.max(1, Math.min(top, (Number(t.buf) || 0) + key.step));
    return { typing: { buf: String(v), fresh: true }, value: v };
  }
  let buf = t.fresh ? '' : t.buf;
  if ('back' in key) buf = buf.slice(0, -1);
  else if (buf.length < 2) buf = buf === '0' ? key.digit : buf + key.digit;
  return { typing: { buf, fresh: false }, value: buf ? Number(buf) : null };
}
