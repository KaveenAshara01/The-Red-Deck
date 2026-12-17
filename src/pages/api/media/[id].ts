import type { APIRoute } from 'astro';
import { getEnv } from '../../../server/admin-auth';
export const prerender=false;
export const GET:APIRoute=async ctx=>{
 const env=getEnv(ctx) as ReturnType<typeof getEnv> & {MEDIA?:any}, id=ctx.params.id || '';
 if(!env?.DB || !env.MEDIA || !/^[a-f0-9-]{36}$/.test(id))return new Response(null,{status:404});
 const row=await env.DB.prepare('SELECT object_key FROM menu_item_images WHERE id=?').bind(id).first();if(!row)return new Response(null,{status:404});
 const object=await env.MEDIA.get(row.object_key);if(!object)return new Response(null,{status:404});
 return new Response(object.body,{headers:{'Content-Type':object.httpMetadata?.contentType || 'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=86400'}});
};
