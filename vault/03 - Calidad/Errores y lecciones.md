---
tipo: calidad
tags: [calidad, lecciones]
---

# Errores y lecciones

| Qué pasó | Causa | Solución |
|---|---|---|
| 15 pruebas fallaron a la vez | El puerto 5173 lo ocupaba **otra app** y Playwright reutilizó ese servidor | Puerto propio 5273 para las pruebas |
| Clic en Rusia caía fuera del país | Playwright hace clic en el centro de la caja del elemento y Rusia cruza el antimeridiano | Probar con China/Brasil |
| «Impacto confirmado» se interpretaba como *desplegar* | Patrón de «confirmar» demasiado laxo | Exigir «flota» u «objetivo/despliegue» |
| Las casillas se remontaban en cada render | Componente definido **dentro** de otro | `render_row` como función, no componente |
| La suite tardó minutos y falló al azar | WebGL por software + 16 trabajadores + animaciones continuas | Render a demanda y sin sombras en pruebas, movimiento reducido, 6 trabajadores |
| Una prueba de voz fallaba a veces | Dos órdenes casi simultáneas usaban un estado de React antiguo | Esperar a que se aplique la primera |
| El `git push` dio 403 | La credencial activa no era colaboradora del repo | Iniciar sesión con la cuenta correcta; nunca saltarse el PR |
| `memoria.json` cambió sin querer | Una partida real jugada en el servidor de desarrollo | Es un dato legítimo: no se toca ni se sube sin pedirlo |

## Lecciones
1. Probar siempre contra **el servidor propio** del proyecto.
2. Las pruebas con GPU/WebGL deben ser baratas o se vuelven inestables en paralelo.
3. Medir antes de afirmar: el audio se midió con un analizador, el 3D con capturas.
4. Las funciones del motor deben rechazar lo inválido sin gastar el turno.

Ver [[Pruebas]].
