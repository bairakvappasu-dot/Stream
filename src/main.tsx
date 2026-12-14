import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installDiagnosticsListeners } from './lib/health';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import App from './App.tsx';
import './index.css';

installDiagnosticsListeners();

// Clear any stale Service Workers / Workbox caches in dev preview so changes take effect immediately
if (typeof window !== 'undefined' && import.meta.env.DEV && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) {
      void reg.unregister();
    }
  });
  if ('caches' in window) {
    void caches.keys().then((keys) => {
      for (const k of keys) {
        void caches.delete(k);
      }
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
