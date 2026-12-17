// Update the admin password in remote Cloudflare D1. Never pass a password on the command line.
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout, loadEnvFile } from 'node:process';
import { existsSync } from 'node:fs';

if (existsSync('.dev.vars')) loadEnvFile('.dev.vars');
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_DATABASE_ID: database, CLOUDFLARE_D1_API_TOKEN: token } = process.env;
if (!account || !database || !token) throw new Error('Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_DATABASE_ID and CLOUDFLARE_D1_API_TOKEN in .dev.vars.');
const rl = createInterface({ input: stdin, output: stdout });
let email, password;
try {
  email = (await rl.question('Admin email: ')).trim().toLowerCase();
  password = await rl.question('Admin password (visible while typing): ');
} finally { rl.close(); }
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex');
const encoded = `pbkdf2-sha256$100000$${salt.toString('hex')}$${hash}`;
const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/d1/database/${encodeURIComponent(database)}/query`;
async function query(sql, params = []) {
  const response = await fetch(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ sql, params }), signal: AbortSignal.timeout(15000) });
  const body = await response.json();
  if (!response.ok || !body.success || body.result?.some(item => !item.success)) throw new Error(body.errors?.map(e => e.message).join('; ') || `D1 query failed (HTTP ${response.status})`);
}
await query('CREATE TABLE IF NOT EXISTS admin_credentials (email TEXT PRIMARY KEY, password_hash TEXT NOT NULL)');
await query('INSERT INTO admin_credentials (email,password_hash) VALUES (?,?) ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash', [email, encoded]);
console.log('Admin credential saved to D1. Password hash:');
console.log(encoded);
