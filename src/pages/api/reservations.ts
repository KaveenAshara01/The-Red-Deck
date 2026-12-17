import type { APIRoute } from 'astro';
import { bookingSlots } from '../../server/services/scheduling';
import { getEnv } from '../../server/admin-auth';

export const prerender = false;
type Environment = { DB?: any; TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET_KEY?: string };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const environment = (locals: App.Locals) => getEnv({ locals }) as Environment;

export const GET: APIRoute = async ({ locals }) => {
  const env = environment(locals);
  if (!env?.DB || !env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY) return json({ siteKey: null, enabled: false });
  try {
    const settings = await env.DB.prepare('SELECT slot_minutes FROM restaurant_settings WHERE id=1').first();
    const slotMinutes = Number(settings?.slot_minutes);
    if (!Number.isInteger(slotMinutes) || slotMinutes < 1 || slotMinutes > 1440) return json({ siteKey: null, enabled: false });
    return json({ siteKey: env.TURNSTILE_SITE_KEY, enabled: true, slotMinutes });
  } catch { return json({ siteKey: null, enabled: false }, 503); }
};

export const POST: APIRoute = async ({ request, locals }) => {
  const env = environment(locals);
  if (!env?.DB || !env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY) return json({ error: 'Online reservations are not available yet. Please contact us.' }, 503);
  if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'Invalid request.' }, 403);
  if (Number(request.headers.get('content-length') || 0) > 8192) return json({ error: 'Request too large.' }, 413);
  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  const date = typeof input.date === 'string' ? input.date : '';
  const time = typeof input.time === 'string' ? input.time : '';
  const location = typeof input.location === 'string' ? input.location : '';
  const partySize = Number(input.guests);
  const token = typeof input.token === 'string' ? input.token : '';
  const requestId = typeof input.requestId === 'string' ? input.requestId : '';
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)) return json({ error: 'Invalid request.' },400);
  if (name.length < 2 || name.length > 100 || !/^[+\d ()-]{7,25}$/.test(phone) || notes.length > 1000 || !['indoor','outdoor','deck'].includes(location) || !token || token.length > 2048) return json({ error: 'Please check your details and complete the verification.' }, 400);
  const settings = await env.DB.prepare('SELECT timezone, slot_minutes, duration_minutes FROM restaurant_settings WHERE id=1').first();
  if (!settings) return json({ error: 'Online reservations are not available yet.' }, 503);
  let slots: number[];
  try { slots = bookingSlots(date, time, partySize, { timezone: settings.timezone, slotMinutes: settings.slot_minutes, durationMinutes: settings.duration_minutes, maxPartySize: 100 }, Math.floor(Date.now()/1000)); }
  catch { return json({ error: 'Please choose a valid future date, time and number of guests.' }, 400); }
  const material = JSON.stringify([requestId,name,phone,partySize,location,slots[0],notes]);
  const requestHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(material)))).map(x=>x.toString(16).padStart(2,'0')).join('');
  try {
    const previous = await env.DB.prepare('SELECT request_hash FROM location_reservations WHERE id=?').bind(requestId).first();
    if (previous) return previous.request_hash === requestHash ? json({ success: true }) : json({ error: 'Invalid request.' },409);
    const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
    const verified = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(5000) });
    const result = await verified.json() as { success?: boolean; hostname?: string };
    if (!result.success || result.hostname !== new URL(request.url).hostname) return json({ error: 'Verification failed. Please try again.' }, 403);
    const start = slots[0], end = start + settings.duration_minutes * 60;
    await env.DB.prepare('INSERT INTO location_reservations (id,customer_name,phone,party_size,location,start_at,end_at,notes,request_hash) VALUES (?,?,?,?,?,?,?,?,?)').bind(requestId,name,phone,partySize,location,start,end,notes,requestHash).run();
    return json({ success: true });
  } catch (error) {
    const previous = await env.DB.prepare('SELECT request_hash FROM location_reservations WHERE id=?').bind(requestId).first().catch(() => null);
    if (previous?.request_hash === requestHash) return json({ success: true });
    if (String(error).includes('reservation_blocked') || String(error).includes('capacity_exceeded')) return json({ error: 'That time or area is unavailable. Please choose another.' }, 409);
    console.error('Reservation request failed', error);
    return json({ error: 'We could not complete your reservation. Please try again or contact us.' }, 503);
  }
};
