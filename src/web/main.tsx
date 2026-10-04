import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initCube } from '@shared/cube';
import './i18n';
import App from './App';
import './index.css';

void initCube().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
