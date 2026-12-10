import { describe, expect, it } from 'vitest';
import { chatPreview, readyForMessage } from './chat-screen';

const RULE = '─'.repeat(60);
// What a chat's terminal looks like: the answer, the message box, the status bar.
const screen = (box: string[], above = ['⏺ Done. The tests pass.', '', '✻ Worked for 51s']) =>
  [...above, '', RULE, ...box, RULE, '  ⬆ status │ model │ web-api', '  ⏵⏵ mode on', '', ''].join('\n');

describe('readyForMessage', () => {
  it('says yes when the chat shows its normal, empty message box', () => {
    expect(readyForMessage(screen(['❯ ']))).toEqual({ ok: true });
  });

  it('finds the box above a long list of helper agents', () => {
    const agents = Array.from({ length: 15 }, (_, i) => `  ◯ helper-${i}  ▰▰▰▱▱  ${i}/8`);
    const text = ['⏺ Working on it.', RULE, '❯ ', RULE, '  ⬆ status', ...agents].join('\n');
    expect(readyForMessage(text)).toEqual({ ok: true });
  });

  it('takes the grey hint in an empty box as empty', () => {
    expect(readyForMessage(screen(['❯ Try "add a test for the parser"']))).toEqual({ ok: true });
  });

  it('says no when the user already typed something there', () => {
    const r = readyForMessage(screen(['❯ half a thought']));
    expect(r).toMatchObject({ ok: false, why: expect.stringContaining('already text typed') });
    expect(readyForMessage(screen(['❯ line one', '  line two'])).ok).toBe(false);
  });

  it('says no during a permission question, even though it has a rule line above it', () => {
    const asking = [
      '⏺ Bash(touch /tmp/x.txt)',
      RULE,
      ' Bash command',
      ' touch /tmp/x.txt',
      ' Do you want to proceed?',
      ' ❯ 1. Yes',
      '   2. Yes, and always allow',
      '   3. No',
      ' Esc to cancel',
    ].join('\n');
    expect(readyForMessage(asking)).toMatchObject({ ok: false, why: expect.stringContaining('pick an answer') });
  });

  it('says no when there is no message box at all', () => {
    expect(readyForMessage('some program output\n$ ').ok).toBe(false);
    expect(readyForMessage('').ok).toBe(false);
  });
});

describe('chatPreview', () => {
  it('shows the last lines above the message box, without blanks or the status bar', () => {
    expect(chatPreview(screen(['❯ ']), 2)).toEqual(['⏺ Done. The tests pass.', '✻ Worked for 51s']);
  });

  it('shows the end of the screen when there is no box, so a question is visible', () => {
    const asking = ['⏺ Bash(ls)', ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No'].join('\n');
    expect(chatPreview(asking, 2)).toEqual([' ❯ 1. Yes', '   2. No']);
  });
});
