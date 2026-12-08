/**
 * Which day of the sprint it is, counted in working days. The dashboard page
 * and the terminal view (`sprintomatic watch`) both count from here.
 *
 * Plain code: the dashboard page imports it too.
 */

export interface SprintContext {
  startDate: Date;
  totalDays: number;
  /** The user's working weekdays (0=Sun … 6=Sat), from the server. */
  workingDays: number[];
}

export interface SprintDay {
  index: number;
  label: string;
  state: 'past' | 'today' | 'future';
  /** True for a day outside the user's working days (off). Rendered grayed. */
  isOff: boolean;
  /** "Tuesday 12 November", so two same letters can be told apart. */
  dateLabel: string;
}

export const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Day-of-sprint (1-indexed). Returns clamped value between 1 and sprint.totalDays. */
export function dayOfSprint(sprint: SprintContext, now: Date): number {
  const start = startOfDay(sprint.startDate);
  const today = startOfDay(now);
  const ms = today.getTime() - start.getTime();
  const day = Math.floor(ms / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, Math.min(sprint.totalDays, day));
}

function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

/** Returns each day of the sprint with its weekday letter and state for the rail. */
export function sprintDays(sprint: SprintContext, now: Date): SprintDay[] {
  const todayIdx = dayOfSprint(sprint, now) - 1;
  return Array.from({ length: sprint.totalDays }, (_, i) => {
    const d = new Date(sprint.startDate);
    d.setDate(d.getDate() + i);
    const dow = d.getDay();
    return {
      index: i,
      label: WEEKDAYS_SHORT[dow],
      state: i < todayIdx ? 'past' : i === todayIdx ? 'today' : 'future',
      isOff: !sprint.workingDays.includes(dow),
      dateLabel: `${WEEKDAYS_LONG[dow]} ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`,
    };
  });
}

/**
 * The one count of sprint days the screens show: working days only, so days
 * off never count. Today counts in both `soFar` and `left`.
 */
export function workingDayCount(days: Array<{ state: string; isOff: boolean }>): { soFar: number; total: number; left: number } {
  const work = days.filter(d => !d.isOff);
  return {
    soFar: work.filter(d => d.state !== 'future').length,
    total: work.length,
    left: work.filter(d => d.state !== 'past').length,
  };
}
