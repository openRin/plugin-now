import type { SupportedLocale } from "@openrin/contracts/lite";
import type { AssertExactFlatKeys } from "@openrin/i18n";
import { registerServerErrors } from "@openrin/i18n/errors";

const ERRORS_EN = {
  "now.invalidPayload": "Invalid request payload",
  "now.invalidId": "Invalid item ID",
  "now.invalidUrl": "URL must be a valid http(s):// address (or a / path for images)",
  "now.itemNotFound": "Item not found",
  "now.snapshotNotFound": "Snapshot not found",
  "now.d1WriteQuota": "Database is temporarily read-only or write quota exceeded",
} as const;

export type NowServerErrorKey = keyof typeof ERRORS_EN;

const ERRORS_ZH_CN = {
  "now.invalidPayload": "请求参数无效",
  "now.invalidId": "无效的条目 ID",
  "now.invalidUrl": "地址必须是有效的 http(s):// 链接（图片也支持站内 / 路径）",
  "now.itemNotFound": "未找到该装备条目",
  "now.snapshotNotFound": "未找到该历史快照",
  "now.d1WriteQuota": "数据库当前为只读或已达到写入配额上限，请稍后再试",
} as const;

const ERRORS_ZH_TW = {
  "now.invalidPayload": "請求參數無效",
  "now.invalidId": "無效的條目 ID",
  "now.invalidUrl": "網址必須是有效的 http(s):// 連結（圖片也支援站內 / 路徑）",
  "now.itemNotFound": "找不到該裝備條目",
  "now.snapshotNotFound": "找不到該歷史快照",
  "now.d1WriteQuota": "資料庫目前為唯讀或已達到寫入配額上限，請稍後再試",
} as const;

const ERRORS_JA = {
  "now.invalidPayload": "リクエストのパラメータが無効です",
  "now.invalidId": "無効なアイテム ID です",
  "now.invalidUrl":
    "URL は有効な http(s):// アドレス（画像はサイト内の / パス可）である必要があります",
  "now.itemNotFound": "アイテムが見つかりません",
  "now.snapshotNotFound": "スナップショットが見つかりません",
  "now.d1WriteQuota": "データベースが一時的に読み取り専用か、書き込み上限に達しています",
} as const;

type _AssertZhCn = AssertExactFlatKeys<typeof ERRORS_EN, typeof ERRORS_ZH_CN>;
type _AssertZhTw = AssertExactFlatKeys<typeof ERRORS_EN, typeof ERRORS_ZH_TW>;
type _AssertJa = AssertExactFlatKeys<typeof ERRORS_EN, typeof ERRORS_JA>;
export type _NowErrorParity = [_AssertZhCn, _AssertZhTw, _AssertJa];

declare module "@openrin/i18n" {
  interface ServerErrorKeyRegistry extends Record<NowServerErrorKey, true> {}
}

export const NOW_SERVER_ERRORS: Record<SupportedLocale, Record<NowServerErrorKey, string>> = {
  en: ERRORS_EN,
  "zh-CN": ERRORS_ZH_CN,
  "zh-TW": ERRORS_ZH_TW,
  ja: ERRORS_JA,
};

let registered = false;

export function registerNowServerErrors(): void {
  if (registered) return;
  registered = true;
  registerServerErrors("en", ERRORS_EN);
  registerServerErrors("zh-CN", ERRORS_ZH_CN);
  registerServerErrors("zh-TW", ERRORS_ZH_TW);
  registerServerErrors("ja", ERRORS_JA);
}
