import type { APIRoute } from 'astro';
export const prerender = false;
export const POST: APIRoute = () => new Response(JSON.stringify({ error: 'Image uploads are unavailable on this deployment.' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
