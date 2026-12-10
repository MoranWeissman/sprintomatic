/**
 * How wide each column of a list is. A column with a set width keeps it. The
 * others take the room their longest text needs. When there isn't enough
 * room, the longest ones give up room first, so a short column stays whole.
 * Room left over goes to the one with the longest text: the main one. Pure.
 *
 *   fixed    the set width of each column, or undefined for one that fits its text
 *   natural  how wide each column's longest text is (its title counts too)
 *   inner    the room inside the box; columns have one space between them
 */
export function fitColumns(fixed: (number | undefined)[], natural: number[], inner: number, min = 8): number[] {
  const out = fixed.map(w => w ?? 0);
  const flex = fixed.flatMap((w, i) => (w == null ? [i] : []));
  if (flex.length === 0) return out;
  let room = inner - out.reduce((a, b) => a + b, 0) - (fixed.length - 1);
  const want = flex.map(i => Math.max(min, natural[i] ?? 0));
  // Shortest first: each takes what it needs, up to a fair share of what is left.
  let left = flex.length;
  for (const k of [...want.keys()].sort((a, b) => want[a] - want[b])) {
    const w = Math.max(min, Math.min(want[k], Math.floor(room / left)));
    out[flex[k]] = w;
    room -= w;
    left--;
  }
  if (room > 0) out[flex[want.indexOf(Math.max(...want))]] += room;
  return out;
}
