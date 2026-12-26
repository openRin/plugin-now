import type { RinD1Database } from "@openrin/contracts";
import {
  isUsesCategory,
  MAX_USES_TAGS,
  type PaginatedResult,
  type UsesCategory,
  type UsesItemDTO,
} from "../lib/types.ts";

interface UsesRow {
  id: number;
  category: string;
  name: string;
  subtitle: string;
  url: string;
  image_url: string;
  tags_json: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

function parseTags(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((it): it is string => typeof it === "string")
      .map((it) => it.trim())
      .filter(Boolean)
      .slice(0, MAX_USES_TAGS);
  } catch {
    return [];
  }
}

function mapUsesRow(row: UsesRow): UsesItemDTO {
  return {
    id: Number(row.id),
    category: isUsesCategory(row.category) ? row.category : "hardware",
    name: row.name,
    subtitle: row.subtitle ?? "",
    url: row.url ?? "",
    imageUrl: row.image_url ?? "",
    tags: parseTags(row.tags_json),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listUsesItems(
  db: RinD1Database,
  options: { page?: number; pageSize?: number; category?: UsesCategory | ""; query?: string } = {},
): Promise<PaginatedResult<UsesItemDTO>> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options.pageSize ?? 20)));
  const offset = (page - 1) * pageSize;

  const clauses: string[] = [];
  const args: Array<string | number> = [];

  if (options.category && isUsesCategory(options.category)) {
    clauses.push("category = ?");
    args.push(options.category);
  }
  const q = (options.query ?? "").trim();
  if (q) {
    const pattern = `%${q}%`;
    clauses.push("(name LIKE ? OR subtitle LIKE ? OR tags_json LIKE ?)");
    args.push(pattern, pattern, pattern);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const [countRes, listRes] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS total FROM uses_items ${where}`).bind(...args),
    db
      .prepare(
        `SELECT * FROM uses_items ${where}
         ORDER BY sort_order ASC, id ASC
         LIMIT ? OFFSET ?`,
      )
      .bind(...args, pageSize, offset),
  ]);

  const total = Number((countRes?.results?.[0] as { total?: number } | undefined)?.total ?? 0);
  const items = ((listRes?.results ?? []) as unknown as UsesRow[]).map(mapUsesRow);
  return { items, total, page, pageSize };
}

export async function listAllUsesItems(db: RinD1Database): Promise<UsesItemDTO[]> {
  const res = await db
    .prepare("SELECT * FROM uses_items ORDER BY sort_order ASC, id ASC LIMIT 500")
    .all<UsesRow>();
  return (res.results ?? []).map(mapUsesRow);
}

export async function getUsesItemById(db: RinD1Database, id: number): Promise<UsesItemDTO | null> {
  const row = await db
    .prepare("SELECT * FROM uses_items WHERE id = ? LIMIT 1")
    .bind(id)
    .first<UsesRow>();
  return row ? mapUsesRow(row) : null;
}

export async function createUsesItem(
  db: RinD1Database,
  input: {
    category: UsesCategory;
    name: string;
    subtitle?: string;
    url?: string;
    imageUrl?: string;
    tags?: string[];
    sortOrder?: number;
  },
  nowIso = new Date().toISOString(),
): Promise<UsesItemDTO> {
  const tags = (input.tags ?? [])
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, MAX_USES_TAGS);
  const row = await db
    .prepare(
      `INSERT INTO uses_items (
        category, name, subtitle, url, image_url, tags_json, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING *`,
    )
    .bind(
      input.category,
      input.name.trim(),
      (input.subtitle ?? "").trim(),
      (input.url ?? "").trim(),
      (input.imageUrl ?? "").trim(),
      JSON.stringify(tags),
      Math.trunc(input.sortOrder ?? 0),
      nowIso,
      nowIso,
    )
    .first<UsesRow>();
  if (!row) {
    throw new Error("Failed to create uses item");
  }
  return mapUsesRow(row);
}

export async function updateUsesItemWithChange(
  db: RinD1Database,
  id: number,
  input: {
    category?: UsesCategory;
    name?: string;
    subtitle?: string;
    url?: string;
    imageUrl?: string;
    tags?: string[];
    sortOrder?: number;
  },
  nowIso = new Date().toISOString(),
): Promise<{ item: UsesItemDTO; changed: boolean } | null> {
  const existing = await getUsesItemById(db, id);
  if (!existing) return null;

  const nextCategory = input.category ?? existing.category;
  const nextName = input.name !== undefined ? input.name.trim() : existing.name;
  const nextSubtitle = input.subtitle !== undefined ? input.subtitle.trim() : existing.subtitle;
  const nextUrl = input.url !== undefined ? input.url.trim() : existing.url;
  const nextImageUrl = input.imageUrl !== undefined ? input.imageUrl.trim() : existing.imageUrl;
  const nextTags =
    input.tags !== undefined
      ? input.tags
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, MAX_USES_TAGS)
      : existing.tags;
  const nextSortOrder =
    input.sortOrder !== undefined ? Math.trunc(input.sortOrder) : existing.sortOrder;

  const nextTagsJson = JSON.stringify(nextTags);
  const changed =
    existing.category !== nextCategory ||
    existing.name !== nextName ||
    existing.subtitle !== nextSubtitle ||
    existing.url !== nextUrl ||
    existing.imageUrl !== nextImageUrl ||
    JSON.stringify(existing.tags) !== nextTagsJson ||
    existing.sortOrder !== nextSortOrder;

  const row = await db
    .prepare(
      `UPDATE uses_items
       SET category = ?, name = ?, subtitle = ?, url = ?, image_url = ?, tags_json = ?, sort_order = ?, updated_at = ?
       WHERE id = ?
       RETURNING *`,
    )
    .bind(
      nextCategory,
      nextName,
      nextSubtitle,
      nextUrl,
      nextImageUrl,
      nextTagsJson,
      nextSortOrder,
      nowIso,
      id,
    )
    .first<UsesRow>();
  return row ? { item: mapUsesRow(row), changed } : null;
}

export async function updateUsesItem(
  db: RinD1Database,
  id: number,
  input: {
    category?: UsesCategory;
    name?: string;
    subtitle?: string;
    url?: string;
    imageUrl?: string;
    tags?: string[];
    sortOrder?: number;
  },
  nowIso = new Date().toISOString(),
): Promise<UsesItemDTO | null> {
  const result = await updateUsesItemWithChange(db, id, input, nowIso);
  return result ? result.item : null;
}

export async function deleteUsesItem(db: RinD1Database, id: number): Promise<boolean> {
  const existing = await getUsesItemById(db, id);
  if (!existing) return false;
  await db.prepare("DELETE FROM uses_items WHERE id = ?").bind(id).run();
  return true;
}
