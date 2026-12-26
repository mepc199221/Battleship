/**
 * Parte PURA de la bitácora (sin `node:fs`): constantes y redacción de la nota de una partida.
 * Vive en `src/engine` porque la usa también el servidor (api/_lib/ranking), donde `scripts/` no se despliega.
 * Solo usa `import type`, para ejecutarse tal cual con Node, Vite y las funciones de Vercel.
 */
import type { barco_registrado, disparo_registrado, partida_registrada } from './memory';

export const carpeta_bitacora = '05 - Bitácora';
export const carpeta_partidas = `${carpeta_bitacora}/Partidas`;
export const nota_indice = `${carpeta_bitacora}/Bitácora de partidas.md`;
export const nota_estadisticas = `${carpeta_bitacora}/Estadísticas de la IA.md`;
export const marca = 'generada: true';

export const niveles: Record<number, string> = { 1: 'Recluta', 2: 'Veterano', 3: 'Élite' };
export const letras = 'ABCDEFGHIJ';

export const pct = (v: number): string => `${(v * 100).toFixed(1)} %`;
export const ratio = (a: number, b: number): number => (b > 0 ? a / b : 0);
export const es_acierto = (d: disparo_registrado): boolean => d.resultado !== 'agua';

/** "2026-12-17T01:10:57.765Z" → "2026-12-17 01:10" (hora UTC, tal como se guardó). */
export function fecha_corta(iso: string): string {
  return iso.slice(0, 16).replace('T', ' ');
}

/** Nombre de archivo seguro (sin caracteres que Obsidian o Windows rechazan). */
export function nombre_nota(p: partida_registrada): string {
  const base = `${fecha_corta(p.inicio).replace(':', '-')} ${p.pais} (${p.resultado})`;
  return base.replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim();
}

export function duracion_texto(p: partida_registrada): { segundos: number; texto: string } {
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

export function tabla_flota(flota: barco_registrado[], disparos_recibidos: disparo_registrado[]): string {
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

