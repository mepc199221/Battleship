// Fase de salas «artefactos» (regla de sala + artículo Desvío) contra QA. Usuarios desechables qa_sal_*, borrados al final.
// NO ejecutar contra producción. Regla de datos sensibles: solo se imprime PASS/FAIL (sin ids, saldos ni claves).
// Partidas (salas) creadas: R0 clásica, S1 batalla completa, S2 devolución, S3 y S4 concurrencia (5 en total, tope 10).
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ANON, BASE, SUPABASE_URL, api, borrar_usuario, check, clave_aleatoria, crear_usuario, dormir, flota_aleatoria, resumen, sql } from './lib.mjs';
import { resultado_esperado } from './juego.mjs';

if (/battleship-online-roan/i.test(BASE) && !process.env.QA_PERMITIR_PROD) { console.error('Rechazado: parece producción.'); process.exit(2); }

// Siembra saldo en un monedero DESECHABLE con el mismo módulo de cifrado del servidor (clave de .env; nunca se imprime).
let crear_cripto = null;
async function sembrar_saldo(user_id, cantidad) {
  if (!crear_cripto) {
    const salida = join(mkdtempSync(join(tmpdir(), 'qa_sal_')), 'cripto.mjs');
    execFileSync('npx', ['esbuild', 'api/_lib/artefactos/cripto.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${salida}`, '--log-level=error'], { stdio: 'inherit', shell: true });
    crear_cripto = (await import('file:///' + salida.replace(/\\/g, '/'))).crear_cripto;
  }
  const c = crear_cripto();
  const f = (await sql(`select version, saldo_cifrado from public.wallets where user_id = '${user_id}'`))[0];
  const e = c.abrir_estado(user_id, f.saldo_cifrado);
  const nuevo = c.sellar_estado(user_id, { ...e, s: cantidad });
  return (await sql(`select public.art_cas('${user_id}'::uuid, ${f.version}, '${nuevo}') as ok`))[0]?.ok === true;
}

const ids = [];
const clientes = [];
const sfx = Math.random().toString(36).slice(2, 4);
async function usuario(n) {
  const clave = clave_aleatoria(); const nombre = `qa_sal_${n}${sfx}`;
  const c = await crear_usuario(nombre, clave); if (!c.id) throw new Error('no se pudo crear usuario');
  ids.push(c.id);
  const l = await api('POST', '/api/auth/login', { cuerpo: { usuario: nombre, clave } });
  const u = { id: c.id, token: l.datos.access_token };
  u.api = (m, r, cuerpo) => api(m, r, { token: u.token, cuerpo });
  return u;
}
const cuerpo_error = (r) => JSON.stringify(r.datos).slice(0, 160);
const qty_desvio = async (u) => (await u.api('GET', '/api/artefactos/inventario')).datos?.items?.find((i) => i.item_id === 'desvio')?.qty ?? 0;
async function dar_desvio(u, unidades) {
  await u.api('POST', '/api/artefactos/bonificacion', {}); // crea el monedero
  if (!(await sembrar_saldo(u.id, 400 * unidades))) throw new Error('no se pudo sembrar saldo');
  for (let i = 0; i < unidades; i++) {
    const r = await u.api('POST', '/api/artefactos/comprar', { item_id: 'desvio', qty: 1, idem_key: randomUUID() });
    if (r.status !== 200) throw new Error(`compra de siembra fallida (${r.status})`);
  }
}
async function suscribir(u, code, recibidos) {
  const c = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  await c.realtime.setAuth(u.token); clientes.push(c);
  await new Promise((resolve) => {
    const ch = c.channel(`room:${code}`, { config: { private: true } });
    ch.on('broadcast', { event: '*' }, (m) => recibidos.push({ ev: m.event, p: m.payload }));
    ch.subscribe((s) => { if (['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(s)) resolve(); });
    setTimeout(resolve, 10000);
  });
}
async function sala(host, guest, rules) {
  const r = await host.api('POST', '/api/rooms', rules ? { rules } : {});
  const code = r.datos?.code;
  if (guest) await guest.api('POST', '/api/rooms/join', { code });
  return { code, r };
}

try {
  const A = await usuario('a'), B = await usuario('b'), C = await usuario('c'), D = await usuario('d');
  await dar_desvio(A, 2); await dar_desvio(C, 1);
  check('siembra: A tiene 2 Desvíos y C 1; B y D ninguno', (await qty_desvio(A)) === 2 && (await qty_desvio(C)) === 1 && (await qty_desvio(B)) === 0 && (await qty_desvio(D)) === 0);

  console.log('### Crear salas y GET info');
  const def = await sala(A, null, undefined);
  check('crear sin rules: 201 con code', def.r.status === 201 && /^[A-Z0-9]{4,8}$/.test(def.code ?? ''), cuerpo_error(def.r));
  const cla = await A.api('POST', '/api/rooms', { rules: 'clasica' });
  check('crear con rules=clasica: 201', cla.status === 201, cuerpo_error(cla));
  check('rules inválida: 400 invalid_request', (await A.api('POST', '/api/rooms', { rules: 'xyz' })).status === 400);
  const i_def = await B.api('GET', `/api/rooms/info?code=${def.code}`);
  check('info de la sala por defecto: rules=clasica, waiting, joinable', i_def.status === 200 && i_def.datos.rules === 'clasica' && i_def.datos.status === 'waiting' && i_def.datos.joinable === true, cuerpo_error(i_def));
  const art = await A.api('POST', '/api/rooms', { rules: 'artefactos' });
  check('crear con rules=artefactos: 201', art.status === 201 && art.datos.code, cuerpo_error(art));
  const i_art = await B.api('GET', `/api/rooms/info?code=${art.datos.code}`);
  check('info de la sala artefactos: rules=artefactos y sin datos del tablero', i_art.status === 200 && i_art.datos.rules === 'artefactos' && !('boards' in i_art.datos) && !('own_fleet' in i_art.datos), cuerpo_error(i_art));
  check('info sin token: 401', (await api('GET', `/api/rooms/info?code=${art.datos.code}`)).status === 401);
  check('info de código inexistente: 404', (await B.api('GET', '/api/rooms/info?code=ZZZZZZ')).status === 404);
  // limpiar las salas de espera que no se usan
  await A.api('POST', '/api/rooms/abandon', { code: def.code }); await A.api('POST', '/api/rooms/abandon', { code: cla.datos.code }); await A.api('POST', '/api/rooms/abandon', { code: art.datos.code });

  console.log('### R0: sala clásica rechaza artículos');
  const R0 = await sala(A, B, 'clasica');
  const r0 = await A.api('POST', '/api/rooms/ready', { code: R0.code, ships: flota_aleatoria(), item: 'desvio' });
  check('ready con item en sala clásica: 409 items_not_allowed', r0.status === 409 && /items_not_allowed/.test(cuerpo_error(r0)), cuerpo_error(r0));
  check('el 409 no descuenta nada del inventario', (await qty_desvio(A)) === 2);
  const r0b = await A.api('POST', '/api/rooms/ready', { code: R0.code, ships: flota_aleatoria() });
  check('la sala clásica sigue aceptando un ready normal (sin item)', r0b.status === 200, cuerpo_error(r0b));
  await A.api('POST', '/api/rooms/abandon', { code: R0.code });

  console.log('### S1: declaración, descuento, visibilidad, disparos con Desvío');
  const rec_a = [], rec_b = [];
  const S1 = await sala(A, null, 'artefactos');
  await suscribir(A, S1.code, rec_a);
  const j1 = await B.api('POST', '/api/rooms/join', { code: S1.code });
  await suscribir(B, S1.code, rec_b);
  check('S1: B se une a la sala artefactos y la ve como artefactos', j1.status === 200 && j1.datos.rules === 'artefactos', cuerpo_error(j1));
  const flota = { [A.id]: flota_aleatoria(), [B.id]: flota_aleatoria() };
  const mala1 = await B.api('POST', '/api/rooms/ready', { code: S1.code, ships: flota[B.id], item: 'desvio' });
  check('ready con Desvío sin existencias: 403 not_owned', mala1.status === 403 && /not_owned/.test(cuerpo_error(mala1)), cuerpo_error(mala1));
  const st_b0 = (await B.api('GET', `/api/rooms/state?code=${S1.code}`)).datos;
  check('el rechazo not_owned revierte también el ready (B sigue sin estar listo ni declarar)', st_b0.you_ready === false && st_b0.loadouts.you === null, JSON.stringify({ r: st_b0.you_ready, l: st_b0.loadouts }));
  check('ready con artículo desconocido: 400', (await A.api('POST', '/api/rooms/ready', { code: S1.code, ships: flota[A.id], item: 'escudo' })).status === 400);
  check('ready con item no textual: 400', (await A.api('POST', '/api/rooms/ready', { code: S1.code, ships: flota[A.id], item: 7 })).status === 400);
  check('los rechazos no descuentan inventario', (await qty_desvio(A)) === 2);
  const ra = await A.api('POST', '/api/rooms/ready', { code: S1.code, ships: flota[A.id], item: 'desvio' });
  check('A declara Desvío en ready: 200', ra.status === 200, cuerpo_error(ra));
  check('se descuenta 1 unidad al declarar (2 -> 1)', (await qty_desvio(A)) === 1);
  const ra2 = await A.api('POST', '/api/rooms/ready', { code: S1.code, ships: flota[A.id], item: 'desvio' });
  check('un segundo ready de A: 409 already_ready y no descuenta otra vez', ra2.status === 409 && (await qty_desvio(A)) === 1, cuerpo_error(ra2));
  const sa = (await A.api('GET', `/api/rooms/state?code=${S1.code}`)).datos, sb = (await B.api('GET', `/api/rooms/state?code=${S1.code}`)).datos;
  check('state.loadouts visible a ambos: A (you) y B (opponent) ven desvio con 2 cargas', sa.loadouts?.you?.item_id === 'desvio' && sa.loadouts.you.charges_left === 2 && sb.loadouts?.opponent?.item_id === 'desvio' && sb.loadouts.opponent.charges_left === 2 && sb.loadouts.you === null && sa.rules === 'artefactos', JSON.stringify({ a: sa.loadouts, b: sb.loadouts }));
  const rb = await B.api('POST', '/api/rooms/ready', { code: S1.code, ships: flota[B.id] });
  check('B despliega sin artículo y empieza la batalla', rb.status === 200 && rb.datos.status === 'battle' && rb.datos.turn_player_id, cuerpo_error(rb));
  await dormir(2500);
  const ev_a = rec_a.filter((e) => e.ev === 'loadout_declared'), ev_b = rec_b.filter((e) => e.ev === 'loadout_declared');
  const ok_ev = (l) => l.length === 1 && l[0].p?.item_id === 'desvio' && l[0].p?.charges_left === 2 && l[0].p?.player_id === A.id;
  check('evento loadout_declared llega a ambos jugadores (Realtime) con item y 2 cargas', ok_ev(ev_a) && ok_ev(ev_b), JSON.stringify({ a: ev_a.length, b: ev_b.length }));

  // Disparos: B apunta tres veces a la misma casilla de buque de A (desviado, desviado, impacto); A dispara solo a agua de B.
  const barcos_a = new Set(flota[A.id].flatMap((s) => s.cells)), barcos_b = new Set(flota[B.id].flatMap((s) => s.cells));
  const X = flota[A.id][0].cells[0];
  const cola_b = [X, X, X, ...[...barcos_a].filter((c) => c !== X)];
  const agua_b = []; for (const f of 'ABCDEFGHIJ') for (let n = 1; n <= 10; n++) if (!barcos_b.has(`${f}${n}`)) agua_b.push(`${f}${n}`);
  const acertadas_b = new Set(), caidas = []; const resp = []; let turno = rb.datos.turn_player_id, fin = null, vistas_ok = null;
  let intentos = 0, fallo_disparo = null, dispararon_b = 0;
  while (!fin && intentos++ < 120) {
    const yo = turno === A.id ? A : B;
    const celda = yo === B ? cola_b.shift() : agua_b.shift();
    const r = await yo.api('POST', '/api/rooms/shoot', { code: S1.code, cell: celda });
    if (r.status !== 200) { fallo_disparo = `${r.status} ${cuerpo_error(r)}`; break; }
    const d = r.datos;
    if (yo === B) {
      dispararon_b++;
      resp.push({ celda, d });
      if (d.deflected) caidas.push(d.cell); else acertadas_b.add(celda);
      if (dispararon_b === 3) { // comprobar vistas con el Desvío ya agotado y la batalla en curso
        const [va, vb] = await Promise.all([A.api('GET', `/api/rooms/state?code=${S1.code}`), B.api('GET', `/api/rooms/state?code=${S1.code}`)]);
        vistas_ok = { va: va.datos, vb: vb.datos };
      }
    } else if (d.result !== 'water') fallo_disparo = `A acertó a agua esperada: ${d.result}`;
    if (d.game_over) { fin = d; break; }
    turno = d.turn_player_id;
  }
  check('la partida S1 se jugó sin errores de disparo', !fallo_disparo && fin, String(fallo_disparo));
  const [d1, d2, d3] = resp.map((x) => x.d);
  check('1er disparo a casilla de buque con Desvío: deflected, agua, sin ship_id, 1 carga restante', d1?.deflected === true && d1.result === 'water' && d1.ship_id === null && d1.deflect_charges_left === 1, JSON.stringify(d1));
  check('el desvío cae en otra casilla (cell != apuntada), que NO es de buque de A', d1 && d1.cell !== X && !barcos_a.has(d1.cell), JSON.stringify({ cae: d1?.cell === X }));
  check('2º disparo a la misma casilla: sigue libre (no "ya disparada"), desviado de nuevo, 0 cargas', d2?.deflected === true && d2.deflect_charges_left === 0 && d2.cell !== X && d2.cell !== d1?.cell && !barcos_a.has(d2.cell), JSON.stringify(d2));
  check('3er disparo a la misma casilla: sin cargas, impacto real y sin marca deflected', d3 && !d3.deflected && (d3.result === 'hit' || d3.result === 'sunk') && d3.ship_id && !('cell' in d3), JSON.stringify(d3));
  check('en el resto de disparos de B no hay desvíos ni resultados que no coincidan con el oráculo', (() => {
    const hechos = new Set(); let ok = true;
    for (const x of resp.slice(2)) { const e = resultado_esperado(flota[A.id], hechos, x.celda); if (x.d.result !== e.result || (x.d.ship_id ?? null) !== e.ship_id || x.d.deflected) ok = false; hechos.add(x.celda); }
    return ok;
  })());
  check('B gana tras hundir los 17 impactos; game_over y winner correcto', fin?.game_over === true && fin.winner_id === B.id, JSON.stringify(fin));
  check('el rival (B) NO ve la flota de A en curso: sin fleets y sin la casilla apuntada marcada', vistas_ok && !vistas_ok.vb.fleets && !vistas_ok.vb.shots_fired.some((s) => s.cell === X && s.n <= 3 && s.deflected !== true) && vistas_ok.vb.shots_fired.filter((s) => s.deflected).length === 2 && !JSON.stringify(vistas_ok.vb).includes('aimed'));
  check('en curso, A ve los 2 disparos desviados como agua en shots_received y sus cargas bajan a 0', vistas_ok && vistas_ok.va.shots_received.filter((s) => s.deflected).length === 2 && vistas_ok.va.loadouts.you.charges_left === 0 && vistas_ok.vb.loadouts.opponent.charges_left === 0);
  check('ninguna vista en curso trae las flotas (fleets ausente en A y en B)', vistas_ok && !vistas_ok.va.fleets && !vistas_ok.vb.fleets);
  await dormir(1500);
  const sa_f = (await A.api('GET', `/api/rooms/state?code=${S1.code}`)).datos;
  check('terminada: se revelan las flotas', Boolean(sa_f.fleets?.opponent) && sa_f.status === 'finished');
  const eventos_b = rec_b.filter((e) => e.ev === 'shot_resolved');
  check('los eventos shot_resolved por Realtime no revelan la casilla apuntada (solo la de caída)', eventos_b.length >= 3 && eventos_b.slice(0, 2).every((e) => e.p?.deflected === true && e.p.cell !== X && !JSON.stringify(e.p).includes(`"${X}"`)) || eventos_b.length === 0, JSON.stringify(eventos_b.slice(0, 2).map((e) => Object.keys(e.p ?? {}))));
  check('inventario de A tras una batalla jugada: 1 (no hay devolución)', (await qty_desvio(A)) === 1);

  console.log('### Ranking e historial aparte');
  const rid = (await sql(`select id from public.rooms where code='${S1.code}'`))[0].id;
  const n_mr = (await sql(`select count(*)::int as n from public.match_results where room_id='${rid}'`))[0].n;
  const n_amr = (await sql(`select count(*)::int as n from public.artifact_match_results where room_id='${rid}'`))[0].n;
  check('la partida artefactos NO está en match_results (ranking) y sí en artifact_match_results', n_mr === 0 && n_amr === 1, `${n_mr}/${n_amr}`);
  const n_mr_u = (await sql(`select count(*)::int as n from public.match_results where winner_id in ('${A.id}','${B.id}') or loser_id in ('${A.id}','${B.id}')`))[0].n;
  check('ni A ni B tienen filas en match_results', n_mr_u === 0, String(n_mr_u));
  const pa = await A.api('GET', '/api/artefactos/partidas'), pb = await B.api('GET', '/api/artefactos/partidas');
  check('GET partidas de A: 1 partida, perdida, con 19 disparos del rival', pa.status === 200 && pa.datos.matches.length === 1 && pa.datos.matches[0].won === false && pa.datos.matches[0].room_id === rid && pa.datos.matches[0].opponent_shots === 19, cuerpo_error(pa));
  check('GET partidas de B: 1 partida, ganada, 17 aciertos', pb.status === 200 && pb.datos.matches.length === 1 && pb.datos.matches[0].won === true && pb.datos.matches[0].hits === 17, cuerpo_error(pb));
  const pc = await C.api('GET', '/api/artefactos/partidas'), pd = await D.api('GET', '/api/artefactos/partidas');
  check('aislamiento: C y D (ajenos a la partida) ven 0 partidas', pc.datos.matches.length === 0 && pd.datos.matches.length === 0);
  check('partidas sin token: 401', (await api('GET', '/api/artefactos/partidas')).status === 401);
  check('aislamiento: un ajeno (C) no puede leer el estado, disparar ni hacer ready en la sala de A y B',
    (await C.api('GET', `/api/rooms/state?code=${S1.code}`)).status !== 200 && (await C.api('POST', '/api/rooms/shoot', { code: S1.code, cell: 'A1' })).status === 403 && (await C.api('POST', '/api/rooms/ready', { code: S1.code, ships: flota_aleatoria(), item: 'desvio' })).status === 403);
  check('aislamiento: el inventario de C (1) no cambió por lo de A y B no tiene Desvíos', (await qty_desvio(C)) === 1 && (await qty_desvio(B)) === 0);

  console.log('### S2: devolución única si la sala se cierra sin batalla');
  const S2 = await sala(A, B, 'artefactos');
  const s2r = await A.api('POST', '/api/rooms/ready', { code: S2.code, ships: flota_aleatoria(), item: 'desvio' });
  check('S2: A declara Desvío (1 -> 0)', s2r.status === 200 && (await qty_desvio(A)) === 0, cuerpo_error(s2r));
  const ab1 = await A.api('POST', '/api/rooms/abandon', { code: S2.code });
  check('S2: la sala se cierra (abandon 200)', ab1.status === 200 && ab1.datos.status === 'abandoned', cuerpo_error(ab1));
  check('S2: se devuelve el artículo (0 -> 1)', (await qty_desvio(A)) === 1);
  const ab2 = await A.api('POST', '/api/rooms/abandon', { code: S2.code });
  await A.api('GET', `/api/rooms/state?code=${S2.code}`); await B.api('GET', `/api/rooms/state?code=${S2.code}`); await A.api('POST', '/api/rooms/heartbeat', { code: S2.code });
  check('S2: repetir el cierre / leer el estado no devuelve de nuevo (sigue 1)', ab2.status === 409 && (await qty_desvio(A)) === 1, `${ab2.status}`);
  const rid2 = (await sql(`select id from public.rooms where code='${S2.code}'`))[0].id;
  const dev = (await sql(`select count(*)::int as n from public.inventory_log where reason='sala_devolucion' and user_id='${A.id}'`))[0].n;
  check('S2: el libro de inventario tiene exactamente 1 devolución y 1 declaración de A en esa sala', dev === 1 && (await sql(`select count(*)::int as n from public.room_loadouts where room_id='${rid2}' and devuelto`))[0].n === 1);
  check('S2: la sala cerrada sin batalla no crea historial de partidas', (await A.api('GET', '/api/artefactos/partidas')).datos.matches.length === 1);

  console.log('### S3/S4: concurrencia con 1 unidad en dos salas');
  const S3 = await sala(C, D, 'artefactos'), S4 = await sala(C, D, 'artefactos');
  const [c3, c4] = await Promise.all([
    C.api('POST', '/api/rooms/ready', { code: S3.code, ships: flota_aleatoria(), item: 'desvio' }),
    C.api('POST', '/api/rooms/ready', { code: S4.code, ships: flota_aleatoria(), item: 'desvio' }),
  ]);
  const estados = [c3.status, c4.status].sort();
  check('con 1 unidad en dos salas a la vez: una gana (200) y otra 403 not_owned', estados[0] === 200 && estados[1] === 403 && [c3, c4].some((r) => /not_owned/.test(cuerpo_error(r))), `${c3.status}/${c4.status}`);
  check('el inventario queda en 0 (nunca negativo ni doble descuento)', (await qty_desvio(C)) === 0);
  await C.api('POST', '/api/rooms/abandon', { code: S3.code }); await C.api('POST', '/api/rooms/abandon', { code: S4.code });
  check('al cerrar ambas, solo se devuelve la unidad realmente declarada (=1)', (await qty_desvio(C)) === 1);
  const mismo = await Promise.all([A.api('POST', '/api/rooms/ready', { code: S2.code, ships: flota_aleatoria(), item: 'desvio' }), A.api('POST', '/api/rooms/ready', { code: S2.code, ships: flota_aleatoria(), item: 'desvio' })]);
  check('ready repetido sobre una sala ya cerrada: rechazado y sin descuento', mismo.every((r) => r.status >= 400) && (await qty_desvio(A)) === 1, mismo.map((r) => r.status).join('/'));
} catch (e) {
  check('el script terminó sin excepción', false, String(e?.message ?? e).slice(0, 250));
} finally {
  for (const c of clientes) { try { await c.removeAllChannels(); } catch {} }
  for (const id of ids) await borrar_usuario(id).catch(() => {});
}
const r = resumen();
process.exit(r.fallos.length ? 1 : 0);
