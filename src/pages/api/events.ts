import type { APIRoute } from 'astro';
import { getEnv } from '../../server/admin-auth';
export const prerender=false;
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export const GET:APIRoute=async ctx=>{
 const env=getEnv(ctx);if(!env?.DB)return json({error:'Events are unavailable.'},503);
 try {const events=await env.DB.prepare(`SELECT e.id,e.title,e.description,e.starts_at,e.ticket_capacity,COALESCE(SUM(CASE WHEN t.status='CONFIRMED' THEN t.quantity ELSE 0 END),0) AS reserved FROM events e LEFT JOIN event_ticket_reservations t ON t.event_id=e.id WHERE e.is_published=1 AND e.starts_at>unixepoch() GROUP BY e.id ORDER BY e.starts_at`).all();
 const media=await env.DB.prepare('SELECT event_id,path FROM event_media ORDER BY display_order,path').all();return json({events:events.results,media:media.results});
 }catch{return json({error:'Events are unavailable.'},503)}
};
export const POST:APIRoute=async ctx=>{
 const env=getEnv(ctx) as ReturnType<typeof getEnv> & {TURNSTILE_SITE_KEY?:string;TURNSTILE_SECRET_KEY?:string};
 if(!env?.DB||!env.TURNSTILE_SITE_KEY||!env.TURNSTILE_SECRET_KEY)return json({error:'Ticket reservations are not available yet.'},503);
 if(ctx.request.headers.get('origin')!==new URL(ctx.request.url).origin)return json({error:'Invalid request.'},403);
 if(Number(ctx.request.headers.get('content-length')||0)>8192)return json({error:'Request too large.'},413);
 let input:any;try{input=await ctx.request.json()}catch{return json({error:'Invalid request.'},400)}
 const name=typeof input?.name==='string'?input.name.trim():'',phone=typeof input?.phone==='string'?input.phone.trim():'',eventId=typeof input?.eventId==='string'?input.eventId:'',id=typeof input?.requestId==='string'?input.requestId:'',token=typeof input?.token==='string'?input.token:'',quantity=Number(input?.quantity);
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
 if(!uuid.test(id)||!uuid.test(eventId)||name.length<2||name.length>100||!/^[+\d ()-]{7,25}$/.test(phone)||!Number.isInteger(quantity)||quantity<1||quantity>10||!token||token.length>2048)return json({error:'Please check your details and complete verification.'},400);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([id,eventId,name,phone,quantity]))))).map(x=>x.toString(16).padStart(2,'0')).join('');
 try {
  const previous=await env.DB.prepare('SELECT request_hash FROM event_ticket_reservations WHERE id=?').bind(id).first();if(previous)return previous.request_hash===hash?json({success:true}):json({error:'Invalid request.'},409);
  const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token}),signal:AbortSignal.timeout(5000)});
  const verification=await response.json() as {success?:boolean;hostname?:string};if(!verification.success||verification.hostname!==new URL(ctx.request.url).hostname)return json({error:'Verification failed. Please try again.'},403);
  await env.DB.prepare('INSERT INTO event_ticket_reservations(id,request_hash,event_id,customer_name,phone,quantity) VALUES(?,?,?,?,?,?)').bind(id,hash,eventId,name,phone,quantity).run();return json({success:true});
 }catch(error){const previous=await env.DB.prepare('SELECT request_hash FROM event_ticket_reservations WHERE id=?').bind(id).first().catch(()=>null);if(previous?.request_hash===hash)return json({success:true});if(String(error).includes('tickets_unavailable'))return json({error:'Tickets are no longer available for this event.'},409);console.error('Ticket reservation failed',error);return json({error:'Could not reserve tickets. Please try again or contact us.'},503)}
};
