import type { APIContext } from 'astro';
import { HttpD1 } from './d1-http';
type Env = { DB: any; CLOUDFLARE_ACCOUNT_ID?: string; CLOUDFLARE_DATABASE_ID?: string; CLOUDFLARE_D1_API_TOKEN?: string };
export const getEnv = (ctx: Pick<APIContext, 'locals'>): Env => {
 const env = (ctx.locals as unknown as {runtime?:{env?:Env}}).runtime?.env;
 if (!env) return { DB: undefined };
 if (!import.meta.env.DEV) return env;
 const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_DATABASE_ID: database, CLOUDFLARE_D1_API_TOKEN: token } = env;
 return { ...env, DB: account && database && token ? new HttpD1(account, database, token) : undefined };
};
const hex = (arr: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(arr instanceof Uint8Array ? arr : arr)).map(x=>x.toString(16).padStart(2,'0')).join('');
const digest = async (value: string) => hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
export async function isAdmin(ctx: APIContext) {
 const token = ctx.cookies.get('rd_admin')?.value;
 if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
 const row = await getEnv(ctx)?.DB?.prepare('SELECT token_hash FROM admin_sessions WHERE token_hash=? AND expires_at>?').bind(await digest(token),Math.floor(Date.now()/1000)).first();
 return Boolean(row);
}
export async function login(ctx: APIContext, email: string, password: string) {
 const env = getEnv(ctx); if (!env?.DB) return false;
 const now=Math.floor(Date.now()/1000);
 const row = await env.DB.prepare('SELECT password_hash FROM admin_credentials WHERE email=?').bind(email.trim().toLowerCase()).first();
 if (!row || typeof row.password_hash !== 'string') return false;
 const [algorithm, rounds, salt, expected, extra] = row.password_hash.split('$');
 if (algorithm !== 'pbkdf2-sha256' || rounds !== '100000' || !/^[0-9a-f]{32}$/.test(salt || '') || !/^[0-9a-f]{64}$/.test(expected || '') || extra !== undefined) return false;
 const saltBytes = new Uint8Array(salt.match(/../g)!.map((part: string) => parseInt(part,16)));
 const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 const actual = hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:saltBytes,iterations:100000},key,256));
 let diff=0; for(let i=0;i<64;i++) diff |= actual.charCodeAt(i)^expected.charCodeAt(i);
 if (diff !== 0) return false;
 const token=hex(crypto.getRandomValues(new Uint8Array(32)));
 await env.DB.prepare('INSERT INTO admin_sessions VALUES(?,?)').bind(await digest(token),now+43200).run();
 ctx.cookies.set('rd_admin',token,{httpOnly:true,secure:true,sameSite:'strict',path:'/',maxAge:43200});
 return true;
}
export async function logout(ctx: APIContext) { const token=ctx.cookies.get('rd_admin')?.value; if(token) await getEnv(ctx).DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(await digest(token)).run(); ctx.cookies.delete('rd_admin',{path:'/'}); }
