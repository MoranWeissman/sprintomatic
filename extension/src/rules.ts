/**
 * The extension's small rules, kept plain so they are tested: where the
 * dashboard is, which board item a page shows, and what the toolbar button
 * says.
 */

/** Where the sprintomatic dashboard listens: the same default port as server/dashboard-process.ts. */
export const BASE = 'http://localhost:7777';

/**
 * The board item a page shows: an Azure DevOps work item page, or a board
 * or backlog with one open in its side dialog (`?workitem=`). Null on any
 * other page.
 */
export function workItemIdFromUrl(href: string): string | null {
  let u: URL;
  try { u = new URL(href); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  if (u.hostname !== 'dev.azure.com' && !u.hostname.endsWith('.visualstudio.com')) return null;
  const page = u.pathname.match(/\/_workitems\/edit\/(\d+)(?:\/|$)/);
  if (page) return page[1];
  const open = u.searchParams.get('workitem');
  return open && /^\d+$/.test(open) ? open : null;
}

export interface Badge { text: string; color: string; title: string }

/** The yellow the dashboard uses for "a chat needs you". */
export const ASK_COLOR = '#ecd85a';

/** The toolbar button: how many chats wait for the user. Null = sprintomatic isn't running. */
export function badgeFor(chats: { waiting: { repo: string }[]; working: unknown[]; finished: unknown[] } | null): Badge {
  if (!chats) {
    return { text: '', color: '#666666', title: "sprintomatic isn't running. Open a Claude chat, or run: npx sprintomatic dashboard" };
  }
  const n = chats.waiting.length;
  const open = n + chats.working.length + chats.finished.length;
  if (n === 0) {
    return { text: '', color: ASK_COLOR, title: open === 0 ? 'sprintomatic: no chats open' : `sprintomatic: ${open} ${open === 1 ? 'chat' : 'chats'} open, none waiting for you` };
  }
  const who = n === 1 ? `${chats.waiting[0].repo} waits for you` : `${n} chats wait for you`;
  return { text: String(n), color: ASK_COLOR, title: `sprintomatic: ${who}` };
}
