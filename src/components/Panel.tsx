/**
 * The narrow page the browser extension shows in its side panel, at /panel:
 * the task with the timer, the chats, and the stories, one column, so work
 * can be seen next to any web page. Same data and refresh as the dashboard.
 * Links open on the board (or the full dashboard) in a new tab.
 */
import { useEffect, useState } from 'react';
import { jumpToChat, useDashboardData, type ApiChats, type ApiWorkItem } from '../lib/api';
import { spentWords, sprintWords, storyRows } from '../lib/panel';
import { useChats } from '../lib/useChats';
import { liveItems } from '../../server/watch-view';
import { ChatsCard } from './ChatsCard';
import { HoursBar, fmtHours } from './Gauges';
import '../styles/panel.css';

const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' } as const;

function chipFor(t: ApiWorkItem): { text: string; tone: string } {
  const s = t.activeSession?.state;
  if (s === 'waiting' || t.activeSession?.waiting) return { text: 'waiting for you', tone: 'ask' };
  if (s === 'stale') return { text: 'chat quiet 2h+', tone: 'quiet' };
  return { text: 'timer on', tone: 'going' };
}

function NowCard({ t, chats }: { t: ApiWorkItem; chats: ApiChats }) {
  const chip = chipFor(t);
  const spent = spentWords(t);
  const chat = [...chats.waiting, ...chats.working, ...chats.finished].find(c => c.taskId === t.id && c.tty);
  return (
    <article className="pn-now">
      <span className={`pn-chip is-${chip.tone}`}><i aria-hidden="true" />{chip.text}</span>
      <h2 className="pn-now-title">{t.title} <span className="pn-id">#{t.id}</span></h2>
      {t.parent && <p className="pn-now-story">in <b>{t.parent.title}</b> <span className="pn-id">#{t.parent.id}</span></p>}
      <div className="pn-time">
        <span className="pn-big">{fmtHours(t.localLoggedSeconds)}</span>
        <span className="pn-bar">
          <HoursBar spent={t.localLoggedSeconds / 3600} guess={t.originalEstimate ?? null} />
          <span className={spent.over ? 'pn-over' : undefined}>{spent.text}</span>
        </span>
      </div>
      <div className="pn-act">
        {chat && <button type="button" className="pn-btn" onClick={() => void jumpToChat(chat.tty!)}>Open the chat</button>}
        <a className="pn-link" href={t.url} {...NEW_TAB}>On the board ↗</a>
      </div>
    </article>
  );
}

export function Panel() {
  const { state } = useDashboardData();
  const chats = useChats(8000);
  // The day line only changes at midnight; a minute is plenty.
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  if (state.status === 'loading') return <main className="pn"><p className="pn-quiet">Loading your sprint…</p></main>;
  if (state.status === 'error') {
    return (
      <main className="pn">
        <p className="pn-brand">sprintomatic</p>
        <div className="pn-problem">
          <b>{state.setupNeeded ? 'sprintomatic is not set up yet.' : state.headline ?? 'The sprint could not be loaded.'}</b>
          <p>{state.setupNeeded ? 'Open the full dashboard and fill in Settings.' : state.fix ?? state.error}</p>
          <a className="pn-link" href="/" {...NEW_TAB}>Open the full dashboard ↗</a>
        </div>
      </main>
    );
  }

  const p = state.data;
  const live = liveItems(p);
  const stories = storyRows(p.userStories);
  const open = stories.filter(s => s.state !== 'done');
  const done = stories.length - open.length;
  const sprint = sprintWords(p.sprint, now);
  const urlOf = (id: string) => [...p.workItems.inProgress, ...p.workItems.upNext, ...p.workItems.done].find(w => w.id === id)?.url;

  return (
    <main className="pn">
      <header className="pn-top">
        <span className="pn-brand">sprintomatic</span>
        {sprint && <span className="pn-sprint">{sprint}</span>}
      </header>
      {p.fitsToday && <p className="pn-free">About <b>{Math.round(p.fitsToday.freeHours * 10) / 10}h</b> free today</p>}
      {p.refreshError && <p className="pn-stale">These numbers may be old: {p.refreshError}</p>}

      {live.length > 0
        ? live.map(t => <NowCard key={t.id} t={t} chats={chats} />)
        : <p className="pn-none">No timer running. A chat starts one when it picks up a task.</p>}

      <ChatsCard chats={chats} onOpenItem={id => { const u = urlOf(id); if (u) window.open(u, '_blank', 'noopener'); }} />

      <section className="pn-stories" aria-label="Your stories">
        <h2 className="pn-head">Your stories <span>{done} of {stories.length} done</span></h2>
        {open.length === 0 && <p className="pn-quiet">Every story in this sprint is done.</p>}
        <ul>
          {open.map(s => (
            <li key={s.id}>
              <a className="pn-story" href={s.url} {...NEW_TAB}>
                <span className={`pn-state is-${s.state}`}>{s.label}</span>
                <span className="pn-story-title">{s.title} <span className="pn-id">#{s.id}</span></span>
                <span className="pn-story-facts">{s.facts}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <a className="pn-link pn-full" href="/" {...NEW_TAB}>Open the full dashboard ↗</a>
    </main>
  );
}
