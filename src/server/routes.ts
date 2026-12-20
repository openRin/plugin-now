import type { RinD1Database } from "@openrin/contracts";
import { Router } from "@openrin/contracts/router";
import type { ServerEnv } from "@openrin/server";
import { requirePermission } from "@openrin/server/auth";
import { setCacheScope } from "@openrin/server/cache-scope";
import { AppError, validateJson } from "@openrin/server/errors";
import { registerNowServerErrors } from "../i18n/errors.ts";
import {
  ADMIN_PAGE_SIZE,
  type CreateUsesItemInput,
  CreateUsesItemSchema,
  isUsesCategory,
  MAX_NOW_IMAGES,
  MAX_NOW_SNAPSHOTS,
  NOW_CACHE_SCOPE,
  type UpdateNowProfileInput,
  UpdateNowProfileSchema,
  type UpdateUsesItemInput,
  UpdateUsesItemSchema,
} from "../lib/types.ts";
import { sanitizeHttpUrl, sanitizeImageUrl } from "../lib/url-guard.ts";
import { ensureNowTables } from "../migrations.ts";
import {
  createUsesItem,
  deleteNowSnapshot,
  deleteUsesItem,
  getNowProfile,
  listNowSnapshots,
  listUsesItems,
  updateNowProfile,
  updateUsesItem,
} from "./repository.ts";

function parsePositiveId(raw: string | undefined): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError("BAD_REQUEST", 400, "now.invalidId");
  }
  return num;
}

function normalizeOptionalUrl(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  const safe = sanitizeHttpUrl(trimmed);
  if (!safe) {
    throw new AppError("BAD_REQUEST", 400, "now.invalidUrl");
  }
  return safe;
}

function normalizeOptionalImageUrl(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  const safe = sanitizeImageUrl(trimmed);
  if (!safe) {
    throw new AppError("BAD_REQUEST", 400, "now.invalidUrl");
  }
  return safe;
}

function normalizeImageUrls(raw: readonly string[]): string[] {
  const out: string[] = [];
  for (const entry of raw) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const safe = sanitizeImageUrl(trimmed);
    if (!safe) {
      throw new AppError("BAD_REQUEST", 400, "now.invalidUrl");
    }
    out.push(safe);
    if (out.length >= MAX_NOW_IMAGES) break;
  }
  return out;
}

export function createNowAdminRoutes(getDb: () => RinD1Database) {
  registerNowServerErrors();
  const app = new Router<ServerEnv>();
  app.use("*", requirePermission("site:manage"));

  app.get("/profile", async (c) => {
    const db = c.get("rawDb") ?? getDb();
    await ensureNowTables(db);
    const [profile, snapshots] = await Promise.all([
      getNowProfile(db),
      listNowSnapshots(db, MAX_NOW_SNAPSHOTS),
    ]);
    return c.json({ profile, snapshots });
  });

  app.put(
    "/profile",
    validateJson(UpdateNowProfileSchema, "now.invalidPayload"),
    async (c) => {
      const db = c.get("rawDb") ?? getDb();
      await ensureNowTables(db);
      const input = c.req.valid<UpdateNowProfileInput>("json");
      const patch: Parameters<typeof updateNowProfile>[1] = {};
      if (input.emoji !== undefined) patch.emoji = input.emoji;
      if (input.statusText !== undefined) patch.statusText = input.statusText;
      if (input.location !== undefined) patch.location = input.location;
      if (input.noteMarkdown !== undefined) patch.noteMarkdown = input.noteMarkdown;
      if (input.sections !== undefined) patch.sections = input.sections;
      if (input.images !== undefined) patch.images = normalizeImageUrls(input.images);
      const result = await updateNowProfile(db, patch);
      const snapshots = await listNowSnapshots(db, MAX_NOW_SNAPSHOTS);
      setCacheScope(c, NOW_CACHE_SCOPE);
      return c.json({
        profile: result.profile,
        archivedSnapshot: result.archivedSnapshot,
        snapshots,
      });
    },
  );

  app.delete("/snapshots/:id", async (c) => {
    const db = c.get("rawDb") ?? getDb();
    await ensureNowTables(db);
    const id = parsePositiveId(c.req.param("id"));
    const deleted = await deleteNowSnapshot(db, id);
    if (!deleted) {
      throw new AppError("NOT_FOUND", 404, "now.snapshotNotFound");
    }
    setCacheScope(c, NOW_CACHE_SCOPE);
    return c.json({ ok: true });
  });

  app.get("/uses", async (c) => {
    const db = c.get("rawDb") ?? getDb();
    await ensureNowTables(db);
    const page = Number(c.req.query("page") ?? "1") || 1;
    const pageSize = Number(c.req.query("pageSize") ?? String(ADMIN_PAGE_SIZE)) || ADMIN_PAGE_SIZE;
    const rawCat = c.req.query("category") ?? "";
    const category = rawCat && isUsesCategory(rawCat) ? rawCat : "";
    const query = c.req.query("q") ?? "";
    const result = await listUsesItems(db, { page, pageSize, category, query });
    return c.json(result);
  });

  app.post(
    "/uses",
    validateJson(CreateUsesItemSchema, "now.invalidPayload"),
    async (c) => {
      const db = c.get("rawDb") ?? getDb();
      await ensureNowTables(db);
      const input = c.req.valid<CreateUsesItemInput>("json");
      const url = normalizeOptionalUrl(input.url);
      const imageUrl = normalizeOptionalImageUrl(input.imageUrl);
      const created = await createUsesItem(db, {
        category: input.category,
        name: input.name,
        subtitle: input.subtitle,
        url,
        imageUrl,
        tags: input.tags,
        sortOrder: input.sortOrder,
      });
      setCacheScope(c, NOW_CACHE_SCOPE);
      return c.json({ item: created }, 201);
    },
  );

  app.put(
    "/uses/:id",
    validateJson(UpdateUsesItemSchema, "now.invalidPayload"),
    async (c) => {
      const db = c.get("rawDb") ?? getDb();
      await ensureNowTables(db);
      const id = parsePositiveId(c.req.param("id"));
      const input = c.req.valid<UpdateUsesItemInput>("json");
      const patch: Parameters<typeof updateUsesItem>[2] = {};
      if (input.category !== undefined) patch.category = input.category;
      if (input.name !== undefined) patch.name = input.name;
      if (input.subtitle !== undefined) patch.subtitle = input.subtitle;
      if (input.url !== undefined) patch.url = normalizeOptionalUrl(input.url);
      if (input.imageUrl !== undefined) patch.imageUrl = normalizeOptionalImageUrl(input.imageUrl);
      if (input.tags !== undefined) patch.tags = input.tags;
      if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;

      const updated = await updateUsesItem(db, id, patch);
      if (!updated) {
        throw new AppError("NOT_FOUND", 404, "now.itemNotFound");
      }
      setCacheScope(c, NOW_CACHE_SCOPE);
      return c.json({ item: updated });
    },
  );

  app.delete("/uses/:id", async (c) => {
    const db = c.get("rawDb") ?? getDb();
    await ensureNowTables(db);
    const id = parsePositiveId(c.req.param("id"));
    const deleted = await deleteUsesItem(db, id);
    if (!deleted) {
      throw new AppError("NOT_FOUND", 404, "now.itemNotFound");
    }
    setCacheScope(c, NOW_CACHE_SCOPE);
    return c.json({ ok: true });
  });

  return app;
}
