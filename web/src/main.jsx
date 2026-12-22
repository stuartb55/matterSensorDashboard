import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './theme.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// A page left open across a deploy asks for chunks the new build has replaced.
// Reloading picks up the new build; at most once a minute, so a chunk that
// really can't be fetched doesn't turn into a reload loop.
window.addEventListener('vite:preloadError', () => {
  try {
    const last = Number(sessionStorage.getItem('chunk-reload')) || 0;
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem('chunk-reload', String(Date.now()));
  } catch {
    return; // no storage to count with, so don't risk a loop
  }
  window.location.reload();
});

// Service worker caches the app shell so the dashboard opens instantly and
// still renders (with a connection notice) when the tailnet is unreachable.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* offline support is optional — never block the app on it */
    });
  });
}
