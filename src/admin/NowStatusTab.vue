<script setup lang="ts">
import { useAdminI18n } from "@openrin/admin-runtime";
import { RinButton, RinColumn, RinInput, RinRow, RinTextarea } from "@openrin/ui";
import { LayoutGrid, Plus, Trash2 } from "lucide-vue-next";
import { computed } from "vue";
import type { NowSnapshotDTO } from "../lib/types.ts";
import NowPhotosField from "./NowPhotosField.vue";
import type { EditableSection } from "./use-now-admin.ts";

const props = defineProps<{
  emoji: string;
  statusText: string;
  location: string;
  noteMarkdown: string;
  sections: EditableSection[];
  images: string[];
  updatedAt: string;
  snapshots: NowSnapshotDTO[];
  loading: boolean;
  saving: boolean;
}>();

const emit = defineEmits<{
  "update:emoji": [value: string];
  "update:statusText": [value: string];
  "update:location": [value: string];
  "update:noteMarkdown": [value: string];
  "update:images": [value: string[]];
  addSection: [];
  removeSection: [index: number];
  applyPreset: [];
  save: [];
  deleteSnapshot: [snapshot: NowSnapshotDTO];
}>();

const { t } = useAdminI18n();

const updatedLabel = computed(() => {
  if (!props.updatedAt) return t("nowPlugin.neverUpdated");
  const date = props.updatedAt.slice(0, 10);
  return t("nowPlugin.lastUpdated", { date });
});
</script>

<template>
  <RinColumn :gap="4">
    <form class="now-editor-card" @submit.prevent="emit('save')">
      <div class="now-editor-section">
        <div class="now-top-grid">
          <div class="now-emoji-field">
            <RinInput
              :model-value="props.emoji"
              :label="t('nowPlugin.emojiLabel')"
              :placeholder="t('nowPlugin.emojiPlaceholder')"
              @update:model-value="emit('update:emoji', String($event))"
            />
          </div>
          <RinInput
            :model-value="props.statusText"
            :label="t('nowPlugin.statusLabel')"
            :placeholder="t('nowPlugin.statusPlaceholder')"
            @update:model-value="emit('update:statusText', String($event))"
          />
          <RinInput
            :model-value="props.location"
            :label="t('nowPlugin.locationLabel')"
            :placeholder="t('nowPlugin.locationPlaceholder')"
            @update:model-value="emit('update:location', String($event))"
          />
        </div>
      </div>

      <div class="now-editor-section">
        <RinRow align="center" justify="between" :gap="2" wrap class="now-section-head">
          <span class="now-field-title">{{ t("nowPlugin.sectionsTitle") }}</span>
          <RinRow :gap="2" align="center" wrap>
            <RinButton
              v-if="props.sections.length === 0"
              type="button"
              variant="secondary"
              size="sm"
              @click="emit('applyPreset')"
            >
              <LayoutGrid :size="14" />
              <span>{{ t("nowPlugin.applyPreset") }}</span>
            </RinButton>
            <RinButton
              type="button"
              variant="secondary"
              size="sm"
              :disabled="props.sections.length >= 8"
              @click="emit('addSection')"
            >
              <Plus :size="14" />
              <span>{{ t("nowPlugin.addSection") }}</span>
            </RinButton>
          </RinRow>
        </RinRow>

        <div v-if="props.sections.length > 0" class="now-cards-grid">
          <div v-for="(sec, idx) in props.sections" :key="idx" class="now-section-item">
            <RinRow align="center" :gap="2">
              <RinInput
                v-model="sec.title"
                class="now-flex-1"
                :placeholder="t('nowPlugin.sectionTitlePlaceholder')"
                :aria-label="t('nowPlugin.sectionTitlePlaceholder')"
              />
              <RinButton
                type="button"
                variant="ghost"
                size="sm"
                :title="t('nowPlugin.removeSection')"
                :aria-label="t('nowPlugin.removeSection')"
                @click="emit('removeSection', idx)"
              >
                <Trash2 :size="14" />
              </RinButton>
            </RinRow>
            <RinTextarea
              v-model="sec.itemsText"
              :rows="3"
              :placeholder="t('nowPlugin.sectionItemsPlaceholder')"
              :aria-label="t('nowPlugin.sectionItemsLabel')"
            />
          </div>
        </div>
      </div>

      <div class="now-editor-section">
        <NowPhotosField
          :model-value="props.images"
          :disabled="props.saving"
          @update:model-value="emit('update:images', $event)"
        />
      </div>

      <div class="now-editor-section">
        <RinTextarea
          :model-value="props.noteMarkdown"
          :rows="5"
          :label="t('nowPlugin.noteLabel')"
          :placeholder="t('nowPlugin.notePlaceholder')"
          @update:model-value="emit('update:noteMarkdown', String($event))"
        />
      </div>

      <div class="now-editor-footer">
        <span class="now-updated-text">{{ updatedLabel }}</span>
        <RinButton type="submit" variant="primary" size="sm" :loading="props.saving">
          {{ props.saving ? t("nowPlugin.saving") : t("nowPlugin.save") }}
        </RinButton>
      </div>
    </form>

    <details class="now-snapshots-card" :open="props.snapshots.length > 0 ? undefined : true">
      <summary class="now-snapshots-summary">
        <span>{{ t("nowPlugin.snapshotsTitle") }} ({{ props.snapshots.length }})</span>
      </summary>
      <div v-if="props.snapshots.length === 0" class="now-snapshots-empty">
        {{ t("nowPlugin.snapshotsEmpty") }}
      </div>
      <ul v-else class="now-snapshots-list">
        <li v-for="snap in props.snapshots" :key="snap.id" class="now-snapshot-row">
          <div class="now-snapshot-main">
            <span class="now-snapshot-title">
              <span v-if="snap.emoji" class="now-snapshot-emoji">{{ snap.emoji }}</span>
              <span>{{ snap.statusText || t("nowPlugin.nav") }}</span>
            </span>
            <span class="now-snapshot-meta">
              {{ snap.createdAt.slice(0, 10) }}
              <template v-if="snap.location"> · {{ snap.location }}</template>
            </span>
          </div>
          <RinButton
            type="button"
            variant="ghost"
            size="sm"
            :title="t('nowPlugin.delete')"
            :aria-label="t('nowPlugin.delete')"
            @click="emit('deleteSnapshot', snap)"
          >
            <Trash2 :size="14" />
          </RinButton>
        </li>
      </ul>
    </details>
  </RinColumn>
</template>

<style scoped lang="less">
.now-editor-card {
  border: 1px solid var(--rin-border);
  border-radius: var(--rin-radius-md, 0.75rem);
  background: var(--rin-surface);
  overflow: hidden;
}

.now-editor-section {
  padding: 1.1rem 1.25rem;
  border-bottom: 1px solid var(--rin-border);
}

.now-top-grid {
  display: grid;
  grid-template-columns: 5.5rem minmax(0, 2fr) minmax(0, 1fr);
  gap: 0.75rem;

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.now-emoji-field {
  min-width: 0;
}

.now-section-head {
  margin-bottom: 0.75rem;
}

.now-field-title {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--rin-text);
}

.now-cards-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;

  @media (max-width: 760px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.now-section-item {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem;
  border: 1px solid var(--rin-border);
  border-radius: var(--rin-radius-sm, 0.5rem);
  background: var(--rin-surface);
}

.now-flex-1 {
  flex: 1 1 auto;
  min-width: 0;
}

.now-editor-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.85rem 1.25rem;
  background: var(--rin-surface);
}

.now-updated-text {
  color: var(--rin-text-muted);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.now-snapshots-card {
  border: 1px solid var(--rin-border);
  border-radius: var(--rin-radius-md, 0.75rem);
  background: var(--rin-surface);
  overflow: hidden;
}

.now-snapshots-summary {
  padding: 0.85rem 1.25rem;
  cursor: pointer;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--rin-text);
}

.now-snapshots-empty {
  padding: 1rem 1.25rem;
  border-top: 1px solid var(--rin-border);
  color: var(--rin-text-muted);
  font-size: 0.8125rem;
}

.now-snapshots-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--rin-border);
}

.now-snapshot-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 1.25rem;
  border-bottom: 1px solid var(--rin-border);

  &:last-child {
    border-bottom: 0;
  }
}

.now-snapshot-main {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.now-snapshot-title {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--rin-text);
  font-size: 0.875rem;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.now-snapshot-emoji {
  flex-shrink: 0;
}

.now-snapshot-meta {
  color: var(--rin-text-muted);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}
</style>
