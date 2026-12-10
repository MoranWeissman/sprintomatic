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

/** The first row to show so the cursor stays in view, kept near the middle. */
export function scrollStart(index: number, total: number, visible: number): number {
  if (total <= visible) return 0;
  return Math.max(0, Math.min(index - Math.floor(visible / 2), total - visible));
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
