/**
 * A task's notes laid out for the terminal app's task screen: newest first,
 * a day line ("today", "yesterday", "Tue 8 Dec") when the day changes, each
 * note wrapped under its time. Pure.
 */
import type { SessionEvent } from '../sessions';
import { clock, cut, wrapText } from '../watch-view';

export type NoteLine =
  | { kind: 'day'; text: string }
  /** `time` and `type` are on a note's first line only; `pad` lines the rest up under its text. */
  | { kind: 'note'; time: string; type: string | null; pad: number; text: string };

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The most lines one note may take; a longer one ends in "…". */
export const NOTE_LINES = 8;

const dayOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** "today", "yesterday", or "Tue 8 Dec", in local time. */
export function dayLabel(at: Date, now: Date): string {
  if (dayOf(at) === dayOf(now)) return 'today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (dayOf(at) === dayOf(y)) return 'yesterday';
  return `${DAY[at.getDay()]} ${at.getDate()} ${MONTH[at.getMonth()]}`;
}

/**
 * The notes from number `from` on, as lines for a box `rows` tall and `width`
 * wide. Only whole notes go in, except the first, which is cut to fit.
 * `shown` says how many notes made it.
 */
export function layoutNotes(notes: SessionEvent[], from: number, width: number, rows: number, now: Date): { lines: NoteLine[]; shown: number } {
  const lines: NoteLine[] = [];
  let lastDay = '';
  let shown = 0;
  for (const n of notes.slice(from)) {
    const at = new Date(n.createdAt);
    const day = dayLabel(at, now);
    const head: NoteLine[] = day !== lastDay ? [{ kind: 'day', text: day }] : [];
    // "progress" is most of them: its word is left out, so the others stand out.
    const type = n.type === 'progress' ? null : n.type;
    const pad = type ? type.length + 2 : 0;
    const w = Math.max(8, width - 7 - pad);
    const all = wrapText(n.text, w);
    const room = rows - lines.length - head.length;
    const max = Math.min(NOTE_LINES, shown === 0 ? Math.max(1, room) : NOTE_LINES);
    const text = all.length > max ? [...all.slice(0, max - 1), cut(all.slice(max - 1).join(' '), w)] : all;
    if (shown > 0 && head.length + text.length > room) break;
    lines.push(...head, ...text.map((t, i): NoteLine => ({
      kind: 'note', time: i === 0 ? clock(at) : '', type: i === 0 ? type : null, pad, text: t,
    })));
    lastDay = day;
    shown++;
    if (lines.length >= rows) break;
  }
  return { lines, shown };
}
