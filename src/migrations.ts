import type { RinD1Database } from "@openrin/contracts";
import type { PluginMigration } from "@openrin/plugin-kernel/server";

const V1_INIT_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS now_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  emoji TEXT NOT NULL DEFAULT '',
  status_text TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  note_markdown TEXT NOT NULL DEFAULT '',
  sections_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS now_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  emoji TEXT NOT NULL DEFAULT '',
  status_text TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  note_markdown TEXT NOT NULL DEFAULT '',
  sections_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_now_snapshots_created_at ON now_snapshots (created_at DESC, id DESC)`,
  `CREATE TABLE IF NOT EXISTS uses_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_uses_items_category_sort ON uses_items (category, sort_order ASC, id ASC)`,
] as const;

const INIT_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS now_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  emoji TEXT NOT NULL DEFAULT '',
  status_text TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  note_markdown TEXT NOT NULL DEFAULT '',
  sections_json TEXT NOT NULL DEFAULT '[]',
  images_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS now_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  emoji TEXT NOT NULL DEFAULT '',
  status_text TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  note_markdown TEXT NOT NULL DEFAULT '',
  sections_json TEXT NOT NULL DEFAULT '[]',
  images_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_now_snapshots_created_at ON now_snapshots (created_at DESC, id DESC)`,
  `CREATE TABLE IF NOT EXISTS uses_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_uses_items_category_sort ON uses_items (category, sort_order ASC, id ASC)`,
] as const;

const IMAGE_COLUMN_SPECS = [
  {
    table: "now_profile",
    column: "images_json",
    sql: "ALTER TABLE now_profile ADD COLUMN images_json TEXT NOT NULL DEFAULT '[]'",
  },
  {
    table: "now_snapshots",
    column: "images_json",
    sql: "ALTER TABLE now_snapshots ADD COLUMN images_json TEXT NOT NULL DEFAULT '[]'",
  },
  {
    table: "uses_items",
    column: "image_url",
    sql: "ALTER TABLE uses_items ADD COLUMN image_url TEXT NOT NULL DEFAULT ''",
  },
] as const;

export const NOW_OWNED_TABLES = ["now_profile", "now_snapshots", "uses_items"] as const;

export const NOW_MIGRATIONS: readonly PluginMigration[] = [
  {
    name: "0001_init_now",
    ownedTables: NOW_OWNED_TABLES,
    sql: `${V1_INIT_STATEMENTS.join(";\n")};`,
  },
  {
    name: "0002_add_images",
    ownedTables: NOW_OWNED_TABLES,
    sql: `${IMAGE_COLUMN_SPECS.map((spec) => spec.sql).join(";\n")};`,
  },
];

const ensuredDbs = new WeakSet<object>();
const inFlightEnsures = new WeakMap<object, Promise<void>>();

async function ensureMissingColumns(db: RinD1Database): Promise<void> {
  const checked = new Map<string, Set<string>>();
  for (const spec of IMAGE_COLUMN_SPECS) {
    let cols = checked.get(spec.table);
    if (!cols) {
      const info = await db.prepare(`PRAGMA table_info(${spec.table})`).all<{ name: string }>();
      cols = new Set((info.results ?? []).map((row) => row.name));
      checked.set(spec.table, cols);
    }
    if (!cols.has(spec.column)) {
      await db.prepare(spec.sql).run();
      cols.add(spec.column);
    }
  }
}

async function runEnsure(db: RinD1Database): Promise<void> {
  if (typeof db.batch === "function") {
    await db.batch(INIT_STATEMENTS.map((sql) => db.prepare(sql)));
  } else {
    for (const sql of INIT_STATEMENTS) {
      await db.prepare(sql).run();
    }
  }
  await ensureMissingColumns(db);
  ensuredDbs.add(db);
}

export async function ensureNowTables(db: RinD1Database): Promise<void> {
  if (ensuredDbs.has(db)) return;
  const existing = inFlightEnsures.get(db);
  if (existing) return existing;
  const task = runEnsure(db).finally(() => {
    inFlightEnsures.delete(db);
  });
  inFlightEnsures.set(db, task);
  return task;
}

export function isMissingNowSchemaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /no such (?:table|column)/i.test(msg);
}

export async function withNowSchema<T>(db: RinD1Database, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isMissingNowSchemaError(err)) throw err;
    await ensureNowTables(db);
    return fn();
  }
}

export default NOW_MIGRATIONS;
