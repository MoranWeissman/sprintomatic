/**
 * The two looks of the terminal app. The calm one is the main look (soft
 * purple, colour means the state, like the dashboard). `t` switches to the
 * green one: the same screen in old green-computer colours.
 *
 * Colour always says the state, never decoration: in work, stuck, not
 * started, done. The word is always there too.
 */
export interface Theme {
  name: 'calm' | 'green';
  bg: string;
  ink: string;
  dim: string;
  accent: string;
  line: string;
  warn: string;
  bar: string;
  /** The cursor bar: the row the arrows are on. */
  sel: string;
  /** Text and background of each state's tag. */
  state: Record<'going' | 'waiting' | 'blocked' | 'done', { fg: string; bg: string }>;
  /** Colours of the robot's pixels, by the letter in ROBOT. */
  robot: Record<string, string>;
}

export const CALM: Theme = {
  name: 'calm',
  bg: '#0f1117', ink: '#e5e7eb', dim: '#8b90a0', accent: '#a78bfa', line: '#2d3140', warn: '#fbbf24', bar: '#1a1d27', sel: '#3b3363',
  state: {
    going: { fg: '#4ade80', bg: '#13301f' },
    waiting: { fg: '#9aa0ae', bg: '#1f2330' },
    blocked: { fg: '#f87171', bg: '#3a1515' },
    done: { fg: '#6b7280', bg: '#0f1117' },
  },
  robot: { o: '#fb923c', '|': '#9ca3af', W: '#f3f4f6', k: '#1e293b', c: '#22d3ee', g: '#9ca3af', m: '#6b7280' },
};

export const GREEN: Theme = {
  name: 'green',
  bg: '#010a03', ink: '#3dff6e', dim: '#1f9a44', accent: '#3dff6e', line: '#0f4a22', warn: '#b6ff3d', bar: '#062a12', sel: '#145c2b',
  state: {
    going: { fg: '#010a03', bg: '#3dff6e' },
    waiting: { fg: '#1f9a44', bg: '#062a12' },
    // Stuck is the brightest thing on the green screen.
    blocked: { fg: '#010a03', bg: '#b6ff3d' },
    done: { fg: '#1f9a44', bg: '#010a03' },
  },
  robot: { o: '#b6ff3d', '|': '#1f9a44', W: '#3dff6e', k: '#03200b', c: '#b6ff3d', g: '#1f9a44', m: '#0f4a22' },
};

/** The sprintomatic robot, one letter per pixel ("." is empty). Two pixel
 *  rows make one row of text, so it is 18 wide and 6 rows tall on screen. */
export const ROBOT = [
  '........oo........',
  '........||........',
  '....WWWWWWWWWW....',
  '...WWWWWWWWWWWW...',
  '..WWkkkkkkkkkkWW..',
  '.gWkkcckkkkcckkWg.',
  '.gWkkcckkkkcckkWg.',
  '..WWkkkkkkkkkkWW..',
  '..WWWWWWWWWWWWWW..',
  '...WWWmmmmmmWWW...',
  '....WWWWWWWWWW....',
  '......gggggg......',
];

/** One cell of the robot: a half-block character with its two colours. */
export interface Cell { ch: string; fg?: string; bg?: string }

/** The robot as rows of cells, in a theme's colours. */
export function robotRows(theme: Theme): Cell[][] {
  const rows: Cell[][] = [];
  for (let r = 0; r < ROBOT.length; r += 2) {
    const row: Cell[] = [];
    for (let i = 0; i < ROBOT[r].length; i++) {
      const top = theme.robot[ROBOT[r][i]];
      const bottom = theme.robot[ROBOT[r + 1][i]];
      if (!top && !bottom) row.push({ ch: ' ' });
      else if (!top) row.push({ ch: '▄', fg: bottom });
      else if (!bottom) row.push({ ch: '▀', fg: top });
      else row.push({ ch: '▀', fg: top, bg: bottom });
    }
    rows.push(row);
  }
  return rows;
}

/** Big block digits, 3 rows tall, for the timer. */
const DIGITS: Record<string, [string, string, string]> = {
  '0': ['█▀█', '█ █', '▀▀▀'], '1': ['▀█ ', ' █ ', '▀▀▀'], '2': ['▀▀█', '█▀▀', '▀▀▀'], '3': ['▀▀█', ' ▀█', '▀▀▀'],
  '4': ['█ █', '▀▀█', '  ▀'], '5': ['█▀▀', '▀▀█', '▀▀▀'], '6': ['█▀▀', '█▀█', '▀▀▀'], '7': ['▀▀█', '  █', '  ▀'],
  '8': ['█▀█', '█▀█', '▀▀▀'], '9': ['█▀█', '▀▀█', '▀▀▀'], h: ['█  ', '█▀█', '▀ ▀'], m: ['     ', '█▀█▀█', '▀ ▀ ▀'], ' ': [' ', ' ', ' '],
};

/** "1h 05m" as three rows of block characters. */
export function bigText(s: string): [string, string, string] {
  const chars = [...s].filter(c => c in DIGITS);
  return [0, 1, 2].map(r => chars.map(c => DIGITS[c][r]).join(' ')) as [string, string, string];
}
