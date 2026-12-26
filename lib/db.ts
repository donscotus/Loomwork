import { Pool, types, type PoolClient } from "pg";

types.setTypeParser(1082, (v) => v); // date stays "YYYY-MM-DD", so time zones cannot shift it
types.setTypeParser(1700, (v) => Number(v));
types.setTypeParser(20, (v) => Number(v));

const g = globalThis as unknown as { loomPool?: Pool };
export const pool = () =>
  (g.loomPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DATABASE_POOL || 5),
    ssl: process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: true, ca: process.env.DATABASE_CA || undefined } : undefined,
  }));

export type Row = Record<string, any>;
export type Q = <T extends Row = Row>(sql: string, args?: unknown[]) => Promise<T[]>;

// "@tasks" in SQL means the tasks table in our schema. This works behind any connection pooler.
const expand = (sql: string) => sql.replace(/@([a-z_]+)/g, "loom.$1");

export const q: Q = async (sql, args = []) => (await pool().query(expand(sql), args)).rows as any;

export async function tx<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  const c: PoolClient = await pool().connect();
  try {
    await c.query("begin");
    const out = await fn(async (sql, args = []) => (await c.query(expand(sql), args)).rows as any);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
