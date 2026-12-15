import { describe, it, expect } from 'vitest';
import { smallTaskRefusal } from './task-size';

describe('smallTaskRefusal', () => {
  it('stops a small task and names the open tasks under the story', () => {
    const r = smallTaskRefusal({
      estimateHours: 2,
      storyName: '**Search page** (#100001)',
      openSiblings: ['**Build the filters** (#100002)'],
    })!;
    expect(r).toContain('2h is a small task');
    expect(r).toContain('Open tasks under **Search page** (#100001):\n  • **Build the filters** (#100002)');
    expect(r).toContain('smallTaskOk: true');
  });

  it('still stops when there is no story to look in', () => {
    expect(smallTaskRefusal({ estimateHours: 1, openSiblings: [] })).toContain('fits an open task');
  });

  it('lets through 4h and more, an estimate for later, and a yes from the user', () => {
    expect(smallTaskRefusal({ estimateHours: 4, openSiblings: [] })).toBeNull();
    expect(smallTaskRefusal({ estimateHours: 0, openSiblings: [] })).toBeNull();
    expect(smallTaskRefusal({ estimateHours: 2, smallTaskOk: true, openSiblings: [] })).toBeNull();
  });
});
