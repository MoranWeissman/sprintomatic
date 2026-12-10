/**
 * The side panel page. It shows the dashboard's own /panel page in a frame,
 * so the panel changes with the dashboard and the extension never needs an
 * update for it. When the dashboard is down it says so and checks again.
 */
import { BASE } from './rules';

const frame = document.getElementById('frame') as HTMLIFrameElement;
const off = document.getElementById('off') as HTMLElement;

async function up(): Promise<boolean> {
  try {
    return (await fetch(`${BASE}/api/health`, { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}

async function check(): Promise<void> {
  const ok = await up();
  if (ok && frame.hidden) frame.src = `${BASE}/panel`;
  if (!ok) frame.removeAttribute('src');
  frame.hidden = !ok;
  off.hidden = ok;
}

void check();
setInterval(() => void check(), 10_000);
