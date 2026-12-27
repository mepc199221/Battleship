// Experimento: ¿pueden los jugadores recibir los eventos de sala con la configuración actual de Realtime?
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { ANON, SERVICE, SUPABASE_URL, dormir } from './lib.mjs';

const est = JSON.parse(fs.readFileSync(new URL('./.estado.json', import.meta.url), 'utf8'));
const ana = est.usuarios.qa_ana;
const cliente = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
await cliente.realtime.setAuth(ana.token);

async function probar(topic, privado) {
  const recibidos = [];
  const estado = await new Promise((resolve) => {
    const canal = cliente.channel(topic, { config: { private: privado, broadcast: { self: false } } });
    canal.on('broadcast', { event: '*' }, (m) => recibidos.push(m.event));
    canal.subscribe((s, err) => { if (['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(s)) resolve({ s, err: err?.message }); });
    setTimeout(() => resolve({ s: 'sin_respuesta' }), 8000);
    probar.canal = canal;
  });
  let enviado = null;
  if (estado.s === 'SUBSCRIBED') {
    for (const priv of [false, true]) {
      const r = await fetch(`${SUPABASE_URL}/realtime/v1/api/broadcast`, { method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ topic, event: priv ? 'ev_priv' : 'ev_pub', payload: { x: 1 }, private: priv }] }) });
      enviado = (enviado ?? '') + ` rest(private=${priv})→${r.status}`;
    }
    await dormir(2500);
  }
  await cliente.removeChannel(probar.canal);
  console.log(`${privado ? 'PRIVADO' : 'PÚBLICO'} ${topic}: suscripción=${estado.s}${estado.err ? ' (' + estado.err + ')' : ''};${enviado ?? ''} recibidos=${JSON.stringify(recibidos)}`);
}
await probar(`presence:user:${ana.id}`, true);
await probar('room:ABC234', true);
await probar('room:ABC234', false);
process.exit(0);
