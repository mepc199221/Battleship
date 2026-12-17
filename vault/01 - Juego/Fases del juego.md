---
tipo: juego
tags: [juego, fases]
---

# Fases del juego

## Fase 1 · Mapa mundial (objetivo)
- Mapa interactivo (`react-simple-maps` + `world-atlas`) con tooltip: nombre del país y nivel de flota.
- Se elige por **clic** o por voz: *«Atacar Japón»*, *«Seleccionar Brasil»*.
- Panel de resumen táctico y botón **Desplegar flota**. Antártida está excluida.

## Fase 2 · Despliegue
- Cinco buques ([[Flota y reglas]]) en el tablero aliado 10×10.
- **Manual:** elige un buque y haz clic en su casilla de **proa**; rota con la tecla **R**, **clic derecho** o el selector *↔ Horizontal / ↕ Vertical*. Mientras mueves el ratón ves el **buque fantasma en 3D** (verde si cabe, rojo si no). Clic en un buque colocado para recogerlo.
- **Automático:** botón *Despliegue automático* (o la voz: *«despliegue automático»*).
- **Por voz:** *«Coloca el portaaviones en B3 vertical»*; el HQ repite lo que escuchó y pide confirmación. Ver [[Control por voz]].

## Fase 3 · Combate
- **Radar enemigo** (donde disparas) y **flota aliada** (tus barcos y los ataques recibidos).
- Turnos alternos: tú disparas (1 disparo, o 3 con [[Potenciadores - Ráfaga]]) y luego responde la [[IA enemiga]].
- Registro de radio con hora, contador de buques a flote, marcador de últimos disparos, música y arsenal.
- Fin: modal de victoria o derrota, y la partida se anota en la [[Bitácora de partidas]].

Ver también [[Visión general]].
