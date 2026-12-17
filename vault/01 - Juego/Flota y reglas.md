---
tipo: juego
tags: [juego, reglas]
---

# Flota y reglas

Tablero de **10×10**: columnas **A–J**, filas **1–10**. Cada bando tiene 5 buques (17 casillas en total):

| Buque | Casillas | id interno |
|---|---:|---|
| Portaaviones | 5 | `carrier` |
| Acorazado | 4 | `battleship` |
| Crucero | 3 | `cruiser` |
| Submarino | 3 | `submarine` |
| Destructor | 2 | `destroyer` |

## Reglas
- Los buques van en línea recta, horizontal o vertical, dentro del tablero y sin solaparse (pueden ir pegados).
- Un disparo a una casilla ocupada es **impacto**; a una libre, **agua**. Cuando todas las casillas de un buque están alcanzadas, queda **hundido**.
- No se puede disparar dos veces a la misma casilla (no gasta el turno).
- Gana quien hunde toda la flota rival. Un disparo = un turno, salvo con [[Potenciadores - Ráfaga]].
- Los estados de casilla que ve el jugador: sin explorar, agua, impacto, hundido y (solo en la flota propia) barco. En el radar enemigo un buque solo se revela **cuando se hunde**, y entonces se dibuja **en llamas** ([[Flota 3D]]).

Código: `src/engine/board.ts`, `src/engine/fleet.ts` → [[Motor del juego]].
