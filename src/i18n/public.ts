import type { SupportedLocale } from "@openrin/contracts/lite";
import { registerTranslations } from "@openrin/i18n";
import { matchLocaleTag } from "@openrin/i18n/routing";
import type { UsesCategory } from "../lib/types.ts";

const PUBLIC_NAV_EN = {
  nav: {
    now: "Now",
    uses: "Uses",
  },
} as const;

const PUBLIC_NAV_ZH_CN = {
  nav: {
    now: "近况",
    uses: "装备",
  },
} as const;

const PUBLIC_NAV_ZH_TW = {
  nav: {
    now: "近況",
    uses: "裝備",
  },
} as const;

const PUBLIC_NAV_JA = {
  nav: {
    now: "Now",
    uses: "Uses",
  },
} as const;

const NOW_COPY_EN = {
  title: "Now",
  subtitle: "What I am focused on right now",
  updatedPrefix: "Updated {date}",
  emptyTitle: "Nothing posted yet",
  emptyDesc: "Updates to my current focus will appear here soon.",
  snapshotsTitle: "Past snapshots",
  snapshotsCount: "{count} archived",
  usesLink: "See what I use",
} as const;

const USES_COPY_EN = {
  title: "Uses",
  subtitle: "Hardware, software, desk setup, and tools I rely on",
  emptyTitle: "Nothing listed yet",
  emptyDesc: "Gear and tools will be listed here once added.",
  nowLink: "What I'm up to now",
  visitLink: "Link",
  catHardware: "Hardware",
  catSoftware: "Software",
  catDesk: "Desk Setup",
  catDevTools: "Dev Tools",
} as const;

export type NowPublicCopy = Record<keyof typeof NOW_COPY_EN, string>;
export type UsesPublicCopy = Record<keyof typeof USES_COPY_EN, string>;
type NavLabels = Record<keyof typeof PUBLIC_NAV_EN.nav, string>;

const NOW_COPY_ZH_CN: NowPublicCopy = {
  title: "近况",
  subtitle: "我最近正在专注的事",
  updatedPrefix: "更新于 {date}",
  emptyTitle: "暂未发布近况",
  emptyDesc: "近期状态与在做的事将展示在这里。",
  snapshotsTitle: "历史快照",
  snapshotsCount: "共 {count} 条归档",
  usesLink: "查看我的装备清单",
};

const USES_COPY_ZH_CN: UsesPublicCopy = {
  title: "装备",
  subtitle: "日常使用的硬件、软件、桌面与开发工具",
  emptyTitle: "暂未添加装备",
  emptyDesc: "添加常用设备与工具后将在此分类展示。",
  nowLink: "查看我的近况",
  visitLink: "访问",
  catHardware: "硬件设备",
  catSoftware: "常用软件",
  catDesk: "桌面搭配",
  catDevTools: "开发工具",
};

const NOW_COPY_ZH_TW: NowPublicCopy = {
  title: "近況",
  subtitle: "我最近正在專注的事",
  updatedPrefix: "更新於 {date}",
  emptyTitle: "尚未發布近況",
  emptyDesc: "近期狀態與在做的事將展示在這裡。",
  snapshotsTitle: "歷史快照",
  snapshotsCount: "共 {count} 筆歸檔",
  usesLink: "查看我的裝備清單",
};

const USES_COPY_ZH_TW: UsesPublicCopy = {
  title: "裝備",
  subtitle: "日常使用的硬體、軟體、桌面與開發工具",
  emptyTitle: "尚未新增裝備",
  emptyDesc: "新增常用設備與工具後將在此分類展示。",
  nowLink: "查看我的近況",
  visitLink: "造訪",
  catHardware: "硬體設備",
  catSoftware: "常用軟體",
  catDesk: "桌面搭配",
  catDevTools: "開發工具",
};

const NOW_COPY_JA: NowPublicCopy = {
  title: "Now",
  subtitle: "今、取り組んでいること",
  updatedPrefix: "更新日 {date}",
  emptyTitle: "まだ近況がありません",
  emptyDesc: "現在の活動や関心がここに表示されます。",
  snapshotsTitle: "過去のスナップショット",
  snapshotsCount: "{count} 件のアーカイブ",
  usesLink: "使っている道具を見る",
};

const USES_COPY_JA: UsesPublicCopy = {
  title: "Uses",
  subtitle: "普段使っているハードウェア・ソフト・デスク環境・開発ツール",
  emptyTitle: "まだ登録がありません",
  emptyDesc: "愛用している機材やツールがカテゴリごとに並びます。",
  nowLink: "今の近況を見る",
  visitLink: "リンク",
  catHardware: "ハードウェア",
  catSoftware: "ソフトウェア",
  catDesk: "デスク環境",
  catDevTools: "開発ツール",
};

const NOW_COPY_BY_LOCALE: Readonly<Record<SupportedLocale, NowPublicCopy>> = {
  en: NOW_COPY_EN,
  "zh-CN": NOW_COPY_ZH_CN,
  "zh-TW": NOW_COPY_ZH_TW,
  ja: NOW_COPY_JA,
};

const USES_COPY_BY_LOCALE: Readonly<Record<SupportedLocale, UsesPublicCopy>> = {
  en: USES_COPY_EN,
  "zh-CN": USES_COPY_ZH_CN,
  "zh-TW": USES_COPY_ZH_TW,
  ja: USES_COPY_JA,
};

const NAV_LABELS_BY_LOCALE: Readonly<Record<SupportedLocale, NavLabels>> = {
  en: PUBLIC_NAV_EN.nav,
  "zh-CN": PUBLIC_NAV_ZH_CN.nav,
  "zh-TW": PUBLIC_NAV_ZH_TW.nav,
  ja: PUBLIC_NAV_JA.nav,
};

function resolvePublicLocale(locale: string): SupportedLocale {
  return matchLocaleTag(locale) ?? "zh-CN";
}

let registered = false;

export function registerNowPublicI18n(): void {
  if (registered) return;
  registered = true;
  registerTranslations("en", PUBLIC_NAV_EN);
  registerTranslations("zh-CN", PUBLIC_NAV_ZH_CN);
  registerTranslations("zh-TW", PUBLIC_NAV_ZH_TW);
  registerTranslations("ja", PUBLIC_NAV_JA);
}

export function getNowPublicCopy(locale: string): NowPublicCopy {
  return NOW_COPY_BY_LOCALE[resolvePublicLocale(locale)];
}

export function getUsesPublicCopy(locale: string): UsesPublicCopy {
  return USES_COPY_BY_LOCALE[resolvePublicLocale(locale)];
}

export function getNowNavLabel(locale: string, page: "now" | "uses"): string {
  return NAV_LABELS_BY_LOCALE[resolvePublicLocale(locale)][page];
}

export function getUsesCategoryLabel(locale: string, category: UsesCategory): string {
  const copy = getUsesPublicCopy(locale);
  switch (category) {
    case "hardware":
      return copy.catHardware;
    case "software":
      return copy.catSoftware;
    case "desk":
      return copy.catDesk;
    case "dev-tools":
      return copy.catDevTools;
  }
}
