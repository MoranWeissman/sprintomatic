/** @jsxRuntime automatic */
/**
 * `sprintomatic control`: the interactive terminal app, for a window next to
 * your AI chats.
 *
 *   Home     where you are today: the task with the timer, your stories
 *   Chats    every chat, its screen, jump to it, send it a message
 *   Stories  pick a story, see its tasks, open it on the board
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
import { CALM, GREEN, bigText, robotRows, type Theme } from '../server/tui/theme';
import { clock, cut, hm, hours, liveItems, type WatchData } from '../server/watch-view';

const REFRESH_MS = 15_000;
const PREVIEW_MS = 4_000;
const port = Number(process.env.SPRINTOMATIC_PORT) || DASHBOARD_PORT;
const base = `http://localhost:${port}`;
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type Screen = 'home' | 'chats' | 'stories';
const SCREENS: Screen[] = ['home', 'chats', 'stories'];
const SCREEN_NAME: Record<Screen, string> = { home: 'Home', chats: 'Chats', stories: 'Stories' };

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

// ---- chats -----------------------------------------------------------------

type ChatKind = 'waiting' | 'working' | 'finished' | 'idle';
type Chat = ChatView & { kind: ChatKind };

/** Waiting on you first, then busy, then the rest. */
function chatList(c: ChatsBlock | null): Chat[] {
  if (!c) return [];
  const tag = (list: ChatView[] | undefined, kind: ChatKind) => (list ?? []).map(x => ({ ...x, kind }));
  return [...tag(c.waiting, 'waiting'), ...tag(c.working, 'working'), ...tag(c.finished, 'finished'), ...tag(c.idle, 'idle')];
}

const age = (min: number) => (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h`);

function chatChip(kind: ChatKind, theme: Theme): { text: string; fg: string; bg?: string } {
  switch (kind) {
    case 'waiting': return { text: ' ? needs you ', fg: theme.warn, bg: theme.bar };
    case 'working': return { text: ' ● working   ', ...theme.state.going };
    case 'finished': return { text: ' ✓ finished  ', ...theme.state.waiting };
    case 'idle': return { text: ' · idle      ', fg: theme.dim };
  }
}

// ---- stories ---------------------------------------------------------------

const STATE_KIND: Record<StoryState, keyof Theme['state']> = {
  going: 'going', blocked: 'blocked', waiting: 'waiting', empty: 'waiting', moved: 'waiting', done: 'done',
};

function storyList(data: WatchData): UserStoryGroup[] {
  return data.userStories
    .filter(s => !/^(feature|epic)$/i.test(s.type))
    .sort((a, b) => storySortRank(a) - storySortRank(b));
}

function taskChip(t: DashboardWorkItem, theme: Theme): { text: string; fg: string; bg?: string } {
  switch (classifyBoardState(t.state)) {
    case 'active': return { text: ' in work     ', ...theme.state.going };
    case 'blocked': return { text: ' stuck       ', ...theme.state.blocked };
    case 'done': return { text: ' done        ', fg: theme.state.done.fg };
    default: return { text: ' not started ', ...theme.state.waiting };
  }
}

function openInBrowser(url: string) {
  if (!/^https:\/\//.test(url)) return;
  execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {});
}

// ---- pieces ----------------------------------------------------------------

/** A rounded panel with its title set into the top line. */
function Panel({ title, width, color, titleColor, children }: {
  title: string; width: number; color: string; titleColor: string; children: ReactNode;
}) {
  const shown = cut(title, width - 6);
  const rest = Math.max(0, width - [...shown].length - 5);
  return (
    <Box flexDirection="column" width={width}>
      <Text><Text color={color}>╭─ </Text><Text color={titleColor} bold>{shown}</Text><Text color={color}> {'─'.repeat(rest)}╮</Text></Text>
      <Box borderStyle="round" borderTop={false} borderColor={color} flexDirection="column" paddingX={1} width={width}>
        {children}
      </Box>
    </Box>
  );
}

function Robot({ theme }: { theme: Theme }) {
  return (
    <Box flexDirection="column">
      {robotRows(theme).map((row, i) => (
        <Text key={i}>{row.map((c, j) => <Text key={j} color={c.fg} backgroundColor={c.bg}>{c.ch}</Text>)}</Text>
      ))}
    </Box>
  );
}

function sprintLine(data: WatchData, now: Date): string {
  if (!data.sprint) return 'No sprint right now';
  const days = workingDayCount(sprintDays({
    startDate: sprintDate(data.sprint.startDate), totalDays: data.sprint.totalDays, workingDays: data.sprint.workingDays,
  }, now));
  return `Sprint ${data.sprint.name} · day ${days.soFar} of ${days.total}`;
}

function chatsLine(chats: ChatsBlock | null): { text: string; waiting: number } | null {
  if (!chats) return null;
  const open = chatList(chats).length;
  const waiting = chats.waiting.length;
  return { text: `${open} chat${open === 1 ? '' : 's'} open${waiting ? ` · ${waiting} waiting for you` : ''}`, waiting };
}

/** The one-line header on Chats and Stories; Home has the robot instead. */
function SmallHeader({ data, chats, theme, now, width }: { data: WatchData; chats: ChatsBlock | null; theme: Theme; now: Date; width: number }) {
  const c = chatsLine(chats);
  const middle = `  ${sprintLine(data, now)} · ${clock(now)}`;
  const gap = Math.max(1, width - 'sprintomatic'.length - middle.length - (c?.text.length ?? 0));
  return (
    <Text>
      <Text color={theme.accent} bold>sprintomatic</Text>
      <Text color={theme.dim}>{middle}</Text>
      {c && <Text color={c.waiting ? theme.warn : theme.dim}>{' '.repeat(gap)}{c.text}</Text>}
    </Text>
  );
}

// ---- screens ---------------------------------------------------------------

function Home({ data, chats, theme, width, now }: { data: WatchData; chats: ChatsBlock | null; theme: Theme; width: number; now: Date }) {
  const c = chatsLine(chats);
  const live = liveItems(data)[0];
  const inner = width - 4;
  return (
    <Box flexDirection="column" width={width}>
      <Box>
        <Robot theme={theme} />
        <Box flexDirection="column" marginLeft={3} marginTop={1}>
          <Text color={theme.accent} bold>sprintomatic</Text>
          <Text color={theme.dim}>{sprintLine(data, now)}</Text>
          <Text> </Text>
          <Text color={theme.ink} bold>{WEEKDAY[now.getDay()]} · {clock(now)}</Text>
          {c && <Text color={c.waiting ? theme.warn : theme.dim}>{c.text}</Text>}
        </Box>
      </Box>

      <Panel title="Now" width={width} color={theme.line} titleColor={theme.accent}>
        {live ? <NowBody item={live} theme={theme} inner={inner} /> : <Text color={theme.dim}>No chat is working on a task right now.</Text>}
      </Panel>

      <Panel title="Your stories" width={width} color={theme.line} titleColor={theme.accent}>
        <StoryRows stories={storyList(data)} theme={theme} inner={inner} />
      </Panel>

      {data.needsYou.waiting.length > 0 && (
        <Panel title="Needs you" width={width} color={theme.warn} titleColor={theme.warn}>
          {data.needsYou.waiting.map(q => (
            <Box key={q.workItemId} flexDirection="column">
              <Text color={theme.ink} bold>{cut(q.displayName.replace(/\*\*/g, ''), inner)}</Text>
              {q.question.trim() && <Text color={theme.dim}>{cut(`"${q.question.trim()}"`, inner)}</Text>}
            </Box>
          ))}
        </Panel>
      )}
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
      <Text color={theme.ink} bold>{cut(item.title, inner)}</Text>
      {item.parent && <Text color={theme.dim}>{cut(`in ${item.parent.title}`, inner)}</Text>}
      <Text> </Text>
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

function StoryRows({ stories, theme, inner, picked }: { stories: UserStoryGroup[]; theme: Theme; inner: number; picked?: string }) {
  if (stories.length === 0) return <Text color={theme.dim}>No stories in this sprint yet.</Text>;
  const mark = picked !== undefined ? 2 : 0;
  return (
    <>
      {stories.map(s => {
        const d = storyDominantState(s);
        const tone = theme.state[STATE_KIND[d]];
        const total = s.counts.inProgress + s.counts.upNext + s.counts.blocked + s.counts.done;
        const tail = `${s.counts.done}/${total} tasks`;
        const squares = total <= 12 ? '■'.repeat(s.counts.done) + '□'.repeat(total - s.counts.done) : '';
        const room = Math.max(8, inner - mark - 14 - tail.length - squares.length - 3);
        const on = picked === s.id;
        return (
          <Box key={s.id}>
            {picked !== undefined && <Text color={theme.accent}>{on ? '› ' : '  '}</Text>}
            <Text color={tone.fg} backgroundColor={tone.bg}>{` ${storyStateLabel(d, s.movedTo).slice(0, 11).padEnd(11)} `}</Text>
            <Text color={d === 'done' ? theme.dim : theme.ink} bold={on}> {cut(s.title, room).padEnd(room)} </Text>
            {/* In the green look the pill's text is black; the squares take the pill's colour instead. */}
            <Text color={d === 'waiting' || d === 'done' ? theme.dim : tone.fg === theme.bg ? tone.bg : tone.fg}>{squares}</Text>
            <Text color={theme.dim}> {tail}</Text>
          </Box>
        );
      })}
    </>
  );
}

type Preview = { tty: string; lines: string[]; ready: Ready } | null;

function Chats({ chats, picked, preview, theme, width, rows }: {
  chats: Chat[]; picked: Chat | undefined; preview: Preview; theme: Theme; width: number; rows: number;
}) {
  const inner = width - 4;
  const what = Math.max(10, inner - 2 - 13 - 1 - 20 - 1 - 6);
  const count = Math.max(3, Math.min(14, rows - chats.length - 9));
  const okColor = theme.state.going.fg === theme.bg ? theme.ink : theme.state.going.fg;
  return (
    <>
      <Panel title="Chats" width={width} color={theme.line} titleColor={theme.accent}>
        {chats.length === 0 && <Text color={theme.dim}>No chats in your sprint folders right now.</Text>}
        {chats.map(c => {
          const chip = chatChip(c.kind, theme);
          const on = c.chatId === picked?.chatId;
          const text = c.kind === 'waiting' ? (c.why ?? 'waiting') : (c.task ?? c.story ?? 'no task picked');
          return (
            <Box key={c.chatId}>
              <Text color={theme.accent}>{on ? '› ' : '  '}</Text>
              <Text color={chip.fg} backgroundColor={chip.bg}>{chip.text}</Text>
              <Text color={on ? theme.ink : theme.dim} bold={on}> {cut(c.repo, 20).padEnd(20)}</Text>
              <Text color={c.kind === 'idle' ? theme.dim : theme.ink}> {cut(text, what).padEnd(what)}</Text>
              <Text color={theme.dim}>{age(c.minutes).padStart(5)}</Text>
            </Box>
          );
        })}
      </Panel>
      {picked && (
        <Panel title={`${picked.repo} · on its screen now`} width={width} color={theme.line} titleColor={theme.accent}>
          {!picked.tty && <Text color={theme.dim}>This chat has no terminal I can find, so I can't show or reach it.</Text>}
          {picked.tty && (!preview || preview.tty !== picked.tty) && <Text color={theme.dim}>Reading its screen…</Text>}
          {picked.tty && preview?.tty === picked.tty && (
            <>
              {preview.lines.slice(-count).map((l, i) => <Text key={i} color={theme.dim}>{cut(l, inner)}</Text>)}
              <Text> </Text>
              {preview.ready.ok
                ? <Text color={okColor}>✓ Ready for a message: press m</Text>
                : <Text color={theme.warn}>✗ Can't type here now: {preview.ready.why}</Text>}
            </>
          )}
        </Panel>
      )}
    </>
  );
}

function Stories({ stories, picked, theme, width }: { stories: UserStoryGroup[]; picked: UserStoryGroup | undefined; theme: Theme; width: number }) {
  const inner = width - 4;
  return (
    <>
      <Panel title="Stories" width={width} color={theme.line} titleColor={theme.accent}>
        <StoryRows stories={stories} theme={theme} inner={inner} picked={picked?.id ?? ''} />
      </Panel>
      {picked && (
        <Panel title={picked.title} width={width} color={theme.line} titleColor={theme.accent}>
          {picked.tasks.length === 0 && <Text color={theme.dim}>No tasks under this story yet.</Text>}
          {picked.tasks.map(t => {
            const chip = taskChip(t, theme);
            const spent = hm(t.localLoggedSeconds);
            const right = t.originalEstimate ? `${spent} of ${hours(t.originalEstimate)}` : `${spent} · no guess`;
            const room = Math.max(8, inner - 13 - 2 - right.length - (t.activeSession ? 2 : 0));
            return (
              <Box key={t.id}>
                <Text color={chip.fg} backgroundColor={chip.bg}>{chip.text}</Text>
                <Text color={classifyBoardState(t.state) === 'done' ? theme.dim : theme.ink}> {cut(t.title, room).padEnd(room)} </Text>
                {t.activeSession && <Text color={theme.accent}>● </Text>}
                <Text color={theme.dim}>{right}</Text>
              </Box>
            );
          })}
          <Text> </Text>
          <Text color={theme.dim}>
            {picked.remainingHours > 0
              ? `${hours(picked.remainingHours)} left of ${hours(picked.totalEstimateHours)} guessed`
              : `${hours(picked.totalEstimateHours)} guessed`}
            {'  ·  o opens it on the board'}
          </Text>
        </Panel>
      )}
    </>
  );
}

// ---- the app ---------------------------------------------------------------

type Flash = { text: string; good: boolean } | null;

function App() {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [loaded, setLoaded] = useState<Loaded>({ problem: 'Loading…' });
  const [theme, setTheme] = useState<Theme>(CALM);
  const [now, setNow] = useState(new Date());
  const [nonce, setNonce] = useState(0);
  const [screen, setScreen] = useState<Screen>('home');
  const [chatId, setChatId] = useState<string | null>(null);
  const [storyId, setStoryId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const [sending, setSending] = useState(false);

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
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), 6000);
    return () => clearTimeout(id);
  }, [flash]);

  const data = 'data' in loaded ? loaded.data : null;
  const chatsBlock = 'chats' in loaded ? loaded.chats : null;
  const chats = chatList(chatsBlock);
  const stories = data ? storyList(data) : [];
  const chat = chats.find(c => c.chatId === chatId) ?? chats[0];
  const story = stories.find(s => s.id === storyId) ?? stories[0];

  // The picked chat's screen, read again every few seconds while Chats is open.
  const tty = screen === 'chats' ? chat?.tty ?? null : null;
  useEffect(() => {
    if (!tty) return;
    let alive = true;
    const read = async () => {
      const text = await readChatScreen(tty);
      if (alive && text != null) setPreview({ tty, lines: chatPreview(text, 14), ready: readyForMessage(text) });
    };
    void read();
    const id = setInterval(() => void read(), PREVIEW_MS);
    return () => { alive = false; clearInterval(id); };
  }, [tty, nonce]);

  const move = (step: number) => {
    if (screen === 'chats' && chat) {
      const i = chats.indexOf(chat);
      setChatId(chats[(i + step + chats.length) % chats.length].chatId);
    }
    if (screen === 'stories' && story) {
      const i = stories.indexOf(story);
      setStoryId(stories[(i + step + stories.length) % stories.length].id);
    }
  };

  const send = async () => {
    if (!chat?.tty || draft == null) return;
    setSending(true);
    const result = await sendToChat(chat.tty, draft);
    setSending(false);
    if (result.ok) {
      setDraft(null);
      setFlash({ text: `Sent to ${chat.repo}.`, good: true });
      setTimeout(() => setNonce(n => n + 1), 1500);
    } else {
      setFlash({ text: `Not sent: ${result.why}`, good: false });
    }
  };

  useInput((input, key) => {
    if (draft != null) {
      if (sending) return;
      if (key.escape) setDraft(null);
      else if (key.return) void send();
      // On a Mac the Backspace key arrives as "delete".
      else if (key.backspace || key.delete) setDraft(d => [...(d ?? '')].slice(0, -1).join(''));
      else if (input && !key.ctrl && !key.meta && !key.tab) setDraft(d => (d ?? '') + input.replace(/[\r\n]+/g, ' '));
      return;
    }
    if (input === 'q') return exit();
    if (input === 't') return setTheme(t => (t.name === 'calm' ? GREEN : CALM));
    if (input === 'r') return setNonce(n => n + 1);
    if (key.tab) {
      const i = SCREENS.indexOf(screen);
      return setScreen(SCREENS[(i + (key.shift ? -1 : 1) + SCREENS.length) % SCREENS.length]);
    }
    if (input === '1' || input === '2' || input === '3') return setScreen(SCREENS[Number(input) - 1]);
    if (key.upArrow || input === 'k') return move(-1);
    if (key.downArrow || input === 'j') return move(1);
    if (screen === 'chats' && chat) {
      const noTty = () => setFlash({ text: 'That chat has no terminal I can find.', good: false });
      if (key.return) {
        if (!chat.tty) return noTty();
        void fetch(`${base}/api/chats/jump`, { method: 'POST', body: JSON.stringify({ tty: chat.tty }) }).catch(() => {});
        return;
      }
      if (input === 'm') {
        if (!chat.tty) return noTty();
        if (preview?.tty === chat.tty && !preview.ready.ok) {
          return setFlash({ text: `Can't type there now: ${preview.ready.why}`, good: false });
        }
        return setDraft('');
      }
    }
    if (screen === 'stories' && story && input === 'o') openInBrowser(story.url);
  });

  const width = Math.min(stdout.columns || 80, 80);
  const rows = stdout.rows || 30;
  const keys = draft != null
    ? (sending ? 'sending…' : '⏎ send  esc cancel')
    : screen === 'chats' ? '↑↓ pick  ⏎ jump  m message  t look  q quit'
    : screen === 'stories' ? '↑↓ pick  o open on board  t look  q quit'
    : 'r fetch now  t look  q quit';
  const tabs = SCREENS.map(s => ` ${SCREEN_NAME[s]} `).join('');

  return (
    <Box flexDirection="column">
      {!data && 'problem' in loaded && <Text color={theme.dim}>{loaded.problem}</Text>}
      {data && screen === 'home' && <Home data={data} chats={chatsBlock} theme={theme} width={width} now={now} />}
      {data && screen !== 'home' && <SmallHeader data={data} chats={chatsBlock} theme={theme} now={now} width={width} />}
      {data && screen === 'chats' && <Chats chats={chats} picked={chat} preview={preview} theme={theme} width={width} rows={rows} />}
      {data && screen === 'stories' && <Stories stories={stories} picked={story} theme={theme} width={width} />}
      {draft != null && chat && (
        <Panel title={`Message to ${chat.repo}`} width={width} color={theme.accent} titleColor={theme.accent}>
          <Text color={theme.ink}>{draft.length > width - 7 ? `…${draft.slice(-(width - 8))}` : draft}<Text color={theme.accent}>█</Text></Text>
        </Panel>
      )}
      {flash && <Text color={flash.good ? theme.accent : theme.warn}>{cut(flash.text, width)}</Text>}
      <Text backgroundColor={theme.bar}>
        {SCREENS.map(s => (
          <Text key={s} color={s === screen ? theme.accent : theme.dim} bold={s === screen}>{` ${SCREEN_NAME[s]} `}</Text>
        ))}
        <Text color={theme.dim}>{`│ ${draft != null ? '' : '⇥ '}${keys} `.padEnd(Math.max(0, width - tabs.length))}</Text>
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
