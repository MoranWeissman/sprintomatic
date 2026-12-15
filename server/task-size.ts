/**
 * The size check on a new task. Pure.
 *
 * Why: the board filled up with small tasks that never got closed. Small
 * gaps got their own task when they fit an open task under the same story.
 * The user wants fewer, bigger tasks: half a day to 2 days each.
 */

/** A task under this many hours is small enough to fold into another one. */
export const SMALL_TASK_HOURS = 4;

/**
 * Why task_create stops, or null when the task can be made. Stops a task
 * under {@link SMALL_TASK_HOURS} (an estimate of 0 means "later" and passes),
 * naming the open tasks under the same story, until the user says to make it
 * anyway.
 */
export function smallTaskRefusal(a: {
  estimateHours: number;
  smallTaskOk?: boolean;
  /** The story's displayName, when the task goes under one. */
  storyName?: string | null;
  /** displayNames of the open tasks under that story. */
  openSiblings: string[];
}): string | null {
  if (a.smallTaskOk || a.estimateHours <= 0 || a.estimateHours >= SMALL_TASK_HOURS) return null;
  const lines = [
    `Not created. ${a.estimateHours}h is a small task. The user wants fewer, bigger tasks: half a day to 2 days each.`,
  ];
  if (a.openSiblings.length > 0) {
    lines.push(
      `Open tasks under ${a.storyName ?? 'the same story'}:\n${a.openSiblings.map(s => `  • ${s}`).join('\n')}`,
      "Ask the user if this work fits one of them. If yes, do it there: add the hours to that task's Remaining with workitem_edit (its Original stays), and log the work in its session.",
    );
  } else {
    lines.push('Ask the user if this fits an open task they already have.');
  }
  lines.push('If the user still wants it as its own task, call again with smallTaskOk: true.');
  return lines.join('\n');
}
