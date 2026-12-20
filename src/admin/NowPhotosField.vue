<script setup lang="ts">
import { useAdminI18n, useImageUpload } from "@openrin/admin-runtime";
import { RinButton, RinImage, RinImageUpload, RinRow, toast } from "@openrin/ui";
import { Plus, X } from "lucide-vue-next";
import { computed, ref } from "vue";
import { MAX_NOW_IMAGES } from "../lib/types.ts";
import { sanitizeImageUrl } from "../lib/url-guard.ts";

const props = defineProps<{
  modelValue: string[];
  disabled?: boolean;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string[]];
}>();

const { t } = useAdminI18n();
const { uploadAvatar, avatarLabels } = useImageUpload();
const pendingUrl = ref("");

const canAddMore = computed(() => props.modelValue.length < MAX_NOW_IMAGES);

function appendImage(raw: string): boolean {
  const safe = sanitizeImageUrl(raw);
  if (!safe) {
    toast.error(t("nowPlugin.invalidImageUrl"));
    return false;
  }
  if (props.modelValue.length >= MAX_NOW_IMAGES) return false;
  emit("update:modelValue", [...props.modelValue, safe]);
  pendingUrl.value = "";
  return true;
}

async function uploadAndAppend(file: File): Promise<string> {
  if (!canAddMore.value) return "";
  const url = await uploadAvatar(file);
  if (url) {
    appendImage(url);
  }
  return "";
}

function handleAddPending(): void {
  const trimmed = pendingUrl.value.trim();
  if (!trimmed) return;
  appendImage(trimmed);
}

function removeImage(index: number): void {
  emit(
    "update:modelValue",
    props.modelValue.filter((_, idx) => idx !== index),
  );
}
</script>

<template>
  <div class="now-photos-field">
    <RinRow align="center" justify="between" :gap="2" class="now-photos-head">
      <span class="now-photos-title">{{ t("nowPlugin.photosLabel") }}</span>
      <span class="now-photos-count">{{ props.modelValue.length }} / {{ MAX_NOW_IMAGES }}</span>
    </RinRow>

    <div v-if="props.modelValue.length > 0" class="now-photos-strip">
      <div
        v-for="(src, idx) in props.modelValue"
        :key="`${src}-${idx}`"
        class="now-photo-thumb-wrap"
      >
        <RinImage :src="src" alt="" size="sm" class="now-photo-thumb" />
        <button
          type="button"
          class="now-photo-remove"
          :title="t('nowPlugin.removePhoto')"
          :aria-label="t('nowPlugin.removePhoto')"
          :disabled="props.disabled"
          @click="removeImage(idx)"
        >
          <X :size="12" />
        </button>
      </div>
    </div>

    <RinImageUpload
      v-if="canAddMore"
      v-model="pendingUrl"
      :upload-fn="uploadAndAppend"
      :labels="avatarLabels"
      :placeholder="t('nowPlugin.photosPlaceholder')"
      shape="rounded"
      :aspect-ratio="4 / 3"
      :output-width="1200"
      :disabled="props.disabled"
    >
      <template #actions="{ busy }">
        <RinButton
          type="button"
          variant="secondary"
          size="sm"
          :disabled="props.disabled || busy || !pendingUrl.trim()"
          @click="handleAddPending"
        >
          <Plus :size="14" />
          <span>{{ t("nowPlugin.addPhoto") }}</span>
        </RinButton>
      </template>
    </RinImageUpload>
  </div>
</template>

<style scoped lang="less">
.now-photos-field {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.now-photos-head {
  min-width: 0;
}

.now-photos-title {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--rin-text);
}

.now-photos-count {
  font-size: 0.75rem;
  color: var(--rin-text-muted);
  font-variant-numeric: tabular-nums;
}

.now-photos-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.625rem;
}

.now-photo-thumb-wrap {
  position: relative;
  width: 6.5rem;
  height: 4.875rem;
  border: 1px solid var(--rin-border);
  border-radius: var(--rin-radius-sm, 0.5rem);
  overflow: hidden;
  background: var(--rin-surface-subtle);
}

.now-photo-thumb {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.now-photo-remove {
  position: absolute;
  top: 0.25rem;
  right: 0.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.35rem;
  height: 1.35rem;
  padding: 0;
  border: 1px solid rgb(255 255 255 / 0.35);
  border-radius: 999px;
  background: rgb(0 0 0 / 0.62);
  color: #ffffff;
  cursor: pointer;

  &:hover {
    background: rgb(0 0 0 / 0.8);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
</style>
