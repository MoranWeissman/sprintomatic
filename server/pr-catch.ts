/**
 * Finding the PRs that belong to tasks. Pure, no imports, so the chat hook
 * (scripts/guard.ts) can use it and stay quick.
 *
 * Why: orient says "the PR merged, close the task?" only for PRs it knows
 * about, and chats almost never called task_pr_set, so it knew none. Tasks
 * sat open for days after their PR went in. Two ways in now: the hook sees
 * `gh pr create` in a chat with a session open, and PR text that names a
 * board id as AB#<id>.
 */

const PR_URL = /https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/\d+/;

/**
 * The PR a Bash call just opened, or null. Only a `gh pr create` counts: a
 * command that only mentions a PR link (view, merge, a comment) is not one.
 */
export function prOpenedByCommand(command: unknown, response: unknown): string | null {
  // gh must start a command (line start, or after ; && || | or a bracket), so
  // a command that only quotes the words, like echo "gh pr create", is no PR.
  if (typeof command !== 'string' || !/(?:^|[;&|(\n])\s*gh\s+pr\s+create\b/.test(command)) return null;
  const text = typeof response === 'string' ? response : JSON.stringify(response ?? '');
  const m = text.match(PR_URL);
  return m ? m[0] : null;
}

/** Board ids named in a PR's text as AB#<id>, the board's own link mark. */
export function boardIdsInText(text: string | null | undefined): number[] {
  const ids = new Set<number>();
  for (const m of (text ?? '').matchAll(/\bAB#(\d+)\b/gi)) ids.add(Number(m[1]));
  return [...ids];
}

/**
 * Which open tasks a list of PRs names. Pairs each task id found in a PR's
 * text with that PR. Ids that aren't one of the open tasks (a story, someone
 * else's task) are skipped.
 */
export function prsForOpenTasks(
  prs: { url: string; body: string | null }[],
  openTaskIds: Set<number>,
): { workItemId: number; prUrl: string }[] {
  const out: { workItemId: number; prUrl: string }[] = [];
  for (const pr of prs) {
    for (const id of boardIdsInText(pr.body)) if (openTaskIds.has(id)) out.push({ workItemId: id, prUrl: pr.url });
  }
  return out;
}
