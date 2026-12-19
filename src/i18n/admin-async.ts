import type { TranslationSections } from "@openrin/i18n/async";
import type {} from "./index.ts";

export async function loadNowAdminLocale(locale: string): Promise<TranslationSections> {
  switch (locale) {
    case "zh-TW":
      return (await import("./dictionaries/zh-TW.ts")).nowAdmin;
    case "en":
      return (await import("./dictionaries/en.ts")).nowAdmin;
    case "ja":
      return (await import("./dictionaries/ja.ts")).nowAdmin;
    default:
      return (await import("./dictionaries/zh-CN.ts")).nowAdmin;
  }
}
