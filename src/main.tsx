import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// Register Service Worker only in production builds over HTTPS (or localhost)
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (window.location.protocol === 'https:' || isLocalhost) {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/' })
          .then((registration) => {
            registration.update().catch(() => {});
          })
          .catch(() => {
            // Silently ignore registration issues (e.g., restricted preview iframes)
          });
      });
    }
  } else {
    // In dev/preview environments, remove any previously registered SW & caches so edits appear immediately.
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => {
        reg.unregister().catch(() => {});
      });
    });
    if ('caches' in window) {
      caches.keys().then((keys) => {
        keys.forEach((key) => {
          caches.delete(key).catch(() => {});
        });
      });
    }
  }
}
