import { describe, expect, it } from 'vitest';
import { cursorIndex, matchCommand, matchesFilter, moveCursor, rowWindow } from './nav';

const ids = ['a', 'b', 'c', 'd'];

describe('the cursor', () => {
  it('starts on the first row and stays on its row across refreshes', () => {
    expect(cursorIndex(ids, null)).toBe(0);
    expect(cursorIndex(ids, 'c')).toBe(2);
    // The row went away (a chat closed): back to the top, not a crash.
    expect(cursorIndex(ids, 'gone')).toBe(0);
  });

  it('moves and stops at the ends', () => {
    expect(moveCursor(ids, 'a', 1)).toBe('b');
    expect(moveCursor(ids, 'a', -1)).toBe('a');
    expect(moveCursor(ids, 'c', 10)).toBe('d');
    expect(moveCursor(ids, 'c', -Infinity)).toBe('a');
    expect(moveCursor([], null, 1)).toBeNull();
  });
});

describe('rowWindow', () => {
  const ones = (n: number) => Array.from({ length: n }, () => 1);

  it('shows everything when it fits', () => {
    expect(rowWindow(ones(4), 3, 10)).toEqual({ start: 0, end: 4 });
  });

  it('keeps the cursor in view on a long list, near the middle', () => {
    expect(rowWindow(ones(50), 0, 10)).toEqual({ start: 0, end: 10 });
    expect(rowWindow(ones(50), 25, 10)).toEqual({ start: 20, end: 30 });
    expect(rowWindow(ones(50), 49, 10)).toEqual({ start: 40, end: 50 });
  });

  it('counts lines, not rows, when rows wrap', () => {
    // Rows of 1, 3, 1, 3 and 1 lines, cursor on the 4th, room for 6 lines.
    expect(rowWindow([1, 3, 1, 3, 1], 3, 6)).toEqual({ start: 2, end: 5 });
    // A row taller than the room still shows, alone.
    expect(rowWindow([1, 9, 1], 1, 4)).toEqual({ start: 1, end: 2 });
  });

  it('gives nothing for an empty list', () => {
    expect(rowWindow([], 0, 10)).toEqual({ start: 0, end: 0 });
  });
});

describe('matchesFilter', () => {
  it('needs every word, in any case and order', () => {
    expect(matchesFilter('Move the old build repos', 'BUILD move')).toBe(true);
    expect(matchesFilter('Move the old build repos', 'build guide')).toBe(false);
    expect(matchesFilter('anything', '  ')).toBe(true);
  });
});

describe('matchCommand', () => {
  it('takes the start of a screen name', () => {
    expect(matchCommand('ch')).toBe('chats');
    expect(matchCommand(':stories')).toBe('stories');
    expect(matchCommand('story')).toBe('stories');
    expect(matchCommand('home')).toBe('home');
  });

  it('quits on q, and says nothing for an unknown word', () => {
    expect(matchCommand('q')).toBe('quit');
    expect(matchCommand('pods')).toBeNull();
    expect(matchCommand('')).toBeNull();
  });
});
