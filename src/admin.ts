import { defineAdminPlugin } from "@openrin/plugin-kernel/admin";
import { Sparkles } from "lucide-vue-next";
import { loadNowAdminLocale } from "./i18n/admin-async.ts";
import { NOW_PLUGIN_ID } from "./lib/types.ts";

const NAV_LABELS: Readonly<Record<string, string>> = {
  en: "Now & Uses",
  "zh-CN": "近况与装备",
  "zh-TW": "近況與裝備",
  ja: "Now & Uses",
};

export const nowAdminPlugin = defineAdminPlugin({
  id: NOW_PLUGIN_ID,
  inject: ["admin"],
  apply(ctx) {
    const admin = ctx.require("admin");
    for (const [locale, label] of Object.entries(NAV_LABELS)) {
      ctx.onDispose(admin.addMessages(locale, { nowPlugin: { nav: label } }));
    }
    ctx.onDispose(admin.addLocaleLoader(loadNowAdminLocale));
    ctx.onDispose(
      admin.addRoute({
        path: "/now",
        name: "now-plugin",
        component: () => import("./admin/NowPage.vue"),
        meta: {
          titleKey: "nowPlugin.nav",
          permission: "site:manage",
          skeleton: "list",
          featureId: NOW_PLUGIN_ID,
        },
      }),
    );
    ctx.onDispose(
      admin.addNavItem({
        id: "now-plugin",
        labelKey: "nowPlugin.nav",
        to: "/now",
        icon: Sparkles,
        section: "content",
        order: 44,
        permission: "site:manage",
        featureId: NOW_PLUGIN_ID,
      }),
    );
  },
});

export default nowAdminPlugin;
