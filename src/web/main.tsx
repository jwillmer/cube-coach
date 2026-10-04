import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { initCube } from '@shared/cube';
import './i18n';
import App from './App';
import './index.css';

// Installed app: when a new version is published, switch to it right away (reloads the page)
// instead of showing the cached old one until the app is opened a second time.
registerSW({
  immediate: true,
  // Look for a new version every minute and whenever the app comes back to the front, so an
  // open tab or an installed app picks up a publish without a manual cache clear.
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => void registration.update().catch(() => undefined);
    window.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
  },
});

void initCube().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
