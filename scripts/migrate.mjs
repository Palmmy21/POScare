// Apply db/migrations to Neon:  DATABASE_URL=... npm run db:migrate
import { Pool } from "@neondatabase/serverless";
import fs from "node:fs";
import path from "node:path";

const url = process.env.DATABASE_URL;
if (!url && process.argv.includes("--skip-if-no-db") && !process.env.VERCEL) {
  console.log("[migrate] no DATABASE_URL — skipping (local build uses PGlite)");
  process.exit(0);
}
if (!url) {
  console.error("DATABASE_URL is not set (put it in .env.local or the environment)");
  process.exit(1);
}
const pool = new Pool({ connectionString: url });
const client = await pool.connect();
try {
  await client.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await client.query("select name from schema_migrations")).rows.map((r) => r.name));
  const dir = path.join(process.cwd(), "db", "migrations");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    await client.query("begin");
    try {
      await client.query(fs.readFileSync(path.join(dir, file), "utf8"));
      await client.query("insert into schema_migrations(name) values ($1)", [file]);
      await client.query("commit");
      console.log("applied", file);
    } catch (e) {
      await client.query("rollback");
      throw e;
    }
  }
  console.log("migrations up to date");
} finally {
  client.release();
  await pool.end();
}
