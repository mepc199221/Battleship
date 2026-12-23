import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/share-tech-mono/400.css';
import App from './App';
import { iniciar_sentry } from './services/sentry_client';
import './index.css';

void iniciar_sentry(); // desactivado sin DSN, en desarrollo y en pruebas

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service worker (PWA instalable y uso sin conexión): solo en producción y por http(s), nunca en file:// ni en el servidor de desarrollo.
if (import.meta.env.PROD && 'serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}
