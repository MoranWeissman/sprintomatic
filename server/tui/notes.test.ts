import { describe, expect, it } from 'vitest';
import type { SessionEvent } from '../sessions';
import { dayLabel, headLength, layoutNotes, NOTE_LINES, NOTE_WIDTH } from './notes';

const now = new Date(2026, 11, 10, 15, 0); // Thu 10 Dec 2026, 15:00 local

let nextId = 1;
const note = (at: Date, text: string, type: SessionEvent['type'] = 'progress'): SessionEvent => ({
  id: nextId++, sessionId: 's1', workItemId: 100001, type, text, createdAt: at.toISOString(),
});

describe('dayLabel', () => {
  it('says today, yesterday, or the weekday and date', () => {
    expect(dayLabel(new Date(2026, 11, 10, 0, 5), now)).toBe('today');
    expect(dayLabel(new Date(2026, 11, 9, 23, 59), now)).toBe('yesterday');
    expect(dayLabel(new Date(2026, 11, 8, 12, 0), now)).toBe('Tue 8 Dec');
  });

  it('finds yesterday across a month change', () => {
    const first = new Date(2026, 11, 1, 9, 0);
    expect(dayLabel(new Date(2026, 10, 30, 18, 0), first)).toBe('yesterday');
  });
});

describe('layoutNotes', () => {
  it('puts a day line before each new day, a blank line between notes, the time on the first line only', () => {
    const notes = [
      note(new Date(2026, 11, 10, 14, 2), 'one two three four five six seven'),
      note(new Date(2026, 11, 10, 9, 30), 'short'),
      note(new Date(2026, 11, 9, 17, 0), 'older one'),
    ];
    const { lines, shown } = layoutNotes(notes, 0, 20, 20, now);
    expect(shown).toBe(3);
    expect(lines.map(l => (l.kind === 'gap' ? '' : l.kind === 'day' ? `[${l.text}]` : `${l.time}|${l.text}`))).toEqual([
      '[today]', '14:02|one two three', '|four five six', '|seven', '', '09:30|short', '', '[yesterday]', '17:00|older one',
    ]);
  });

  it('leaves out the word "progress" and keeps the other kinds', () => {
    const notes = [note(new Date(2026, 11, 10, 14, 0), 'a'), note(new Date(2026, 11, 10, 13, 0), 'b', 'decision')];
    const [, first, , second] = layoutNotes(notes, 0, 60, 10, now).lines;
    expect(first).toMatchObject({ kind: 'note', type: null, pad: 0 });
    expect(second).toMatchObject({ kind: 'note', type: 'decision', pad: 10 });
  });

  it('cuts a very long note at a few lines', () => {
    const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ');
    const { lines } = layoutNotes([note(new Date(2026, 11, 10, 14, 0), long)], 0, 30, 40, now);
    const body = lines.filter(l => l.kind === 'note');
    expect(body).toHaveLength(NOTE_LINES);
    expect(body[NOTE_LINES - 1].text.endsWith('…')).toBe(true);
  });

  it('stops before a note that would not fit whole, and says how many went in', () => {
    const notes = [1, 2, 3].map(h => note(new Date(2026, 11, 10, 14 - h, 0), 'aaa bbb ccc ddd'));
    // Each note is 2 lines at this width: day line + 2, gap + 2 = 6 rows; the third needs 3 more.
    const { lines, shown } = layoutNotes(notes, 0, 15, 7, now);
    expect(shown).toBe(2);
    expect(lines).toHaveLength(6);
  });

  it('cuts the first note to the box when the box is tiny', () => {
    const { lines, shown } = layoutNotes([note(new Date(2026, 11, 10, 14, 0), 'aaa bbb ccc ddd eee fff')], 0, 15, 2, now);
    expect(shown).toBe(1);
    expect(lines).toHaveLength(2);
  });

  it('starts from a later note and shows its day again', () => {
    const notes = [note(new Date(2026, 11, 10, 14, 0), 'new'), note(new Date(2026, 11, 10, 13, 0), 'old')];
    const { lines, shown } = layoutNotes(notes, 1, 40, 10, now);
    expect(shown).toBe(1);
    expect(lines[0]).toEqual({ kind: 'day', text: 'today' });
  });

  it('marks the first sentence for bold, across the lines it wraps onto', () => {
    const [, a, b, c] = layoutNotes([note(new Date(2026, 11, 10, 14, 0), 'Round two built and checked. Then more words')], 0, 22, 10, now).lines;
    // Lines of 15: "Round two built" / "and checked." / "Then more words".
    expect([a, b, c].map(l => (l.kind === 'note' ? [l.text, l.bold] : null))).toEqual([
      ['Round two built', 15], ['and checked.', 12], ['Then more words', 0],
    ]);
  });

  it('keeps lines short in a wide box and drops markdown stars', () => {
    const text = `**Saved** ${Array.from({ length: 60 }, () => 'word').join(' ')}`;
    const body = layoutNotes([note(new Date(2026, 11, 10, 14, 0), text)], 0, 200, 40, now).lines.filter(l => l.kind === 'note');
    expect(body.every(l => l.kind === 'note' && l.text.length <= NOTE_WIDTH - 7)).toBe(true);
    expect(body[0]).toMatchObject({ text: expect.stringMatching(/^Saved word/) });
  });
});

describe('headLength', () => {
  it('ends at the first full stop, question mark or colon', () => {
    expect(headLength('Paused: waiting on the review. More.')).toBe(7);
    expect(headLength('Built v1.2 today. Next up.')).toBe(17);
    expect(headLength('no full stop at all')).toBe(19);
  });

  it('is 0 when the first sentence is too long to be a heading', () => {
    expect(headLength(`${'long '.repeat(40)}end. Next.`)).toBe(0);
  });
});
