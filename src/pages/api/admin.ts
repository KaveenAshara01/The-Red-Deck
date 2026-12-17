import type { APIRoute } from 'astro';
import { getEnv, isAdmin, login, logout } from '../../server/admin-auth';
import { localToEpoch } from '../../server/services/scheduling';
import media from '../../server/demo-media.json';
const uploadedImage = (path: unknown) => typeof path === 'string' && /^\/assets\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/.test(path);
export const prerender = false;
const json = (data: unknown, status=200) => new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export const GET: APIRoute = async ctx => {
 const env=getEnv(ctx); if (!env?.DB) return json({error:'Database unavailable.'},503);
 if (!await isAdmin(ctx)) return json({authenticated:false},401);
 const [limits,venue,reservations,blocks,categories,items,events,tickets,gallery] = await Promise.all([
  env.DB.prepare('SELECT * FROM location_capacities ORDER BY location').all(),
  env.DB.prepare('SELECT * FROM venue_capacity WHERE id=1').first(),
  env.DB.prepare("SELECT * FROM location_reservations ORDER BY start_at DESC LIMIT 2000").all(),
  env.DB.prepare('SELECT * FROM reservation_blocks ORDER BY start_at DESC LIMIT 500').all(),
  env.DB.prepare('SELECT id,name FROM menu_categories WHERE is_active=1 ORDER BY display_order,name').all(),
  env.DB.prepare('SELECT m.*,c.name AS category FROM menu_items m JOIN menu_categories c ON c.id=m.category_id ORDER BY c.name,m.name').all(),
  env.DB.prepare('SELECT * FROM events ORDER BY starts_at DESC LIMIT 500').all(),
  env.DB.prepare('SELECT t.*, e.title AS event_title FROM event_ticket_reservations t JOIN events e ON e.id=t.event_id ORDER BY t.created_at DESC LIMIT 2000').all(),
  env.DB.prepare('SELECT id,path FROM gallery_images ORDER BY created_at DESC,id DESC').all()
 ]);
 return json({authenticated:true,limits:limits.results,venue,reservations:reservations.results,blocks:blocks.results,categories:categories.results,items:items.results,events:events.results,tickets:tickets.results,gallery:gallery.results,media});
};
export const POST: APIRoute = async ctx => {
 const env=getEnv(ctx); if (!env?.DB) return json({error:'Database unavailable.'},503);
 if (ctx.request.headers.get('origin') !== new URL(ctx.request.url).origin) return json({error:'Invalid request.'},403);
 if (Number(ctx.request.headers.get('content-length') || 0)>8192) return json({error:'Request too large.'},413);
 let data: any; try { data=await ctx.request.json(); } catch {return json({error:'Invalid request.'},400)}
 try {
  if (data.action==='login') {
   if (typeof data.email !== 'string' || typeof data.password !== 'string') return json({error:'Invalid credentials.'},401);
   return await login(ctx,data.email,data.password) ? json({ok:true}) : json({error:'Login failed. Check your credentials.'},401);
  }
  if (!await isAdmin(ctx)) return json({error:'Sign in required.'},401);
  if (data.action==='logout') { await logout(ctx); return json({ok:true}); }
  if (data.action==='limits') {
   const keys=['venue','indoor','outdoor','deck'];
   if (!keys.every(k => Number.isInteger(data[k]) && data[k]>=0 && data[k]<=10000)) return json({error:'Enter valid capacities.'},400);
   await env.DB.batch([env.DB.prepare('UPDATE venue_capacity SET max_guests=? WHERE id=1').bind(data.venue),...keys.slice(1).map(k=>env.DB.prepare('UPDATE location_capacities SET max_guests=? WHERE location=?').bind(data[k],k))]);
  } else if (data.action==='block') {
   const start=localToEpoch(data.startDate,data.startTime,'Asia/Colombo'), end=localToEpoch(data.endDate,data.endTime,'Asia/Colombo');
   if (end<=start || typeof data.reason!=='string' || data.reason.length>200) return json({error:'Choose a valid time range.'},400);
   await env.DB.prepare('INSERT INTO reservation_blocks(id,start_at,end_at,reason) VALUES(?,?,?,?)').bind(crypto.randomUUID(),start,end,data.reason.trim()).run();
  } else if (data.action==='unblock') {
   await env.DB.prepare('DELETE FROM reservation_blocks WHERE id=?').bind(String(data.id)).run();
  } else if (data.action==='cancel') {
   await env.DB.prepare("UPDATE location_reservations SET status='CANCELLED' WHERE id=?").bind(String(data.id)).run();
  } else if (data.action==='gallery') {
   const paths=Array.isArray(data.media)?data.media:[];
   if (!paths.length || paths.length>8 || paths.some((path:unknown)=>!uploadedImage(path)) || new Set(paths).size!==paths.length) return json({error:'Choose up to 8 valid images.'},400);
   await env.DB.batch(paths.map((path:string)=>env.DB.prepare('INSERT INTO gallery_images(id,path) VALUES(?,?)').bind(crypto.randomUUID(),path)));
  } else if (data.action==='remove_gallery') {
   if (typeof data.id!=='string' || !/^[a-f0-9-]{36}$/.test(data.id)) return json({error:'Invalid image.'},400);
   await env.DB.prepare('DELETE FROM gallery_images WHERE id=?').bind(data.id).run();
  } else if (data.action==='category') {
   const name=typeof data.name==='string' ? data.name.trim() : '';
   if (!name || name.length>100) return json({error:'Enter a category name of up to 100 characters.'},400);
   const created=await env.DB.prepare('INSERT INTO menu_categories(id,name) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM menu_categories WHERE lower(name)=lower(?)) RETURNING id').bind(crypto.randomUUID(),name,name).first();
   if (!created) return json({error:'A category with that name already exists.'},409);
  } else if (data.action==='menu') {
   const name=String(data.name || '').trim(), category=typeof data.category==='string' ? data.category : '', description=String(data.description || '').trim(), price=Number(data.price);
   if (!name || name.length>100 || !category || category.length>100 || description.length>1000 || !Number.isInteger(price) || price<0 || price>100000000) return json({error:'Check menu item details.'},400);
   const paths = Array.isArray(data.media) ? data.media : [];
   if (paths.length>8 || paths.some((x: unknown)=>typeof x!=='string'||(!media.includes(x) && !uploadedImage(x))||x.endsWith('.mp4')) || new Set(paths).size!==paths.length) return json({error:'Select valid project images.'},400);
   const itemId=crypto.randomUUID();
   const existing=await env.DB.prepare('SELECT id FROM menu_categories WHERE id=? AND is_active=1').bind(category).first();
   if (!existing) return json({error:'Select an existing category.'},400);
   await env.DB.batch([env.DB.prepare('INSERT INTO menu_items(id,category_id,name,description,price_minor_units,updated_at) VALUES(?,?,?,?,?,?)').bind(itemId,existing.id,name,description,price,Math.floor(Date.now()/1000)), ...paths.map((path: string,i: number)=>env.DB.prepare('INSERT INTO demo_menu_media(menu_item_id,path,display_order) VALUES(?,?,?)').bind(itemId,path,i))]);
  } else if (data.action==='event') {
   const title=typeof data.title==='string'?data.title.trim():'', description=typeof data.description==='string'?data.description.trim():'', capacity=Number(data.capacity), paths=Array.isArray(data.media)?data.media:[];
   if (!title || title.length>120 || description.length>2000 || !Number.isInteger(capacity) || capacity<1 || capacity>10000 || paths.length>8 || paths.some((x:unknown)=>typeof x!=='string'||(!media.includes(x) && !uploadedImage(x))) || new Set(paths).size!==paths.length) return json({error:'Check event details and selected media.'},400);
   const start=localToEpoch(data.date,data.time,'Asia/Colombo'); if(start<=Math.floor(Date.now()/1000))return json({error:'Choose a future date and time.'},400);
   const id=crypto.randomUUID(); await env.DB.batch([env.DB.prepare('INSERT INTO events(id,title,description,starts_at,ticket_capacity) VALUES(?,?,?,?,?)').bind(id,title,description,start,capacity),...paths.map((path:string,i:number)=>env.DB.prepare('INSERT INTO event_media(event_id,path,display_order) VALUES(?,?,?)').bind(id,path,i))]);
  } else if (data.action==='cancel_ticket') {
   await env.DB.prepare("UPDATE event_ticket_reservations SET status='CANCELLED' WHERE id=?").bind(String(data.id)).run();
  } else return json({error:'Unknown action.'},400);
  return json({ok:true});
 } catch (error) { console.error('Admin request failed',error); return json({error:'Could not complete the request.'},400); }
};
