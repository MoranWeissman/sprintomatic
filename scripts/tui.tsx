/** @jsxRuntime automatic */
/**
 * `sprintomatic control`: the interactive terminal app, for a window next to
 * your AI chats. It moves like k9s: a cursor bar on every list, Enter goes
 * in, Esc comes back, the path at the bottom says where you are.
 *
 *   home     the task with the timer, and what needs you right now
 *   chats    every chat → its live screen → m types it a message
 *   stories  every story → its tasks → one task
 *
 * It reads the running dashboard's data (and starts the dashboard when it
 * is down), the same numbers the page shows. Typing into a chat goes
 * through server/tui/chat-screen.ts, which refuses unless the chat shows
 * its normal, empty message box.
 */
import { execFile } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Box, Text, render, useApp, useInput, useStdout } from 'ink';
import { useEffect, useState, type ReactNode } from 'react';
import type { ChatView, ChatsBlock } from '../server/chat-state';
import type { DashboardWorkItem, UserStoryGroup } from '../server/dashboard';
import { DASHBOARD_PORT, ensureDashboardRunning } from '../server/dashboard-process';
import { sprintDate } from '../server/sprint-date';
import { sprintDays, workingDayCount } from '../server/sprint-days';
import { classifyBoardState } from '../server/states';
import { storyDominantState, storySortRank, storyStateLabel, type StoryState } from '../server/story-state';
import { chatPreview, readChatScreen, readyForMessage, sendToChat, type Ready } from '../server/tui/chat-screen';
import { ROOTS, cursorIndex, entry, matchCommand, matchesFilter, moveCursor, scrollStart, type Entry, type Root, type View } from '../server/tui/nav';
import { CALM, GREEN, bigText, robotRows, type Theme } from '../server/tui/theme';
import { clock, cut, hm, hours, liveItems, wrapText, type WatchData } from '../server/watch-view';

const REFRESH_MS = 15_000;
const PREVIEW_MS = 4_000;
const port = Number(process.env.SPRINTOMATIC_PORT) || DASHBOARD_PORT;
const base = `http://localhost:${port}`;
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const HEADER_ROWS = 6;

type Loaded = { data: WatchData; chats: ChatsBlock | null; stale: boolean } | { problem: string };

async function load(): Promise<Loaded> {
  try {
    const res = await fetch(`${base}/api/dashboard`, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    const body = (await res.json()) as WatchData | { error: string; headline?: string; fix?: string };
    if ('error' in body) return { problem: [body.headline, body.error, body.fix].filter(Boolean).join(' ') };
    const chats = await fetch(`${base}/api/chats?idle=1`, { cache: 'no-store' })
      .then(r => r.json() as Promise<ChatsBlock>)
      .catch(() => null);
    return { data: body, chats, stale: res.headers.get('X-Cache') === 'stale' };
  } catch {
    // Down: start it, like a chat's greeting does. The next round finds it up.
    const started = await ensureDashboardRunning(dirname(dirname(fileURLToPath(import.meta.url))));
    return { problem: started.note ?? `Waiting for the dashboard on ${base}…` };
  }
}

// ---- the data, as the app needs it ------------------------------------------

type ChatKind = 'waiting' | 'working' | 'finished' | 'idle';
type Chat = ChatView & { kind: ChatKind };

/** Waiting on you first, then busy, then the rest. */
function chatList(c: ChatsBlock | null): Chat[] {
  if (!c) return [];
  const tag = (list: ChatView[] | undefined, kind: ChatKind) => (list ?? []).map(x => ({ ...x, kind }));
  return [...tag(c.waiting, 'waiting'), ...tag(c.working, 'working'), ...tag(c.finished, 'finished'), ...tag(c.idle, 'idle')];
}

function storyList(data: WatchData): UserStoryGroup[] {
  return data.userStories
    .filter(s => !/^(feature|epic)$/i.test(s.type))
    .sort((a, b) => storySortRank(a) - storySortRank(b));
}

/** Every task the page knows about, by id. */
function taskMap(data: WatchData): Map<string, DashboardWorkItem> {
  const m = new Map<string, DashboardWorkItem>();
  for (const s of data.userStories) for (const t of s.tasks) m.set(t.id, t);
  const w = data.workItems;
  for (const t of [...w.inProgress, ...w.upNext, ...w.done, ...(data.liveOutsideSprint ?? [])]) if (!m.has(t.id)) m.set(t.id, t);
  return m;
}

const age = (min: number) => (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h`);

type Tone = { fg: string; bg?: string };

function chatChip(kind: ChatKind, theme: Theme): Tone & { text: string } {
  switch (kind) {
    case 'waiting': return { text: '? needs you', fg: theme.warn, bg: theme.bar };
    case 'working': return { text: '● working', ...theme.state.going };
    case 'finished': return { text: '✓ finished', ...theme.state.waiting };
    case 'idle': return { text: '· idle', fg: theme.dim };
  }
}

const STATE_KIND: Record<StoryState, keyof Theme['state']> = {
  going: 'going', blocked: 'blocked', waiting: 'waiting', empty: 'waiting', moved: 'waiting', done: 'done',
};

function taskChip(t: DashboardWorkItem, theme: Theme): Tone & { text: string } {
  switch (classifyBoardState(t.state)) {
    case 'active': return { text: 'in work', ...theme.state.going };
    case 'blocked': return { text: 'stuck', ...theme.state.blocked };
    case 'done': return { text: 'done', fg: theme.state.done.fg };
    default: return { text: 'not started', ...theme.state.waiting };
  }
}

function openInBrowser(url: string | undefined) {
  if (!url || !/^https:\/\//.test(url)) return false;
  execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {});
  return true;
}

function sprintLine(data: WatchData, now: Date): string {
  if (!data.sprint) return 'no sprint right now';
  const days = workingDayCount(sprintDays({
    startDate: sprintDate(data.sprint.startDate), totalDays: data.sprint.totalDays, workingDays: data.sprint.workingDays,
  }, now));
  return `${data.sprint.name} · day ${days.soFar} of ${days.total}`;
}

// ---- lists ------------------------------------------------------------------

/** One cell of a row. No width = it takes the room that is left. */
interface Cell extends Tone { text: string; width?: number; bold?: boolean; right?: boolean; pill?: boolean }
interface Row { id: string; cells: Cell[]; search: string }
interface Column { title: string; width?: number; right?: boolean }

function widthsFor(cols: Column[], inner: number): number[] {
  const fixed = cols.reduce((n, c) => n + (c.width ?? 0), 0) + cols.length - 1;
  return cols.map(c => c.width ?? Math.max(8, inner - fixed));
}

const fit = (s: string, w: number, right = false) => {
  const c = cut(s, w);
  return right ? c.padStart(w) : c.padEnd(w);
};

/** A box with its title in the middle of the top line, like k9s. */
function Frame({ title, width, height, theme, color, children }: {
  title: string; width: number; height?: number; theme: Theme; color?: string; children: ReactNode;
}) {
  const t = ` ${cut(title, width - 8)} `;
  const left = Math.max(1, Math.floor((width - 2 - [...t].length) / 2));
  const right = Math.max(1, width - 2 - [...t].length - left);
  const line = color ?? theme.line;
  return (
    <Box flexDirection="column" width={width} height={height}>
      <Text><Text color={line}>╭{'─'.repeat(left)}</Text><Text color={color ?? theme.accent} bold>{t}</Text><Text color={line}>{'─'.repeat(right)}╮</Text></Text>
      <Box borderStyle="round" borderTop={false} borderColor={line} flexDirection="column" paddingX={1}
        width={width} height={height == null ? undefined : height - 1} overflow="hidden">
        {children}
      </Box>
    </Box>
  );
}

function List({ title, columns, rows, total, index, filter, empty, theme, width, height }: {
  title: string; columns: Column[]; rows: Row[]; total: number; index: number; filter: string; empty: string;
  theme: Theme; width: number; height: number;
}) {
  const inner = width - 4;
  const widths = widthsFor(columns, inner);
  const visible = Math.max(1, height - 3);
  const start = scrollStart(index, rows.length, visible);
  const count = filter ? `${rows.length}/${total}` : String(total);
  return (
    <Frame title={`${title} (${count})`} width={width} height={height} theme={theme}>
      <Text wrap="truncate" color={theme.dim} bold>{columns.map((c, i) => fit(c.title, widths[i], c.right)).join(' ')}</Text>
      {rows.length === 0 && <Text color={theme.dim}>{filter ? 'Nothing matches the filter. Esc clears it.' : empty}</Text>}
      {rows.slice(start, start + visible).map((r, n) => {
        const on = start + n === index;
        const sel = on ? theme.sel : undefined;
        return (
          <Text key={r.id} wrap="truncate">
            {r.cells.map((c, i) => (
              <Text key={i}>
                {/* A state tag keeps its own colour on the cursor row; the rest takes the bar. */}
                <Text color={c.fg} backgroundColor={c.pill ? c.bg : sel ?? c.bg} bold={c.bold || (on && i === 1)}>
                  {c.pill ? ` ${fit(c.text, widths[i] - 2)} ` : fit(c.text, widths[i], c.right)}
                </Text>
                {i < r.cells.length - 1 && <Text backgroundColor={sel}> </Text>}
              </Text>
            ))}
          </Text>
        );
      })}
    </Frame>
  );
}

// ---- the parts around the lists ------------------------------------------------

function Robot({ theme }: { theme: Theme }) {
  return (
    <Box flexDirection="column">
      {robotRows(theme).map((row, i) => (
        <Text key={i}>{row.map((c, j) => <Text key={j} color={c.fg} backgroundColor={c.bg}>{c.ch}</Text>)}</Text>
      ))}
    </Box>
  );
}

type Hint = [string, string];

function Header({ data, chats, theme, width, now, hints }: {
  data: WatchData; chats: Chat[]; theme: Theme; width: number; now: Date; hints: Hint[];
}) {
  const live = liveItems(data)[0];
  const waiting = chats.filter(c => c.kind === 'waiting').length;
  const showRobot = width >= 66;
  const showHints = width >= 96;
  const leftW = Math.min(52, width - (showRobot ? 20 : 0) - (showHints ? 36 : 0));
  const go = theme.state.going.fg === theme.bg ? theme.ink : theme.state.going.fg;
  const timer: [string, string] = !live
    ? ['no timer on', theme.dim]
    : live.activeSession?.state === 'waiting'
      ? [`? ${hm(live.localLoggedSeconds)}  ${live.title}`, theme.warn]
      : [`● ${hm(live.localLoggedSeconds)}  ${live.title}`, go];
  const info: [string, string, string][] = [
    ['Sprint', sprintLine(data, now), theme.ink],
    ['Today', `${WEEKDAY[now.getDay()]} · ${clock(now)}`, theme.ink],
    ['Timer', timer[0], timer[1]],
    ['Chats', `${chats.length} open${waiting ? ` · ${waiting} waiting for you` : ''}`, waiting ? theme.warn : theme.ink],
  ];
  if (data.fitsToday) info.push(['Free', `about ${hours(data.fitsToday.freeHours)} free today`, theme.ink]);
  return (
    <Box height={HEADER_ROWS} width={width}>
      <Box flexDirection="column" width={leftW}>
        {info.map(([k, v, color]) => (
          <Text key={k} wrap="truncate"><Text color={theme.accent} bold>{`${k}:`.padEnd(8)}</Text><Text color={color}>{cut(v, leftW - 9)}</Text></Text>
        ))}
      </Box>
      {showHints && (
        <Box width={36}>
          {[0, 1].map(col => (
            <Box key={col} flexDirection="column" width={18}>
              {hints.slice(col * 5, col * 5 + 5).map(([k, v]) => (
                <Text key={k} wrap="truncate"><Text color={theme.accent} bold>{`<${k}>`}</Text><Text color={theme.dim}> {v}</Text></Text>
              ))}
            </Box>
          ))}
        </Box>
      )}
      <Box flexGrow={1} />
      {showRobot && <Robot theme={theme} />}
    </Box>
  );
}

function NowBody({ item, theme, inner }: { item: DashboardWorkItem; theme: Theme; inner: number }) {
  const stuck = classifyBoardState(item.state) === 'blocked';
  const guess = item.originalEstimate ?? 0;
  const pct = guess > 0 ? Math.min(100, Math.round((item.localLoggedSeconds / 3600 / guess) * 100)) : null;
  const fill = pct == null ? 0 : Math.round((pct / 100) * 30);
  const s = item.activeSession!;
  const chip = stuck ? theme.state.blocked : s.state === 'waiting' ? { fg: theme.warn, bg: theme.bar } : theme.state.going;
  const word = stuck ? ' stuck ' : s.state === 'waiting' ? ' ? waiting for you ' : s.state === 'stale' ? ' chat quiet 2h+ ' : ' ● timer on ';
  return (
    <>
      <Text color={theme.ink} bold wrap="truncate">{cut(item.title, inner)}</Text>
      <Text color={theme.dim} wrap="truncate">{item.parent ? cut(`in ${item.parent.title}`, inner) : ' '}</Text>
      <Box>
        <Box flexDirection="column">{bigText(hm(item.localLoggedSeconds)).map((r, i) => <Text key={i} color={theme.accent}>{r}</Text>)}</Box>
        <Box flexDirection="column" marginLeft={4}>
          <Text><Text color={theme.accent}>{'━'.repeat(fill)}</Text><Text color={theme.line}>{'━'.repeat(30 - fill)}</Text></Text>
          <Text color={theme.dim}>{pct == null ? 'no guess on this task yet' : `${pct}% of the ${hours(guess)} guess`}</Text>
          <Text color={chip.fg} backgroundColor={chip.bg}>{word}</Text>
        </Box>
      </Box>
    </>
  );
}

const KEYS: Hint[] = [
  ['↑ ↓  k j', 'move the cursor'],
  ['PgUp PgDn', 'a page at a time'],
  ['g  G', 'to the top, to the bottom'],
  ['⏎  →', 'go in'],
  ['esc  ←', 'come back (or clear the filter)'],
  ['/', 'filter the list'],
  [':', 'go to a screen: :home :chats :stories :q'],
  ['1 2 3  ⇥', 'home, chats, stories'],
  ['m', 'type a message to the chat'],
  ['o', 'open it on the board'],
  ['r', 'fetch fresh numbers now'],
  ['t', 'switch the look'],
  ['q', 'quit'],
];

// ---- the app --------------------------------------------------------------------

type Mode =
  | { kind: 'filter' }
  | { kind: 'command'; text: string }
  | { kind: 'message'; chatId: string; text: string; sending: boolean }
  | null;

type Preview = { tty: string; lines: string[]; ready: Ready } | null;
type Flash = { text: string; good: boolean } | null;

/** What a list screen shows: its rows after the filter, and where the cursor is. */
interface ListScreen { title: string; columns: Column[]; rows: Row[]; total: number; index: number; empty: string }

function crumb(v: View, data: WatchData, chats: Chat[], tasks: Map<string, DashboardWorkItem>): string {
  switch (v.kind) {
    case 'tasks': return cut(data.userStories.find(s => s.id === v.storyId)?.title ?? 'story', 28);
    case 'task': return cut(tasks.get(v.taskId)?.title ?? 'task', 28);
    case 'chat': return chats.find(c => c.chatId === v.chatId)?.repo ?? 'chat';
    case 'help': return 'keys';
    default: return v.kind;
  }
}

function App() {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [size, setSize] = useState({ w: stdout.columns || 100, h: stdout.rows || 30 });
  const [loaded, setLoaded] = useState<Loaded>({ problem: 'Loading…' });
  const [theme, setTheme] = useState<Theme>(CALM);
  const [now, setNow] = useState(new Date());
  const [nonce, setNonce] = useState(0);
  const [stack, setStack] = useState<Entry[]>([entry({ kind: 'home' })]);
  const [mode, setMode] = useState<Mode>(null);
  const [preview, setPreview] = useState<Preview>(null);
  const [flash, setFlash] = useState<Flash>(null);

  useEffect(() => {
    let alive = true;
    let id: NodeJS.Timeout | undefined;
    void load().then(l => {
      if (!alive) return;
      // Keep the last good numbers on screen when one fetch fails.
      setLoaded(prev => ('problem' in l && 'data' in prev ? prev : l));
      // A stale answer means the server is fetching fresh numbers right now.
      id = setTimeout(() => setNonce(n => n + 1), 'stale' in l && l.stale ? 3000 : REFRESH_MS);
    });
    return () => { alive = false; clearTimeout(id); };
  }, [nonce]);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const onResize = () => setSize({ w: stdout.columns, h: stdout.rows });
    stdout.on('resize', onResize);
    return () => { stdout.off('resize', onResize); };
  }, [stdout]);
  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), 6000);
    return () => clearTimeout(id);
  }, [flash]);

  const data = 'data' in loaded ? loaded.data : null;
  const chats = chatList('chats' in loaded ? loaded.chats : null);
  const tasks = data ? taskMap(data) : new Map<string, DashboardWorkItem>();
  const top = stack[stack.length - 1];
  const view = top.view;
  const chatOf = (id: string) => chats.find(c => c.chatId === id);
  const chatForTask = (id: string) => chats.find(c => c.taskId === id);

  // The open chat's screen, read again every few seconds.
  const tty = view.kind === 'chat' ? chatOf(view.chatId)?.tty ?? null : null;
  useEffect(() => {
    if (!tty) return;
    let alive = true;
    const read = async () => {
      const text = await readChatScreen(tty);
      if (alive && text != null) setPreview({ tty, lines: chatPreview(text, 200), ready: readyForMessage(text) });
    };
    void read();
    const id = setInterval(() => void read(), PREVIEW_MS);
    return () => { alive = false; clearInterval(id); };
  }, [tty, nonce]);

  const width = Math.max(60, size.w);
  const bodyH = Math.max(8, size.h - HEADER_ROWS - 1 - (mode?.kind === 'message' ? 3 : 0) - 1);
  const homeNow = data ? liveItems(data)[0] : undefined;
  const go = theme.state.going.fg === theme.bg ? theme.ink : theme.state.going.fg;

  // ---- the rows of the list screens ----
  const listFor = (v: View): (Omit<ListScreen, 'rows' | 'index' | 'total'> & { all: Row[] }) | null => {
    if (!data) return null;
    if (v.kind === 'home') {
      const live = liveItems(data).map((t): Row => {
        const chip = classifyBoardState(t.state) === 'blocked' ? { text: 'stuck', ...theme.state.blocked } : { text: '● timer on', ...theme.state.going };
        return {
          id: `task:${t.id}`, search: `${t.title} ${t.parent?.title ?? ''}`,
          cells: [{ ...chip, width: 13, pill: true }, { text: t.title, fg: theme.ink }, { text: t.parent?.title ?? '', width: 24, fg: theme.dim },
            { text: hm(t.localLoggedSeconds), width: 8, fg: theme.ink, right: true }],
        };
      });
      const asks = chats.filter(c => c.kind === 'waiting').map((c): Row => ({
        id: `chat:${c.chatId}`, search: `${c.repo} ${c.why ?? ''}`,
        cells: [{ ...chatChip('waiting', theme), width: 13, pill: true }, { text: c.why ?? 'waiting for you', fg: theme.ink },
          { text: c.repo, width: 24, fg: theme.dim }, { text: age(c.minutes), width: 8, fg: theme.dim, right: true }],
      }));
      return {
        title: 'right now', all: [...asks, ...live],
        columns: [{ title: 'WHAT', width: 13 }, { title: 'NAME' }, { title: 'WHERE', width: 24 }, { title: 'TIME', width: 8, right: true }],
        empty: 'Nothing needs you right now. 2 shows your chats, 3 your stories.',
      };
    }
    if (v.kind === 'stories') {
      return {
        title: 'stories', empty: 'No stories in this sprint yet.',
        columns: [{ title: 'STATE', width: 13 }, { title: 'STORY' }, { title: 'TASKS', width: 13 }, { title: 'DONE', width: 6 }, { title: 'LEFT', width: 8, right: true }],
        all: storyList(data).map((s): Row => {
          const d = storyDominantState(s);
          const tone = theme.state[STATE_KIND[d]];
          const total = s.counts.inProgress + s.counts.upNext + s.counts.blocked + s.counts.done;
          // In the green look a tag's text is black; the squares take the tag's colour instead.
          const squareTone = d === 'going' || d === 'blocked' ? (tone.fg === theme.bg ? tone.bg : tone.fg) : theme.dim;
          return {
            id: s.id, search: `${s.title} ${storyStateLabel(d, s.movedTo)}`,
            cells: [
              { text: storyStateLabel(d, s.movedTo), width: 13, pill: true, ...tone },
              { text: s.title, fg: d === 'done' ? theme.dim : theme.ink },
              { text: total <= 13 ? '■'.repeat(s.counts.done) + '□'.repeat(total - s.counts.done) : '', width: 13, fg: squareTone },
              { text: `${s.counts.done}/${total}`, width: 6, fg: theme.dim },
              { text: hours(s.remainingHours), width: 8, fg: theme.dim, right: true },
            ],
          };
        }),
      };
    }
    if (v.kind === 'tasks') {
      const story = data.userStories.find(s => s.id === v.storyId);
      return {
        title: `tasks · ${story?.title ?? 'this story is not in the sprint any more'}`, empty: 'No tasks under this story yet.',
        columns: [{ title: 'STATE', width: 13 }, { title: 'TASK' }, { title: 'SPENT', width: 8, right: true }, { title: 'GUESS', width: 6, right: true }, { title: 'TIMER', width: 6 }],
        all: (story?.tasks ?? []).map((t): Row => ({
          id: t.id, search: `${t.title} ${taskChip(t, theme).text}`,
          cells: [
            { ...taskChip(t, theme), width: 13, pill: true },
            { text: t.title, fg: classifyBoardState(t.state) === 'done' ? theme.dim : theme.ink },
            { text: hm(t.localLoggedSeconds), width: 8, fg: theme.ink, right: true },
            { text: t.originalEstimate ? hours(t.originalEstimate) : 'none', width: 6, fg: theme.dim, right: true },
            { text: t.activeSession ? '● on' : '', width: 6, fg: go, bold: true },
          ],
        })),
      };
    }
    if (v.kind === 'chats') {
      return {
        title: 'chats', empty: 'No chats in your sprint folders right now.',
        columns: [{ title: 'STATE', width: 13 }, { title: 'FOLDER', width: 22 }, { title: 'DOING' }, { title: 'AGE', width: 5, right: true }],
        all: chats.map((c): Row => {
          const doing = c.kind === 'waiting' ? (c.why ?? 'waiting for you') : (c.task ?? c.story ?? 'no task picked');
          return {
            id: c.chatId, search: `${c.repo} ${doing}`,
            cells: [{ ...chatChip(c.kind, theme), width: 13, pill: true }, { text: c.repo, width: 22, fg: theme.ink },
              { text: doing, fg: c.kind === 'idle' ? theme.dim : theme.ink }, { text: age(c.minutes), width: 5, fg: theme.dim, right: true }],
          };
        }),
      };
    }
    return null;
  };

  const listOf = (e: Entry): ListScreen | null => {
    const l = listFor(e.view);
    if (!l) return null;
    const rows = e.filter ? l.all.filter(r => matchesFilter(r.search, e.filter)) : l.all;
    return { ...l, rows, total: l.all.length, index: cursorIndex(rows.map(r => r.id), e.pick) };
  };
  const list = listOf(top);
  const listH = view.kind === 'home' && homeNow ? bodyH - 8 : bodyH;
  const picked = list?.rows[list.index];

  // ---- moving around ----
  const setTop = (patch: Partial<Entry>) => setStack(s => [...s.slice(0, -1), { ...s[s.length - 1], ...patch }]);
  const push = (v: View) => setStack(s => [...s, entry(v)]);
  const root = (r: Root) => { setStack([entry({ kind: r })]); setMode(null); };
  const back = () => {
    if (top.filter) return setTop({ filter: '' });
    if (stack.length > 1) setStack(s => s.slice(0, -1));
  };
  const move = (step: number) => {
    if (list) setTop({ pick: moveCursor(list.rows.map(r => r.id), picked?.id ?? null, step) });
  };
  const sorry = (text: string) => setFlash({ text, good: false });

  /** The chat the m key is about on this screen, if any. */
  const chatHere = (): Chat | undefined => {
    if (view.kind === 'chat') return chatOf(view.chatId);
    if (view.kind === 'task') return chatForTask(view.taskId);
    if (view.kind === 'chats' && picked) return chatOf(picked.id);
    if (view.kind === 'home' && picked?.id.startsWith('chat:')) return chatOf(picked.id.slice(5));
    return undefined;
  };

  const goIn = () => {
    if (view.kind === 'home' && picked) {
      const id = picked.id.slice(5);
      return push(picked.id.startsWith('chat:') ? { kind: 'chat', chatId: id } : { kind: 'task', taskId: id });
    }
    if (view.kind === 'stories' && picked) return push({ kind: 'tasks', storyId: picked.id });
    if (view.kind === 'tasks' && picked) return push({ kind: 'task', taskId: picked.id });
    if (view.kind === 'chats' && picked) return push({ kind: 'chat', chatId: picked.id });
    if (view.kind === 'task') {
      const c = chatForTask(view.taskId);
      return c ? push({ kind: 'chat', chatId: c.chatId }) : sorry('No open chat is on this task.');
    }
    if (view.kind === 'chat') {
      const c = chatOf(view.chatId);
      if (!c?.tty) return sorry('That chat has no terminal I can find.');
      void fetch(`${base}/api/chats/jump`, { method: 'POST', body: JSON.stringify({ tty: c.tty }) }).catch(() => {});
    }
  };

  const openHere = () => {
    let url: string | undefined;
    if (view.kind === 'stories' && picked) url = data?.userStories.find(s => s.id === picked.id)?.url;
    if (view.kind === 'tasks' && picked) url = tasks.get(picked.id)?.url;
    if (view.kind === 'task') url = tasks.get(view.taskId)?.url;
    if (view.kind === 'home' && picked?.id.startsWith('task:')) url = tasks.get(picked.id.slice(5))?.url;
    if (!openInBrowser(url)) sorry('Nothing here to open on the board.');
  };

  const send = async (chatId: string, text: string) => {
    const c = chatOf(chatId);
    if (!c?.tty) return sorry('That chat has no terminal I can find.');
    setMode({ kind: 'message', chatId, text, sending: true });
    const result = await sendToChat(c.tty, text);
    if (result.ok) {
      setMode(null);
      setFlash({ text: `Sent to ${c.repo}.`, good: true });
      setTimeout(() => setNonce(n => n + 1), 1500);
    } else {
      setMode({ kind: 'message', chatId, text, sending: false });
      sorry(`Not sent: ${result.why}`);
    }
  };

  /** Typing into a one-line box: letters and Backspace, nothing else. */
  const edit = (text: string, input: string, key: { backspace: boolean; delete: boolean; ctrl: boolean; meta: boolean; tab: boolean }) => {
    // On a Mac the Backspace key arrives as "delete".
    if (key.backspace || key.delete) return [...text].slice(0, -1).join('');
    if (input && !key.ctrl && !key.meta && !key.tab) return text + input.replace(/[\r\n]+/g, ' ');
    return text;
  };

  useInput((input, key) => {
    if (mode?.kind === 'message') {
      if (mode.sending) return;
      if (key.escape) return setMode(null);
      if (key.return) return void send(mode.chatId, mode.text);
      return setMode({ ...mode, text: edit(mode.text, input, key) });
    }
    if (mode?.kind === 'filter') {
      if (key.escape) { setTop({ filter: '' }); return setMode(null); }
      if (key.return) return setMode(null);
      if (key.upArrow || key.downArrow) { setMode(null); return move(key.upArrow ? -1 : 1); }
      return setTop({ filter: edit(top.filter, input, key), pick: null });
    }
    if (mode?.kind === 'command') {
      if (key.escape) return setMode(null);
      if (key.return) {
        const hit = matchCommand(mode.text);
        setMode(null);
        if (hit === 'quit') return exit();
        if (hit === 'help') return push({ kind: 'help' });
        if (hit) return root(hit);
        return sorry(`No screen called "${mode.text}". Try :home, :chats or :stories.`);
      }
      return setMode({ kind: 'command', text: edit(mode.text, input, key) });
    }

    if (input === 'q') return exit();
    if (input === 't') return setTheme(t => (t.name === 'calm' ? GREEN : CALM));
    if (input === 'r') return setNonce(n => n + 1);
    if (input === '?') return view.kind === 'help' ? back() : push({ kind: 'help' });
    if (input === ':') return setMode({ kind: 'command', text: '' });
    if (input === '/' && list) return setMode({ kind: 'filter' });
    if (input === '1' || input === '2' || input === '3') return root(ROOTS[Number(input) - 1]);
    if (key.tab) {
      const i = Math.max(0, ROOTS.indexOf(stack[0].view.kind as Root));
      return root(ROOTS[(i + (key.shift ? -1 : 1) + ROOTS.length) % ROOTS.length]);
    }
    if (key.escape || key.leftArrow) return back();
    if (key.return || key.rightArrow) return goIn();
    const page = Math.max(1, listH - 4);
    if (key.upArrow || input === 'k') return move(-1);
    if (key.downArrow || input === 'j') return move(1);
    if (key.pageUp) return move(-page);
    if (key.pageDown) return move(page);
    if (input === 'g') return move(-Infinity);
    if (input === 'G') return move(Infinity);
    if (input === 'o') return openHere();
    if (input === 'm') {
      const c = chatHere();
      if (!c) return sorry('Pick a chat first: 2 shows your chats.');
      if (!c.tty) return sorry('That chat has no terminal I can find.');
      if (preview?.tty === c.tty && !preview.ready.ok) return sorry(`Can't type there now: ${preview.ready.why}`);
      return setMode({ kind: 'message', chatId: c.chatId, text: '', sending: false });
    }
  });

  // ---- drawing ----
  if (!data) {
    return <Text color={theme.dim}>{'problem' in loaded ? loaded.problem : 'Loading…'}</Text>;
  }

  const roots: Hint[] = [['1', 'home'], ['2', 'chats'], ['3', 'stories'], [':', 'go to'], ['q', 'quit']];
  const hints: Hint[] = view.kind === 'chat'
    ? [['m', 'message'], ['⏎', 'jump to it'], ['esc', 'back'], ['t', 'look'], ['?', 'all keys'], ...roots]
    : view.kind === 'task'
      ? [['⏎', 'its chat'], ['o', 'on the board'], ['esc', 'back'], ['t', 'look'], ['?', 'all keys'], ...roots]
      : [['⏎', 'open'], ['esc', 'back'], ['/', 'filter'], view.kind === 'chats' ? ['m', 'message'] : ['o', 'on the board'], ['?', 'all keys'], ...roots];

  const inner = width - 4;
  let body: ReactNode = null;
  if (view.kind === 'home' && list) {
    body = (
      <>
        {homeNow && <Frame title="now" width={width} height={8} theme={theme}><NowBody item={homeNow} theme={theme} inner={inner} /></Frame>}
        <List {...list} filter={top.filter} theme={theme} width={width} height={listH} />
      </>
    );
  } else if (list) {
    body = <List {...list} filter={top.filter} theme={theme} width={width} height={bodyH} />;
  } else if (view.kind === 'task') {
    const t = tasks.get(view.taskId);
    const chat = chatForTask(view.taskId);
    const chip = t ? taskChip(t, theme) : null;
    const field = (k: string, v: ReactNode) => (
      <Text key={k} wrap="truncate"><Text color={theme.accent} bold>{k.padEnd(10)}</Text>{v}</Text>
    );
    const notes = (t?.recentActivity ?? []).slice(0, 5);
    const about = t?.descriptionPreview ? wrapText(t.descriptionPreview, inner).slice(0, Math.max(1, bodyH - 16 - notes.length)) : [];
    body = (
      <Frame title={t ? `task · ${t.title}` : 'task'} width={width} height={bodyH} theme={theme}>
        {!t && <Text color={theme.dim}>This task is not in the sprint any more. Esc goes back.</Text>}
        {t && chip && (
          <>
            {field('State', <Text color={chip.fg} backgroundColor={chip.bg}>{` ${chip.text} `}</Text>)}
            {field('Story', <Text color={theme.ink}>{t.parent?.title ?? 'none'}</Text>)}
            {field('Spent', <Text color={theme.ink}>{hm(t.localLoggedSeconds)}</Text>)}
            {field('Guess', <Text color={theme.ink}>{t.originalEstimate
              ? `${hours(t.originalEstimate)}${t.remainingWork != null ? ` · ${hours(t.remainingWork)} left on the board` : ''}`
              : 'no guess yet'}</Text>)}
            {field('Timer', t.activeSession ? <Text color={go}>● on</Text> : <Text color={theme.dim}>off</Text>)}
            {field('Chat', chat
              ? <Text color={theme.ink}>{chat.repo} <Text color={theme.dim}>· ⏎ opens it</Text></Text>
              : <Text color={theme.dim}>no open chat on it</Text>)}
            {about.length > 0 && <><Text> </Text><Text color={theme.accent} bold>What it is</Text>{about.map((l, i) => <Text key={i} color={theme.dim}>{l}</Text>)}</>}
            {notes.length > 0 && (
              <>
                <Text> </Text>
                <Text color={theme.accent} bold>Latest notes</Text>
                {notes.map(n => (
                  <Text key={n.id} wrap="truncate" color={theme.dim}>
                    {clock(new Date(n.createdAt))}  <Text color={theme.ink}>{n.type.padEnd(9)}</Text>{cut(n.text.replace(/\s+/g, ' '), Math.max(8, inner - 17))}
                  </Text>
                ))}
              </>
            )}
          </>
        )}
      </Frame>
    );
  } else if (view.kind === 'chat') {
    const c = chatOf(view.chatId);
    const shown = c?.tty && preview?.tty === c.tty ? preview : null;
    body = (
      <Frame title={c ? `${c.repo} · on its screen now` : 'chat'} width={width} height={bodyH} theme={theme}>
        {!c && <Text color={theme.dim}>This chat closed. Esc goes back.</Text>}
        {c && !c.tty && <Text color={theme.dim}>This chat has no terminal I can find, so I can't show or reach it.</Text>}
        {c?.tty && !shown && <Text color={theme.dim}>Reading its screen…</Text>}
        {shown && (
          <>
            {shown.lines.slice(-(bodyH - 4)).map((l, i) => <Text key={i} wrap="truncate" color={theme.dim}>{l}</Text>)}
            <Box flexGrow={1} />
            {shown.ready.ok
              ? <Text color={go}>✓ Ready for a message: press m</Text>
              : <Text color={theme.warn} wrap="truncate">✗ Can't type here now: {shown.ready.why}</Text>}
          </>
        )}
      </Frame>
    );
  } else if (view.kind === 'help') {
    body = (
      <Frame title="all keys" width={width} height={bodyH} theme={theme}>
        {KEYS.map(([k, v]) => <Text key={k}><Text color={theme.accent} bold>{k.padEnd(12)}</Text><Text color={theme.ink}>{v}</Text></Text>)}
      </Frame>
    );
  }

  const target = mode?.kind === 'message' ? chatOf(mode.chatId) : undefined;
  return (
    <Box flexDirection="column" width={width}>
      <Header data={data} chats={chats} theme={theme} width={width} now={now} hints={hints} />
      {body}
      {mode?.kind === 'message' && (
        <Frame title={`message to ${target?.repo ?? 'chat'}`} width={width} theme={theme} color={theme.accent}>
          <Text color={theme.ink} wrap="truncate">
            {mode.text.length > inner - 2 ? `…${mode.text.slice(-(inner - 3))}` : mode.text}
            <Text color={theme.accent}>{mode.sending ? ' sending…' : '█'}</Text>
          </Text>
        </Frame>
      )}
      <Text wrap="truncate">
        {stack.map((e, i) => {
          const last = i === stack.length - 1;
          return (
            <Text key={i}>
              <Text color={last ? theme.bg : theme.ink} backgroundColor={last ? theme.accent : theme.bar} bold>{` <${crumb(e.view, data, chats, tasks)}> `}</Text>
              <Text> </Text>
            </Text>
          );
        })}
        {mode?.kind === 'filter' && <Text color={theme.accent}>/{top.filter}█</Text>}
        {mode?.kind !== 'filter' && top.filter && <Text color={theme.dim}>/{top.filter}</Text>}
        {mode?.kind === 'command' && <Text color={theme.accent}>:{mode.text}█</Text>}
        {flash && <Text color={flash.good ? theme.accent : theme.warn}>  {flash.text}</Text>}
        {!flash && !mode && width < 96 && <Text color={theme.dim}>  ? all keys</Text>}
      </Text>
    </Box>
  );
}

if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error('sprintomatic control needs a real terminal window. For plain text, run: npx sprintomatic watch --once');
  process.exit(1);
}

// Its own screen, like vim: quitting gives the terminal back as it was.
process.stdout.write('\x1b[?1049h\x1b[H');
const app = render(<App />);
await app.waitUntilExit();
process.stdout.write('\x1b[?1049l');
