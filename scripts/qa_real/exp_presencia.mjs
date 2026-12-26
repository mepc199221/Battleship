import { createClient } from '@supabase/supabase-js';
import { ANON, SUPABASE_URL, dormir } from './lib.mjs';
import { estado } from './juego.mjs';
const est = estado();
const ana = est.usuarios.qa_ana, beto = est.usuarios.qa_beto;
const mk = async (tok) => { const c = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } }); await c.realtime.setAuth(tok); return c; };
const cb = await mk(beto.token), ca = await mk(ana.token);
// beto publica su presencia en su canal privado
const propio = cb.channel(`presence:user:${beto.id}`, { config: { private: true, presence: { key: beto.id } } });
const est1 = await new Promise((res) => { propio.subscribe((s, e) => { if (['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(s)) res({ s, e: e?.message }); }); setTimeout(() => res({ s: 'sin_respuesta' }), 8000); });
console.log('beto se suscribe a su canal:', JSON.stringify(est1));
const tr = est1.s === 'SUBSCRIBED' ? await propio.track({ user_id: beto.id, status: 'online' }) : null;
console.log('beto track():', tr);
// ana escucha el canal de beto (son amigos)
const visto = [];
const ch = ca.channel(`presence:user:${beto.id}`, { config: { private: true } });
ch.on('presence', { event: 'sync' }, () => visto.push(JSON.stringify(ch.presenceState())));
const est2 = await new Promise((res) => { ch.subscribe((s, e) => { if (['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(s)) res({ s, e: e?.message }); }); setTimeout(() => res({ s: 'sin_respuesta' }), 8000); });
console.log('ana se suscribe al canal de beto:', JSON.stringify(est2));
await dormir(4000);
console.log('ana ve la presencia de beto:', visto.length ? visto[visto.length - 1].slice(0, 200) : 'NADA');
process.exit(0);
