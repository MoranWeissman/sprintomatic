import { Dashboard } from './components/Dashboard';
import { Panel } from './components/Panel';

export default function App() {
  // /panel is the narrow page the browser extension shows in its side panel.
  if (window.location.pathname.replace(/\/$/, '') === '/panel') return <Panel />;
  return <Dashboard />;
}
