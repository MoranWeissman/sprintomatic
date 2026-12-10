/**
 * The extension's background worker. It keeps the toolbar button's number
 * (chats waiting for the user) fresh, makes the button open the side panel,
 * and fetches from the dashboard for the box on board pages: a page on
 * another site can't reach this computer's dashboard itself, the extension can.
 */
import { BASE, badgeFor } from './rules';

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${BASE}${path}`, { cache: 'no-store' });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null; // the dashboard is not running
  }
}

async function updateBadge(): Promise<void> {
  const b = badgeFor(await getJson('/api/chats'));
  await chrome.action.setBadgeText({ text: b.text });
  await chrome.action.setBadgeBackgroundColor({ color: b.color });
  await chrome.action.setBadgeTextColor?.({ color: '#1d1a0a' });
  await chrome.action.setTitle({ title: b.title });
}

function setup(): void {
  // A browser with no side panel opens the dashboard in a tab instead.
  chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  // 30 seconds is the shortest a browser allows. Local data only: no board call.
  void chrome.alarms.create('badge', { periodInMinutes: 0.5 });
  void updateBadge();
}

chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'badge') void updateBadge(); });
chrome.action.onClicked.addListener(() => { void chrome.tabs.create({ url: BASE }); });

type Ask = { kind: 'item'; id: string } | { kind: 'jump'; tty: string };

chrome.runtime.onMessage.addListener((ask: Ask, _sender, reply) => {
  if (ask?.kind === 'item' && /^\d+$/.test(ask.id)) {
    void getJson(`/api/workitem/${ask.id}/local?limit=40`).then(reply);
    return true; // the reply comes later
  }
  if (ask?.kind === 'jump' && /^ttys?\d+$/.test(ask.tty)) {
    void fetch(`${BASE}/api/chats/jump`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tty: ask.tty }) })
      .then(r => reply(r.ok), () => reply(false));
    return true;
  }
  return false;
});
