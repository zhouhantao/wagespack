<script setup lang="ts">
import { computed, ref } from 'vue';
import { encodeBackup, languages, maxBackupBytes, parseBackup, themes, type DisplaySettings } from '../core/settings-backup';
import { translate } from './i18n';

const props = defineProps<{ saved: DisplaySettings; restore: (next: DisplaySettings) => void }>();
defineEmits<{ back: [] }>();
const tr = (text: string) => translate(props.saved.language, text);
const picker = ref<HTMLInputElement>();
const preview = ref<DisplaySettings>();
const reading = ref(false);
const error = ref('');
const restored = ref(false);

function reset() {
  preview.value = undefined;
  error.value = '';
  restored.value = false;
}

function download() {
  reset();
  try {
    const blob = new Blob([encodeBackup(props.saved)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'wagespack-settings-v1.json';
    try { link.click(); }
    finally { window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
  } catch {
    error.value = '无法导出设置，请重试。';
  }
}

async function readFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  reset();
  reading.value = true;
  try {
    if (file.size > maxBackupBytes) throw new Error('Backup too large');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    preview.value = parseBackup(text);
  } catch {
    error.value = '文件无效或版本不支持，原设置未更改。';
  } finally {
    reading.value = false;
  }
}

function confirmRestore() {
  if (!preview.value) return;
  try {
    props.restore(preview.value);
    reset();
    restored.value = true;
  } catch {
    error.value = '恢复失败，原设置未更改。请检查本机设置和存储空间后重试。';
  }
}

const rows = computed(() => {
  const current = props.saved;
  const next = preview.value;
  if (!next) return [];
  const flag = (value: boolean) => tr(value ? '开' : '关');
  const language = (value: string) => languages[value as keyof typeof languages] ?? '—';
  const theme = (value: string) => tr(themes[value as keyof typeof themes] ?? '—');
  return [
    ['语言', language(current.language), language(next.language)],
    ['主题', theme(current.theme), theme(next.theme)],
    ['小数位', String(current.precision), String(next.precision)],
    ['关闭动画', flag(current.reduced), flag(next.reduced)],
    ['空闲自动互动', flag(current.idleChat), flag(next.idleChat)],
    ['金额迷你模式', flag(current.mini), flag(next.mini)]
  ];
});
</script>

<template>
  <section class="backup">
    <h2>{{ tr('备份与恢复') }}</h2>
    <p class="subtle">{{ tr('只备份语言、主题、小数位、动画、空闲互动和迷你模式。薪资、排班、愿望和角色保留在本机。') }}</p>
    <template v-if="preview">
      <table>
        <caption>{{ tr('恢复预览') }}</caption>
        <thead><tr><th>{{ tr('选项') }}</th><th>{{ tr('当前') }}</th><th>{{ tr('备份') }}</th></tr></thead>
        <tbody>
          <tr v-for="[label, current, next] in rows" :key="label">
            <th scope="row">{{ tr(label) }}</th>
            <td>{{ current }}</td>
            <td :class="{ changed: next !== current }">{{ next }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="error" role="alert">{{ tr(error) }}</p>
      <footer>
        <button type="button" @click="confirmRestore">{{ tr('确认恢复') }}</button>
        <button type="button" @click="reset">{{ tr('取消恢复') }}</button>
      </footer>
    </template>
    <template v-else>
      <p class="subtle">{{ tr('选择本地 JSON 文件（v1，最大 4 KB），预览后再确认。') }}</p>
      <input ref="picker" hidden type="file" accept=".json,application/json" @change="readFile">
      <p v-if="error" role="alert">{{ tr(error) }}</p>
      <p v-if="restored" role="status">{{ tr('设置已恢复。') }}</p>
      <footer>
        <button type="button" :disabled="reading" @click="download">{{ tr('导出设置') }}</button>
        <button type="button" :disabled="reading" @click="picker?.click()">{{ tr('选择备份文件') }}</button>
        <button type="button" @click="$emit('back')">{{ tr('返回') }}</button>
      </footer>
    </template>
  </section>
</template>

<style scoped>
.backup p { margin: 10px 0; font-size: 13px; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 13px; }
caption { text-align: left; color: var(--lime); font-weight: 700; padding: 4px 0; }
th, td { text-align: left; overflow-wrap: anywhere; padding: 5px 4px; border-bottom: 1px solid var(--line); }
th:first-child { width: 40%; }
tbody th { font-weight: 500; color: var(--muted); }
.changed, [role=status] { color: var(--lime); font-weight: 700; }
</style>
