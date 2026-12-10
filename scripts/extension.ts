/**
 * `sprintomatic extension`: puts the browser extension in a folder that
 * stays put (~/.sprintomatic/extension) and says how to add it to Chrome or
 * Edge. A copy, because an npx install lives in a cache folder that can go
 * away, and the browser loads the extension from its folder every start.
 *
 * Run it again after an update, then press the extension's reload arrow.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataDir } from '../server/data-dir';

// scripts/ when run from the repo, dist-node/ when installed: the package is one up.
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const from = join(root, 'extension');
const to = join(dataDir(), 'extension');

if (!existsSync(join(from, 'dist', 'board.js'))) {
  process.stderr.write('The extension is not built yet. In the sprintomatic folder, run: npm run build:extension\n');
  process.exit(1);
}

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const part of ['manifest.json', 'panel.html', 'icons', 'dist']) cpSync(join(from, part), join(to, part), { recursive: true });

// The extension carries the same version as the package, so an update shows.
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
const manifest = JSON.parse(readFileSync(join(to, 'manifest.json'), 'utf8')) as { version: string };
writeFileSync(join(to, 'manifest.json'), `${JSON.stringify({ ...manifest, version }, null, 2)}\n`);

let copied = false;
if (process.platform === 'darwin') {
  try { execFileSync('pbcopy', { input: to }); copied = true; } catch { /* no clipboard: the path is printed anyway */ }
}
const shown = to.replace(homedir(), '~');

process.stdout.write(`The sprintomatic browser extension is ready in ${shown}

Add it to Chrome or Edge once:
  1. Open chrome://extensions (in Edge: edge://extensions)
  2. Turn on "Developer mode"
  3. Click "Load unpacked" and pick that folder.${copied ? `
     The folder's path is copied: in the file window press Cmd+Shift+G and paste.` : ''}
  4. Pin the sprintomatic button to the toolbar.

The button opens your sprint in the side panel. A number on it means chats wait
for you. On an Azure DevOps work item, a box in the corner shows the time and
the chats' notes on it. Both need the dashboard running on this computer.

After an update: run this again, then press the reload arrow on the extension.
`);
