# @openrin/plugin-now

Official standalone OpenRin plugin providing zero-JS IndieWeb `/now` status pages (with automatic snapshot history) and categorized `/uses` gear lists.

## Features

- **Zero client JS**: Both `/now` and `/uses` are 100% pure SSR + Less with localized `mirrorPaths` for instant edge caching and R2 static mirrors.
- **IndieWeb `/now` page**: Status header (emoji, status text, optional location, updated date), 2-column "Currently" cards, sanitized Markdown note (`@openrin/markdown/edge`), and collapsible `<details>` history snapshots timeline.
- **Categorized `/uses` page**: Pure-white gear cards grouped across `hardware`, `software`, `desk`, and `dev-tools` with spec tags and safe `https://` / `http://` links.
- **Vue 3 Admin workspace (`/admin/now`)**: Clean 2-tab interface for editing `/now` status/snapshots and managing `/uses` items with pagination and modal editor.
- **MCP tools & 4-locale i18n**: Exposes `get_now_page`, `update_now_status`, `list_uses_items`, `upsert_uses_item`, and `delete_uses_item` with full `en`, `zh-CN`, `zh-TW`, and `ja` translations.

## Installation

Add the plugin to `RIN_PLUGINS` in your OpenRin deployment:

```bash
RIN_PLUGINS="openRin/plugin-now#main"
```

## Development

```bash
bun install
bun run check
bun test
```

## Documentation

- [中文文档](docs/zh_CN/index.md)
- [English Documentation](docs/en_US/index.md)

## License

MIT © openRin
