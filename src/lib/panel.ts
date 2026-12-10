/**
 * The words and order of the browser side panel (the extension shows the
 * /panel page in it). Plain functions, so they are tested; the page itself
 * is src/components/Panel.tsx.
 */
import { overEstimate } from '../../server/over-estimate';
import { sprintDate } from '../../server/sprint-date';
import { sprintDays, workingDayCount } from '../../server/sprint-days';
import { storyDominantState, storySortRank, storyStateLabel, type StoryState } from '../../server/story-state';
import { fmtHours } from './fmtHours';
import type { ApiPayload, ApiUserStoryGroup } from './api';

const hours = (n: number) => `${Math.round(n * 10) / 10}h`;

/** "26_25 · day 3 of 10". Null when there is no sprint. */
export function sprintWords(sprint: ApiPayload['sprint'], now: Date): string | null {
  if (!sprint) return null;
  const days = workingDayCount(sprintDays({
    startDate: sprintDate(sprint.startDate), totalDays: sprint.totalDays, workingDays: sprint.workingDays,
  }, now));
  return `${sprint.name} · day ${days.soFar} of ${days.total}`;
}

/**
 * Time on a task against its guess, in plain words. "Over" follows the
 * dashboard's rule (a quarter hour of grace), so the two never disagree.
 */
export function spentWords(t: { localLoggedSeconds: number; originalEstimate?: number; completedWork?: number }): {
  text: string; over: boolean;
} {
  const spent = fmtHours(t.localLoggedSeconds);
  const guess = t.originalEstimate ?? 0;
  if (guess <= 0) return { text: `${spent} spent · no guess yet`, over: false };
  const over = overEstimate({ originalEstimate: guess, completedWork: t.completedWork, loggedSeconds: t.localLoggedSeconds }) != null;
  if (!over) return { text: `${spent} spent of the ${hours(guess)} guess`, over };
  const past = Math.max(0, t.localLoggedSeconds - guess * 3600);
  return { text: `${spent} spent · ${fmtHours(past)} over the ${hours(guess)} guess`, over };
}

export interface StoryRow {
  id: string;
  title: string;
  url: string;
  state: StoryState;
  label: string;
  /** "2 of 5 tasks done · 3h left". */
  facts: string;
}

/** The stories in Daily order: stuck first, then in work, not started, done last. */
export function storyRows(stories: ApiUserStoryGroup[]): StoryRow[] {
  return [...stories]
    .sort((a, b) => storySortRank(a) - storySortRank(b))
    .map(s => {
      const state = storyDominantState(s);
      const total = s.counts.inProgress + s.counts.upNext + s.counts.blocked + s.counts.done;
      const left = state === 'done' ? '' : ` · ${hours(s.remainingHours)} left`;
      return {
        id: s.id, title: s.title, url: s.url, state, label: storyStateLabel(state, s.movedTo),
        facts: total === 0 ? 'no tasks yet' : `${s.counts.done} of ${total} tasks done${left}`,
      };
    });
}
