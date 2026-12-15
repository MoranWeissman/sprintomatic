import { describe, it, expect } from 'vitest';
import { prOpenedByCommand, boardIdsInText, prsForOpenTasks } from './pr-catch';

const PR = 'https://github.com/example-org/example-repo/pull/12';

describe('prOpenedByCommand', () => {
  it('finds the link gh pr create printed', () => {
    expect(prOpenedByCommand('gh pr create --fill', { stdout: `Creating pull request\n${PR}\n`, stderr: '' })).toBe(PR);
    expect(prOpenedByCommand('cd app && gh pr create -t "x" -b "y"', `${PR}`)).toBe(PR);
    expect(prOpenedByCommand('git push -u origin x\ngh pr create --fill', `${PR}`)).toBe(PR);
  });

  it('skips other commands, even when they print a PR link', () => {
    expect(prOpenedByCommand(`gh pr view ${PR}`, { stdout: PR })).toBeNull();
    expect(prOpenedByCommand('gh pr merge 12', { stdout: PR })).toBeNull();
    expect(prOpenedByCommand(undefined, { stdout: PR })).toBeNull();
    expect(prOpenedByCommand(`echo '{"command":"gh pr create"}' | node x.js`, { stdout: PR })).toBeNull();
  });

  it('is null when the create failed and printed no link', () => {
    expect(prOpenedByCommand('gh pr create --fill', { stdout: '', stderr: 'no commits' })).toBeNull();
  });
});

describe('boardIdsInText', () => {
  it('reads every AB# id once', () => {
    expect(boardIdsInText('Fixes AB#100001. See ab#100002 and AB#100001.')).toEqual([100001, 100002]);
    expect(boardIdsInText(null)).toEqual([]);
    expect(boardIdsInText('issue #100001')).toEqual([]);
  });
});

describe('prsForOpenTasks', () => {
  it('pairs PRs with the open tasks they name', () => {
    const got = prsForOpenTasks(
      [{ url: PR, body: 'AB#100001 AB#100005' }, { url: `${PR}3`, body: null }],
      new Set([100001, 100002]),
    );
    expect(got).toEqual([{ workItemId: 100001, prUrl: PR }]);
  });
});
