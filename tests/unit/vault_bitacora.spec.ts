import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { crear_memoria_vacia, registrar_partida, type partida_registrada } from '../../src/engine/memory';
import {
  carpeta_partidas,
  construir_bitacora,
  dibujar_tablero,
  generar_bitacora,
  nombre_nota,
  nota_estadisticas,
  nota_indice,
  nota_partida,
} from '../../scripts/vault_bitacora';

const partida: partida_registrada = {
  id: 'p-1',
  inicio: '2026-12-16T10:00:00.000Z',
  fin: '2026-12-16T10:02:05.000Z',
  pais: 'Japón',
  nivel: 3,
  resultado: 'victoria',
  turnos: 2,
  flota_jugador: [{ id: 'destroyer', nombre: 'Destructor', celdas: ['A1', 'B1'] }],
  flota_enemiga: [{ id: 'destroyer', nombre: 'Destructor', celdas: ['C3', 'C4'] }],
  disparos: [
    { n: 1, quien: 'jugador', celda: 'C3', resultado: 'impacto', barco: 'Destructor' },
    { n: 2, quien: 'enemigo', celda: 'J10', resultado: 'agua' },
    { n: 3, quien: 'jugador', celda: 'C4', resultado: 'hundido', barco: 'Destructor' },
    { n: 4, quien: 'enemigo', celda: 'A1', resultado: 'impacto', barco: 'Destructor' },
  ],
};

const con_partida = () => registrar_partida(crear_memoria_vacia(), partida);

test.describe('bitácora de Obsidian · notas', () => {
  test('el nombre de la nota es seguro y legible', () => {
    expect(nombre_nota(partida)).toBe('2026-12-16 10-00 Japón (victoria)');
    expect(nombre_nota({ ...partida, pais: 'Bosnia: "y/o" <Herz>|#1' })).not.toMatch(/[\\/:*?"<>|#^[\]]/);
  });

  test('el tablero se dibuja con barcos, impactos y agua', () => {
    const texto = dibujar_tablero(partida.flota_jugador, partida.disparos.filter((d) => d.quien === 'enemigo'));
    const filas = texto.split('\n');
    expect(filas[0]).toBe('    A B C D E F G H I J');
    expect(filas[1]).toBe(' 1  X # · · · · · · · ·'); // A1 alcanzado, B1 intacto
    expect(filas[10]).toBe('10  · · · · · · · · · o'); // J10 agua
  });

  test('una partida produce propiedades y cifras correctas', () => {
    const nota = nota_partida(partida);
    expect(nota).toContain('\nresultado: victoria\n');
    expect(nota).toContain('\npais: Japón\n');
    expect(nota).toContain('\nnivel_nombre: Élite\n');
    expect(nota).toContain('\nduracion_s: 125\n');
    expect(nota).toContain('\ndisparos_jugador: 2\n');
    expect(nota).toContain('\nprecision_jugador: 1.000\n'); // 2 de 2
    expect(nota).toContain('\nprecision_enemigo: 0.500\n'); // 1 de 2
    expect(nota).toContain('\ngenerada: true\n');
    expect(nota).toContain('tags: [partida, victoria, "pais/Japón"]');
    expect(nota).toContain('2 min 5 s');
    expect(nota).toContain('| Destructor | 2 | C3, C4 | 💥 hundido |');
    expect(nota).toContain('| 3 | Jugador | C4 | hundido 💥 | Destructor |');
    expect(nota).toContain('[[Bitácora de partidas]]');
  });

  test('el índice lista la partida con su enlace y los totales', () => {
    const notas = construir_bitacora(con_partida());
    expect([...notas.keys()].sort()).toEqual([nota_estadisticas, nota_indice, `${carpeta_partidas}/2026-12-16 10-00 Japón (victoria).md`].sort());
    const indice = notas.get(nota_indice)!;
    expect(indice).toContain('**Partidas:** 1 · **Victorias:** 1 · **Derrotas:** 0');
    expect(indice).toContain('| 2026-12-16 10:00 | Japón | Élite | 🏆 victoria | 2 | 100.0 % | 2 min 5 s |');
    expect(indice).toContain('[[05 - Bitácora/Partidas/2026-12-16 10-00 Japón (victoria)\\|ver]]');
  });

  test('las partidas se ordenan de la más reciente a la más antigua', () => {
    const otra: partida_registrada = { ...partida, id: 'p-2', inicio: '2026-12-17T09:00:00.000Z', fin: '2026-12-17T09:01:00.000Z', pais: 'Chile', resultado: 'derrota' };
    const indice = construir_bitacora(registrar_partida(con_partida(), otra)).get(nota_indice)!;
    expect(indice.indexOf('Chile')).toBeLessThan(indice.indexOf('Japón'));
  });

  test('sin partidas el índice lo dice y no inventa nada', () => {
    const notas = construir_bitacora(crear_memoria_vacia());
    expect(notas.size).toBe(2); // solo índice y estadísticas
    expect(notas.get(nota_indice)).toContain('Aún no hay partidas registradas');
    expect(notas.get(nota_estadisticas)).toContain('| Partidas | 0 |');
  });

  test('las estadísticas incluyen el país y los mapas de calor', () => {
    const estadisticas = construir_bitacora(con_partida()).get(nota_estadisticas)!;
    expect(estadisticas).toContain('| Japón | 1 | 1 | 0 | 100.0 % |');
    expect(estadisticas).toContain('| Confianza de la IA en lo aprendido | 10.0 %');
    expect(estadisticas).toContain('Dónde coloca sus barcos el jugador');
    expect(estadisticas).toMatch(/ 1 {3}\s*1\s+1\s+·/); // fila 1: barcos del jugador en A1 y B1
  });
});

test.describe('bitácora de Obsidian · escritura en disco', () => {
  const carpeta_temporal = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));

  test('escribe las notas, es idempotente y borra solo notas generadas que ya no existen', () => {
    const vault = carpeta_temporal();
    try {
      expect(generar_bitacora(con_partida(), vault)).toEqual({ escritas: 3, eliminadas: 0 });
      const nota = path.join(vault, carpeta_partidas, '2026-12-16 10-00 Japón (victoria).md');
      expect(fs.existsSync(nota)).toBe(true);
      expect(generar_bitacora(con_partida(), vault)).toEqual({ escritas: 0, eliminadas: 0 }); // idempotente

      // Una nota escrita por una persona en la misma carpeta se respeta.
      const manual = path.join(vault, carpeta_partidas, 'Mis apuntes.md');
      fs.writeFileSync(manual, '# Mis apuntes\n', 'utf-8');

      // La memoria se reinicia: la nota generada desaparece, la manual no.
      expect(generar_bitacora(crear_memoria_vacia(), vault).eliminadas).toBe(1);
      expect(fs.existsSync(nota)).toBe(false);
      expect(fs.existsSync(manual)).toBe(true);
    } finally {
      fs.rmSync(vault, { recursive: true, force: true });
    }
  });
});
