import {
  type AssertExactDictionary,
  type FlattenDictionaryKeys,
  registerTranslations,
} from "@openrin/i18n";
import { nowAdmin as enAdmin } from "./dictionaries/en.ts";
import { nowAdmin as jaAdmin } from "./dictionaries/ja.ts";
import { nowAdmin as zhCNAdmin } from "./dictionaries/zh-CN.ts";
import { nowAdmin as zhTWAdmin } from "./dictionaries/zh-TW.ts";

type _ExactZhCN = AssertExactDictionary<typeof enAdmin, typeof zhCNAdmin>;
type _ExactZhTW = AssertExactDictionary<typeof enAdmin, typeof zhTWAdmin>;
type _ExactJa = AssertExactDictionary<typeof enAdmin, typeof jaAdmin>;
void (null as unknown as _ExactZhCN | _ExactZhTW | _ExactJa);

export type NowTranslationKey = FlattenDictionaryKeys<typeof enAdmin>;

type NowKeyMap = {
  readonly [K in NowTranslationKey]: true;
};

declare module "@openrin/i18n" {
  interface I18nKeyRegistry extends NowKeyMap {}
}

let registered = false;

export function registerNowI18n(): void {
  if (registered) return;
  registered = true;
  registerTranslations("en", enAdmin);
  registerTranslations("zh-CN", zhCNAdmin);
  registerTranslations("zh-TW", zhTWAdmin);
  registerTranslations("ja", jaAdmin);
}

export const NOW_ADMIN_DICTIONARIES = {
  en: enAdmin,
  "zh-CN": zhCNAdmin,
  "zh-TW": zhTWAdmin,
  ja: jaAdmin,
} as const;
