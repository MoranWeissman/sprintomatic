/**
 * Draws the terminal app's screen by changed rows only.
 *
 * Ink rubs out the whole screen and writes every row again on each change,
 * even when only the cursor bar moved one row. On a big window that is a lot
 * of text for nothing, and iTerm runs its triggers on all of it: enough that it
 * puts a "this session's triggers are pretty slow" bar over the top rows.
 *
 * This sits between Ink and the terminal. It remembers what each row shows and
 * writes only the rows that changed, each at its own place on the screen.
 */
import { EventEmitter } from 'node:events';

// What Ink writes before a frame to rub out the last one: erase the row, go up,
// go to the first column, or clear the screen and go to the top.
// eslint-disable-next-line no-control-regex
const RUB_OUT = /^(?:\x1b\[(?:2K|\d*A|G|2J|3J|H))+/;

/** What to write so the screen goes from the rows in `shown` to the frame in `data`. */
export function frameDiff(shown: readonly string[], data: string): { rows: string[]; out: string } {
  const body = data.replace(RUB_OUT, '').replace(/\n$/, '');
  const rows = body.split('\n');
  let out = '';
  for (let i = 0; i < Math.max(rows.length, shown.length); i++) {
    const row = rows[i] ?? '';
    if (row === (shown[i] ?? '')) continue;
    out += `\x1b[${i + 1};1H\x1b[0m\x1b[2K${row}`;
  }
  return { rows, out };
}

/** A stand-in for the terminal that Ink writes to; it passes on only the changes. */
export class DiffScreen extends EventEmitter {
  readonly isTTY = true;
  private shown: string[] = [];

  constructor(private readonly out: NodeJS.WriteStream) {
    super();
    out.on('resize', () => {
      // The terminal may have moved its rows around: start again from a clean screen.
      this.shown = [];
      out.write('\x1b[0m\x1b[2J');
      this.emit('resize');
    });
  }

  get columns(): number { return this.out.columns; }
  get rows(): number { return this.out.rows; }

  write(data: string | Uint8Array): boolean {
    const d = frameDiff(this.shown, typeof data === 'string' ? data : Buffer.from(data).toString());
    this.shown = d.rows;
    if (d.out) this.out.write(d.out);
    return true;
  }
}
