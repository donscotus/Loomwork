import { readdirSync, readFileSync } from "node:fs";
import { pool } from "../lib/db";

async function main() {
  const c = await pool().connect();
  await c.query("select pg_advisory_lock(727001)");
  await c.query("create table if not exists public.loom_migrations (name text primary key, ran_at timestamptz not null default now())");
  await c.query("alter table public.loom_migrations enable row level security");
  const ran = new Set((await c.query("select name from public.loom_migrations")).rows.map((r) => r.name));
  for (const f of readdirSync("db").filter((f) => f.endsWith(".sql")).sort()) {
    if (ran.has(f)) continue;
    await c.query("begin");
    await c.query(readFileSync(`db/${f}`, "utf8"));
    await c.query("insert into public.loom_migrations (name) values ($1)", [f]);
    await c.query("commit");
    console.log("ran", f);
  }
  console.log("database is up to date");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
