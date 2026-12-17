import { expect, test, type Page } from '@playwright/test';
import { crear_memoria_vacia, es_partida_valida, registrar_partida, type memoria, type partida_registrada } from '../../src/engine/memory';
import { all_enemy_ship_cells, fire_by_click, start_battle_by_clicks } from './helpers';

const url_con_memoria = '/?test_mode=true&memoria=on';

/** Simula el servidor de desarrollo (/api/memoria) sin tocar el memoria.json real del repo. */
async function simular_api_memoria(page: Page, inicial: memoria = crear_memoria_vacia()) {
  const estado = { memoria: inicial, publicadas: [] as partida_registrada[], peticiones: 0 };
  await page.route('**/api/memoria', async (route) => {
    estado.peticiones++;
    const peticion = route.request();
    if (peticion.method() === 'GET') {
      await route.fulfill({ json: estado.memoria });
      return;
    }
    const partida = peticion.postDataJSON() as partida_registrada;
    estado.publicadas.push(partida);
    estado.memoria = registrar_partida(estado.memoria, partida);
    await route.fulfill({ json: { ok: true, archivo: 'memoria.json', partidas_totales: estado.memoria.aprendizaje.partidas_totales } });
  });
  return estado;
}

async function ganar_partida(page: Page, url: string) {
  await start_battle_by_clicks(page, 'country-brazil', url);
  const ultimo = all_enemy_ship_cells.length - 1;
  for (const [i, celda] of all_enemy_ship_cells.entries()) await fire_by_click(page, celda, i !== ultimo);
}

test.describe('Memoria y bitácora de partidas', () => {
  test('al ganar se guarda la partida en la memoria y aparece en la bitácora', async ({ page }) => {
    const api = await simular_api_memoria(page);
    await ganar_partida(page, url_con_memoria);

    await expect(page.getByTestId('victory-modal')).toBeVisible();
    await expect(page.getByTestId('memoria-status')).toHaveText('Partida guardada en la memoria para futuros ataques');

    expect(api.publicadas).toHaveLength(1);
    const partida = api.publicadas[0];
    expect(es_partida_valida(partida)).toBe(true);
    expect(partida).toMatchObject({ pais: 'Brasil', nivel: 2, resultado: 'victoria', turnos: 17 });
    expect(partida.flota_enemiga.flatMap((b) => b.celdas).sort()).toEqual([...all_enemy_ship_cells].sort());
    expect(partida.disparos.filter((d) => d.quien === 'jugador').map((d) => d.celda)).toEqual(all_enemy_ship_cells);

    await page.getByTestId('back-to-map-button').click();
    await expect(page.getByTestId('bitacora-button')).toContainText('(1)');
    await page.getByTestId('bitacora-button').click();

    await expect(page.getByTestId('bitacora-panel')).toBeVisible();
    await expect(page.getByTestId('memoria-total')).toHaveText('1');
    await expect(page.getByTestId('memoria-confianza')).toHaveText('10 %');
    await expect(page.getByTestId('memoria-origen')).toHaveText('Memoria para futuros ataques');
    await expect(page.getByTestId('bitacora-row')).toHaveCount(1);
    await expect(page.getByTestId('bitacora-row')).toHaveAttribute('data-resultado', 'victoria');
    await expect(page.getByTestId('heatmap-barcos')).toBeVisible();
    await expect(page.getByTestId('heatmap-disparos')).toBeVisible();

    await page.getByTestId('bitacora-close').click();
    await expect(page.getByTestId('bitacora-panel')).toBeHidden();
  });

  test('la bitácora existente se carga al abrir el juego', async ({ page }) => {
    const previa = registrar_partida(crear_memoria_vacia(), {
      id: 'p-1700000000000',
      inicio: '2026-12-16T10:00:00.000Z',
      fin: '2026-12-16T10:05:00.000Z',
      pais: 'Japón',
      nivel: 3,
      resultado: 'derrota',
      turnos: 40,
      flota_jugador: [{ id: 'destroyer', nombre: 'Destructor', celdas: ['A1', 'B1'] }],
      flota_enemiga: [{ id: 'destroyer', nombre: 'Destructor', celdas: ['C3', 'C4'] }],
      disparos: [{ n: 1, quien: 'jugador', celda: 'J10', resultado: 'agua' }],
    });
    await simular_api_memoria(page, previa);
    await page.goto(url_con_memoria);

    await page.getByTestId('bitacora-button').click();
    await expect(page.getByTestId('memoria-total')).toHaveText('1');
    const fila = page.getByTestId('bitacora-row');
    await expect(fila).toContainText('Japón');
    await expect(fila).toHaveAttribute('data-resultado', 'derrota');
  });

  test('sin API (build estático) la partida se guarda en el navegador y sobrevive a recargar', async ({ page }) => {
    await page.route('**/api/memoria', (route) => route.abort());
    await ganar_partida(page, url_con_memoria);
    await expect(page.getByTestId('memoria-status')).toHaveText('Partida guardada en la memoria para futuros ataques');

    await page.reload();
    await page.getByTestId('bitacora-button').click();
    await expect(page.getByTestId('memoria-total')).toHaveText('1');
    await expect(page.getByTestId('memoria-origen')).toContainText('navegador');
  });

  test('en modo de prueba normal la memoria está desactivada y no hay peticiones', async ({ page }) => {
    const peticiones: string[] = [];
    page.on('request', (r) => r.url().includes('/api/memoria') && peticiones.push(r.method()));
    await ganar_partida(page, '/?test_mode=true');

    await expect(page.getByTestId('memoria-status')).toHaveText('Memoria desactivada (modo de prueba)');
    await page.getByTestId('back-to-map-button').click();
    await page.getByTestId('bitacora-button').click();
    await expect(page.getByTestId('memoria-desactivada')).toBeVisible();
    expect(peticiones).toEqual([]);
  });
});
