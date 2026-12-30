import './ui/tokens.css';
import './ui/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { preloadContent } from './content/load.ts';
import { registerPwa } from './pwa/register.ts';
import { UpdateNotice } from './pwa/UpdateNotice.tsx';
import { createDraftStore } from './storage/draft.ts';
import { createStore } from './storage/store.ts';
import { ErrorBoundary } from './ui/components/ErrorBoundary.tsx';

const store = createStore();
const drafts = createDraftStore();
const pwa = registerPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary notice={<UpdateNotice pwa={pwa} store={store} />}>
      <App store={store} drafts={drafts} pwa={pwa} />
    </ErrorBoundary>
  </StrictMode>,
);

preloadContent();
