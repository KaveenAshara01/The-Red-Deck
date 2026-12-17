/** Server-only adapter for Cloudflare's D1 query API during local development. */
type Query = { sql: string; params: unknown[] };
type Result = { success: boolean; results: Record<string, unknown>[]; error?: string };

export class HttpD1 {
  private url: string;
  constructor(accountId: string, databaseId: string, private token: string) {
    if (!/^[a-f0-9]{32}$/i.test(accountId) || !/^[a-f0-9-]{36}$/i.test(databaseId)) throw new Error('Invalid Cloudflare D1 configuration');
    this.url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
  }
  prepare(sql: string) { return new HttpStatement(this, { sql, params: [] }); }
  async execute(queries: Query[], batch = false): Promise<Result[]> {
    const response = await fetch(this.url, {
      method: 'POST', headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(batch ? { batch: queries } : queries[0]), signal: AbortSignal.timeout(15000),
    });
    const body = await response.json() as { success?: boolean; errors?: { message?: string }[]; result?: Result[] };
    if (!response.ok || !body.success || !Array.isArray(body.result)) {
      throw new Error(`D1 query failed: ${body.errors?.map(e => e.message).join('; ') || `HTTP ${response.status}`}`);
    }
    const failed = body.result.find(result => !result.success);
    if (failed) throw new Error(`D1 query failed: ${failed.error || 'Unknown database error'}`);
    return body.result;
  }
  batch(statements: HttpStatement[]) { return this.execute(statements.map(statement => statement.query), true); }
}
class HttpStatement {
  constructor(private db: HttpD1, readonly query: Query) {}
  bind(...params: unknown[]) { return new HttpStatement(this.db, { sql: this.query.sql, params }); }
  async all() { return (await this.db.execute([this.query]))[0]; }
  async run() { return this.all(); }
  async first() { return (await this.all()).results[0] ?? null; }
}
