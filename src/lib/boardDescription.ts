/**
 * Splits a feature's board description into the cards the D&D Overview
 * shows. The server hands the text over in one small markup whether the
 * board stored markdown or HTML (server/board-text.ts): a line that is only
 * a `**bold**` run is a heading, `- ` lines are bullets, two spaces in per
 * nested level.
 *
 * Headings: when the author numbered some of them ("1. Executive Summary"),
 * only the numbered ones start a card, and each plain bold line between them
 * starts a part inside that card ("Action 1: Start Migration"): a fold-out
 * that holds everything up to the next bold line. Otherwise every heading
 * starts a card.
 */

export interface DescItem { text: string; kids: string[] }

export type DescBlock =
  | { kind: 'para'; lines: string[] }
  | { kind: 'list'; items: DescItem[] }
  | { kind: 'group'; title: string; blocks: DescBlock[] };

export interface DescSection { heading: string | null; blocks: DescBlock[] }

/** A line that is exactly one **bold** run is a heading. */
const HEADER = /^\*\*([^*]+?)\*\*:?$/;
const NUMBERED = /^\d+[.)]\s+/;
const BULLET = /^([ \t]*)[-*]\s+(.*)$/;

export function parseDescription(text: string): DescSection[] {
  const headingOf = (line: string) => line.trim().match(HEADER)?.[1].trim() ?? null;
  const numbered = text.split('\n').some(l => NUMBERED.test(headingOf(l) ?? ''));

  const sections: DescSection[] = [];
  let cur: DescSection = { heading: null, blocks: [] };
  // Where new blocks go: the open part inside the card, or the card itself.
  let into: DescBlock[] = cur.blocks;
  let para: string[] = [];
  let items: DescItem[] = [];

  const flushPara = () => { if (para.length) { into.push({ kind: 'para', lines: para }); para = []; } };
  const flushList = () => { if (items.length) { into.push({ kind: 'list', items }); items = []; } };
  const pushSection = () => { if (cur.heading !== null || cur.blocks.length) sections.push(cur); };

  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '') { flushPara(); continue; } // a blank ends a paragraph, keeps a list open
    const heading = headingOf(line);
    if (heading !== null) {
      flushPara(); flushList();
      if (!numbered || NUMBERED.test(heading)) {
        pushSection();
        // Drop the author's "N." — each topic is its own card, the number is noise.
        cur = { heading: heading.replace(NUMBERED, ''), blocks: [] };
        into = cur.blocks;
      } else {
        const group: DescBlock = { kind: 'group', title: heading, blocks: [] };
        cur.blocks.push(group);
        into = group.blocks;
      }
      continue;
    }
    const bullet = raw.match(BULLET);
    if (bullet) {
      flushPara();
      const indent = bullet[1].replace(/\t/g, '  ').length;
      const last = items[items.length - 1];
      if (indent >= 2 && last) last.kids.push(bullet[2].trim());
      else items.push({ text: bullet[2].trim(), kids: [] });
      continue;
    }
    flushList(); para.push(line);
  }
  flushPara(); flushList(); pushSection();
  return sections;
}

/**
 * How one bullet shows: as its own fold-out row with a label (when it reads
 * "**Label:** text", or has bullets under it), or as a plain row. Null label
 * means a plain row.
 */
export function bulletParts(item: DescItem): { label: string | null; body: string } {
  // Only a bold run that ends in a colon is a label; "**never** added" is just bold.
  const m = item.text.match(/^\*\*(.+?)(?::\*\*|\*\*:)\s*(.*)$/s);
  if (m && (m[2] !== '' || item.kids.length > 0)) return { label: m[1], body: m[2] };
  if (item.kids.length > 0) return { label: item.text.replace(/:$/, ''), body: '' };
  return { label: null, body: item.text };
}
