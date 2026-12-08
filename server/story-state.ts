/**
 * The one word a story's card shows on the Daily view ("in work", "stuck",
 * …) and the order the cards come in. The dashboard page and the terminal
 * view (`sprintomatic watch`) both read it from here, so they can't tell two
 * stories about the same story.
 *
 * Plain code: the dashboard page imports it too.
 */
import { classifyBoardState } from './states';

export type StoryState = 'going' | 'waiting' | 'done' | 'blocked' | 'empty' | 'moved';

/** The parts of a story the rules read. */
export interface StoryStateInput {
  state: string;
  tags?: string[];
  hasActiveSession: boolean;
  movedTo?: string | null;
  counts: { inProgress: number; upNext: number; blocked: number; done: number };
}

// Stuck first: it is what needs you. Done last, and folded away on Daily.
const STORY_STATE_ORDER: Record<StoryState, number> = { blocked: 0, going: 1, waiting: 2, empty: 3, moved: 4, done: 5 };

/** A "Blocked" tag, from before Blocked was a real state on the board. */
export function hasBlockedTag(tags: string[] | undefined): boolean {
  if (!tags) return false;
  return tags.some(t => t.trim().toLowerCase() === 'blocked');
}

export function storyDominantState(s: StoryStateInput): StoryState {
  // State first — Blocked beats live session because we want to surface the block.
  const own = classifyBoardState(s.state);
  if (own === 'blocked') return 'blocked';
  // Story itself closed → whole card is done regardless of leftover tags.
  // Done has to beat the old Blocked-tag fallback below: stories unblocked
  // and closed before the tag was cleaned up properly still carry a stale
  // `Blocked` tag, and shouldn't read as blocked when the work is over.
  if (own === 'done') return 'done';
  // Old fallback: a tag without the state still counts as blocked for open
  // items (only reachable when the state isn't Blocked and isn't Done).
  if (hasBlockedTag(s.tags)) return 'blocked';
  // Live session — you're literally working on it now.
  if (s.hasActiveSession) return 'going';
  // Every open task sits outside this sprint → not live work in this sprint.
  if (s.movedTo) return 'moved';
  // Story itself active → show going even if child tasks haven't been flipped yet.
  if (own === 'active') return 'going';
  // Otherwise fall back to child task counts.
  if (s.counts.inProgress > 0) return 'going';
  if (s.counts.done > 0 && s.counts.upNext === 0 && s.counts.blocked === 0) return 'done';
  if (s.counts.blocked > 0) return 'blocked';
  if (s.counts.upNext > 0) return 'waiting';
  return 'empty';
}

export function storyStateLabel(d: StoryState, movedTo?: string | null): string {
  if (d === 'moved') return `moved to ${movedTo ?? 'another sprint'}`;
  if (d === 'going') return 'in work';
  if (d === 'blocked') return 'stuck';
  if (d === 'waiting') return 'not started';
  if (d === 'done') return 'done';
  return 'no tasks';
}

/** Daily order: stuck first (a stuck task counts), then in work, not started, done last. */
export function storySortRank(s: StoryStateInput): number {
  const d = storyDominantState(s);
  if (d !== 'done' && s.counts.blocked > 0) return STORY_STATE_ORDER.blocked;
  return STORY_STATE_ORDER[d];
}
