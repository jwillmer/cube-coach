import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { initCube } from '@shared/cube';
import './i18n';
import App from './App';
import './index.css';

// Installed app: when a new version is published, switch to it right away (reloads the page)
// instead of showing the cached old one until the app is opened a second time.
registerSW({ immediate: true });

void initCube().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
