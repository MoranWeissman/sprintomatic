/**
 * Every Claude chat open in iTerm2, and what each one is about, for the
 * terminal app. Mac only, and read only.
 *
 * It reads three things:
 *   - iTerm2's list of windows: each terminal (tty) and its tab name
 *   - Claude Code's file for each running chat, ~/.claude/sessions/<pid>.json,
 *     which says the chat's id and its folder
 *   - the end of the chat's history file, ~/.claude/projects/<folder>/<id>.jsonl,
 *     for its title, the user's last message and its last answer
 *
 * The last two are Claude Code's own files, not a promise it made. So every
 * field is optional, and a change on its side means less to show, never a crash.
 */
import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import type { ChatView, ChatsBlock } from '../chat-state';

export interface ChatAbout {
  /** The name the user gave the chat (/rename), if any. */
  name: string | null;
  /** The title Claude Code wrote for the chat. */
  title: string | null;
  /** The last message the user typed. */
  lastAsk: string | null;
  /** The text of the chat's last answer. */
  lastReply: string | null;
  /** When the history file last got a line. */
  at: string | null;
}

export interface OpenChat {
  tty: string;
  pid: number;
  /** Claude Code's id for the chat; the same id the hooks write. */
  sessionId: string | null;
  cwd: string | null;
  /** The iTerm tab's name, e.g. "my-chat (claude)". */
  tabName: string | null;
}

export type ChatKind = 'waiting' | 'working' | 'finished' | 'idle';
export type Chat = ChatView & {
  kind: ChatKind;
  cwd: string | null;
  tabName: string | null;
  about: ChatAbout | null;
};

const clean = (s: string, max: number) => {
  const t = s.replace(/<[^>]{1,80}>/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/**
 * Read the end of a chat's history file, newest line first. `whole` says the
 * text is the full file; otherwise the first line may be cut and is skipped. Pure.
 */
export function parseHistoryTail(text: string, whole = false): ChatAbout {
  const out: ChatAbout = { name: null, title: null, lastAsk: null, lastReply: null, at: null };
  const lines = text.split('\n');
  if (!whole) lines.shift();
  const has = (l: string, type: string) => l.includes(`"type":"${type}"`);
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (!out.at) out.at = /"timestamp":"([^"]+)"/.exec(l)?.[1] ?? null;
    // Only parse the kinds of line we want: some lines are very long.
    const kind = ['custom-title', 'ai-title', 'last-prompt', 'assistant', 'user'].find(k => has(l, k));
    if (!kind) continue;
    let o: Record<string, unknown>;
    try { o = JSON.parse(l) as Record<string, unknown>; } catch { continue; }
    if (o.isSidechain === true) continue;
    if (o.type === 'custom-title' && !out.name && typeof o.customTitle === 'string') out.name = clean(o.customTitle, 80) || null;
    if (o.type === 'ai-title' && !out.title && typeof o.aiTitle === 'string') out.title = clean(o.aiTitle, 120) || null;
    if (o.type === 'last-prompt' && !out.lastAsk && typeof o.lastPrompt === 'string') out.lastAsk = clean(o.lastPrompt, 400) || null;
    const msg = o.message as { content?: unknown } | undefined;
    if (o.type === 'user' && !out.lastAsk && !o.isMeta && !o.isCompactSummary && typeof msg?.content === 'string'
      && !msg.content.trimStart().startsWith('<')) {
      out.lastAsk = clean(msg.content, 400) || null;
    }
    if (o.type === 'assistant' && !out.lastReply && Array.isArray(msg?.content)) {
      const words = (msg.content as { type?: string; text?: string }[])
        .filter(c => c.type === 'text' && typeof c.text === 'string').map(c => c.text).join(' ');
      if (words.trim()) out.lastReply = clean(words, 600);
    }
    if (out.name && out.title && out.lastAsk && out.lastReply) break;
  }
  return out;
}

/** iTerm2's answer: one "tty<TAB>name" line per session. Pure. */
export function parseTabList(out: string): { tty: string; name: string }[] {
  return out.split('\n').map(l => l.split('\t')).filter(p => p.length >= 2 && /^\/dev\/ttys\d+$/.test(p[0]))
    .map(([tty, ...name]) => ({ tty: tty.slice(5), name: name.join('\t').trim() }));
}

/**
 * The Claude process on each of these terminals, from `ps -A -o pid=,tty=,comm=`.
 * Claude's helpers rename themselves ("claude bg-spare") and don't count. Pure.
 */
export function claudeOnTty(ps: string, ttys: Set<string>): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of ps.split('\n')) {
    const m = /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line);
    if (!m || !ttys.has(m[2]) || out.has(m[2])) continue;
    if (/(^|\/)claude$/.test(m[3]) || /\/claude\/versions\/[\w.-]+$/.test(m[3])) out.set(m[2], Number(m[1]));
  }
  return out;
}

/** Claude Code's folder name for a chat folder: every other sign becomes "-". Pure. */
export const historyFolder = (cwd: string) => cwd.replace(/[^A-Za-z0-9]/g, '-');

function run(cmd: string, args: string[]): Promise<string | null> {
  return new Promise(done => {
    execFile(cmd, args, { timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (err, out) => done(err ? null : out));
  });
}

// Asking a closed iTerm2 anything would start it, so check first.
const TAB_LIST = `
  if application "iTerm2" is not running then return ""
  set nl to character id 10
  set tb to character id 9
  set out to ""
  tell application "iTerm2"
    repeat with w in windows
      repeat with t in tabs of w
        repeat with s in sessions of t
          set out to out & (tty of s) & tb & (name of s) & nl
        end repeat
      end repeat
    end repeat
  end tell
  return out`;

/** Every Claude chat open in an iTerm2 window. Empty when that can't be told. */
export async function openChats(): Promise<OpenChat[]> {
  if (process.platform !== 'darwin') return [];
  const tabs = await run('osascript', ['-e', TAB_LIST]);
  if (!tabs) return [];
  const list = parseTabList(tabs);
  const ps = await run('ps', ['-A', '-o', 'pid=,tty=,comm=']);
  if (!ps) return [];
  const pids = claudeOnTty(ps, new Set(list.map(t => t.tty)));
  const chats: OpenChat[] = [];
  for (const tab of list) {
    const pid = pids.get(tab.tty);
    if (!pid) continue;
    const file = await readFile(join(homedir(), '.claude', 'sessions', `${pid}.json`), 'utf8')
      .then(t => JSON.parse(t) as Record<string, unknown>).catch(() => null);
    if (file?.kind === 'bg') continue;
    chats.push({
      tty: tab.tty, pid, tabName: tab.name || null,
      sessionId: typeof file?.sessionId === 'string' ? file.sessionId : null,
      cwd: typeof file?.cwd === 'string' ? file.cwd : null,
    });
  }
  // No file from Claude Code: ask the system for the chat's folder.
  const lost = chats.filter(c => !c.cwd);
  if (lost.length) {
    const out = await run('lsof', ['-a', '-d', 'cwd', '-Fpn', '-p', lost.map(c => c.pid).join(',')]);
    let pid = 0;
    for (const l of (out ?? '').split('\n')) {
      if (l.startsWith('p')) pid = Number(l.slice(1));
      if (l.startsWith('n')) { const c = lost.find(x => x.pid === pid); if (c) c.cwd = l.slice(1); }
    }
  }
  return chats;
}

const found = new Map<string, string>();

/** Where a chat's history file is, or null. */
function historyPath(sessionId: string, cwd: string | null): string | null {
  if (!/^[\w-]{8,64}$/.test(sessionId)) return null;
  const hit = found.get(sessionId);
  if (hit) return hit;
  const root = join(homedir(), '.claude', 'projects');
  const name = `${sessionId}.jsonl`;
  let path: string | null = cwd ? join(root, historyFolder(cwd), name) : null;
  if (!path || !existsSync(path)) {
    path = null;
    // The chat may have started in another folder: look in all of them.
    try {
      for (const dir of readdirSync(root)) if (existsSync(join(root, dir, name))) { path = join(root, dir, name); break; }
    } catch { /* no history folder at all */ }
  }
  if (path) found.set(sessionId, path);
  return path;
}

/** What a chat is about, from the end of its history file; null when there is none. */
export async function readAbout(sessionId: string, cwd: string | null): Promise<ChatAbout | null> {
  const path = historyPath(sessionId, cwd);
  if (!path) return null;
  try {
    const f = await open(path, 'r');
    try {
      const { size } = await f.stat();
      // History files can be hundreds of MB. The end is enough; look further only when it isn't.
      let about: ChatAbout | null = null;
      for (const want of [1 << 20, 8 << 20]) {
        const len = Math.min(size, want);
        const buf = Buffer.alloc(len);
        await f.read(buf, 0, len, size - len);
        about = parseHistoryTail(buf.toString('utf8'), len === size);
        if ((about.title && about.lastAsk) || len === size) break;
      }
      return about;
    } finally {
      await f.close();
    }
  } catch {
    return null;
  }
}

/**
 * One list of chats: the hooks' rows (which know waiting, working, the board
 * task) joined with what iTerm2 shows open. When iTerm's list is known, a row
 * whose terminal is not an iTerm tab is a helper running in the background,
 * so it goes; a tab with no row is a chat that has been quiet a long time. Pure.
 */
export function mergeChats(block: ChatsBlock | null, open: OpenChat[]): Chat[] {
  const tag = (list: ChatView[] | undefined, kind: ChatKind): Chat[] =>
    (list ?? []).map(x => ({ ...x, kind, cwd: null, tabName: null, about: null }));
  const rows = block ? [...tag(block.waiting, 'waiting'), ...tag(block.working, 'working'),
    ...tag(block.finished, 'finished'), ...tag(block.idle, 'idle')] : [];
  if (open.length === 0) return rows;
  const byTty = new Map(open.map(o => [o.tty, o]));
  const out: Chat[] = [];
  const taken = new Set<string>();
  // A tab can have an old row and a new one (after /clear): the one with the
  // chat's own id wins, then the first.
  const ranked = [...rows].sort((a, b) => Number(byTty.get(b.tty ?? '')?.sessionId === b.chatId)
    - Number(byTty.get(a.tty ?? '')?.sessionId === a.chatId));
  for (const r of ranked) {
    if (!r.tty) { out.push(r); continue; }
    const o = byTty.get(r.tty);
    // Not in an iTerm tab: a background helper, so it goes. Unless it holds a
    // task's timer: then it is a real chat at work (a background chat), just
    // one this app can't show or reach, so it keeps no terminal.
    if (!o) { if (r.taskId) out.push({ ...r, tty: null }); continue; }
    if (taken.has(r.tty)) continue;
    taken.add(r.tty);
    out.push({ ...r, cwd: o.cwd, tabName: o.tabName });
  }
  for (const o of open) {
    if (taken.has(o.tty)) continue;
    out.push({
      chatId: o.sessionId ?? `tty:${o.tty}`, repo: o.cwd ? basename(o.cwd) : (o.tabName ?? o.tty),
      story: null, task: null, taskId: null, state: 'waiting', why: 'idle', since: '', minutes: -1,
      tty: o.tty, kind: 'idle', cwd: o.cwd, tabName: o.tabName, about: null,
    });
  }
  const order: ChatKind[] = ['waiting', 'working', 'finished', 'idle'];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** A name worth showing for the tab: Claude's generic ones say nothing. Pure. */
export function tabTitle(name: string | null): string | null {
  const t = (name ?? '').replace(/\s*\((claude|node|-?zsh|bash)\)\s*$/i, '').trim();
  return t && !/^(chat|claude code|claude)$/i.test(t) ? t : null;
}
