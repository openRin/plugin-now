import type { SupportedLocale } from "@openrin/contracts/lite";
import { buildLocalizedPath, normalizeLocaleTag } from "@openrin/i18n/routing";

export function localizeNowPath(path: string, locale?: string, defaultLocale?: string): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  if (!locale || !defaultLocale || locale === defaultLocale) {
    return cleanPath;
  }
  const normalizedLocale = normalizeLocaleTag(locale);
  const normalizedDefault = normalizeLocaleTag(defaultLocale);
  if (normalizedLocale && normalizedDefault) {
    return buildLocalizedPath(
      cleanPath,
      normalizedLocale as SupportedLocale,
      normalizedDefault as SupportedLocale,
    );
  }
  if (locale.toLowerCase() === defaultLocale.toLowerCase()) {
    return cleanPath;
  }
  return `/${locale.trim().toLowerCase()}${cleanPath}`;
}

export function buildNowMirrorPaths(
  locales?: readonly string[],
  defaultLocale = "zh-CN",
): string[] {
  const rawLocales = locales && locales.length > 0 ? locales : [defaultLocale];
  const paths = new Set<string>();
  for (const loc of rawLocales) {
    paths.add(localizeNowPath("/now", loc, defaultLocale));
  }
  return [...paths];
}

export function buildUsesMirrorPaths(
  locales?: readonly string[],
  defaultLocale = "zh-CN",
): string[] {
  const rawLocales = locales && locales.length > 0 ? locales : [defaultLocale];
  const paths = new Set<string>();
  for (const loc of rawLocales) {
    paths.add(localizeNowPath("/uses", loc, defaultLocale));
  }
  return [...paths];
}
