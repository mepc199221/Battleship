#!/usr/bin/env node
/**
 * Mantenimiento de la bóveda de Obsidian (vault/).
 *
 *   node scripts/vault.mjs bitacora [--vault <carpeta>]
 *
 * Lee memoria.json y regenera vault/05 - Bitácora/ (índice, estadísticas y una nota por partida).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { es_memoria_valida } from '../src/engine/memory.ts';
import { generar_bitacora } from './vault_bitacora.ts';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [comando = 'bitacora', ...banderas] = process.argv.slice(2);

if (comando !== 'bitacora') {
  console.error('Uso: node scripts/vault.mjs bitacora [--vault <carpeta>]');
  process.exit(1);
}

const indice = banderas.indexOf('--vault');
const vault = path.resolve(raiz, indice >= 0 && banderas[indice + 1] ? banderas[indice + 1] : 'vault');
const archivo = path.join(raiz, 'memoria.json');

if (!fs.existsSync(archivo)) {
  console.error('No existe memoria.json: aún no hay partidas que volcar.');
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
  console.error('memoria.json no tiene el formato esperado (ejecuta: npm run memoria:validar).');
  process.exit(1);
}

const { escritas, eliminadas } = generar_bitacora(datos, vault);
console.log(`Bitácora actualizada en ${path.relative(raiz, vault) || '.'}: ${datos.partidas.length} partida(s), ${escritas} nota(s) escritas, ${eliminadas} eliminadas.`);
