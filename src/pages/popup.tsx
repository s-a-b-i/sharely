import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { extensionClient } from '../extension/client';
import { ClientContext } from '../ui/client';
import { DialogProvider } from '../ui/Dialog';
import { Popup } from '../ui/Popup';
import '../ui/theme.css';

const client = extensionClient();
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ClientContext.Provider value={client}>
      <DialogProvider>
        <Popup />
      </DialogProvider>
    </ClientContext.Provider>
  </StrictMode>,
);
