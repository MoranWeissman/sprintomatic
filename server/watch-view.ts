/**
 * The terminal view (`sprintomatic watch`): the Daily view cut down to what
 * fits in half a terminal, next to an AI chat. Read-only.
 *
 * This file only turns the dashboard's data into lines of text, so it can be
 * tested without a terminal. scripts/watch.ts fetches, draws and listens for
 * keys. The rules for a story's word and order, and for the sprint day, are
 * the same ones the dashboard page uses (story-state.ts, sprint-days.ts).
 */
import type { DashboardPayload } from './dashboard';
import { displayNameFor } from './display-name';
import { sprintDate } from './sprint-date';
import { sprintDays, workingDayCount } from './sprint-days';
import { classifyBoardState } from './states';
import { storyDominantState, storySortRank, storyStateLabel, type StoryState } from './story-state';

/** What /api/dashboard sends: the payload, plus a note when the board stopped answering. */
export type WatchData = DashboardPayload & { refreshError?: string | null };

export interface WatchOptions {
  /** Columns to fill. */
  width: number;
  /** ANSI colour and bold. Off for NO_COLOR and when the output is not a terminal. */
  color: boolean;
}

/* --- text helpers ------------------------------------------------------- */

const ESC = '\x1b[';
type Tone = 'bold' | 'dim' | 'green' | 'yellow' | 'red' | 'cyan';
const TONE: Record<Tone, string> = { bold: '1', dim: '2', green: '32', yellow: '33', red: '31', cyan: '36' };

/** How many columns a line takes on screen: no colour codes, no ** marks. */
export function visibleLength(s: string): number {
  // eslint-disable-next-line no-control-regex
  return [...s.replace(/\x1b\[[0-9;]*m/g, '').replace(/\*\*/g, '')].length;
}

/** Cut a plain string to `max` columns, with an ellipsis when it was longer. */
export function cut(s: string, max: number): string {
  const chars = [...s];
  if (chars.length <= max) return s;
  return max <= 1 ? '…' : `${chars.slice(0, max - 1).join('').trimEnd()}…`;
}

/** A work item's name, `**title** (#id)`, cut so the whole thing fits in `max`. */
function nameFit(id: string | number, title: string, max: number): string {
  const tail = ` (#${id})`;
  return displayNameFor(id, cut(title.trim(), Math.max(8, max - tail.length)));
}

/** Break text into lines of at most `width` columns, on spaces. A ** run may span lines. */
export function wrapText(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && visibleLength(next) > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** "1h 05m" / "45m" from seconds. */
export function hm(seconds: number): string {
  const min = Math.round(seconds / 60);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h === 0 ? `${m}m` : `${h}h ${String(m).padStart(2, '0')}m`;
}

/** 5 → "5h", 1.5 → "1.5h". */
export function hours(n: number): string {
  return `${Math.round(n * 10) / 10}h`;
}

export function clock(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 40 → "40m", 120 → "2h", 135 → "2h 15m". */
function span(min: number): string {
  if (min < 60) return `${min}m`;
  return min % 60 === 0 ? `${Math.floor(min / 60)}h` : `${Math.floor(min / 60)}h ${min % 60}m`;
}

/** "in 40m" / "now" / "10m ago". */
function relUntil(min: number): string {
  if (min === 0) return 'now';
  return min > 0 ? `in ${span(min)}` : `${span(-min)} ago`;
}

function minutesSince(iso: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60000));
}

/* --- what goes on screen ------------------------------------------------ */

/** Same pick as the dashboard: every item with a live chat, not done, newest first. */
export function liveItems<T extends { id: string; state: string; activeSession?: { startedAt: string } }>(data: {
  workItems: { inProgress: T[]; upNext: T[]; done: T[] };
  liveOutsideSprint?: T[];
}): T[] {
  const base = [...data.workItems.inProgress, ...data.workItems.upNext, ...data.workItems.done];
  const seen = new Set(base.map(w => w.id));
  const all = [...base, ...(data.liveOutsideSprint ?? []).filter(w => !seen.has(w.id))];
  return all
    .filter(w => !!w.activeSession && classifyBoardState(w.state) !== 'done')
    .sort((a, b) => (a.activeSession!.startedAt < b.activeSession!.startedAt ? 1 : -1));
}

const STORY_TONE: Record<StoryState, Tone> = {
  going: 'green', blocked: 'red', waiting: 'dim', empty: 'dim', moved: 'dim', done: 'dim',
};

/**
 * The whole screen as lines, top to bottom. Each line fits in `width`
 * columns; the caller cuts the list to the window's height.
 */
export function renderWatch(data: WatchData, now: Date, opts: WatchOptions): string[] {
  const width = Math.max(30, opts.width);
  const paint = (s: string, ...tones: Tone[]) =>
    opts.color && tones.length ? `${ESC}${tones.map(t => TONE[t]).join(';')}m${s}${ESC}0m` : s;
  // **bold** marks in text from the server: real bold in colour, plain without.
  const inline = (s: string) => (opts.color ? s.replace(/\*\*(.+?)\*\*/g, (_w, x: string) => paint(x, 'bold')) : s.replace(/\*\*/g, ''));
  const heading = (s: string) => paint(s, 'bold', 'cyan');
  const out: string[] = [];
  const say = (s = '') => out.push(s);
  // A ** run that wraps onto the next line is closed and opened again, so
  // every line stands on its own.
  const sayWrapped = (text: string, indent: string, tones: Tone[] = []) => {
    let carry = false;
    for (const raw of wrapText(text, width - indent.length)) {
      let line: string = (carry ? '**' : '') + raw;
      carry = (line.match(/\*\*/g) ?? []).length % 2 === 1;
      if (carry) line += '**';
      say(indent + paint(inline(line), ...tones));
    }
  };

  // Top line: where you are in the sprint.
  const top = ['sprintomatic'];
  if (data.sprint) {
    const days = workingDayCount(sprintDays({
      startDate: sprintDate(data.sprint.startDate),
      totalDays: data.sprint.totalDays,
      workingDays: data.sprint.workingDays,
    }, now));
    top.push(data.sprint.name, `day ${days.soFar}/${days.total || '—'}`);
  }
  top.push(clock(now));
  say(paint(top[0], 'bold') + paint(` · ${top.slice(1).join(' · ')}`, 'dim'));
  say(paint('─'.repeat(Math.min(width, 60)), 'dim'));

  if (data.refreshError) {
    say();
    sayWrapped(`The board has not answered for a while, so these numbers may be old: ${data.refreshError}`, '', ['yellow']);
  }

  // Now: what a chat is working on.
  say();
  say(heading('NOW'));
  const live = liveItems(data);
  if (live.length === 0) {
    say(paint('No chat is working on a task right now.', 'dim'));
  }
  for (const w of live) {
    const stuck = classifyBoardState(w.state) === 'blocked';
    const s = w.activeSession!;
    const [tone, word]: [Tone, string] = stuck
      ? ['red', 'stuck']
      : s.state === 'waiting' ? ['yellow', 'waiting for you']
      : s.state === 'stale' ? ['dim', 'chat quiet for 2h+']
      : ['green', 'timer on'];
    say(`${paint('●', tone)} ${inline(nameFit(w.id, w.title, width - 2))}`);
    if (w.parent) say(`  ${paint(`in ${nameFit(w.parent.id, w.parent.title, width - 5).replace(/\*\*/g, '')}`, 'dim')}`);
    say(`  ${paint(word, tone)}${paint(` · ${hm(w.localLoggedSeconds)} logged`, 'dim')}`);
  }

  // Needs you: chats stopped on a question.
  if (data.needsYou.waiting.length > 0) {
    say();
    say(heading('NEEDS YOU'));
    for (const q of data.needsYou.waiting) {
      say(`${paint('?', 'yellow')} ${inline(q.displayName)}`);
      if (q.question.trim()) sayWrapped(`"${q.question.trim()}"`, '  ');
      const min = minutesSince(q.waitingSince, now);
      say(`  ${paint(min === 0 ? 'asked just now' : `waiting for ${span(min)}`, 'dim')}`);
    }
  }

  // Today: free time, the next sprint event, what can be finished.
  say();
  say(heading('TODAY'));
  const next = data.ceremonies.next;
  if (next) {
    const min = Math.round((new Date(next.startsAt).getTime() - now.getTime()) / 60000);
    // Only today's: a Retro next week is not news on this screen.
    if (min > -60 && min < 12 * 60) say(`Next: ${paint(next.label, 'bold')} ${relUntil(min)}`);
  }
  const fits = data.fitsToday;
  if (fits && fits.fits.length > 0) {
    say(`About ${paint(hours(fits.freeHours), 'bold')} free today. You can finish:`);
    for (const f of fits.fits) {
      say(`  · ${inline(nameFit(f.id, f.title, width - 4 - ` · ${hours(f.remainingHours)} left`.length))}${paint(` · ${hours(f.remainingHours)} left`, 'dim')}`);
    }
  } else if (fits) {
    sayWrapped(fits.summary, '');
  }
  const cap = data.outlookCapacity;
  if (cap) {
    const daysLeft = cap.workingDaysRemaining;
    sayWrapped(
      `${daysLeft <= 0 ? 'Last working day' : `${daysLeft} working day${daysLeft === 1 ? '' : 's'} left`}` +
        ` — ${Math.round(cap.availableHoursRemaining)}h of desk time for ${Math.round(data.capacity.remainingHours)}h of work on your tasks.`,
      '',
      ['dim'],
    );
  }

  // Stories: the open ones, in the Daily order.
  const stories = data.userStories.filter(s => !/^(feature|epic)$/i.test(s.type));
  const open = stories.filter(s => storyDominantState(s) !== 'done').sort((a, b) => storySortRank(a) - storySortRank(b));
  const doneCount = stories.length - open.length;
  say();
  say(heading('YOUR STORIES'));
  if (stories.length === 0) say(paint('No stories in this sprint yet.', 'dim'));
  for (const s of open) {
    const d = storyDominantState(s);
    // Words line up in one column: "not started" is the longest usual one.
    const label = storyStateLabel(d, s.movedTo).padEnd(11);
    const left = s.remainingHours > 0 ? ` · ${hours(s.remainingHours)} left` : '';
    const room = width - label.length - 1 - left.length;
    say(`${paint(label, STORY_TONE[d])} ${inline(nameFit(s.id, s.title, room))}${paint(left, 'dim')}`);
  }
  if (doneCount > 0) say(paint(`+ ${doneCount} done`, 'dim'));

  return out;
}

/**
 * The dashboard answered with a copy older than one refresh round, and is
 * reading the board again right now: worth asking again in a few seconds.
 * A younger copy waits for the next round; asking on every "stale" answer
 * made the terminal apps fetch every 3 seconds forever.
 */
export function oldCopy(res: Response, roundMs = 15_000): boolean {
  return res.headers.get('X-Cache') === 'stale' && Number(res.headers.get('X-Cache-Age-Ms')) > roundMs;
}
