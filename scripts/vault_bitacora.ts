/**
 * Genera la bitácora de partidas de la bóveda de Obsidian (`vault/05 - Bitácora/`) a partir de memoria.json.
 *
 * Solo usa sintaxis TypeScript "borrable" y `node:*`, para que lo ejecute Node directamente
 * (`scripts/vault.mjs`), el plugin de desarrollo de Vite y las pruebas.
 * Todo lo que se escribe aquí es DERIVADO de memoria.json: no se inventa ninguna partida.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resumir_memoria } from '../src/engine/memory.ts';
import type { memoria } from '../src/engine/memory.ts';
import {
  carpeta_partidas,
  nota_indice,
  nota_estadisticas,
  marca,
  niveles,
  letras,
  pct,
  ratio,
  es_acierto,
  fecha_corta,
  nombre_nota,
  duracion_texto,
  nota_partida,
} from '../src/engine/bitacora_partida.ts';
export {
  carpeta_bitacora,
  carpeta_partidas,
  nota_indice,
  nota_estadisticas,
  fecha_corta,
  nombre_nota,
  dibujar_tablero,
  nota_partida,
} from '../src/engine/bitacora_partida.ts';

function nota_indice_partidas(m: memoria): string {
  const orden = [...m.partidas].sort((a, b) => b.inicio.localeCompare(a.inicio));
  const resumen = resumir_memoria(m);
  const filas = orden.map((p) => {
    const dj = p.disparos.filter((d) => d.quien === 'jugador');
    const aciertos = dj.filter(es_acierto).length;
    const { texto } = duracion_texto(p);
    return `| ${fecha_corta(p.inicio)} | ${p.pais} | ${niveles[p.nivel] ?? p.nivel} | ${p.resultado === 'victoria' ? '🏆 victoria' : '💀 derrota'} | ${dj.length} | ${pct(ratio(aciertos, dj.length))} | ${texto} | [[${carpeta_partidas}/${nombre_nota(p)}\\|ver]] |`;
  });
  return [
    '---',
    'tipo: indice',
    marca,
    'tags: [bitacora]',
    '---',
    '',
    '# Bitácora de partidas',
    '',
    '> Historial real de partidas, generado desde `memoria.json` (la memoria de la IA). No se edita a mano: se regenera al jugar (servidor de desarrollo) o con `npm run vault:bitacora`. Las horas están en UTC.',
    '',
    `**Partidas:** ${resumen.partidas_totales} · **Victorias:** ${resumen.victorias_jugador} · **Derrotas:** ${resumen.derrotas_jugador} · **Confianza de la IA:** ${pct(resumen.confianza)}`,
    '',
    'Detalle de la IA y mapas de calor en [[Estadísticas de la IA]]. Cómo aprende: [[Memoria y aprendizaje]].',
    '',
    m.partidas.length === 0
      ? '_Aún no hay partidas registradas. Juega una (`npm run dev`) y esta bitácora se llenará sola._'
      : ['| Fecha (UTC) | País | Nivel | Resultado | Sus disparos | Precisión | Duración | Nota |', '|---|---|---|---|---:|---:|---|---|', ...filas].join('\n'),
    '',
    '## Consulta con Dataview (opcional)',
    '',
    'Si tienes el plugin Dataview, esta consulta lista las partidas desde sus propiedades:',
    '',
    '```dataview',
    'TABLE pais AS País, nivel_nombre AS Nivel, resultado AS Resultado, disparos_jugador AS Disparos, precision_jugador AS Precisión',
    `FROM "${carpeta_partidas}"`,
    'SORT inicio DESC',
    '```',
    '',
  ].join('\n');
}

function matriz_texto(matriz: number[][]): string {
  const filas = ['     ' + letras.split('').map((l) => l.padStart(2)).join(' ')];
  matriz.forEach((fila, i) => filas.push(`${String(i + 1).padStart(2)}   ${fila.map((v) => (v === 0 ? ' ·' : String(v).padStart(2))).join(' ')}`));
  return filas.join('\n');
}

function nota_estadisticas_ia(m: memoria): string {
  const a = m.aprendizaje;
  const resumen = resumir_memoria(m);
  const paises = Object.entries(a.por_pais)
    .sort((x, y) => y[1].partidas - x[1].partidas || x[0].localeCompare(y[0]))
    .map(([pais, e]) => `| ${pais} | ${e.partidas} | ${e.victorias_jugador} | ${e.partidas - e.victorias_jugador} | ${pct(ratio(e.victorias_jugador, e.partidas))} |`);
  return [
    '---',
    'tipo: estadisticas',
    marca,
    'tags: [bitacora, ia]',
    '---',
    '',
    '# Estadísticas de la IA',
    '',
    '> Generado desde `memoria.json`. Es lo que la IA enemiga "sabe" de ti. Volver a la [[Bitácora de partidas]].',
    '',
    '## Totales',
    '',
    '| Dato | Valor |',
    '|---|---:|',
    `| Partidas | ${a.partidas_totales} |`,
    `| Victorias del jugador | ${a.victorias_jugador} |`,
    `| Derrotas del jugador | ${a.derrotas_jugador} |`,
    `| Tasa de victoria | ${pct(ratio(a.victorias_jugador, a.partidas_totales))} |`,
    `| Disparos del jugador | ${a.disparos_jugador} (${a.aciertos_jugador} aciertos, ${pct(ratio(a.aciertos_jugador, a.disparos_jugador))}) |`,
    `| Disparos del enemigo | ${a.disparos_enemigo} (${a.aciertos_enemigo} aciertos, ${pct(ratio(a.aciertos_enemigo, a.disparos_enemigo))}) |`,
    `| Confianza de la IA en lo aprendido | ${pct(resumen.confianza)} (llega al 100 % con 10 partidas) |`,
    '',
    '## Por país',
    '',
    paises.length === 0 ? '_Sin datos todavía._' : ['| País | Partidas | Victorias | Derrotas | Tasa de victoria |', '|---|---:|---:|---:|---:|', ...paises].join('\n'),
    '',
    '## Dónde coloca sus barcos el jugador',
    '',
    'Veces que hubo un barco en cada casilla. La IA dispara más donde esto es alto (ver [[IA enemiga]]).',
    '',
    '```',
    matriz_texto(a.mapa_barcos_jugador),
    '```',
    '',
    '## Dónde suele disparar el jugador',
    '',
    'Veces que se disparó a cada casilla. La IA coloca su flota lejos de donde esto es alto.',
    '',
    '```',
    matriz_texto(a.mapa_disparos_jugador),
    '```',
    '',
  ].join('\n');
}

/** Todas las notas de la bitácora (ruta relativa a la bóveda → contenido). Función pura. */
export function construir_bitacora(m: memoria): Map<string, string> {
  const notas = new Map<string, string>();
  notas.set(nota_indice, nota_indice_partidas(m));
  notas.set(nota_estadisticas, nota_estadisticas_ia(m));
  for (const p of m.partidas) notas.set(`${carpeta_partidas}/${nombre_nota(p)}.md`, nota_partida(p));
  return notas;
}

export interface resultado_generacion {
  escritas: number;
  eliminadas: number;
}

/** Escribe la bitácora en la bóveda y borra notas generadas de partidas que ya no existen. */
export function generar_bitacora(m: memoria, vault: string): resultado_generacion {
  const notas = construir_bitacora(m);
  let escritas = 0;
  for (const [relativa, contenido] of notas) {
    const destino = path.join(vault, relativa);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    if (!fs.existsSync(destino) || fs.readFileSync(destino, 'utf-8') !== contenido) {
      fs.writeFileSync(destino, contenido, 'utf-8');
      escritas++;
    }
  }

  let eliminadas = 0;
  const carpeta = path.join(vault, carpeta_partidas);
  if (fs.existsSync(carpeta)) {
    for (const archivo of fs.readdirSync(carpeta)) {
      const relativa = `${carpeta_partidas}/${archivo}`;
      if (!archivo.endsWith('.md') || notas.has(relativa)) continue;
      const ruta = path.join(carpeta, archivo);
      // Solo se borran notas generadas por este script, nunca las que escribió una persona.
      if (fs.readFileSync(ruta, 'utf-8').includes(`\n${marca}\n`)) {
        fs.unlinkSync(ruta);
        eliminadas++;
      }
    }
  }
  return { escritas, eliminadas };
}
