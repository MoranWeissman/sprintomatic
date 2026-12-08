/**
 * `sprintomatic watch`: the Daily view in a terminal, for a window next to
 * an AI chat. Read-only. It reads the running dashboard's data, the same
 * data the page shows, and starts the dashboard when it is not running.
 *
 *   q or Ctrl+C   quit
 *   r             fetch now
 *
 * `--once` prints the screen one time and exits. That is also what happens
 * when the output is not a terminal (a pipe or a file).
 *
 * What goes on the screen is in server/watch-view.ts.
 */
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DASHBOARD_PORT, ensureDashboardRunning } from '../server/dashboard-process';
import { renderWatch, wrapText, type WatchData } from '../server/watch-view';

// The same pace as the page: the read comes from the server's cache, so it's cheap.
const REFRESH_MS = 15_000;
const port = Number(process.env.SPRINTOMATIC_PORT) || DASHBOARD_PORT;
const url = `http://localhost:${port}/api/dashboard`;
const out = process.stdout;
const once = process.argv.includes('--once') || !out.isTTY;
const color = !once && !process.env.NO_COLOR;

type Shown =
  | { kind: 'data'; data: WatchData; at: Date }
  | { kind: 'problem'; lines: string[] };

let shown: Shown = { kind: 'problem', lines: ['Loading…'] };

async function load(): Promise<{ shown: Shown; stale: boolean }> {
  let res: Response;
  try {
    res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  } catch {
    // Down: start it, like a chat's greeting does. The next round finds it up.
    const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
    const started = await ensureDashboardRunning(repoRoot);
    return {
      shown: { kind: 'problem', lines: [started.note ?? `Waiting for the dashboard on http://localhost:${port}…`] },
      stale: false,
    };
  }
  const body = (await res.json()) as WatchData | { error: string; headline?: string; fix?: string; setupNeeded?: boolean };
  if ('error' in body) {
    const lines = body.setupNeeded
      ? ['sprintomatic is not set up yet. Run: npx sprintomatic setup']
      : [body.headline ?? 'The dashboard could not read the board.', body.error, ...(body.fix ? [body.fix] : [])];
    return { shown: { kind: 'problem', lines }, stale: false };
  }
  return { shown: { kind: 'data', data: body, at: new Date() }, stale: res.headers.get('X-Cache') === 'stale' };
}

function screen(): string[] {
  const width = Math.min(out.columns || 80, 100);
  const now = new Date();
  if (shown.kind === 'problem') {
    return ['sprintomatic', '', ...shown.lines.flatMap(l => wrapText(l, width))];
  }
  const lines = renderWatch(shown.data, now, { width, color });
  if (!once) {
    const at = shown.at;
    const stamp = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    const foot = `updated ${stamp} · r fetch now · q quit`;
    lines.push('', color ? `\x1b[2m${foot}\x1b[0m` : foot);
  }
  return lines;
}

function draw(): void {
  let lines = screen();
  const rows = out.rows || 40;
  if (lines.length > rows) {
    // Too tall for the window: keep the top, say what's cut.
    lines = [...lines.slice(0, rows - 1), color ? '\x1b[2m… more below. Make the window taller to see it.\x1b[0m' : '… more below.'];
  }
  // Home, each line over the old one, then clear the rest: no flicker.
  out.write(`\x1b[H${lines.map(l => `${l}\x1b[K`).join('\n')}\x1b[J`);
}

if (once) {
  shown = (await load()).shown;
  out.write(`${screen().join('\n')}\n`);
} else {
  // Its own screen, like `less`: quitting gives the terminal back as it was.
  out.write('\x1b[?1049h\x1b[?25l');
  const quit = () => {
    out.write('\x1b[?25h\x1b[?1049l');
    process.exit(0);
  };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
  out.on('resize', draw);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  const tick = async (after = REFRESH_MS) => {
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    try {
      const got = await load();
      shown = got.shown;
      draw();
      // The server is reading the board again in the background: pick the
      // new numbers up soon, not in 15 seconds.
      after = got.stale ? 3000 : after;
    } finally {
      busy = false;
      timer = setTimeout(() => void tick(), after);
    }
  };

  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', (key: Buffer) => {
      const k = key.toString();
      if (k === 'q' || k === 'Q' || k === '\x03') quit();
      if (k === 'r' || k === 'R') void tick();
    });
  }

  draw();
  // The clock on the top line moves every minute even when nothing else does.
  setInterval(draw, 30_000);
  await tick();
}
