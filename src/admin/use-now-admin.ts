import { toastApiError, useAdminI18n } from "@openrin/admin-runtime";
import { confirmDialog, toast } from "@openrin/ui";
import { onMounted, ref } from "vue";
import {
  ADMIN_PAGE_SIZE,
  MAX_NOW_IMAGES,
  type NowSnapshotDTO,
  type UsesCategory,
  type UsesItemDTO,
} from "../lib/types.ts";
import { nowAdminApi, type ProfilePayload, type UsesItemPayload } from "./api.ts";

export interface EditableSection {
  title: string;
  itemsText: string;
}

export function useNowAdmin() {
  const { t } = useAdminI18n();

  const activeTab = ref<"status" | "uses">("status");

  // Status tab state
  const profileLoading = ref(false);
  const profileSaving = ref(false);
  const emoji = ref("");
  const statusText = ref("");
  const location = ref("");
  const noteMarkdown = ref("");
  const sections = ref<EditableSection[]>([]);
  const images = ref<string[]>([]);
  const updatedAt = ref("");
  const snapshots = ref<NowSnapshotDTO[]>([]);

  // Uses tab state
  const usesItems = ref<UsesItemDTO[]>([]);
  const usesTotal = ref(0);
  const usesPage = ref(1);
  const usesQuery = ref("");
  const usesCategory = ref<UsesCategory | "">("");
  const usesLoading = ref(false);
  const usesLoaded = ref(false);
  const itemDialogOpen = ref(false);
  const editingItem = ref<UsesItemDTO | null>(null);
  const itemSaving = ref(false);

  async function loadProfile(): Promise<void> {
    profileLoading.value = true;
    try {
      const res = await nowAdminApi.getProfile();
      const p = res.profile;
      emoji.value = p?.emoji ?? "";
      statusText.value = p?.statusText ?? "";
      location.value = p?.location ?? "";
      noteMarkdown.value = p?.noteMarkdown ?? "";
      updatedAt.value = p?.updatedAt ?? "";
      sections.value = (p?.sections ?? []).map((sec) => ({
        title: sec.title,
        itemsText: sec.items.join("\n"),
      }));
      images.value = [...(p?.images ?? [])].slice(0, MAX_NOW_IMAGES);
      snapshots.value = res.snapshots ?? [];
    } catch (err) {
      toastApiError(err, t("nowPlugin.loading"));
    } finally {
      profileLoading.value = false;
    }
  }

  function addSection(): void {
    if (sections.value.length >= 8) return;
    sections.value = [...sections.value, { title: "", itemsText: "" }];
  }

  function removeSection(index: number): void {
    sections.value = sections.value.filter((_, idx) => idx !== index);
  }

  function applyDefaultSections(): void {
    sections.value = [
      { title: t("nowPlugin.presetWorking"), itemsText: "" },
      { title: t("nowPlugin.presetReading"), itemsText: "" },
      { title: t("nowPlugin.presetListening"), itemsText: "" },
      { title: t("nowPlugin.presetExploring"), itemsText: "" },
    ];
  }

  async function saveProfile(): Promise<void> {
    if (profileSaving.value) return;
    profileSaving.value = true;
    try {
      const payload: ProfilePayload = {
        emoji: emoji.value.trim(),
        statusText: statusText.value.trim(),
        location: location.value.trim(),
        noteMarkdown: noteMarkdown.value,
        sections: sections.value
          .map((sec) => ({
            title: sec.title.trim(),
            items: sec.itemsText
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean),
          }))
          .filter((sec) => sec.title.length > 0),
        images: images.value
          .map((src) => src.trim())
          .filter(Boolean)
          .slice(0, MAX_NOW_IMAGES),
      };
      const res = await nowAdminApi.updateProfile(payload);
      if (res.profile) {
        updatedAt.value = res.profile.updatedAt;
      }
      snapshots.value = res.snapshots ?? [];
      toast.success(t("nowPlugin.saved"));
    } catch (err) {
      toastApiError(err, t("nowPlugin.save"));
    } finally {
      profileSaving.value = false;
    }
  }

  async function removeSnapshot(snap: NowSnapshotDTO): Promise<void> {
    const dateLabel = snap.createdAt.slice(0, 10);
    const confirmed = await confirmDialog({
      title: t("nowPlugin.deleteSnapshotTitle"),
      description: t("nowPlugin.deleteSnapshotConfirm", { date: dateLabel }),
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await nowAdminApi.deleteSnapshot(snap.id);
      snapshots.value = snapshots.value.filter((s) => s.id !== snap.id);
      toast.success(t("nowPlugin.deleted"));
    } catch (err) {
      toastApiError(err, t("nowPlugin.delete"));
    }
  }

  async function loadUses(targetPage = usesPage.value): Promise<void> {
    usesLoading.value = true;
    try {
      const res = await nowAdminApi.listUses({
        page: targetPage,
        pageSize: ADMIN_PAGE_SIZE,
        category: usesCategory.value,
        q: usesQuery.value,
      });
      usesItems.value = res.items;
      usesTotal.value = res.total;
      usesPage.value = res.page;
      usesLoaded.value = true;
    } catch (err) {
      toastApiError(err, t("nowPlugin.loading"));
    } finally {
      usesLoading.value = false;
    }
  }

  function openCreateItem(): void {
    editingItem.value = null;
    itemDialogOpen.value = true;
  }

  function openEditItem(item: UsesItemDTO): void {
    editingItem.value = item;
    itemDialogOpen.value = true;
  }

  async function saveUsesItem(payload: UsesItemPayload): Promise<void> {
    if (itemSaving.value) return;
    itemSaving.value = true;
    try {
      if (editingItem.value) {
        await nowAdminApi.updateUsesItem(editingItem.value.id, payload);
      } else {
        await nowAdminApi.createUsesItem(payload);
      }
      toast.success(t("nowPlugin.saved"));
      itemDialogOpen.value = false;
      await loadUses(editingItem.value ? usesPage.value : 1);
    } catch (err) {
      toastApiError(err, t("nowPlugin.invalidUrl"));
    } finally {
      itemSaving.value = false;
    }
  }

  async function removeUsesItem(item: UsesItemDTO): Promise<void> {
    const confirmed = await confirmDialog({
      title: t("nowPlugin.deleteItemTitle"),
      description: t("nowPlugin.deleteItemConfirm", { name: item.name }),
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await nowAdminApi.deleteUsesItem(item.id);
      toast.success(t("nowPlugin.deleted"));
      const nextPage =
        usesItems.value.length === 1 && usesPage.value > 1 ? usesPage.value - 1 : usesPage.value;
      await loadUses(nextPage);
    } catch (err) {
      toastApiError(err, t("nowPlugin.delete"));
    }
  }

  onMounted(() => {
    void loadProfile();
    void loadUses(1);
  });

  return {
    t,
    activeTab,
    profileLoading,
    profileSaving,
    emoji,
    statusText,
    location,
    noteMarkdown,
    sections,
    images,
    updatedAt,
    snapshots,
    addSection,
    removeSection,
    applyDefaultSections,
    saveProfile,
    removeSnapshot,
    usesItems,
    usesTotal,
    usesPage,
    usesPageSize: ADMIN_PAGE_SIZE,
    usesQuery,
    usesCategory,
    usesLoading,
    usesLoaded,
    itemDialogOpen,
    editingItem,
    itemSaving,
    loadUses,
    openCreateItem,
    openEditItem,
    saveUsesItem,
    removeUsesItem,
  };
}
