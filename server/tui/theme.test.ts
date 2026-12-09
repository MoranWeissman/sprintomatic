import { describe, expect, it } from 'vitest';
import { CALM, GREEN, ROBOT, bigText, robotRows } from './theme';

describe('bigText', () => {
  it('draws a timer as three rows of the same width', () => {
    const rows = bigText('1h 05m');
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map(r => [...r].length)).size).toBe(1);
  });

  it('skips letters it has no drawing for', () => {
    expect(bigText('5x')).toEqual(bigText('5'));
  });
});

describe('robotRows', () => {
  it('packs two pixel rows into one line of half blocks', () => {
    const rows = robotRows(CALM);
    expect(rows).toHaveLength(ROBOT.length / 2);
    expect(rows.every(r => r.length === ROBOT[0].length)).toBe(true);
  });

  it('uses only the colours of the look it is given', () => {
    const colours = new Set(Object.values(GREEN.robot));
    for (const cell of robotRows(GREEN).flat()) {
      if (cell.fg) expect(colours.has(cell.fg)).toBe(true);
      if (cell.bg) expect(colours.has(cell.bg)).toBe(true);
    }
  });
});
