import { expect, test, type Page } from '@playwright/test';

/**
 * E2E de amigos y ranking sobre el banco de pruebas `src/online/friends/harness.html` (API y presencia simuladas).
 * No toca App.tsx: la integración en el menú principal queda documentada en src/online/README.md.
 */
const base = '/src/online/friends/harness.html';
const open = async (page: Page, query = 'view=friends') => {
  await page.goto(`${base}?${query}`);
};

test.describe('Amigos', () => {
  test('lista con estados en tiempo real y ordenada por disponibilidad', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('friends-screen')).toBeVisible();
    const rows = page.getByTestId('friend-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('lucia');
    await expect(rows.nth(0).getByTestId('friend-status')).toHaveAttribute('data-status', 'online');
    await expect(rows.nth(1).getByTestId('friend-status')).toHaveAttribute('data-status', 'in_game');
    await expect(rows.nth(2).getByTestId('friend-status')).toHaveAttribute('data-status', 'offline');
    // cambio en vivo sin recargar
    await page.evaluate(() => (window as any).__harness.presence.set_friend('u_sofia', 'away'));
    await expect(page.locator('[data-user="u_sofia"] [data-testid="friend-status"]')).toHaveAttribute('data-status', 'away');
    await page.evaluate(() => (window as any).__harness.presence.drop_friend('u_lucia'));
    await expect(page.locator('[data-user="u_lucia"] [data-testid="friend-status"]')).toHaveAttribute('data-status', 'offline');
  });

  test('Retar llama a on_challenge con el id y se desactiva si está en partida', async ({ page }) => {
    await open(page);
    await page.locator('[data-user="u_lucia"]').getByTestId('friend-challenge').click();
    expect(await page.evaluate(() => (window as any).__harness.challenges)).toEqual(['u_lucia']);
    await expect(page.locator('[data-user="u_marco"]').getByTestId('friend-challenge')).toBeDisabled();
  });

  test('sin tiempo real: lista sin estados y aviso', async ({ page }) => {
    await open(page, 'view=friends&realtime=0');
    await expect(page.getByTestId('friend-row')).toHaveCount(3);
    await expect(page.getByTestId('friend-status')).toHaveCount(0);
    await expect(page.getByTestId('presence-unavailable')).toBeVisible();
  });

  test('agregar por código, apodo y mensajes de error', async ({ page }) => {
    await open(page);
    const input = page.getByTestId('add-friend-input');
    const msg = page.getByTestId('add-friend-message');
    await input.fill('ABC123');
    await page.getByTestId('add-friend-submit').click();
    await expect(msg).toHaveText('No puedes agregarte a ti mismo');
    await input.fill('fantasma');
    await page.getByTestId('add-friend-submit').click();
    await expect(msg).toHaveText('No encontramos a ese jugador');
    await input.fill('lucia');
    await page.getByTestId('add-friend-submit').click();
    await expect(msg).toHaveText('Ya son amigos');
    await input.fill('ELE555');
    await page.getByTestId('add-friend-submit').click();
    await expect(msg).toHaveText('Solicitud enviada');
    await expect(page.getByTestId('request-out')).toHaveCount(1);
    await input.fill('elena');
    await page.getByTestId('add-friend-submit').click();
    await expect(msg).toContainText('solicitud pendiente');
    await input.fill('https://juego.test/invitar/BRU444'); // enlace pegado: bruno ya me envió solicitud → aceptación cruzada
    await page.getByTestId('add-friend-submit').click();
    await expect(msg).toHaveText('¡Ya son amigos!');
    await expect(page.getByTestId('friend-row')).toHaveCount(4);
    await expect(page.getByTestId('request-in')).toHaveCount(0);
  });

  test('aceptar, rechazar y cancelar sin recargar', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const h = (window as any).__harness;
      h.friends_api.receive_request('u_elena');
      h.go('ranking');
    });
    await page.evaluate(() => (window as any).__harness.go('friends')); // remonta la pantalla y recarga la lista
    await expect(page.getByTestId('request-in')).toHaveCount(2);
    await page.locator('[data-user="u_bruno"]').getByTestId('request-accept').click();
    await expect(page.locator('[data-user="u_bruno"][data-testid="friend-row"]')).toBeVisible();
    await page.locator('[data-user="u_elena"]').getByTestId('request-reject').click();
    await expect(page.getByTestId('request-in')).toHaveCount(0);
    await expect(page.locator('[data-user="u_elena"]')).toHaveCount(0);
    await page.getByTestId('add-friend-input').fill('sofia');
    await page.getByTestId('add-friend-submit').click();
    await expect(page.getByTestId('add-friend-message')).toHaveText('Ya son amigos');
  });

  test('cancelar una solicitud enviada', async ({ page }) => {
    await open(page);
    await page.getByTestId('add-friend-input').fill('elena');
    await page.getByTestId('add-friend-submit').click();
    await page.getByTestId('request-cancel').click();
    await expect(page.getByTestId('request-out')).toHaveCount(0);
  });

  test('eliminar y bloquear piden confirmación; bloquear permite desbloquear', async ({ page }) => {
    await open(page);
    await page.locator('[data-user="u_sofia"]').getByTestId('friend-remove').click();
    await page.getByTestId('friends-confirm-no').click();
    await expect(page.getByTestId('friend-row')).toHaveCount(3);
    await page.locator('[data-user="u_sofia"]').getByTestId('friend-remove').click();
    await page.getByTestId('friends-confirm-yes').click();
    await expect(page.getByTestId('friend-row')).toHaveCount(2);
    await page.locator('[data-user="u_marco"]').getByTestId('friend-block').click();
    await page.getByTestId('friends-confirm-yes').click();
    await expect(page.getByTestId('friend-row')).toHaveCount(1);
    await expect(page.getByTestId('blocked-row')).toHaveCount(1);
    await page.getByTestId('unblock').click();
    await expect(page.getByTestId('blocked-row')).toHaveCount(0);
  });

  test('estado de error con reintento y estado vacío', async ({ page }) => {
    await page.goto(`${base}?view=ranking`);
    await page.evaluate(() => {
      const h = (window as any).__harness;
      h.friends_api.fail_next();
      h.go('friends');
    });
    await expect(page.getByTestId('friends-error')).toContainText('Sin conexión');
    await page.getByTestId('friends-retry').click();
    await expect(page.getByTestId('friends-list')).toBeVisible();
    for (const id of ['u_lucia', 'u_marco', 'u_sofia']) {
      await page.locator(`[data-user="${id}"]`).getByTestId('friend-remove').click();
      await page.getByTestId('friends-confirm-yes').click();
      await expect(page.locator(`[data-user="${id}"][data-testid="friend-row"]`)).toHaveCount(0);
    }
    await expect(page.getByTestId('friends-empty')).toBeVisible();
  });

  test('copiar enlace de invitación', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page);
    await page.getByTestId('copy-invite-link').click();
    await expect(page.getByTestId('friends-notice')).toHaveText('Enlace de invitación copiado');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/invitar\/ABC123$/);
  });

  test('móvil 390 px sin desborde horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page);
    await expect(page.getByTestId('friend-row')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('Invitación por enlace', () => {
  test('sin sesión guarda el código, pide iniciar sesión y vuelve a la invitación', async ({ page }) => {
    await open(page, 'view=invite&code=LUC111&signed_in=0');
    await expect(page.getByTestId('invite-login-required')).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('bs_invite_code'))).toBe('LUC111');
    await page.getByTestId('invite-login').click();
    await expect(page.getByTestId('invite-nickname')).toHaveText('lucia');
  });

  test('con sesión: muestra quién invita y envía la solicitud con un clic', async ({ page }) => {
    await open(page, 'view=invite&code=ELE555');
    await expect(page.getByTestId('invite-nickname')).toHaveText('elena');
    await page.getByTestId('invite-accept').click();
    await expect(page.getByTestId('invite-sent')).toHaveText('Solicitud enviada');
    await page.getByTestId('invite-done').click();
    await expect(page.getByTestId('request-out')).toHaveCount(1);
    expect(await page.evaluate(() => sessionStorage.getItem('bs_invite_code'))).toBeNull();
  });

  test('código inexistente', async ({ page }) => {
    await open(page, 'view=invite&code=NOPE');
    await expect(page.getByTestId('invite-error')).toHaveText('No encontramos a ese jugador');
  });
});

test.describe('Ranking e historial', () => {
  test('tabla ordenada con la fila propia resaltada y precisión con un decimal', async ({ page }) => {
    await open(page, 'view=ranking');
    const rows = page.getByTestId('ranking-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('lucia');
    await expect(rows.nth(0).getByTestId('ranking-accuracy')).toHaveText('41,2 %');
    const mine = page.locator('[data-self="true"]');
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText('comandante');
    await expect(mine.getByTestId('ranking-wins')).toHaveText('3');
    await expect(mine.getByTestId('ranking-losses')).toHaveText('1');
    await expect(mine.getByTestId('ranking-accuracy')).toHaveText('32,5 %');
    await expect(page.getByTestId('ranking-empty')).toHaveCount(0);
  });

  test('error con reintento', async ({ page }) => {
    await open(page, 'view=friends');
    await page.evaluate(() => {
      const h = (window as any).__harness;
      h.ranking_api.fail_next('boom');
      h.go('ranking');
    });
    await expect(page.getByTestId('ranking-error')).toBeVisible();
    await page.getByTestId('ranking-retry').click();
    await expect(page.getByTestId('ranking-row')).toHaveCount(3);
  });

  test('sin amigos: solo mi fila e invitación a agregar amigos', async ({ page }) => {
    await open(page, 'view=ranking&rows=solo');
    await expect(page.getByTestId('ranking-row')).toHaveCount(1);
    await expect(page.getByTestId('ranking-empty')).toContainText('Agrega amigos');
    await page.getByTestId('ranking-add-friends').click();
    await expect(page.getByTestId('friends-screen')).toBeVisible();
  });

  test('historial: paginación, exportar y volver', async ({ page }) => {
    await open(page, 'view=ranking');
    await page.getByTestId('ranking-history').click();
    await expect(page.getByTestId('history-row')).toHaveCount(20);
    await page.getByTestId('history-load-more').click();
    await expect(page.getByTestId('history-row')).toHaveCount(25);
    await expect(page.getByTestId('history-load-more')).toHaveCount(0);
    await page.getByTestId('history-export').first().click();
    await expect.poll(() => page.evaluate(() => (window as any).__harness.exports_done.length)).toBe(1);
    const done = await page.evaluate(() => (window as any).__harness.exports_done[0]);
    expect(done.filename).toMatch(/\.md$/);
    expect(done.markdown).toContain('Partida online');
    await page.getByTestId('history-back').click();
    await expect(page.getByTestId('ranking-screen')).toBeVisible();
  });

  test('historial vacío', async ({ page }) => {
    await open(page, 'view=history&matches=0');
    await expect(page.getByTestId('history-empty')).toHaveText('Aún no hay partidas online');
  });

  test('ranking e historial a 390 px sin desborde', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    for (const view of ['ranking', 'history']) {
      await open(page, `view=${view}`);
      await expect(page.getByTestId(view === 'ranking' ? 'ranking-row' : 'history-row').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
});
