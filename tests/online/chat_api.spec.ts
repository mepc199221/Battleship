import { expect, test } from '@playwright/test';
import { aplicar_migraciones, comprobar_rls_activo, como, error_de } from './harness';
import { montar_chat_ranking, sala_de } from './chat_ranking_dobles';
import { ana, beto, caro } from './salas_dobles';

const enviar = (e: Awaited<ReturnType<typeof montar_chat_ranking>>, quien: string | null, code: string, body: unknown) =>
  e.http(e.chat.mensajes, 'POST', quien, { code, body });
const historial = (e: Awaited<ReturnType<typeof montar_chat_ranking>>, quien: string | null, code: string) =>
  e.http(e.chat.mensajes, 'GET', quien, undefined, { code });

test.describe('chat: migración 0006 y endpoints', () => {
  test('la migración es idempotente y las tablas nuevas tienen RLS', async () => {
    const e = await montar_chat_ranking();
    expect(await error_de(() => aplicar_migraciones(e.db))).toBeNull();
    expect(await comprobar_rls_activo(e.db)).toBeNull();
    await e.db.close();
  });

  test('participantes envían y leen; el otro recibe el evento chat filtrado por el emisor de las salas', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    const antes = e.eventos.length;
    const r = await enviar(e, ana, code, '  hola, eres un IDIOTA  ');
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    expect(r.cuerpo.message).toMatchObject({ sender_id: ana, body: 'hola, eres un ******' });
    expect(Number.isNaN(Date.parse(r.cuerpo.message.created_at))).toBe(false);
    const chat = e.eventos.slice(antes).filter((x) => (x.evento as any).type === 'chat');
    expect(chat).toHaveLength(1);
    expect(chat[0].canal).toBe(`room:${code}`);
    expect((chat[0].evento as any).message).toEqual(r.cuerpo.message);

    const h = await historial(e, beto, code);
    expect(h.estado).toBe(200);
    expect(h.cuerpo.messages).toEqual([r.cuerpo.message]);
    await e.db.close();
  });

  test('un no participante no lee ni escribe, y su intento no deja filas ni eventos', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    const antes = e.eventos.length;
    const w = await enviar(e, caro, code, 'intruso');
    expect(w.estado).toBe(403);
    expect(w.cuerpo.error.code).toBe('not_in_room');
    const l = await historial(e, caro, code);
    expect(l.estado).toBe(403);
    expect(l.cuerpo.error.code).toBe('not_in_room');
    expect((await e.db.query(`select 1 from public.room_messages`)).rows).toHaveLength(0);
    expect(e.eventos.length).toBe(antes);
    expect((await enviar(e, null, code, 'x')).estado).toBe(401);
    expect((await historial(e, ana, 'ZZZZZZ')).estado).toBe(404);
    await e.db.close();
  });

  test('longitud: 280 pasa, 281 y vacío fallan sin contar para el límite', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    for (const vacio of ['', '   ', null, 5]) {
      const r = await enviar(e, ana, code, vacio);
      expect([r.estado, r.cuerpo.error.code]).toEqual([400, 'message_empty']);
    }
    const largo = await enviar(e, ana, code, 'a'.repeat(281));
    expect([largo.estado, largo.cuerpo.error.code]).toEqual([400, 'message_too_long']);
    expect((await enviar(e, ana, code, 'a'.repeat(280))).estado).toBe(201);
    await e.db.close();
  });

  test('límite de frecuencia: 1 por segundo y 20 por minuto, con segundos de espera y recuperación', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    expect((await enviar(e, ana, code, 'uno')).estado).toBe(201);
    e.reloj.ahora += 500;
    const rapido = await enviar(e, ana, code, 'dos');
    expect([rapido.estado, rapido.cuerpo.error.code, rapido.cuerpo.error.retry_after_s]).toEqual([429, 'rate_limited', 1]);
    // El otro jugador tiene su propio contador.
    expect((await enviar(e, beto, code, 'respuesta')).estado).toBe(201);
    e.reloj.ahora += 600;
    expect((await enviar(e, ana, code, 'dos')).estado).toBe(201);
    // Hasta completar 20 mensajes en el minuto.
    for (let i = 3; i <= 20; i++) {
      e.reloj.ahora += 1_100;
      expect((await enviar(e, ana, code, `m${i}`)).estado, `m${i}`).toBe(201);
    }
    e.reloj.ahora += 1_100;
    const pasado = await enviar(e, ana, code, 'm21');
    expect([pasado.estado, pasado.cuerpo.error.code]).toEqual([429, 'rate_limited']);
    expect(pasado.cuerpo.error.retry_after_s).toBeGreaterThan(1);
    e.reloj.ahora += 60_000;
    expect((await enviar(e, ana, code, 'recuperado')).estado).toBe(201);
    await e.db.close();
  });

  test('dos envíos simultáneos del mismo jugador: solo uno entra', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    const [a, b] = await Promise.all([enviar(e, ana, code, 'a'), enviar(e, ana, code, 'b')]);
    expect([a.estado, b.estado].sort()).toEqual([201, 429]);
    expect((await e.db.query(`select 1 from public.room_messages`)).rows).toHaveLength(1);
    await e.db.close();
  });

  test('el HTML se guarda y devuelve como texto literal (sin interpretar) y el insulto con acento se enmascara', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    const html = '<img src=x onerror=alert(1)>';
    const r = await enviar(e, ana, code, html);
    expect(r.cuerpo.message.body).toBe(html);
    e.reloj.ahora += 1_100;
    expect((await enviar(e, ana, code, 'Imbécil, la computadora')).cuerpo.message.body).toBe('*******, la computadora');
    const h = await historial(e, beto, code);
    expect(h.cuerpo.messages[0].body).toBe(html);
    expect((await e.db.query<{ body: string }>(`select body from public.room_messages order by created_at limit 1`)).rows[0].body).toBe(html);
    await e.db.close();
  });

  test('historial: últimos 50 en orden cronológico y funciona con la sala terminada', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    for (let i = 1; i <= 55; i++) {
      e.reloj.ahora += 1_100;
      if (i % 20 === 0) e.reloj.ahora += 60_000;
      const r = await enviar(e, i % 2 ? ana : beto, code, `m${i}`);
      expect(r.estado, `m${i}`).toBe(201);
    }
    await e.llamar('abandon', ana, { code });
    const h = await historial(e, ana, code);
    expect(h.cuerpo.messages).toHaveLength(50);
    expect(h.cuerpo.messages.map((m: any) => m.body)).toEqual(Array.from({ length: 50 }, (_, i) => `m${i + 6}`));
    e.reloj.ahora += 2_000;
    expect((await enviar(e, beto, code, 'gg')).estado).toBe(201);
    await e.db.close();
  });

  test('reportar: confirma sin revelar al reportado, ignora duplicados y rechaza el propio mensaje y mensajes de otra sala', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    const otra = await sala_de(e, ana, caro);
    const m = (await enviar(e, beto, code, 'mensaje ofensivo')).cuerpo.message;
    const eventos = e.eventos.length;
    const reportar = (quien: string, c: string, id: string, reason: unknown = 'acoso') => e.http(e.chat.report, 'POST', quien, { code: c, message_id: id, reason });

    const r1 = await reportar(ana, code, m.id);
    expect([r1.estado, r1.cuerpo]).toEqual([200, { ok: true }]);
    const r2 = await reportar(ana, code, m.id, 'otro motivo');
    expect([r2.estado, r2.cuerpo]).toEqual([200, { ok: true }]);
    expect((await e.db.query(`select reason from public.chat_reports`)).rows).toEqual([{ reason: 'acoso' }]);
    expect(e.eventos.length).toBe(eventos); // nada se emite: el reportado no se entera

    expect((await reportar(beto, code, m.id)).cuerpo.error.code).toBe('cannot_report_self');
    expect((await reportar(caro, code, m.id)).cuerpo.error.code).toBe('not_in_room');
    expect((await reportar(ana, otra, m.id)).cuerpo.error.code).toBe('message_not_found');
    expect((await reportar(ana, code, 'no-es-uuid')).cuerpo.error.code).toBe('message_not_found');
    expect((await reportar(ana, code, m.id, '')).cuerpo.error.code).toBe('invalid_reason');
    expect((await e.http(e.chat.report, 'POST', null, { code, message_id: m.id, reason: 'x' })).estado).toBe(401);
    await e.db.close();
  });

  test('RLS: ajeno no lee mensajes, nadie escribe desde el cliente y chat_reports es ilegible; las funciones son solo del servidor', async () => {
    const e = await montar_chat_ranking();
    const code = await sala_de(e, ana, beto);
    const m = (await enviar(e, ana, code, 'hola')).cuerpo.message;
    await e.http(e.chat.report, 'POST', beto, { code, message_id: m.id, reason: 'prueba' });
    const sala = (await e.db.query<{ id: string }>(`select id from public.rooms where code = $1`, [code])).rows[0].id;

    for (const quien of [ana, beto]) expect(await como(e.db, { rol: 'authenticated', user_id: quien }, 'select body from public.room_messages')).toEqual([{ body: 'hola' }]);
    expect(await como(e.db, { rol: 'authenticated', user_id: caro }, 'select * from public.room_messages')).toEqual([]);
    expect(await error_de(() => como(e.db, { rol: 'anon' }, 'select * from public.room_messages'))).toMatch(/permission denied/);

    const insertar = `insert into public.room_messages (room_id, sender_id, body) values ('${sala}', '${ana}', 'directo')`;
    expect(await error_de(() => como(e.db, { rol: 'authenticated', user_id: ana }, insertar))).toMatch(/permission denied/);
    expect(await error_de(() => como(e.db, { rol: 'authenticated', user_id: ana }, `update public.room_messages set body = 'editado'`))).toMatch(/permission denied/);
    expect(await error_de(() => como(e.db, { rol: 'authenticated', user_id: ana }, `delete from public.room_messages`))).toMatch(/permission denied/);

    for (const quien of [ana, beto, caro]) {
      expect(await error_de(() => como(e.db, { rol: 'authenticated', user_id: quien }, 'select * from public.chat_reports'))).toMatch(/permission denied/);
      expect(await error_de(() => como(e.db, { rol: 'authenticated', user_id: quien }, `insert into public.chat_reports (message_id, reporter_id, reason) values ('${m.id}', '${quien}', 'x')`))).toMatch(/permission denied/);
    }
    for (const fn of [`chat_history('${sala}', 50)`, `chat_room('${code}')`, `chat_send('${sala}', '${caro}', 'x', 1, 0)`]) {
      expect(await error_de(() => como(e.db, { rol: 'authenticated', user_id: caro }, `select public.${fn}`))).toMatch(/permission denied/);
    }
    expect((await e.db.query(`select 1 from public.room_messages`)).rows).toHaveLength(1);
    await e.db.close();
  });
});

test.describe('funciones serverless agrupadas', () => {
  test('[accion] despacha por ruta, exige JWT y responde 404 a rutas desconocidas', async () => {
    const chat = (await import('../../api/rooms/chat/[accion]')).default;
    const matches = (await import('../../api/matches/[accion]')).default;
    const e = await montar_chat_ranking();
    const llamar = (h: typeof chat, accion: string, metodo = 'GET') => e.http(h, metodo, null, undefined, { accion });
    expect((await llamar(chat, 'mensajes')).estado).toBe(401);
    expect((await llamar(chat, 'report', 'POST')).estado).toBe(401);
    expect((await llamar(chat, 'nada')).estado).toBe(404);
    expect((await llamar(chat, 'constructor')).estado).toBe(404);
    for (const accion of ['ranking', 'list', 'export']) expect((await llamar(matches, accion)).estado, accion).toBe(401);
    expect((await llamar(matches, 'nada')).estado).toBe(404);
    expect((await llamar(matches, 'ranking', 'POST')).estado).toBe(405);
    await e.db.close();
  });
});
