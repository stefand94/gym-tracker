import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { trackVisualViewport } from './lib/viewport';
import { StoreProvider } from './state/store';
import { watchForUpdates } from './state/useAppUpdate';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import './styles/index.css';

trackVisualViewport();
watchForUpdates();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <StoreProvider>
        <HashRouter>
          <App />
        </HashRouter>
      </StoreProvider>
    </ErrorBoundary>
  </StrictMode>,
);
