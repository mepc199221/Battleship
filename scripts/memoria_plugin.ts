import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { crear_memoria_vacia, es_memoria_valida, es_partida_valida, registrar_partida, serializar_memoria } from '../src/engine/memory';
import type { memoria } from '../src/engine/memory';
import { generar_bitacora } from './vault_bitacora';

const limite_cuerpo_bytes = 256 * 1024;

/**
 * Plugin SOLO de desarrollo: expone `/api/memoria` para que el juego lea y escriba
 * `memoria.json` en la raíz del repositorio (un navegador no puede escribir archivos del repo).
 *   GET  /api/memoria → contenido de memoria.json
 *   POST /api/memoria → añade una partida y recalcula el aprendizaje
 */
export function memoria_plugin(): Plugin {
  return {
    name: 'memoria-batalla',
    apply: 'serve',
    configureServer(server) {
      const archivo = path.resolve(server.config.root, 'memoria.json');

      const leer = (): { memoria: memoria; existe: boolean; valida: boolean } => {
        if (!fs.existsSync(archivo)) return { memoria: crear_memoria_vacia(), existe: false, valida: true };
        try {
          const datos: unknown = JSON.parse(fs.readFileSync(archivo, 'utf-8'));
          if (es_memoria_valida(datos)) return { memoria: datos, existe: true, valida: true };
        } catch {
          // JSON corrupto: se trata como inválido
        }
        return { memoria: crear_memoria_vacia(), existe: true, valida: false };
      };

      const responder = (res: import('node:http').ServerResponse, estado: number, cuerpo: unknown): void => {
        res.statusCode = estado;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(cuerpo));
      };

      server.middlewares.use('/api/memoria', (req, res) => {
        if (req.method === 'GET') {
          responder(res, 200, leer().memoria);
          return;
        }
        if (req.method !== 'POST') {
          responder(res, 405, { ok: false, error: 'Método no permitido' });
          return;
        }

        const partes: Buffer[] = [];
        let bytes = 0;
        req.on('data', (parte: Buffer) => {
          bytes += parte.length;
          if (bytes > limite_cuerpo_bytes) {
            responder(res, 413, { ok: false, error: 'Partida demasiado grande' });
            req.destroy();
            return;
          }
          partes.push(parte);
        });
        req.on('end', () => {
          if (res.writableEnded) return;
          try {
            const partida: unknown = JSON.parse(Buffer.concat(partes).toString('utf-8'));
            if (!es_partida_valida(partida)) {
              responder(res, 400, { ok: false, error: 'Registro de partida inválido' });
              return;
            }
            const actual = leer();
            if (actual.existe && !actual.valida) {
              // Nunca se pisa un archivo ilegible sin guardarlo antes.
              fs.copyFileSync(archivo, path.resolve(server.config.root, `memoria.corrupta-${Date.now()}.json`));
            }
            const nueva = registrar_partida(actual.memoria, partida);
            fs.writeFileSync(archivo, serializar_memoria(nueva), 'utf-8');
            // Mantiene al día la bitácora de la bóveda de Obsidian (si existe). Un fallo aquí no debe perder la partida.
            const vault = path.resolve(server.config.root, 'vault');
            if (fs.existsSync(vault)) {
              try {
                generar_bitacora(nueva, vault);
              } catch (error) {
                server.config.logger.warn(`No se pudo actualizar la bitácora de la bóveda: ${(error as Error).message}`);
              }
            }
            responder(res, 200, { ok: true, archivo: 'memoria.json', partidas_totales: nueva.aprendizaje.partidas_totales });
          } catch {
            responder(res, 400, { ok: false, error: 'JSON inválido' });
          }
        });
      });
    },
  };
}
