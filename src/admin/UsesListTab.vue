<script setup lang="ts">
import { useAdminI18n } from "@openrin/admin-runtime";
import { AdminPagination } from "@openrin/admin-ui";
import {
  RinBadge,
  RinButton,
  RinColumn,
  RinEmptyState,
  RinImage,
  RinInput,
  RinRow,
  RinSelect,
} from "@openrin/ui";
import { Pencil, Plus, Trash2 } from "lucide-vue-next";
import { computed } from "vue";
import type { UsesCategory, UsesItemDTO } from "../lib/types.ts";

const props = defineProps<{
  items: UsesItemDTO[];
  total: number;
  page: number;
  pageSize: number;
  query: string;
  category: UsesCategory | "";
  loading: boolean;
  hasLoaded: boolean;
}>();

const emit = defineEmits<{
  "update:query": [value: string];
  "update:category": [value: UsesCategory | ""];
  search: [];
  changePage: [page: number];
  create: [];
  edit: [item: UsesItemDTO];
  delete: [item: UsesItemDTO];
}>();

const { t } = useAdminI18n();

const categoryOptions = computed(() => [
  { value: "", label: t("nowPlugin.allCategories") },
  { value: "hardware", label: t("nowPlugin.catHardware") },
  { value: "software", label: t("nowPlugin.catSoftware") },
  { value: "desk", label: t("nowPlugin.catDesk") },
  { value: "dev-tools", label: t("nowPlugin.catDevTools") },
]);

function categoryLabel(cat: UsesCategory): string {
  switch (cat) {
    case "hardware":
      return t("nowPlugin.catHardware");
    case "software":
      return t("nowPlugin.catSoftware");
    case "desk":
      return t("nowPlugin.catDesk");
    case "dev-tools":
      return t("nowPlugin.catDevTools");
  }
}

function categoryTone(cat: UsesCategory): "default" | "accent" | "muted" | "success" {
  switch (cat) {
    case "hardware":
      return "default";
    case "software":
      return "accent";
    case "desk":
      return "muted";
    case "dev-tools":
      return "success";
  }
}

function onQueryUpdate(val: string | number): void {
  emit("update:query", String(val));
  emit("search");
}

function onCategoryUpdate(val: string | number): void {
  emit("update:category", String(val) as UsesCategory | "");
  emit("search");
}
</script>

<template>
  <RinColumn :gap="4">
    <RinRow :gap="3" align="center" justify="between" wrap>
      <RinRow :gap="2" align="center" wrap class="uses-filters">
        <RinInput
          :model-value="props.query"
          :placeholder="t('nowPlugin.searchPlaceholder')"
          class="uses-search"
          @update:model-value="onQueryUpdate"
        />
        <RinSelect
          :model-value="props.category"
          :options="categoryOptions"
          class="uses-category-select"
          @update:model-value="onCategoryUpdate"
        />
      </RinRow>

      <RinButton variant="primary" size="sm" @click="emit('create')">
        <Plus :size="14" />
        <span>{{ t("nowPlugin.addItem") }}</span>
      </RinButton>
    </RinRow>

    <div class="uses-table-card">
      <div v-if="props.loading && !props.hasLoaded" class="uses-state-box">
        <span class="rin-text" data-size="sm" data-tone="muted">{{ t("nowPlugin.loading") }}</span>
      </div>
      <RinEmptyState
        v-else-if="props.hasLoaded && props.items.length === 0"
        :title="t('nowPlugin.emptyUsesTitle')"
        :description="t('nowPlugin.emptyUsesDesc')"
      />
      <div v-else class="uses-table-scroll">
        <table class="uses-table">
          <thead>
            <tr>
              <th>{{ t("nowPlugin.colItem") }}</th>
              <th>{{ t("nowPlugin.colCategory") }}</th>
              <th>{{ t("nowPlugin.colTags") }}</th>
              <th class="uses-th-num">{{ t("nowPlugin.colOrder") }}</th>
              <th class="uses-th-actions">{{ t("nowPlugin.colActions") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in props.items" :key="item.id" class="uses-row">
              <td class="uses-cell-main">
                <div class="uses-item-cell-wrap">
                  <RinImage
                    v-if="item.imageUrl"
                    :src="item.imageUrl"
                    :alt="item.name"
                    size="sm"
                    class="uses-item-thumb"
                  />
                  <div class="uses-item-main">
                    <a
                      v-if="item.url"
                      :href="item.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="uses-item-name"
                    >
                      {{ item.name }}
                    </a>
                    <span v-else class="uses-item-name">{{ item.name }}</span>
                    <span v-if="item.subtitle" class="uses-item-sub">{{ item.subtitle }}</span>
                  </div>
                </div>
              </td>
              <td class="uses-cell-nowrap">
                <RinBadge :tone="categoryTone(item.category)">
                  {{ categoryLabel(item.category) }}
                </RinBadge>
              </td>
              <td class="uses-cell-tags">
                <div v-if="item.tags.length > 0" class="uses-tags-row">
                  <span v-for="(tag, idx) in item.tags" :key="`${tag}-${idx}`" class="uses-tag-pill">
                    {{ tag }}
                  </span>
                </div>
                <span v-else class="uses-muted-dash">—</span>
              </td>
              <td class="uses-cell-num">{{ item.sortOrder }}</td>
              <td class="uses-cell-actions">
                <RinRow :gap="1" justify="end" align="center">
                  <RinButton
                    variant="ghost"
                    size="sm"
                    :title="t('nowPlugin.edit')"
                    :aria-label="t('nowPlugin.edit')"
                    @click="emit('edit', item)"
                  >
                    <Pencil :size="14" />
                  </RinButton>
                  <RinButton
                    variant="ghost"
                    size="sm"
                    :title="t('nowPlugin.delete')"
                    :aria-label="t('nowPlugin.delete')"
                    @click="emit('delete', item)"
                  >
                    <Trash2 :size="14" />
                  </RinButton>
                </RinRow>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <AdminPagination
      :page="props.page"
      :page-size="props.pageSize"
      :total="props.total"
      :loading="props.loading"
      @change="emit('changePage', $event)"
    />
  </RinColumn>
</template>

<style scoped lang="less">
.uses-filters {
  flex: 1 1 16rem;
  min-width: 0;
}

.uses-search {
  flex: 1 1 12rem;
  max-width: 18rem;
  min-width: 0;
}

.uses-category-select {
  min-width: 9rem;
}

.uses-table-card {
  border: 1px solid var(--rin-border);
  border-radius: var(--rin-radius-md, 0.75rem);
  background: var(--rin-surface);
  overflow: hidden;
}

.uses-table-scroll {
  overflow-x: auto;
}

.uses-table {
  width: 100%;
  border-collapse: collapse;

  thead th {
    padding: 0.65rem 1rem;
    border-bottom: 1px solid var(--rin-border);
    background: var(--rin-surface-subtle);
    color: var(--rin-text-muted);
    font-size: 0.75rem;
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
  }

  .uses-th-num,
  .uses-th-actions {
    text-align: right;
  }
}

.uses-row {
  border-bottom: 1px solid var(--rin-border);

  &:last-child {
    border-bottom: 0;
  }

  td {
    padding: 0.75rem 1rem;
    vertical-align: middle;
  }
}

.uses-cell-main {
  min-width: 12rem;
  max-width: 24rem;
}

.uses-item-cell-wrap {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  min-width: 0;
}

.uses-item-thumb {
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: var(--rin-radius-sm, 0.5rem);
  border: 1px solid var(--rin-border);
  object-fit: cover;
  background: var(--rin-surface-subtle);
}

.uses-item-main {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  flex: 1 1 auto;
}

.uses-item-name {
  color: var(--rin-text);
  font-size: 0.875rem;
  font-weight: 500;
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

a.uses-item-name:hover {
  color: var(--rin-accent);
}

.uses-item-sub {
  color: var(--rin-text-muted);
  font-size: 0.75rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.uses-cell-nowrap,
.uses-cell-actions {
  white-space: nowrap;
}

.uses-cell-tags {
  min-width: 8rem;
}

.uses-tags-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.uses-tag-pill {
  padding: 0.1rem 0.45rem;
  border: 1px solid var(--rin-border);
  border-radius: 999px;
  color: var(--rin-text-muted);
  font-size: 0.75rem;
  line-height: 1.3;
}

.uses-muted-dash {
  color: var(--rin-text-muted);
  font-size: 0.75rem;
}

.uses-cell-num {
  text-align: right;
  font-size: 0.8125rem;
  color: var(--rin-text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.uses-state-box {
  padding: 3rem 1.5rem;
  text-align: center;
}

@media (max-width: 640px) {
  .uses-search,
  .uses-category-select {
    width: 100%;
    max-width: none;
  }
}
</style>
