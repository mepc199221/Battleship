// Fase del modo historia contra el entorno QA (QA_BASE_URL + bypass de Vercel + Supabase QA). NO ejecutar contra producción.
// Requiere la migración 0010 aplicada y el motor desplegado. Usuarios desechables `qa_hist_*`, borrados al final.
// Nota: la prueba feliz espera ~50 s reales (la ruta del nivel 1 dura 60 s y se exige el 80 %).
import { ANON, SERVICE, SUPABASE_URL, BASE, api, borrar_usuario, check, clave_aleatoria, crear_usuario, dormir, resumen, sql } from './lib.mjs';

if (/battleship-online\.vercel\.app|mepc/i.test(BASE) && !process.env.QA_PERMITIR_PROD) {
  console.error('Rechazado: QA_BASE_URL parece producción.');
  process.exit(2);
}

// Campaña: el orden es nivel y luego name_es; estos son los 3 primeros abiertos (nivel 1, 60 s) y uno bloqueado.
// Si cambia el catálogo, la comprobación 'progreso.desbloqueados' los toma del propio servidor.
const PAIS = 'Afghanistan';
const BLOQUEADO = 'Japan'; // nivel 3: bloqueado al empezar
const ids = [];
async function usuario(nombre) {
  const clave = clave_aleatoria();
  const u = `qh_${nombre}_${Math.random().toString(36).slice(2, 5)}`;
  const c = await crear_usuario(u, clave);
  if (!c.id) throw new Error(`no se pudo crear ${nombre}: ${c.status}`);
  ids.push(c.id);
  const l = await api('POST', '/api/auth/login', { cuerpo: { usuario: u, clave } });
  return { id: c.id, token: l.datos.access_token };
}
const rest = (token, metodo, ruta, cuerpo) =>
  fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, {
    method: metodo,
    headers: { apikey: ANON, authorization: `Bearer ${token ?? ANON}`, 'content-type': 'application/json', prefer: 'return=representation' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  }).then(async (r) => ({ status: r.status, datos: await r.json().catch(() => null) }));
const servicio = (ruta) => fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, { headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}` } }).then((r) => r.json());
const eventos = (n, paso = 400) => Array.from({ length: n }, (_, i) => ({ t: 1000 + i * paso, x: 0, y: 0 }));

try {
  const ana = await usuario('ana');
  const beto = await usuario('beto');
  const ini = (u, country = PAIS) => api('POST', '/api/historia/inicio', { token: u.token, cuerpo: { country } });
  const fin = (u, cuerpo) => api('POST', '/api/historia/fin', { token: u.token, cuerpo });

  console.log('\n### Acceso y entradas');
  check('sin token: inicio 401', (await api('POST', '/api/historia/inicio', { cuerpo: { country: PAIS } })).status === 401);
  check('sin token: progreso 401', (await api('GET', '/api/historia/progreso')).status === 401);
  check('país inexistente 400', (await ini(ana, 'Atlantida')).status === 400);
  const bloq = await ini(ana, BLOQUEADO);
  check('inicio de un país bloqueado: 403 country_locked', bloq.status === 403 && bloq.datos?.error?.code === 'country_locked', `${bloq.status} ${JSON.stringify(bloq.datos).slice(0, 100)}`);
  const p0 = await api('GET', '/api/historia/progreso', { token: ana.token });
  check('progreso inicial: 3 desbloqueados, 0 puntos', p0.status === 200 && p0.datos.desbloqueados?.length === 3 && p0.datos.puntos_totales === 0 && p0.datos.conquistados_total === 0, JSON.stringify(p0.datos).slice(0, 200));
  check('el país bloqueado no está entre los desbloqueados', !p0.datos.desbloqueados?.includes(BLOQUEADO));
  check('acción desconocida 404', (await api('GET', '/api/historia/nada', { token: ana.token })).status === 404);

  console.log('\n### Trampas (cada una invalida su partida)');
  const intento = async (nombre, cuerpo_fin, esperado, espera_ms = 0) => {
    const r = await ini(ana);
    if (r.status !== 200) return check(`${nombre}: inicio`, false, r.status);
    if (espera_ms) await dormir(espera_ms);
    const f = await fin(ana, { run_id: r.datos.run_id, ...cuerpo_fin });
    return check(nombre, f.status === esperado, `${f.status} ${JSON.stringify(f.datos).slice(0, 120)}`);
  };
  await intento('fin inmediato (duración < 80 %) rechazado', { eventos: [] }, 422);
  await intento('tiempos no crecientes rechazados', { eventos: [{ t: 2000, x: 0, y: 0 }, { t: 1000, x: 0, y: 0 }] }, 422);
  await intento('coordenadas fuera de [-1,1] rechazadas', { eventos: [{ t: 1000, x: 9, y: 0 }] }, 422);
  await intento('cadencia imposible (5 disparos/s) rechazada', { eventos: eventos(100, 200) }, 422);
  await intento('más de 600 eventos rechazados (400)', { eventos: eventos(700, 10) }, 400);
  check('run_id no uuid → 400', (await fin(ana, { run_id: 'x', eventos: [] })).status === 400);

  console.log('\n### Ajena, doble cierre, puntuación inflada, límite');
  const a = await ini(ana);
  check('inicio ok: run_id, seed y level 1', a.status === 200 && a.datos.run_id && Number.isInteger(a.datos.seed) && a.datos.level === 1, JSON.stringify(a.datos));
  const ajena = await fin(beto, { run_id: a.datos.run_id, eventos: [] });
  check('partida ajena: 404 y no la cierra', ajena.status === 404);
  console.log('  (esperando ~50 s para la duración real mínima)');
  await dormir(50_000);
  const f = await fin(ana, { run_id: a.datos.run_id, eventos: [], carril: [], score: 999999, stars: 3, status: 'completada' });
  check('fin feliz 200 con resultado del servidor', f.status === 200 && ['completada', 'derrota', 'invalida'].includes(f.datos.status), JSON.stringify(f.datos));
  check('la puntuación inflada se ignora', f.datos.score !== 999999 && f.datos.stars <= 3 && f.datos.score < 5000, JSON.stringify(f.datos));
  const f2 = await fin(ana, { run_id: a.datos.run_id, eventos: [] });
  check('cierre doble: 409 run_closed', f2.status === 409 && f2.datos.error?.code === 'run_closed', JSON.stringify(f2.datos));
  const p = await api('GET', '/api/historia/progreso', { token: ana.token });
  check('progreso 200 con lista de países', p.status === 200 && Array.isArray(p.datos.paises), JSON.stringify(p.datos));
  if (f.datos.conquistado) {
    check('conquistar abre 2 países nuevos', f.datos.desbloqueados_nuevos?.length === 2 && p.datos.desbloqueados.length === 5, JSON.stringify([f.datos.desbloqueados_nuevos, p.datos.desbloqueados]));
    check('los puntos totales suman el mejor del país', f.datos.puntos_totales === f.datos.score && p.datos.puntos_totales === f.datos.score && p.datos.conquistados_total === 1, JSON.stringify([f.datos.puntos_totales, p.datos.puntos_totales]));
    const nuevo = await ini(ana, f.datos.desbloqueados_nuevos[0]);
    check('un país recién desbloqueado se puede iniciar', nuevo.status === 200, `${nuevo.status}`);
  } else console.log('  (sin conquista con eventos vacíos: se omiten las comprobaciones de apertura; cubiertas por pruebas unitarias)');
  const pb = await api('GET', '/api/historia/progreso', { token: beto.token });
  check('progreso de otro usuario vacío', pb.status === 200 && pb.datos.paises.length === 0);

  console.log('\n### RLS directo a PostgREST');
  const runs_ana = await rest(ana.token, 'GET', 'story_runs?select=id,seed');
  check('ana lee sus partidas', runs_ana.status === 200 && runs_ana.datos.length >= 1);
  const runs_beto = await rest(beto.token, 'GET', 'story_runs?select=id');
  check('beto no ve las partidas de ana', runs_beto.status === 200 && runs_beto.datos.length === 0, JSON.stringify(runs_beto.datos).slice(0, 100));
  const ajeno = await rest(beto.token, 'GET', `story_runs?id=eq.${a.datos.run_id}&select=id`);
  check('beto no lee la partida concreta de ana', ajeno.status === 200 && ajeno.datos.length === 0);
  const anon = await rest(null, 'GET', 'story_runs?select=id');
  check('anon sin acceso a story_runs', anon.status >= 400 || (Array.isArray(anon.datos) && anon.datos.length === 0), `${anon.status}`);
  const anon2 = await rest(null, 'GET', 'story_progress?select=user_id');
  check('anon sin acceso a story_progress', anon2.status >= 400 || (Array.isArray(anon2.datos) && anon2.datos.length === 0), `${anon2.status}`);
  const ins = await rest(ana.token, 'POST', 'story_progress', { user_id: ana.id, country: 'Canada', best_score: 9999, best_time_ms: 1, stars: 3 });
  check('el cliente NO puede insertar story_progress', ins.status === 401 || ins.status === 403, `${ins.status} ${JSON.stringify(ins.datos).slice(0, 100)}`);
  const insr = await rest(ana.token, 'POST', 'story_runs', { user_id: ana.id, country: PAIS, level: 1, seed: 1, status: 'completada', score: 9999, stars: 3 });
  check('el cliente NO puede insertar story_runs', insr.status === 401 || insr.status === 403, `${insr.status}`);
  const upd = await rest(ana.token, 'PATCH', `story_runs?id=eq.${a.datos.run_id}`, { score: 9999 });
  check('el cliente NO puede actualizar story_runs', upd.status === 401 || upd.status === 403 || (Array.isArray(upd.datos) && upd.datos.length === 0), `${upd.status}`);
  const del = await rest(ana.token, 'DELETE', `story_runs?id=eq.${a.datos.run_id}`);
  check('el cliente NO puede borrar story_runs', del.status === 401 || del.status === 403 || (Array.isArray(del.datos) && del.datos.length === 0), `${del.status}`);
  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/historia_registrar_fin`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${ana.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ p_run: a.datos.run_id, p_user: ana.id, p_status: 'completada', p_score: 9999, p_hull: 5, p_shots: 1, p_hits: 1, p_duration_ms: 1, p_stars: 3 }) });
  check('el cliente NO puede llamar a historia_registrar_fin', rpc.status === 401 || rpc.status === 403 || rpc.status === 404, `${rpc.status}`);

  console.log('\n### Límite de inicios (30/hora)');
  let ultimo = 0;
  for (let i = 0; i < 40 && ultimo !== 429; i++) ultimo = (await ini(beto)).status;
  check('el 429 llega antes de 40 inicios (límite 30/h)', ultimo === 429, `${ultimo}`);

  console.log('\n### Ranking global (GET /api/historia/ranking, requiere la migración 0011)');
  check('sin token: ranking 401', (await api('GET', '/api/historia/ranking')).status === 401);
  const ra = await usuario('rka');
  const rb = await usuario('rkb');
  const rc = await usuario('rkc'); // sin conquistas
  const r0 = await api('GET', '/api/historia/ranking', { token: rc.token });
  check('ranking 200 con forma { entries, me, total_jugadores }', r0.status === 200 && Array.isArray(r0.datos?.entries) && Number.isInteger(r0.datos?.total_jugadores), JSON.stringify(r0.datos).slice(0, 160));
  check('sin conquistas: me es null y no aparece en la lista', r0.datos?.me === null && !r0.datos.entries.some((e) => e.is_me), JSON.stringify(r0.datos?.me));
  check('el top no pasa de 20', r0.datos?.entries.length <= 20);
  // Siembra directa por SQL (la service role es la única que escribe): A suma 2 países (1.9e9), B uno (1.5e9).
  await sql(`insert into public.story_progress (user_id, country, best_score, best_time_ms, stars) values
    ('${ra.id}', 'Afghanistan', 1000000000, 1000, 3), ('${ra.id}', 'Albania', 900000000, 1000, 2), ('${rb.id}', 'Afghanistan', 1500000000, 1000, 1)`);
  const rka = await api('GET', '/api/historia/ranking', { token: ra.token });
  const rkb = await api('GET', '/api/historia/ranking', { token: rb.token });
  const ea = rka.datos?.entries?.find((e) => e.is_me);
  const eb = rkb.datos?.entries?.find((e) => e.is_me);
  check('A aparece con 1.9e9 puntos, 5 estrellas y 2 conquistados, is_me', ea && ea.puntos_totales === 1900000000 && ea.estrellas_totales === 5 && ea.conquistados === 2, JSON.stringify(ea));
  check('B aparece con 1.5e9 puntos y 1 conquistado', eb && eb.puntos_totales === 1500000000 && eb.conquistados === 1, JSON.stringify(eb));
  check('A va por delante de B y `me` coincide con su fila', ea && eb && ea.rank < eb.rank && rka.datos.me?.rank === ea.rank && rkb.datos.me?.rank === eb.rank && rka.datos.me.puntos_totales === ea.puntos_totales, JSON.stringify([rka.datos?.me, rkb.datos?.me]));
  check('los nicknames se muestran y el orden de la lista es por rank', ea?.nickname?.startsWith('qh_rka_') && rka.datos.entries.every((e, i, l) => i === 0 || l[i - 1].rank < e.rank));
  const crudo = JSON.stringify(rka.datos);
  check('la respuesta no contiene user_id ni ids de usuario ni correos', !/user_id|@jugadores|"id"/.test(crudo) && ![ra.id, rb.id, rc.id].some((id) => crudo.includes(id)));
  check('solo los campos públicos por entrada', rka.datos.entries.every((e) => Object.keys(e).sort().join() === 'conquistados,estrellas_totales,is_me,nickname,puntos_totales,rank'));
  const rpc_rk = await fetch(`${SUPABASE_URL}/rest/v1/rpc/historia_ranking`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${ra.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ p_user: ra.id, p_limit: 20 }) });
  check('el cliente NO puede llamar a historia_ranking', [401, 403, 404].includes(rpc_rk.status), `${rpc_rk.status}`);

  console.log('\n### Borrado de cuenta');
  const antes = await servicio(`story_runs?user_id=eq.${ana.id}&select=id`);
  check('ana tiene partidas antes de borrar', antes.length >= 1);
  await borrar_usuario(ana.id);
  const despues = await servicio(`story_runs?user_id=eq.${ana.id}&select=id`);
  const despues_p = await servicio(`story_progress?user_id=eq.${ana.id}&select=user_id`);
  check('borrar la cuenta borra story_runs y story_progress', despues.length === 0 && despues_p.length === 0);
} catch (e) {
  check('ejecución sin excepción', false, e.message);
} finally {
  for (const id of ids) await borrar_usuario(id).catch(() => undefined);
}
resumen();
