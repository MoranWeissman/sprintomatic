/**
 * The checks a task goes through before a chat closes it. Pure, so each rule
 * is tested on its own. The MCP handlers gather the numbers and put the
 * answers together; nothing here reads the board or the database.
 *
 * Why these exist: closed tasks kept landing on the board with Completed
 * equal to the guess, with nothing saying what was done, and with no
 * decision written down. The chat never saw the timer's hours at close, so
 * it copied the guess. These checks hand it the numbers and stop the close
 * until the user has answered.
 */

const quarter = (h: number) => Math.round(h * 4) / 4;
const round2 = (h: number) => Math.round(h * 100) / 100;

/** A timer under this counted nothing worth asking about (helper agents, a quick fix). */
const TIMER_WORTH_ASKING_HOURS = 1;
/** Hours this close to the guess read as a copy of the guess. */
const GUESS_COPY_HOURS = 0.5;

export interface HoursFacts {
  /** The task's displayName. */
  name: string;
  /** Hours the timer counted on this task, all sittings. */
  timerHours: number;
  /** Original Estimate, when set. */
  guess: number | null | undefined;
  /** Completed already on the board. */
  completedNow: number | null | undefined;
}

/**
 * The question to put to the user about a task's total hours: the timer, the
 * guess, and what the board already has, in plain words. `field` is the name
 * of the hours field on the tool being called.
 */
export function closeHoursQuestion(f: HoursFacts, field: string): string {
  const timer = quarter(f.timerHours);
  const guess = f.guess != null && f.guess > 0 ? round2(f.guess) : null;
  const already = f.completedNow != null && f.completedNow > 0 ? round2(f.completedNow) : null;
  const parts: string[] = [];
  parts.push(
    timer > 0
      ? `The timer counted about ${timer}h on ${f.name}${guess != null ? `, and the guess was ${guess}h.` : '.'}`
      : `No timer ran on ${f.name}${guess != null ? `. The guess was ${guess}h.` : '.'}`,
  );
  if (already != null) parts.push(`The board already has ${already}h on it, so the total can't be lower.`);
  const picks = [timer > 0 ? `about ${timer}h` : null, guess != null && guess !== timer ? `${guess}h` : null].filter(Boolean);
  parts.push(
    picks.length > 0
      ? `Ask the user how many hours it took in total: ${picks.join(', ')}, or another number.`
      : 'Ask the user how many hours it took in total.',
  );
  if (timer > 0) {
    parts.push("The timer is only a hint: it counts quiet stretches (up to 2 hours each) and other tasks worked in the same chat, and it misses work done outside a chat. Don't tell the user it is right or wrong.");
  }
  parts.push(`Then call again with the user's number in ${field} and hoursConfirmed: true.`);
  return parts.join(' ');
}

/**
 * True when the hours sent are just the guess (or the guess minus the last
 * bit of Remaining) while the timer says something very different.
 */
export function hoursLookCopied(sent: number, guess: number | null | undefined, timerHours: number): boolean {
  if (guess == null || guess <= 0 || timerHours < TIMER_WORTH_ASKING_HOURS) return false;
  if (Math.abs(sent - guess) > GUESS_COPY_HOURS) return false;
  const ratio = timerHours / guess;
  return ratio > 2 || ratio < 0.5;
}

/**
 * What stops a close over the hours, or null when they can go to the board.
 * No hours sent → the question. Hours that copy the guess while the timer
 * is far off → the question, unless the user already confirmed them.
 */
export function closeHoursCheck(
  f: HoursFacts & { sent: number | undefined; hoursConfirmed?: boolean },
  field: string,
): string | null {
  if (f.sent == null) return closeHoursQuestion(f, field);
  if (f.hoursConfirmed || !hoursLookCopied(f.sent, f.guess, f.timerHours)) return null;
  return `${round2(f.sent)}h is the guess, but the timer counted about ${quarter(f.timerHours)}h. ${closeHoursQuestion(f, field)}`;
}

/**
 * A task with a real stretch of work and no decision written down: ask once.
 * Small tasks and tasks with a decision already pass.
 */
export function missingDecisionCheck(a: { timerHours: number; decisions: number; noDecisions?: boolean }): string | null {
  if (a.noDecisions || a.decisions > 0 || a.timerHours < TIMER_WORTH_ASKING_HOURS) return null;
  return "No decision was written down on this task. Think back over the work: was a choice made (what to build, what to leave out, which way to go)? Log each one with session_log type 'decision', with the why. If there really were none, call again with noDecisions: true.";
}

/**
 * A task no chat ever had open has no record of what was done. Closing it
 * needs a short plain description, saved as its closing note.
 */
export function whatWasDoneCheck(a: { hadSession: boolean; whatWasDone: string | undefined }): string | null {
  if (a.hadSession || (a.whatWasDone ?? '').trim() !== '') return null;
  return 'Nothing here says what was done on this task: no chat ever had it open. Write 1-2 plain sentences on what was done (from what you know, or ask the user) and pass them as whatWasDone.';
}

/** Several reasons a close has to wait, as one answer. Null when there are none. */
export function joinCloseStops(stops: (string | null)[]): string | null {
  const real = stops.filter((s): s is string => s != null);
  if (real.length === 0) return null;
  const head = 'Not closed yet, nothing was written.';
  if (real.length === 1) return `${head} ${real[0]}`;
  return `${head} Fix these first, then call once more:\n${real.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
}
