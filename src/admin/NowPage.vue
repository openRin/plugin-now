<script setup lang="ts">
import { useTopbarPublicLink } from "@openrin/admin-runtime";
import { RinColumn, RinRow, RinSegmented, type RinSegmentedOption } from "@openrin/ui";
import { computed, defineAsyncComponent } from "vue";
import NowStatusTab from "./NowStatusTab.vue";
import UsesListTab from "./UsesListTab.vue";
import { useNowAdmin } from "./use-now-admin.ts";

const UsesItemDialog = defineAsyncComponent(() => import("./UsesItemDialog.vue"));

const admin = useNowAdmin();
const { t, activeTab } = admin;

const tabOptions = computed<RinSegmentedOption[]>(() => [
  { value: "status", label: t("nowPlugin.tabStatus") },
  { value: "uses", label: t("nowPlugin.tabUses"), count: admin.usesTotal.value },
]);

useTopbarPublicLink(() => ({
  href: activeTab.value === "uses" ? "/uses" : "/now",
  label: activeTab.value === "uses" ? t("nowPlugin.visitUses") : t("nowPlugin.visitNow"),
  title: activeTab.value === "uses" ? t("nowPlugin.visitUses") : t("nowPlugin.visitNow"),
  icon: "external-link",
}));

function onTabChange(val: string): void {
  activeTab.value = val === "uses" ? "uses" : "status";
}
</script>

<template>
  <RinColumn :gap="4">
    <RinRow align="center" justify="between" wrap>
      <RinSegmented
        :model-value="activeTab"
        :options="tabOptions"
        role="tablist"
        size="sm"
        @update:model-value="onTabChange"
      />
    </RinRow>

    <NowStatusTab
      v-if="activeTab === 'status'"
      v-model:emoji="admin.emoji.value"
      v-model:status-text="admin.statusText.value"
      v-model:location="admin.location.value"
      v-model:note-markdown="admin.noteMarkdown.value"
      v-model:images="admin.images.value"
      :sections="admin.sections.value"
      :updated-at="admin.updatedAt.value"
      :snapshots="admin.snapshots.value"
      :loading="admin.profileLoading.value"
      :saving="admin.profileSaving.value"
      @add-section="admin.addSection"
      @remove-section="admin.removeSection"
      @apply-preset="admin.applyDefaultSections"
      @save="admin.saveProfile"
      @delete-snapshot="admin.removeSnapshot"
    />

    <UsesListTab
      v-else
      v-model:query="admin.usesQuery.value"
      v-model:category="admin.usesCategory.value"
      :items="admin.usesItems.value"
      :total="admin.usesTotal.value"
      :page="admin.usesPage.value"
      :page-size="admin.usesPageSize"
      :loading="admin.usesLoading.value"
      :has-loaded="admin.usesLoaded.value"
      @search="admin.loadUses(1)"
      @change-page="admin.loadUses"
      @create="admin.openCreateItem"
      @edit="admin.openEditItem"
      @delete="admin.removeUsesItem"
    />

    <UsesItemDialog
      v-if="admin.itemDialogOpen.value"
      v-model:open="admin.itemDialogOpen.value"
      :editing="admin.editingItem.value"
      :saving="admin.itemSaving.value"
      @submit="admin.saveUsesItem"
    />
  </RinColumn>
</template>
