import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";

export const DEFAULT_DATABASE_PATH = "data/lists.sqlite";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS list_medications (
  list_id TEXT NOT NULL,
  rxcui TEXT NOT NULL,
  name TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (list_id, rxcui),
  FOREIGN KEY (list_id) REFERENCES lists (id) ON DELETE CASCADE
);
`;

export type SqliteDatabase = InstanceType<typeof Database>;

export function resolveDatabasePath(env: { DATABASE_PATH?: string | undefined } = process.env): string {
  const configured = env.DATABASE_PATH?.trim();
  return configured ? configured : DEFAULT_DATABASE_PATH;
}

export function openDatabase(filename: string): SqliteDatabase {
  if (filename !== ":memory:") {
    mkdirSync(dirname(filename), { recursive: true });
  }

  const database = new Database(filename);
  database.pragma("foreign_keys = ON");
  database.exec(SCHEMA);
  return database;
}
