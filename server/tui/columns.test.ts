import { describe, expect, it } from 'vitest';
import { fitColumns } from './columns';

// Room = inner minus the set widths minus one space between columns.
describe('fitColumns', () => {
  it('gives every column its whole text when there is room, the rest to the main one', () => {
    // 100 inside: 13 + 8 set, 3 spaces, so 76 to share. Texts need 30 and 20.
    expect(fitColumns([13, undefined, undefined, 8], [0, 30, 20, 0], 100)).toEqual([13, 56, 20, 8]);
  });

  it('gives the room left over to the longest text, wherever it sits', () => {
    // A short chat name first, its long topic second: the topic gets the room.
    expect(fitColumns([13, undefined, undefined, 5], [0, 12, 40, 0], 100)).toEqual([13, 12, 67, 5]);
  });

  it('keeps a short column whole and cuts the long one when room is short', () => {
    // 63 to share: the 12-wide name stays whole, the long title gets the other 51.
    expect(fitColumns([13, undefined, undefined, 5], [0, 12, 90, 0], 84)).toEqual([13, 12, 51, 5]);
  });

  it('cuts two long columns to the same width', () => {
    // 50 to share between texts of 85 and 50.
    expect(fitColumns([13, undefined, undefined, 8], [0, 85, 50, 0], 74)).toEqual([13, 25, 25, 8]);
  });

  it('never goes under the smallest width', () => {
    expect(fitColumns([13, undefined, undefined], [0, 40, 40], 30)).toEqual([13, 8, 8]);
  });

  it('leaves a list with no fitting column alone', () => {
    expect(fitColumns([13, 6], [0, 0], 80)).toEqual([13, 6]);
  });
});
