/**
 * The box on Azure DevOps pages. When a page shows a work item (its own page,
 * or open in a board's dialog), a small box in the bottom right corner shows
 * what only sprintomatic knows about it: time on the timer against the guess,
 * the chat on it now, and the chats' notes by day. It reads nothing from the
 * page but its address, and changes nothing on the board.
 *
 * The data comes through the background worker. When sprintomatic isn't
 * running, the box stays away.
 */
import type { ItemLocal, ItemNote } from '../../server/item-local';
import { dayLabel, headLength } from '../../server/tui/notes';
import { clock } from '../../server/watch-view';
import { fmtHours } from '../../src/lib/fmtHours';
import { spentWords } from '../../src/lib/panel';
import { BASE, workItemIdFromUrl } from './rules';

const CSS = `
:host { all: initial; }
.box { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; width: 380px; max-width: calc(100vw - 32px);
  font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; color: #e8e8f3;
  background: #1d1e33; border: 1px solid #3a3b5c; border-radius: 14px; box-shadow: 0 16px 40px -12px rgba(0,0,0,.55); overflow: hidden; }
.box:not(.is-open) { width: auto; }
.head { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 14px; cursor: pointer; }
.brand { font-size: 12px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #b8a4ff; }
.sum { flex: 1; color: #d4d4e4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sum.is-on { color: #7fd0ff; }
.arrow { color: #b0b0c8; }
.body { display: none; max-height: 60vh; overflow: auto; padding: 0 14px 14px; border-top: 1px solid #2f3050; }
.is-open .body { display: block; }
.time { margin-top: 12px; }
.bar { height: 8px; border-radius: 99px; background: rgba(200,200,230,.14); overflow: hidden; }
.bar > i { display: block; height: 100%; border-radius: 99px; background: #5cc3f5; }
.bar.is-over > i { background: #f0707a; }
.words { margin: 6px 0 0; color: #d4d4e4; }
.words.is-over { color: #f0707a; font-weight: 600; }
.line { margin: 10px 0 0; color: #d4d4e4; }
.chat { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #5cc3f5; flex: none; }
.dot.is-waiting { background: #ecd85a; }
.dot.is-finished { background: #6fd39a; }
.chat span.what { flex: 1; color: #e8e8f3; }
.btn { all: unset; cursor: pointer; padding: 4px 10px; border-radius: 8px; background: #b8a4ff; color: #1b1630; font-size: 13px; font-weight: 700; }
h3 { margin: 14px 0 4px; font-size: 12px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: #c9c9da; }
.day { margin: 10px 0 4px; font-size: 13px; font-weight: 700; color: #b8a4ff; }
.note { display: grid; grid-template-columns: 44px 1fr; gap: 8px; margin: 0 0 10px; }
.note .t { font: 12px/1.6 ui-monospace, "SF Mono", Menlo, monospace; color: #b0b0c8; }
.note .tx { color: #e8e8f3; overflow-wrap: anywhere; }
.note b { color: #ffffff; }
.kind { margin-right: 6px; font-weight: 700; }
.kind.is-blocker { color: #ecd85a; }
.kind.is-decision { color: #b8a4ff; }
.more { all: unset; cursor: pointer; margin-left: 4px; color: #b8a4ff; font-weight: 600; }
.on { margin-top: 2px; font-size: 13px; color: #b0b0c8; }
.quiet { margin: 12px 0 0; color: #c9c9da; }
a.full { display: inline-block; margin-top: 8px; color: #b8a4ff; font-size: 13px; font-weight: 600; text-decoration: none; }
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const CHAT_WORDS = {
  working: (repo: string) => `${repo} is working on it`,
  waiting: (repo: string) => `${repo} waits for you`,
  finished: (repo: string) => `${repo} just finished`,
};

// When the box is open the notes are right below, so the count only shows folded.
function summary(d: ItemLocal, folded: boolean): string {
  const parts: string[] = [];
  if (d.spentSeconds > 0) parts.push(`${fmtHours(d.spentSeconds)} spent`);
  if (d.timerOn) parts.push('timer on');
  if (folded && d.notes.length > 0) parts.push(`${d.notes.length}${d.notes.length >= 40 ? '+' : ''} ${d.notes.length === 1 ? 'note' : 'notes'}`);
  return parts.length ? parts.join(' · ') : 'nothing logged on this yet';
}

// A long note shows its first lines and a "more" button, so one note can't
// fill the box. The notes the user opened stay open when the box refreshes.
const SHORT = 220;
const opened = new Set<number>();

function noteEl(n: ItemNote, redraw: () => void): HTMLElement {
  const row = el('div', 'note');
  row.append(el('span', 't', clock(new Date(n.createdAt))));
  const tx = el('div', 'tx');
  if (n.type !== 'progress') tx.append(el('span', `kind is-${n.type}`, n.type));
  const text = n.text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  const head = headLength(text);
  const long = text.length > SHORT + 60;
  const cut = text.lastIndexOf(' ', SHORT);
  const shown = long && !opened.has(n.id) ? `${text.slice(0, cut > head ? cut : SHORT)}…` : text;
  if (head > 0) tx.append(el('b', undefined, text.slice(0, head)));
  tx.append(document.createTextNode(shown.slice(head)));
  if (long) {
    const more = el('button', 'more', opened.has(n.id) ? 'less' : 'more');
    more.addEventListener('click', () => {
      if (!opened.delete(n.id)) opened.add(n.id);
      redraw();
    });
    tx.append(more);
  }
  if (n.on) tx.append(el('div', 'on', `on ${n.on}`));
  row.append(tx);
  return row;
}

function bodyEl(d: ItemLocal, jump: (tty: string) => void, redraw: () => void): HTMLElement {
  const body = el('div', 'body');
  if (d.spentSeconds > 0 || d.guessHours) {
    const s = spentWords({ localLoggedSeconds: d.spentSeconds, originalEstimate: d.guessHours ?? undefined });
    const time = el('div', 'time');
    const bar = el('div', `bar${s.over ? ' is-over' : ''}`);
    const fill = el('i');
    fill.style.width = d.guessHours ? `${Math.min(100, (d.spentSeconds / 3600 / d.guessHours) * 100)}%` : '0';
    bar.append(fill);
    const left = d.leftHours != null && d.kind !== 'story' ? ` · ${Math.round(d.leftHours * 10) / 10}h left on the board` : '';
    time.append(bar, el('p', `words${s.over ? ' is-over' : ''}`, s.text + left));
    body.append(time);
  }
  if (d.tasks) {
    const left = d.leftHours != null ? ` · ${Math.round(d.leftHours * 10) / 10}h left` : '';
    body.append(el('p', 'line', `${d.tasks.done} of ${d.tasks.total} tasks done${left}`));
  }
  if (d.chat) {
    const chat = el('div', 'chat');
    chat.append(el('span', `dot is-${d.chat.kind}`), el('span', 'what', CHAT_WORDS[d.chat.kind](d.chat.repo)));
    const tty = d.chat.tty;
    if (tty) {
      const b = el('button', 'btn', 'Open the chat');
      b.addEventListener('click', () => jump(tty));
      chat.append(b);
    }
    body.append(chat);
  }
  if (d.notes.length === 0) {
    body.append(el('p', 'quiet', d.spentSeconds > 0 ? 'No notes on this yet.' : 'No time or notes on this yet. A chat adds them as it works on it.'));
  } else {
    body.append(el('h3', undefined, 'Notes'));
    const now = new Date();
    let last = '';
    for (const n of d.notes) {
      const day = dayLabel(new Date(n.createdAt), now);
      if (day !== last) body.append(el('div', 'day', day));
      last = day;
      body.append(noteEl(n, redraw));
    }
  }
  const full = el('a', 'full', 'Open sprintomatic ↗');
  full.href = BASE;
  full.target = '_blank';
  full.rel = 'noopener noreferrer';
  body.append(full);
  return body;
}

// ---- on the page ----

const host = document.createElement('div');
host.id = 'sprintomatic-box';
const shadow = host.attachShadow({ mode: 'closed' });
const style = el('style');
style.textContent = CSS;
let open = true;
let shownId: string | null = null;
let last: ItemLocal | null = null;
let stopped = false;

void chrome.storage.local.get('boxOpen').then(v => { if (typeof v.boxOpen === 'boolean') open = v.boxOpen; if (last) draw(last); });

function draw(d: ItemLocal): void {
  last = d;
  const box = el('div', `box${open ? ' is-open' : ''}`);
  const head = el('button', 'head');
  head.setAttribute('aria-expanded', String(open));
  head.title = open ? 'Fold away' : 'Show what sprintomatic knows about this';
  head.append(el('span', 'brand', 'sprintomatic'), el('span', `sum${d.timerOn ? ' is-on' : ''}`, summary(d, !open)), el('span', 'arrow', open ? '▾' : '▴'));
  head.addEventListener('click', () => {
    open = !open;
    void chrome.storage.local.set({ boxOpen: open });
    draw(d);
  });
  box.append(head, bodyEl(d, tty => { void ask({ kind: 'jump', tty }); }, () => draw(d)));
  // The box is drawn again on every refresh: keep the user's place in the notes.
  const top = shadow.querySelector('.body')?.scrollTop ?? 0;
  shadow.replaceChildren(style, box);
  const body = shadow.querySelector('.body');
  if (body) body.scrollTop = top;
  if (!host.isConnected) document.documentElement.append(host);
}

async function ask<T>(msg: unknown): Promise<T | null> {
  try {
    return (await chrome.runtime.sendMessage(msg)) as T;
  } catch {
    // The extension was reloaded or removed: this copy of the box is dead.
    stopped = true;
    host.remove();
    return null;
  }
}

async function load(): Promise<void> {
  const id = shownId;
  if (!id) { host.remove(); last = null; return; }
  const d = await ask<ItemLocal | null>({ kind: 'item', id });
  if (id !== shownId || stopped) return;
  if (!d) { host.remove(); return; } // sprintomatic isn't running: say nothing on the board
  draw(d);
}

// The board is a one-page app: the address changes without a page load.
const timers = [
  setInterval(() => {
    if (stopped) return timers.forEach(clearInterval);
    const id = workItemIdFromUrl(location.href);
    if (id !== shownId) { shownId = id; void load(); }
  }, 1000),
  setInterval(() => { if (!stopped && shownId && document.visibilityState === 'visible') void load(); }, 30_000),
];
shownId = workItemIdFromUrl(location.href);
void load();
