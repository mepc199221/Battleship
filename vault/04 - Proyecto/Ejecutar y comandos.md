---
tipo: proyecto
tags: [proyecto, comandos]
---

# Ejecutar y comandos

```bash
npm install
npx playwright install chromium   # una sola vez
npm run dev                        # http://localhost:5173 (cambia de puerto si está ocupado)
npm run build                      # tsc -b && vite build
npm run typecheck
npm run test:e2e                   # toda la suite (E2E + unitarias)
npm run test:e2e:ui
npm run memoria:resumen            # | validar | consolidar | reiniciar -- --confirmar
npm run vault:bitacora             # regenera la bitácora de esta bóveda
```

Usa **Chrome o Edge** para el control por voz. Las pruebas usan el puerto **5273** ([[Errores y lecciones]]).

Estructura y principios: [[Arquitectura]]. Memoria: [[Memoria y aprendizaje]].
