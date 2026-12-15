import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';

const h = vi.hoisted(() => ({ db: { value: null as null | InstanceType<typeof Database> } }));
vi.mock('./db', () => ({ getDb: () => h.db.value }));

import { pickTasksToTidy, lastActivityMap, tidyLine } from './tidy';

const now = new Date('2026-12-15T09:00:00.000Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000).toISOString();
const SPRINT = 'Team\\Sprint 9';
const task = (id: number, created?: string, iterationPath = SPRINT) => ({ id, title: `Task ${id}`, createdDate: created, iterationPath });
const base = { sprintPath: SPRINT, lastActivity: new Map<number, string>(), openSessionIds: new Set<number>(), prs: [], now };

describe('pickTasksToTidy', () => {
  it('lists a task with no work for 14 days or more', () => {
    const got = pickTasksToTidy({ ...base, tasks: [task(100001, daysAgo(20)), task(100002, daysAgo(3))] });
    expect(got.map(t => [t.workItemId, t.reason, t.quietDays])).toEqual([[100001, 'quiet', 20]]);
    expect(got[0].why).toBe('**Task 100001** (#100001): nothing happened on it for 20 days.');
  });

  it('counts the newest local work, not just the made date', () => {
    const got = pickTasksToTidy({ ...base, tasks: [task(100001, daysAgo(40))], lastActivity: new Map([[100001, daysAgo(2)]]) });
    expect(got).toEqual([]);
  });

  it('puts PR tasks first, even fresh ones', () => {
    const got = pickTasksToTidy({
      ...base,
      tasks: [task(100001, daysAgo(30)), task(100002, daysAgo(1)), task(100003, daysAgo(1))],
      prs: [
        { workItemId: 100002, prUrl: 'https://github.com/o/r/pull/1', state: 'MERGED' },
        { workItemId: 100003, prUrl: 'https://github.com/o/r/pull/2', state: 'CLOSED' },
      ],
    });
    expect(got.map(t => t.reason)).toEqual(['pr-merged', 'pr-closed', 'quiet']);
    expect(got[0].why).toContain('its PR merged');
  });

  it('skips a task with a session open, and one with no date at all', () => {
    const got = pickTasksToTidy({ ...base, tasks: [task(100001, daysAgo(30)), task(100002)], openSessionIds: new Set([100001]) });
    expect(got).toEqual([]);
  });
});

describe('lastActivityMap', () => {
  beforeEach(() => {
    h.db.value = new Database(':memory:');
    h.db.value.exec(`
      CREATE TABLE sessions (id TEXT PRIMARY KEY, work_item_id INTEGER, started_at TEXT, ended_at TEXT);
      CREATE TABLE session_events (id INTEGER PRIMARY KEY, session_id TEXT, work_item_id INTEGER, created_at TEXT);
    `);
  });

  it('takes the newest of session times and notes', () => {
    const db = h.db.value!;
    db.prepare(`INSERT INTO sessions VALUES ('a', 100001, ?, ?)`).run(daysAgo(10), daysAgo(9));
    db.prepare(`INSERT INTO session_events (session_id, work_item_id, created_at) VALUES ('a', 100001, ?)`).run(daysAgo(9.5));
    db.prepare(`INSERT INTO sessions VALUES ('b', 100002, ?, NULL)`).run(daysAgo(1));
    const m = lastActivityMap([100001, 100002, 100003]);
    expect(m.get(100001)).toBe(daysAgo(9));
    expect(m.get(100002)).toBe(daysAgo(1));
    expect(m.has(100003)).toBe(false);
  });
});

describe('pickTasksToTidy — this sprint first', () => {
  it('puts this sprint ahead of old sprints and the backlog', () => {
    const got = pickTasksToTidy({ ...base, tasks: [task(100001, daysAgo(900), 'Team'), task(100002, daysAgo(20))] });
    expect(got.map(t => [t.workItemId, t.inThisSprint])).toEqual([[100002, true], [100001, false]]);
  });
});

describe('tidyLine', () => {
  it('says the counts in plain words, or nothing', () => {
    expect(tidyLine(0, 0)).toBeNull();
    expect(tidyLine(1, 0)).toBe("**1 open task** in this sprint had no work for 14 days or more. Want to go through them, and close or remove the ones that are done or won't happen?");
    expect(tidyLine(2, 103)).toContain('**2 open tasks** in this sprint had no work for 14 days or more, and **103** more sit open in old sprints or the backlog.');
    expect(tidyLine(0, 5)).toContain('**5 open tasks** sit open in old sprints or the backlog');
  });
});
