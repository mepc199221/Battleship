import { expect, test } from '@playwright/test';
import { contains_insult, fold_text, insult_words, mask_insults } from '../../api/_lib/chat/filter';
import { select_history } from '../../api/_lib/chat/history';
import { prepare_chat_message, type chat_message, type chat_participants } from '../../api/_lib/chat/message';
import { scrub_chat_event } from '../../api/_lib/chat/privacy';
import { quick_emojis, quick_messages } from '../../api/_lib/chat/quick_messages';
import { check_rate_limit } from '../../api/_lib/chat/rate_limit';
import { prepare_report } from '../../api/_lib/chat/reports';
import { escape_html, max_message_length, strip_unsafe_chars, validate_message_body } from '../../api/_lib/chat/validate';

const participants: chat_participants = { host_id: 'host', guest_id: 'guest' };
const now = 1_700_000_000_000;

const send = (body: unknown, recent: number[] = [], sender = 'host', at = now, p = participants) =>
  prepare_chat_message({ sender_id: sender, participants: p, body, recent_sender_timestamps: recent, now: at });

/* ───────────── Filtro de insultos ───────────── */

test.describe('filtro de insultos', () => {
  test('enmascara el insulto y conserva el resto del mensaje', () => {
    expect(mask_insults('eres un idiota total')).toBe('eres un ****** total');
    expect(mask_insults('¡Qué mierda!')).toBe('¡Qué ******!');
  });

  test('mayúsculas, acentos y sin acentos', () => {
    expect(mask_insults('IDIOTA')).toBe('******');
    expect(mask_insults('Imbécil')).toBe('*******');
    expect(mask_insults('imbecil')).toBe('*******');
    expect(mask_insults('ESTÚPIDO')).toBe('********');
    expect(mask_insults('Cabrón')).toBe('******');
    expect(mask_insults('maricón')).toBe('*******');
  });

  test('texto con acentos en forma descompuesta (NFD) también se enmascara', () => {
    expect(mask_insults('imbe\u0301cil')).toBe('*******');
  });

  test('palabras legítimas con letras de un insulto no se tocan', () => {
    for (const ok of ['computadora', 'disputa', 'reputación', 'putrefacto', 'tontería', 'Escuadra', 'basurero', 'Classic', 'grande', 'hundido']) {
      expect(mask_insults(ok), ok).toBe(ok);
    }
    expect(mask_insults('¡Buen disparo!')).toBe('¡Buen disparo!');
    expect(mask_insults('¿Revancha? Sí')).toBe('¿Revancha? Sí');
  });

  test('varias ocurrencias y puntuación pegada', () => {
    expect(mask_insults('idiota,idiota. IDIOTA!')).toBe('******,******. ******!');
  });

  test('es idempotente y no cambia la longitud', () => {
    const text = 'Eres un IDIOTA y un Cabrón, ñoño';
    const once = mask_insults(text);
    expect(mask_insults(once)).toBe(once);
    expect([...once].length).toBe([...text].length);
  });

  test('contains_insult y fold_text', () => {
    expect(contains_insult('Qué IMBÉCIL')).toBe(true);
    expect(contains_insult('hola amigo')).toBe(false);
    expect(fold_text('ÁÉÍÓÚÑ Ü')).toBe('aeioun u');
  });

  test('cada palabra de la lista ya está normalizada (minúscula, sin acentos)', () => {
    for (const w of insult_words) expect(fold_text(w), w).toBe(w);
  });

  test('emojis y texto no latino pasan intactos', () => {
    expect(mask_insults('👍🔥 こんにちは')).toBe('👍🔥 こんにちは');
  });
});

/* ───────────── Validación de longitud y texto ───────────── */

test.describe('validación del mensaje', () => {
  test('280 caracteres exactos se aceptan; 281 se rechazan', () => {
    const ok = validate_message_body('a'.repeat(max_message_length));
    expect(ok.ok).toBe(true);
    const long = validate_message_body('a'.repeat(max_message_length + 1));
    expect(!long.ok && long.error.code).toBe('message_too_long');
  });

  test('vacío, solo espacios, tabuladores o tipos inválidos: message_empty', () => {
    for (const v of ['', '   ', '\n\t  ', undefined, null, 5, {}, ['a']]) {
      const r = validate_message_body(v);
      expect(!r.ok && r.error.code, JSON.stringify(v)).toBe('message_empty');
    }
  });

  test('recorta espacios antes de contar', () => {
    const r = validate_message_body(`   ${'a'.repeat(280)}   `);
    expect(r.ok && r.value.length).toBe(280);
  });

  test('un emoji cuenta como un carácter', () => {
    expect(validate_message_body('😀'.repeat(280)).ok).toBe(true);
    expect(validate_message_body('😀'.repeat(281)).ok).toBe(false);
  });

  test('quita caracteres de control y de dirección, conserva el salto de línea', () => {
    expect(strip_unsafe_chars('a\u0000b\u202ec\u200fd\ne')).toBe('abcd\ne');
    const r = validate_message_body('\u0000\u0007');
    expect(!r.ok && r.error.code).toBe('message_empty');
  });

  test('el HTML se conserva como texto y escape_html lo neutraliza', () => {
    const attack = '<img src=x onerror=alert(1)>';
    const r = validate_message_body(attack);
    expect(r.ok && r.value).toBe(attack);
    const escaped = escape_html(attack);
    expect(escaped).toBe('&lt;img src=x onerror=alert(1)&gt;');
    expect(escaped).not.toContain('<');
    expect(escape_html(`"'&\`<>`)).toBe('&quot;&#39;&amp;&#96;&lt;&gt;');
  });
});

/* ───────────── Límite de frecuencia ───────────── */

test.describe('límite de frecuencia (reloj simulado)', () => {
  test('sin mensajes previos pasa', () => {
    expect(check_rate_limit([], now).ok).toBe(true);
  });

  test('dos mensajes en menos de 1 s: rate_limited con segundos de espera', () => {
    const r = check_rate_limit([now], now + 400);
    expect(!r.ok && r.error.code).toBe('rate_limited');
    expect(!r.ok && r.error.retry_after_s).toBe(1);
  });

  test('a exactamente 1 s ya se puede enviar; a 999 ms no', () => {
    expect(check_rate_limit([now], now + 999).ok).toBe(false);
    expect(check_rate_limit([now], now + 1_000).ok).toBe(true);
  });

  test('20 mensajes en 60 s: el vigésimo primero se rechaza y se recupera al pasar el tiempo', () => {
    const times = Array.from({ length: 20 }, (_, i) => now + i * 1_500); // 0 … 28,5 s
    const at = now + 30_000;
    const r = check_rate_limit(times, at);
    expect(!r.ok && r.error.code).toBe('rate_limited');
    expect(!r.ok && r.error.retry_after_s).toBe(30); // el primero sale de la ventana a los 60 s
    expect(check_rate_limit(times, now + 59_999).ok).toBe(false);
    expect(check_rate_limit(times, now + 60_000).ok).toBe(true);
  });

  test('19 mensajes en el minuto todavía permiten el 20.º', () => {
    const times = Array.from({ length: 19 }, (_, i) => now + i * 2_000);
    expect(check_rate_limit(times, now + 40_000).ok).toBe(true);
  });

  test('los mensajes de hace más de 60 s no cuentan', () => {
    const old = Array.from({ length: 50 }, (_, i) => now - 120_000 + i);
    expect(check_rate_limit(old, now).ok).toBe(true);
  });

  test('se espera el mayor de ambos límites y se devuelve un entero ≥ 1', () => {
    const times = Array.from({ length: 20 }, (_, i) => now + i * 100);
    const r = check_rate_limit(times, now + 2_000 + 500);
    expect(!r.ok && Number.isInteger(r.error.retry_after_s)).toBe(true);
    expect(!r.ok && r.error.retry_after_s).toBeGreaterThanOrEqual(1);
  });

  test('simulación continua: 1 mensaje por segundo durante un minuto se corta exactamente en el 20.º', () => {
    const accepted: number[] = [];
    for (let s = 0; s < 60; s++) {
      const t = now + s * 1_000;
      if (check_rate_limit(accepted, t).ok) accepted.push(t);
    }
    expect(accepted.length).toBe(20 + 0); // 0…19 s aceptados; del 20 al 59 s rechazados
    expect(accepted[accepted.length - 1]).toBe(now + 19_000);
    expect(check_rate_limit(accepted, now + 60_000).ok).toBe(true);
  });
});

/* ───────────── Mensaje completo ───────────── */

test.describe('prepare_chat_message', () => {
  test('participante envía: se guarda con autor y hora y sale el evento chat', () => {
    const r = send('¡Buen disparo!');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.message).toEqual({ sender_id: 'host', body: '¡Buen disparo!', created_at: now });
    expect(r.value.event).toEqual({ type: 'chat', sender_id: 'host', body: '¡Buen disparo!', created_at: now });
  });

  test('el invitado también puede enviar', () => {
    expect(send('hola', [], 'guest').ok).toBe(true);
  });

  test('un tercero: not_in_room y no se guarda nada', () => {
    const r = send('hola', [], 'intruso');
    expect(!r.ok && r.error.code).toBe('not_in_room');
  });

  test('sala sin invitado: el invitado nulo nunca coincide con un remitente vacío', () => {
    const r = send('hola', [], '', now, { host_id: 'host', guest_id: null });
    expect(!r.ok && r.error.code).toBe('not_in_room');
  });

  test('el mensaje se entrega ya filtrado y recortado', () => {
    const r = send('   eres IDIOTA   ');
    expect(r.ok && r.value.message.body).toBe('eres ******');
    expect(r.ok && r.value.event.body).toBe('eres ******');
  });

  test('códigos de error: vacío, largo y frecuencia', () => {
    const a = send('   ');
    expect(!a.ok && a.error.code).toBe('message_empty');
    const b = send('x'.repeat(281));
    expect(!b.ok && b.error.code).toBe('message_too_long');
    const c = send('hola', [now - 200]);
    expect(!c.ok && c.error.code).toBe('rate_limited');
    expect(!c.ok && c.error.retry_after_s).toBe(1);
  });

  test('prioridad: ajeno antes que longitud; longitud antes que frecuencia', () => {
    const a = send('x'.repeat(300), [now], 'intruso');
    expect(!a.ok && a.error.code).toBe('not_in_room');
    const b = send('x'.repeat(300), [now]);
    expect(!b.ok && b.error.code).toBe('message_too_long');
  });

  test('los mensajes rápidos y emojis pasan sin cambios y respetan el límite', () => {
    for (const q of [...quick_messages, ...quick_emojis]) {
      const r = send(q);
      expect(r.ok && r.value.message.body, q).toBe(q);
    }
    const second = send(quick_messages[0], [now], 'host', now + 300);
    expect(!second.ok && second.error.code).toBe('rate_limited');
  });

  test('chat disponible sin importar la fase (no depende del estado de la sala)', () => {
    expect(send('gg tras terminar').ok).toBe(true);
  });
});

/* ───────────── Historial ───────────── */

test.describe('historial', () => {
  const msgs = (n: number): chat_message[] => Array.from({ length: n }, (_, i) => ({ sender_id: i % 2 ? 'guest' : 'host', body: `m${i}`, created_at: now + i * 1_000 }));

  test('devuelve como máximo 50, los más recientes, en orden cronológico', () => {
    const shuffled = msgs(80).reverse();
    const r = select_history(shuffled, 'host', participants);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toHaveLength(50);
    expect(r.value[0].body).toBe('m30');
    expect(r.value[49].body).toBe('m79');
  });

  test('menos de 50 se devuelven todos; vacío es válido', () => {
    const a = select_history(msgs(3), 'guest', participants);
    expect(a.ok && a.value.map((m) => m.body)).toEqual(['m0', 'm1', 'm2']);
    const b = select_history([], 'host', participants);
    expect(b.ok && b.value).toEqual([]);
  });

  test('un ajeno no obtiene mensajes', () => {
    const r = select_history(msgs(3), 'intruso', participants);
    expect(!r.ok && r.error.code).toBe('not_in_room');
  });
});

/* ───────────── Reportes ───────────── */

test.describe('reportes', () => {
  const message = { id: 'm1', sender_id: 'guest' };
  const base = { reporter_id: 'host', participants, message, reason: 'Insultos', existing: [], now };

  test('reportar un mensaje ajeno guarda solo id de mensaje, reportante, motivo y hora', () => {
    const r = prepare_report(base);
    expect(r.ok && r.value).toEqual({ report: { message_id: 'm1', reporter_id: 'host', reason: 'Insultos', created_at: now }, duplicate: false });
  });

  test('el propio mensaje: cannot_report_self', () => {
    const r = prepare_report({ ...base, reporter_id: 'guest' });
    expect(!r.ok && r.error.code).toBe('cannot_report_self');
  });

  test('duplicado: se conserva un solo reporte', () => {
    const first = prepare_report(base);
    expect(first.ok).toBe(true);
    const dup = prepare_report({ ...base, existing: [{ message_id: 'm1', reporter_id: 'host' }] });
    expect(dup.ok && dup.value).toEqual({ report: null, duplicate: true });
  });

  test('otro reportante del mismo mensaje no es duplicado (aquí solo hay 2 jugadores: el otro es el autor)', () => {
    const r = prepare_report({ ...base, existing: [{ message_id: 'm1', reporter_id: 'otro' }] });
    expect(r.ok && r.value.duplicate).toBe(false);
  });

  test('ajeno a la sala, mensaje inexistente y motivo inválido', () => {
    const a = prepare_report({ ...base, reporter_id: 'intruso' });
    expect(!a.ok && a.error.code).toBe('not_in_room');
    const b = prepare_report({ ...base, message: null });
    expect(!b.ok && b.error.code).toBe('message_not_found');
    for (const reason of ['', '   ', undefined, 7, 'x'.repeat(201)]) {
      const c = prepare_report({ ...base, reason });
      expect(!c.ok && c.error.code, String(reason)).toBe('invalid_reason');
    }
    expect(prepare_report({ ...base, reason: 'x'.repeat(200) }).ok).toBe(true);
  });
});

/* ───────────── Privacidad ───────────── */

test.describe('privacidad en Sentry', () => {
  const secret = 'mi mensaje privado 12345';
  const event = () => ({
    message: `fallo al enviar: ${secret}`,
    request: { url: 'https://x.vercel.app/api/rooms/chat', method: 'POST', data: { code: 'ABC234', body: secret }, cookies: { a: 'b' } },
    exception: { values: [{ type: 'Error', value: `body=${secret}` }] },
    breadcrumbs: [{ category: 'fetch', data: { url: '/api/rooms/chat', body: secret } }],
    user: { id: 'uid-1' },
    tags: { room_code: 'ABC234' },
  });

  test('el evento no contiene el texto del mensaje', () => {
    const out = scrub_chat_event(event(), [secret]);
    expect(JSON.stringify(out)).not.toContain(secret);
  });

  test('elimina el cuerpo de la petición aunque no se conozca el texto, y conserva id de usuario y sala', () => {
    const out = scrub_chat_event(event());
    expect(out.request).not.toHaveProperty('data');
    expect(out.request).not.toHaveProperty('cookies');
    expect(out.breadcrumbs[0].data).not.toHaveProperty('body');
    expect(out.user).toEqual({ id: 'uid-1' });
    expect(out.tags).toEqual({ room_code: 'ABC234' });
  });

  test('no altera peticiones de otras rutas ni modifica el original', () => {
    const e = event();
    e.request.url = 'https://x.vercel.app/api/rooms/shoot';
    e.breadcrumbs[0].data.url = '/api/rooms/shoot';
    const out = scrub_chat_event(e);
    expect(out.request.data).toEqual({ code: 'ABC234', body: secret });
    expect(out.breadcrumbs[0].data.body).toBe(secret);
    const original = event();
    scrub_chat_event(original, [secret]);
    expect(JSON.stringify(original)).toContain(secret);
  });

  test('también cubre /api/rooms/chat/report y el formato breadcrumbs.values', () => {
    const e = { request: { url: '/api/rooms/chat/report?x=1', data: { reason: 'r' } }, breadcrumbs: { values: [{ data: { url: '/api/rooms/chat/report', body: 'z' } }] } };
    const out = scrub_chat_event(e);
    expect(out.request).not.toHaveProperty('data');
    expect(out.breadcrumbs.values[0].data).not.toHaveProperty('body');
  });
});
