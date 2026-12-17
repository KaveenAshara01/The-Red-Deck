import type { APIContext } from 'astro';
import { HttpD1 } from './d1-http';
type Env = { DB: any; ADMIN_EMAIL?: string; ADMIN_PASSWORD_HASH?: string; CLOUDFLARE_ACCOUNT_ID?: string; CLOUDFLARE_DATABASE_ID?: string; CLOUDFLARE_D1_API_TOKEN?: string };
export const getEnv = (ctx: Pick<APIContext, 'locals'>): Env => {
 const env = (ctx.locals as unknown as {runtime?:{env?:Env}}).runtime?.env;
 if (!env) return { DB: undefined };
 if (!import.meta.env.DEV) return env;
 const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_DATABASE_ID: database, CLOUDFLARE_D1_API_TOKEN: token } = env;
 return { ...env, DB: account && database && token ? new HttpD1(account, database, token) : undefined };
};
const bytes = (hex: string) => new Uint8Array(hex.match(/.{2}/g)?.map(x => parseInt(x,16)) || []);
const hex = (arr: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(arr instanceof Uint8Array ? arr : arr)).map(x=>x.toString(16).padStart(2,'0')).join('');
const digest = async (value: string) => hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
export async function passwordMatches(password: string, encoded: string) {
 const [algorithm, rounds, salt, expected] = encoded.split('$');
 if (algorithm !== 'pbkdf2-sha256' || rounds !== '600000' || !/^[a-f0-9]{32}$/.test(salt || '') || !/^[a-f0-9]{64}$/.test(expected || '')) return false;
 const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 const actual = hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:600000},key,256));
 let diff = 0; for (let i=0;i<64;i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i); return diff === 0;
}
export async function isAdmin(ctx: APIContext) {
 const token = ctx.cookies.get('rd_admin')?.value;
 if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
 const row = await getEnv(ctx)?.DB?.prepare('SELECT token_hash FROM admin_sessions WHERE token_hash=? AND expires_at>?').bind(await digest(token),Math.floor(Date.now()/1000)).first();
 return Boolean(row);
}
export async function login(ctx: APIContext, email: string, password: string) {
 const env = getEnv(ctx); if (!env?.DB || !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD_HASH) return false;
 const now=Math.floor(Date.now()/1000), ip=ctx.request.headers.get('CF-Connecting-IP') || 'local';
 const ipHash=await digest(ip);
 const attempts = await env.DB.prepare('INSERT INTO admin_login_attempts(client_hash,window_start,attempts) VALUES(?,?,1) ON CONFLICT(client_hash) DO UPDATE SET attempts=CASE WHEN window_start < ? THEN 1 ELSE attempts+1 END, window_start=CASE WHEN window_start < ? THEN ? ELSE window_start END RETURNING attempts').bind(ipHash,now,now-900,now-900,now).first();
 if (!attempts || attempts.attempts > 5 || password.length > 256) return false;
 const valid = await passwordMatches(password,env.ADMIN_PASSWORD_HASH);
 if (email.trim().toLowerCase() !== env.ADMIN_EMAIL.trim().toLowerCase() || !valid) return false;
 const token=hex(crypto.getRandomValues(new Uint8Array(32)));
 await env.DB.prepare('INSERT INTO admin_sessions VALUES(?,?)').bind(await digest(token),now+43200).run();
 ctx.cookies.set('rd_admin',token,{httpOnly:true,secure:true,sameSite:'strict',path:'/',maxAge:43200});
 return true;
}
export async function logout(ctx: APIContext) { const token=ctx.cookies.get('rd_admin')?.value; if(token) await getEnv(ctx).DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(await digest(token)).run(); ctx.cookies.delete('rd_admin',{path:'/'}); }
