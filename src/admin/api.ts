import { apiRequest, mutateJson } from "@openrin/admin-runtime";
import type {
  NowProfileDTO,
  NowSectionDTO,
  NowSnapshotDTO,
  PaginatedResult,
  UsesCategory,
  UsesItemDTO,
} from "../lib/types.ts";

const BASE = "/api/v1/admin/now";

export interface ProfilePayload {
  emoji: string;
  statusText: string;
  location: string;
  noteMarkdown: string;
  sections: NowSectionDTO[];
  images: string[];
}

export interface UsesItemPayload {
  category: UsesCategory;
  name: string;
  subtitle: string;
  url: string;
  imageUrl: string;
  tags: string[];
  sortOrder: number;
}

export interface ProfileResponse {
  profile: NowProfileDTO | null;
  snapshots: NowSnapshotDTO[];
  archivedSnapshot?: boolean;
}

export const nowAdminApi = {
  getProfile(): Promise<ProfileResponse> {
    return apiRequest<ProfileResponse>(`${BASE}/profile`, { method: "GET" });
  },

  updateProfile(payload: ProfilePayload): Promise<ProfileResponse> {
    return mutateJson<ProfileResponse>("PUT", `${BASE}/profile`, payload);
  },

  deleteSnapshot(id: number): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(`${BASE}/snapshots/${id}`, { method: "DELETE" });
  },

  listUses(params: {
    page: number;
    pageSize: number;
    category?: UsesCategory | "";
    q?: string;
  }): Promise<PaginatedResult<UsesItemDTO>> {
    const qs = new URLSearchParams({
      page: String(params.page),
      pageSize: String(params.pageSize),
    });
    if (params.category) qs.set("category", params.category);
    if (params.q?.trim()) qs.set("q", params.q.trim());
    return apiRequest<PaginatedResult<UsesItemDTO>>(`${BASE}/uses?${qs.toString()}`, {
      method: "GET",
    });
  },

  createUsesItem(payload: UsesItemPayload): Promise<{ item: UsesItemDTO }> {
    return mutateJson<{ item: UsesItemDTO }>("POST", `${BASE}/uses`, payload);
  },

  updateUsesItem(id: number, payload: Partial<UsesItemPayload>): Promise<{ item: UsesItemDTO }> {
    return mutateJson<{ item: UsesItemDTO }>("PUT", `${BASE}/uses/${id}`, payload);
  },

  deleteUsesItem(id: number): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(`${BASE}/uses/${id}`, { method: "DELETE" });
  },
};
