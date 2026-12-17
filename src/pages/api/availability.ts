import type { APIRoute } from 'astro';
import { getEnv } from '../../server/admin-auth';
import { localToEpoch } from '../../server/services/scheduling';
export const prerender = false;
const json = (data: unknown, status=200) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export const GET: APIRoute = async ctx => {
 const env=getEnv(ctx); if (!env?.DB) return json({error:'Availability is temporarily unavailable.'},503);
 const date=ctx.url.searchParams.get('date') || '', location=ctx.url.searchParams.get('location') || '', guests=Number(ctx.url.searchParams.get('guests'));
 if (!['indoor','outdoor','deck'].includes(location) || !Number.isInteger(guests) || guests<1 || guests>100) return json({error:'Choose a valid area and number of guests.'},400);
 try {
  const settings=await env.DB.prepare('SELECT timezone, slot_minutes, duration_minutes FROM restaurant_settings WHERE id=1').first();
  if (!settings || !Number.isInteger(settings.slot_minutes) || settings.slot_minutes<1 || settings.slot_minutes>1440 || !Number.isInteger(settings.duration_minutes) || settings.duration_minutes<1) throw new Error('Invalid settings');
  const start=localToEpoch(date,'00:00',settings.timezone), end=start+86400+settings.duration_minutes*60;
  const [venue,area,reservations,blocks]=await Promise.all([
   env.DB.prepare('SELECT max_guests FROM venue_capacity WHERE id=1').first(),
   env.DB.prepare('SELECT max_guests FROM location_capacities WHERE location=?').bind(location).first(),
   env.DB.prepare("SELECT start_at,end_at,party_size,location FROM location_reservations WHERE status='CONFIRMED' AND start_at<? AND end_at>?").bind(end,start).all(),
   env.DB.prepare('SELECT start_at,end_at FROM reservation_blocks WHERE start_at<? AND end_at>?').bind(end,start).all()
  ]);
  if (!venue || !area) throw new Error('Missing capacities');
  const slots: Record<string,string> = {}; const now=Math.floor(Date.now()/1000);
  for(let minute=0;minute<1440;minute+=settings.slot_minutes){
   const time=`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
   let from:number; try {from=localToEpoch(date,time,settings.timezone)} catch {slots[time]='unavailable';continue}
   const until=from+settings.duration_minutes*60;
   if(from<=now){slots[time]='past';continue}
   if(venue.max_guests===0 || area.max_guests===0){slots[time]='closed';continue}
   if(blocks.results.some((b:any)=>b.start_at<until&&b.end_at>from)){slots[time]='blocked';continue}
   const overlapping=reservations.results.filter((r:any)=>r.start_at<until&&r.end_at>from);
   const points=[from,...overlapping.map((r:any)=>Math.max(from,r.start_at))];
   const full=points.some((t:number)=>{const active=overlapping.filter((r:any)=>r.start_at<=t&&r.end_at>t);return guests+active.reduce((n:number,r:any)=>n+r.party_size,0)>venue.max_guests || guests+active.filter((r:any)=>r.location===location).reduce((n:number,r:any)=>n+r.party_size,0)>area.max_guests});
   slots[time]=full?'full':'available';
  }
  return json({slots});
 } catch {return json({error:'Could not check availability. Please try again.'},503)}
};
