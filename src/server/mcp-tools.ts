import {
  type McpToolDefinition,
  mcpApiExec,
  mcpQuery,
  num,
  str,
} from "@openrin/server/mcp-helpers";
import { renderSafeNowMarkdown } from "../lib/markdown.ts";
import { isUsesCategory, PUBLIC_SNAPSHOT_LIMIT, USES_CATEGORIES } from "../lib/types.ts";
import { readWithNowSchemaFallback } from "../migrations.ts";
import { getNowProfile, listNowSnapshots, listUsesItems } from "./repository.ts";

export const NOW_MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "get_now_page",
    description:
      "Fetch the current /now status profile, rendered note HTML, and recent archived snapshots.",
    inputSchema: {
      type: "object",
      properties: {},
    },
    mutating: false,
    async execute(_args, ctx) {
      const db = ctx.rawDb;
      if (db) {
        const result = await readWithNowSchemaFallback(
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
        return { data: result };
      }
      const res = await ctx.internalFetch(new Request(`${ctx.origin}/api/v1/now`));
      const data = await res.json();
      return { data, isError: !res.ok };
    },
  },
  {
    name: "update_now_status",
    description:
      "Update the /now status page profile. Previous non-empty content is automatically archived to snapshots when changed.",
    inputSchema: {
      type: "object",
      properties: {
        emoji: { type: "string", description: "Optional status emoji" },
        statusText: { type: "string", description: "Short current status text" },
        location: { type: "string", description: "Optional city or location" },
        noteMarkdown: { type: "string", description: "Optional Markdown note body" },
        sections: {
          type: "array",
          description: "Optional list of cards ({ title, items })",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              items: { type: "array", items: { type: "string" } },
            },
            required: ["title", "items"],
          },
        },
        images: {
          type: "array",
          description: "Optional photo URLs (up to 4, http(s):// or site-relative / path)",
          items: { type: "string" },
        },
      },
    },
    mutating: true,
    anyPermissions: ["site:manage"],
    execute: mcpApiExec(true, (a) => {
      const body: Record<string, unknown> = {};
      for (const key of ["emoji", "statusText", "location", "noteMarkdown"] as const) {
        if (typeof a[key] === "string") body[key] = a[key];
      }
      if (Array.isArray(a.sections)) body.sections = a.sections;
      if (Array.isArray(a.images)) {
        body.images = a.images.filter((it): it is string => typeof it === "string");
      }
      return {
        path: "/v1/admin/now/profile",
        method: "PUT",
        body,
      };
    }),
  },
  {
    name: "list_uses_items",
    description: "List /uses gear items with optional category filter and pagination.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", enum: [...USES_CATEGORIES] },
        page: { type: "number", description: "1-based page number (default 1)" },
        pageSize: { type: "number", description: "Items per page (1-100, default 50)" },
      },
    },
    mutating: false,
    async execute(args, ctx) {
      const rawCat = str(args.category) ?? "";
      const category = rawCat && isUsesCategory(rawCat) ? rawCat : "";
      const rawPage = num(args.page) ?? 1;
      const rawSize = num(args.pageSize) ?? 50;
      const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
      const pageSize =
        Number.isFinite(rawSize) && rawSize > 0 ? Math.min(100, Math.floor(rawSize)) : 50;

      const db = ctx.rawDb;
      if (db) {
        const result = await readWithNowSchemaFallback(
          () => listUsesItems(db, { page, pageSize, category }),
          () => ({ items: [], total: 0, page, pageSize }),
        );
        return { data: result };
      }
      const res = await ctx.internalFetch(
        new Request(
          `${ctx.origin}/api/v1/now/uses${mcpQuery({ category: category || undefined, page, pageSize })}`,
        ),
      );
      const data = await res.json();
      return { data, isError: !res.ok };
    },
  },
  {
    name: "upsert_uses_item",
    description: "Create a new /uses gear item, or update an existing item when id is provided.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer", minimum: 1, description: "Existing item ID to update" },
        category: { type: "string", enum: [...USES_CATEGORIES] },
        name: { type: "string" },
        subtitle: { type: "string" },
        url: { type: "string", description: "Optional http:// or https:// link" },
        imageUrl: {
          type: "string",
          description: "Optional gear image URL (http(s):// or site-relative / path)",
        },
        tags: { type: "array", items: { type: "string" } },
        sortOrder: { type: "integer" },
      },
    },
    mutating: true,
    anyPermissions: ["site:manage"],
    execute: mcpApiExec(true, (a) => {
      const id = num(a.id);
      const body: Record<string, unknown> = {};
      for (const key of ["category", "name", "subtitle", "url", "imageUrl"] as const) {
        const val = str(a[key]);
        if (val !== undefined) body[key] = val;
      }
      if (Array.isArray(a.tags)) {
        body.tags = a.tags.filter((it): it is string => typeof it === "string");
      }
      const order = num(a.sortOrder);
      if (order !== undefined) body.sortOrder = Math.trunc(order);

      if (id !== undefined && Number.isInteger(id) && id >= 1) {
        return {
          path: `/v1/admin/now/uses/${id}`,
          method: "PUT",
          body,
        };
      }
      return {
        path: "/v1/admin/now/uses",
        method: "POST",
        body,
      };
    }),
  },
  {
    name: "delete_uses_item",
    description: "Delete a /uses gear item by ID.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer", minimum: 1 },
      },
      required: ["id"],
    },
    mutating: true,
    anyPermissions: ["site:manage"],
    execute: mcpApiExec(true, (a) => ({
      path: `/v1/admin/now/uses/${Math.trunc(num(a.id) ?? 0)}`,
      method: "DELETE",
    })),
  },
];
