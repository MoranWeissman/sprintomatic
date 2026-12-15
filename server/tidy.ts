/**
 * Open tasks that look forgotten: nothing happened on them for 14 days, or
 * their PR is done. A list to go through with the user, never acted on by
 * itself: each one gets closed, removed, or kept.
 *
 * Why: the board had dozens of open tasks, some long finished (the PR merged
 * and the task never closed) and some that were never going to happen.
 *
 * "Nothing happened" reads the local record (sessions and notes) and the date
 * the task was made. Not the board's changed date: moving open tasks to the
 * next sprint changes it on every task, so it can't tell a busy task from a
 * forgotten one.
 */
import { getDb } from './db';
import { displayNameFor } from './display-name';
import { getCurrentIteration, getMyWorkItems, listMyOpenTasksNotInSprint, type WorkItem } from './ado';
import { isDoneState } from './states';

export const QUIET_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface TidyTask {
  workItemId: number;
  displayName: string;
  reason: 'pr-merged' | 'pr-closed' | 'quiet';
  /** In the current sprint, or left in an old sprint or the backlog. */
  inThisSprint: boolean;
  /** Days since anything happened, for 'quiet'. */
  quietDays?: number;
  prUrl?: string;
  /** One sentence to read out. */
  why: string;
}

/**
 * Pick the tasks to go through, PR ones first, then the longest quiet. A task
 * with an open session is in use and never listed. A task with no date at
 * all (no local record, no made date) is skipped, never guessed. Pure.
 */
export function pickTasksToTidy(a: {
  tasks: Pick<WorkItem, 'id' | 'title' | 'createdDate' | 'iterationPath'>[];
  /** The current sprint's path; null when unknown (then nothing is "in this sprint"). */
  sprintPath: string | null;
  /** Newest local activity per task (session start or end, or a note). */
  lastActivity: Map<number, string>;
  openSessionIds: Set<number>;
  prs: { workItemId: number; prUrl: string; state: 'MERGED' | 'CLOSED' }[];
  now: Date;
  quietDays?: number;
}): TidyTask[] {
  const quietDays = a.quietDays ?? QUIET_DAYS;
  const out: TidyTask[] = [];
  for (const t of a.tasks) {
    const id = Number(t.id);
    if (a.openSessionIds.has(id)) continue;
    const name = displayNameFor(id, t.title);
    const inThisSprint = a.sprintPath != null && t.iterationPath === a.sprintPath;
    const pr = a.prs.find(p => p.workItemId === id);
    if (pr) {
      out.push({
        workItemId: id,
        displayName: name,
        inThisSprint,
        reason: pr.state === 'MERGED' ? 'pr-merged' : 'pr-closed',
        prUrl: pr.prUrl,
        why: pr.state === 'MERGED'
          ? `${name}: its PR merged, so it is probably done.`
          : `${name}: its PR was closed without merging.`,
      });
      continue;
    }
    const times = [a.lastActivity.get(id), t.createdDate].map(d => (d ? Date.parse(d) : NaN)).filter(Number.isFinite);
    if (times.length === 0) continue;
    const days = Math.floor((a.now.getTime() - Math.max(...times)) / DAY_MS);
    if (days < quietDays) continue;
    out.push({ workItemId: id, displayName: name, inThisSprint, reason: 'quiet', quietDays: days, why: `${name}: nothing happened on it for ${days} days.` });
  }
  const rank = (t: TidyTask) => (t.inThisSprint ? 0 : 2) + (t.reason === 'quiet' ? 1 : 0);
  return out.sort((x, y) => rank(x) - rank(y) || (y.quietDays ?? 0) - (x.quietDays ?? 0));
}

/** Newest local activity per task: a session starting or ending, or a note. */
export function lastActivityMap(ids: number[]): Map<number, string> {
  const m = new Map<number, string>();
  if (ids.length === 0) return m;
  const ph = ids.map(() => '?').join(',');
  const rows = getDb()
    .prepare<number[], { id: number; at: string }>(
      `SELECT id, MAX(at) AS at FROM (
         SELECT work_item_id AS id, created_at AS at FROM session_events WHERE work_item_id IN (${ph})
         UNION ALL
         SELECT work_item_id AS id, COALESCE(ended_at, started_at) AS at FROM sessions WHERE work_item_id IN (${ph})
       ) GROUP BY id`,
    )
    .all(...ids, ...ids);
  for (const r of rows) m.set(r.id, r.at);
  return m;
}

/** Every open task assigned to the user: this sprint's and any other's. */
export async function listMyOpenTasks(): Promise<{ tasks: WorkItem[]; sprintPath: string | null }> {
  const sprint = await getCurrentIteration();
  if (!sprint) return { tasks: [], sprintPath: null };
  const [inSprint, outside] = await Promise.all([getMyWorkItems(sprint.path), listMyOpenTasksNotInSprint(sprint.path)]);
  const seen = new Set<number>();
  const tasks = [...inSprint, ...outside].filter(w => {
    const id = Number(w.id);
    if (w.type !== 'Task' || isDoneState(w.state) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return { tasks, sprintPath: sprint.path };
}

/**
 * The line orient says when tasks have gone quiet: this sprint's count, and
 * the ones left behind in old sprints or the backlog. Null when none.
 */
export function tidyLine(inSprint: number, elsewhere: number): string | null {
  if (inSprint === 0 && elsewhere === 0) return null;
  const tasks = (n: number) => (n === 1 ? '1 open task' : `${n} open tasks`);
  const parts: string[] = [];
  if (inSprint > 0) parts.push(`**${tasks(inSprint)}** in this sprint had no work for ${QUIET_DAYS} days or more`);
  if (elsewhere > 0) {
    parts.push(inSprint > 0
      ? `and **${elsewhere}** more sit open in old sprints or the backlog`
      : `**${tasks(elsewhere)}** sit open in old sprints or the backlog with no work for ${QUIET_DAYS} days or more`);
  }
  return `${parts.join(', ')}. Want to go through them, and close or remove the ones that are done or won't happen?`;
}
