/* STANDALONE ADAPTER: Neon Postgres connection + one-time table creation.
   Works on Vercel (DATABASE_URL from process.env) and Cloudflare Pages
   (DATABASE_URL passed from context.env). Neon HTTP driver runs on both. */
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema.js";

export type ServerEnv = Record<string, string | undefined>;

function resolveUrl(databaseUrl?: string): string {
  const url = databaseUrl || (typeof process !== "undefined" ? process.env.DATABASE_URL : undefined);
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Add your Neon Postgres connection string " +
        "in your hosting Environment Variables (Vercel or Cloudflare Pages), then redeploy.",
    );
  }
  return url;
}

type Sql = ReturnType<typeof neon<false, false>>;
type Entry = { sql: Sql; db: ReturnType<typeof drizzle<typeof schema>> };
const cache = new Map<string, Entry>();

function entry(databaseUrl?: string) {
  const url = resolveUrl(databaseUrl);
  const existing = cache.get(url);
  if (existing) return existing;
  const sql = neon(url);
  const e: Entry = { sql, db: drizzle(sql, { schema }) };
  cache.set(url, e);
  return e;
}

export function getSql(databaseUrl?: string) { return entry(databaseUrl).sql; }
export function getDb(databaseUrl?: string) { return entry(databaseUrl).db; }
export type Db = ReturnType<typeof getDb>;

/** Back-compat lazy proxies (Vercel code paths that imported db/sql). */
export const sql = new Proxy(function () {} as never, {
  get: (_t, prop) => (getSql() as never)[prop],
  apply: (_t, thisArg, args) => Reflect.apply(getSql() as never, thisArg, args),
}) as Sql;
export const db = new Proxy({} as Db, {
  get: (_t, prop) => {
    const real = getDb() as unknown as Record<string | symbol, unknown>;
    const v = real[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(real) : v;
  },
});

const tablesReady = new Map<string, Promise<void>>();

export function ensureTables(databaseUrl?: string): Promise<void> {
  const url = resolveUrl(databaseUrl);
  let p = tablesReady.get(url);
  if (!p) {
    const sql = getSql(url);
    p = (async () => {
      await sql.query(`CREATE TABLE IF NOT EXISTS records (
           id SERIAL PRIMARY KEY, module TEXT NOT NULL, data TEXT NOT NULL,
           created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await sql.query(`CREATE TABLE IF NOT EXISTS settings (
           key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
      await sql.query(`CREATE INDEX IF NOT EXISTS records_module_idx ON records (module)`);
    })().catch((err) => { tablesReady.delete(url); throw err; });
    tablesReady.set(url, p);
  }
  return p;
}
