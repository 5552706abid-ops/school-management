/* STANDALONE ADAPTER: same records/settings model as the original
   SQLite schema, expressed for Neon Postgres. Table and column names
   are identical (records: id/module/data/created_at, settings:
   key/value), so existing Neon data in those tables carries over. */
import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const records = pgTable("records", {
  id: serial("id").primaryKey(),
  module: text("module").notNull(),
  data: text("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

