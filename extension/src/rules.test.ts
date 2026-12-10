import { describe, expect, it } from 'vitest';
import { badgeFor, workItemIdFromUrl } from './rules';

describe('workItemIdFromUrl', () => {
  it('reads a work item page', () => {
    expect(workItemIdFromUrl('https://dev.azure.com/acme/web/_workitems/edit/100001')).toBe('100001');
    expect(workItemIdFromUrl('https://dev.azure.com/acme/web/_workitems/edit/100001/')).toBe('100001');
    expect(workItemIdFromUrl('https://acme.visualstudio.com/web/_workitems/edit/100002')).toBe('100002');
  });

  it('reads the item open in a board or backlog dialog', () => {
    expect(workItemIdFromUrl('https://dev.azure.com/acme/web/_sprints/taskboard/Team/web/26_01?workitem=100003')).toBe('100003');
    expect(workItemIdFromUrl('https://dev.azure.com/acme/web/_boards/board/t/Team/Stories?workitem=100004')).toBe('100004');
  });

  it('says nothing for other pages and other sites', () => {
    expect(workItemIdFromUrl('https://dev.azure.com/acme/web/_boards/board/t/Team/Stories')).toBeNull();
    expect(workItemIdFromUrl('https://dev.azure.com/acme/web/_workitems/edit/12ab')).toBeNull();
    expect(workItemIdFromUrl('https://example.com/_workitems/edit/100001')).toBeNull();
    expect(workItemIdFromUrl('http://dev.azure.com/acme/web/_workitems/edit/100001')).toBeNull();
    expect(workItemIdFromUrl('not a url')).toBeNull();
  });
});

describe('badgeFor', () => {
  it('counts the chats waiting for the user', () => {
    expect(badgeFor({ waiting: [{ repo: 'web-api' }], working: [1], finished: [] }))
      .toMatchObject({ text: '1', title: 'sprintomatic: web-api waits for you' });
    expect(badgeFor({ waiting: [{ repo: 'a' }, { repo: 'b' }], working: [], finished: [] }).text).toBe('2');
  });

  it('shows no number when nothing waits', () => {
    expect(badgeFor({ waiting: [], working: [1, 2], finished: [] }))
      .toMatchObject({ text: '', title: 'sprintomatic: 2 chats open, none waiting for you' });
  });

  it('says so when sprintomatic is not running', () => {
    expect(badgeFor(null).title).toMatch(/isn't running/);
  });
});
