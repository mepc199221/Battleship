// Fase de Anclas/artefactos contra QA (usuarios desechables qa_art_*, borrados al final). NO ejecutar contra producción.
// Comprueba: aislamiento, bonificación, compra idempotente, doble gasto concurrente, saldo cifrado en la base, libro inmutable.
// Regla de datos sensibles: no se imprimen ids, saldos ni claves; solo PASS/FAIL.
import { SUPABASE_URL, SERVICE, BASE, api, borrar_usuario, check, clave_aleatoria, crear_usuario, resumen, sql } from './lib.mjs';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Siembra saldo en un monedero DESECHABLE de QA usando el mismo módulo de cifrado del servidor (clave de .env; nunca se imprime).
async function sembrar_saldo(user_id, cantidad) {
  const salida = join(mkdtempSync(join(tmpdir(), 'qa_art_')), 'cripto.mjs');
  execFileSync('npx', ['esbuild', 'api/_lib/artefactos/cripto.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${salida}`, '--log-level=error'], { stdio: 'inherit', shell: true });
  const { crear_cripto } = await import('file:///' + salida.replace(/\\/g, '/'));
  const c = crear_cripto();
  const f = (await sql(`select version, saldo_cifrado from public.wallets where user_id = '${user_id}'`))[0];
  const e = c.abrir_estado(user_id, f.saldo_cifrado);
  const nuevo = c.sellar_estado(user_id, { ...e, s: cantidad });
  const r = await sql(`select public.art_cas('${user_id}'::uuid, ${f.version}, '${nuevo}') as ok`);
  return r[0]?.ok === true;
}

if (/battleship-online-roan/i.test(BASE) && !process.env.QA_PERMITIR_PROD) { console.error('Rechazado: parece producción.'); process.exit(2); }
const ids = [];
async function usuario(n) {
  const clave = clave_aleatoria(); const u = `qa_art_${n}_${Math.random().toString(36).slice(2, 4)}`;
  const c = await crear_usuario(u, clave); if (!c.id) throw new Error('no se pudo crear usuario'); ids.push(c.id);
  const l = await api('POST', '/api/auth/login', { cuerpo: { usuario: u, clave } });
  return { id: c.id, token: l.datos.access_token };
}
const g = (u, ruta) => api('GET', `/api/artefactos/${ruta}`, { token: u.token });
const p = (u, ruta, cuerpo) => api('POST', `/api/artefactos/${ruta}`, { token: u.token, cuerpo });
try {
  const a = await usuario('a'), b = await usuario('b');
  console.log('### Acceso');
  check('sin token: 401', (await api('GET', '/api/artefactos/saldo')).status === 401);
  check('saldo inicial 200 con balance numérico', (await g(a, 'saldo')).datos?.balance !== undefined);
  const cat = await g(a, 'catalogo');
  check('catálogo con artículos', cat.status === 200 && cat.datos.items?.length > 5);
  console.log('### Bonificación');
  const b1 = await p(a, 'bonificacion', {});
  check('bonificación diaria 200', b1.status === 200 && b1.datos.amount > 0);
  check('segunda bonificación el mismo día: 409 already_claimed', (await p(a, 'bonificacion', {})).status === 409);
  check('saldo = bonificación', (await g(a, 'saldo')).datos.balance === b1.datos.amount);
  console.log('### Compra');
  check('siembra de saldo en el monedero desechable', await sembrar_saldo(a.id, 700));
  const bal2 = (await g(a, 'saldo')).datos.balance;
  const caro = cat.datos.items.reduce((m, i) => (i.price > m.price ? i : m), cat.datos.items[0]);
  check('saldo insuficiente: 402', (await p(a, 'comprar', { item_id: caro.id, qty: 1, idem_key: randomUUID() })).status === 402);
  const bal = bal2;
  const barato = cat.datos.items.filter((i) => i.price <= bal && i.kind === 'consumible').sort((x, y) => x.price - y.price)[0];
  if (!barato) check('hay un consumible comprable con la bonificación', false);
  else {
    const k = randomUUID();
    const c1 = await p(a, 'comprar', { item_id: barato.id, qty: 1, idem_key: k });
    check('compra 200', c1.status === 200 && c1.datos.ok);
    const c2 = await p(a, 'comprar', { item_id: barato.id, qty: 1, idem_key: k });
    check('reintento con la misma idem_key: replay y no cobra dos veces', c2.status === 200 && c2.datos.replay === true && c2.datos.balance === c1.datos.balance);
    const inv = await g(a, 'inventario');
    check('inventario refleja 1 unidad', inv.datos.items.find((i) => i.item_id === barato.id)?.qty === 1);
    check('el otro usuario no tiene ese artículo', !(await g(b, 'inventario')).datos.items.find((i) => i.item_id === barato.id));
    console.log('### Doble gasto concurrente');
    const restante = (await g(a, 'saldo')).datos.balance;
    const veces = Math.floor(restante / barato.price) + 4;
    const rs = await Promise.all(Array.from({ length: veces }, () => p(a, 'comprar', { item_id: barato.id, qty: 1, idem_key: randomUUID() })));
    const ok = rs.filter((r) => r.status === 200).length;
    const fin = (await g(a, 'saldo')).datos.balance;
    check('concurrencia: nunca saldo negativo', fin >= 0);
    check('concurrencia: lo cobrado cuadra con las compras aceptadas', restante - fin === ok * barato.price);
  }
  console.log('### Privacidad en la base de datos');
  const fila = await sql(`select saldo_cifrado from public.wallets where user_id = '${a.id}'`).catch(() => null);
  const txt = JSON.stringify(fila ?? '');
  check('el saldo se guarda cifrado (paquete bn1., sin entero en claro)', /bn1\./.test(txt));
  const r = await fetch(`${SUPABASE_URL}/rest/v1/wallets?select=*`, { headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY ?? '', authorization: `Bearer ${a.token}` } });
  check('un usuario autenticado no puede leer wallets por PostgREST', r.status >= 400 || (await r.json().catch(() => [])).length === 0);
  const del = await sql(`delete from public.wallet_ledger where user_id = '${a.id}'`).then(() => 'ok').catch(() => 'bloqueado');
  check('el libro es inmutable (DELETE bloqueado incluso con acceso de servicio)', del === 'bloqueado');
} finally {
  for (const id of ids) await borrar_usuario(id).catch(() => {});
}
resumen();
