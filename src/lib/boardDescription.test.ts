import { describe, expect, it } from 'vitest';
import { bulletParts, parseDescription } from './boardDescription';

describe('parseDescription', () => {
  it('starts a card at each heading and drops the author numbers', () => {
    const s = parseDescription('Intro.\n\n**1. Summary**\n\nText.\n\n**2. Use cases**\n\n- a\n- b');
    expect(s.map(x => x.heading)).toEqual([null, 'Summary', 'Use cases']);
    expect(s[2].blocks).toEqual([{ kind: 'list', items: [{ text: 'a', kids: [] }, { text: 'b', kids: [] }] }]);
  });

  it('with numbered headings, each plain bold line starts a part that holds what follows', () => {
    const s = parseDescription('**1. Requirements**\n\nLead.\n\n**Action 1: Start**\n\n- step\n\nNote.\n\n**Action 2: Finish**\n\n**2. Questions**\n\n- why');
    expect(s.map(x => x.heading)).toEqual(['Requirements', 'Questions']);
    expect(s[0].blocks).toEqual([
      { kind: 'para', lines: ['Lead.'] },
      { kind: 'group', title: 'Action 1: Start', blocks: [
        { kind: 'list', items: [{ text: 'step', kids: [] }] },
        { kind: 'para', lines: ['Note.'] },
      ] },
      { kind: 'group', title: 'Action 2: Finish', blocks: [] },
    ]);
    expect(s[1].blocks).toEqual([{ kind: 'list', items: [{ text: 'why', kids: [] }] }]);
  });

  it('without numbered headings, every bold line is a card', () => {
    const s = parseDescription('**Goals**\n\nShip.\n\n**Risks**\n\nTime.');
    expect(s.map(x => x.heading)).toEqual(['Goals', 'Risks']);
  });

  it('puts indented bullets under the bullet above them', () => {
    const [sec] = parseDescription('- **Inputs:**\n  - A repo.\n  - A team.\n- Done.');
    expect(sec.blocks).toEqual([{ kind: 'list', items: [
      { text: '**Inputs:**', kids: ['A repo.', 'A team.'] },
      { text: 'Done.', kids: [] },
    ] }]);
  });
});

describe('bulletParts', () => {
  it('a "**Label:** text" bullet gets a label', () => {
    expect(bulletParts({ text: '**Source:** the template repo.', kids: [] })).toEqual({ label: 'Source', body: 'the template repo.' });
  });

  it('a bullet with bullets under it gets a label even without bold', () => {
    expect(bulletParts({ text: 'Steps:', kids: ['one'] })).toEqual({ label: 'Steps', body: '' });
    expect(bulletParts({ text: '**Inputs:**', kids: ['one'] })).toEqual({ label: 'Inputs', body: '' });
  });

  it('a bold word that is not a label stays a plain row', () => {
    expect(bulletParts({ text: '**Never** changed.', kids: [] })).toEqual({ label: null, body: '**Never** changed.' });
    expect(bulletParts({ text: '**Inputs:**', kids: [] })).toEqual({ label: null, body: '**Inputs:**' });
  });
});
