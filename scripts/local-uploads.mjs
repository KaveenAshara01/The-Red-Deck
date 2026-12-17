import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

const limit = 5 * 1024 * 1024;
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
function imageType(b) {
 if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
 if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png';
 if (b.length >= 12 && b.toString('ascii',0,4) === 'RIFF' && b.toString('ascii',8,12) === 'WEBP') return 'webp';
 return null;
}
export default function localUploads() {
 return { name: 'local-admin-uploads', configureServer(server) {
  server.middlewares.use(async (req, res, next) => {
   const pathname = new URL(req.url || '/', 'http://localhost').pathname;
   const match = /^\/assets\/uploads\/([0-9a-f-]{36}\.(jpg|png|webp))$/.exec(pathname);
   if (match && (req.method === 'GET' || req.method === 'HEAD')) {
    try { const bytes = await readFile(resolve(server.config.root, 'public/assets/uploads', match[1])); res.writeHead(200, {'Content-Type': {'jpg':'image/jpeg','png':'image/png','webp':'image/webp'}[match[2]], 'X-Content-Type-Options':'nosniff'}); return res.end(req.method === 'HEAD' ? undefined : bytes); }
    catch { return next(); }
   }
   if (pathname !== '/api/admin-upload') return next();
   if (req.method !== 'POST') return json(res, 405, {error:'Method not allowed.'});
   const host = req.headers.host;
   if (!host || req.headers.origin !== `http://${host}`) return json(res, 403, {error:'Invalid request.'});
   if (!req.headers.cookie) return json(res, 401, {error:'Sign in required.'});
   try {
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') return json(res, 503, {error:'Upload service unavailable.'});
    const localAddress = req.socket.localAddress;
    if (!localAddress) return json(res, 503, {error:'Upload service unavailable.'});
    const localHost = localAddress.includes(':') ? `[${localAddress}]` : localAddress;
    const auth = await fetch(`http://${localHost}:${address.port}/api/admin`, { headers: { cookie: req.headers.cookie }, signal: AbortSignal.timeout(15000) });
    if (auth.status !== 200 || !(await auth.json()).authenticated) return json(res, 401, {error:'Sign in required.'});
    if (!/^application\/octet-stream(?:;|$)/i.test(req.headers['content-type'] || '')) return json(res, 415, {error:'Invalid upload.'});
    if (Number(req.headers['content-length'] || 0) > limit) return json(res, 413, {error:'Each image must be 5 MB or smaller.'});
    let size = 0; const chunks = [];
    for await (const chunk of req) { size += chunk.length; if (size > limit) return json(res, 413, {error:'Each image must be 5 MB or smaller.'}); chunks.push(chunk); }
    const buffer = Buffer.concat(chunks); const ext = imageType(buffer);
    if (!ext) return json(res, 400, {error:'Choose a JPEG, PNG or WebP image.'});
    const dir = resolve(server.config.root, 'public/assets/uploads');
    await mkdir(dir, {recursive:true});
    const filename = `${randomUUID()}.${ext}`;
    await writeFile(resolve(dir, filename), buffer, {flag:'wx'});
    return json(res, 200, {path:`/assets/uploads/${filename}`});
   } catch (error) { console.error('Local upload failed', error); return json(res, 503, {error:'Could not upload image.'}); }
  });
 }};
}
