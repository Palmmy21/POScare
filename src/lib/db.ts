import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Database access.
 *  • Production / Vercel: Neon serverless driver over HTTP (DATABASE_URL).
 *  • Local without DATABASE_URL: embedded PGlite (real Postgres in WASM) persisted to ./.pglite,
 *    auto-migrated on first use — so `npm run dev` works with zero setup.
 *
 * Every write the app makes is a single call to a plpgsql function (create_order, void_order, …),
 * which Postgres runs atomically — no client-side transactions needed with the HTTP driver.
 */

type Row = Record<string, unknown>;
type QueryFn = (text: string, params?: unknown[]) => Promise<Row[]>;

const g = globalThis as unknown as { __poscareDb?: Promise<QueryFn> };

async function createNeon(url: string): Promise<QueryFn> {
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(url);
  return (text, params = []) => sql.query(text, params) as Promise<Row[]>;
}

async function createPglite(): Promise<QueryFn> {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = path.join(process.cwd(), ".pglite");
  const db = new PGlite(dir);
  await db.waitReady;
  await migrate((sql) => db.exec(sql).then(() => undefined), async (t, p) => (await db.query<Row>(t, p)).rows);
  await seedLocalDemo(async (t, p) => (await db.query<Row>(t, p)).rows);
  return async (text, params = []) => (await db.query<Row>(text, params)).rows;
}

/** Applies db/migrations/*.sql that haven't run yet (tracked in schema_migrations). */
export async function migrate(exec: (sql: string) => Promise<void>, query: QueryFn) {
  await exec("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await query("select name from schema_migrations")).map((r) => r.name as string));
  const dir = path.join(process.cwd(), "db", "migrations");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    await exec(`begin;\n${fs.readFileSync(path.join(dir, file), "utf8")}\ninsert into schema_migrations(name) values ('${file}');\ncommit;`);
    console.log(`[db] applied ${file}`);
  }
}

export const LOCAL_DEMO = { email: "demo@poscare.local", password: "demo1234" };

/** Local-only convenience: a ready-made owner account + demo store so the UI can be explored instantly. */
async function seedLocalDemo(q: QueryFn) {
  if ((await q("select 1 from users limit 1")).length) return;
  const crypto = await import("node:crypto");
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = `scrypt$${salt}$${crypto.scryptSync(LOCAL_DEMO.password, salt, 64).toString("hex")}`;
  const [u] = await q("insert into users (email, password_hash) values ($1, $2) returning id", [LOCAL_DEMO.email, hash]);
  const [s] = await q("select create_store($1, 'Chicken Care Café', 'chicken-care', '0812345678', 'CC') as id", [u.id]);
  await q("select seed_demo_data($1, $2)", [u.id, s.id]);
  console.log(`[db] local demo ready → ${LOCAL_DEMO.email} / ${LOCAL_DEMO.password}`);
}

function getDb() {
  if (!g.__poscareDb) {
    const url = process.env.DATABASE_URL;
    if (!url && (process.env.VERCEL || process.env.NODE_ENV === "production" && process.env.POSCARE_ALLOW_PGLITE !== "1")) {
      throw new Error("DATABASE_URL is not set — connect a Neon database (see README)");
    }
    g.__poscareDb = url ? createNeon(url) : createPglite();
    g.__poscareDb.catch(() => (g.__poscareDb = undefined));
  }
  return g.__poscareDb;
}

export const isLocalDb = () => !process.env.DATABASE_URL;

export async function query<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  const q = await getDb();
  return (await q(text, params)) as T[];
}

export async function one<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  return (await query<T>(text, params))[0] ?? null;
}

/** Call a SQL function with named args and return its scalar result. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const keys = Object.keys(args);
  const sig = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
  const vals = keys.map((k) => {
    const v = args[k];
    // arrays of plain values → Postgres array literal (uuid[] / text[]); objects and arrays of objects → jsonb
    if (Array.isArray(v) && v.every((x) => typeof x === "string" || typeof x === "number"))
      return `{${v.map((x) => `"${String(x).replace(/["\\]/g, "")}"`).join(",")}}`;
    return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
  });
  if (!/^[a-z_]+$/.test(fn)) throw new Error("bad function name");
  const row = await one<{ r: T }>(`select ${fn}(${sig}) as r`, vals);
  return row?.r as T;
}

/** Turn a Postgres RAISE into a { error } result for server actions. */
export function dbError(e: unknown): { error: string } {
  const msg = e instanceof Error ? e.message : String(e);
  return { error: msg };
}
