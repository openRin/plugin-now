import type { RinD1Database } from "@openrin/contracts";
import {
  MAX_NOW_IMAGES,
  MAX_NOW_SECTIONS,
  MAX_NOW_SNAPSHOTS,
  MAX_SECTION_ITEMS,
  type NowProfileDTO,
  type NowSectionDTO,
  type NowSnapshotDTO,
} from "../lib/types.ts";

interface ProfileRow {
  id: number;
  emoji: string;
  status_text: string;
  location: string;
  note_markdown: string;
  sections_json: string;
  images_json: string;
  updated_at: string;
}

interface SnapshotRow {
  id: number;
  emoji: string;
  status_text: string;
  location: string;
  note_markdown: string;
  sections_json: string;
  images_json: string;
  created_at: string;
}

function parseImages(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((it): it is string => typeof it === "string")
      .map((it) => it.trim())
      .filter(Boolean)
      .slice(0, MAX_NOW_IMAGES);
  } catch {
    return [];
  }
}

function parseSections(raw: string): NowSectionDTO[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: NowSectionDTO[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const obj = entry as { title?: unknown; items?: unknown };
      const title = typeof obj.title === "string" ? obj.title.trim() : "";
      if (!title) continue;
      const items = Array.isArray(obj.items)
        ? obj.items
            .filter((it): it is string => typeof it === "string")
            .map((it) => it.trim())
            .filter(Boolean)
            .slice(0, MAX_SECTION_ITEMS)
        : [];
      out.push({ title, items });
      if (out.length >= MAX_NOW_SECTIONS) break;
    }
    return out;
  } catch {
    return [];
  }
}

function mapProfileRow(row: ProfileRow): NowProfileDTO {
  return {
    emoji: row.emoji ?? "",
    statusText: row.status_text ?? "",
    location: row.location ?? "",
    noteMarkdown: row.note_markdown ?? "",
    sections: parseSections(row.sections_json),
    images: parseImages(row.images_json ?? "[]"),
    updatedAt: row.updated_at,
  };
}

function mapSnapshotRow(row: SnapshotRow): NowSnapshotDTO {
  return {
    id: Number(row.id),
    emoji: row.emoji ?? "",
    statusText: row.status_text ?? "",
    location: row.location ?? "",
    noteMarkdown: row.note_markdown ?? "",
    sections: parseSections(row.sections_json),
    images: parseImages(row.images_json ?? "[]"),
    createdAt: row.created_at,
  };
}

export function hasNowProfileContent(profile: Omit<NowProfileDTO, "updatedAt">): boolean {
  return Boolean(
    profile.emoji.trim() ||
      profile.statusText.trim() ||
      profile.location.trim() ||
      profile.noteMarkdown.trim() ||
      profile.images.length > 0 ||
      profile.sections.some((sec) => sec.title.trim() && sec.items.length > 0),
  );
}

export async function getNowProfile(db: RinD1Database): Promise<NowProfileDTO | null> {
  const row = await db
    .prepare("SELECT * FROM now_profile WHERE id = 1 LIMIT 1")
    .first<ProfileRow>();
  return row ? mapProfileRow(row) : null;
}

export async function listNowSnapshots(
  db: RinD1Database,
  limit = MAX_NOW_SNAPSHOTS,
): Promise<NowSnapshotDTO[]> {
  const safeLimit = Math.min(MAX_NOW_SNAPSHOTS, Math.max(1, Math.floor(limit)));
  const res = await db
    .prepare("SELECT * FROM now_snapshots ORDER BY created_at DESC, id DESC LIMIT ?")
    .bind(safeLimit)
    .all<SnapshotRow>();
  return (res.results ?? []).map(mapSnapshotRow);
}

export async function updateNowProfile(
  db: RinD1Database,
  patch: {
    emoji?: string;
    statusText?: string;
    location?: string;
    noteMarkdown?: string;
    sections?: NowSectionDTO[];
    images?: string[];
  },
  nowIso = new Date().toISOString(),
): Promise<{ profile: NowProfileDTO; archivedSnapshot: boolean; changed: boolean }> {
  const existing = await getNowProfile(db);
  const next: Omit<NowProfileDTO, "updatedAt"> = {
    emoji: patch.emoji !== undefined ? patch.emoji.trim() : (existing?.emoji ?? ""),
    statusText:
      patch.statusText !== undefined ? patch.statusText.trim() : (existing?.statusText ?? ""),
    location: patch.location !== undefined ? patch.location.trim() : (existing?.location ?? ""),
    noteMarkdown:
      patch.noteMarkdown !== undefined ? patch.noteMarkdown : (existing?.noteMarkdown ?? ""),
    sections:
      patch.sections !== undefined
        ? patch.sections.slice(0, MAX_NOW_SECTIONS).map((sec) => ({
            title: sec.title.trim(),
            items: sec.items
              .map((item) => item.trim())
              .filter(Boolean)
              .slice(0, MAX_SECTION_ITEMS),
          }))
        : (existing?.sections ?? []),
    images:
      patch.images !== undefined
        ? patch.images
            .map((src) => src.trim())
            .filter(Boolean)
            .slice(0, MAX_NOW_IMAGES)
        : (existing?.images ?? []),
  };

  const nextSectionsJson = JSON.stringify(next.sections);
  const existingSectionsJson = existing ? JSON.stringify(existing.sections) : "[]";
  const nextImagesJson = JSON.stringify(next.images);
  const existingImagesJson = existing ? JSON.stringify(existing.images) : "[]";

  const fieldsChanged =
    existing !== null &&
    (existing.emoji !== next.emoji ||
      existing.statusText !== next.statusText ||
      existing.location !== next.location ||
      existing.noteMarkdown !== next.noteMarkdown ||
      existingSectionsJson !== nextSectionsJson ||
      existingImagesJson !== nextImagesJson);

  const changed = existing === null ? hasNowProfileContent(next) : fieldsChanged;
  const shouldArchive = existing !== null && fieldsChanged && hasNowProfileContent(existing);

  const stmts = [];
  if (shouldArchive) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO now_snapshots (
            emoji, status_text, location, note_markdown, sections_json, images_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          existing.emoji,
          existing.statusText,
          existing.location,
          existing.noteMarkdown,
          existingSectionsJson,
          existingImagesJson,
          existing.updatedAt || nowIso,
        ),
    );
  }

  stmts.push(
    db
      .prepare(
        `INSERT INTO now_profile (
          id, emoji, status_text, location, note_markdown, sections_json, images_json, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          emoji = excluded.emoji,
          status_text = excluded.status_text,
          location = excluded.location,
          note_markdown = excluded.note_markdown,
          sections_json = excluded.sections_json,
          images_json = excluded.images_json,
          updated_at = excluded.updated_at`,
      )
      .bind(
        next.emoji,
        next.statusText,
        next.location,
        next.noteMarkdown,
        nextSectionsJson,
        nextImagesJson,
        nowIso,
      ),
  );

  if (shouldArchive) {
    stmts.push(
      db
        .prepare(
          `DELETE FROM now_snapshots
           WHERE id NOT IN (
             SELECT id FROM now_snapshots ORDER BY created_at DESC, id DESC LIMIT ?
           )`,
        )
        .bind(MAX_NOW_SNAPSHOTS),
    );
  }

  await db.batch(stmts);
  return {
    profile: { ...next, updatedAt: nowIso },
    archivedSnapshot: shouldArchive,
    changed,
  };
}

export async function deleteNowSnapshot(db: RinD1Database, id: number): Promise<boolean> {
  const existing = await db
    .prepare("SELECT id FROM now_snapshots WHERE id = ? LIMIT 1")
    .bind(id)
    .first<{ id: number }>();
  if (!existing) return false;
  await db.prepare("DELETE FROM now_snapshots WHERE id = ?").bind(id).run();
  return true;
}
