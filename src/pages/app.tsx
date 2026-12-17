import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { extensionClient } from '../extension/client';
import { AppPage } from '../ui/AppPage';
import { ClientContext } from '../ui/client';
import { DialogProvider } from '../ui/Dialog';
import '../ui/theme.css';

// The extension's full page: the same screen as the website's app, run by the extension's background engine.
const client = extensionClient();
const to = new URLSearchParams(location.search).get('to') ?? undefined;
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ClientContext.Provider value={client}>
      <DialogProvider>
        <AppPage initialTo={to} />
      </DialogProvider>
    </ClientContext.Provider>
  </StrictMode>,
);
