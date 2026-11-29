import { describe, expect, it } from 'vitest';
import { boardTextToMarkup, htmlToMarkup, markdownToMarkup } from './board-text';

describe('htmlToMarkup', () => {
  it('turns a bold-only paragraph into a heading line', () => {
    expect(htmlToMarkup('<p><b>1. Summary</b> </p><p>Teams move <b>Mirror </b>repos.</p>'))
      .toBe('**1. Summary**\n\nTeams move **Mirror** repos.');
  });

  it('turns h1-h6 into heading lines without doubled bold', () => {
    expect(htmlToMarkup('<h2><strong>Goals</strong></h2><div>Ship it.</div>')).toBe('**Goals**\n\nShip it.');
  });

  it('keeps bullets, nested two spaces in, as one block', () => {
    const html = `<ul>
      <li><b>Inputs:</b>
        <ul><li>A repo. </li><li>A team. </li></ul> </li>
      <li>Never changed. </li>
    </ul>`;
    expect(htmlToMarkup(html)).toBe('- **Inputs:**\n  - A repo.\n  - A team.\n- Never changed.');
  });

  it('keeps code, struck text and images, and decodes entities', () => {
    expect(htmlToMarkup('<p>Set <code>mode: on</code> &amp; <s>old</s> &quot;new&quot;&#39;s</p>'))
      .toBe('Set `mode: on` & ~~old~~ "new"\'s');
    expect(htmlToMarkup('<p><img src="https://example.test/a.png" alt="flow"></p>'))
      .toBe('![flow](https://example.test/a.png)');
  });

  it('drops empty bold runs and empty bullets', () => {
    expect(htmlToMarkup('<p>a<b> </b>b</p><ul><li> </li><li>x</li></ul>')).toBe('a b\n\n- x');
  });
});

describe('markdownToMarkup', () => {
  it('keeps the markdown, turns # headings into bold lines and keeps nesting', () => {
    expect(markdownToMarkup('## Goals\n\n* one\n    + two\n\ttab\n&quot;q&quot;'))
      .toBe('**Goals**\n\n- one\n    - two\ntab\n"q"');
  });
});

describe('boardTextToMarkup', () => {
  it('picks the path by whether the text has HTML tags', () => {
    expect(boardTextToMarkup('**1. Summary**\n\n- a')).toBe('**1. Summary**\n\n- a');
    expect(boardTextToMarkup('<p><b>1. Summary</b></p><ul><li>a</li></ul>')).toBe('**1. Summary**\n\n- a');
  });

  it('is undefined for empty text', () => {
    expect(boardTextToMarkup(undefined)).toBeUndefined();
    expect(boardTextToMarkup('<p> </p>')).toBeUndefined();
  });
});
