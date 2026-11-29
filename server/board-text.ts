/**
 * A feature's description on the board comes in one of two shapes: markdown
 * (when the board's editor is set to markdown) or HTML (the default rich
 * editor). The D&D Overview reads one small markup either way: `**bold**`,
 * `- bullets` (two spaces in per nested level), `` `code` ``, `~~struck~~`
 * and `![alt](url)` images. A line that is only a `**bold**` run is a
 * heading.
 *
 * Markdown already is that markup. HTML gets turned into it here, so a
 * feature written in the rich editor gets the same cards as one written in
 * markdown, instead of one long wall of text.
 */
/** Tags that mean the text is HTML and not markdown. */
const HTML_TAG = /<\/?(p|div|br|b|strong|i|em|u|ul|ol|li|h[1-6]|span|table|tr|td|th|img|code|pre|a|s|strike|del|blockquote)\b[^>]*>/i;

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+[0-9]*);/gi, (whole, name: string) => {
    const lower = name.toLowerCase();
    if (lower in ENTITIES) return ENTITIES[lower];
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(Number(lower.slice(1)));
    return whole;
  });
}

/** Wrap a run in a mark, keeping its outer spaces outside the mark, so
 *  "a <b>Mirror </b>keeps" becomes "a **Mirror** keeps". */
function wrap(inner: string, mark: string): string {
  const lead = inner.match(/^\s*/)![0];
  const trail = inner.match(/\s*$/)![0];
  const core = inner.trim();
  if (core === '') return inner === '' ? '' : ' ';
  return `${lead}${mark}${core}${mark}${trail}`;
}

function attr(tag: string, name: string): string {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : '';
}

/** Rich-editor HTML → the small markup described at the top of the file. */
export function htmlToMarkup(html: string): string {
  let s = html.replace(/\r/g, '');
  // In HTML a source line break is just a space.
  s = s.replace(/\s*\n\s*/g, ' ');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<img\b[^>]*>/gi, tag => {
    const src = attr(tag, 'src');
    return src ? `![${attr(tag, 'alt')}](${src})` : '';
  });
  // A heading's own bold tags would double up with ours.
  s = s.replace(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_w, inner: string) => {
    const text = inner.replace(/<\/?(b|strong)\b[^>]*>/gi, '');
    return `\n\n${wrap(text, '**').trim()}\n\n`;
  });
  // Innermost first, so a bold run inside a bold run does not break.
  for (let i = 0; i < 3; i++) {
    s = s.replace(/<(b|strong)\b[^>]*>((?:(?!<\/?(?:b|strong)\b)[\s\S])*?)<\/\1>/gi, (_w, _t, inner: string) => wrap(inner, '**'));
  }
  s = s.replace(/<(s|strike|del)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_w, _t, inner: string) => wrap(inner, '~~'));
  s = s.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_w, inner: string) => wrap(inner.replace(/<[^>]+>/g, ''), '`'));

  // Lists: each item on its own line, two spaces in per nested level.
  let depth = 0;
  s = s.replace(/<(\/?)(ul|ol|li)\b[^>]*>/gi, (_w, close: string, tag: string) => {
    const t = tag.toLowerCase();
    if (t === 'li') return close ? '\n' : `\n${'  '.repeat(Math.max(0, depth - 1))}- `;
    depth = Math.max(0, depth + (close ? -1 : 1));
    return '\n';
  });

  s = s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|blockquote|pre|table|thead|tbody)\b[^>]*>/gi, '\n\n')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '  ')
    .replace(/<[^>]+>/g, '');
  s = decodeEntities(s);

  const lines = s.split('\n').map(line => {
    const indent = line.match(/^ */)![0];
    const body = line.slice(indent.length).replace(/[ \t ]+/g, ' ').trimEnd();
    // Only a bullet keeps its indent; it says how deep the bullet sits.
    return /^- /.test(body) ? indent + body : body.trimStart();
  });
  // An empty bullet (the board's editor leaves some) says nothing.
  const kept = lines
    .filter(line => !/^\s*-\s*$/.test(line))
    .filter((line, i, all) => !(line === '' && all[i - 1] === ''));
  const isBullet = (line: string | undefined) => line !== undefined && /^\s*- /.test(line);
  // Each item sat in its own tags, so a blank line splits every pair of
  // bullets. One list reads as one block.
  return kept
    .filter((line, i) => !(line === '' && isBullet(kept[i - 1]) && isBullet(kept[i + 1])))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Board markdown → the same markup: `## Title` becomes a bold heading
 *  line, `*` and `+` bullets become `-`, and the indent of a nested bullet
 *  stays (a tab counts as two spaces). */
export function markdownToMarkup(md: string): string {
  return decodeEntities(md.replace(/\r/g, ''))
    .split('\n')
    .map(line => {
      const indent = line.match(/^[ \t]*/)![0].replace(/\t/g, '  ');
      const body = line.trim();
      const heading = body.match(/^#{1,6}\s+(.+?)\s*#*$/);
      if (heading) return `**${heading[1].replace(/\*\*/g, '')}**`;
      const bullet = body.match(/^[-*+]\s+(.*)$/);
      if (bullet) return `${indent}- ${bullet[1]}`;
      return body;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The board's description, in the markup the Overview reads. Undefined when empty. */
export function boardTextToMarkup(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const out = HTML_TAG.test(raw) ? htmlToMarkup(raw) : markdownToMarkup(raw);
  return out || undefined;
}
