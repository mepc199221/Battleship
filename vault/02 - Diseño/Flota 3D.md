---
tipo: diseño
tags: [diseño, 3d]
---

# Flota 3D

Los buques se dibujan con **three.js** como una capa transparente exactamente encima de las casillas (`src/components/Fleet3D.tsx`); los clics siguen llegando a las casillas (`pointer-events: none`).

## Modelos (`src/services/ship_models.ts`)
Procedurales, sin archivos externos:
- **Portaaviones:** casco, cubierta de vuelo con pista, isla con mástil y radar, aviones.
- **Acorazado:** torretas dobles, superestructura y chimenea.
- **Crucero** y **Destructor:** casco, torretas, puente, chimenea.
- **Submarino:** casco en cápsula, torre de mando y periscopio.

## Cámara y alineación
Cámara cenital en perspectiva (X = columna, Z = fila). El lienzo se mide contra las casillas A1 y J10 y se extiende media casilla por cada lado para no recortar. Los buques tienen sombras y un balanceo suave.

## Fuego y hundimiento
- Casilla alcanzada: llamas pequeñas. **Buque hundido:** oscurecido, escorado y con llamas (tres conos) y humo en cada casilla.
- En el radar enemigo solo aparecen los buques hundidos.
- Sin WebGL se usa el tablero 2D de siempre (🔥 en las casillas hundidas).

## Rendimiento
Carga diferida (`React.lazy`), animación limitada a 24 fps y pausada en segundo plano. En modo de prueba se dibuja solo al cambiar algo y sin sombras (el WebGL por software saturaba las pruebas en paralelo) → [[Errores y lecciones]].

Fondo de mar: clase `.sea` en `src/index.css` (degradado azul con oleaje; se detiene con «reducir movimiento»). Ver [[Fases del juego]].
