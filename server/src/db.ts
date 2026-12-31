/* STANDALONE ADAPTER: Neon Postgres connection (DATABASE_URL env var
   on Vercel) + one-time table creation. The original action code in
   actions.ts talks to this through the same Drizzle query API it used
   on SQLite (select/insert/update/delete with eq/asc). */
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema.js";

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error(
    "DATABASE_URL is not set. Add your Neon Postgres connection string " +
      "in Vercel → Project → Settings → Environment Variables, then redeploy.",
  );
}

export const sql = neon(url);
export const db = drizzle(sql, { schema });
export type Db = typeof db;

let tablesReady: Promise<void> | null = null;

/** Creates the records/settings tables if they do not exist yet.
    Existing tables (and their data) are left untouched. */
export function ensureTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      await sql.query(
        `CREATE TABLE IF NOT EXISTS records (
           id SERIAL PRIMARY KEY,
           module TEXT NOT NULL,
           data TEXT NOT NULL,
           created_at TIMESTAMPTZ NOT NULL DEFAULT now()
         )`,
      );
      await sql.query(
        `CREATE TABLE IF NOT EXISTS settings (
           key TEXT PRIMARY KEY,
           value TEXT NOT NULL
         )`,
      );
      await sql.query(
        `CREATE INDEX IF NOT EXISTS records_module_idx ON records (module)`,
      );
    })().catch((err) => {
      tablesReady = null;
      throw err;
    });
  }
  return tablesReady;
}
