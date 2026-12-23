import { expect, test, type Page } from '@playwright/test';

/**
 * Acceso y perfil online contra el doble de la API (`mock_auth_api`), servido por el arnés de Vite
 * `/online_auth_harness.html`. No depende de `App.tsx` ni de ningún backend.
 */
const harness = '/online_auth_harness.html?latencia=60';
const clave = 'Zorro-Azul-42';

async function open_login(page: Page, url = harness) {
  await page.goto(url);
  await expect(page.getByTestId('harness-estado')).toHaveAttribute('data-status', 'anonimo');
  await page.getByTestId('account-btn').click();
  await expect(page.getByTestId('auth-screen')).toBeVisible();
}

async function register(page: Page, usuario: string, pass = clave) {
  await page.getByTestId('auth-tab-registro').click();
  await page.getByTestId('auth-usuario').fill(usuario);
  await page.getByTestId('auth-clave').fill(pass);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('profile-page')).toBeVisible();
}

test.use({ viewport: { width: 390, height: 844 } }); // móvil primero

test.describe('acceso y perfil online (doble de auth)', () => {
  test('sin cuenta el juego local sigue disponible y el aviso de recuperación está en el registro', async ({ page }) => {
    await page.goto(harness);
    await expect(page.getByTestId('harness-jugar-local')).toBeVisible();
    await page.getByTestId('account-btn').click();
    await expect(page.getByTestId('auth-screen')).toBeVisible();
    await page.getByTestId('auth-tab-registro').click();
    await expect(page.getByTestId('auth-aviso-gmail')).toContainText('Sin Gmail vinculado');
    await expect(page.getByTestId('auth-antibot-slot')).toBeVisible();
    await expect(page.getByTestId('auth-google-btn')).toBeDisabled();
    await page.getByTestId('auth-cancel').click();
    await expect(page.getByTestId('auth-screen')).toHaveCount(0);
    await expect(page.getByTestId('harness-jugar-local')).toBeVisible();
  });

  test('el registro valida usuario y clave en cliente y muestra el medidor', async ({ page }) => {
    await open_login(page);
    await page.getByTestId('auth-tab-registro').click();
    await page.getByTestId('auth-usuario').fill('ab');
    await page.getByTestId('auth-clave').fill('12345678');
    await expect(page.getByTestId('auth-clave-reglas-no_comun')).toHaveAttribute('data-ok', 'false');
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('auth-usuario-error')).toContainText('al menos 3');
    await expect(page.getByTestId('auth-clave-error')).toContainText('común');
    await page.getByTestId('auth-usuario').fill('con espacio');
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('auth-usuario-error')).toContainText('letras sin tildes');
    await page.getByTestId('auth-usuario').fill('capitan_7');
    await page.getByTestId('auth-clave').fill('corta');
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('auth-clave-error')).toContainText('al menos 8');
    await page.getByTestId('auth-clave').fill(clave);
    await expect(page.getByTestId('auth-clave-reglas')).toHaveAttribute('data-strength', '3');
  });

  test('registro correcto abre el perfil y recargar conserva la sesión', async ({ page }) => {
    await open_login(page);
    await register(page, 'Capitan_7');
    await expect(page.getByTestId('profile-usuario')).toHaveText('capitan_7');
    await expect(page.getByTestId('profile-friend-code')).toHaveText(/^[A-Z0-9]{8}$/);
    await expect(page.getByTestId('profile-general')).toBeVisible();
    await expect(page.getByTestId('profile-gmail-aviso')).toBeVisible();
    await expect(page.getByTestId('profile-gmail-link')).toBeDisabled();
    await page.reload();
    await expect(page.getByTestId('harness-estado')).toHaveAttribute('data-status', 'listo');
    await expect(page.getByTestId('account-btn')).toHaveText('capitan_7');
  });

  test('usuario ya en uso (sin distinguir mayúsculas) muestra el mensaje y no crea nada', async ({ page }) => {
    await open_login(page);
    await page.evaluate(() => (window as unknown as { __mock_auth__: { seed_user(u: string, c: string): void } }).__mock_auth__.seed_user('capitan_7', 'Otra-Clave-99'));
    await page.getByTestId('auth-tab-registro').click();
    await page.getByTestId('auth-usuario').fill('CAPITAN_7');
    await page.getByTestId('auth-clave').fill(clave);
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('auth-error')).toHaveText('Ese usuario ya está en uso');
    await expect(page.getByTestId('profile-page')).toHaveCount(0);
  });

  test('estado de carga durante el acceso', async ({ page }) => {
    await open_login(page, '/online_auth_harness.html?latencia=700');
    await page.evaluate(() => (window as unknown as { __mock_auth__: { seed_user(u: string, c: string): void } }).__mock_auth__.seed_user('capitan', 'Zorro-Azul-42'));
    await page.getByTestId('auth-usuario').fill('capitan');
    await page.getByTestId('auth-clave').fill(clave);
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('auth-submit')).toBeDisabled();
    await expect(page.getByTestId('auth-submit')).toContainText('Entrando');
    await expect(page.getByTestId('profile-page')).toBeVisible();
  });

  test('usuario inexistente y clave incorrecta muestran exactamente el mismo error; 3 fallos activan la espera', async ({ page }) => {
    await open_login(page);
    await page.evaluate(() => (window as unknown as { __mock_auth__: { seed_user(u: string, c: string): void } }).__mock_auth__.seed_user('capitan', 'Zorro-Azul-42'));
    const logins = () => page.evaluate(() => (window as unknown as { __mock_auth__: { calls: string[] } }).__mock_auth__.calls.filter((c) => c === 'POST /api/auth/login').length);
    /** Envía y espera a que el doble haya respondido (la petición ya contó y el botón volvió a estar activo). */
    const attempt = async (u: string, c: string) => {
      const n = await logins();
      await page.getByTestId('auth-usuario').fill(u);
      await page.getByTestId('auth-clave').fill(c);
      await page.getByTestId('auth-submit').click();
      await expect.poll(logins).toBe(n + 1);
      await expect(page.getByTestId('auth-error')).toBeVisible();
    };
    await attempt('fantasma', 'cualquiera-123');
    await expect(page.getByTestId('auth-error')).toHaveText('Usuario o clave incorrectos');
    const unknown_text = await page.getByTestId('auth-error').innerText();
    await attempt('capitan', 'clave-equivocada');
    await expect(page.getByTestId('auth-error')).toHaveText(unknown_text);
    await attempt('capitan', 'clave-equivocada');
    await attempt('capitan', 'clave-equivocada');
    await expect(page.getByTestId('auth-error')).toHaveText(unknown_text);
    await attempt('capitan', clave); // cuarto intento: bloqueado aunque la clave sea correcta
    await expect(page.getByTestId('auth-error')).toContainText('Demasiados intentos');
    await expect(page.getByTestId('auth-retry')).toBeVisible();
    await expect(page.getByTestId('auth-submit')).toBeDisabled();
  });

  test('entrar sin distinguir mayúsculas y cerrar sesión devuelve al estado anónimo', async ({ page }) => {
    await open_login(page);
    await page.evaluate(() => (window as unknown as { __mock_auth__: { seed_user(u: string, c: string): void } }).__mock_auth__.seed_user('capitan', 'Zorro-Azul-42'));
    await page.getByTestId('auth-usuario').fill('CAPITAN');
    await page.getByTestId('auth-clave').fill(clave);
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('profile-usuario')).toHaveText('capitan');
    await page.getByTestId('profile-logout').click();
    await expect(page.getByTestId('harness-estado')).toHaveAttribute('data-status', 'anonimo');
    await expect(page.getByTestId('harness-jugar-local')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('harness-estado')).toHaveAttribute('data-status', 'anonimo');
  });

  test('perfil: cambiar el general actualiza la vista previa y se guarda', async ({ page }) => {
    await open_login(page);
    await register(page, 'capitan_7');
    const before = await page.getByTestId('profile-general').innerHTML();
    await page.getByTestId('profile-seed-random').click();
    await expect.poll(() => page.getByTestId('profile-general').innerHTML()).not.toBe(before);
    await page.getByTestId('profile-seed-save').click();
    await expect(page.getByTestId('profile-seed-msg')).toHaveText('General guardado.');
    await page.reload();
    await page.getByTestId('account-btn').click();
    await expect(page.getByTestId('profile-seed-input')).not.toHaveValue('capitan_7');
  });

  test('perfil: cambiar clave valida la actual y luego se entra con la nueva', async ({ page }) => {
    await open_login(page);
    await register(page, 'capitan_7');
    await page.getByTestId('profile-pass-actual').fill('incorrecta-1');
    await page.getByTestId('profile-pass-nueva').fill('Nueva-Clave-77');
    await page.getByTestId('profile-pass-submit').click();
    await expect(page.getByTestId('profile-pass-error')).toHaveText('La clave actual no es correcta');
    await page.getByTestId('profile-pass-actual').fill(clave);
    await page.getByTestId('profile-pass-nueva').fill('12345678');
    await page.getByTestId('profile-pass-submit').click();
    await expect(page.getByTestId('profile-pass-error')).toContainText('común');
    await page.getByTestId('profile-pass-nueva').fill('Nueva-Clave-77');
    await page.getByTestId('profile-pass-submit').click();
    await expect(page.getByTestId('profile-pass-msg')).toContainText('Clave cambiada');
    await page.getByTestId('profile-logout').click();
    await page.getByTestId('account-btn').click();
    await page.getByTestId('auth-usuario').fill('capitan_7');
    await page.getByTestId('auth-clave').fill('Nueva-Clave-77');
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('profile-page')).toBeVisible();
  });

  test('perfil: cerrar sesión en todos los dispositivos invalida las sesiones', async ({ page }) => {
    await open_login(page);
    await register(page, 'capitan_7');
    await page.getByTestId('profile-logout-all').click();
    await expect(page.getByTestId('harness-estado')).toHaveAttribute('data-status', 'anonimo');
    const sessions = await page.evaluate(() => (window as unknown as { __mock_auth__: { active_sessions(): number } }).__mock_auth__.active_sessions());
    expect(sessions).toBe(0);
  });

  test('borrar cuenta: cancelar no borra; exige usuario y clave; al confirmar libera el usuario', async ({ page }) => {
    await open_login(page);
    await register(page, 'capitan_7');
    await page.getByTestId('profile-delete-open').click();
    await expect(page.getByTestId('delete-confirm')).toBeDisabled();
    await page.getByTestId('delete-cancel').click();
    await expect(page.getByTestId('delete-dialog')).toHaveCount(0);
    const exists = () => page.evaluate(() => (window as unknown as { __mock_auth__: { user_exists(u: string): boolean } }).__mock_auth__.user_exists('capitan_7'));
    expect(await exists()).toBe(true);

    await page.getByTestId('profile-delete-open').click();
    await page.getByTestId('delete-usuario').fill('capitan_7');
    await expect(page.getByTestId('delete-confirm')).toBeDisabled(); // falta la clave
    await page.getByTestId('delete-clave').fill('clave-equivocada');
    await page.getByTestId('delete-confirm').click();
    await expect(page.getByTestId('delete-error')).toHaveText('La clave actual no es correcta');
    expect(await exists()).toBe(true);

    await page.getByTestId('delete-clave').fill(clave);
    await page.getByTestId('delete-confirm').click();
    await expect(page.getByTestId('harness-estado')).toHaveAttribute('data-status', 'anonimo');
    expect(await exists()).toBe(false);
  });
});
