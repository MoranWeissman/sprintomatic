/**
 * What only sprintomatic knows about one board item, from the local store:
 * time on its timer, the chats' notes, and the chat on it now. No board call.
 * The terminal app's task screen and the browser extension's box on the
 * board page both read it. For a story it adds up its tasks. Pure: the
 * caller reads the store and passes it in.
 */
import type { ChatsBlock } from './chat-state';
import type { DashboardPayload } from './dashboard';
import type { SessionEvent } from './sessions';
import { classifyBoardState } from './states';

export type ItemNote = SessionEvent & {
  /** For a story's notes: the task the note was written on. Null for the story's own. */
  on: string | null;
};

export interface ItemLocal {
  id: string;
  /** 'unknown' when this sprint's copy doesn't hold it: another sprint, or no copy yet. */
  kind: 'task' | 'story' | 'unknown';
  /** "Title (#id)", when the sprint's copy knows the title. */
  name: string | null;
  spentSeconds: number;
  timerOn: boolean;
  guessHours: number | null;
  leftHours: number | null;
  /** A story's tasks: how many are done, of how many. */
  tasks: { done: number; total: number } | null;
  /** The chat on it now: on the task itself, or for a story on any of its tasks. */
  chat: { repo: string; kind: 'waiting' | 'working' | 'finished'; why: string | null; minutes: number; tty: string | null } | null;
  /** Newest first. */
  notes: ItemNote[];
}

const named = (x: { id: string; title: string }) => `${x.title} (#${x.id})`;

export function itemLocal(args: {
  id: string;
  payload: DashboardPayload | null;
  chats: ChatsBlock;
  /** Notes per item id, newest first, already capped. */
  events: Map<number, SessionEvent[]>;
  /** The item's own timer. */
  timer: { seconds: number; running: boolean };
  limit: number;
}): ItemLocal {
  const { id, payload, chats, events, timer, limit } = args;
  const items = payload
    ? [...payload.workItems.inProgress, ...payload.workItems.upNext, ...payload.workItems.done, ...(payload.liveOutsideSprint ?? [])]
    : [];
  const story = payload?.userStories.find(s => s.id === id);
  const task = story ? undefined : items.find(t => t.id === id);
  const ids = story ? [id, ...story.tasks.map(t => t.id)] : [id];
  const chatOn = (): ItemLocal['chat'] => {
    for (const kind of ['waiting', 'working', 'finished'] as const) {
      const c = chats[kind].find(x => x.taskId != null && ids.includes(x.taskId));
      if (c) return { repo: c.repo, kind, why: c.why, minutes: c.minutes, tty: c.tty };
    }
    return null;
  };
  const titleOf = new Map((story?.tasks ?? []).map(t => [t.id, named(t)]));
  const notes = ids
    .flatMap(i => (events.get(Number(i)) ?? []).map((e): ItemNote => ({ ...e, on: i === id ? null : titleOf.get(i) ?? null })))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
    .slice(0, limit);

  if (story) {
    return {
      id, kind: 'story', name: named(story),
      spentSeconds: story.tasks.reduce((n, t) => n + t.localLoggedSeconds, 0),
      timerOn: story.tasks.some(t => t.activeSession != null),
      guessHours: story.totalEstimateHours || null,
      leftHours: story.remainingHours,
      tasks: { done: story.tasks.filter(t => classifyBoardState(t.state) === 'done').length, total: story.tasks.length },
      chat: chatOn(), notes,
    };
  }
  return {
    id, kind: task ? 'task' : 'unknown', name: task ? named(task) : null,
    spentSeconds: timer.seconds, timerOn: timer.running,
    guessHours: task?.originalEstimate ?? null, leftHours: task?.remainingWork ?? null,
    tasks: null, chat: chatOn(), notes,
  };
}
