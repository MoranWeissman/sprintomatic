import { describe, expect, it } from 'vitest';
import type { ChatView, ChatsBlock } from '../chat-state';
import { claudeOnTty, historyFolder, mergeChats, parseHistoryTail, parseTabList, tabTitle, type OpenChat } from './chat-info';

const line = (o: object) => JSON.stringify(o);

describe('parseHistoryTail', () => {
  const lines = [
    line({ type: 'ai-title', aiTitle: 'Old title', sessionId: 'a' }),
    line({ type: 'user', message: { role: 'user', content: 'add a test for the parser' }, timestamp: '2026-01-05T09:00:00Z' }),
    line({ type: 'assistant', message: { content: [{ type: 'text', text: 'Added it.\n\nAll green.' }] }, timestamp: '2026-01-05T09:01:00Z' }),
    line({ type: 'ai-title', aiTitle: 'Parser tests', sessionId: 'a' }),
    line({ type: 'custom-title', customTitle: 'web-api', sessionId: 'a' }),
    line({ type: 'last-prompt', lastPrompt: 'now run   the build', sessionId: 'a' }),
    line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash' }] }, timestamp: '2026-01-05T09:02:00Z' }),
    line({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'a helper talking' }] } }),
  ];

  it('takes the newest of each, from the end of the file', () => {
    expect(parseHistoryTail(lines.join('\n'), true)).toEqual({
      name: 'web-api',
      title: 'Parser tests',
      lastAsk: 'now run the build',
      lastReply: 'Added it. All green.',
      at: '2026-01-05T09:02:00Z',
    });
  });

  it('skips the first line of a cut file, and lines that are not JSON', () => {
    const cut = ['{"type":"custom-title","customTi', 'not json at all', ...lines.slice(1, 3)].join('\n');
    expect(parseHistoryTail(cut)).toMatchObject({ name: null, lastAsk: 'add a test for the parser', lastReply: 'Added it. All green.' });
  });

  it('leaves out tool output and system text as the last message', () => {
    const text = [
      line({ type: 'user', message: { content: 'the real question' } }),
      line({ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } }),
      line({ type: 'user', isMeta: true, message: { content: 'a reminder' } }),
      line({ type: 'user', message: { content: '<command-name>/clear</command-name>' } }),
    ].join('\n');
    expect(parseHistoryTail(text, true).lastAsk).toBe('the real question');
  });

  it('gives nulls for an empty file', () => {
    expect(parseHistoryTail('', true)).toEqual({ name: null, title: null, lastAsk: null, lastReply: null, at: null });
  });
});

describe('the terminal lists', () => {
  it('reads iTerm2 tab lines', () => {
    expect(parseTabList('/dev/ttys004\tweb-api (claude)\n/dev/ttys009\t-zsh\nbad line\n')).toEqual([
      { tty: 'ttys004', name: 'web-api (claude)' },
      { tty: 'ttys009', name: '-zsh' },
    ]);
  });

  it('finds the Claude process on each tab, not its helpers or a shell', () => {
    const ps = [
      '  101 ttys004  -zsh',
      '  102 ttys004  /home/u/.local/bin/claude',
      '  103 ttys005  claude bg-spare',
      '  104 ttys006  claude',
      '  105 ttys007  /home/u/.local/share/claude/versions/2.1.9',
      '  106 ttys009  node',
      '  107 ??       claude',
    ].join('\n');
    const ttys = new Set(['ttys004', 'ttys005', 'ttys006', 'ttys007', 'ttys009']);
    expect([...claudeOnTty(ps, ttys)]).toEqual([['ttys004', 102], ['ttys006', 104], ['ttys007', 105]]);
  });

  it("names a chat folder the way Claude Code does", () => {
    expect(historyFolder('/home/u/code/web-api')).toBe('-home-u-code-web-api');
    expect(historyFolder('/home/u/.dots/my_app')).toBe('-home-u--dots-my-app');
  });

  it('drops the generic tab names', () => {
    expect(tabTitle('web-api fixes (claude)')).toBe('web-api fixes');
    expect(tabTitle('Chat (claude)')).toBeNull();
    expect(tabTitle('Claude Code (claude)')).toBeNull();
    expect(tabTitle(null)).toBeNull();
  });
});

describe('mergeChats', () => {
  const view = (chatId: string, tty: string | null, extra: Partial<ChatView> = {}): ChatView => ({
    chatId, repo: 'web-api', story: null, task: null, taskId: null, state: 'working',
    why: null, since: '2026-01-05T09:00:00Z', minutes: 3, tty, ...extra,
  });
  const tab = (tty: string, sessionId: string | null, cwd = '/home/u/code/web-api'): OpenChat =>
    ({ tty, pid: 1, sessionId, cwd, tabName: 'web-api (claude)' });

  it('keeps the rows as they are when iTerm says nothing', () => {
    const block: ChatsBlock = { waiting: [view('a', 'ttys001')], finished: [], working: [view('b', null)] };
    expect(mergeChats(block, []).map(c => [c.chatId, c.kind])).toEqual([['a', 'waiting'], ['b', 'working']]);
  });

  it('adds open tabs with no row as idle, and drops rows from background helpers', () => {
    const block: ChatsBlock = { waiting: [], finished: [], working: [view('a', 'ttys001'), view('helper', 'ttys013')] };
    const out = mergeChats(block, [tab('ttys001', 'a'), tab('ttys002', 'quiet', '/home/u/code/docs')]);
    expect(out.map(c => [c.chatId, c.kind, c.repo])).toEqual([['a', 'working', 'web-api'], ['quiet', 'idle', 'docs']]);
    expect(out[0].cwd).toBe('/home/u/code/web-api');
  });

  it('keeps a background chat that holds a task timer, with no terminal to reach', () => {
    const block: ChatsBlock = { waiting: [], finished: [], working: [view('bg', 'ttys013', { taskId: '100001' }), view('helper', 'ttys014')] };
    const out = mergeChats(block, [tab('ttys001', 'a')]);
    expect(out.map(c => [c.chatId, c.taskId, c.tty])).toEqual([['bg', '100001', null], ['a', null, 'ttys001']]);
  });

  it("keeps one row per tab: the one with the chat's own id", () => {
    const block: ChatsBlock = { waiting: [], finished: [view('old', 'ttys001', { minutes: 300 })], working: [], idle: [view('new', 'ttys001')] };
    expect(mergeChats(block, [tab('ttys001', 'new')]).map(c => c.chatId)).toEqual(['new']);
  });

  it('puts the chats waiting for the user first', () => {
    const block: ChatsBlock = { waiting: [view('w', 'ttys002')], finished: [], working: [view('k', 'ttys001')] };
    const out = mergeChats(block, [tab('ttys003', null), tab('ttys001', 'k'), tab('ttys002', 'w')]);
    expect(out.map(c => c.kind)).toEqual(['waiting', 'working', 'idle']);
    expect(out[2].chatId).toBe('tty:ttys003');
  });
});
