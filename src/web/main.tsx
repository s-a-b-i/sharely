import { lazy, StrictMode, Suspense, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { Loader } from '../ui/bits';
import { Landing } from './landing';
import { NotFound } from './NotFound';
import { Privacy } from './Privacy';
import { useRoute } from './nav';
import '../ui/theme.css';

// The app (connection engine, PeerJS) is loaded only when /app is opened, so the home page stays small and fast.
const load = () => import('./app');
const LaterApp = lazy(load);
/** The app once it is loaded. Shown directly then: React holds a lazy part back for a third of a second. */
let ready: ComponentType | null = null;

// Old links (/app.html) and invite links on the home page (#c=CODE, from QR codes) go to the app.
if (/\/app\.html$/.test(location.pathname) || /[#&]c=/.test(location.hash)) history.replaceState(null, '', `/app${location.search}${location.hash}`);

function Router() {
  const route = useRoute();
  if (route === 'app') {
    const WebApp = ready ?? LaterApp;
    return (
      <Suspense
        fallback={
          <div className="grid min-h-screen place-items-center bg-alt dark:bg-page">
            <Loader />
          </div>
        }
      >
        <WebApp />
      </Suspense>
    );
  }
  if (route === 'privacy') return <Privacy />;
  if (route === 'missing') return <NotFound />;
  return <Landing />;
}

// Warm the app chunk once the home page is idle, so "Open the app" feels instant.
const idle = (window as Window & { requestIdleCallback?: (fn: () => void) => void }).requestIdleCallback ?? ((fn: () => void) => setTimeout(fn, 1500));
idle(() => void load().then((m) => (ready = m.default)));

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Router />
  </StrictMode>,
);
