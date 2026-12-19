import { defineServerPlugin } from "@openrin/plugin-kernel/server";
import { registerNowServerErrors } from "./i18n/errors.ts";
import { NOW_PLUGIN_ID } from "./lib/types.ts";
import { NOW_MIGRATIONS, NOW_OWNED_TABLES } from "./migrations.ts";
import { NOW_MCP_TOOLS } from "./server/mcp-tools.ts";
import { createNowPublicRoutes } from "./server/public-routes.ts";
import { createNowAdminRoutes } from "./server/routes.ts";

registerNowServerErrors();

export { NOW_MIGRATIONS };

export const nowServerPlugin = defineServerPlugin({
  id: NOW_PLUGIN_ID,
  name: "Now & Uses Pages",
  version: "1.0.0",
  description: "Zero-JS IndieWeb /now status timeline and /uses gear list pages for OpenRin",
  defaultEnabled: true,
  inject: { required: ["db", "router"], optional: ["mcp"] },
  migrations: NOW_MIGRATIONS,
  ownedTables: NOW_OWNED_TABLES,
  apply(ctx) {
    registerNowServerErrors();
    const dbService = ctx.require("db");
    const router = ctx.require("router");

    const mcpService = typeof ctx.service === "function" ? ctx.service("mcp") : undefined;
    if (mcpService) {
      for (const tool of NOW_MCP_TOOLS) {
        ctx.onDispose(mcpService.registerTool(tool));
      }
    } else if (typeof ctx.inject === "function") {
      ctx.inject(["mcp"], (mCtx) => {
        const mcp = mCtx.require("mcp");
        for (const tool of NOW_MCP_TOOLS) {
          mCtx.onDispose(mcp.registerTool(tool));
        }
      });
    }

    ctx.onDispose(
      router.route("/v1/admin/now", createNowAdminRoutes(() => dbService.raw) as never),
    );
    ctx.onDispose(
      router.route("/v1/now", createNowPublicRoutes(() => dbService.raw) as never),
    );
  },
});

export default nowServerPlugin;
