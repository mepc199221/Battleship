#!/usr/bin/env node
/**
 * Mantenimiento de memoria.json (bitácora de partidas + aprendizaje de la IA).
 *
 *   node scripts/memoria.mjs resumen
 *   node scripts/memoria.mjs validar
 *   node scripts/memoria.mjs consolidar [--forzar]
 *   node scripts/memoria.mjs reiniciar --confirmar
 *
 * Reutiliza src/engine/memory.ts (Node ejecuta TypeScript sin compilar: solo usa `import type`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  crear_memoria_vacia,
  es_memoria_valida,
  recalcular_aprendizaje,
  resumir_memoria,
  serializar_memoria,
} from '../src/engine/memory.ts';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const archivo = path.join(raiz, 'memoria.json');
const [comando = 'resumen', ...banderas] = process.argv.slice(2);

const pct = (v) => `${(v * 100).toFixed(1)} %`;

function cargar() {
  if (!fs.existsSync(archivo)) {
    console.error('No existe memoria.json. Juega una partida (npm run dev) o ejecuta: npm run memoria:reiniciar -- --confirmar');
    process.exit(1);
  }
  let datos;
  try {
    datos = JSON.parse(fs.readFileSync(archivo, 'utf-8'));
  } catch (error) {
    console.error(`memoria.json no es JSON válido: ${error.message}`);
    process.exit(1);
  }
  if (!es_memoria_valida(datos)) {
    console.error('memoria.json no cumple el formato esperado (versión, matrices 10×10 o registros de partidas).');
    process.exit(1);
  }
  return datos;
}

function imprimir_matriz(titulo, matriz) {
  console.log(`\n${titulo}`);
  console.log('      ' + 'ABCDEFGHIJ'.split('').map((l) => l.padStart(4)).join(''));
  matriz.forEach((fila, i) => console.log(String(i + 1).padStart(4) + '  ' + fila.map((v) => String(v).padStart(4)).join('')));
}

function lista(celdas) {
  return celdas.length ? celdas.map((c) => `${c.celda} (${c.veces})`).join(', ') : '—';
}

switch (comando) {
  case 'resumen': {
    const m = cargar();
    const r = resumir_memoria(m);
    console.log('MEMORIA DE LA IA — resumen');
    console.log(`Partidas registradas : ${r.partidas_totales} (guardadas en detalle: ${m.partidas.length})`);
    console.log(`Victorias del jugador: ${r.victorias_jugador} · derrotas: ${r.derrotas_jugador} · tasa de victoria: ${pct(r.tasa_victoria_jugador)}`);
    console.log(`Precisión de disparo : jugador ${pct(r.precision_jugador)} · IA enemiga ${pct(r.precision_enemigo)}`);
    console.log(`Confianza de la IA   : ${pct(r.confianza)} (llega al 100 % con 10 partidas)`);
    console.log(`Barcos del jugador   : ${lista(r.celdas_favoritas_barcos)}`);
    console.log(`Disparos del jugador : ${lista(r.celdas_favoritas_disparos)}`);
    if (r.por_pais.length) {
      console.log('\nPor país:');
      for (const p of r.por_pais) console.log(`  ${p.pais.padEnd(24)} ${p.partidas} partidas, jugador ganó ${p.victorias_jugador}`);
    }
    if (banderas.includes('--mapas')) {
      imprimir_matriz('Mapa de calor: barcos del jugador (veces por celda)', m.aprendizaje.mapa_barcos_jugador);
      imprimir_matriz('Mapa de calor: disparos del jugador (veces por celda)', m.aprendizaje.mapa_disparos_jugador);
    }
    const ultimas = m.partidas.slice(-5).reverse();
    if (ultimas.length) {
      console.log('\nÚltimas partidas:');
      for (const p of ultimas) console.log(`  ${p.fin.slice(0, 16).replace('T', ' ')}  ${p.pais.padEnd(20)} nivel ${p.nivel}  ${p.resultado.padEnd(8)} ${p.turnos} disparos`);
    }
    break;
  }

  case 'validar': {
    const m = cargar();
    const recalculado = recalcular_aprendizaje(m.partidas);
    const completo = m.aprendizaje.partidas_totales === m.partidas.length;
    console.log(`Formato correcto. ${m.partidas.length} partidas en detalle, ${m.aprendizaje.partidas_totales} en el aprendizaje.`);
    if (!completo) {
      console.log('Aviso: hay partidas antiguas ya recortadas (máx. 500); el aprendizaje las conserva y no se puede recalcular entero.');
    } else if (JSON.stringify(recalculado) !== JSON.stringify(m.aprendizaje)) {
      console.error('El aprendizaje NO coincide con las partidas. Ejecuta: npm run memoria:consolidar');
      process.exit(1);
    } else {
      console.log('El aprendizaje coincide con las partidas.');
    }
    break;
  }

  case 'consolidar': {
    const m = cargar();
    if (m.aprendizaje.partidas_totales > m.partidas.length && !banderas.includes('--forzar')) {
      console.error(
        `El aprendizaje incluye ${m.aprendizaje.partidas_totales} partidas pero solo hay ${m.partidas.length} en detalle.\n` +
          'Recalcular descartaría las recortadas. Si es lo que quieres, repite con --forzar.',
      );
      process.exit(1);
    }
    fs.writeFileSync(archivo, serializar_memoria({ ...m, aprendizaje: recalcular_aprendizaje(m.partidas) }), 'utf-8');
    console.log(`Aprendizaje recalculado desde ${m.partidas.length} partidas.`);
    break;
  }

  case 'reiniciar': {
    if (!banderas.includes('--confirmar')) {
      console.error('Esto borra el historial de la IA. Repite con --confirmar (se guarda antes una copia de respaldo).');
      process.exit(1);
    }
    if (fs.existsSync(archivo)) {
      const respaldo = path.join(raiz, `memoria.respaldo-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
      fs.copyFileSync(archivo, respaldo);
      console.log(`Respaldo: ${path.basename(respaldo)}`);
    }
    fs.writeFileSync(archivo, serializar_memoria(crear_memoria_vacia()), 'utf-8');
    console.log('memoria.json reiniciada.');
    break;
  }

  default:
    console.error(`Comando desconocido: ${comando}\nUso: resumen [--mapas] | validar | consolidar [--forzar] | reiniciar --confirmar`);
    process.exit(1);
}
