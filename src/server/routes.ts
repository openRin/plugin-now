import type { RinD1Database } from "@openrin/contracts";
import { Router, type RouterContext } from "@openrin/contracts/router";
import { translateServerError } from "@openrin/i18n/errors";
import type { ServerEnv } from "@openrin/server";
import { requirePermission } from "@openrin/server/auth";
import { skipD1Bookmark } from "@openrin/server/cache-scope";
import { AppError, resolveRequestLocaleFromContext, validateJson } from "@openrin/server/errors";
import { registerNowServerErrors } from "../i18n/errors.ts";
import {
  ADMIN_PAGE_SIZE,
  type CreateUsesItemInput,
  CreateUsesItemSchema,
  isUsesCategory,
  MAX_NOW_IMAGES,
  MAX_NOW_SNAPSHOTS,
  type UpdateNowProfileInput,
  UpdateNowProfileSchema,
  type UpdateUsesItemInput,
  UpdateUsesItemSchema,
} from "../lib/types.ts";
import { sanitizeHttpUrl, sanitizeImageUrl } from "../lib/url-guard.ts";
import {
  bumpNowCacheEpoch,
  ensureNowTables,
  isD1ReadOnlyOrQuotaError,
  readWithNowSchemaFallback,
} from "../migrations.ts";
import {
  createUsesItem,
  deleteNowSnapshot,
  deleteUsesItem,
  getNowProfile,
  listNowSnapshots,
  listUsesItems,
  updateNowProfile,
  updateUsesItemWithChange,
} from "./repository.ts";

function respondIfD1WriteQuotaError(c: RouterContext<ServerEnv>, err: unknown): Response {
  if (!isD1ReadOnlyOrQuotaError(err)) throw err;
  skipD1Bookmark(c);
  c.header("X-Rin-Degraded", "d1-write-quota");
  const locale = resolveRequestLocaleFromContext(c as never);
  return c.json(
    {
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: translateServerError(locale, "now.d1WriteQuota"),
        messageKey: "now.d1WriteQuota",
      },
    },
    503,
  );
}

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
    const payload = await readWithNowSchemaFallback(
      async () => {
        const [profile, snapshots] = await Promise.all([
          getNowProfile(db),
          listNowSnapshots(db, MAX_NOW_SNAPSHOTS),
        ]);
        return { profile, snapshots };
      },
      () => ({ profile: null, snapshots: [] }),
    );
    return c.json(payload);
  });

  app.put("/profile", validateJson(UpdateNowProfileSchema, "now.invalidPayload"), async (c) => {
    const db = c.get("rawDb") ?? getDb();
    const input = c.req.valid<UpdateNowProfileInput>("json");
    const patch: Parameters<typeof updateNowProfile>[1] = {};
    if (input.emoji !== undefined) patch.emoji = input.emoji;
    if (input.statusText !== undefined) patch.statusText = input.statusText;
    if (input.location !== undefined) patch.location = input.location;
    if (input.noteMarkdown !== undefined) patch.noteMarkdown = input.noteMarkdown;
    if (input.sections !== undefined) patch.sections = input.sections;
    if (input.images !== undefined) patch.images = normalizeImageUrls(input.images);
    try {
      await ensureNowTables(db);
      const result = await updateNowProfile(db, patch);
      if (result.changed) {
        await bumpNowCacheEpoch(db);
      }
      const snapshots = await listNowSnapshots(db, MAX_NOW_SNAPSHOTS);
      return c.json({
        profile: result.profile,
        archivedSnapshot: result.archivedSnapshot,
        snapshots,
      });
    } catch (err) {
      return respondIfD1WriteQuotaError(c, err);
    }
  });

  app.delete("/snapshots/:id", async (c) => {
    const db = c.get("rawDb") ?? getDb();
    const id = parsePositiveId(c.req.param("id"));
    try {
      await ensureNowTables(db);
      const deleted = await deleteNowSnapshot(db, id);
      if (!deleted) {
        throw new AppError("NOT_FOUND", 404, "now.snapshotNotFound");
      }
      await bumpNowCacheEpoch(db);
      return c.json({ ok: true });
    } catch (err) {
      return respondIfD1WriteQuotaError(c, err);
    }
  });

  app.get("/uses", async (c) => {
    const db = c.get("rawDb") ?? getDb();
    const rawPage = Number(c.req.query("page") ?? "1") || 1;
    const rawPageSize =
      Number(c.req.query("pageSize") ?? String(ADMIN_PAGE_SIZE)) || ADMIN_PAGE_SIZE;
    const page = Math.max(1, Math.floor(rawPage));
    const pageSize = Math.min(100, Math.max(1, Math.floor(rawPageSize)));
    const rawCat = c.req.query("category") ?? "";
    const category = rawCat && isUsesCategory(rawCat) ? rawCat : "";
    const query = c.req.query("q") ?? "";
    const result = await readWithNowSchemaFallback(
      () => listUsesItems(db, { page, pageSize, category, query }),
      () => ({ items: [], total: 0, page, pageSize }),
    );
    return c.json(result);
  });

  app.post("/uses", validateJson(CreateUsesItemSchema, "now.invalidPayload"), async (c) => {
    const db = c.get("rawDb") ?? getDb();
    const input = c.req.valid<CreateUsesItemInput>("json");
    const url = normalizeOptionalUrl(input.url);
    const imageUrl = normalizeOptionalImageUrl(input.imageUrl);
    try {
      await ensureNowTables(db);
      const created = await createUsesItem(db, {
        category: input.category,
        name: input.name,
        subtitle: input.subtitle,
        url,
        imageUrl,
        tags: input.tags,
        sortOrder: input.sortOrder,
      });
      await bumpNowCacheEpoch(db);
      return c.json({ item: created }, 201);
    } catch (err) {
      return respondIfD1WriteQuotaError(c, err);
    }
  });

  app.put("/uses/:id", validateJson(UpdateUsesItemSchema, "now.invalidPayload"), async (c) => {
    const db = c.get("rawDb") ?? getDb();
    const id = parsePositiveId(c.req.param("id"));
    const input = c.req.valid<UpdateUsesItemInput>("json");
    const patch: Parameters<typeof updateUsesItemWithChange>[2] = {};
    if (input.category !== undefined) patch.category = input.category;
    if (input.name !== undefined) patch.name = input.name;
    if (input.subtitle !== undefined) patch.subtitle = input.subtitle;
    if (input.url !== undefined) patch.url = normalizeOptionalUrl(input.url);
    if (input.imageUrl !== undefined) patch.imageUrl = normalizeOptionalImageUrl(input.imageUrl);
    if (input.tags !== undefined) patch.tags = input.tags;
    if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;

    try {
      await ensureNowTables(db);
      const result = await updateUsesItemWithChange(db, id, patch);
      if (!result) {
        throw new AppError("NOT_FOUND", 404, "now.itemNotFound");
      }
      if (result.changed) {
        await bumpNowCacheEpoch(db);
      }
      return c.json({ item: result.item });
    } catch (err) {
      return respondIfD1WriteQuotaError(c, err);
    }
  });

  app.delete("/uses/:id", async (c) => {
    const db = c.get("rawDb") ?? getDb();
    const id = parsePositiveId(c.req.param("id"));
    try {
      await ensureNowTables(db);
      const deleted = await deleteUsesItem(db, id);
      if (!deleted) {
        throw new AppError("NOT_FOUND", 404, "now.itemNotFound");
      }
      await bumpNowCacheEpoch(db);
      return c.json({ ok: true });
    } catch (err) {
      return respondIfD1WriteQuotaError(c, err);
    }
  });

  return app;
}
