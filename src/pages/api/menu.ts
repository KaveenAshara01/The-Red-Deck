import type { APIRoute } from 'astro';
import { getEnv } from '../../server/admin-auth';
export const prerender=false;
export const GET:APIRoute=async ctx=>{
 const env=getEnv(ctx); if(!env?.DB)return new Response(JSON.stringify({items:[]}),{headers:{'content-type':'application/json'}});
 try {const result=await env.DB.prepare(`SELECT m.id,m.name,m.description,m.price_minor_units,c.name AS category FROM menu_items m JOIN menu_categories c ON c.id=m.category_id WHERE m.is_available=1 AND c.is_active=1 ORDER BY c.display_order,c.name,m.display_order,m.name`).all();
 const images=await env.DB.prepare('SELECT path,menu_item_id FROM demo_menu_media ORDER BY display_order,path').all();
 return new Response(JSON.stringify({items:result.results,images:images.results}),{headers:{'content-type':'application/json','cache-control':'public, max-age=60'}});
 }catch{return new Response(JSON.stringify({items:[]}),{status:503,headers:{'content-type':'application/json','cache-control':'no-store'}})}
};
