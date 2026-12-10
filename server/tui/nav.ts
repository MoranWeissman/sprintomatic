/**
 * How the terminal app moves around, k9s style: a stack of screens (Enter
 * goes in, Esc comes back), one cursor bar per screen, a filter (/) and a
 * go-to line (:). Pure, so it is tested without a terminal.
 */

export type Root = 'home' | 'chats' | 'stories';
export const ROOTS: Root[] = ['home', 'chats', 'stories'];

export type View =
  | { kind: Root }
  | { kind: 'tasks'; storyId: string }
  | { kind: 'task'; taskId: string }
  | { kind: 'chat'; chatId: string }
  | { kind: 'help' };

/** One step of the path: the screen, the row the cursor is on, the filter. */
export interface Entry {
  view: View;
  pick: string | null;
  filter: string;
}

export const entry = (view: View): Entry => ({ view, pick: null, filter: '' });

/** Where the cursor is: the picked row, or the first one when it is gone. */
export function cursorIndex(ids: string[], pick: string | null): number {
  const i = pick == null ? -1 : ids.indexOf(pick);
  return i < 0 ? 0 : i;
}

/** Move the cursor; it stops at the ends, like k9s. */
export function moveCursor(ids: string[], pick: string | null, step: number): string | null {
  if (ids.length === 0) return null;
  const i = Math.max(0, Math.min(ids.length - 1, cursorIndex(ids, pick) + step));
  return ids[i];
}

/**
 * Which rows fit on screen when a row can be more than one line tall. The
 * cursor's row always shows, kept near the middle; then as many rows as fit
 * in `lines`. Gives the first row and one past the last.
 */
export function rowWindow(heights: number[], index: number, lines: number): { start: number; end: number } {
  const n = heights.length;
  if (n === 0) return { start: 0, end: 0 };
  let start = Math.max(0, Math.min(index, n - 1));
  let end = start + 1;
  let used = heights[start];
  // Rows above the cursor take up to half the room, the rows below the rest.
  let above = 0;
  while (start > 0 && above + heights[start - 1] <= Math.floor(lines / 2) && used + heights[start - 1] <= lines) {
    start--;
    above += heights[start];
    used += heights[start];
  }
  while (end < n && used + heights[end] <= lines) used += heights[end++];
  // At the bottom of the list: fill what is left with rows above.
  while (start > 0 && used + heights[start - 1] <= lines) used += heights[--start];
  return { start, end };
}

/** Every word of the filter must be in the row's text. Case does not matter. */
export function matchesFilter(text: string, filter: string): boolean {
  const hay = text.toLowerCase();
  return filter.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}

/** What a go-to line means: ":ch" is chats, ":q" quits. Null when nothing fits. */
export function matchCommand(text: string): Root | 'quit' | 'help' | null {
  const t = text.trim().toLowerCase().replace(/^:/, '');
  if (!t) return null;
  if (t === 'q' || t === 'q!' || 'quit'.startsWith(t)) return 'quit';
  if ('help'.startsWith(t) || t === '?') return 'help';
  // "story" and "chat" work too.
  const one = (r: string) => r.replace(/ies$/, 'y').replace(/s$/, '');
  const hits = ROOTS.filter(r => r.startsWith(t) || one(r) === t);
  return hits.length === 1 ? hits[0] : null;
}
