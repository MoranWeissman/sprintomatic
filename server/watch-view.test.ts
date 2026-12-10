import { describe, expect, it } from 'vitest';
import type { DashboardWorkItem, UserStoryGroup } from './dashboard';
import { oldCopy, renderWatch, visibleLength, wrapText, type WatchData } from './watch-view';

// Wednesday 2 December 2026, 10:00 local. The sprint started Sunday 29 November.
const NOW = new Date(2026, 11, 2, 10, 0);

function task(id: number, over: Partial<DashboardWorkItem> = {}): DashboardWorkItem {
  return {
    id: String(id), title: `Task ${id}`, type: 'Task', state: 'Active', story: '', url: '',
    localUncapturedSeconds: 0, localLoggedSeconds: 0, recentActivity: [], sessionCount: 0, ...over,
  };
}

function story(id: number, over: Partial<UserStoryGroup> = {}): UserStoryGroup {
  return {
    id: String(id), title: `Story ${id}`, type: 'User Story', state: 'New', url: '', tasks: [],
    totalEstimateHours: 0, noGuessTasks: 0, completedHours: 0, remainingHours: 0,
    counts: { inProgress: 0, upNext: 0, blocked: 0, done: 0 }, recentActivity: [], hasActiveSession: false, ...over,
  };
}

function payload(over: Partial<WatchData> = {}): WatchData {
  return {
    user: 'someone@example.com',
    sprint: {
      id: 's', name: 'Sprint 7', path: 'P\\Sprint 7',
      startDate: '2026-11-29T00:00:00Z', finishDate: '2026-12-10T00:00:00Z',
      totalDays: 12, workingDays: [0, 1, 2, 3, 4],
    },
    sprintOptions: [],
    workItems: { inProgress: [], upNext: [], done: [] },
    userStories: [],
    capacity: { remainingHours: 20, completedHours: 0, totalEstimateHours: 20 },
    outlookCapacity: null,
    fitsToday: null,
    pendingChanges: 0,
    pages: { discovery: true, design: true },
    activeSessions: 0,
    helperNotes: {} as WatchData['helperNotes'],
    ceremonies: { upcoming: [], next: null, suggestedModeId: null },
    standup: {} as WatchData['standup'],
    carryForward: null,
    needsYou: { waiting: [], recentlyFinished: [] },
    wrap: {} as WatchData['wrap'],
    liveOutsideSprint: [],
    fetchedAt: NOW.toISOString(),
    ...over,
  };
}

const plain = (data: WatchData, width = 80) => renderWatch(data, NOW, { width, color: false });

describe('renderWatch', () => {
  it('the top line says the sprint, the working day and the time', () => {
    // Sun, Mon, Tue, Wed: day 4 of the 10 working days (Fri and Sat are off).
    expect(plain(payload())[0]).toBe('sprintomatic · Sprint 7 · day 4/10 · 10:00');
  });

  it('shows the task a chat is on, its story, and how the chat is doing', () => {
    const live = task(100002, {
      title: 'Write the read step',
      parent: { id: '100001', title: 'Move the old repos', type: 'User Story', state: 'Active', url: '' },
      localLoggedSeconds: 3900,
      activeSession: { id: 'a', startedAt: NOW.toISOString(), waiting: true, idleMinutes: 0, state: 'waiting' },
    });
    const lines = plain(payload({ workItems: { inProgress: [live], upNext: [], done: [] } }));
    const i = lines.indexOf('NOW');
    expect(lines.slice(i + 1, i + 4)).toEqual([
      '● Write the read step (#100002)',
      '  in Move the old repos (#100001)',
      '  waiting for you · 1h 05m logged',
    ]);
  });

  it('a stuck task says stuck, not timer on', () => {
    const live = task(100003, {
      state: 'Blocked',
      activeSession: { id: 'a', startedAt: NOW.toISOString(), waiting: false, idleMinutes: 0, state: 'working' },
    });
    expect(plain(payload({ workItems: { inProgress: [live], upNext: [], done: [] } }))).toContain('  stuck · 0m logged');
  });

  it('says so when no chat is on a task', () => {
    expect(plain(payload())).toContain('No chat is working on a task right now.');
  });

  it('a chat waiting on a question shows under NEEDS YOU', () => {
    const lines = plain(payload({
      needsYou: {
        waiting: [{ workItemId: 100004, displayName: '**Pick a name** (#100004)', question: 'Which one?', waitingSince: new Date(NOW.getTime() - 5 * 60000).toISOString() }],
        recentlyFinished: [],
      },
    }));
    const i = lines.indexOf('NEEDS YOU');
    expect(lines.slice(i + 1, i + 4)).toEqual(['? Pick a name (#100004)', '  "Which one?"', '  waiting for 5m']);
  });

  it('no NEEDS YOU part when nobody waits', () => {
    expect(plain(payload())).not.toContain('NEEDS YOU');
  });

  it('lists what fits in today and the next sprint event of today only', () => {
    const soon = { id: 'daily' as const, label: 'Daily', startsAt: new Date(NOW.getTime() + 40 * 60000).toISOString(), minutesUntil: 40, isSuggested: false };
    const lines = plain(payload({
      ceremonies: { upcoming: [soon], next: soon, suggestedModeId: null },
      fitsToday: { freeHours: 3, summary: '', fits: [{ id: 100005, title: 'Small fix', remainingHours: 1.5, displayName: '**Small fix** (#100005)' }] },
    }));
    expect(lines).toContain('Next: Daily in 40m');
    expect(lines).toContain('About 3h free today. You can finish:');
    expect(lines).toContain('  · Small fix (#100005) · 1.5h left');

    const later = { ...soon, startsAt: new Date(NOW.getTime() + 3 * 24 * 3600000).toISOString() };
    expect(plain(payload({ ceremonies: { upcoming: [later], next: later, suggestedModeId: null } })).join('\n')).not.toContain('Next:');
  });

  it('stories come stuck first, with the same words as the Daily page; done ones are only counted', () => {
    const lines = plain(payload({
      userStories: [
        story(100010, { title: 'Waiting one', counts: { inProgress: 0, upNext: 2, blocked: 0, done: 0 }, remainingHours: 4 }),
        story(100011, { title: 'Going one', state: 'Active', counts: { inProgress: 1, upNext: 0, blocked: 0, done: 0 } }),
        story(100012, { title: 'Stuck one', state: 'Blocked' }),
        story(100013, { title: 'Done one', state: 'Closed' }),
        story(100014, { title: 'A feature', type: 'Feature' }),
      ],
    }));
    const i = lines.indexOf('YOUR STORIES');
    expect(lines.slice(i + 1)).toEqual([
      'stuck       Stuck one (#100012)',
      'in work     Going one (#100011)',
      'not started Waiting one (#100010) · 4h left',
      '+ 1 done',
    ]);
  });

  it('a long title is cut so the line fits, and the id stays', () => {
    const long = story(100020, { title: 'A very long story title that goes on and on and on', state: 'Active' });
    const line = plain(payload({ userStories: [long] }), 40).find(l => l.includes('#100020'))!;
    expect(visibleLength(line)).toBeLessThanOrEqual(40);
    expect(line).toMatch(/…\s\(#100020\)$/);
  });

  it('with colour, bold marks turn into real bold and nothing shows the ** marks', () => {
    const lines = renderWatch(payload({ userStories: [story(100021, { state: 'Active' })] }), NOW, { width: 80, color: true });
    expect(lines.join('\n')).not.toContain('**');
    expect(lines.join('\n')).toContain('\x1b[1mStory 100021\x1b[0m');
  });
});

describe('wrapText', () => {
  it('breaks on spaces and keeps each line inside the width, not counting ** marks', () => {
    expect(wrapText('one two three four', 9)).toEqual(['one two', 'three', 'four']);
    expect(wrapText('**bold** word', 9)).toEqual(['**bold** word']);
  });
});

describe('oldCopy', () => {
  const res = (cache: string | null, age: number | null) => new Response('{}', {
    headers: { ...(cache ? { 'X-Cache': cache } : {}), ...(age != null ? { 'X-Cache-Age-Ms': String(age) } : {}) },
  });

  it('asks again soon only for a copy older than one round', () => {
    expect(oldCopy(res('stale', 40_000))).toBe(true);
    expect(oldCopy(res('stale', 4_000))).toBe(false);
  });

  it('never for a fresh answer, or one that says nothing about its age', () => {
    expect(oldCopy(res('fresh', 0))).toBe(false);
    expect(oldCopy(res(null, null))).toBe(false);
    expect(oldCopy(res('stale', null))).toBe(false);
  });
});
