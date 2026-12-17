import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { extensionClient } from '../extension/client';
import { AppPage } from '../ui/AppPage';
import { ClientContext } from '../ui/client';
import './index.css';

const client = extensionClient();
const to = new URLSearchParams(location.search).get('to') ?? undefined;
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ClientContext.Provider value={client}>
      <AppPage initialTo={to} />
    </ClientContext.Provider>
  </StrictMode>,
);
