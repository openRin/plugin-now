import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import type { RinD1Database, RinD1PreparedStatement } from "@openrin/contracts";
import { renderNode } from "@openrin/jsx";
import type { SsrPageDefinition } from "@openrin/plugin-kernel/ssr";
import manifest from "../../rin.plugin.json" with { type: "json" };
import { getNowNavLabel, getNowPublicCopy, getUsesPublicCopy } from "../i18n/public.ts";
import { renderSafeNowMarkdown } from "../lib/markdown.ts";
import { MAX_NOW_SNAPSHOTS, NOW_CACHE_SCOPE, NOW_PLUGIN_ID } from "../lib/types.ts";
import { sanitizeHttpUrl, sanitizeImageUrl } from "../lib/url-guard.ts";
import {
  bumpNowCacheEpoch,
  ensureNowTables,
  isD1ReadOnlyOrQuotaError,
  isMissingNowSchemaError,
  NOW_MIGRATIONS,
  withNowSchema,
} from "../migrations.ts";
import { NOW_MCP_TOOLS } from "../server/mcp-tools.ts";
import { createNowPublicRoutes } from "../server/public-routes.ts";
import {
  createUsesItem,
  deleteNowSnapshot,
  deleteUsesItem,
  getNowProfile,
  hasNowProfileContent,
  listNowSnapshots,
  listUsesItems,
  updateNowProfile,
  updateUsesItem,
} from "../server/repository.ts";
import { createNowAdminRoutes } from "../server/routes.ts";
import { nowServerPlugin } from "../server.ts";
import {
  type MirrorableSsrPageDefinition,
  nowSsrPlugin,
  resolveNowMirrorPaths,
  resolveUsesMirrorPaths,
} from "../ssr.tsx";

function wrapSqliteD1(
  raw: Database,
  options: {
    onSql?: (sql: string) => void;
    rejectDdlAndPragma?: boolean;
  } = {},
): RinD1Database {
  const isDdlOrPragmaOrWrite = (sql: string) =>
    /^\s*(CREATE|ALTER|DROP|PRAGMA|INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql);

  const makeStmt = (sql: string, params: unknown[] = []): RinD1PreparedStatement => {
    const guardExecution = () => {
      if (options.rejectDdlAndPragma && isDdlOrPragmaOrWrite(sql)) {
        throw new Error("D1_ERROR: daily row write limit exceeded");
      }
    };
    const stmt = {
      bind(...nextParams: unknown[]) {
        return makeStmt(sql, nextParams);
      },
      async first<T = Record<string, unknown>>() {
        guardExecution();
        const prepared = raw.query(sql);
        const row = prepared.get(...(params as never[])) as T | null | undefined;
        return row ?? null;
      },
      async all<T = Record<string, unknown>>() {
        guardExecution();
        const prepared = raw.query(sql);
        const results = prepared.all(...(params as never[])) as T[];
        return { results, success: true, meta: {} };
      },
      async run() {
        guardExecution();
        const prepared = raw.query(sql);
        const isReturning = /\bRETURNING\b/i.test(sql);
        if (isReturning) {
          const results = prepared.all(...(params as never[]));
          return { results, success: true, meta: { changes: results.length } };
        }
        const info = prepared.run(...(params as never[]));
        return { results: [], success: true, meta: { changes: info.changes } };
      },
    };
    return stmt as unknown as RinD1PreparedStatement;
  };

  return {
    prepare: (sql: string) => {
      options.onSql?.(sql);
      return makeStmt(sql);
    },
    async batch(statements: RinD1PreparedStatement[]) {
      const results = [];
      for (const s of statements) {
        results.push(await s.all());
      }
      return results;
    },
    async exec(sql: string) {
      if (options.rejectDdlAndPragma && isDdlOrPragmaOrWrite(sql)) {
        throw new Error("D1_ERROR: daily row write limit exceeded");
      }
      options.onSql?.(sql);
      raw.exec(sql);
      return { count: 1, duration: 0 };
    },
  } as unknown as RinD1Database;
}

function createSqliteD1(): { db: RinD1Database; raw: Database } {
  const raw = new Database(":memory:");
  return { db: wrapSqliteD1(raw), raw };
}

describe("URL guard & Markdown sanitization", () => {
  test("sanitizeHttpUrl allows http/https and rejects unsafe schemes or credentials", () => {
    expect(sanitizeHttpUrl("https://openrin.org/path")).toBe("https://openrin.org/path");
    expect(sanitizeHttpUrl("http://example.com")).toBe("http://example.com/");
    expect(sanitizeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeHttpUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeHttpUrl("file:///etc/passwd")).toBeNull();
    expect(sanitizeHttpUrl("https://user:pass@example.com")).toBeNull();
    expect(sanitizeHttpUrl("   ")).toBeNull();
  });

  test("sanitizeImageUrl allows http/https and safe site-relative paths", () => {
    expect(sanitizeImageUrl("https://cdn.example.com/photo.webp")).toBe(
      "https://cdn.example.com/photo.webp",
    );
    expect(sanitizeImageUrl("http://example.com/a.png")).toBe("http://example.com/a.png");
    expect(sanitizeImageUrl("/api/v1/media/abc.webp")).toBe("/api/v1/media/abc.webp");
    expect(sanitizeImageUrl("/blob/123")).toBe("/blob/123");
    expect(sanitizeImageUrl("//evil.com/x.png")).toBeNull();
    expect(sanitizeImageUrl("/bad\\path.png")).toBeNull();
    expect(sanitizeImageUrl("/path with space.png")).toBeNull();
    expect(sanitizeImageUrl("/bad\npath.png")).toBeNull();
    expect(sanitizeImageUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeImageUrl("data:image/png;base64,abc")).toBeNull();
    expect(sanitizeImageUrl("https://user:pass@example.com/a.png")).toBeNull();
    expect(sanitizeImageUrl("   ")).toBeNull();
    expect(sanitizeImageUrl(`/${"a".repeat(500)}`)).toBeNull();
  });

  test("renderSafeNowMarkdown renders markdown and strips scripts/event handlers", async () => {
    const html = await renderSafeNowMarkdown(
      'Hello **world**!\n\n<script>alert(1)</script>\n\n<img src="x" onerror="alert(2)">',
    );
    expect(html).toContain("<strong>world</strong>");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("alert(1)");
    expect(html).not.toContain("onerror");
  });
});

describe("D1 repository: profile, snapshots, and uses CRUD", () => {
  test("archives previous now_profile only when content changes and caps at MAX_NOW_SNAPSHOTS", async () => {
    const { db, raw } = createSqliteD1();
    expect(NOW_MIGRATIONS[0]!.ownedTables).toEqual(["now_profile", "now_snapshots", "uses_items"]);
    await ensureNowTables(db);

    expect(await getNowProfile(db)).toBeNull();

    // First save creates profile without snapshot
    const first = await updateNowProfile(
      db,
      {
        emoji: "☕",
        statusText: "Shipping v1",
        location: "Tokyo",
        noteMarkdown: "Initial note",
        sections: [{ title: "Working on", items: ["OpenRin"] }],
      },
      "2026-12-01T00:00:00.000Z",
    );
    expect(first.archivedSnapshot).toBe(false);
    expect(await listNowSnapshots(db)).toHaveLength(0);

    // Identical save does not archive a duplicate snapshot
    const same = await updateNowProfile(
      db,
      {
        emoji: "☕",
        statusText: "Shipping v1",
        location: "Tokyo",
        noteMarkdown: "Initial note",
        sections: [{ title: "Working on", items: ["OpenRin"] }],
      },
      "2026-12-01T01:00:00.000Z",
    );
    expect(same.archivedSnapshot).toBe(false);
    expect(await listNowSnapshots(db)).toHaveLength(0);

    // Changing content archives previous state
    const second = await updateNowProfile(
      db,
      { statusText: "Reading papers", emoji: "📚" },
      "2026-12-02T00:00:00.000Z",
    );
    expect(second.archivedSnapshot).toBe(true);
    const snapsAfterSecond = await listNowSnapshots(db);
    expect(snapsAfterSecond).toHaveLength(1);
    expect(snapsAfterSecond[0]!.statusText).toBe("Shipping v1");
    expect(snapsAfterSecond[0]!.emoji).toBe("☕");

    // Push past MAX_NOW_SNAPSHOTS and verify cap
    for (let i = 0; i < MAX_NOW_SNAPSHOTS + 5; i += 1) {
      await updateNowProfile(
        db,
        { statusText: `Status ${i}` },
        new Date(Date.UTC(2026, 11, 3, 0, i)).toISOString(),
      );
    }
    const capped = await listNowSnapshots(db, 100);
    expect(capped).toHaveLength(MAX_NOW_SNAPSHOTS);
    expect(await deleteNowSnapshot(db, capped[0]!.id)).toBe(true);
    expect(await deleteNowSnapshot(db, 999999)).toBe(false);
    raw.close();
  });

  test("uses_items CRUD, filtering, search, sorting, and pagination", async () => {
    const { db, raw } = createSqliteD1();
    await ensureNowTables(db);

    const a = await createUsesItem(db, {
      category: "hardware",
      name: "MacBook Pro",
      subtitle: "M4 Pro",
      url: "https://apple.com",
      tags: ["laptop", "daily"],
      sortOrder: 2,
    });
    const b = await createUsesItem(db, {
      category: "hardware",
      name: "HHKB Hybrid",
      subtitle: "Topre keyboard",
      sortOrder: 1,
    });
    await createUsesItem(db, {
      category: "dev-tools",
      name: "Bun",
      subtitle: "Fast JS runtime",
      url: "https://bun.sh",
      tags: ["runtime"],
      sortOrder: 0,
    });

    const hwList = await listUsesItems(db, { category: "hardware", page: 1, pageSize: 10 });
    expect(hwList.total).toBe(2);
    expect(hwList.items.map((it) => it.name)).toEqual(["HHKB Hybrid", "MacBook Pro"]);

    const searched = await listUsesItems(db, { query: "Topre" });
    expect(searched.total).toBe(1);
    expect(searched.items[0]!.id).toBe(b.id);

    const updated = await updateUsesItem(db, a.id, { subtitle: "M4 Max", sortOrder: 0 });
    expect(updated?.subtitle).toBe("M4 Max");
    expect(updated?.sortOrder).toBe(0);

    expect(await deleteUsesItem(db, b.id)).toBe(true);
    expect(await deleteUsesItem(db, b.id)).toBe(false);
    raw.close();
  });

  test("idempotent migration upgrades legacy schema without losing data", async () => {
    const { db, raw } = createSqliteD1();
    expect(NOW_MIGRATIONS.map((m) => m.name)).toEqual(["0001_init_now", "0002_add_images"]);
    expect(NOW_MIGRATIONS[1]!.ownedTables).toEqual(["now_profile", "now_snapshots", "uses_items"]);

    // Apply legacy v1 schema without image columns
    raw.exec(NOW_MIGRATIONS[0]!.sql);
    raw
      .query(
        `INSERT INTO now_profile (id, emoji, status_text, location, note_markdown, sections_json, updated_at)
         VALUES (1, '☕', 'Legacy status', 'Osaka', 'Old note', '[]', '2026-11-01T00:00:00.000Z')`,
      )
      .run();
    raw
      .query(
        `INSERT INTO now_snapshots (emoji, status_text, location, note_markdown, sections_json, created_at)
         VALUES ('🌙', 'Old snapshot', 'Kyoto', '', '[]', '2026-10-01T00:00:00.000Z')`,
      )
      .run();
    raw
      .query(
        `INSERT INTO uses_items (category, name, subtitle, url, tags_json, sort_order, created_at, updated_at)
         VALUES ('hardware', 'Legacy Keyboard', 'Tactile', 'https://example.com', '[]', 1, '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z')`,
      )
      .run();

    // Upgrading via ensureNowTables is idempotent and preserves all rows
    await ensureNowTables(db);
    await ensureNowTables(db);

    const profile = await getNowProfile(db);
    expect(profile?.statusText).toBe("Legacy status");
    expect(profile?.images).toEqual([]);

    const snaps = await listNowSnapshots(db);
    expect(snaps[0]?.statusText).toBe("Old snapshot");
    expect(snaps[0]?.images).toEqual([]);

    const uses = await listUsesItems(db);
    expect(uses.items[0]?.name).toBe("Legacy Keyboard");
    expect(uses.items[0]?.imageUrl).toBe("");

    // Sequential NOW_MIGRATIONS on a brand-new DB also succeed cleanly
    const fresh = createSqliteD1();
    fresh.raw.exec(NOW_MIGRATIONS[0]!.sql);
    fresh.raw.exec(NOW_MIGRATIONS[1]!.sql);
    const freshProfile = await updateNowProfile(fresh.db, {
      images: ["/api/v1/media/fresh.webp"],
    });
    expect(freshProfile.profile.images).toEqual(["/api/v1/media/fresh.webp"]);
    fresh.raw.close();
    raw.close();
  });

  test("images trigger snapshot archiving and persist on uses items", async () => {
    const { db, raw } = createSqliteD1();
    await ensureNowTables(db);

    expect(
      hasNowProfileContent({
        emoji: "",
        statusText: "",
        location: "",
        noteMarkdown: "",
        sections: [],
        images: ["/api/v1/media/only-photo.webp"],
      }),
    ).toBe(true);

    const first = await updateNowProfile(
      db,
      {
        statusText: "Weekend hike",
        images: ["/api/v1/media/p1.webp", "https://cdn.example.com/p2.jpg"],
      },
      "2026-12-10T00:00:00.000Z",
    );
    expect(first.archivedSnapshot).toBe(false);
    expect(first.profile.images).toEqual([
      "/api/v1/media/p1.webp",
      "https://cdn.example.com/p2.jpg",
    ]);

    // Changing only images archives previous state with its images
    const second = await updateNowProfile(
      db,
      { images: ["/api/v1/media/p3.webp"] },
      "2026-12-11T00:00:00.000Z",
    );
    expect(second.archivedSnapshot).toBe(true);
    const snaps = await listNowSnapshots(db);
    expect(snaps).toHaveLength(1);
    expect(snaps[0]!.images).toEqual(["/api/v1/media/p1.webp", "https://cdn.example.com/p2.jpg"]);

    const item = await createUsesItem(db, {
      category: "hardware",
      name: "Sony A7C II",
      imageUrl: "/api/v1/media/camera.webp",
    });
    expect(item.imageUrl).toBe("/api/v1/media/camera.webp");

    const updated = await updateUsesItem(db, item.id, {
      imageUrl: "https://cdn.example.com/camera-v2.webp",
    });
    expect(updated?.imageUrl).toBe("https://cdn.example.com/camera-v2.webp");
    raw.close();
  });
});

describe("SSR /now & /uses, public routes, MCP, and plugin contract", () => {
  test("SSR renders zero-JS /now and /uses with localized mirrorPaths and nav items", async () => {
    const { db, raw } = createSqliteD1();
    await ensureNowTables(db);

    await updateNowProfile(
      db,
      {
        emoji: "🚀",
        statusText: "Building plugin-now",
        location: "Shanghai",
        noteMarkdown: "Working on **zero-JS** pages <script>alert(1)</script>",
        sections: [
          { title: "Working on", items: ["OpenRin plugins"] },
          { title: "Reading", items: ["Designing Data-Intensive Applications"] },
        ],
      },
      "2026-12-01T00:00:00.000Z",
    );
    await updateNowProfile(db, { statusText: "Polishing docs" }, "2026-12-05T00:00:00.000Z");
    await createUsesItem(db, {
      category: "dev-tools",
      name: "Neovim",
      subtitle: "Modal editor",
      url: "https://neovim.io",
      tags: ["editor"],
    });
    await createUsesItem(db, {
      category: "desk",
      name: "Unsafe Link Item",
      url: "javascript:alert(1)",
    });

    const pages = new Map<string, MirrorableSsrPageDefinition<unknown>>();
    const navItems: Array<{ id: string; path: string }> = [];

    nowSsrPlugin.apply(
      {
        require: () => ({
          addPage: (def: SsrPageDefinition<unknown>) => {
            pages.set(def.id, def as MirrorableSsrPageDefinition<unknown>);
            return () => {};
          },
          addNavItem: (fn: (s: Record<string, unknown>) => { id: string; path: string }) => {
            navItems.push(fn({ locale: "zh-CN" }));
            return () => {};
          },
        }),
        onDispose: () => {},
      } as never,
      {},
    );

    expect(navItems.map((n) => n.path)).toEqual(["/now", "/uses"]);

    const nowPage = pages.get("now")!;
    const usesPage = pages.get("uses")!;
    expect(nowPage.pluginId).toBe(NOW_PLUGIN_ID);
    expect(usesPage.pluginId).toBe(NOW_PLUGIN_ID);
    expect(nowPage.match("/now")).toEqual({});
    expect(usesPage.match("/uses")).toEqual({});

    expect(
      await resolveNowMirrorPaths({ db, locales: ["zh-CN", "en"], defaultLocale: "zh-CN" }),
    ).toEqual(["/now", "/en/now"]);
    expect(
      await resolveUsesMirrorPaths({ db, locales: ["zh-CN", "en"], defaultLocale: "zh-CN" }),
    ).toEqual(["/uses", "/en/uses"]);

    const nowLoaded = await nowPage.load(
      {
        path: "/now",
        url: new URL("https://site.example/now"),
        db,
        site: {},
        preloadedSite: { locale: "zh-CN" },
      },
      {},
    );
    const nowHtml = renderNode(
      nowPage.render({
        data: nowLoaded!.data,
        theme: {},
        site: { locale: "zh-CN" },
        render: {},
        slots: {},
        renderIsland: () => {
          throw new Error("plugin-now must not render client islands");
        },
        url: new URL("https://site.example/now"),
      }) as never,
    );
    expect(nowHtml).toContain("Polishing docs");
    expect(nowHtml).toContain("Shanghai");
    expect(nowHtml).toContain("<strong>zero-JS</strong>");
    expect(nowHtml).not.toContain("<script");
    expect(nowHtml).toContain("<details");
    expect(nowHtml).toContain("Building plugin-now");

    const usesLoaded = await usesPage.load(
      {
        path: "/uses",
        url: new URL("https://site.example/uses"),
        db,
        site: {},
        preloadedSite: { locale: "en" },
      },
      {},
    );
    const usesHtml = renderNode(
      usesPage.render({
        data: usesLoaded!.data,
        theme: {},
        site: { locale: "en" },
        render: {},
        slots: {},
        renderIsland: () => {
          throw new Error("plugin-now must not render client islands");
        },
        url: new URL("https://site.example/uses"),
      }) as never,
    );
    expect(usesHtml).toContain("Neovim");
    expect(usesHtml).not.toContain("Hardware, software, desk setup, and tools I rely on");
    expect(usesHtml).toContain("https://neovim.io/");
    expect(usesHtml).not.toContain("javascript:alert(1)");
    expect(usesHtml).toContain("Dev Tools");

    // Verify single-photo /now layout
    await updateNowProfile(db, {
      emoji: "",
      statusText: "",
      location: "",
      noteMarkdown: "",
      sections: [],
      images: ["/api/v1/media/featured.webp"],
    });
    const singleLoaded = await nowPage.load(
      {
        path: "/now",
        url: new URL("https://site.example/now"),
        db,
        site: {},
        preloadedSite: { locale: "en" },
      },
      {},
    );
    const singleHtml = renderNode(
      nowPage.render({
        data: singleLoaded!.data,
        theme: {},
        site: { locale: "en" },
        render: {},
        slots: {},
        renderIsland: () => {
          throw new Error("plugin-now must not render client islands");
        },
        url: new URL("https://site.example/now"),
      }) as never,
    );
    expect(singleHtml).toContain("rin-now-photo-single");
    expect(singleHtml).not.toContain("rin-now-status");
    expect(singleHtml).not.toContain("What I am focused on right now");
    expect(singleHtml).toContain("/api/v1/media/featured.webp");
    expect(singleHtml).not.toContain("Nothing posted yet");

    // Verify 3-photo gallery grid and /uses thumbnail + unsafe image filtering
    await updateNowProfile(db, {
      images: [
        "/api/v1/media/1.webp",
        "https://cdn.example.com/2.webp",
        "/blob/3.png",
        "javascript:alert(1)",
      ],
    });
    const gridLoaded = await nowPage.load(
      {
        path: "/now",
        url: new URL("https://site.example/now"),
        db,
        site: {},
        preloadedSite: { locale: "en" },
      },
      {},
    );
    const gridHtml = renderNode(
      nowPage.render({
        data: gridLoaded!.data,
        theme: {},
        site: { locale: "en" },
        render: {},
        slots: {},
        renderIsland: () => {
          throw new Error("plugin-now must not render client islands");
        },
        url: new URL("https://site.example/now"),
      }) as never,
    );
    expect(gridHtml).toContain("rin-now-photos-grid");
    expect(gridHtml).toContain('data-count="3"');
    expect(gridHtml).not.toContain("javascript:alert(1)");

    await createUsesItem(db, {
      category: "hardware",
      name: "Studio Display",
      imageUrl: "/api/v1/media/display.webp",
    });
    await createUsesItem(db, {
      category: "desk",
      name: "Bad Image Item",
      imageUrl: "//evil.example/tracker.png",
    });
    const usesWithImgLoaded = await usesPage.load(
      {
        path: "/uses",
        url: new URL("https://site.example/uses"),
        db,
        site: {},
        preloadedSite: { locale: "en" },
      },
      {},
    );
    const usesWithImgHtml = renderNode(
      usesPage.render({
        data: usesWithImgLoaded!.data,
        theme: {},
        site: { locale: "en" },
        render: {},
        slots: {},
        renderIsland: () => {
          throw new Error("plugin-now must not render client islands");
        },
        url: new URL("https://site.example/uses"),
      }) as never,
    );
    expect(usesWithImgHtml).toContain("rin-uses-card-thumb");
    expect(usesWithImgHtml).toContain("/api/v1/media/display.webp");
    expect(usesWithImgHtml).not.toContain("//evil.example/tracker.png");
    raw.close();
  });

  test("admin routes validate image URLs and MCP tools forward image fields", async () => {
    const { db, raw } = createSqliteD1();
    await ensureNowTables(db);
    const adminApp = createNowAdminRoutes(() => db);

    const makeAuthReq = (path: string, method: string, body?: unknown) =>
      new Request(`https://site.example${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

    const capturedCalls: Array<{ path: string; method: string; body?: unknown }> = [];
    const mockCtx = {
      origin: "https://site.example",
      headers: new Headers(),
      user: { id: 1, role: "admin", permissions: ["site:manage"] },
      authMode: "session" as const,
      sessionId: "sess-1",
      db: db as never,
      rawDb: db as never,
      internalFetch: async (req: Request) => {
        const url = new URL(req.url);
        const body = req.method === "DELETE" ? undefined : await req.json();
        capturedCalls.push({ path: url.pathname, method: req.method, body });
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    };

    const updateNowTool = NOW_MCP_TOOLS.find((t) => t.name === "update_now_status")!;
    await updateNowTool.execute(
      { statusText: "With photos", images: ["/api/v1/media/a.webp", "https://example.com/b.jpg"] },
      mockCtx as never,
    );
    const upsertUsesTool = NOW_MCP_TOOLS.find((t) => t.name === "upsert_uses_item")!;
    await upsertUsesTool.execute(
      { category: "hardware", name: "Lens", imageUrl: "/api/v1/media/lens.webp" },
      mockCtx as never,
    );

    expect(capturedCalls).toEqual([
      {
        path: "/v1/admin/now/profile",
        method: "PUT",
        body: {
          statusText: "With photos",
          images: ["/api/v1/media/a.webp", "https://example.com/b.jpg"],
        },
      },
      {
        path: "/v1/admin/now/uses",
        method: "POST",
        body: {
          category: "hardware",
          name: "Lens",
          imageUrl: "/api/v1/media/lens.webp",
        },
      },
    ]);

    // Verify route-level validation with a real router wrapper injecting user
    const { Router } = await import("@openrin/contracts/router");
    const testRouter = new Router();
    testRouter.onError((err, c) => {
      const status = (err as { status?: number }).status ?? 500;
      return c.json({ error: err.message }, status as 400);
    });
    testRouter.use("*", async (c, next) => {
      c.set("user" as never, { id: 1, role: "admin", permissions: ["site:manage"] } as never);
      await next();
    });
    testRouter.route("/api/v1/admin/now", adminApp as never);

    const badProfile = await testRouter.fetch(
      makeAuthReq("/api/v1/admin/now/profile", "PUT", { images: ["javascript:alert(1)"] }),
    );
    expect(badProfile.status).toBe(400);

    const okProfile = await testRouter.fetch(
      makeAuthReq("/api/v1/admin/now/profile", "PUT", {
        statusText: "Valid",
        images: ["/api/v1/media/ok.webp", "https://cdn.example.com/ok.jpg"],
      }),
    );
    expect(okProfile.status).toBe(200);
    const okProfileJson = (await okProfile.json()) as { profile: { images: string[] } };
    expect(okProfileJson.profile.images).toEqual([
      "/api/v1/media/ok.webp",
      "https://cdn.example.com/ok.jpg",
    ]);

    const badUses = await testRouter.fetch(
      makeAuthReq("/api/v1/admin/now/uses", "POST", {
        category: "hardware",
        name: "Bad",
        imageUrl: "//evil.com/x.png",
      }),
    );
    expect(badUses.status).toBe(400);

    const okUses = await testRouter.fetch(
      makeAuthReq("/api/v1/admin/now/uses", "POST", {
        category: "hardware",
        name: "Good",
        imageUrl: "/api/v1/media/good.webp",
      }),
    );
    expect(okUses.status).toBe(201);
    const okUsesJson = (await okUses.json()) as { item: { id: number; imageUrl: string } };
    expect(okUsesJson.item.imageUrl).toBe("/api/v1/media/good.webp");

    const badPutUses = await testRouter.fetch(
      makeAuthReq(`/api/v1/admin/now/uses/${okUsesJson.item.id}`, "PUT", {
        imageUrl: "data:image/png;base64,abc",
      }),
    );
    expect(badPutUses.status).toBe(400);
    raw.close();
  });

  test("public API and MCP tools work end-to-end", async () => {
    const { db, raw } = createSqliteD1();
    await ensureNowTables(db);
    await updateNowProfile(db, {
      emoji: "🌱",
      statusText: "Growing",
      noteMarkdown: "Hello **MCP**",
    });
    await createUsesItem(db, { category: "software", name: "Raycast", tags: ["launcher"] });

    const app = createNowPublicRoutes(() => db);
    const nowRes = await app.fetch(new Request("https://site.example/"));
    expect(nowRes.status).toBe(200);
    expect(nowRes.headers.get("Cache-Control")).toBe("public, max-age=60, s-maxage=120");
    const nowJson = (await nowRes.json()) as {
      profile: { statusText: string };
      renderedNoteHtml: string;
    };
    expect(nowJson.profile.statusText).toBe("Growing");
    expect(nowJson.renderedNoteHtml).toContain("<strong>MCP</strong>");

    const usesRes = await app.fetch(new Request("https://site.example/uses?category=software"));
    expect(usesRes.status).toBe(200);
    const usesJson = (await usesRes.json()) as { total: number; items: Array<{ name: string }> };
    expect(usesJson.total).toBe(1);
    expect(usesJson.items[0]!.name).toBe("Raycast");

    // Verify all 5 MCP tools are registered
    const registeredTools: string[] = [];
    const mountedRoutes: string[] = [];
    nowServerPlugin.apply(
      {
        require: (name: string) => {
          if (name === "db") return { raw: db };
          if (name === "router") {
            return {
              route: (prefix: string) => {
                mountedRoutes.push(prefix);
                return () => {};
              },
            };
          }
          throw new Error(`Unexpected service ${name}`);
        },
        service: (name: string) => {
          if (name === "mcp") {
            return {
              registerTool: (def: { name: string }) => {
                registeredTools.push(def.name);
                return () => {};
              },
            };
          }
          return undefined;
        },
        onDispose: () => {},
      } as never,
      {},
    );

    expect(registeredTools).toEqual([
      "get_now_page",
      "update_now_status",
      "list_uses_items",
      "upsert_uses_item",
      "delete_uses_item",
    ]);
    expect(mountedRoutes).toContain("/v1/admin/now");
    expect(mountedRoutes).toContain("/v1/now");

    const getNowTool = NOW_MCP_TOOLS.find((t) => t.name === "get_now_page")!;
    const mcpNowRes = await getNowTool.execute(
      {},
      {
        origin: "https://site.example",
        headers: new Headers(),
        user: null,
        authMode: null,
        sessionId: null,
        db: db as never,
        rawDb: db as never,
        internalFetch: async () => new Response(),
      },
    );
    expect((mcpNowRes.data as { profile: { statusText: string } }).profile.statusText).toBe(
      "Growing",
    );

    const listUsesTool = NOW_MCP_TOOLS.find((t) => t.name === "list_uses_items")!;
    const mcpUsesRes = await listUsesTool.execute(
      { category: "software" },
      {
        origin: "https://site.example",
        headers: new Headers(),
        user: null,
        authMode: null,
        sessionId: null,
        db: db as never,
        rawDb: db as never,
        internalFetch: async () => new Response(),
      },
    );
    expect((mcpUsesRes.data as { total: number }).total).toBe(1);
    raw.close();
  });

  test("manifest, docs H1, and style guardrails hold", async () => {
    expect(manifest.manifestVersion).toBe(2);
    expect(manifest.id).toBe("now");
    expect(manifest.affectsPublicSite).toBe(true);
    expect("islands" in manifest).toBe(false);
    expect(manifest.serverCapabilities.routes).toEqual(["/v1/admin/now", "/v1/now"]);
    expect(manifest.serverCapabilities.publicReadRoutes).toEqual(["/v1/now"]);
    expect(manifest.serverCapabilities.services).toEqual(["db", "router", "mcp"]);

    expect(NOW_CACHE_SCOPE).toBe("plugin:now");

    const routesSrc = await Bun.file(new URL("../server/routes.ts", import.meta.url)).text();
    expect(routesSrc).toContain("@openrin/server/d1-session");
    expect(routesSrc).not.toContain("@openrin/server/cache-scope");

    const styles = await Bun.file(new URL("../styles.less", import.meta.url)).text();
    expect(styles).not.toMatch(/border-left|border-inline-start/i);
    expect(styles).not.toContain('@import "@openrin/ui/styles/');
    expect(styles).toContain("&:focus-visible");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");

    for (const vueName of [
      "NowPage.vue",
      "NowStatusTab.vue",
      "NowPhotosField.vue",
      "UsesListTab.vue",
      "UsesItemDialog.vue",
    ]) {
      const src = await Bun.file(new URL(`../admin/${vueName}`, import.meta.url)).text();
      expect(src).not.toMatch(/border-left|border-inline-start/i);
      expect(src).not.toContain('@import "@openrin/ui/styles/');
      expect(src).not.toContain('tone="info"');
    }

    const zhDoc = await Bun.file(new URL("../../docs/zh_CN/index.md", import.meta.url)).text();
    const enDoc = await Bun.file(new URL("../../docs/en_US/index.md", import.meta.url)).text();
    expect(zhDoc.startsWith("# 近况与装备清单\n")).toBe(true);
    expect(enDoc.startsWith("# Now & Uses Pages\n")).toBe(true);
    for (const doc of [zhDoc, enDoc]) {
      expect(doc).not.toMatch(/\b1\.0\.1-(?:alpha\d*|dev\.[0-9a-zA-Z.]+)/);
      expect(doc).not.toMatch(/\bpeace\b/i);
    }
  });

  test("cold-isolate read paths execute 0 CREATE/PRAGMA queries when schema exists", async () => {
    const { db, raw } = createSqliteD1();
    await ensureNowTables(db);
    await updateNowProfile(
      db,
      {
        emoji: "☕",
        statusText: "Warm schema",
        location: "Tokyo",
        noteMarkdown: "Zero DDL on read paths",
      },
      "2026-12-20T00:00:00.000Z",
    );
    await updateNowProfile(db, { statusText: "Latest status" }, "2026-12-21T00:00:00.000Z");
    await createUsesItem(db, {
      category: "hardware",
      name: "HHKB",
      subtitle: "Keyboard",
    });

    // Simulate a brand-new cold isolate wrapper not present in ensuredDbs
    const ddlOrPragmaSqls: string[] = [];
    const coldReadOnlyDb = wrapSqliteD1(raw, {
      onSql: (sql) => {
        if (/^\s*(CREATE|ALTER|DROP|PRAGMA|INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql)) {
          ddlOrPragmaSqls.push(sql);
        }
      },
      rejectDdlAndPragma: true,
    });

    // 1. Public routes: GET / and GET /uses
    const publicApp = createNowPublicRoutes(() => coldReadOnlyDb);
    const pubNowRes = await publicApp.fetch(new Request("https://site.example/"));
    expect(pubNowRes.status).toBe(200);
    const pubNowJson = (await pubNowRes.json()) as {
      profile: { statusText: string } | null;
      snapshots: unknown[];
    };
    expect(pubNowJson.profile?.statusText).toBe("Latest status");
    expect(pubNowJson.snapshots).toHaveLength(1);

    const pubUsesRes = await publicApp.fetch(new Request("https://site.example/uses"));
    expect(pubUsesRes.status).toBe(200);
    const pubUsesJson = (await pubUsesRes.json()) as {
      total: number;
      items: Array<{ name: string }>;
    };
    expect(pubUsesJson.total).toBe(1);
    expect(pubUsesJson.items[0]?.name).toBe("HHKB");

    // 2. Admin routes: GET /profile and GET /uses
    const { Router } = await import("@openrin/contracts/router");
    const adminApp = createNowAdminRoutes(() => coldReadOnlyDb);
    const adminRouter = new Router();
    adminRouter.use("*", async (c, next) => {
      c.set("user" as never, { id: 1, role: "admin", permissions: ["site:manage"] } as never);
      await next();
    });
    adminRouter.route("/api/v1/admin/now", adminApp as never);

    const adminProfileRes = await adminRouter.fetch(
      new Request("https://site.example/api/v1/admin/now/profile"),
    );
    expect(adminProfileRes.status).toBe(200);
    const adminProfileJson = (await adminProfileRes.json()) as {
      profile: { statusText: string } | null;
      snapshots: unknown[];
    };
    expect(adminProfileJson.profile?.statusText).toBe("Latest status");

    const adminUsesRes = await adminRouter.fetch(
      new Request("https://site.example/api/v1/admin/now/uses"),
    );
    expect(adminUsesRes.status).toBe(200);
    const adminUsesJson = (await adminUsesRes.json()) as { total: number };
    expect(adminUsesJson.total).toBe(1);

    // 3. SSR loaders: /now and /uses
    const pages = new Map<string, MirrorableSsrPageDefinition<unknown>>();
    nowSsrPlugin.apply(
      {
        require: () => ({
          addPage: (def: SsrPageDefinition<unknown>) => {
            pages.set(def.id, def as MirrorableSsrPageDefinition<unknown>);
            return () => {};
          },
          addNavItem: () => () => {},
        }),
        onDispose: () => {},
      } as never,
      {},
    );
    const nowLoaded = await pages.get("now")!.load(
      {
        path: "/now",
        url: new URL("https://site.example/now"),
        db: coldReadOnlyDb,
        site: {},
        preloadedSite: { locale: "en" },
      },
      {},
    );
    expect(
      (nowLoaded!.data as { profile: { statusText: string } | null }).profile?.statusText,
    ).toBe("Latest status");

    const usesLoaded = await pages.get("uses")!.load(
      {
        path: "/uses",
        url: new URL("https://site.example/uses"),
        db: coldReadOnlyDb,
        site: {},
        preloadedSite: { locale: "en" },
      },
      {},
    );
    expect((usesLoaded!.data as { items: Array<{ name: string }> }).items[0]?.name).toBe("HHKB");

    // 4. MCP read tools: get_now_page and list_uses_items
    const mcpCtx = {
      origin: "https://site.example",
      headers: new Headers(),
      user: null,
      authMode: null,
      sessionId: null,
      db: coldReadOnlyDb as never,
      rawDb: coldReadOnlyDb as never,
      internalFetch: async () => new Response(),
    };
    const getNowTool = NOW_MCP_TOOLS.find((t) => t.name === "get_now_page")!;
    const mcpNowRes = await getNowTool.execute({}, mcpCtx as never);
    expect((mcpNowRes.data as { profile: { statusText: string } }).profile.statusText).toBe(
      "Latest status",
    );

    const listUsesTool = NOW_MCP_TOOLS.find((t) => t.name === "list_uses_items")!;
    const mcpUsesRes = await listUsesTool.execute({}, mcpCtx as never);
    expect((mcpUsesRes.data as { total: number }).total).toBe(1);

    expect(ddlOrPragmaSqls).toEqual([]);
    raw.close();
  });

  test("error helpers walk err.cause chains up to depth 5 and handle cycles", () => {
    const wrap = (err: unknown, depth: number): Error => {
      let cur = new Error("outer", { cause: err });
      for (let i = 1; i < depth; i += 1) {
        cur = new Error(`layer-${i}`, { cause: cur });
      }
      return cur;
    };

    expect(isMissingNowSchemaError(new Error("no such table: now_profile"))).toBe(true);
    expect(isMissingNowSchemaError(wrap(new Error("no such column: images_json"), 5))).toBe(true);
    expect(isMissingNowSchemaError(wrap(new Error("no such table: now_profile"), 6))).toBe(false);
    expect(isMissingNowSchemaError(new Error("syntax error"))).toBe(false);

    expect(isD1ReadOnlyOrQuotaError(new Error("D1_ERROR: daily row write limit exceeded"))).toBe(
      true,
    );
    expect(isD1ReadOnlyOrQuotaError(wrap(new Error("SQLITE_READONLY"), 5))).toBe(true);
    expect(
      isD1ReadOnlyOrQuotaError(wrap(new Error("attempt to write a readonly database"), 6)),
    ).toBe(false);
    expect(isD1ReadOnlyOrQuotaError(new Error("constraint failed"))).toBe(false);

    // Circular cause chain must terminate safely
    const cyclicA: { message: string; cause?: unknown } = { message: "loop-a" };
    const cyclicB: { message: string; cause?: unknown } = { message: "loop-b", cause: cyclicA };
    cyclicA.cause = cyclicB;
    expect(isMissingNowSchemaError(cyclicA)).toBe(false);
    expect(isD1ReadOnlyOrQuotaError(cyclicA)).toBe(false);
  });

  test("cold read-only D1 without schema returns empty DTOs with 0 DDL/PRAGMA on GET, SSR, and MCP paths", async () => {
    const raw = new Database(":memory:");
    const ddlOrPragmaSqls: string[] = [];
    const coldEmptyReadOnlyDb = wrapSqliteD1(raw, {
      onSql: (sql) => {
        if (/^\s*(CREATE|ALTER|DROP|PRAGMA|INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql)) {
          ddlOrPragmaSqls.push(sql);
        }
      },
      rejectDdlAndPragma: true,
    });

    // Public GET routes
    const publicApp = createNowPublicRoutes(() => coldEmptyReadOnlyDb);
    const pubNowRes = await publicApp.fetch(new Request("https://site.example/"));
    expect(pubNowRes.status).toBe(200);
    expect(await pubNowRes.json()).toEqual({ profile: null, renderedNoteHtml: "", snapshots: [] });

    const pubUsesRes = await publicApp.fetch(
      new Request("https://site.example/uses?page=2&pageSize=10"),
    );
    expect(pubUsesRes.status).toBe(200);
    expect(await pubUsesRes.json()).toEqual({ items: [], total: 0, page: 2, pageSize: 10 });

    // Admin GET routes
    const { Router } = await import("@openrin/contracts/router");
    const adminApp = createNowAdminRoutes(() => coldEmptyReadOnlyDb);
    const adminRouter = new Router();
    adminRouter.use("*", async (c, next) => {
      c.set("user" as never, { id: 1, role: "admin", permissions: ["site:manage"] } as never);
      await next();
    });
    adminRouter.route("/api/v1/admin/now", adminApp as never);

    const adminProfileRes = await adminRouter.fetch(
      new Request("https://site.example/api/v1/admin/now/profile"),
    );
    expect(adminProfileRes.status).toBe(200);
    expect(await adminProfileRes.json()).toEqual({ profile: null, snapshots: [] });

    const adminUsesRes = await adminRouter.fetch(
      new Request("https://site.example/api/v1/admin/now/uses?page=3&pageSize=15"),
    );
    expect(adminUsesRes.status).toBe(200);
    expect(await adminUsesRes.json()).toEqual({ items: [], total: 0, page: 3, pageSize: 15 });

    // SSR loaders
    const pages = new Map<string, MirrorableSsrPageDefinition<unknown>>();
    nowSsrPlugin.apply(
      {
        require: () => ({
          addPage: (def: SsrPageDefinition<unknown>) => {
            pages.set(def.id, def as MirrorableSsrPageDefinition<unknown>);
            return () => {};
          },
          addNavItem: () => () => {},
        }),
        onDispose: () => {},
      } as never,
      {},
    );
    const nowLoaded = await pages.get("now")!.load(
      {
        path: "/now",
        url: new URL("https://site.example/now"),
        db: coldEmptyReadOnlyDb,
        site: {},
        preloadedSite: { locale: "en" },
      },
      {},
    );
    expect(nowLoaded?.data).toEqual({ profile: null, renderedNoteHtml: "", snapshots: [] });

    const usesLoaded = await pages.get("uses")!.load(
      {
        path: "/uses",
        url: new URL("https://site.example/uses"),
        db: coldEmptyReadOnlyDb,
        site: {},
        preloadedSite: { locale: "en" },
      },
      {},
    );
    expect(usesLoaded?.data).toEqual({ items: [] });

    // MCP read-only tools must also return empty DTOs without DDL/PRAGMA
    const mcpCtx = {
      origin: "https://site.example",
      headers: new Headers(),
      user: null,
      authMode: null,
      sessionId: null,
      db: coldEmptyReadOnlyDb as never,
      rawDb: coldEmptyReadOnlyDb as never,
      internalFetch: async () => new Response(),
    };
    const getNowTool = NOW_MCP_TOOLS.find((t) => t.name === "get_now_page")!;
    const mcpNowRes = await getNowTool.execute({}, mcpCtx as never);
    expect(mcpNowRes.data).toEqual({ profile: null, renderedNoteHtml: "", snapshots: [] });

    const listUsesTool = NOW_MCP_TOOLS.find((t) => t.name === "list_uses_items")!;
    const mcpUsesRes = await listUsesTool.execute({ page: 2, pageSize: 10 }, mcpCtx as never);
    expect(mcpUsesRes.data).toEqual({ items: [], total: 0, page: 2, pageSize: 10 });

    expect(ddlOrPragmaSqls).toEqual([]);
    raw.close();
  });

  test("public i18n helpers normalize locale tags including script/region edge cases", () => {
    expect(getNowPublicCopy("zh-hant").title).toBe("近況");
    expect(getNowPublicCopy("zh-Hant-TW").title).toBe("近況");
    expect(getNowPublicCopy("zh-tw").title).toBe("近況");
    expect(getNowPublicCopy("zh-hk").title).toBe("近況");
    expect(getNowPublicCopy("zh-hans").title).toBe("近况");
    expect(getNowPublicCopy("zh-Hans-CN").title).toBe("近况");
    expect(getNowPublicCopy("zh-cn").title).toBe("近况");
    expect(getNowPublicCopy("ja-JP").subtitle).toBe("今、取り組んでいること");
    expect(getNowPublicCopy("ja").subtitle).toBe("今、取り組んでいること");
    expect(getNowPublicCopy("en-US").title).toBe("Now");
    expect(getNowPublicCopy("  EN  ").title).toBe("Now");
    expect(getNowPublicCopy("fr").title).toBe("近况");

    expect(getUsesPublicCopy("zh-hant").catHardware).toBe("硬體設備");
    expect(getUsesPublicCopy("zh-hans").catHardware).toBe("硬件设备");
    expect(getUsesPublicCopy("ja-JP").catHardware).toBe("ハードウェア");
    expect(getUsesPublicCopy("en-US").catHardware).toBe("Hardware");
    expect(getUsesPublicCopy("de").catHardware).toBe("硬件设备");

    expect(getNowNavLabel("zh-hant", "uses")).toBe("裝備");
    expect(getNowNavLabel("zh-hans", "uses")).toBe("装备");
    expect(getNowNavLabel("ja-JP", "now")).toBe("Now");
    expect(getNowNavLabel("en-GB", "uses")).toBe("Uses");
  });

  test("withNowSchema auto-initializes missing tables while read paths and MCP tools rethrow non-schema errors", async () => {
    // Non-schema errors are rethrown without running DDL
    const nonSchemaDb = createSqliteD1();
    const observedSqls: string[] = [];
    const trackedDb = wrapSqliteD1(nonSchemaDb.raw, {
      onSql: (sql) => observedSqls.push(sql),
    });
    await expect(
      withNowSchema(trackedDb, async () => {
        throw new Error("D1_ERROR: daily row write limit exceeded");
      }),
    ).rejects.toThrow("daily row write limit exceeded");
    expect(observedSqls).toEqual([]);
    nonSchemaDb.raw.close();

    // Non-schema errors are rethrown on GET / SSR read paths without falling back
    const failingReadDb = {
      prepare: () => ({
        bind() {
          return this;
        },
        first: async () => {
          throw new Error("D1_ERROR: network timeout");
        },
        all: async () => {
          throw new Error("D1_ERROR: network timeout");
        },
        run: async () => {
          throw new Error("D1_ERROR: network timeout");
        },
      }),
      batch: async () => {
        throw new Error("D1_ERROR: network timeout");
      },
    } as unknown as RinD1Database;
    let capturedErr: unknown;
    const failingPublicApp = createNowPublicRoutes(() => failingReadDb);
    failingPublicApp.onError((err, c) => {
      capturedErr = err;
      return c.json({ error: err.message }, 500);
    });
    const failingRes = await failingPublicApp.fetch(new Request("https://site.example/"));
    expect(failingRes.status).toBe(500);
    expect(capturedErr).toBeInstanceOf(Error);
    expect((capturedErr as Error).message).toContain("network timeout");

    // MCP read tools rethrow non-schema errors without falling back
    {
      const mcpErrCtx = {
        origin: "https://site.example",
        headers: new Headers(),
        user: null,
        authMode: null,
        sessionId: null,
        db: failingReadDb as never,
        rawDb: failingReadDb as never,
        internalFetch: async () => new Response(),
      };
      const getNowTool = NOW_MCP_TOOLS.find((t) => t.name === "get_now_page")!;
      await expect(getNowTool.execute({}, mcpErrCtx as never)).rejects.toThrow("network timeout");

      const listUsesTool = NOW_MCP_TOOLS.find((t) => t.name === "list_uses_items")!;
      await expect(listUsesTool.execute({}, mcpErrCtx as never)).rejects.toThrow("network timeout");
    }

    // withNowSchema auto-initializes missing tables on demand
    {
      const { db, raw } = createSqliteD1();
      const profile = await withNowSchema(db, () => getNowProfile(db));
      expect(profile).toBeNull();
      raw.close();
    }
  });

  test("admin mutations bump cache.epoch in site_settings only when persisted data changes", async () => {
    const { db, raw } = createSqliteD1();
    raw.exec(
      `CREATE TABLE site_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        is_public INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      )`,
    );
    await ensureNowTables(db);

    const readEpoch = (): number | null => {
      const row = raw
        .query("SELECT value_json FROM site_settings WHERE key = 'cache.epoch' LIMIT 1")
        .get() as { value_json: string } | null;
      return row ? Number.parseInt(row.value_json, 10) : null;
    };

    const { Router } = await import("@openrin/contracts/router");
    const adminApp = createNowAdminRoutes(() => db);
    const router = new Router();
    router.onError((err, c) => {
      const status = (err as { status?: number }).status ?? 500;
      return c.json({ error: err.message }, status as 400);
    });
    router.use("*", async (c, next) => {
      c.set("user" as never, { id: 1, role: "admin", permissions: ["site:manage"] } as never);
      await next();
    });
    router.route("/api/v1/admin/now", adminApp as never);

    const req = (path: string, method: string, body?: unknown) =>
      router.fetch(
        new Request(`https://site.example${path}`, {
          method,
          headers: { "Content-Type": "application/json" },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        }),
      );

    expect(readEpoch()).toBeNull();

    // Empty initial PUT /profile should not bump epoch
    const emptySave = await req("/api/v1/admin/now/profile", "PUT", {});
    expect(emptySave.status).toBe(200);
    expect(readEpoch()).toBeNull();

    // First meaningful save bumps epoch -> 2
    const p1 = await req("/api/v1/admin/now/profile", "PUT", { statusText: "First status" });
    expect(p1.status).toBe(200);
    expect(readEpoch()).toBe(2);

    // Identical no-op save does not bump epoch
    const pSame = await req("/api/v1/admin/now/profile", "PUT", { statusText: "First status" });
    expect(pSame.status).toBe(200);
    expect(readEpoch()).toBe(2);

    // Changing profile archives snapshot and bumps epoch -> 3
    const p2 = await req("/api/v1/admin/now/profile", "PUT", { statusText: "Second status" });
    expect(p2.status).toBe(200);
    const p2Json = (await p2.json()) as { snapshots: Array<{ id: number }> };
    expect(readEpoch()).toBe(3);

    // Deleting missing snapshot returns 404 and does not bump epoch
    const delMissingSnap = await req("/api/v1/admin/now/snapshots/9999", "DELETE");
    expect(delMissingSnap.status).toBe(404);
    expect(readEpoch()).toBe(3);

    // Deleting existing snapshot bumps epoch -> 4
    const delSnap = await req(`/api/v1/admin/now/snapshots/${p2Json.snapshots[0]!.id}`, "DELETE");
    expect(delSnap.status).toBe(200);
    expect(readEpoch()).toBe(4);

    // Creating uses item bumps epoch -> 5
    const created = await req("/api/v1/admin/now/uses", "POST", {
      category: "hardware",
      name: "HHKB",
    });
    expect(created.status).toBe(201);
    const itemId = ((await created.json()) as { item: { id: number } }).item.id;
    expect(readEpoch()).toBe(5);

    // No-op PUT /uses/:id does not bump epoch
    const noOpUpdate = await req(`/api/v1/admin/now/uses/${itemId}`, "PUT", { name: "HHKB" });
    expect(noOpUpdate.status).toBe(200);
    expect(readEpoch()).toBe(5);

    // Changed PUT /uses/:id bumps epoch -> 6
    const realUpdate = await req(`/api/v1/admin/now/uses/${itemId}`, "PUT", {
      subtitle: "Hybrid Type-S",
    });
    expect(realUpdate.status).toBe(200);
    expect(readEpoch()).toBe(6);

    // Missing DELETE /uses/:id returns 404 and does not bump epoch
    const delMissingUse = await req("/api/v1/admin/now/uses/9999", "DELETE");
    expect(delMissingUse.status).toBe(404);
    expect(readEpoch()).toBe(6);

    // Existing DELETE /uses/:id bumps epoch -> 7
    const delUse = await req(`/api/v1/admin/now/uses/${itemId}`, "DELETE");
    expect(delUse.status).toBe(200);
    expect(readEpoch()).toBe(7);

    raw.close();
  });

  test("admin mutations return 503 with X-Rin-Degraded on D1 read-only or quota errors", async () => {
    const raw = new Database(":memory:");
    const baseDb = wrapSqliteD1(raw);
    await ensureNowTables(baseDb);
    const existingItem = await createUsesItem(baseDb, { category: "hardware", name: "Item" });
    await updateNowProfile(baseDb, { statusText: "One" });
    await updateNowProfile(baseDb, { statusText: "Two" });
    const [snap] = await listNowSnapshots(baseDb);

    // Wrap write operations to fail with a nested err.cause quota error
    const readOnlyDb = wrapSqliteD1(raw, { rejectDdlAndPragma: true });
    const causeWrappedReadOnlyDb = {
      ...readOnlyDb,
      prepare: (sql: string) => {
        const stmt = readOnlyDb.prepare(sql);
        const isWrite = /^\s*(CREATE|ALTER|DROP|PRAGMA|INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql);
        if (!isWrite) return stmt;
        const fail = async () => {
          throw new Error("query failed", {
            cause: new Error("D1_ERROR: daily row write limit exceeded"),
          });
        };
        const wrapped = {
          bind: () => wrapped,
          first: fail,
          all: fail,
          run: fail,
        };
        return wrapped as unknown as RinD1PreparedStatement;
      },
      batch: async () => {
        throw new Error("batch failed", {
          cause: new Error("attempt to write a readonly database"),
        });
      },
    } as unknown as RinD1Database;

    const { Router } = await import("@openrin/contracts/router");
    const adminApp = createNowAdminRoutes(() => causeWrappedReadOnlyDb);
    const router = new Router();
    router.use("*", async (c, next) => {
      c.set("user" as never, { id: 1, role: "admin", permissions: ["site:manage"] } as never);
      await next();
    });
    router.route("/api/v1/admin/now", adminApp as never);

    const cases = [
      new Request("https://site.example/api/v1/admin/now/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusText: "Blocked" }),
      }),
      new Request(`https://site.example/api/v1/admin/now/snapshots/${snap!.id}`, {
        method: "DELETE",
      }),
      new Request("https://site.example/api/v1/admin/now/uses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: "hardware", name: "Blocked" }),
      }),
      new Request(`https://site.example/api/v1/admin/now/uses/${existingItem.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Blocked" }),
      }),
      new Request(`https://site.example/api/v1/admin/now/uses/${existingItem.id}`, {
        method: "DELETE",
      }),
    ];

    for (const req of cases) {
      const res = await router.fetch(req);
      expect(res.status).toBe(503);
      expect(res.headers.get("X-Rin-Degraded")).toBe("d1-write-quota");
      expect(res.headers.get("X-Rin-Skip-D1-Bookmark")).toBe("1");
      const json = (await res.json()) as { error: { code: string; messageKey: string } };
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(json.error.messageKey).toBe("now.d1WriteQuota");
    }

    // bumpNowCacheEpoch must rethrow D1 quota errors (never swallow them)
    await expect(bumpNowCacheEpoch(causeWrappedReadOnlyDb)).rejects.toThrow("query failed");
    raw.close();
  });
});
