import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { memoria_plugin } from './scripts/memoria_plugin';

export default defineConfig({
  // Rutas relativas: sirven igual desde file:// (Electron), Capacitor y GitHub Pages (/Battleship/).
  base: './',
  plugins: [react(), memoria_plugin()],
  server: { port: 5173 },
  preview: { port: 4173 },
});
