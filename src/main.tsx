import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/share-tech-mono/400.css';
import App from './App';
import { AvisoActualizacion } from './components/AvisoActualizacion';
import { iniciar_actualizaciones } from './services/actualizacion';
import { iniciar_sentry } from './services/sentry_client';
import './index.css';

void iniciar_sentry(); // desactivado sin DSN, en desarrollo y en pruebas

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <AvisoActualizacion />
  </StrictMode>,
);

// Service worker (PWA instalable y uso sin conexión) y aviso de versiones nuevas: solo en producción y por http(s).
iniciar_actualizaciones();
