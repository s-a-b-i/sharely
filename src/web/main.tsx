import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { DownloadPage } from './download';
import { useRoute } from './nav';
import './web.css';

// The app is the home page. Its code (engine, PeerJS) is a separate chunk so /download stays small.
const WebApp = lazy(() => import('./app'));

// Old addresses (/app, /app.html) now live at the home page; invite links (#c=CODE) keep their hash.
if (/^\/app(\.html)?\/?$/.test(location.pathname)) history.replaceState(null, '', `/${location.search}${location.hash}`);

function Router() {
  const route = useRoute();
  if (route === 'download') return <DownloadPage />;
  return (
    <Suspense fallback={<div className="min-h-screen bg-alt dark:bg-page" />}>
      <WebApp />
    </Suspense>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Router />
  </StrictMode>,
);
