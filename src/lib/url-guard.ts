const HTTP_URL_RE = /^https?:\/\//i;
// biome-ignore lint/suspicious/noControlCharactersInRegex: reject control characters and whitespace in URLs
const CONTROL_OR_SPACE_RE = /[\s\x00-\x1f\x7f]/;
const MAX_IMAGE_URL_LENGTH = 500;

export function sanitizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !HTTP_URL_RE.test(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  return parsed.toString();
}

export function sanitizeImageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_URL_LENGTH) return null;
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) return null;
    if (trimmed.includes("\\")) return null;
    if (CONTROL_OR_SPACE_RE.test(trimmed)) return null;
    return trimmed;
  }
  return sanitizeHttpUrl(trimmed);
}
