import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/share-tech-mono/400.css';
import App from './App';
import { IdiomaProvider, preparar_idioma } from './i18n/contexto';
import { AvisoActualizacion } from './components/AvisoActualizacion';
import { iniciar_actualizaciones } from './services/actualizacion';
import { iniciar_sentry } from './services/sentry_client';
import './index.css';

void iniciar_sentry(); // desactivado sin DSN, en desarrollo y en pruebas

// El diccionario del idioma de esta visita se descarga antes de pintar: así no hay parpadeo de idioma.
void preparar_idioma().then((inicial) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <IdiomaProvider inicial={inicial}>
        <App />
        <AvisoActualizacion />
      </IdiomaProvider>
    </StrictMode>,
  );
});

// Service worker (PWA instalable y uso sin conexión) y aviso de versiones nuevas: solo en producción y por http(s).
iniciar_actualizaciones();
