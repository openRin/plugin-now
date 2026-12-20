<script setup lang="ts">
import { useAdminI18n, useImageUpload } from "@openrin/admin-runtime";
import {
  RinButton,
  RinColumn,
  RinDialog,
  RinImageUpload,
  RinInput,
  RinRow,
  RinSelect,
} from "@openrin/ui";
import { computed, ref, watch } from "vue";
import type { UsesCategory, UsesItemDTO } from "../lib/types.ts";
import type { UsesItemPayload } from "./api.ts";

const props = defineProps<{
  open: boolean;
  editing: UsesItemDTO | null;
  saving: boolean;
}>();

const emit = defineEmits<{
  "update:open": [value: boolean];
  submit: [payload: UsesItemPayload];
}>();

const { t } = useAdminI18n();
const { uploadAvatar, avatarLabels } = useImageUpload();

const category = ref<UsesCategory>("hardware");
const name = ref("");
const subtitle = ref("");
const url = ref("");
const imageUrl = ref("");
const tagsText = ref("");
const sortOrderText = ref("0");

const isEdit = computed(() => props.editing !== null);
const dialogTitle = computed(() =>
  isEdit.value ? t("nowPlugin.editItem") : t("nowPlugin.addItem"),
);
const canSubmit = computed(() => !props.saving && name.value.trim().length > 0);

const categoryOptions = computed(() => [
  { value: "hardware", label: t("nowPlugin.catHardware") },
  { value: "software", label: t("nowPlugin.catSoftware") },
  { value: "desk", label: t("nowPlugin.catDesk") },
  { value: "dev-tools", label: t("nowPlugin.catDevTools") },
]);

watch(
  () => [props.open, props.editing] as const,
  ([isOpen, editing]) => {
    if (!isOpen) return;
    category.value = editing?.category ?? "hardware";
    name.value = editing?.name ?? "";
    subtitle.value = editing?.subtitle ?? "";
    url.value = editing?.url ?? "";
    imageUrl.value = editing?.imageUrl ?? "";
    tagsText.value = editing ? editing.tags.join(", ") : "";
    sortOrderText.value = String(editing?.sortOrder ?? 0);
  },
  { immediate: true },
);

function handleSubmit(): void {
  if (!canSubmit.value) return;
  const parsedOrder = Number.parseInt(sortOrderText.value, 10);
  const tags = tagsText.value
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
  emit("submit", {
    category: category.value,
    name: name.value.trim(),
    subtitle: subtitle.value.trim(),
    url: url.value.trim(),
    imageUrl: imageUrl.value.trim(),
    tags,
    sortOrder: Number.isFinite(parsedOrder) ? parsedOrder : 0,
  });
}
</script>

<template>
  <RinDialog
    :open="props.open"
    :title="dialogTitle"
    @update:open="emit('update:open', $event)"
  >
    <form @submit.prevent="handleSubmit">
      <RinColumn :gap="3">
        <RinSelect
          :model-value="category"
          :label="t('nowPlugin.categoryLabel')"
          :options="categoryOptions"
          @update:model-value="category = String($event) as UsesCategory"
        />
        <RinInput
          v-model="name"
          :label="t('nowPlugin.nameLabel')"
          :placeholder="t('nowPlugin.namePlaceholder')"
        />
        <RinInput
          v-model="subtitle"
          :label="t('nowPlugin.subtitleLabel')"
          :placeholder="t('nowPlugin.subtitlePlaceholder')"
        />
        <RinImageUpload
          v-model="imageUrl"
          :upload-fn="uploadAvatar"
          :labels="avatarLabels"
          :label="t('nowPlugin.imageLabel')"
          :placeholder="t('nowPlugin.imagePlaceholder')"
          shape="rounded"
          :aspect-ratio="1"
          :output-width="512"
          :disabled="props.saving"
        />
        <RinInput
          v-model="url"
          type="url"
          :label="t('nowPlugin.urlLabel')"
          :placeholder="t('nowPlugin.urlPlaceholder')"
        />
        <RinInput
          v-model="tagsText"
          :label="t('nowPlugin.tagsLabel')"
          :placeholder="t('nowPlugin.tagsPlaceholder')"
        />
        <RinInput
          v-model="sortOrderText"
          type="number"
          :label="t('nowPlugin.sortOrderLabel')"
        />
        <RinRow justify="end" :gap="2">
          <RinButton type="button" variant="secondary" @click="emit('update:open', false)">
            {{ t("nowPlugin.cancel") }}
          </RinButton>
          <RinButton type="submit" variant="primary" :loading="props.saving" :disabled="!canSubmit">
            {{ t("nowPlugin.save") }}
          </RinButton>
        </RinRow>
      </RinColumn>
    </form>
  </RinDialog>
</template>
