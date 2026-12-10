import { describe, expect, it } from 'vitest';
import { cursorIndex, matchCommand, matchesFilter, moveCursor, scrollStart } from './nav';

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

describe('scrollStart', () => {
  it('shows everything when it fits', () => {
    expect(scrollStart(3, 4, 10)).toBe(0);
  });

  it('keeps the cursor in view on a long list', () => {
    expect(scrollStart(0, 50, 10)).toBe(0);
    expect(scrollStart(25, 50, 10)).toBe(20);
    expect(scrollStart(49, 50, 10)).toBe(40);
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
