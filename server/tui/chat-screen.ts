/**
 * Read an AI chat's screen and type into it, through iTerm2. Mac only.
 *
 * The safety rule lives here, in code: a message is only typed when the
 * chat shows its normal, empty message box. A permission question or a
 * pick-an-option list replaces that box, and typing into one could pick an
 * answer the user never chose. So no box, no typing.
 */
import { execFile } from 'node:child_process';

export type Ready = { ok: true } | { ok: false; why: string };

const isRule = (l: string) => /^─{10,}/.test(l.trim());
const isPrompt = (l: string) => /^[❯>](\s|$)/.test(l.trim());

/** Where the chat's message box sits: its top and bottom rule lines. */
function findBox(lines: string[]): { top: number; bottom: number } | null {
  // The box is the last rule pair on the screen. Below it sit the status bar
  // and one line per helper agent running, so look a fair way up.
  for (let b = lines.length - 1; b > 0 && b >= lines.length - 30; b--) {
    if (!isRule(lines[b])) continue;
    for (let t = b - 1; t >= 0 && t >= b - 12; t--) {
      if (isRule(lines[t])) return isPrompt(lines[t + 1] ?? '') ? { top: t, bottom: b } : null;
    }
    return null;
  }
  return null;
}

/** Can a message be typed into this chat right now? Pure. */
export function readyForMessage(screen: string): Ready {
  const lines = screen.split('\n').map(l => l.replace(/\s+$/, ''));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const tail = lines.slice(-20);
  if (tail.some(l => /^\s*[❯>]\s*\d+\.\s/.test(l))) {
    return { ok: false, why: 'that chat is asking you to pick an answer. Answer it in the chat.' };
  }
  const box = findBox(lines);
  if (!box) return { ok: false, why: "that chat isn't showing its message box. It may be asking you something." };
  const inside = lines.slice(box.top + 1, box.bottom);
  const typed = (inside[0] ?? '').trim().replace(/^[❯>]/, '').trim();
  // An empty box shows a grey hint, 'Try "…"'. Screen text has no colour, so name it.
  if (inside.length !== 1 || (typed && !/^Try ".*"$/.test(typed))) {
    return { ok: false, why: 'there is already text typed in that chat. Finish or clear it there first.' };
  }
  return { ok: true };
}

/** The last few lines of the chat, without its message box and status bar. Pure. */
export function chatPreview(screen: string, count: number): string[] {
  const lines = screen.split('\n').map(l => l.replace(/\s+$/, ''));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const box = findBox(lines);
  const above = box ? lines.slice(0, box.top) : lines;
  return above.filter(l => l.trim() && !/^[\s─━│╭╮╰╯]+$/.test(l)).slice(-count);
}

/** Only a real terminal name goes into a script. */
const okTty = (tty: string) => /^ttys\d{1,4}$/.test(tty);

// The tty and the text go in as arguments, never pasted into the script.
// Each script first checks iTerm2 runs: asking a closed one would start it.
const FIND = `
  on findSession(ttyPath)
    tell application "iTerm2"
      repeat with w in windows
        repeat with t in tabs of w
          repeat with s in sessions of t
            if tty of s is ttyPath then return s
          end repeat
        end repeat
      end repeat
    end tell
    return missing value
  end findSession`;

function osa(script: string, args: string[]): Promise<string | null> {
  return new Promise(done => {
    execFile('osascript', ['-e', script, ...args], { timeout: 5000 }, (err, out) => done(err ? null : out));
  });
}

/** What the chat's terminal shows now; null when it can't be read. */
export async function readChatScreen(tty: string): Promise<string | null> {
  if (process.platform !== 'darwin' || !okTty(tty)) return null;
  return osa(`${FIND}
  on run argv
    if application "iTerm2" is not running then return ""
    set s to findSession("/dev/" & item 1 of argv)
    if s is missing value then return ""
    tell application "iTerm2" to return text of s
  end run`, [tty]);
}

/**
 * Type one line into the chat and press Enter — but only after a fresh look
 * at its screen says the empty message box is there.
 */
export async function sendToChat(tty: string, text: string): Promise<Ready> {
  if (process.platform !== 'darwin') return { ok: false, why: 'sending only works on a Mac, in iTerm2.' };
  if (!okTty(tty)) return { ok: false, why: "that chat has no terminal I can find." };
  const line = text.replace(/\s*\n\s*/g, ' ').trim();
  if (!line) return { ok: false, why: 'the message is empty.' };
  const screen = await readChatScreen(tty);
  if (!screen) return { ok: false, why: "I can't read that chat's screen. Is it open in iTerm2?" };
  const ready = readyForMessage(screen);
  if (!ready.ok) return ready;
  // The text first, then Enter on its own: sent together, a chat can take it as a paste.
  const out = await osa(`${FIND}
  on run argv
    if application "iTerm2" is not running then return ""
    set s to findSession("/dev/" & item 1 of argv)
    if s is missing value then return "gone"
    tell application "iTerm2"
      tell s to write text (item 2 of argv) newline no
      delay 0.3
      tell s to write text return newline no
    end tell
    return "sent"
  end run`, [tty, line]);
  return out?.trim() === 'sent' ? { ok: true } : { ok: false, why: "the message didn't go through. Is the chat still open?" };
}
