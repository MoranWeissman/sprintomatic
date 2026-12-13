import { describe, it, expect } from 'vitest';
import {
  closeHoursQuestion, hoursLookCopied, closeHoursCheck, missingDecisionCheck, whatWasDoneCheck, joinCloseStops,
} from './close-checks';

const name = '**Write the login page** (#100001)';

describe('closeHoursQuestion', () => {
  it('gives the timer, the guess and the field to send', () => {
    const q = closeHoursQuestion({ name, timerHours: 6.1, guess: 4, completedNow: 0 }, 'completedHoursAfter');
    expect(q).toContain(`The timer counted about 6h on ${name}, and the guess was 4h.`);
    expect(q).toContain('about 6h, 4h, or another number');
    expect(q).toContain('completedHoursAfter and hoursConfirmed: true');
    expect(q).toContain('only a hint');
  });

  it('says so when no timer ran, and leaves out the timer warning', () => {
    const q = closeHoursQuestion({ name, timerHours: 0, guess: 3, completedNow: null }, 'completedHours');
    expect(q).toContain(`No timer ran on ${name}. The guess was 3h.`);
    expect(q).toContain('3h, or another number');
    expect(q).not.toContain('only a hint');
  });

  it('names the hours already on the board', () => {
    const q = closeHoursQuestion({ name, timerHours: 2, guess: 4, completedNow: 3 }, 'completedHours');
    expect(q).toContain("The board already has 3h on it, so the total can't be lower.");
  });

  it('does not offer the same number twice', () => {
    const q = closeHoursQuestion({ name, timerHours: 4, guess: 4, completedNow: 0 }, 'completedHours');
    expect(q).toContain('about 4h, or another number');
  });

  it('works with no guess and no timer', () => {
    const q = closeHoursQuestion({ name, timerHours: 0, guess: null, completedNow: 0 }, 'completedHours');
    expect(q).toContain(`No timer ran on ${name}.`);
    expect(q).toContain('Ask the user how many hours it took in total.');
  });
});

describe('hoursLookCopied', () => {
  it('catches the guess sent while the timer is far off, both ways', () => {
    expect(hoursLookCopied(4, 4, 12)).toBe(true);
    expect(hoursLookCopied(7.5, 8, 1.2)).toBe(true);
  });

  it('lets through a timer near the guess', () => {
    expect(hoursLookCopied(4, 4, 6)).toBe(false);
    expect(hoursLookCopied(4, 4, 2.5)).toBe(false);
  });

  it('lets through hours that are not the guess', () => {
    expect(hoursLookCopied(10, 4, 12)).toBe(false);
  });

  it('never asks when the timer counted under an hour (helper agents)', () => {
    expect(hoursLookCopied(4, 4, 0.5)).toBe(false);
  });

  it('never asks with no guess', () => {
    expect(hoursLookCopied(4, null, 12)).toBe(false);
    expect(hoursLookCopied(4, 0, 12)).toBe(false);
  });
});

describe('closeHoursCheck', () => {
  const facts = { name, timerHours: 12, guess: 4, completedNow: 0 };

  it('asks the question when no hours were sent', () => {
    expect(closeHoursCheck({ ...facts, sent: undefined }, 'completedHours')).toContain('Ask the user');
  });

  it('stops a copied guess and says why', () => {
    const r = closeHoursCheck({ ...facts, sent: 4 }, 'completedHours');
    expect(r).toMatch(/^4h is the guess, but the timer counted about 12h\./);
  });

  it('lets a copied guess through once the user confirmed it', () => {
    expect(closeHoursCheck({ ...facts, sent: 4, hoursConfirmed: true }, 'completedHours')).toBeNull();
  });

  it('lets a real answer through', () => {
    expect(closeHoursCheck({ ...facts, sent: 9 }, 'completedHours')).toBeNull();
  });
});

describe('missingDecisionCheck', () => {
  it('asks when an hour or more of work has no decision', () => {
    expect(missingDecisionCheck({ timerHours: 3, decisions: 0 })).toContain("session_log type 'decision'");
  });

  it('passes small tasks, tasks with a decision, and noDecisions', () => {
    expect(missingDecisionCheck({ timerHours: 0.5, decisions: 0 })).toBeNull();
    expect(missingDecisionCheck({ timerHours: 3, decisions: 1 })).toBeNull();
    expect(missingDecisionCheck({ timerHours: 3, decisions: 0, noDecisions: true })).toBeNull();
  });
});

describe('whatWasDoneCheck', () => {
  it('asks for a note when no chat ever had the task open', () => {
    expect(whatWasDoneCheck({ hadSession: false, whatWasDone: undefined })).toContain('whatWasDone');
    expect(whatWasDoneCheck({ hadSession: false, whatWasDone: '   ' })).toContain('whatWasDone');
  });

  it('passes when a note is given or a session ran', () => {
    expect(whatWasDoneCheck({ hadSession: false, whatWasDone: 'Added the form.' })).toBeNull();
    expect(whatWasDoneCheck({ hadSession: true, whatWasDone: undefined })).toBeNull();
  });
});

describe('joinCloseStops', () => {
  it('is null with nothing to stop for', () => {
    expect(joinCloseStops([null, null])).toBeNull();
  });

  it('gives one reason on one line', () => {
    expect(joinCloseStops([null, 'Ask the user.'])).toBe('Not closed yet, nothing was written. Ask the user.');
  });

  it('numbers several reasons', () => {
    const r = joinCloseStops(['First.', 'Second.']);
    expect(r).toContain('1. First.\n2. Second.');
  });
});
