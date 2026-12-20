# Now & Uses Pages

`@openrin/plugin-now` (repository `openRin/plugin-now`) is an official standalone OpenRin plugin that delivers zero-JS IndieWeb `/now` status pages (with automatic snapshot history) and categorized `/uses` gear list pages.

## Highlights

- **Zero client JS, pure SSR**: Both `/now` and `/uses` render purely via `@openrin/jsx` and Less, exporting localized `mirrorPaths` for instant edge caching and R2 static mirrors.
- **IndieWeb `/now` page**: Displays an emoji, status line, optional city/location, and updated date, supports up to 4 photos (featured 16:9 frame or responsive gallery grid), 2-column pure-white "Currently" cards, an optional Markdown note sanitized via `@openrin/markdown/edge`, and a collapsible `<details>` snapshot timeline.
- **Categorized `/uses` page**: Groups gear into `hardware`, `software`, `desk`, and `dev-tools` pure-white cards with optional gear thumbnails, subtitles, spec tags, and validated `http`/`https` links.
- **Automatic snapshots & MCP ready**: Archives the previous `now_profile` state whenever content changes (capped at 50 snapshots), ships 4 locales (`en`, `zh-CN`, `zh-TW`, `ja`), and exposes 5 MCP tools.

## Preview

![Now /now page showing current status, section cards, and collapsible snapshot archive](/screenshots/plugin-now-public.webp)

![Uses /uses gear page organized by hardware, software, desk, and dev tools](/screenshots/plugin-now-uses.webp)

![Now & Uses admin editor for status cards and gear inventory](/screenshots/plugin-now-admin.webp)

## Install & Quick Setup

1. Add the plugin to `RIN_PLUGINS` in your OpenRin deployment environment:

```bash
RIN_PLUGINS="openRin/plugin-now#main"
```

2. Redeploy and open **Now & Uses** (`/admin/now`) in the Admin console:
   - On the **Now Status & Snapshots** tab, configure your emoji, status text, optional location, "Currently" section cards, and Markdown note, then save.
   - On the **Uses Gear List** tab, click **Add Item** to manage `hardware`, `software`, `desk`, and `dev-tools` entries with category filtering, search, sort order, and pagination.
3. Navigation links for **Now** (`/now`) and **Uses** (`/uses`) automatically appear on your site with zero client-side JavaScript.

<details>
<summary>Developer Reference (Manifest, Schema, API & MCP)</summary>

### Plugin Manifest

| Field | Value |
| --- | --- |
| `manifestVersion` | `2` |
| `id` | `now` |
| `kind` | `plugin` |
| `author` | `openRin` |
| `defaultEnabled` | `true` |
| `serverCapabilities.routes` | `["/v1/admin/now", "/v1/now"]` |
| `serverCapabilities.publicReadRoutes` | `["/v1/now"]` |
| `serverCapabilities.services` | `["db", "router", "mcp"]` |

### Database Schema (`0001_init_now`, `0002_add_images`)

- `now_profile`: Singleton row (`id = 1`) storing emoji, status text, location, photos JSON (`images_json`, up to 4), Markdown note, section cards JSON (`sections_json`), and `updated_at`.
- `now_snapshots`: Automatically archives the previous non-empty `now_profile` state (including `images_json`) whenever content changes, pruned to at most 50 snapshots.
- `uses_items`: Stores `/uses` items with category, name, subtitle, optional `http`/`https` URL, optional `image_url`, tags JSON, sort order, and timestamps.

### Public Read HTTP API

Mounted at `/api/v1/now` without authentication:

| Method & Path | Description |
| --- | --- |
| `GET /` | Returns `{ profile, renderedNoteHtml, snapshots }`. |
| `GET /uses` | Returns paginated `/uses` items (optional `category`, `page`, `pageSize`). |

### Admin HTTP API

Mounted at `/api/v1/admin/now`, protected by `site:manage`. Every mutation emits `X-Rin-Cache-Scope: plugin:now`:

| Method & Path | Description |
| --- | --- |
| `GET /profile` | Returns the current `profile` and recent `snapshots`. |
| `PUT /profile` | Updates `/now` status and archives the previous state if changed. |
| `DELETE /snapshots/:id` | Deletes a saved snapshot by ID. |
| `GET /uses` | Paginated, searchable, category-filtered gear list (`page`, `pageSize`, `category`, `q`). |
| `POST /uses` | Create a new `/uses` item. |
| `PUT /uses/:id` | Update an existing `/uses` item. |
| `DELETE /uses/:id` | Delete a `/uses` item. |

### MCP Tools

- `get_now_page` (read-only): Fetch current `/now` status and snapshots.
- `update_now_status` (mutating, `site:manage`): Update `/now` status and archive the previous version.
- `list_uses_items` (read-only): List `/uses` items with optional category filter and pagination.
- `upsert_uses_item` (mutating, `site:manage`): Create or update a `/uses` item.
- `delete_uses_item` (mutating, `site:manage`): Delete a `/uses` item by ID.

</details>
