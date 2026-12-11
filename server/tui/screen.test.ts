import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { DiffScreen, frameDiff } from './screen';

// What Ink's log-update writes: rub out the last frame, then the new one.
const rubOut = (n: number) => (n ? Array.from({ length: n }, (_, i) => `\x1b[2K${i < n - 1 ? '\x1b[1A' : ''}`).join('') + '\x1b[G' : '');
const frame = (rows: string[], before = 0) => `${rubOut(before)}${rows.join('\n')}\n`;
const at = (row: number, text: string) => `\x1b[${row};1H\x1b[0m\x1b[2K${text}`;

describe('frameDiff', () => {
  it('draws every row on a clean screen', () => {
    const d = frameDiff([], frame(['top', 'middle', 'bottom']));
    expect(d.rows).toEqual(['top', 'middle', 'bottom']);
    expect(d.out).toBe(at(1, 'top') + at(2, 'middle') + at(3, 'bottom'));
  });

  it('writes only the rows that changed, at their own place', () => {
    const d = frameDiff(['a', '\x1b[7mb\x1b[27m', 'c'], frame(['a', 'b', '\x1b[7mc\x1b[27m'], 3));
    expect(d.out).toBe(at(2, 'b') + at(3, '\x1b[7mc\x1b[27m'));
  });

  it('writes nothing when nothing changed', () => {
    expect(frameDiff(['a', 'b'], frame(['a', 'b'], 2)).out).toBe('');
  });

  it('clears the rows a shorter frame no longer uses', () => {
    expect(frameDiff(['a', 'b', 'c'], frame(['a'], 3)).out).toBe(at(2, '') + at(3, ''));
  });

  it('keeps a row that starts with a colour', () => {
    expect(frameDiff([], frame(['\x1b[38;2;1;2;3mhi\x1b[39m'], 0)).rows).toEqual(['\x1b[38;2;1;2;3mhi\x1b[39m']);
  });

  it('reads a frame that comes after a full clear', () => {
    expect(frameDiff(['old'], '\x1b[2J\x1b[3J\x1b[Hnew\n').out).toBe(at(1, 'new'));
  });
});

describe('DiffScreen', () => {
  const fakeTerminal = () => {
    const t = Object.assign(new EventEmitter(), { columns: 80, rows: 24, written: [] as string[] });
    (t as unknown as { write: (s: string) => boolean }).write = (s: string) => { t.written.push(s); return true; };
    return t;
  };

  it('passes on only the changes, and starts clean after a resize', () => {
    const t = fakeTerminal();
    const s = new DiffScreen(t as unknown as NodeJS.WriteStream);
    let told = 0;
    s.on('resize', () => { told++; });
    s.write(frame(['a', 'b']));
    s.write(frame(['a', 'c'], 2));
    expect(t.written).toEqual([at(1, 'a') + at(2, 'b'), at(2, 'c')]);
    t.emit('resize');
    expect(told).toBe(1);
    s.write(frame(['a', 'c'], 2));
    expect(t.written.slice(2)).toEqual(['\x1b[0m\x1b[2J', at(1, 'a') + at(2, 'c')]);
    expect([s.columns, s.rows]).toEqual([80, 24]);
  });
});
