---
tipo: proyecto
tags: [proyecto, costo]
---

# Costo en tokens de crear el juego

Medido con el registro real de la sesión de Claude Code (campo `usage` de cada llamada), no con una estimación. **Solo cubre la construcción inicial (v1.0.0)**: las versiones posteriores (música, 3D, voz con confirmación, ráfagas, versus y esta bóveda) **no están medidas**.

**Modelo:** `claude-sonnet-5-5` · **Llamadas:** 30

| Tipo de token | Cantidad | Tarifa (USD/millón) | Costo |
|---|---:|---:|---:|
| Entrada sin caché | 62 | $2.00 | $0.0001 |
| Salida | 91,407 | $10.00 | $0.91 |
| Escritura de caché | 227,666 | $4.00 (1 h) · $2.50 (5 min) | $0.91 · $0.57 |
| Lectura de caché | 3,707,753 | $0.10 | $0.37 |
| **Total** | **4,026,888** | | **≈ $2.20** (TTL 1 h) · **≈ $1.85** (TTL 5 min) |

- ~99 % de los tokens son lecturas de caché (el contexto se reenvía y se cobra a un décimo).
- Lo más caro es la **salida** (42 % del costo): cada archivo escrito se paga como salida.
- Con una suscripción de Claude Code no se factura por token; la cifra es el equivalente a precio de API.

**Cómo volver a medirlo:** los registros están en `~/.claude/projects/<proyecto>/*.jsonl`; cada respuesta trae `message.usage` (`input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`). Se toma el último valor de cada `message.id`.

Ver [[Versiones]].
