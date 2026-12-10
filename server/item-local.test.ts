import { describe, expect, it } from 'vitest';
import type { ChatsBlock, ChatView } from './chat-state';
import type { DashboardPayload } from './dashboard';
import { itemLocal } from './item-local';
import type { SessionEvent } from './sessions';

const task = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: `Task ${id}`, state: 'Active', localLoggedSeconds: 1800, originalEstimate: 2, remainingWork: 1, ...extra,
});

const payload = {
  workItems: {
    inProgress: [task('100002', { activeSession: { id: 's1' } })],
    upNext: [task('100003', { state: 'New' })],
    done: [task('100004', { state: 'Closed' })],
  },
  liveOutsideSprint: [],
  userStories: [{
    id: '100001', title: 'Login page', totalEstimateHours: 6, remainingHours: 2,
    tasks: [task('100002', { activeSession: { id: 's1' } }), task('100003', { state: 'New' }), task('100004', { state: 'Closed' })],
  }],
} as unknown as DashboardPayload;

const chat = (taskId: string | null, extra: Partial<ChatView> = {}): ChatView => ({
  chatId: 'c1', repo: 'web-api', story: null, task: null, taskId, state: 'working', why: null,
  since: '2026-01-05T09:00:00Z', minutes: 4, tty: 'ttys001', ...extra,
});
const noChats: ChatsBlock = { waiting: [], finished: [], working: [] };

let nextId = 1;
const ev = (workItemId: number, createdAt: string, text = 'did a thing'): SessionEvent => ({
  id: nextId++, sessionId: 's1', workItemId, type: 'progress', text, createdAt,
});

describe('itemLocal', () => {
  it('gives a task its own timer, guess, chat and notes', () => {
    const out = itemLocal({
      id: '100002', payload, chats: { ...noChats, working: [chat('100002')] }, limit: 10,
      events: new Map([[100002, [ev(100002, '2026-01-05T10:00:00Z')]]]),
      timer: { seconds: 2400, running: true },
    });
    expect(out).toMatchObject({
      kind: 'task', name: 'Task 100002 (#100002)', spentSeconds: 2400, timerOn: true,
      guessHours: 2, leftHours: 1, tasks: null, chat: { repo: 'web-api', kind: 'working' },
    });
    expect(out.notes).toHaveLength(1);
    expect(out.notes[0].on).toBeNull();
  });

  it('adds up a story from its tasks and names the task on each note', () => {
    const out = itemLocal({
      id: '100001', payload, chats: { ...noChats, waiting: [chat('100003', { why: 'asks for permission' })] }, limit: 10,
      events: new Map([
        [100001, [ev(100001, '2026-01-05T08:00:00Z', 'story note')]],
        [100002, [ev(100002, '2026-01-05T10:00:00Z', 'newest')]],
        [100004, [ev(100004, '2026-01-04T10:00:00Z', 'oldest')]],
      ]),
      timer: { seconds: 0, running: false },
    });
    expect(out).toMatchObject({
      kind: 'story', name: 'Login page (#100001)', spentSeconds: 5400, timerOn: true,
      guessHours: 6, leftHours: 2, tasks: { done: 1, total: 3 },
      chat: { kind: 'waiting', why: 'asks for permission' },
    });
    expect(out.notes.map(n => [n.text, n.on])).toEqual([
      ['newest', 'Task 100002 (#100002)'], ['story note', null], ['oldest', 'Task 100004 (#100004)'],
    ]);
  });

  it('still shows the local timer and notes for an item the sprint copy does not hold', () => {
    const out = itemLocal({
      id: '100009', payload: null, chats: noChats, limit: 10,
      events: new Map([[100009, [ev(100009, '2026-01-05T10:00:00Z')]]]),
      timer: { seconds: 600, running: false },
    });
    expect(out).toMatchObject({ kind: 'unknown', name: null, spentSeconds: 600, timerOn: false, guessHours: null, chat: null });
    expect(out.notes).toHaveLength(1);
  });

  it('caps the merged notes of a story', () => {
    const many = Array.from({ length: 5 }, (_, i) => ev(100002, `2026-01-05T1${i}:00:00Z`));
    const out = itemLocal({
      id: '100001', payload, chats: noChats, limit: 3, events: new Map([[100002, many]]), timer: { seconds: 0, running: false },
    });
    expect(out.notes).toHaveLength(3);
    expect(out.notes[0].createdAt).toBe('2026-01-05T14:00:00Z');
  });
});
