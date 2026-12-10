import { describe, expect, it } from 'vitest';
import type { ApiUserStoryGroup } from './api';
import { spentWords, sprintWords, storyRows } from './panel';

describe('sprintWords', () => {
  it('counts working days only', () => {
    // A Monday start, 14 days, Mon–Fri working: Wednesday of week 1 is day 3 of 10.
    const sprint = { id: 's', name: '26_01', path: 'p', startDate: '2026-01-05', finishDate: '2026-01-18', totalDays: 14, workingDays: [1, 2, 3, 4, 5] };
    expect(sprintWords(sprint, new Date(2026, 0, 7, 12))).toBe('26_01 · day 3 of 10');
    expect(sprintWords(null, new Date())).toBeNull();
  });
});

describe('spentWords', () => {
  it('says the time against the guess', () => {
    expect(spentWords({ localLoggedSeconds: 4440, originalEstimate: 8 })).toEqual({ text: '1h 14m spent of the 8h guess', over: false });
  });

  it('says how much over the guess, past a quarter hour of grace', () => {
    expect(spentWords({ localLoggedSeconds: 8 * 3600 + 24 * 60, originalEstimate: 8 }))
      .toEqual({ text: '8h 24m spent · 24m over the 8h guess', over: true });
    expect(spentWords({ localLoggedSeconds: 8 * 3600 + 10 * 60, originalEstimate: 8 }).over).toBe(false);
  });

  it('says when there is no guess', () => {
    expect(spentWords({ localLoggedSeconds: 600 })).toEqual({ text: '10m spent · no guess yet', over: false });
  });
});

describe('storyRows', () => {
  const story = (id: string, counts: ApiUserStoryGroup['counts'], extra: Partial<ApiUserStoryGroup> = {}) => ({
    id, title: `Story ${id}`, type: 'User Story', state: 'Active', url: `https://example.test/${id}`, tasks: [],
    totalEstimateHours: 8, noGuessTasks: 0, completedHours: 0, remainingHours: 3, counts, recentActivity: [],
    hasActiveSession: false, ...extra,
  }) as ApiUserStoryGroup;

  it('puts stuck first and done last, with plain facts', () => {
    const rows = storyRows([
      story('100001', { inProgress: 0, upNext: 0, blocked: 0, done: 2 }, { state: 'Closed' }),
      story('100002', { inProgress: 1, upNext: 1, blocked: 0, done: 1 }),
      story('100003', { inProgress: 0, upNext: 1, blocked: 1, done: 0 }, { state: 'New' }),
    ]);
    expect(rows.map(r => [r.id, r.label, r.facts])).toEqual([
      ['100003', 'stuck', '0 of 2 tasks done · 3h left'],
      ['100002', 'in work', '1 of 3 tasks done · 3h left'],
      ['100001', 'done', '2 of 2 tasks done'],
    ]);
  });

  it('says when a story has no tasks', () => {
    expect(storyRows([story('100004', { inProgress: 0, upNext: 0, blocked: 0, done: 0 })])[0].facts).toBe('no tasks yet');
  });
});
