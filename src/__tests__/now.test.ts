import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import type { RinD1Database, RinD1PreparedStatement } from "@openrin/contracts";
import { renderNode } from "@openrin/jsx";
import type { SsrPageDefinition } from "@openrin/plugin-kernel/ssr";
import { renderSafeNowMarkdown } from "../lib/markdown.ts";
import { MAX_NOW_SNAPSHOTS, NOW_CACHE_SCOPE, NOW_PLUGIN_ID } from "../lib/types.ts";
import { sanitizeHttpUrl } from "../lib/url-guard.ts";
import { ensureNowTables, NOW_MIGRATIONS } from "../migrations.ts";
import { nowServerPlugin } from "../server.ts";
import { NOW_MCP_TOOLS } from "../server/mcp-tools.ts";
import { createNowPublicRoutes } from "../server/public-routes.ts";
import {
  createUsesItem,
  deleteNowSnapshot,
  deleteUsesItem,
  getNowProfile,
  listNowSnapshots,
  listUsesItems,
  updateNowProfile,
  updateUsesItem,
} from "../server/repository.ts";
import {
  type MirrorableSsrPageDefinition,
  nowSsrPlugin,
  resolveNowMirrorPaths,
  resolveUsesMirrorPaths,
} from "../ssr.tsx";
import manifest from "../../rin.plugin.json" with { type: "json" };

function createSqliteD1(): { db: RinD1Database; raw: Database } {
  const raw = new Database(":memory:");

  const makeStmt = (sql: string, params: unknown[] = []): RinD1PreparedStatement => {
    const stmt = {
      bind(...nextParams: unknown[]) {
        return makeStmt(sql, nextParams);
      },
      async first<T = Record<string, unknown>>() {
        const prepared = raw.query(sql);
        const row = prepared.get(...(params as never[])) as T | null | undefined;
        return row ?? null;
      },
      async all<T = Record<string, unknown>>() {
        const prepared = raw.query(sql);
        const results = prepared.all(...(params as never[])) as T[];
        return { results, success: true, meta: {} };
      },
      async run() {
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

  const db = {
    prepare: (sql: string) => makeStmt(sql),
    async batch(statements: RinD1PreparedStatement[]) {
      const results = [];
      for (const s of statements) {
        results.push(await s.all());
      }
      return results;
    },
    async exec(sql: string) {
      raw.exec(sql);
      return { count: 1, duration: 0 };
    },
  } as unknown as RinD1Database;

  return { db, raw };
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

  test("renderSafeNowMarkdown renders markdown and strips scripts/event handlers", async () => {
    const html = await renderSafeNowMarkdown(
      "Hello **world**!\n\n<script>alert(1)</script>\n\n<img src=\"x\" onerror=\"alert(2)\">",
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
    expect(NOW_MIGRATIONS[0]!.ownedTables).toEqual([
      "now_profile",
      "now_snapshots",
      "uses_items",
    ]);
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
    await updateNowProfile(
      db,
      { statusText: "Polishing docs" },
      "2026-12-05T00:00:00.000Z",
    );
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

    expect(await resolveNowMirrorPaths({ db, locales: ["zh-CN", "en"], defaultLocale: "zh-CN" })).toEqual([
      "/now",
      "/en/now",
    ]);
    expect(await resolveUsesMirrorPaths({ db, locales: ["zh-CN", "en"], defaultLocale: "zh-CN" })).toEqual([
      "/uses",
      "/en/uses",
    ]);

    const nowLoaded = await nowPage.load(
      { path: "/now", url: new URL("https://site.example/now"), db, site: {}, preloadedSite: { locale: "zh-CN" } },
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
      { path: "/uses", url: new URL("https://site.example/uses"), db, site: {}, preloadedSite: { locale: "en" } },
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
    expect(usesHtml).toContain("https://neovim.io/");
    expect(usesHtml).not.toContain("javascript:alert(1)");
    expect(usesHtml).toContain("Dev Tools");
    raw.close();
  });

  test("public API and MCP tools work end-to-end", async () => {
    const { db, raw } = createSqliteD1();
    await ensureNowTables(db);
    await updateNowProfile(db, { emoji: "🌱", statusText: "Growing", noteMarkdown: "Hello **MCP**" });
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
    const mcpNowRes = await getNowTool.execute({}, {
      origin: "https://site.example",
      headers: new Headers(),
      user: null,
      authMode: null,
      sessionId: null,
      db: db as never,
      rawDb: db as never,
      internalFetch: async () => new Response(),
    });
    expect((mcpNowRes.data as { profile: { statusText: string } }).profile.statusText).toBe("Growing");

    const listUsesTool = NOW_MCP_TOOLS.find((t) => t.name === "list_uses_items")!;
    const mcpUsesRes = await listUsesTool.execute({ category: "software" }, {
      origin: "https://site.example",
      headers: new Headers(),
      user: null,
      authMode: null,
      sessionId: null,
      db: db as never,
      rawDb: db as never,
      internalFetch: async () => new Response(),
    });
    expect((mcpUsesRes.data as { total: number }).total).toBe(1);
    raw.close();
  });

  test("manifest, cache scope, docs H1, and style guardrails hold", async () => {
    expect(manifest.manifestVersion).toBe(2);
    expect(manifest.id).toBe("now");
    expect("islands" in manifest).toBe(false);
    expect(manifest.serverCapabilities.routes).toEqual(["/v1/admin/now", "/v1/now"]);
    expect(manifest.serverCapabilities.publicReadRoutes).toEqual(["/v1/now"]);
    expect(manifest.serverCapabilities.services).toEqual(["db", "router", "mcp"]);

    const routesSrc = await Bun.file(new URL("../server/routes.ts", import.meta.url)).text();
    expect(routesSrc).toContain("NOW_CACHE_SCOPE");
    expect(NOW_CACHE_SCOPE).toBe("plugin:now");

    const styles = await Bun.file(new URL("../styles.less", import.meta.url)).text();
    expect(styles).not.toMatch(/border-left|border-inline-start/i);
    expect(styles).not.toContain('@import "@openrin/ui/styles/');

    for (const vueName of ["NowPage.vue", "NowStatusTab.vue", "UsesListTab.vue", "UsesItemDialog.vue"]) {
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
});
