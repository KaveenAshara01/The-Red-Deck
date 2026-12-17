import type { APIRoute } from 'astro';
import { getEnv } from '../../server/admin-auth';
export const prerender = false;
export const GET: APIRoute = async ctx => {
 const env=getEnv(ctx);
 if (!env?.DB) return Response.json({images:[]},{status:503,headers:{'Cache-Control':'no-store'}});
 try {
  const result=await env.DB.prepare('SELECT path FROM gallery_images ORDER BY created_at DESC, id DESC').all();
  return Response.json({images:result.results},{headers:{'Cache-Control':'no-store'}});
 } catch {return Response.json({images:[]},{status:503,headers:{'Cache-Control':'no-store'}})}
};
