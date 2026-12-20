# 近况与装备清单

`@openrin/plugin-now`（仓库 `openRin/plugin-now`）是 OpenRin 官方独立插件，用于发布零客户端 JS 的 IndieWeb `/now` 近况页面（支持自动归档历史快照）与分类整理的 `/uses` 装备清单页面。

## 核心亮点

- **零客户端 JS，纯 SSR 极速渲染**：`/now` 与 `/uses` 均基于 `@openrin/jsx` 与纯 Less 渲染，导出多语言 `mirrorPaths`，天然适配边缘缓存与 R2 静态镜像。
- **IndieWeb 近况主页（`/now`）**：展示表情符号、一句话状态、可选所在城市与更新日期，支持最多 4 张配图（单图宽幅大图、多图响应式图集），下方以双栏白底卡片呈现「正在做 / 在读 / 在听 / 在探索」等当前条目，支持通过 `@openrin/markdown/edge` 安全渲染的 Markdown 随记，以及可折叠的历史快照时间线。
- **分类装备清单（`/uses`）**：按硬件（`hardware`）、软件（`software`）、桌面（`desk`）与开发工具（`dev-tools`）分组展示装备名称、副标题、可选配图缩略图、规格标签与安全的 `http/https` 外链。
- **自动快照归档与 MCP 集成**：每次更新 `/now` 内容时自动将上一版归档至 `now_snapshots`（上限 50 条）；同时内置四语言界面（`en` / `zh-CN` / `zh-TW` / `ja`）与 5 个 MCP 工具。

## 界面预览

![近况 /now 页面，展示当前状态、分组卡片与历史快照折叠抽屉](/screenshots/plugin-now-public.webp)

![装备清单 /uses 页面，按硬件、软件、桌面与开发工具分类展示](/screenshots/plugin-now-uses.webp)

![近况与装备管理后台，支持卡片编辑与装备清单切换](/screenshots/plugin-now-admin.webp)

## 安装与快速配置

1. 在站点部署环境变量 `RIN_PLUGINS` 中加入本插件：

```bash
RIN_PLUGINS="openRin/plugin-now#main"
```

2. 重新部署后进入管理后台 **近况与装备**（`/admin/now`）：
   - 在 **近况与快照** 标签页设置状态表情、一句话近况、可选城市、双栏卡片项与 Markdown 随记并保存；
   - 在 **装备清单** 标签页点击 **添加装备** 管理硬件、软件、桌面与开发工具条目（支持按分类筛选、搜索、排序与分页）。
3. 前台导航栏将自动呈现 **近况**（`/now`）与 **装备**（`/uses`）入口，无需任何客户端脚本即可完整浏览。

<details>
<summary>开发者参考（清单、数据表、API 与 MCP）</summary>

### 插件清单

| 字段 | 值 |
| --- | --- |
| `manifestVersion` | `2` |
| `id` | `now` |
| `kind` | `plugin` |
| `author` | `openRin` |
| `defaultEnabled` | `true` |
| `serverCapabilities.routes` | `["/v1/admin/now", "/v1/now"]` |
| `serverCapabilities.publicReadRoutes` | `["/v1/now"]` |
| `serverCapabilities.services` | `["db", "router", "mcp"]` |

### 数据库表与迁移（`0001_init_now`、`0002_add_images`）

- `now_profile`：单行表（`id = 1`），保存当前近况表情、状态文案、位置、配图 JSON（`images_json`，最多 4 张）、Markdown 随记、双栏卡片 JSON（`sections_json`）与更新时间。
- `now_snapshots`：自动保存历史 `/now` 状态快照（含 `images_json`），仅在内容发生实质变更时归档上一版，并自动裁剪至最多 50 条。
- `uses_items`：保存 `/uses` 装备条目（分类、名称、副标题、可选 `http/https` 外链、可选装备图片 `image_url`、标签 JSON 与排序值）。

### 公开只读 HTTP API

挂载于 `/api/v1/now`，无需鉴权：

| 方法与路径 | 说明 |
| --- | --- |
| `GET /` | 返回当前 `profile`、`renderedNoteHtml` 与最近历史快照列表 `snapshots`。 |
| `GET /uses` | 分页返回装备条目（支持 `category`、`page`、`pageSize` 参数）。 |

### 管理端 HTTP API

所有接口均挂载于 `/api/v1/admin/now`，要求 `site:manage` 权限，变更接口自动设置 `X-Rin-Cache-Scope: plugin:now`：

| 方法与路径 | 说明 |
| --- | --- |
| `GET /profile` | 获取当前 `profile` 与 `snapshots` 历史列表。 |
| `PUT /profile` | 更新 `/now` 状态并自动归档变更前的旧版本快照。 |
| `DELETE /snapshots/:id` | 删除指定历史快照。 |
| `GET /uses` | 分页、搜索与分类筛选装备条目（`page`、`pageSize`、`category`、`q`）。 |
| `POST /uses` | 创建装备条目。 |
| `PUT /uses/:id` | 更新装备条目。 |
| `DELETE /uses/:id` | 删除装备条目。 |

### MCP 工具

- `get_now_page`（只读）：读取 `/now` 当前近况与快照。
- `update_now_status`（变更，需 `site:manage`）：更新 `/now` 状态并触发快照归档。
- `list_uses_items`（只读）：列出 `/uses` 装备清单，支持分类筛选与分页。
- `upsert_uses_item`（变更，需 `site:manage`）：创建或更新装备条目。
- `delete_uses_item`（变更，需 `site:manage`）：按 ID 删除装备条目。

</details>
