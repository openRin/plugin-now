import type { RinD1Database } from "@openrin/contracts";
import { Router } from "@openrin/contracts/router";
import type { ServerEnv } from "@openrin/server";
import { renderSafeNowMarkdown } from "../lib/markdown.ts";
import {
  isUsesCategory,
  MAX_PUBLIC_USES_PAGE_SIZE,
  PUBLIC_SNAPSHOT_LIMIT,
  PUBLIC_USES_PAGE_SIZE,
} from "../lib/types.ts";
import { readWithNowSchemaFallback } from "../migrations.ts";
import { getNowProfile, listNowSnapshots, listUsesItems } from "./repository.ts";

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : fallback;
}

export function createNowPublicRoutes(getDb: () => RinD1Database) {
  const app = new Router<ServerEnv>();

  app.get("/", async (c) => {
    const db = c.get("rawDb") ?? getDb();
    const payload = await readWithNowSchemaFallback(
      async () => {
        const [profile, snapshots] = await Promise.all([
          getNowProfile(db),
          listNowSnapshots(db, PUBLIC_SNAPSHOT_LIMIT),
        ]);
        const renderedNoteHtml = profile?.noteMarkdown
          ? await renderSafeNowMarkdown(profile.noteMarkdown)
          : "";
        return { profile, renderedNoteHtml, snapshots };
      },
      () => ({ profile: null, renderedNoteHtml: "", snapshots: [] }),
    );
    c.header("Cache-Control", "public, max-age=60, s-maxage=120");
    return c.json(payload);
  });

  app.get("/uses", async (c) => {
    const db = c.get("rawDb") ?? getDb();
    const page = parsePositiveInt(c.req.query("page"), 1);
    const requestedSize = parsePositiveInt(c.req.query("pageSize"), PUBLIC_USES_PAGE_SIZE);
    const pageSize = Math.min(MAX_PUBLIC_USES_PAGE_SIZE, requestedSize);
    const rawCat = c.req.query("category") ?? "";
    const category = rawCat && isUsesCategory(rawCat) ? rawCat : "";
    const result = await readWithNowSchemaFallback(
      () => listUsesItems(db, { page, pageSize, category }),
      () => ({ items: [], total: 0, page, pageSize }),
    );
    c.header("Cache-Control", "public, max-age=60, s-maxage=120");
    return c.json(result);
  });

  return app;
}
