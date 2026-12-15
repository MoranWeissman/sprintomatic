/**
 * Tasks waiting for a pull request to merge.
 *
 * The chat records the PR when it opens one for a task (task_pr_set). The
 * task gets a "Waiting for PR" tag so the board shows it, and the link is
 * kept here. When a chat opens, `checkTaskPrs` asks GitHub (through the `gh`
 * command) whether each PR merged, so a task doesn't sit open for days after
 * its PR went in.
 */
import { execFile } from 'node:child_process';
import { getDb } from './db';
import { displayNameFor } from './display-name';
import { prsForOpenTasks } from './pr-catch';

export const WAITING_PR_TAG = 'Waiting for PR';

/** Don't ask GitHub about the same open PR more often than this. */
const RECHECK_MS = 10 * 60 * 1000;

export type PrState = 'OPEN' | 'MERGED' | 'CLOSED';

interface Row {
  work_item_id: number;
  pr_url: string;
  title: string;
  checked_at: string | null;
  pr_state: string | null;
}

/** A GitHub pull request link, cleaned up; null when it isn't one. */
export function cleanPrUrl(url: string): string | null {
  const m = url.trim().match(/^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)\b/);
  return m ? `https://github.com/${m[1]}/${m[2]}/pull/${m[3]}` : null;
}

export function addTaskPr(workItemId: number, title: string, prUrl: string, now = new Date()): void {
  getDb()
    .prepare(
      `INSERT INTO task_prs (work_item_id, pr_url, title, added_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (work_item_id, pr_url) DO UPDATE SET title = excluded.title`,
    )
    .run(workItemId, prUrl, title, now.toISOString());
}

/** Forget one PR (or every PR) of a task. Returns how many PRs it still has. */
export function removeTaskPrs(workItemId: number, prUrl?: string): number {
  const db = getDb();
  if (prUrl) db.prepare(`DELETE FROM task_prs WHERE work_item_id = ? AND pr_url = ?`).run(workItemId, prUrl);
  else db.prepare(`DELETE FROM task_prs WHERE work_item_id = ?`).run(workItemId);
  return taskPrCount(workItemId);
}

export function taskPrCount(workItemId: number): number {
  return getDb()
    .prepare<[number], { n: number }>(`SELECT COUNT(*) AS n FROM task_prs WHERE work_item_id = ?`)
    .get(workItemId)!.n;
}

/** Ask GitHub for a PR's state. Throws with gh's own words when it can't. */
export function ghPrState(prUrl: string): Promise<PrState> {
  return new Promise((resolve, reject) => {
    execFile('gh', ['pr', 'view', prUrl, '--json', 'state', '--jq', '.state'], { timeout: 8000 }, (err, out, stderr) => {
      if (err) {
        const code = (err as { code?: string }).code;
        reject(new Error(code === 'ENOENT' ? 'the gh command is not installed' : String(stderr || err.message).trim().split('\n')[0]));
        return;
      }
      const state = String(out).trim().toUpperCase();
      if (state === 'OPEN' || state === 'MERGED' || state === 'CLOSED') resolve(state);
      else reject(new Error(`gh gave an answer it doesn't usually give: ${state || 'nothing'}`));
    });
  });
}

export interface PrCheck {
  /** One sentence per task whose PR merged, ready to echo. */
  merged: { workItemId: number; prUrl: string; line: string }[];
  /** PRs closed without merging. */
  closed: { workItemId: number; prUrl: string; line: string }[];
  /** Set when GitHub couldn't be asked. Nothing is said about those PRs then. */
  checkError: string | null;
}

/**
 * Bring every recorded PR's state up to date (open ones at most every ten
 * minutes) and say which tasks have a merged or closed PR.
 */
export async function checkTaskPrs(
  { now = new Date(), getState = ghPrState }: { now?: Date; getState?: (url: string) => Promise<PrState> } = {},
): Promise<PrCheck> {
  const db = getDb();
  const rows = db.prepare<[], Row>(`SELECT work_item_id, pr_url, title, checked_at, pr_state FROM task_prs`).all();
  let checkError: string | null = null;
  await Promise.all(rows.map(async r => {
    if (r.pr_state === 'MERGED' || r.pr_state === 'CLOSED') return;
    if (r.checked_at && now.getTime() - Date.parse(r.checked_at) < RECHECK_MS) return;
    try {
      r.pr_state = await getState(r.pr_url);
      db.prepare(`UPDATE task_prs SET pr_state = ?, checked_at = ? WHERE work_item_id = ? AND pr_url = ?`)
        .run(r.pr_state, now.toISOString(), r.work_item_id, r.pr_url);
    } catch (e) {
      checkError ??= `Couldn't check a PR on GitHub (${e instanceof Error ? e.message : String(e)}). Is \`gh\` signed in to the account that can see it?`;
    }
  }));
  const line = (r: Row, what: string) => ({
    workItemId: r.work_item_id,
    prUrl: r.pr_url,
    line: `The PR for ${displayNameFor(r.work_item_id, r.title)} ${what}`,
  });
  return {
    merged: rows.filter(r => r.pr_state === 'MERGED').map(r => line(r, 'merged. Close the task?')),
    closed: rows.filter(r => r.pr_state === 'CLOSED').map(r => line(r, 'was closed without merging.')),
    checkError,
  };
}

/** How often to look for PRs that name a task (AB#<id>) on GitHub. */
const SEARCH_EVERY_MS = 30 * 60 * 1000;
/** How far back that search looks. */
const SEARCH_DAYS = 60;

/** Recent PRs the signed-in GitHub account is part of, with their text. */
export function ghRecentPrs(now = new Date()): Promise<{ url: string; body: string | null }[]> {
  const since = new Date(now.getTime() - SEARCH_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return new Promise((resolve, reject) => {
    execFile(
      'gh',
      // "AB" keeps the list to PRs that name a board item, which also makes it quick.
      ['search', 'prs', 'AB', '--involves', '@me', '--updated', `>=${since}`, '--json', 'url,body', '--limit', '200'],
      { timeout: 20000, maxBuffer: 16 * 1024 * 1024 },
      (err, out) => {
        if (err) return reject(err);
        try {
          resolve(JSON.parse(String(out)) as { url: string; body: string | null }[]);
        } catch (e) {
          reject(e);
        }
      },
    );
  });
}

/**
 * Bring the PR list up to date with the user's open tasks:
 *  - a PR the chat hook linked has no title yet; take it from the board list;
 *  - at most every half hour, PRs on GitHub that name an open task as
 *    AB#<id> get linked to it. A pair linked once is never linked again, so
 *    a PR the user said to forget stays forgotten.
 * Best effort: GitHub not answering just means no new links this time.
 */
export async function syncTaskPrs(
  openTasks: { id: number; title: string }[],
  { now = new Date(), search = ghRecentPrs }: { now?: Date; search?: typeof ghRecentPrs } = {},
): Promise<void> {
  const db = getDb();
  const titles = new Map(openTasks.map(t => [Number(t.id), t.title]));
  const untitled = db.prepare<[], { work_item_id: number }>(`SELECT DISTINCT work_item_id FROM task_prs WHERE title = ''`).all();
  for (const r of untitled) {
    const title = titles.get(r.work_item_id);
    if (title) db.prepare(`UPDATE task_prs SET title = ? WHERE work_item_id = ? AND title = ''`).run(title, r.work_item_id);
  }

  const last = db.prepare<[], { value: string }>(`SELECT value FROM settings WHERE key = 'pr_search_at'`).get()?.value;
  if (last && now.getTime() - Date.parse(last) < SEARCH_EVERY_MS) return;
  const prs = await search(now).catch(() => null);
  if (!prs) return;
  const setting = (key: string, value: string) =>
    db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, value);
  setting('pr_search_at', now.toISOString());
  const linked = new Set<string>(JSON.parse(db.prepare<[], { value: string }>(`SELECT value FROM settings WHERE key = 'pr_auto_linked'`).get()?.value ?? '[]'));
  let changed = false;
  for (const p of prsForOpenTasks(prs, new Set(titles.keys()))) {
    const url = cleanPrUrl(p.prUrl);
    const key = `${p.workItemId}|${url}`;
    if (!url || linked.has(key)) continue;
    addTaskPr(p.workItemId, titles.get(p.workItemId) ?? '', url, now);
    linked.add(key);
    changed = true;
  }
  if (changed) setting('pr_auto_linked', JSON.stringify([...linked]));
}

/** PRs already known to be merged or closed, from the last check. */
export function donePrs(): { workItemId: number; prUrl: string; state: 'MERGED' | 'CLOSED' }[] {
  return getDb()
    .prepare<[], { work_item_id: number; pr_url: string; pr_state: 'MERGED' | 'CLOSED' }>(
      `SELECT work_item_id, pr_url, pr_state FROM task_prs WHERE pr_state IN ('MERGED', 'CLOSED')`,
    )
    .all()
    .map(r => ({ workItemId: r.work_item_id, prUrl: r.pr_url, state: r.pr_state }));
}
