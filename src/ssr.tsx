/** @jsxImportSource @openrin/jsx */
import type { RinD1Database } from "@openrin/contracts";
import type { SsrNode } from "@openrin/jsx";
import { defineSsrPlugin, type SsrPageDefinition } from "@openrin/plugin-kernel/ssr";
import type { RinTheme, ThemeSiteViewModel } from "@openrin/theme-sdk";
import {
  getNowNavLabel,
  getNowPublicCopy,
  getUsesPublicCopy,
  registerNowPublicI18n,
} from "./i18n/public.ts";
import { renderSafeNowMarkdown } from "./lib/markdown.ts";
import { buildNowMirrorPaths, buildUsesMirrorPaths } from "./lib/paths.ts";
import { NOW_PLUGIN_ID, PUBLIC_SNAPSHOT_LIMIT } from "./lib/types.ts";
import { readWithNowSchemaFallback } from "./migrations.ts";
import { getNowProfile, listAllUsesItems, listNowSnapshots } from "./server/repository.ts";
import { type NowPageData, renderNowContent } from "./ssr/now-view.tsx";
import { renderUsesContent, type UsesPageData } from "./ssr/uses-view.tsx";

registerNowPublicI18n();

export interface MirrorPathsContext {
  readonly db: RinD1Database;
  readonly locales?: readonly string[];
  readonly defaultLocale?: string;
}

export type MirrorableSsrPageDefinition<TData> = SsrPageDefinition<TData> & {
  readonly pluginId?: string;
  readonly mirrorPaths?: (ctx: MirrorPathsContext) => Promise<string[]>;
};

export async function resolveNowMirrorPaths(ctx: MirrorPathsContext): Promise<string[]> {
  return buildNowMirrorPaths(ctx.locales, ctx.defaultLocale ?? "zh-CN");
}

export async function resolveUsesMirrorPaths(ctx: MirrorPathsContext): Promise<string[]> {
  return buildUsesMirrorPaths(ctx.locales, ctx.defaultLocale ?? "zh-CN");
}

export const nowSsrPlugin = defineSsrPlugin({
  id: NOW_PLUGIN_ID,
  inject: { required: ["ssr"] },
  apply(ctx) {
    const ssr = ctx.require("ssr");

    ctx.onDispose(
      ssr.addNavItem(
        (site) => {
          const s = site as unknown as ThemeSiteViewModel;
          const locale = typeof s.locale === "string" ? s.locale : "zh-CN";
          return {
            id: "now",
            label: getNowNavLabel(locale, "now"),
            labelKey: "nav.now",
            path: "/now",
            activePatterns: [/^\/now\/?$/],
          };
        },
        { order: 40 },
      ),
    );

    ctx.onDispose(
      ssr.addNavItem(
        (site) => {
          const s = site as unknown as ThemeSiteViewModel;
          const locale = typeof s.locale === "string" ? s.locale : "zh-CN";
          return {
            id: "uses",
            label: getNowNavLabel(locale, "uses"),
            labelKey: "nav.uses",
            path: "/uses",
            activePatterns: [/^\/uses\/?$/],
          };
        },
        { order: 41 },
      ),
    );

    const nowPageDef: MirrorableSsrPageDefinition<NowPageData> = {
      id: "now",
      pluginId: NOW_PLUGIN_ID,
      mirrorPaths: resolveNowMirrorPaths,
      match: (path) => (path === "/now" || path === "/now/" ? {} : null),
      async load({ db, preloadedSite }) {
        const data = await readWithNowSchemaFallback<NowPageData>(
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
        return {
          data,
          site: preloadedSite,
        };
      },
      render({ data, theme, site, render, slots }) {
        const t = theme as unknown as RinTheme;
        const s = site as unknown as ThemeSiteViewModel & { defaultLocale?: string };
        const locale = typeof s.locale === "string" ? s.locale : "zh-CN";
        const defaultLocale = typeof s.defaultLocale === "string" ? s.defaultLocale : locale;
        const copy = getNowPublicCopy(locale);
        const content = renderNowContent(data as NowPageData, locale, defaultLocale);

        if (t.Layout) {
          const Layout = t.Layout;
          return (
            <Layout
              site={s}
              render={render as never}
              headerActions={slots.headerActions as never}
              title={copy.title}
              description={copy.subtitle}
            >
              {content as SsrNode}
            </Layout>
          );
        }
        return content;
      },
    };

    const usesPageDef: MirrorableSsrPageDefinition<UsesPageData> = {
      id: "uses",
      pluginId: NOW_PLUGIN_ID,
      mirrorPaths: resolveUsesMirrorPaths,
      match: (path) => (path === "/uses" || path === "/uses/" ? {} : null),
      async load({ db, preloadedSite }) {
        const items = await readWithNowSchemaFallback(
          () => listAllUsesItems(db),
          () => [],
        );
        return {
          data: { items },
          site: preloadedSite,
        };
      },
      render({ data, theme, site, render, slots }) {
        const t = theme as unknown as RinTheme;
        const s = site as unknown as ThemeSiteViewModel & { defaultLocale?: string };
        const locale = typeof s.locale === "string" ? s.locale : "zh-CN";
        const defaultLocale = typeof s.defaultLocale === "string" ? s.defaultLocale : locale;
        const copy = getUsesPublicCopy(locale);
        const content = renderUsesContent(data as UsesPageData, locale, defaultLocale);

        if (t.Layout) {
          const Layout = t.Layout;
          return (
            <Layout
              site={s}
              render={render as never}
              headerActions={slots.headerActions as never}
              title={copy.title}
              description={copy.subtitle}
            >
              {content as SsrNode}
            </Layout>
          );
        }
        return content;
      },
    };

    ctx.onDispose(ssr.addPage<NowPageData>(nowPageDef));
    ctx.onDispose(ssr.addPage<UsesPageData>(usesPageDef));
  },
});

export default nowSsrPlugin;
