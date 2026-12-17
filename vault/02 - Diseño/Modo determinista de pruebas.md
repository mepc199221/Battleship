---
tipo: diseño
tags: [diseño, pruebas]
---

# Modo determinista de pruebas

`?test_mode=true` (o `window.__BATTLESHIP_TEST_MODE__`) hace el juego reproducible para las [[Pruebas]]:

- **Flota enemiga fija:** Portaaviones A1–E1, Acorazado A3–D3, Crucero A5–C5, Submarino A7–C7, Destructor A9–B9.
- **Flota del jugador fija:** Portaaviones J1–J5, Acorazado H1–H4, Crucero F1–F3, Submarino F6–F8, Destructor H6–H7.
- IA con semilla fija y turno enemigo de 60 ms.
- La voz sintética no suena: cada frase se guarda en `window.__battleship_spoken__`.
- Sin dibujo continuo del 3D, sin sombras y sin animación del mar.

| Parámetro | Efecto |
|---|---|
| `&memoria=on` | activa la memoria (las pruebas simulan la API con `page.route`) |
| `&musica=on` | la música arranca sola |
| `&confirmar=on` | las órdenes de voz piden confirmación |
| `&arsenal=on` | las ráfagas se guardan entre partidas |

En modo de prueba, el despliegue del jugador y del versus empieza con la flota fija ya colocada.
