# AGENTS.md — `@openrin/plugin-now`

Official standalone OpenRin plugin (`openRin/plugin-now`) providing zero-JS IndieWeb `/now` status & snapshot timeline and `/uses` gear list pages.

## Commands

- `bun install` — install dependencies (`@openrin/*@1.0.1`).
- `bun run check` — run `tsc --noEmit`.
- `bun test` — run unit and integration tests (`bun:sqlite`).

## Conventions & Guardrails

- **Zero Client JS**: Public `/now` and `/uses` pages are 100% pure SSR + Less (`pluginId: "now"`, localized `mirrorPaths`). Do not add client islands.
- **HTML & URL Safety**: Render optional `/now` Markdown notes through `@openrin/markdown/edge` (`renderMarkdownEdgeFallback` + `sanitizeRenderedHtml`). Allow only `http:` / `https:` URLs on `/uses` links.
- **Snapshot Archiving**: Updating `now_profile` automatically archives the previous non-empty state into `now_snapshots` only when content changes, and caps history at 50 rows.
- **Cache Scopes**: Every admin mutation emits `X-Rin-Cache-Scope: plugin:now` via `setCacheScope(c, "plugin:now")`.
- **Styling**: Pure `.less` consuming global `var(--rin-*)` tokens. Never use `@import "@openrin/ui/styles/*.less"`, Tailwind, or `border-left*` / `border-inline-start*`.
- **i18n**: Keep all 4 locales (`en`, `zh-CN`, `zh-TW`, `ja`) in strict key parity inside `src/i18n/`.
- **Docs**: Keep `docs/zh_CN/index.md` (`# 近况与装备清单`) and `docs/en_US/index.md` (`# Now & Uses Pages`) concise and aligned with `rin.plugin.json`.
- **Files**: Target `< 300` lines per file, `strict: true`, zero `any`, zero hand-written `<svg>`.
