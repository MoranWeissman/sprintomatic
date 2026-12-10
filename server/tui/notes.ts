/**
 * A task's notes laid out for the terminal app's task screen: newest first,
 * a day line ("today", "yesterday", "Tue 8 Dec") when the day changes, a
 * blank line between notes, each note wrapped under its time with its first
 * sentence marked for bold. Pure.
 */
import type { SessionEvent } from '../sessions';
import { clock, cut, wrapText } from '../watch-view';

export type NoteLine =
  | { kind: 'day'; text: string }
  | { kind: 'gap' }
  /**
   * `time` and `type` are on a note's first line only; `pad` lines the rest
   * up under its text. The first `bold` characters of `text` are the note's
   * first sentence.
   */
  | { kind: 'note'; time: string; type: string | null; pad: number; text: string; bold: number };

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The most lines one note may take; a longer one ends in "…". */
export const NOTE_LINES = 8;

/** A note line stops at this many columns, time included: longer lines are hard to read. */
export const NOTE_WIDTH = 97;

/** A first sentence longer than this is not a heading, so nothing goes bold. */
const HEAD_MAX = 140;

const dayOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** "today", "yesterday", or "Tue 8 Dec", in local time. */
export function dayLabel(at: Date, now: Date): string {
  if (dayOf(at) === dayOf(now)) return 'today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (dayOf(at) === dayOf(y)) return 'yesterday';
  return `${DAY[at.getDay()]} ${at.getDate()} ${MONTH[at.getMonth()]}`;
}

/** How long a note's first sentence (or its "Label:") is; 0 when it is too long to be a heading. */
export function headLength(text: string): number {
  const m = /[.!?:](?=\s)/.exec(text);
  const end = m ? m.index + 1 : text.length;
  return end <= HEAD_MAX ? end : 0;
}

/**
 * The notes from number `from` on, as lines for a box `rows` tall and `width`
 * wide. Only whole notes go in, except the first, which is cut to fit.
 * `shown` says how many notes made it.
 */
export function layoutNotes(notes: SessionEvent[], from: number, width: number, rows: number, now: Date): { lines: NoteLine[]; shown: number } {
  const lines: NoteLine[] = [];
  const lineW = Math.min(width, NOTE_WIDTH);
  let lastDay = '';
  let shown = 0;
  for (const n of notes.slice(from)) {
    const at = new Date(n.createdAt);
    const day = dayLabel(at, now);
    const lead: NoteLine[] = lines.length ? [{ kind: 'gap' }] : [];
    if (day !== lastDay) lead.push({ kind: 'day', text: day });
    // "progress" is most of them: its word is left out, so the others stand out.
    const type = n.type === 'progress' ? null : n.type;
    const pad = type ? type.length + 2 : 0;
    const w = Math.max(8, lineW - 7 - pad);
    // Markdown bold would show as stars here.
    const flat = n.text.replace(/\*\*/g, '').split(/\s+/).filter(Boolean).join(' ');
    const all = wrapText(flat, w);
    const room = rows - lines.length - lead.length;
    const max = Math.min(NOTE_LINES, shown === 0 ? Math.max(1, room) : NOTE_LINES);
    const text = all.length > max ? [...all.slice(0, max - 1), cut(all.slice(max - 1).join(' '), w)] : all;
    if (shown > 0 && lead.length + text.length > room) break;
    const head = headLength(flat);
    let start = 0;
    lines.push(...lead, ...text.map((t, i): NoteLine => {
      const bold = Math.max(0, Math.min(t.length, head - start));
      start += t.length + 1;
      return { kind: 'note', time: i === 0 ? clock(at) : '', type: i === 0 ? type : null, pad, text: t, bold };
    }));
    lastDay = day;
    shown++;
    if (lines.length >= rows) break;
  }
  return { lines, shown };
}
