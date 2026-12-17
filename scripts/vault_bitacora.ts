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
import type { barco_registrado, disparo_registrado, memoria, partida_registrada } from '../src/engine/memory.ts';

export const carpeta_bitacora = '05 - Bitácora';
export const carpeta_partidas = `${carpeta_bitacora}/Partidas`;
export const nota_indice = `${carpeta_bitacora}/Bitácora de partidas.md`;
export const nota_estadisticas = `${carpeta_bitacora}/Estadísticas de la IA.md`;
const marca = 'generada: true';

const niveles: Record<number, string> = { 1: 'Recluta', 2: 'Veterano', 3: 'Élite' };
const letras = 'ABCDEFGHIJ';

const pct = (v: number): string => `${(v * 100).toFixed(1)} %`;
const ratio = (a: number, b: number): number => (b > 0 ? a / b : 0);
const es_acierto = (d: disparo_registrado): boolean => d.resultado !== 'agua';

/** "2026-12-17T01:10:57.765Z" → "2026-12-17 01:10" (hora UTC, tal como se guardó). */
export function fecha_corta(iso: string): string {
  return iso.slice(0, 16).replace('T', ' ');
}

/** Nombre de archivo seguro (sin caracteres que Obsidian o Windows rechazan). */
export function nombre_nota(p: partida_registrada): string {
  const base = `${fecha_corta(p.inicio).replace(':', '-')} ${p.pais} (${p.resultado})`;
  return base.replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim();
}

function duracion_texto(p: partida_registrada): { segundos: number; texto: string } {
  const segundos = Math.max(0, Math.round((Date.parse(p.fin) - Date.parse(p.inicio)) / 1000));
  const texto = segundos >= 60 ? `${Math.floor(segundos / 60)} min ${segundos % 60} s` : `${segundos} s`;
  return { segundos, texto };
}

/** Tablero 10×10 en texto: # barco intacto, X barco alcanzado, o agua disparada, · sin tocar. */
export function dibujar_tablero(flota: barco_registrado[], recibidos: disparo_registrado[]): string {
  const celdas = new Map<string, string>();
  for (const barco of flota) for (const c of barco.celdas) celdas.set(c, '#');
  for (const d of recibidos) celdas.set(d.celda, es_acierto(d) ? 'X' : celdas.get(d.celda) === '#' ? 'X' : 'o');
  const filas = ['    ' + letras.split('').join(' ')];
  for (let fila = 1; fila <= 10; fila++) {
    filas.push(`${String(fila).padStart(2)}  ${letras.split('').map((l) => celdas.get(`${l}${fila}`) ?? '·').join(' ')}`);
  }
  return filas.join('\n');
}

function tabla_flota(flota: barco_registrado[], disparos_recibidos: disparo_registrado[]): string {
  const golpeadas = new Set(disparos_recibidos.filter(es_acierto).map((d) => d.celda));
  const filas = flota.map((b) => {
    const tocadas = b.celdas.filter((c) => golpeadas.has(c)).length;
    return `| ${b.nombre} | ${b.celdas.length} | ${b.celdas.join(', ')} | ${tocadas === b.celdas.length ? '💥 hundido' : tocadas > 0 ? `${tocadas}/${b.celdas.length} tocado` : 'intacto'} |`;
  });
  return ['| Buque | Casillas | Posición | Estado |', '|---|---:|---|---|', ...filas].join('\n');
}

export function nota_partida(p: partida_registrada): string {
  const del_jugador = p.disparos.filter((d) => d.quien === 'jugador');
  const del_enemigo = p.disparos.filter((d) => d.quien === 'enemigo');
  const aciertos_j = del_jugador.filter(es_acierto).length;
  const aciertos_e = del_enemigo.filter(es_acierto).length;
  const { segundos, texto } = duracion_texto(p);
  const nivel = niveles[p.nivel] ?? String(p.nivel);
  const victoria = p.resultado === 'victoria';
  const hundidos_enemigos = del_jugador.filter((d) => d.resultado === 'hundido').length;
  const hundidos_propios = del_enemigo.filter((d) => d.resultado === 'hundido').length;

  const lineas = [
    '---',
    'tipo: partida',
    `id: ${p.id}`,
    `inicio: ${p.inicio}`,
    `fin: ${p.fin}`,
    `duracion_s: ${segundos}`,
    `pais: ${p.pais}`,
    `nivel: ${p.nivel}`,
    `nivel_nombre: ${nivel}`,
    `resultado: ${p.resultado}`,
    `disparos_jugador: ${del_jugador.length}`,
    `aciertos_jugador: ${aciertos_j}`,
    `precision_jugador: ${ratio(aciertos_j, del_jugador.length).toFixed(3)}`,
    `disparos_enemigo: ${del_enemigo.length}`,
    `aciertos_enemigo: ${aciertos_e}`,
    `precision_enemigo: ${ratio(aciertos_e, del_enemigo.length).toFixed(3)}`,
    marca,
    `tags: [partida, ${p.resultado}, "pais/${p.pais.replace(/\s+/g, '_')}"]`,
    '---',
    '',
    `# ${victoria ? '🏆' : '💀'} ${p.pais} — ${p.resultado}`,
    '',
    `> Parte de la [[Bitácora de partidas]]. Nota generada desde \`memoria.json\`; no la edites a mano (se regenera).`,
    '',
    '## Resumen',
    '',
    `- **Resultado:** ${victoria ? 'Victoria' : 'Derrota'} contra ${p.pais} (nivel ${nivel})`,
    `- **Inicio (UTC):** ${fecha_corta(p.inicio)} · **Duración:** ${texto}`,
    `- **Sus disparos:** ${del_jugador.length} → ${aciertos_j} aciertos (${pct(ratio(aciertos_j, del_jugador.length))}), ${hundidos_enemigos} buque${hundidos_enemigos === 1 ? '' : 's'} enemigo${hundidos_enemigos === 1 ? '' : 's'} hundido${hundidos_enemigos === 1 ? '' : 's'}`,
    `- **Disparos del enemigo:** ${del_enemigo.length} → ${aciertos_e} aciertos (${pct(ratio(aciertos_e, del_enemigo.length))}), ${hundidos_propios} buque${hundidos_propios === 1 ? '' : 's'} propio${hundidos_propios === 1 ? '' : 's'} hundido${hundidos_propios === 1 ? '' : 's'}`,
    `- La IA usó esta partida para aprender: ver [[Memoria y aprendizaje]] y [[IA enemiga]].`,
    '',
    '## Flota propia (y los disparos que recibió)',
    '',
    tabla_flota(p.flota_jugador, del_enemigo),
    '',
    '```',
    dibujar_tablero(p.flota_jugador, del_enemigo),
    '```',
    '',
    '## Flota enemiga (y los disparos del jugador)',
    '',
    tabla_flota(p.flota_enemiga, del_jugador),
    '',
    '```',
    dibujar_tablero(p.flota_enemiga, del_jugador),
    '```',
    '',
    '`#` barco intacto · `X` barco alcanzado · `o` agua · `·` sin disparar',
    '',
    '## Cronología de disparos',
    '',
    '| # | Quién | Casilla | Resultado | Buque |',
    '|---:|---|---|---|---|',
    ...p.disparos.map((d) => `| ${d.n} | ${d.quien === 'jugador' ? 'Jugador' : 'Enemigo'} | ${d.celda} | ${d.resultado}${d.resultado === 'hundido' ? ' 💥' : ''} | ${d.barco ?? ''} |`),
    '',
  ];
  return lineas.join('\n');
}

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
