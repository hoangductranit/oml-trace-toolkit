import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema";

export type Db = Database.Database;

/** Where the architecture map lives. Everything is local to the developer's machine. */
export function hubDir(): string {
  return process.env.TRACE_HUB_DIR ?? path.join(process.cwd(), ".oml-hub");
}

export function dbPath(): string {
  return process.env.TRACE_HUB_DB ?? path.join(hubDir(), "trace-hub.db");
}

let cached: Db | undefined;

export function openDb(file?: string): Db {
  const target = file ?? dbPath();
  if (!file && cached) return cached;

  if (target !== ":memory:") {
    fs.mkdirSync(path.dirname(target), { recursive: true });
  }
  const db = new Database(target);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.exec(SCHEMA_SQL);
  db.prepare(
    "INSERT INTO hub_meta(key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(String(SCHEMA_VERSION));

  if (!file) cached = db;
  return db;
}

/** Used by tests and by the CLI when it wants a throwaway map. */
export function openMemoryDb(): Db {
  return openDb(":memory:");
}

export function closeDb(): void {
  cached?.close();
  cached = undefined;
}

export function dbExists(): boolean {
  return fs.existsSync(dbPath());
}

export function setMeta(db: Db, key: string, value: string): void {
  db.prepare(
    "INSERT INTO hub_meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(key, value);
}

export function getMeta(db: Db, key: string): string | undefined {
  const row = db.prepare("SELECT value FROM hub_meta WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value;
}
