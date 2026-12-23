<template>
  <div class="acc-link" :class="{ 'is-compact': compact }">
    <div class="acc-link__row">
      <span v-if="label" class="acc-link__label">{{ label }}</span>
      <span v-if="isAccelerated" class="acc-link__badge">加速 · {{ store.activeMirror?.name }}</span>
      <span v-else-if="showSshTag" class="acc-link__badge acc-link__badge--muted">不可加速</span>
      <code class="acc-link__url" :title="effectiveUrl">{{ effectiveUrl }}</code>
      <span class="acc-link__actions">
        <button type="button" class="acc-btn" @click="copy(effectiveUrl, isAccelerated ? '已复制加速链接' : '已复制链接')">复制</button>
        <button v-if="isAccelerated" type="button" class="acc-btn acc-btn--ghost" @click="copy(url, '已复制原始链接')">原始</button>
        <button v-if="showQr" type="button" class="acc-btn" @click="qrVisible = true">二维码</button>
        <slot name="actions" />
      </span>
    </div>
    <div v-if="isAccelerated && !compact" class="acc-link__orig" :title="url">原始链接：{{ url }}</div>
    <div v-else-if="showSshTag && !compact" class="acc-link__orig">SSH 协议无法经由 HTTP 公共镜像加速，可复制同页的 HTTPS 加速克隆地址</div>
    <QrDialog
      v-model="qrVisible"
      :text="effectiveUrl"
      :alt-text="isAccelerated ? url : ''"
      :title="qrTitle || label || '链接二维码'"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import QrDialog from '@/components/QrDialog.vue'
import { useAcceleratorStore } from '@/stores/useAcceleratorStore'
import { accelerateDisplayUrl, type LinkKind } from '@/utils/githubAccelerator'

const props = withDefaults(
  defineProps<{
    url: string
    label?: string
    kind?: LinkKind
    compact?: boolean
    showQr?: boolean
    qrTitle?: string
  }>(),
  {
    label: '',
    kind: 'resource',
    compact: false,
    showQr: false,
    qrTitle: ''
  }
)

const store = useAcceleratorStore()
const qrVisible = ref(false)

const effectiveUrl = computed(() => accelerateDisplayUrl(props.url, props.kind))
const isAccelerated = computed(() => store.enabled && props.kind !== 'ssh' && props.kind !== 'page' && effectiveUrl.value !== props.url)
const showSshTag = computed(() => store.enabled && props.kind === 'ssh')

function copy(text: string, okMsg: string) {
  if (!text) return
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => ElMessage.success(okMsg),
      () => ElMessage.warning('复制失败，请手动复制')
    )
  } else {
    ElMessage.warning('复制失败，请手动复制')
  }
}
</script>

<style scoped>
.acc-link {
  min-width: 0;
}
.acc-link__row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.acc-link__label {
  flex: none;
  min-width: 64px;
  font-size: 13px;
  color: var(--text-secondary);
}
.acc-link__badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  line-height: 18px;
  color: var(--color-primary);
  background: rgba(0, 148, 88, 0.1);
  border: 1px solid rgba(0, 148, 88, 0.25);
  white-space: nowrap;
}
.acc-link__badge--muted {
  color: var(--text-secondary);
  background: var(--bg-page);
  border-color: var(--border-color);
}
.acc-link__url {
  flex: 1;
  min-width: 0;
  padding: 4px 8px;
  border: 1px solid var(--border-color);
  border-radius: 4px;
  background: var(--bg-page);
  color: var(--text-main);
  font-family: Consolas, monospace;
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.acc-link__actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.acc-btn {
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--color-primary);
  border-radius: 4px;
  background: var(--color-primary);
  color: #fff;
  font-size: 12px;
  line-height: 24px;
  cursor: pointer;
  white-space: nowrap;
}
.acc-btn--ghost {
  background: transparent;
  color: var(--color-primary);
}
.acc-btn:active {
  opacity: 0.8;
}
.acc-link__orig {
  margin-top: 4px;
  font-size: 11px;
  color: var(--text-secondary);
  word-break: break-all;
  line-height: 1.5;
}
.acc-link.is-compact .acc-link__label {
  min-width: 0;
}
.acc-link.is-compact .acc-link__row {
  flex-wrap: wrap;
}
.acc-link.is-compact .acc-link__url {
  flex-basis: 100%;
  order: 3;
}
@media (max-width: 768px) {
  .acc-link__row {
    flex-wrap: wrap;
  }
  .acc-link__label {
    min-width: 0;
  }
  .acc-link__url {
    flex-basis: 100%;
    order: 5;
  }
  .acc-link__actions {
    margin-left: auto;
  }
}
</style>
