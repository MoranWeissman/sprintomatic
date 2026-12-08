import { useEffect, useState } from 'react';
import { MONTHS_LONG, WEEKDAYS_LONG } from '../../server/sprint-days';

// The sprint-day rules live in one plain file, so the terminal view counts
// days the same way as this page.
export { dayOfSprint, sprintDays, workingDayCount } from '../../server/sprint-days';

/** Live every-second clock. Triggers re-render once per second. */
export function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** "Thursday, May 26" — long form for the hero greeting. */
export function formatLongDate(d: Date): string {
  return `${WEEKDAYS_LONG[d.getDay()]}, ${MONTHS_LONG[d.getMonth()]} ${d.getDate()}`;
}

/** "09:14" — local HH:MM 24-hour. */
export function formatClock(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Greeting based on local hour.
 * 12:00–13:59 is "around noon" — the user specifically noted that "afternoon"
 * at 13:33 felt too late.
 */
export function greetingForHour(d: Date): string {
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'Good morning';
  if (h >= 12 && h < 14) return 'Around noon';
  if (h >= 14 && h < 18) return 'Good afternoon';
  if (h >= 18 && h < 22) return 'Good evening';
  return 'Working late';
}

/** Elapsed sec → "1h 12m" (rolls minutes up to hours; 0h hides the hour part). */
export function fmtHM(baseSec: number, tick: number): string {
  const total = baseSec + tick;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/** Estimate minutes → "2h" or "1h 30m". */
export function fmtEstimate(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
