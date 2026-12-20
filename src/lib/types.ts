import { type InferOutput, v } from "@openrin/contracts";

export const NOW_PLUGIN_ID = "now";
export const NOW_CACHE_SCOPE = "plugin:now";

export const USES_CATEGORIES = ["hardware", "software", "desk", "dev-tools"] as const;
export type UsesCategory = (typeof USES_CATEGORIES)[number];

export const MAX_NOW_SECTIONS = 8;
export const MAX_SECTION_ITEMS = 12;
export const MAX_NOW_IMAGES = 4;
export const MAX_NOW_SNAPSHOTS = 50;
export const PUBLIC_SNAPSHOT_LIMIT = 20;
export const MAX_USES_TAGS = 10;
export const ADMIN_PAGE_SIZE = 20;
export const PUBLIC_USES_PAGE_SIZE = 50;
export const MAX_PUBLIC_USES_PAGE_SIZE = 100;

export interface NowSectionDTO {
  title: string;
  items: string[];
}

export interface NowProfileDTO {
  emoji: string;
  statusText: string;
  location: string;
  noteMarkdown: string;
  sections: NowSectionDTO[];
  images: string[];
  updatedAt: string;
}

export interface NowSnapshotDTO {
  id: number;
  emoji: string;
  statusText: string;
  location: string;
  noteMarkdown: string;
  sections: NowSectionDTO[];
  images: string[];
  createdAt: string;
}

export interface UsesItemDTO {
  id: number;
  category: UsesCategory;
  name: string;
  subtitle: string;
  url: string;
  imageUrl: string;
  tags: string[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export function isUsesCategory(value: string): value is UsesCategory {
  return (USES_CATEGORIES as readonly string[]).includes(value);
}

export const NowSectionSchema = v.object({
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
  items: v.pipe(
    v.array(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(240))),
    v.maxLength(MAX_SECTION_ITEMS),
  ),
});

export const UpdateNowProfileSchema = v.object({
  emoji: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(16))),
  statusText: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(240))),
  location: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(120))),
  noteMarkdown: v.optional(v.pipe(v.string(), v.maxLength(10_000))),
  sections: v.optional(v.pipe(v.array(NowSectionSchema), v.maxLength(MAX_NOW_SECTIONS))),
  images: v.optional(
    v.pipe(v.array(v.pipe(v.string(), v.trim(), v.maxLength(500))), v.maxLength(MAX_NOW_IMAGES)),
  ),
});

export const CreateUsesItemSchema = v.object({
  category: v.picklist(USES_CATEGORIES),
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120)),
  subtitle: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(240))),
  url: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(500))),
  imageUrl: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(500))),
  tags: v.optional(
    v.pipe(
      v.array(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40))),
      v.maxLength(MAX_USES_TAGS),
    ),
  ),
  sortOrder: v.optional(v.pipe(v.number(), v.integer(), v.minValue(-10_000), v.maxValue(10_000))),
});

export const UpdateUsesItemSchema = v.object({
  category: v.optional(v.picklist(USES_CATEGORIES)),
  name: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120))),
  subtitle: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(240))),
  url: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(500))),
  imageUrl: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(500))),
  tags: v.optional(
    v.pipe(
      v.array(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40))),
      v.maxLength(MAX_USES_TAGS),
    ),
  ),
  sortOrder: v.optional(v.pipe(v.number(), v.integer(), v.minValue(-10_000), v.maxValue(10_000))),
});

export type UpdateNowProfileInput = InferOutput<typeof UpdateNowProfileSchema>;
export type CreateUsesItemInput = InferOutput<typeof CreateUsesItemSchema>;
export type UpdateUsesItemInput = InferOutput<typeof UpdateUsesItemSchema>;
